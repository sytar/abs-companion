package com.sytar.abscompanion

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.DirectionsCar
import androidx.compose.material.icons.filled.DownloadDone
import androidx.compose.material.icons.filled.Forward30
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SwapVert
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import coil.Coil
import coil.ImageLoader
import coil.compose.AsyncImage
import com.sytar.abscompanion.data.BookDetailResponse
import com.sytar.abscompanion.data.BookItemDto
import com.sytar.abscompanion.data.CompanionApi
import com.sytar.abscompanion.data.LibraryDto
import com.sytar.abscompanion.data.OfflineStore
import com.sytar.abscompanion.data.PendingSyncAction
import com.sytar.abscompanion.player.PlayerController
import com.sytar.abscompanion.ui.BookDetailScreen
import com.sytar.abscompanion.ui.DrivingModeScreen
import com.sytar.abscompanion.ui.ExpandedPlayerSheet
import com.sytar.abscompanion.ui.SettingsScreen
import com.sytar.abscompanion.ui.YearReviewScreen
import com.sytar.abscompanion.ui.formatClock
import com.sytar.abscompanion.ui.theme.AbsBg
import com.sytar.abscompanion.ui.theme.AbsBgDark
import com.sytar.abscompanion.ui.theme.AbsCompanionTheme
import com.sytar.abscompanion.ui.theme.AbsGold
import com.sytar.abscompanion.ui.theme.AbsGreenBright
import com.sytar.abscompanion.ui.theme.AbsSurface
import com.sytar.abscompanion.ui.theme.AbsSurface2
import com.sytar.abscompanion.ui.theme.AbsText
import com.sytar.abscompanion.ui.theme.AbsTextMuted
import kotlinx.coroutines.launch
import java.io.File
import java.util.Calendar
import java.util.UUID

class MainActivity : ComponentActivity() {
    private lateinit var store: OfflineStore
    private lateinit var api: CompanionApi
    private lateinit var playerController: PlayerController

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* optional notification permission for media controls on Android 13+ */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        store = OfflineStore(this)
        api = CompanionApi(store)
        playerController = PlayerController.getInstance(this, api, store)
        playerController.connect()

