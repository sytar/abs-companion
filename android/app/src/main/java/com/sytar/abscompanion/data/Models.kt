package com.sytar.abscompanion.data

import kotlinx.serialization.Serializable

@Serializable
data class HealthResponse(
    val ok: Boolean = false,
    val configured: Boolean = true,
    val appTitle: String = "ABS Companion",
    val absPublicUrl: String = ""
)

@Serializable
data class UserDto(
    val id: String = "",
    val username: String = "",
    val type: String = "user",
    val canUpdateAbs: Boolean = false
)

@Serializable
data class LoginResponse(
    val sessionToken: String = "",
    val user: UserDto = UserDto(),
    val defaultLibraryId: String? = null,
    val absPublicUrl: String = ""
)

@Serializable
data class MeResponse(
    val user: UserDto = UserDto(),
    val defaultLibraryId: String? = null,
    val absPublicUrl: String = "",
    val appTitle: String = "ABS Companion"
)

@Serializable
data class LibraryDto(
    val id: String = "",
    val name: String = "",
    val mediaType: String = "book"
)

@Serializable
data class LibrariesResponse(
    val libraries: List<LibraryDto> = emptyList()
)

@Serializable
data class ProgressDto(
    val isFinished: Boolean = false,
    val isInProgress: Boolean = false,
    val progress: Double = 0.0,
    val currentTime: Double = 0.0,
    val duration: Double = 0.0,
    val startedAt: Long? = null,
    val finishedAt: Long? = null,
    val lastUpdate: Long? = null
)

@Serializable
data class MyListensSummaryDto(
    val listenCount: Int = 0,
    val lastFinishedAt: Long? = null
)

@Serializable
data class RatingDto(
    val rating: Double? = null,
    val review: String = "",
    val isPrivate: Boolean = false,
    val updatedAt: Long? = null
)

@Serializable
data class HouseholdSummaryDto(
    val avgRating: Double? = null,
    val ratingCount: Int = 0
)

@Serializable
data class CommunityRatingDto(
    val userId: String = "",
    val username: String = "",
    val rating: Double? = null,
    val review: String = "",
    val isPrivate: Boolean = false,
    val isOwn: Boolean = false,
    val updatedAt: Long? = null
)

@Serializable
data class BookItemDto(
    val id: String = "",
    val libraryId: String = "",
    val title: String = "Untitled",
    val author: String = "Unknown Author",
    val narrator: String = "",
    val series: String = "",
    val duration: Double = 0.0,
    val description: String = "",
    val addedAt: Long = 0L,
    val progress: ProgressDto = ProgressDto(),
    val myRating: RatingDto? = null,
    val myListens: MyListensSummaryDto? = null,
    val household: HouseholdSummaryDto = HouseholdSummaryDto()
)

@Serializable
data class LibraryItemsResponse(
    val items: List<BookItemDto> = emptyList()
)

@Serializable
data class BookDetailResponse(
    val item: BookItemDto = BookItemDto(),
    val progress: ProgressDto = ProgressDto(),
    val myRating: RatingDto? = null,
    val myListens: MyListensSummaryDto? = null,
    val household: HouseholdSummaryDto = HouseholdSummaryDto(),
    val householdRatings: List<CommunityRatingDto> = emptyList()
)

@Serializable
data class ChapterDto(
    val start: Double = 0.0,
    val end: Double = 0.0,
    val title: String = ""
)

@Serializable
data class AudioTrackDto(
    val index: Int = 1,
    val startOffset: Double = 0.0,
    val duration: Double = 0.0,
    val title: String = "",
    val mimeType: String = "audio/mpeg",
    val streamUrl: String = ""
)

@Serializable
data class PlaybackSessionResponse(
    val sessionId: String = "",
    val libraryItemId: String = "",
    val displayTitle: String = "",
    val displayAuthor: String = "",
    val duration: Double = 0.0,
    val currentTime: Double = 0.0,
    val chapters: List<ChapterDto> = emptyList(),
    val tracks: List<AudioTrackDto> = emptyList()
)

@Serializable
data class DownloadedTrack(
    val index: Int,
    val startOffset: Double,
    val duration: Double,
    val title: String,
    val mimeType: String,
    val localPath: String
)

@Serializable
data class DownloadedBook(
    val itemId: String,
    val title: String,
    val author: String,
    val duration: Double,
    val coverPath: String? = null,
    val chapters: List<ChapterDto> = emptyList(),
    val tracks: List<DownloadedTrack> = emptyList(),
    val downloadedAt: Long = System.currentTimeMillis()
)

@Serializable
data class PendingSyncAction(
    val id: String,
    val kind: String, // "rating" | "progress" | "finished"
    val itemId: String,
    val rating: Double? = null,
    val review: String? = null,
    val isPrivate: Boolean = false,
    val currentTime: Double = 0.0,
    val duration: Double = 0.0,
    val isFinished: Boolean = false,
    val reset: Boolean = false,
    val createdAt: Long = System.currentTimeMillis()
)

@Serializable
data class PersistedTrack(
    val index: Int,
    val startOffset: Double,
    val duration: Double,
    val uriString: String,
    val title: String
)

@Serializable
data class ActivePlaybackSnapshot(
    val itemId: String,
    val sessionId: String? = null,
    val title: String = "",
    val author: String = "",
    val coverUri: String? = null,
    val duration: Double = 0.0,
    val isOffline: Boolean = false,
    val chapters: List<ChapterDto> = emptyList(),
    val tracks: List<PersistedTrack> = emptyList()
)

@Serializable
data class RecoveryBookmark(
    val itemId: String,
    val positionSec: Double,
    val chapterTitle: String = "",
    val savedAtMs: Long = System.currentTimeMillis()
)
