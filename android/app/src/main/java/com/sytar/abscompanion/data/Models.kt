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

@Serializable
data class YearReviewPersonalityDto(
    val title: String = "Steady Listener",
    val desc: String = ""
)

@Serializable
data class YearReviewBiggestDayDto(
    val date: String = "",
    val hours: Double = 0.0
)

@Serializable
data class YearReviewTimeOfDayDto(
    val morning: Double = 0.0,
    val afternoon: Double = 0.0,
    val evening: Double = 0.0,
    val night: Double = 0.0
)

@Serializable
data class YearReviewDeviceDto(
    val name: String = "",
    val hours: Double = 0.0,
    val sessions: Int = 0
)

@Serializable
data class YearReviewHabitsDto(
    val totalHours: Double = 0.0,
    val totalDaysEquivalent: Double = 0.0,
    val activeDays: Int = 0,
    val longestStreak: Int = 0,
    val biggestDay: YearReviewBiggestDayDto? = null,
    val favoriteDay: String? = null,
    val listenerPersonality: YearReviewPersonalityDto = YearReviewPersonalityDto(),
    val sessionsCount: Int = 0,
    val peakHoursMonth: Int? = null,
    val monthlyHours: List<Double> = emptyList(),
    val dayOfWeek: Map<String, Double> = emptyMap(),
    val timeOfDay: YearReviewTimeOfDayDto = YearReviewTimeOfDayDto(),
    val devices: List<YearReviewDeviceDto> = emptyList()
)

@Serializable
data class YearReviewBookRefDto(
    val itemId: String = "",
    val title: String = "",
    val author: String = "",
    val duration: Double = 0.0
)

@Serializable
data class YearReviewHallOfFameDto(
    val itemId: String = "",
    val title: String = "",
    val author: String = "",
    val rating: Double = 0.0,
    val review: String = ""
)

@Serializable
data class YearReviewCoverDto(
    val itemId: String = "",
    val title: String = "",
    val author: String = "",
    val rating: Double? = null
)

@Serializable
data class YearReviewRankedDto(
    val name: String = "",
    val books: Int = 0,
    val hours: Double = 0.0
)

@Serializable
data class YearReviewRatingBinDto(
    val star: Double = 0.0,
    val count: Int = 0
)

@Serializable
data class YearReviewCommunityDto(
    val totalListens: Int = 0,
    val totalHours: Double = 0.0,
    val avgRating: Double? = null
)

@Serializable
data class YearReviewBooksDto(
    val totalListens: Int = 0,
    val uniqueBooks: Int = 0,
    val relistens: Int = 0,
    val totalBookHours: Double = 0.0,
    val avgBookHours: Double = 0.0,
    val peakMonth: Int? = null,
    val monthlyFinishes: List<Int> = emptyList(),
    val longestBook: YearReviewBookRefDto? = null,
    val shortestBook: YearReviewBookRefDto? = null,
    val avgRating: Double? = null,
    val ratedCount: Int = 0,
    val criticBadge: YearReviewPersonalityDto = YearReviewPersonalityDto(),
    val ratingDistribution: List<YearReviewRatingBinDto> = emptyList(),
    val hallOfFame: List<YearReviewHallOfFameDto> = emptyList(),
    val showcaseCovers: List<YearReviewCoverDto> = emptyList(),
    val recentFinishedCovers: List<YearReviewCoverDto> = emptyList(),
    val topAuthors: List<YearReviewRankedDto> = emptyList(),
    val topNarrators: List<YearReviewRankedDto> = emptyList(),
    val topSeries: List<YearReviewRankedDto> = emptyList(),
    val community: YearReviewCommunityDto = YearReviewCommunityDto()
)

@Serializable
data class YearReviewResponse(
    val year: Int = 2026,
    val username: String = "",
    val availableYears: List<Int> = emptyList(),
    val hasAbsData: Boolean = false,
    val habits: YearReviewHabitsDto = YearReviewHabitsDto(),
    val books: YearReviewBooksDto = YearReviewBooksDto()
)
