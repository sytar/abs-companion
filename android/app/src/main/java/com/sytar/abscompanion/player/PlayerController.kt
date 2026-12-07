package com.sytar.abscompanion.player

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import com.sytar.abscompanion.data.BookItemDto
import com.sytar.abscompanion.data.ChapterDto
import com.sytar.abscompanion.data.CompanionApi
import com.sytar.abscompanion.data.DownloadedBook
import com.sytar.abscompanion.data.DownloadedTrack
import com.sytar.abscompanion.data.OfflineStore
import com.sytar.abscompanion.data.PendingSyncAction
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File
import java.util.UUID

data class ActiveTrack(
    val index: Int,
    val startOffset: Double,
    val duration: Double,
    val uri: Uri,
    val title: String
)

data class PlayerUiState(
    val active: Boolean = false,
    val loading: Boolean = false,
    val playing: Boolean = false,
    val isOfflinePlayback: Boolean = false,
    val itemId: String? = null,
    val sessionId: String? = null,
    val title: String = "",
    val author: String = "",
    val coverUri: String? = null,
    val currentTime: Double = 0.0,
    val duration: Double = 0.0,
    val playbackSpeed: Float = 1.0f,
    val chapters: List<ChapterDto> = emptyList(),
    val currentChapterTitle: String = "",
    val sleepMinutesRemaining: Int? = null,
    val sleepEndOfChapter: Boolean = false,
    val error: String? = null
)

