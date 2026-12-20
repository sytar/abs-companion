package com.sytar.abscompanion.data

import android.content.Context
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File

class OfflineStore(context: Context) {
    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences("abs_companion_prefs", Context.MODE_PRIVATE)
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    private val cacheFile = File(appContext.filesDir, "library_cache.json")
    private val queueFile = File(appContext.filesDir, "pending_sync_queue.json")
    private val activePlaybackFile = File(appContext.filesDir, "active_playback.json")
    private val recoveryBookmarksFile = File(appContext.filesDir, "recovery_bookmarks.json")
    private val downloadsRoot = File(appContext.filesDir, "downloads")

    var serverUrl: String
        get() = prefs.getString("server_url", "") ?: ""
        set(value) = prefs.edit().putString("server_url", value.trim().trimEnd('/')).apply()

    var sessionToken: String?
        get() = prefs.getString("session_token", null)
        set(value) = prefs.edit().putString("session_token", value).apply()

    var username: String
        get() = prefs.getString("username", "") ?: ""
        set(value) = prefs.edit().putString("username", value).apply()

    var activeLibraryId: String?
        get() = prefs.getString("active_library_id", null)
        set(value) = prefs.edit().putString("active_library_id", value).apply()

    var playbackSpeed: Float
        get() = prefs.getFloat("playback_speed", 1.0f).coerceIn(0.75f, 2.5f)
        set(value) = prefs.edit().putFloat("playback_speed", value.coerceIn(0.75f, 2.5f)).apply()

    var lastPlayedItemId: String?
        get() = prefs.getString("last_played_item_id", null)
        set(value) = prefs.edit().putString("last_played_item_id", value).apply()

    fun saveLocalPosition(itemId: String, positionSec: Double, updatedAtMs: Long = System.currentTimeMillis()) {
        prefs.edit()
            .putFloat("pos_$itemId", positionSec.toFloat())
            .putLong("pos_ts_$itemId", updatedAtMs)
            .apply()
    }

    fun getLocalPosition(itemId: String): Double {
        return prefs.getFloat("pos_$itemId", -1f).toDouble()
    }

    fun getLocalPositionUpdatedAt(itemId: String): Long {
        return prefs.getLong("pos_ts_$itemId", 0L)
    }

    fun hasPendingProgress(itemId: String): Boolean {
        return loadPendingQueue().any { it.kind == "progress" && it.itemId == itemId }
    }

    fun isYearReviewBannerDismissed(year: Int): Boolean {
        return prefs.getBoolean("yr_banner_dismissed_$year", false)
    }

    fun dismissYearReviewBanner(year: Int) {
        prefs.edit().putBoolean("yr_banner_dismissed_$year", true).apply()
    }

    fun clearSession() {
        prefs.edit()
            .remove("session_token")
            .remove("username")
            .apply()
    }

    fun saveCachedBooks(items: List<BookItemDto>) {
        runCatching { cacheFile.writeText(json.encodeToString(items)) }
    }

    fun loadCachedBooks(): List<BookItemDto> {
        if (!cacheFile.exists()) return emptyList()
        return runCatching {
            json.decodeFromString<List<BookItemDto>>(cacheFile.readText())
        }.getOrDefault(emptyList())
    }

    fun bookDownloadDir(itemId: String): File = File(downloadsRoot, itemId)

    fun saveDownloadedBook(book: DownloadedBook) {
        val dir = bookDownloadDir(book.itemId)
        dir.mkdirs()
        File(dir, "meta.json").writeText(json.encodeToString(book))
    }

    fun getDownloadedBook(itemId: String): DownloadedBook? {
        val meta = File(bookDownloadDir(itemId), "meta.json")
        if (!meta.exists()) return null
        val parsed = runCatching {
            json.decodeFromString<DownloadedBook>(meta.readText())
        }.getOrNull() ?: return null
        // Verify at least one local audio track file still exists
        val valid = parsed.tracks.isNotEmpty() && parsed.tracks.all { File(it.localPath).exists() }
        return if (valid) parsed else null
    }

    fun listDownloadedBooks(): List<DownloadedBook> {
        if (!downloadsRoot.exists()) return emptyList()
        return downloadsRoot.listFiles()
            ?.filter { it.isDirectory }
            ?.mapNotNull { getDownloadedBook(it.name) }
            ?.sortedByDescending { it.downloadedAt }
            ?: emptyList()
    }

    fun deleteDownloadedBook(itemId: String) {
        bookDownloadDir(itemId).deleteRecursively()
    }

    fun loadPendingQueue(): MutableList<PendingSyncAction> {
        if (!queueFile.exists()) return mutableListOf()
        return runCatching {
            json.decodeFromString<List<PendingSyncAction>>(queueFile.readText()).toMutableList()
        }.getOrDefault(mutableListOf())
    }

    fun enqueueSyncAction(action: PendingSyncAction) {
        val list = loadPendingQueue()
        // Deduplicate same kind+itemId (last write wins)
        list.removeAll { it.kind == action.kind && it.itemId == action.itemId }
        list.add(action)
        runCatching { queueFile.writeText(json.encodeToString(list)) }
    }

    fun savePendingQueue(list: List<PendingSyncAction>) {
        runCatching { queueFile.writeText(json.encodeToString(list)) }
    }

    fun saveActivePlayback(snapshot: ActivePlaybackSnapshot) {
        runCatching { activePlaybackFile.writeText(json.encodeToString(snapshot)) }
    }

    fun loadActivePlayback(): ActivePlaybackSnapshot? {
        if (!activePlaybackFile.exists()) return null
        return runCatching {
            json.decodeFromString<ActivePlaybackSnapshot>(activePlaybackFile.readText())
        }.getOrNull()
    }

    fun clearActivePlayback() {
        runCatching { activePlaybackFile.delete() }
    }

    private fun loadRecoveryMap(): MutableMap<String, RecoveryBookmark> {
        if (!recoveryBookmarksFile.exists()) return mutableMapOf()
        return runCatching {
            json.decodeFromString<Map<String, RecoveryBookmark>>(recoveryBookmarksFile.readText()).toMutableMap()
        }.getOrDefault(mutableMapOf())
    }

    fun saveRecoveryBookmark(bookmark: RecoveryBookmark) {
        if (bookmark.positionSec <= 1.0) return
        val map = loadRecoveryMap()
        map[bookmark.itemId] = bookmark
        runCatching { recoveryBookmarksFile.writeText(json.encodeToString<Map<String, RecoveryBookmark>>(map)) }
    }

    fun getRecoveryBookmark(itemId: String): RecoveryBookmark? {
        return loadRecoveryMap()[itemId]?.takeIf { it.positionSec > 1.0 }
    }

    fun clearRecoveryBookmark(itemId: String) {
        val map = loadRecoveryMap()
        if (map.remove(itemId) != null) {
            runCatching { recoveryBookmarksFile.writeText(json.encodeToString<Map<String, RecoveryBookmark>>(map)) }
        }
    }
}