        // Share our authenticated OkHttpClient with Coil so cover images load with Bearer auth
        Coil.setImageLoader(
            ImageLoader.Builder(this)
                .okHttpClient { api.okHttpClient }
                .build()
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        setContent {
            AbsCompanionTheme {
                AbsCompanionRoot(
                    store = store,
                    api = api,
                    playerController = playerController
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        playerController.refreshFromService()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AbsCompanionRoot(
    store: OfflineStore,
    api: CompanionApi,
    playerController: PlayerController
) {
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val playerState by playerController.state.collectAsState()
    val downloadProgress by playerController.downloadProgress.collectAsState()

    var isAuthenticated by remember { mutableStateOf(!store.sessionToken.isNullOrBlank() && store.serverUrl.isNotBlank()) }
    var isOnline by remember { mutableStateOf(false) }
    var reconnecting by remember { mutableStateOf(false) }
    var libraries by remember { mutableStateOf<List<LibraryDto>>(emptyList()) }
    var activeLibId by remember { mutableStateOf(store.activeLibraryId) }
    var books by remember { mutableStateOf(store.loadCachedBooks()) }
    var downloadedIds by remember { mutableStateOf(store.listDownloadedBooks().map { it.itemId }.toSet()) }
    var loadingBooks by remember { mutableStateOf(false) }

    var filterMode by remember { mutableStateOf("in_progress") } // in_progress | all | downloaded | finished | rated
    var sortField by remember { mutableStateOf("last_played") } // title | author | last_played | finished | added | rating
    var sortDescending by remember { mutableStateOf(true) }
    var sortMenuExpanded by remember { mutableStateOf(false) }
    var searchOpen by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    var menuExpanded by remember { mutableStateOf(false) }
    var drivingMode by remember { mutableStateOf(false) }
    var expandedPlayerOpen by remember { mutableStateOf(false) }
    var settingsOpen by remember { mutableStateOf(false) }
    var yearReviewOpen by remember { mutableStateOf(false) }
    val seasonalReviewYear = remember {
        val cal = Calendar.getInstance()
        val m = cal.get(Calendar.MONTH)
        val d = cal.get(Calendar.DAY_OF_MONTH)
        when {
            m == Calendar.DECEMBER && d >= 16 -> cal.get(Calendar.YEAR)
            m == Calendar.JANUARY -> cal.get(Calendar.YEAR) - 1
            else -> null
        }
    }
    var yearReviewYear by remember { mutableIntStateOf(seasonalReviewYear ?: Calendar.getInstance().get(Calendar.YEAR)) }
    var yearBannerDismissed by remember(seasonalReviewYear) {
        mutableStateOf(seasonalReviewYear == null || store.isYearReviewBannerDismissed(seasonalReviewYear))
    }
    var pendingSyncCount by remember { mutableStateOf(store.loadPendingQueue().size) }

    fun selectFilterTab(tab: String) {
        if (filterMode == tab) {
            sortDescending = !sortDescending
        } else {
            filterMode = tab
            when (tab) {
                "in_progress" -> {
                    sortField = "last_played"
                    sortDescending = true
                }
                "finished" -> {
                    sortField = "finished"
                    sortDescending = true
                }
                "rated" -> {
                    sortField = "rating"
                    sortDescending = true
                }
                else -> { // all, downloaded
                    sortField = "title"
                    sortDescending = false
                }
            }
        }
    }

    var selectedBook by remember { mutableStateOf<BookItemDto?>(null) }
    var selectedBookDetail by remember { mutableStateOf<BookDetailResponse?>(null) }

    suspend fun flushOfflineQueue(): Int {
        val queue = store.loadPendingQueue()
        if (queue.isEmpty()) return 0
        val remaining = mutableListOf<PendingSyncAction>()
        var synced = 0
        for (action in queue) {
            val ok = runCatching {
                when (action.kind) {
                    "rating" -> api.saveRating(action.itemId, action.rating, action.review, action.isPrivate)
                    "finished" -> api.updateProgress(action.itemId, action.isFinished, action.reset, action.isFinished)
                    "progress" -> {
                        if (action.currentTime > 1.0) {
                            api.updateProgressPosition(action.itemId, action.currentTime, action.duration)
                        }
                    }
                }
            }.isSuccess
            if (ok) synced += 1 else remaining.add(action)
        }
        store.savePendingQueue(remaining)
        pendingSyncCount = remaining.size
        return synced
    }

    suspend fun reconnectAndSync(showFeedback: Boolean = false) {
        if (store.serverUrl.isBlank() || store.sessionToken.isNullOrBlank()) return
        reconnecting = true
        try {
            api.health()
            val me = api.me()
            store.username = me.user.username
            isOnline = true

            val flushed = flushOfflineQueue()

            val libs = api.libraries()
            libraries = libs
            val chosen = libs.firstOrNull { it.id == activeLibId }
                ?: libs.firstOrNull { it.id == me.defaultLibraryId }
                ?: libs.firstOrNull { it.mediaType == "book" }
                ?: libs.firstOrNull()
            if (chosen != null) {
                activeLibId = chosen.id
                store.activeLibraryId = chosen.id
                loadingBooks = true
                val loaded = api.libraryItems(chosen.id)
                books = loaded
                store.saveCachedBooks(loaded)
                if (filterMode == "in_progress") {
                    val hasAnyInProgress = loaded.any { b ->
                        !b.progress.isFinished && (b.progress.isInProgress || b.id == store.lastPlayedItemId || store.getLocalPosition(b.id) >= 60.0)
                    }
                    if (!hasAnyInProgress && loaded.isNotEmpty()) {
                        filterMode = "all"
                        sortField = "title"
                        sortDescending = false
                    }
                }
                loadingBooks = false
            }

            if (showFeedback) {
                val msg = if (flushed > 0) "Reconnected & synced $flushed queued update(s)" else "Connected & synced"
                snackbar.showSnackbar(msg)
            }
        } catch (err: Exception) {
            isOnline = false
            loadingBooks = false
            // Merge any downloaded books even if cache was empty
            if (books.isEmpty()) {
                books = store.listDownloadedBooks().map { d ->
                    BookItemDto(id = d.itemId, title = d.title, author = d.author, duration = d.duration)
                }
            }
            if (showFeedback) {
                snackbar.showSnackbar("Offline: ${err.message ?: "Cannot reach server"}")
            }
        } finally {
            reconnecting = false
        }
    }

    LaunchedEffect(isAuthenticated) {
        if (isAuthenticated) {
            reconnectAndSync(showFeedback = false)
        }
    }

    LaunchedEffect(playerState.error) {
        val err = playerState.error
        if (!err.isNullOrBlank()) {
            snackbar.showSnackbar("Playback: $err")
            playerController.clearError()
        }
    }

    if (!isAuthenticated) {
        LoginScreen(
            initialServerUrl = store.serverUrl,
            api = api,
            store = store,
            onLoggedIn = {
                isAuthenticated = true
                scope.launch { reconnectAndSync(showFeedback = false) }
            }
        )
        return
    }

    if (drivingMode && playerState.active) {
        DrivingModeScreen(
            state = playerState,
            onExit = { drivingMode = false },
            onTogglePlay = { playerController.togglePlayPause() },
            onSeekBy = { playerController.seekBy(it) },
            onSeekTo = { playerController.seekToGlobal(it) },
            onPrevChapter = { playerController.jumpChapter(-1) },
            onNextChapter = { playerController.jumpChapter(1) },
            onCycleSpeed = { playerController.cycleSpeed() },
            onCycleSleep = { playerController.cycleSleepTimer() }
        )
        return
    }

    val filteredBooks = remember(books, filterMode, searchQuery, downloadedIds, sortField, sortDescending) {
        val q = searchQuery.trim().lowercase()
        val filtered = books.filter { b ->
            val matchesSearch = q.isEmpty() ||
                b.title.lowercase().contains(q) ||
                b.author.lowercase().contains(q) ||
                b.series.lowercase().contains(q)
            val matchesFilter = when (filterMode) {
                "in_progress" -> !b.progress.isFinished && (
                    b.progress.isInProgress ||
                    b.id == store.lastPlayedItemId ||
                    store.getLocalPosition(b.id) >= 60.0
                )
                "downloaded" -> downloadedIds.contains(b.id)
                "finished" -> b.progress.isFinished
                "rated" -> b.myRating?.rating != null
                else -> true
            }
            matchesSearch && matchesFilter
        }

        val comparator = Comparator<BookItemDto> { a, b ->
            val cmp = when (sortField) {
                "author" -> a.author.compareTo(b.author, ignoreCase = true)
                    .let { if (it != 0) it else a.title.compareTo(b.title, ignoreCase = true) }
                "last_played" -> {
                    val at = maxOf(
                        a.progress.lastUpdate ?: 0L,
                        a.progress.startedAt ?: 0L,
                        store.getLocalPositionUpdatedAt(a.id)
                    )
                    val bt = maxOf(
                        b.progress.lastUpdate ?: 0L,
                        b.progress.startedAt ?: 0L,
                        store.getLocalPositionUpdatedAt(b.id)
                    )
                    at.compareTo(bt)
                }
                "finished" -> {
                    val af = maxOf(a.myListens?.lastFinishedAt ?: 0L, a.progress.finishedAt ?: 0L)
                    val bf = maxOf(b.myListens?.lastFinishedAt ?: 0L, b.progress.finishedAt ?: 0L)
                    af.compareTo(bf)
                }
                "added" -> a.addedAt.compareTo(b.addedAt)
                "rating" -> (a.myRating?.rating ?: -1.0).compareTo(b.myRating?.rating ?: -1.0)
                else -> a.title.compareTo(b.title, ignoreCase = true)
            }
            val directed = if (sortDescending) -cmp else cmp
            if (directed != 0) directed else a.title.compareTo(b.title, ignoreCase = true)
        }
        filtered.sortedWith(comparator)
    }

    Scaffold(
        containerColor = AbsBg,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = AbsBgDark,
                    titleContentColor = AbsText
                ),
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .clip(CircleShape)
                                .background(if (isOnline) AbsGreenBright else AbsGold)
                        )
                        Text(
                            text = if (isOnline) "ABS Companion" else "ABS Companion (Offline)",
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                },
                actions = {
                    IconButton(onClick = { searchOpen = !searchOpen }) {
                        Icon(Icons.Default.Search, contentDescription = "Search", tint = AbsText)
                    }
                    Box {
                        IconButton(onClick = { sortMenuExpanded = true }) {
                            Icon(Icons.Default.SwapVert, contentDescription = "Sort", tint = AbsText)
                        }
                        DropdownMenu(expanded = sortMenuExpanded, onDismissRequest = { sortMenuExpanded = false }) {
                            listOf(
                                "title" to "Title (A–Z)",
                                "author" to "Author (A–Z)",
                                "last_played" to "Last Listened",
                                "finished" to "Date Finished",
                                "added" to "Recently Added",
                                "rating" to "My Rating"
                            ).forEach { (key, label) ->
                                val active = sortField == key
                                val arrow = if (active) (if (sortDescending) " ↓" else " ↑") else ""
                                DropdownMenuItem(
                                    text = { Text("$label$arrow") },
                                    onClick = {
                                        sortMenuExpanded = false
                                        if (sortField == key) {
                                            sortDescending = !sortDescending
                                        } else {
                                            sortField = key
                                            sortDescending = key != "title" && key != "author"
                                        }
                                    }
                                )
                            }
                        }
                    }
                    IconButton(
                        onClick = { scope.launch { reconnectAndSync(showFeedback = true) } },
                        enabled = !reconnecting
                    ) {
                        Icon(Icons.Default.Refresh, contentDescription = "Reconnect & Sync", tint = AbsGold)
                    }
                    IconButton(onClick = { settingsOpen = true; selectedBook = null }) {
                        Icon(Icons.Default.Settings, contentDescription = "Settings", tint = AbsText)
                    }
                    Box {
                        IconButton(onClick = { menuExpanded = true }) {
                            Icon(Icons.Default.MoreVert, contentDescription = "Menu", tint = AbsText)
                        }
                        DropdownMenu(expanded = menuExpanded, onDismissRequest = { menuExpanded = false }) {
                            DropdownMenuItem(
                                text = { Text("Year in Review") },
                                leadingIcon = { Icon(Icons.Default.AutoAwesome, contentDescription = null, tint = AbsGold) },
                                onClick = {
                                    menuExpanded = false
                                    yearReviewYear = seasonalReviewYear ?: Calendar.getInstance().get(Calendar.YEAR)
                                    yearReviewOpen = true
                                    settingsOpen = false
                                    selectedBook = null
                                }
                            )
                            DropdownMenuItem(
                                text = { Text("Settings") },
                                leadingIcon = { Icon(Icons.Default.Settings, contentDescription = null) },
                                onClick = {
                                    menuExpanded = false
                                    settingsOpen = true
                                    yearReviewOpen = false
                                    selectedBook = null
                                }
                            )
                            DropdownMenuItem(
                                text = { Text("Reconnect & Sync") },
                                leadingIcon = {
                                    Icon(if (isOnline) Icons.Default.CloudDone else Icons.Default.CloudOff, contentDescription = null)
                                },
                                onClick = {
                                    menuExpanded = false
                                    scope.launch { reconnectAndSync(showFeedback = true) }
                                }
                            )
                            if (libraries.size > 1) {
                                libraries.forEach { lib ->
                                    DropdownMenuItem(
                                        text = { Text("Library: ${lib.name}") },
                                        onClick = {
                                            menuExpanded = false
                                            activeLibId = lib.id
                                            store.activeLibraryId = lib.id
                                            scope.launch { reconnectAndSync(showFeedback = false) }
                                        }
                                    )
                                }
                            }
                            DropdownMenuItem(
                                text = { Text("Sign Out (${store.username})") },
                                onClick = {
                                    menuExpanded = false
                                    scope.launch {
                                        playerController.stopAndClose()
                                        api.logout()
                                        store.clearSession()
                                        isAuthenticated = false
                                    }
                                }
                            )
                        }
                    }
                }
            )
        },
        bottomBar = {
            if (playerState.active) {
                Surface(color = AbsBgDark, shadowElevation = 14.dp) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .navigationBarsPadding()
                            .clickable { expandedPlayerOpen = true }
                    ) {
                        LinearProgressIndicator(
                            progress = {
                                if (playerState.duration > 0) {
                                    (playerState.currentTime / playerState.duration).toFloat().coerceIn(0f, 1f)
                                } else 0f
                            },
                            color = AbsGold,
                            trackColor = AbsSurface2,
                            modifier = Modifier.fillMaxWidth().height(3.dp)
                        )
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            if (!playerState.coverUri.isNullOrBlank()) {
                                AsyncImage(
                                    model = playerState.coverUri,
                                    contentDescription = playerState.title,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .size(48.dp)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(AbsSurface2)
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    playerState.title,
                                    color = AbsText,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    if (playerState.loading) "Starting playback…" else "${formatClock(playerState.currentTime)} · ${playerState.currentChapterTitle.ifBlank { playerState.author }}",
                                    color = AbsGold,
                                    fontSize = 12.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Button(
                                onClick = { drivingMode = true },
                                shape = RoundedCornerShape(12.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Color(0xFF3E341D),
                                    contentColor = AbsGold
                                ),
                                modifier = Modifier.height(44.dp)
                            ) {
                                Icon(Icons.Default.DirectionsCar, contentDescription = null, modifier = Modifier.size(20.dp))
                                Spacer(Modifier.width(5.dp))
                                Text("Drive", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                            }
                            Button(
                                onClick = { playerController.togglePlayPause() },
                                shape = CircleShape,
                                contentPadding = PaddingValues(0.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = AbsGold, contentColor = Color(0xFF18140E)),
                                modifier = Modifier.size(48.dp)
                            ) {
                                Icon(
                                    if (playerState.playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                                    contentDescription = if (playerState.playing) "Pause" else "Play",
                                    modifier = Modifier.size(26.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    ) { innerPadding ->
        val activeBook = selectedBook
        if (settingsOpen) {
            Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
                SettingsScreen(
                    store = store,
                    api = api,
                    isOnline = isOnline,
                    reconnecting = reconnecting,
                    pendingSyncCount = pendingSyncCount,
                    downloadedCount = downloadedIds.size,
                    versionName = "1.0.7",
                    onBack = { settingsOpen = false },
                    onForceSync = {
                        scope.launch {
                            playerController.syncNow(force = true)
                            reconnectAndSync(showFeedback = true)
                            pendingSyncCount = store.loadPendingQueue().size
                        }
                    },
                    onServerChanged = { newUrl ->
                        store.serverUrl = newUrl
                        scope.launch {
                            reconnectAndSync(showFeedback = true)
                        }
                    },
                    onSwitchUser = {
                        settingsOpen = false
                        scope.launch {
                            playerController.stopAndClose()
                            api.logout()
                            store.clearSession()
                            isAuthenticated = false
                        }
                    },
                    onClearDownloads = {
                        downloadedIds.forEach { playerController.deleteDownload(it) }
                        downloadedIds = emptySet()
                        scope.launch { snackbar.showSnackbar("Cleared all offline downloads") }
                    }
                )
            }
        } else if (activeBook != null) {
            val isDl = downloadedIds.contains(activeBook.id)
            val localCover = if (isDl) {
                store.getDownloadedBook(activeBook.id)?.coverPath?.let { File(it).toURI().toString() }
            } else null
            Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
                BookDetailScreen(
                    book = activeBook,
                    detail = selectedBookDetail,
                    coverUri = localCover ?: api.coverUrl(activeBook.id),
                    isPlayingThis = playerState.active && playerState.itemId == activeBook.id && playerState.playing,
                    isDownloaded = isDl,
                    downloadFraction = downloadProgress[activeBook.id],
                    onBack = { selectedBook = null },
                    onPlay = {
                        expandedPlayerOpen = true
                        scope.launch { playerController.playBook(activeBook) }
                    },
                    onDownload = {
                        scope.launch {
                            val res = playerController.downloadBook(activeBook)
                            if (res.isSuccess) {
                                downloadedIds = store.listDownloadedBooks().map { it.itemId }.toSet()
                                snackbar.showSnackbar("Downloaded \"${activeBook.title}\" for offline playback")
                            } else {
                                snackbar.showSnackbar("Download failed: ${res.exceptionOrNull()?.message}")
                            }
                        }
                    },
                    onDeleteDownload = {
                        playerController.deleteDownload(activeBook.id)
                        downloadedIds = store.listDownloadedBooks().map { it.itemId }.toSet()
                        scope.launch { snackbar.showSnackbar("Removed offline download") }
                    },
                    onSaveRating = { nextRating, nextReview, nextPrivate ->
                        scope.launch {
                            val ok = runCatching {
                                api.saveRating(activeBook.id, nextRating, nextReview, nextPrivate)
                            }.isSuccess
                            if (ok) {
                                snackbar.showSnackbar("Saved rating & note")
                                reconnectAndSync(showFeedback = false)
                            } else {
                                store.enqueueSyncAction(
                                    PendingSyncAction(
                                        id = UUID.randomUUID().toString(),
                                        kind = "rating",
                                        itemId = activeBook.id,
                                        rating = nextRating,
                                        review = nextReview,
                                        isPrivate = nextPrivate
                                    )
                                )
                                snackbar.showSnackbar("Saved offline — will sync on Reconnect")
                            }
                            selectedBook = null
                        }
                    },
                    onToggleFinished = { nextFinished ->
                        scope.launch {
                            val ok = runCatching { api.updateProgress(activeBook.id, nextFinished) }.isSuccess
                            if (!ok) {
                                store.enqueueSyncAction(
                                    PendingSyncAction(
                                        id = UUID.randomUUID().toString(),
                                        kind = "finished",
                                        itemId = activeBook.id,
                                        isFinished = nextFinished
                                    )
                                )
                                snackbar.showSnackbar("Queued offline — will sync on Reconnect")
                            } else {
                                snackbar.showSnackbar(if (nextFinished) "Marked finished" else "Marked unfinished")
                                reconnectAndSync(showFeedback = false)
                            }
                            selectedBook = null
                        }
                    },
                    onResetProgress = {
                        scope.launch {
                            if (playerState.active && playerState.itemId == activeBook.id) {
                                playerController.stopAndClose()
                            }
                            val ok = runCatching {
                                api.updateProgress(activeBook.id, isFinished = false, reset = true, logListen = false)
                            }.isSuccess
                            if (ok) {
                                snackbar.showSnackbar("Progress cleared")
                                reconnectAndSync(showFeedback = false)
                            } else {
                                snackbar.showSnackbar("Could not reset while offline")
                            }
                            selectedBook = null
                        }
                    }
                )
            }
        } else if (yearReviewOpen) {
            Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
                YearReviewScreen(
                    initialYear = yearReviewYear,
                    api = api,
                    onBack = { yearReviewOpen = false },
                    onOpenBook = { itemId ->
                        val found = books.firstOrNull { it.id == itemId }
                            ?: BookItemDto(id = itemId, title = "Loading…")
                        selectedBook = found
                        selectedBookDetail = null
                        scope.launch {
                            val detail = runCatching { api.bookDetail(itemId) }.getOrNull()
                            if (detail != null) {
                                selectedBook = detail.item
                                selectedBookDetail = detail
                            }
                        }
                    }
                )
            }
        } else {
            Column(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
            if (seasonalReviewYear != null && !yearBannerDismissed) {
                Surface(
                    color = Color(0xFF332B1D),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 6.dp)
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                Icons.Default.AutoAwesome,
                                contentDescription = null,
                                tint = AbsGold,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                "Your $seasonalReviewYear Year in Review is ready!",
                                color = AbsGold,
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(
                                "Habits, top books & highlights",
                                color = AbsTextMuted,
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                            TextButton(
                                onClick = {
                                    store.dismissYearReviewBanner(seasonalReviewYear)
                                    yearBannerDismissed = true
                                },
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp),
                                modifier = Modifier.height(30.dp)
                            ) {
                                Text("Dismiss", color = AbsTextMuted, fontSize = 12.sp)
                            }
                            Button(
                                onClick = {
                                    yearReviewYear = seasonalReviewYear
                                    yearReviewOpen = true
                                },
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = AbsGold, contentColor = Color(0xFF18140E)),
                                modifier = Modifier.height(30.dp)
                            ) {
                                Text("View", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
            if (searchOpen) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("Search title, author, series…") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)
                )
            }

            // Compact horizontal filter chips
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                listOf(
                    "in_progress" to "In Progress",
                    "all" to "All (${books.size})",
                    "downloaded" to "Offline (${downloadedIds.size})",
                    "finished" to "Finished",
                    "rated" to "Rated"
                ).forEach { (key, label) ->
                    val isSelected = filterMode == key
                    val chipText = if (isSelected) {
                        "$label ${if (sortDescending) "↓" else "↑"}"
                    } else label
                    FilterChip(
                        selected = isSelected,
                        onClick = { selectFilterTab(key) },
                        label = { Text(chipText) }
                    )
                }
            }

            if (loadingBooks && books.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = AbsGold)
                }
            } else {
                LazyColumn(
                    contentPadding = PaddingValues(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(filteredBooks, key = { it.id }) { book ->
                        val isDl = downloadedIds.contains(book.id)
                        val localCover = if (isDl) {
                            store.getDownloadedBook(book.id)?.coverPath?.let { File(it).toURI().toString() }
                        } else null
                        val coverUri = localCover ?: api.coverUrl(book.id)
                        val isPlayingThis = playerState.active && playerState.itemId == book.id && playerState.playing

                        Surface(
                            color = AbsSurface,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    selectedBook = book
                                    selectedBookDetail = null
                                    scope.launch {
                                        selectedBookDetail = runCatching { api.bookDetail(book.id) }.getOrNull()
                                    }
                                }
                        ) {
                            Row(
                                modifier = Modifier.padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                AsyncImage(
                                    model = coverUri,
                                    contentDescription = book.title,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .size(64.dp)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(AbsSurface2)
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        book.title,
                                        color = AbsText,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 15.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        book.author,
                                        color = AbsTextMuted,
                                        fontSize = 13.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        book.myRating?.rating?.let {
                                            Text("★ $it", color = AbsGold, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                        }
                                        if (book.progress.isFinished) {
                                            Icon(Icons.Default.CheckCircle, contentDescription = "Finished", tint = AbsGreenBright, modifier = Modifier.size(15.dp))
                                        } else if (book.progress.isInProgress) {
                                            Text("${(book.progress.progress * 100).toInt()}%", color = AbsGold, fontSize = 12.sp)
                                        }
                                        if (isDl) {
                                            Icon(Icons.Default.DownloadDone, contentDescription = "Downloaded", tint = AbsGreenBright, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                                IconButton(
                                    onClick = {
                                        expandedPlayerOpen = true
                                        scope.launch { playerController.playBook(book) }
                                    },
                                    modifier = Modifier
                                        .clip(CircleShape)
                                        .background(if (isPlayingThis) AbsGold else AbsSurface2)
                                        .size(40.dp)
                                ) {
                                    Icon(
                                        if (isPlayingThis) Icons.Default.Pause else Icons.Default.PlayArrow,
                                        contentDescription = "Play",
                                        tint = if (isPlayingThis) Color(0xFF18140E) else AbsText
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
        }
    }

    if (expandedPlayerOpen && playerState.active) {
        ExpandedPlayerSheet(
            state = playerState,
            onCollapse = { expandedPlayerOpen = false },
            onOpenDrivingMode = {
                expandedPlayerOpen = false
                drivingMode = true
            },
            onOpenBookDetails = {
                expandedPlayerOpen = false
                val match = books.firstOrNull { it.id == playerState.itemId }
                if (match != null) {
                    settingsOpen = false
                    selectedBook = match
                    selectedBookDetail = null
                    scope.launch {
                        selectedBookDetail = runCatching { api.bookDetail(match.id) }.getOrNull()
                    }
                }
            },
            onTogglePlay = { playerController.togglePlayPause() },
            onSeekBy = { playerController.seekBy(it) },
            onSeekTo = { playerController.seekToGlobal(it) },
            onPrevChapter = { playerController.jumpChapter(-1) },
            onNextChapter = { playerController.jumpChapter(1) },
            onCycleSpeed = { playerController.cycleSpeed() },
            onCycleSleep = { playerController.cycleSleepTimer() },
            onStopAndClose = {
                expandedPlayerOpen = false
                scope.launch { playerController.stopAndClose() }
            }
        )
    }
}

@Composable
private fun LoginScreen(
    initialServerUrl: String,
    api: CompanionApi,
    store: OfflineStore,
    onLoggedIn: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var serverUrl by remember { mutableStateOf(initialServerUrl) }
    var username by remember { mutableStateOf(store.username) }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(AbsBg)
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text("ABS Companion", color = AbsText, fontSize = 26.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Text(
            "Connect to your ABS Companion Docker server over LAN or VPN",
            color = AbsTextMuted,
            fontSize = 14.sp
        )
        Spacer(Modifier.height(24.dp))

        OutlinedTextField(
            value = serverUrl,
            onValueChange = { serverUrl = it },
            label = { Text("ABS Companion Server URL") },
            placeholder = { Text("http://192.168.1.50:13379") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(
            value = username,
            onValueChange = { username = it },
            label = { Text("Audiobookshelf Username") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("Password") },
            visualTransformation = PasswordVisualTransformation(),
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )

        if (error != null) {
            Spacer(Modifier.height(12.dp))
            Text(error!!, color = Color(0xFFFF8080), fontSize = 13.sp)
        }

        Spacer(Modifier.height(20.dp))
        Button(
            onClick = {
                scope.launch {
                    loading = true
                    error = null
                    try {
                        val normalized = api.normalizedBaseUrl(serverUrl)
                        api.health(baseOverride = normalized)
                        store.serverUrl = normalized
                        val resp = api.login(username.trim(), password)
                        if (resp.sessionToken.isBlank()) {
                            throw IllegalStateException("Server did not return a mobile sessionToken (update server first)")
                        }
                        store.sessionToken = resp.sessionToken
                        store.username = resp.user.username
                        onLoggedIn()
                    } catch (err: Exception) {
                        error = err.message ?: "Connection failed"
                    } finally {
                        loading = false
                    }
                }
            },
            enabled = !loading && serverUrl.isNotBlank() && username.isNotBlank() && password.isNotBlank(),
            colors = ButtonDefaults.buttonColors(containerColor = AbsGold, contentColor = Color(0xFF18140E)),
            modifier = Modifier.fillMaxWidth().height(50.dp)
        ) {
            Text(if (loading) "Connecting…" else "Connect & Sign In", fontWeight = FontWeight.Bold)
        }
    }
}
