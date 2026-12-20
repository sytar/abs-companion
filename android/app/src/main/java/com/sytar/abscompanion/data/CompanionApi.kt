package com.sytar.abscompanion.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

class CompanionApi(
    private val store: OfflineStore
) {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    private val mediaTypeJson = "application/json; charset=utf-8".toMediaType()

    val okHttpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .addInterceptor { chain ->
            val token = store.sessionToken
            val req = if (!token.isNullOrBlank()) {
                chain.request().newBuilder()
                    .header("Authorization", "Bearer $token")
                    .build()
            } else {
                chain.request()
            }
            chain.proceed(req)
        }
        .build()

    fun normalizedBaseUrl(overrideUrl: String? = null): String {
        val raw = (overrideUrl ?: store.serverUrl).trim().trimEnd('/')
        if (raw.isEmpty()) return ""
        return if (raw.startsWith("http://", true) || raw.startsWith("https://", true)) {
            raw
        } else {
            "http://$raw"
        }
    }

    fun coverUrl(itemId: String): String {
        val base = normalizedBaseUrl()
        return "$base/api/abs/cover/$itemId"
    }

    fun absoluteTrackUrl(streamPath: String): String {
        val base = normalizedBaseUrl()
        return if (streamPath.startsWith("http://", true) || streamPath.startsWith("https://", true)) {
            streamPath
        } else {
            "$base$streamPath"
        }
    }

    private suspend fun executeJson(
        path: String,
        method: String = "GET",
        body: JsonObject? = null,
        baseOverride: String? = null
    ): String = withContext(Dispatchers.IO) {
        val base = normalizedBaseUrl(baseOverride)
        if (base.isEmpty()) throw IOException("Server URL not configured")

        val builder = Request.Builder()
            .url("$base$path")
            .header("Accept", "application/json")

        when (method) {
            "POST" -> builder.post((body?.toString() ?: "{}").toRequestBody(mediaTypeJson))
            "PUT" -> builder.put((body?.toString() ?: "{}").toRequestBody(mediaTypeJson))
            "PATCH" -> builder.patch((body?.toString() ?: "{}").toRequestBody(mediaTypeJson))
            "DELETE" -> builder.delete()
            else -> builder.get()
        }

        okHttpClient.newCall(builder.build()).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                val errMsg = runCatching {
                    json.parseToJsonElement(text)
                        .let { (it as? JsonObject)?.get("error")?.toString()?.trim('"') }
                }.getOrNull()
                throw IOException(errMsg ?: "HTTP ${res.code}: ${res.message}")
            }
            text
        }
    }

    suspend fun health(baseOverride: String? = null): HealthResponse {
        val text = executeJson("/api/health", baseOverride = baseOverride)
        return json.decodeFromString(text)
    }

    suspend fun login(username: String, password: String): LoginResponse {
        val body = buildJsonObject {
            put("username", username)
            put("password", password)
        }
        val text = executeJson("/api/auth/login", method = "POST", body = body)
        return json.decodeFromString(text)
    }

    suspend fun loginWithToken(apiToken: String): LoginResponse {
        val body = buildJsonObject {
            put("token", apiToken)
        }
        val text = executeJson("/api/auth/login", method = "POST", body = body)
        return json.decodeFromString(text)
    }

    suspend fun me(): MeResponse {
        val text = executeJson("/api/auth/me")
        return json.decodeFromString(text)
    }

    suspend fun logout() {
        runCatching { executeJson("/api/auth/logout", method = "POST") }
    }

    suspend fun libraries(): List<LibraryDto> {
        val text = executeJson("/api/libraries")
        return json.decodeFromString<LibrariesResponse>(text).libraries
    }

    suspend fun libraryItems(libraryId: String): List<BookItemDto> {
        val text = executeJson("/api/libraries/$libraryId/items")
        return json.decodeFromString<LibraryItemsResponse>(text).items
    }

    suspend fun bookDetail(itemId: String): BookDetailResponse {
        val text = executeJson("/api/items/$itemId")
        return json.decodeFromString(text)
    }

    suspend fun yearInReview(year: Int): YearReviewResponse {
        val text = executeJson("/api/year-in-review?year=$year")
        return json.decodeFromString(text)
    }

    suspend fun saveRating(itemId: String, rating: Double?, review: String?, isPrivate: Boolean) {
        val body = buildJsonObject {
            if (rating == null) put("rating", kotlinx.serialization.json.JsonNull) else put("rating", rating)
            if (review != null) put("review", review)
            put("isPrivate", isPrivate)
        }
        executeJson("/api/items/$itemId/rating", method = "PUT", body = body)
    }

    suspend fun updateProgress(
        itemId: String,
        isFinished: Boolean,
        reset: Boolean = false,
        logListen: Boolean = isFinished
    ) {
        val body = buildJsonObject {
            put("isFinished", isFinished)
            put("reset", reset)
            put("logListen", logListen)
        }
        executeJson("/api/items/$itemId/progress", method = "POST", body = body)
    }

    suspend fun updateProgressPosition(
        itemId: String,
        currentTime: Double,
        duration: Double
    ) {
        val body = buildJsonObject {
            put("isFinished", false)
            put("reset", false)
            put("logListen", false)
            put("currentTime", currentTime)
            put("duration", duration)
        }
        executeJson("/api/items/$itemId/progress", method = "POST", body = body)
    }

    suspend fun startPlayback(itemId: String): PlaybackSessionResponse {
        val text = executeJson("/api/items/$itemId/play", method = "POST", body = buildJsonObject {})
        return json.decodeFromString(text)
    }

    suspend fun syncPlayback(
        sessionId: String,
        currentTime: Double,
        timeListened: Int,
        duration: Double,
        itemId: String? = null
    ) {
        val body = buildJsonObject {
            put("currentTime", currentTime)
            put("timeListened", timeListened)
            put("duration", duration)
            if (!itemId.isNullOrBlank()) put("itemId", itemId)
        }
        executeJson("/api/playback/$sessionId/sync", method = "POST", body = body)
    }

    suspend fun closePlayback(
        sessionId: String,
        currentTime: Double,
        timeListened: Int,
        duration: Double,
        itemId: String? = null
    ) {
        val body = buildJsonObject {
            put("currentTime", currentTime)
            put("timeListened", timeListened)
            put("duration", duration)
            if (!itemId.isNullOrBlank()) put("itemId", itemId)
        }
        executeJson("/api/playback/$sessionId/close", method = "POST", body = body)
    }

    suspend fun downloadFile(
        url: String,
        dest: File,
        onProgress: ((Float) -> Unit)? = null
    ) = withContext(Dispatchers.IO) {
        dest.parentFile?.mkdirs()
        val req = Request.Builder().url(url).get().build()
        okHttpClient.newCall(req).execute().use { res ->
            if (!res.isSuccessful) throw IOException("Download failed (HTTP ${res.code})")
            val body = res.body ?: throw IOException("Empty download body")
            val total = body.contentLength()
            body.byteStream().use { input ->
                dest.outputStream().use { output ->
                    val buf = ByteArray(16 * 1024)
                    var copied = 0L
                    while (true) {
                        val read = input.read(buf)
                        if (read <= 0) break
                        output.write(buf, 0, read)
                        copied += read
                        if (total > 0 && onProgress != null) {
                            onProgress((copied.toFloat() / total.toFloat()).coerceIn(0f, 1f))
                        }
                    }
                }
            }
        }
    }
}