class PlayerController(
    context: Context,
    private val api: CompanionApi,
    private val store: OfflineStore
) {
    private val appContext = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var controller: MediaController? = null
    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var tracks: List<ActiveTrack> = emptyList()
    private var pollJob: Job? = null
    private var lastSyncMs: Long = 0L
    private var accumulatedListenedSec: Double = 0.0
    private var lastTickMs: Long = 0L
    private var sleepEndsAtMs: Long? = null
    private var sleepChapterEndSec: Double? = null

    private val _state = MutableStateFlow(PlayerUiState(playbackSpeed = store.playbackSpeed))
    val state: StateFlow<PlayerUiState> = _state.asStateFlow()

    private val _downloadProgress = MutableStateFlow<Map<String, Float>>(emptyMap())
    val downloadProgress: StateFlow<Map<String, Float>> = _downloadProgress.asStateFlow()

    private val speeds = listOf(0.75f, 1.0f, 1.15f, 1.25f, 1.5f, 1.75f, 2.0f)

    fun connect() {
        if (controller != null || controllerFuture != null) return
        val token = SessionToken(appContext, ComponentName(appContext, PlaybackService::class.java))
        val future = MediaController.Builder(appContext, token).buildAsync()
        controllerFuture = future
        future.addListener({
            runCatching {
                val mc = future.get()
                controller = mc
                mc.addListener(playerListener)
                startPolling()
            }
        }, ContextCompat.getMainExecutor(appContext))
    }

    private suspend fun ensureController(): MediaController {
        controller?.let { return it }
        if (controllerFuture == null) connect()
        val future = controllerFuture ?: throw IllegalStateException("Audio service unavailable")
        return suspendCancellableCoroutine { cont ->
            future.addListener({
                try {
                    val mc = future.get()
                    if (controller == null) {
                        controller = mc
                        mc.addListener(playerListener)
                        startPolling()
                    }
                    if (cont.isActive) cont.resume(mc)
                } catch (e: Exception) {
                    controllerFuture = null
                    if (cont.isActive) cont.resumeWithException(e)
                }
            }, ContextCompat.getMainExecutor(appContext))
        }
    }

    fun clearError() {
        _state.update { it.copy(error = null) }
    }

    fun release() {
        pollJob?.cancel()
        controller?.removeListener(playerListener)
        controllerFuture?.let { MediaController.releaseFuture(it) }
        controllerFuture = null
        controller = null
    }

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            val now = System.currentTimeMillis()
            if (isPlaying) {
                lastTickMs = now
            } else if (lastTickMs > 0L) {
                accumulatedListenedSec += ((now - lastTickMs) / 1000.0).coerceIn(0.0, 60.0)
                lastTickMs = 0L
                scope.launch { syncNow(force = true) }
            }
            _state.update { it.copy(playing = isPlaying) }
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            if (playbackState == Player.STATE_ENDED) {
                _state.update { it.copy(playing = false, currentTime = it.duration) }
                scope.launch { syncNow(force = true) }
            }
        }
    }

    private fun startPolling() {
        pollJob?.cancel()
        pollJob = scope.launch {
            while (isActive) {
                val mc = controller
                val st = _state.value
                if (mc != null && st.active && tracks.isNotEmpty()) {
                    val idx = mc.currentMediaItemIndex.coerceIn(0, tracks.lastIndex)
                    val track = tracks[idx]
                    val globalPos = (track.startOffset + (mc.currentPosition.coerceAtLeast(0L) / 1000.0))
                        .coerceIn(0.0, st.duration.coerceAtLeast(1.0))

                    val now = System.currentTimeMillis()
                    if (mc.isPlaying) {
                        if (lastTickMs > 0L) {
                            accumulatedListenedSec += ((now - lastTickMs) / 1000.0).coerceIn(0.0, 5.0)
                        }
                        lastTickMs = now
                    }

                    st.itemId?.let { store.saveLocalPosition(it, globalPos) }

                    // Check sleep timer
                    val endAt = sleepEndsAtMs
                    val sleepRemMin = if (endAt != null) {
                        if (now >= endAt) {
                            sleepEndsAtMs = null
                            mc.pause()
                            null
                        } else {
                            ((endAt - now) / 60_000L).toInt() + 1
                        }
                    } else null

                    val chEnd = sleepChapterEndSec
                    if (chEnd != null && globalPos >= chEnd) {
                        sleepChapterEndSec = null
                        mc.pause()
                    }

                    val chTitle = findChapterForTime(st.chapters, globalPos)?.title ?: st.author
                    _state.update {
                        it.copy(
                            currentTime = globalPos,
                            currentChapterTitle = chTitle,
                            sleepMinutesRemaining = sleepRemMin,
                            sleepEndOfChapter = sleepChapterEndSec != null
                        )
                    }

                    if (mc.isPlaying && now - lastSyncMs >= 20_000L) {
                        syncNow(force = false)
                    }
                }
                delay(1000L)
            }
        }
    }

    suspend fun playBook(book: BookItemDto) {
        val current = _state.value
        if (current.active && current.itemId == book.id && !current.loading) {
            togglePlayPause()
            return
        }

        // Close previous playback session cleanly
        if (current.active && current.sessionId != null) {
            controller?.pause()
            syncNow(force = true, close = true)
        }

        _state.update {
            it.copy(
                active = true,
                loading = true,
                playing = false,
                itemId = book.id,
                title = book.title,
                author = book.author,
                error = null
            )
        }

        // Prefer offline local download if present on device!
        val downloaded = store.getDownloadedBook(book.id)
        if (downloaded != null) {
            val localPos = store.getLocalPosition(book.id)
            val resumePos = when {
                localPos >= 0.0 -> localPos
                !book.progress.isFinished && book.progress.currentTime > 0 -> book.progress.currentTime
                else -> 0.0
            }
            val coverUri = downloaded.coverPath?.let { Uri.fromFile(File(it)).toString() }
                ?: api.coverUrl(book.id)

            tracks = downloaded.tracks.map { t ->
                ActiveTrack(
                    index = t.index,
                    startOffset = t.startOffset,
                    duration = t.duration,
                    uri = Uri.fromFile(File(t.localPath)),
                    title = t.title
                )
            }

            // Optionally open a background sync session if online, without blocking offline playback
            val remoteSessionId = runCatching { api.startPlayback(book.id).sessionId }.getOrNull()

            startExoPlaylist(
                itemId = book.id,
                sessionId = remoteSessionId,
                title = downloaded.title,
                author = downloaded.author,
                coverUri = coverUri,
                duration = downloaded.duration.takeIf { it > 0 } ?: book.duration,
                startTime = resumePos,
                chapters = downloaded.chapters,
                isOffline = true
            )
            return
        }

        // Otherwise stream from ABS Companion over network/VPN
        try {
            val session = api.startPlayback(book.id)
            if (session.tracks.isEmpty()) {
                throw IllegalStateException("No playable audio tracks returned by server")
            }
            tracks = session.tracks.map { t ->
                ActiveTrack(
                    index = t.index,
                    startOffset = t.startOffset,
                    duration = t.duration,
                    uri = Uri.parse(api.absoluteTrackUrl(t.streamUrl)),
                    title = t.title
                )
            }
            val localPos = store.getLocalPosition(book.id)
            val startPos = if (session.currentTime > 0) session.currentTime else localPos.coerceAtLeast(0.0)

            startExoPlaylist(
                itemId = book.id,
                sessionId = session.sessionId,
                title = session.displayTitle.ifBlank { book.title },
                author = session.displayAuthor.ifBlank { book.author },
                coverUri = api.coverUrl(book.id),
                duration = session.duration.takeIf { it > 0 } ?: book.duration,
                startTime = startPos,
                chapters = session.chapters,
                isOffline = false
            )
        } catch (err: Exception) {
            _state.update {
                it.copy(active = false, loading = false, error = err.message ?: "Playback failed")
            }
        }
    }

    private suspend fun startExoPlaylist(
        itemId: String,
        sessionId: String?,
        title: String,
        author: String,
        coverUri: String,
        duration: Double,
        startTime: Double,
        chapters: List<ChapterDto>,
        isOffline: Boolean
    ) {
        val mc = try {
            ensureController()
        } catch (err: Exception) {
            _state.update { it.copy(active = false, loading = false, error = "Audio service error: ${err.message}") }
            return
        }

        val mediaItems = tracks.map { tr ->
            val meta = MediaMetadata.Builder()
                .setTitle(title)
                .setArtist(author)
                .setAlbumTitle("ABS Companion")
                .setArtworkUri(Uri.parse(coverUri))
                .build()
            MediaItem.Builder()
                .setMediaId("$itemId:${tr.index}")
                .setUri(tr.uri)
                .setMediaMetadata(meta)
                .build()
        }

        val (trackIdx, localOffsetSec) = findTrackForGlobalTime(startTime)
        val speed = store.playbackSpeed

        mc.setMediaItems(mediaItems, trackIdx, (localOffsetSec * 1000.0).toLong())
        mc.playbackParameters = PlaybackParameters(speed)
        mc.prepare()
        mc.play()

        lastSyncMs = System.currentTimeMillis()
        lastTickMs = lastSyncMs
        accumulatedListenedSec = 0.0

        _state.update {
            it.copy(
                active = true,
                loading = false,
                playing = true,
                isOfflinePlayback = isOffline,
                itemId = itemId,
                sessionId = sessionId,
                title = title,
                author = author,
                coverUri = coverUri,
                currentTime = startTime,
                duration = duration,
                playbackSpeed = speed,
                chapters = chapters,
                currentChapterTitle = findChapterForTime(chapters, startTime)?.title ?: author,
                error = null
            )
        }
    }

    fun togglePlayPause() {
        val mc = controller ?: return
        if (mc.isPlaying) mc.pause() else mc.play()
    }

    fun seekBy(deltaSec: Double) {
        seekToGlobal(_state.value.currentTime + deltaSec)
    }

    fun seekToGlobal(targetSec: Double) {
        val mc = controller ?: return
        val st = _state.value
        if (!st.active || tracks.isEmpty()) return
        val clamped = targetSec.coerceIn(0.0, st.duration.coerceAtLeast(1.0))
        val (idx, localSec) = findTrackForGlobalTime(clamped)
        mc.seekTo(idx, (localSec * 1000.0).toLong())
        _state.update {
            it.copy(
                currentTime = clamped,
                currentChapterTitle = findChapterForTime(it.chapters, clamped)?.title ?: it.author
            )
        }
        scope.launch { syncNow(force = true) }
    }

    fun jumpChapter(delta: Int) {
        val st = _state.value
        if (st.chapters.isEmpty()) return
        val curIdx = st.chapters.indexOfLast { st.currentTime >= it.start - 0.5 }.coerceAtLeast(0)
        if (delta < 0 && st.currentTime - st.chapters[curIdx].start > 4.0) {
            seekToGlobal(st.chapters[curIdx].start)
            return
        }
        val nextIdx = (curIdx + delta).coerceIn(0, st.chapters.lastIndex)
        seekToGlobal(st.chapters[nextIdx].start)
    }

    fun cycleSpeed() {
        val cur = _state.value.playbackSpeed
        val idx = speeds.indexOfFirst { kotlin.math.abs(it - cur) < 0.02f }
        val next = speeds[(idx + 1) % speeds.size]
        store.playbackSpeed = next
        controller?.playbackParameters = PlaybackParameters(next)
        _state.update { it.copy(playbackSpeed = next) }
    }

    fun cycleSleepTimer() {
        val st = _state.value
        val now = System.currentTimeMillis()
        when {
            sleepEndsAtMs == null && sleepChapterEndSec == null -> {
                sleepEndsAtMs = now + 15 * 60_000L
                _state.update { it.copy(sleepMinutesRemaining = 15, sleepEndOfChapter = false) }
            }
            sleepEndsAtMs != null && ((sleepEndsAtMs!! - now) / 60_000L) <= 16 -> {
                sleepEndsAtMs = now + 30 * 60_000L
                _state.update { it.copy(sleepMinutesRemaining = 30, sleepEndOfChapter = false) }
            }
            sleepEndsAtMs != null && ((sleepEndsAtMs!! - now) / 60_000L) <= 31 -> {
                sleepEndsAtMs = now + 45 * 60_000L
                _state.update { it.copy(sleepMinutesRemaining = 45, sleepEndOfChapter = false) }
            }
            sleepEndsAtMs != null && st.chapters.isNotEmpty() -> {
                val ch = findChapterForTime(st.chapters, st.currentTime)
                sleepEndsAtMs = null
                sleepChapterEndSec = ch?.end?.takeIf { it > st.currentTime + 1.0 }
                _state.update {
                    it.copy(
                        sleepMinutesRemaining = null,
                        sleepEndOfChapter = sleepChapterEndSec != null
                    )
                }
            }
            else -> {
                sleepEndsAtMs = null
                sleepChapterEndSec = null
                _state.update { it.copy(sleepMinutesRemaining = null, sleepEndOfChapter = false) }
            }
        }
    }

    suspend fun stopAndClose() {
        val st = _state.value
        if (!st.active) return
        controller?.pause()
        controller?.clearMediaItems()
        syncNow(force = true, close = true)
        sleepEndsAtMs = null
        sleepChapterEndSec = null
        tracks = emptyList()
        _state.update { PlayerUiState(playbackSpeed = store.playbackSpeed) }
    }

    suspend fun syncNow(force: Boolean = false, close: Boolean = false) {
        val st = _state.value
        val itemId = st.itemId ?: return
        val now = System.currentTimeMillis()
        val listened = accumulatedListenedSec.toInt()
        if (!force && !close && listened < 3 && now - lastSyncMs < 20_000L) return

        accumulatedListenedSec = 0.0
        lastSyncMs = now
        store.saveLocalPosition(itemId, st.currentTime)

        val sid = st.sessionId
        if (sid != null) {
            val ok = runCatching {
                if (close) api.closePlayback(sid, st.currentTime, listened, st.duration)
                else api.syncPlayback(sid, st.currentTime, listened, st.duration)
            }.isSuccess
            if (ok) return
        }

        // Queue progress for sync once reconnected to VPN
        store.enqueueSyncAction(
            PendingSyncAction(
                id = UUID.randomUUID().toString(),
                kind = "progress",
                itemId = itemId,
                currentTime = st.currentTime,
                duration = st.duration
            )
        )
    }

    suspend fun downloadBook(book: BookItemDto): Result<DownloadedBook> {
        return runCatching {
            _downloadProgress.update { it + (book.id to 0.02f) }
            val session = api.startPlayback(book.id)
            if (session.tracks.isEmpty()) throw IllegalStateException("No audio tracks to download")

            val dir = store.bookDownloadDir(book.id)
            dir.mkdirs()

            // Download cover art
            val coverFile = File(dir, "cover.jpg")
            val coverSaved = runCatching {
                api.downloadFile(api.coverUrl(book.id), coverFile)
                coverFile.absolutePath
            }.getOrNull()

            // Download each audio track sequentially
            val localTracks = mutableListOf<DownloadedTrack>()
            val totalTracks = session.tracks.size
            session.tracks.forEachIndexed { idx, track ->
                val dest = File(dir, "track_${track.index}.audio")
                api.downloadFile(api.absoluteTrackUrl(track.streamUrl), dest) { frac ->
                    val overall = ((idx + frac) / totalTracks.toFloat()).coerceIn(0.05f, 0.99f)
                    _downloadProgress.update { it + (book.id to overall) }
                }
                localTracks.add(
                    DownloadedTrack(
                        index = track.index,
                        startOffset = track.startOffset,
                        duration = track.duration,
                        title = track.title,
                        mimeType = track.mimeType,
                        localPath = dest.absolutePath
                    )
                )
            }

            runCatching { api.closePlayback(session.sessionId, session.currentTime, 0, session.duration) }

            val downloaded = DownloadedBook(
                itemId = book.id,
                title = session.displayTitle.ifBlank { book.title },
                author = session.displayAuthor.ifBlank { book.author },
                duration = session.duration.takeIf { it > 0 } ?: book.duration,
                coverPath = coverSaved,
                chapters = session.chapters,
                tracks = localTracks
            )
            store.saveDownloadedBook(downloaded)
            downloaded
        }.also {
            _downloadProgress.update { it - book.id }
        }
    }

    fun deleteDownload(itemId: String) {
        store.deleteDownloadedBook(itemId)
    }

    private fun findTrackForGlobalTime(globalTime: Double): Pair<Int, Double> {
        if (tracks.isEmpty()) return 0 to 0.0
        for (i in tracks.indices) {
            val tr = tracks[i]
            val end = tr.startOffset + tr.duration
            if (globalTime < end || i == tracks.lastIndex) {
                return i to (globalTime - tr.startOffset).coerceAtLeast(0.0)
            }
        }
        return 0 to 0.0
    }

    private fun findChapterForTime(chapters: List<ChapterDto>, timeSec: Double): ChapterDto? {
        if (chapters.isEmpty()) return null
        return chapters.lastOrNull { timeSec >= it.start - 0.5 } ?: chapters.first()
    }
}
