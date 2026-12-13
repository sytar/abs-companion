package com.sytar.abscompanion.player

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import com.sytar.abscompanion.data.ActivePlaybackSnapshot
import com.sytar.abscompanion.data.BookItemDto
import com.sytar.abscompanion.data.ChapterDto
import com.sytar.abscompanion.data.CompanionApi
import com.sytar.abscompanion.data.DownloadedBook
import com.sytar.abscompanion.data.DownloadedTrack
import com.sytar.abscompanion.data.OfflineStore
import com.sytar.abscompanion.data.PendingSyncAction
import com.sytar.abscompanion.data.PersistedTrack
import com.sytar.abscompanion.data.RecoveryBookmark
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
    val recoveryBookmarkSec: Double? = null,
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

    companion object {
        @Volatile
        private var instance: PlayerController? = null

        fun getInstance(context: Context, api: CompanionApi, store: OfflineStore): PlayerController {
            return instance ?: synchronized(this) {
                instance ?: PlayerController(context.applicationContext, api, store).also {
                    instance = it
                }
            }
        }
    }

    fun connect() {
        if (controller != null) {
            rehydrateFromController(controller!!)
            return
        }
        if (controllerFuture != null) return
        val token = SessionToken(appContext, ComponentName(appContext, PlaybackService::class.java))
        val future = MediaController.Builder(appContext, token).buildAsync()
        controllerFuture = future
        future.addListener({
            runCatching {
                val mc = future.get()
                controller = mc
                mc.addListener(playerListener)
                rehydrateFromController(mc)
                startPolling()
            }
        }, ContextCompat.getMainExecutor(appContext))
    }

    fun refreshFromService() {
        val mc = controller
        if (mc != null) {
            rehydrateFromController(mc)
        } else {
            connect()
        }
    }

    private fun rehydrateFromController(mc: MediaController) {
        if (mc.mediaItemCount == 0 || mc.playbackState == Player.STATE_IDLE) {
            return
        }
        val currentState = _state.value
        val snapshot = store.loadActivePlayback()

        if (!currentState.active || tracks.isEmpty()) {
            if (snapshot != null && snapshot.tracks.isNotEmpty()) {
                tracks = snapshot.tracks.map { t ->
                    ActiveTrack(
                        index = t.index,
                        startOffset = t.startOffset,
                        duration = t.duration,
                        uri = Uri.parse(t.uriString),
                        title = t.title
                    )
                }
                val idx = mc.currentMediaItemIndex.coerceIn(0, tracks.lastIndex)
                val posSec = (tracks[idx].startOffset + (mc.currentPosition.coerceAtLeast(0L) / 1000.0))
                    .coerceIn(0.0, snapshot.duration.coerceAtLeast(1.0))
                _state.update {
                    it.copy(
                        active = true,
                        loading = false,
                        playing = mc.isPlaying,
                        isOfflinePlayback = snapshot.isOffline,
                        itemId = snapshot.itemId,
                        sessionId = snapshot.sessionId,
                        title = snapshot.title,
                        author = snapshot.author,
                        coverUri = snapshot.coverUri,
                        currentTime = posSec,
                        duration = snapshot.duration,
                        playbackSpeed = mc.playbackParameters.speed,
                        chapters = snapshot.chapters,
                        currentChapterTitle = findChapterForTime(snapshot.chapters, posSec)?.title ?: snapshot.author,
                        error = null
                    )
                }
            } else {
                // Fallback directly from running MediaItem metadata
                val item = mc.currentMediaItem ?: return
                val meta = item.mediaMetadata
                val parsedId = item.mediaId.substringBefore(":").ifBlank { null }
                val durSec = (mc.duration.coerceAtLeast(0L) / 1000.0)
                val posSec = (mc.currentPosition.coerceAtLeast(0L) / 1000.0)
                _state.update {
                    it.copy(
                        active = true,
                        loading = false,
                        playing = mc.isPlaying,
                        itemId = parsedId,
                        title = meta.title?.toString().orEmpty().ifBlank { "Now Playing" },
                        author = meta.artist?.toString().orEmpty(),
                        coverUri = meta.artworkUri?.toString(),
                        currentTime = posSec,
                        duration = durSec,
                        playbackSpeed = mc.playbackParameters.speed,
                        error = null
                    )
                }
            }
        } else {
            val idx = mc.currentMediaItemIndex.coerceIn(0, tracks.lastIndex)
            val posSec = (tracks[idx].startOffset + (mc.currentPosition.coerceAtLeast(0L) / 1000.0))
                .coerceIn(0.0, currentState.duration.coerceAtLeast(1.0))
            _state.update {
                it.copy(
                    playing = mc.isPlaying,
                    currentTime = posSec,
                    playbackSpeed = mc.playbackParameters.speed,
                    currentChapterTitle = findChapterForTime(it.chapters, posSec)?.title ?: it.author
                )
            }
        }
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
            val mc = controller
            val now = System.currentTimeMillis()
            if (isPlaying) {
                lastTickMs = now
            } else if (lastTickMs > 0L) {
                accumulatedListenedSec += ((now - lastTickMs) / 1000.0).coerceIn(0.0, 60.0)
                lastTickMs = 0L
                // Only sync if we have a valid non-zero position (never sync 0 after a network error)
                if (_state.value.currentTime > 1.0 && mc?.playerError == null) {
                    scope.launch { syncNow(force = true) }
                }
            }
            _state.update { it.copy(playing = isPlaying) }
        }

        override fun onPlayerError(error: PlaybackException) {
            // Save a dedicated local recovery bookmark so reconnect always resumes at this exact spot
            val st = _state.value
            val preservedPos = st.currentTime
            lastTickMs = 0L
            if (st.itemId != null && preservedPos > 1.0) {
                store.saveRecoveryBookmark(
                    RecoveryBookmark(
                        itemId = st.itemId,
                        positionSec = preservedPos,
                        chapterTitle = st.currentChapterTitle
                    )
                )
            }
            _state.update {
                it.copy(
                    playing = false,
                    recoveryBookmarkSec = preservedPos.takeIf { p -> p > 1.0 },
                    error = "Connection lost — recovery bookmark saved at ${formatTimeShort(preservedPos)}. Tap Play after reconnecting."
                )
            }
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            val mc = controller
            if (playbackState == Player.STATE_ENDED && mc?.playerError == null && _state.value.duration > 0) {
                _state.update { it.copy(playing = false, currentTime = it.duration) }
                scope.launch { syncNow(force = true) }
            }
        }
    }

    private fun formatTimeShort(sec: Double): String {
        val s = sec.toLong().coerceAtLeast(0L)
        val h = s / 3600
        val m = (s % 3600) / 60
        val r = s % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, r) else "%d:%02d".format(m, r)
    }

    private fun startPolling() {
        pollJob?.cancel()
        pollJob = scope.launch {
            while (isActive) {
                val mc = controller
                val st = _state.value
                val playerHealthy = mc != null &&
                    mc.playerError == null &&
                    mc.playbackState != Player.STATE_IDLE &&
                    !st.loading

                if (playerHealthy && st.active && tracks.isNotEmpty()) {
                    val idx = mc!!.currentMediaItemIndex.coerceIn(0, tracks.lastIndex)
                    val track = tracks[idx]
                    val rawPos = (track.startOffset + (mc.currentPosition.coerceAtLeast(0L) / 1000.0))
                        .coerceIn(0.0, st.duration.coerceAtLeast(1.0))

                    // Extra safety guard: if ExoPlayer suddenly reports ~0 while buffering/recovering
                    // from a position > 15s, keep our last known good position instead of wiping to 0!
                    val suspiciousZeroDrop = rawPos < 2.0 && st.currentTime > 15.0 && mc.playbackState != Player.STATE_READY
                    val globalPos = if (suspiciousZeroDrop) st.currentTime else rawPos

                    val now = System.currentTimeMillis()
                    if (mc.isPlaying) {
                        if (lastTickMs > 0L) {
                            accumulatedListenedSec += ((now - lastTickMs) / 1000.0).coerceIn(0.0, 5.0)
                        }
                        lastTickMs = now
                    }

                    if (!suspiciousZeroDrop && globalPos > 1.0) {
                        st.itemId?.let { store.saveLocalPosition(it, globalPos) }
                    }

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

                    if (mc.isPlaying && now - lastSyncMs >= 10_000L) {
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
        store.lastPlayedItemId = book.id
        val downloaded = store.getDownloadedBook(book.id)
        if (downloaded != null) {
            val serverTime = if (!book.progress.isFinished && book.progress.currentTime > 0) book.progress.currentTime else 0.0
            val resumePos = resolveBestStartPosition(book, serverTime)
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
            val startPos = resolveBestStartPosition(book, session.currentTime)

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

    private fun resolveBestStartPosition(book: BookItemDto, serverTime: Double): Double {
        // 1. Highest priority: dedicated disconnect recovery bookmark on this phone
        val recovery = store.getRecoveryBookmark(book.id)
        if (recovery != null && recovery.positionSec > 1.0) {
            return recovery.positionSec
        }

        val localPos = store.getLocalPosition(book.id)
        val localTs = store.getLocalPositionUpdatedAt(book.id)
        val serverTs = book.progress.lastUpdate ?: 0L
        val hasPending = store.hasPendingProgress(book.id)

        return when {
            // 2. If this phone has unsynced or strictly newer playback progress, never roll back to stale server time
            localPos > 0.0 && (hasPending || localTs > serverTs + 2_000L || serverTime <= 0.0) -> localPos
            serverTime > 0.0 -> serverTime
            localPos > 0.0 -> localPos
            else -> 0.0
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

        store.saveActivePlayback(
            ActivePlaybackSnapshot(
                itemId = itemId,
                sessionId = sessionId,
                title = title,
                author = author,
                coverUri = coverUri,
                duration = duration,
                isOffline = isOffline,
                chapters = chapters,
                tracks = tracks.map { t ->
                    PersistedTrack(
                        index = t.index,
                        startOffset = t.startOffset,
                        duration = t.duration,
                        uriString = t.uri.toString(),
                        title = t.title
                    )
                }
            )
        )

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
                recoveryBookmarkSec = store.getRecoveryBookmark(itemId)?.positionSec,
                error = null
            )
        }
    }

    fun togglePlayPause() {
        val mc = controller ?: return
        val st = _state.value
        if (mc.isPlaying) {
            mc.pause()
        } else if (mc.playerError != null || mc.playbackState == Player.STATE_IDLE) {
            // Recover cleanly from a VPN/network drop using the recovery bookmark (or preserved timestamp)
            if (tracks.isNotEmpty() && st.active) {
                val recoverySec = st.itemId?.let { store.getRecoveryBookmark(it)?.positionSec }
                val resumePos = recoverySec?.takeIf { it > 1.0 } ?: st.currentTime
                val (idx, localSec) = findTrackForGlobalTime(resumePos)
                mc.seekTo(idx, (localSec * 1000.0).toLong())
                mc.prepare()
                mc.play()
                _state.update { it.copy(currentTime = resumePos, error = null) }
            }
        } else {
            mc.play()
        }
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
        store.clearActivePlayback()
        _state.update { PlayerUiState(playbackSpeed = store.playbackSpeed) }
    }

    suspend fun syncNow(force: Boolean = false, close: Boolean = false) {
        val st = _state.value
        val itemId = st.itemId ?: return
        // Never automatically sync or queue a 0-second position (explicit resets use Reset Progress)
        if (st.currentTime <= 1.0) return

        val now = System.currentTimeMillis()
        val listened = accumulatedListenedSec.toInt()
        if (!force && !close && listened < 3 && now - lastSyncMs < 10_000L) return

        accumulatedListenedSec = 0.0
        lastSyncMs = now
        store.saveLocalPosition(itemId, st.currentTime, now)

        val sid = st.sessionId
        if (sid != null) {
            val ok = runCatching {
                if (close) api.closePlayback(sid, st.currentTime, listened, st.duration, itemId)
                else api.syncPlayback(sid, st.currentTime, listened, st.duration, itemId)
            }.isSuccess
            if (ok) {
                // Server is now synced with our resumed position — clear any disconnect recovery bookmark
                if (st.playing && store.getRecoveryBookmark(itemId) != null) {
                    store.clearRecoveryBookmark(itemId)
                    _state.update { it.copy(recoveryBookmarkSec = null) }
                }
                return
            }
        }

        // Direct progress fallback if playback session expired or was offline
        val directOk = runCatching {
            api.updateProgressPosition(itemId, st.currentTime, st.duration)
        }.isSuccess
        if (directOk) {
            if (st.playing && store.getRecoveryBookmark(itemId) != null) {
                store.clearRecoveryBookmark(itemId)
                _state.update { it.copy(recoveryBookmarkSec = null) }
            }
            return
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
