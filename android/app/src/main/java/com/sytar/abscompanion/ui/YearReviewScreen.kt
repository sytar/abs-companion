package com.sytar.abscompanion.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.sytar.abscompanion.data.CompanionApi
import com.sytar.abscompanion.data.YearReviewCoverDto
import com.sytar.abscompanion.data.YearReviewRankedDto
import com.sytar.abscompanion.data.YearReviewResponse
import com.sytar.abscompanion.ui.theme.AbsAccent
import com.sytar.abscompanion.ui.theme.AbsBg
import com.sytar.abscompanion.ui.theme.AbsBgDark
import com.sytar.abscompanion.ui.theme.AbsGold
import com.sytar.abscompanion.ui.theme.AbsGreen
import com.sytar.abscompanion.ui.theme.AbsGreenBright
import com.sytar.abscompanion.ui.theme.AbsSurface
import com.sytar.abscompanion.ui.theme.AbsSurface2
import com.sytar.abscompanion.ui.theme.AbsText
import com.sytar.abscompanion.ui.theme.AbsTextMuted
import java.util.Locale

private val MONTHS_SHORT = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
private val DAYS_ORDER = listOf("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")

private val PosterTeal = Color(0xFF176D7C)
private val PosterTealLight = Color(0xFF4EC5DA)
private val PosterPurple = Color(0xFF7B5FC2)
private val PosterPurpleTint = Color(0x268368C7)
private val PosterBlue = Color(0xFF336EB5)
private val PosterBlueTint = Color(0x263D79C2)
private val PosterOrange = Color(0xFFF09A4E)
private val PosterDotColors = listOf(PosterOrange, AbsGold, PosterTealLight, AbsGreenBright, Color(0xFFA78BFA))

private fun fmtRating(v: Double): String =
    if (v % 1.0 == 0.0) String.format(Locale.US, "%.0f", v) else String.format(Locale.US, "%.1f", v)

private fun fmtDurationCompact(sec: Double): String {
    val totalMin = (sec / 60.0).toInt().coerceAtLeast(0)
    val h = totalMin / 60
    val m = totalMin % 60
    return if (h > 0) "${h}h ${m}m" else "${m}m"
}

@Composable
fun YearReviewScreen(
    initialYear: Int,
    api: CompanionApi,
    onBack: () -> Unit,
    onOpenBook: (String) -> Unit
) {
    var selectedYear by remember(initialYear) { mutableIntStateOf(initialYear) }
    var subView by remember { mutableStateOf("poster") } // poster | habits | books
    var data by remember { mutableStateOf<YearReviewResponse?>(null) }
    var loading by remember { mutableStateOf(true) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var yearMenuOpen by remember { mutableStateOf(false) }

    LaunchedEffect(selectedYear) {
        loading = true
        errorMsg = null
        runCatching { api.yearInReview(selectedYear) }
            .onSuccess { res ->
                data = res
                loading = false
            }
            .onFailure { err ->
                errorMsg = err.message ?: "Unable to load Year in Review"
                loading = false
            }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(AbsBg)
    ) {
        // Compact header bar
        Surface(color = AbsBgDark, shadowElevation = 4.dp) {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    IconButton(onClick = onBack, modifier = Modifier.size(38.dp)) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = AbsText)
                    }
                    Text(
                        text = "$selectedYear Review",
                        color = AbsText,
                        fontWeight = FontWeight.Bold,
                        fontSize = 17.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )

                    // Year dropdown
                    val years = (data?.availableYears ?: emptyList()).ifEmpty { listOf(selectedYear) }
                    Box {
                        OutlinedButton(
                            onClick = { yearMenuOpen = true },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                            modifier = Modifier.height(34.dp)
                        ) {
                            Text("$selectedYear", fontSize = 13.sp, color = AbsText)
                            Icon(Icons.Default.ArrowDropDown, contentDescription = null, tint = AbsText, modifier = Modifier.size(18.dp))
                        }
                        DropdownMenu(expanded = yearMenuOpen, onDismissRequest = { yearMenuOpen = false }) {
                            years.forEach { yr ->
                                DropdownMenuItem(
                                    text = { Text("$yr") },
                                    onClick = {
                                        yearMenuOpen = false
                                        selectedYear = yr
                                    }
                                )
                            }
                        }
                    }

                    // Poster / Details toggle
                    Button(
                        onClick = { subView = if (subView == "poster") "habits" else "poster" },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (subView == "poster") AbsSurface2 else AbsGold,
                            contentColor = if (subView == "poster") AbsText else Color(0xFF18140E)
                        ),
                        modifier = Modifier.height(34.dp)
                    ) {
                        Icon(
                            if (subView == "poster") Icons.Default.BarChart else Icons.Default.AutoAwesome,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            if (subView == "poster") "Details" else "Poster",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                if (subView != "poster") {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(start = 8.dp, end = 8.dp, top = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        FilterChip(
                            selected = subView == "habits",
                            onClick = { subView = "habits" },
                            label = { Text("Listening Habits", fontSize = 12.sp) },
                            modifier = Modifier.weight(1f)
                        )
                        FilterChip(
                            selected = subView == "books",
                            onClick = { subView = "books" },
                            label = { Text("Books & Server", fontSize = 12.sp) },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        }

        when {
            loading -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        CircularProgressIndicator(color = AbsGold)
                        Text("Building $selectedYear Year in Review…", color = AbsTextMuted, fontSize = 14.sp)
                    }
                }
            }
            errorMsg != null || data == null -> {
                Box(modifier = Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(errorMsg ?: "Unable to load Year in Review.", color = AbsTextMuted, textAlign = TextAlign.Center)
                        Button(onClick = {
                            val yr = selectedYear
                            selectedYear = -1
                            selectedYear = yr
                        }) {
                            Text("Retry")
                        }
                    }
                }
            }
            subView == "poster" -> {
                PosterContent(
                    data = data!!,
                    api = api,
                    onOpenBook = onOpenBook,
                    onOpenDetails = { subView = "habits" }
                )
            }
            subView == "habits" -> {
                HabitsDetailsContent(data = data!!)
            }
            else -> {
                BooksDetailsContent(data = data!!, api = api, onOpenBook = onOpenBook)
            }
        }
    }
}

@Composable
private fun PosterContent(
    data: YearReviewResponse,
    api: CompanionApi,
    onOpenBook: (String) -> Unit,
    onOpenDetails: () -> Unit
) {
    val h = data.habits
    val b = data.books
    val hoursShown = if (h.totalHours > 0.0) h.totalHours else b.totalBookHours
    val showcase = b.showcaseCovers.ifEmpty {
        b.hallOfFame.map { YearReviewCoverDto(it.itemId, it.title, it.author, it.rating) }
    }.take(10)
    val recentCovers = b.recentFinishedCovers.ifEmpty { showcase }.take(8)
    val peakMonthIdx = h.peakHoursMonth ?: b.peakMonth
    val peakMonthName = peakMonthIdx?.let { MONTHS_SHORT.getOrNull(it) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Masthead & Dots
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("ABS Companion", color = AbsText, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    repeat(12) { idx ->
                        Box(
                            modifier = Modifier
                                .size(8.dp)
                                .clip(CircleShape)
                                .background(PosterDotColors[idx % PosterDotColors.size])
                        )
                    }
                }
            }
        }

        // Bold Teal Year in Review Hero Banner
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(Brush.horizontalGradient(listOf(Color(0xFF135A68), PosterTeal, Color(0xFF165E6D))))
                    .padding(horizontal = 16.dp, vertical = 16.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center
                ) {
                    Text(
                        text = "${data.year}",
                        color = Color.White,
                        fontSize = 36.sp,
                        fontWeight = FontWeight.Black
                    )
                    Spacer(Modifier.width(14.dp))
                    Box(modifier = Modifier.width(2.dp).height(38.dp).background(Color.White.copy(alpha = 0.45f)))
                    Spacer(Modifier.width(14.dp))
                    Column {
                        Text(
                            text = "YEAR IN REVIEW",
                            color = Color.White,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Light,
                            letterSpacing = 2.sp
                        )
                        if (data.username.isNotBlank()) {
                            Text(
                                text = "@${data.username}",
                                color = Color.White.copy(alpha = 0.8f),
                                fontSize = 12.sp
                            )
                        }
                    }
                }
            }
        }

        // Top Books & Favorites Mosaic (2 featured hero covers + 4-col grid underneath)
        item {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(12.dp))
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(PosterPurple)
                        .padding(vertical = 8.dp, horizontal = 12.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        "Top Books & Favorites of ${data.year}",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp
                    )
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(PosterPurpleTint)
                        .padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (showcase.isEmpty()) {
                        Text(
                            "Rate or finish books in ${data.year} to fill your cover showcase!",
                            color = AbsTextMuted,
                            fontSize = 13.sp,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp)
                        )
                    } else {
                        val heroes = showcase.take(2)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            heroes.forEach { cov ->
                                PosterCoverTile(
                                    cover = cov,
                                    coverUrl = api.coverUrl(cov.itemId),
                                    modifier = Modifier.weight(1f).aspectRatio(1f),
                                    onClick = { onOpenBook(cov.itemId) }
                                )
                            }
                            if (heroes.size == 1) Spacer(Modifier.weight(1f))
                        }
                        val rest = showcase.drop(2)
                        if (rest.isNotEmpty()) {
                            CoverGridRows(
                                covers = rest,
                                columns = 4,
                                api = api,
                                onOpenBook = onOpenBook
                            )
                        }
                    }
                }
            }
        }

        // Big Number Callouts (Hours Listened + Books & Rating)
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Surface(
                    color = AbsSurface,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text("${hoursShown}h", color = PosterTealLight, fontSize = 26.sp, fontWeight = FontWeight.Black)
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Hours listened · ≈ ${h.totalDaysEquivalent} full days",
                            color = AbsTextMuted,
                            fontSize = 12.sp,
                            lineHeight = 16.sp
                        )
                    }
                }
                Surface(
                    color = AbsSurface,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(
                            "${b.uniqueBooks} ${if (b.uniqueBooks == 1) "BOOK" else "BOOKS"}",
                            color = PosterOrange,
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Black
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            if (b.avgRating != null) "★ ${fmtRating(b.avgRating)} avg · ${b.criticBadge.title}"
                            else "${b.totalListens} listens (${b.relistens} re-listens)",
                            color = AbsTextMuted,
                            fontSize = 12.sp,
                            lineHeight = 16.sp
                        )
                    }
                }
            }
        }

        // Top Five Authors Card
        item {
            Surface(color = AbsSurface, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("TOP FIVE AUTHORS", color = PosterOrange, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, letterSpacing = 0.8.sp)
                    if (b.topAuthors.isEmpty()) {
                        Text("Finish books in ${data.year} to see your top authors.", color = AbsTextMuted, fontSize = 13.sp)
                    } else {
                        b.topAuthors.take(5).forEach { a ->
                            PosterBulletRow(
                                bulletColor = PosterOrange,
                                text = "${a.name} (${a.books} ${if (a.books == 1) "book" else "books"} · ${a.hours}h)"
                            )
                        }
                    }
                }
            }
        }

        // Listening Highlights Card
        item {
            val bullets = buildList {
                if (h.listenerPersonality.title.isNotBlank()) {
                    add("${h.listenerPersonality.title} — ${h.listenerPersonality.desc}")
                }
                if (h.longestStreak > 0) {
                    add("${h.longestStreak}-day longest streak across ${h.activeDays} active days")
                }
                h.biggestDay?.let { bd ->
                    add("Biggest binge day: ${bd.hours}h on ${bd.date}")
                }
                h.favoriteDay?.let { fd ->
                    add("Favorite day of the week: $fd")
                }
                peakMonthName?.let { pm ->
                    add("Peak listening month: $pm ${data.year}")
                }
            }
            Surface(color = AbsSurface, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("LISTENING HIGHLIGHTS", color = AbsGreenBright, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, letterSpacing = 0.8.sp)
                    if (bullets.isEmpty()) {
                        Text("Enable Audiobookshelf API history in web Settings to unlock daily listening highlights.", color = AbsTextMuted, fontSize = 13.sp)
                    } else {
                        bullets.forEach { line ->
                            PosterBulletRow(bulletColor = AbsGreenBright, text = line)
                        }
                    }
                }
            }
        }

        // Books Finished & Listened Collage
        if (recentCovers.isNotEmpty()) {
            item {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(12.dp))
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(PosterBlue)
                            .padding(vertical = 8.dp, horizontal = 12.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            "Books Finished & Listened in ${data.year}",
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp
                        )
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(PosterBlueTint)
                            .padding(10.dp)
                    ) {
                        CoverGridRows(covers = recentCovers, columns = 4, api = api, onOpenBook = onOpenBook)
                    }
                }
            }
        }

        // Marathon & Sprint Spotlight Card with Floating Streak Badge
        item {
            Box(modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) {
                Surface(
                    color = AbsSurface,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 12.dp, top = 12.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(start = 34.dp, end = 14.dp, top = 14.dp, bottom = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            if (h.longestStreak > 0) "LONGEST STREAK & MILESTONES" else "YEAR MILESTONES",
                            color = AbsGold,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 11.sp,
                            letterSpacing = 0.8.sp
                        )
                        b.longestBook?.let { lb ->
                            Text(
                                "🏆 Longest: ${lb.title} (${fmtDurationCompact(lb.duration)})",
                                color = AbsText,
                                fontSize = 13.sp,
                                modifier = Modifier.clickable { onOpenBook(lb.itemId) }
                            )
                        }
                        b.shortestBook?.let { sb ->
                            Text(
                                "⚡ Shortest: ${sb.title} (${fmtDurationCompact(sb.duration)})",
                                color = AbsText,
                                fontSize = 13.sp,
                                modifier = Modifier.clickable { onOpenBook(sb.itemId) }
                            )
                        }
                        if (b.longestBook == null && b.shortestBook == null) {
                            Text(
                                "Community total: ${b.community.totalListens} listens (${b.community.totalHours}h)",
                                color = AbsTextMuted,
                                fontSize = 13.sp
                            )
                        }
                    }
                }
                Box(
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .background(AbsGreenBright),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        if (h.longestStreak > 0) "${h.longestStreak}d" else "${b.totalListens}",
                        color = Color(0xFF102014),
                        fontWeight = FontWeight.Black,
                        fontSize = 14.sp
                    )
                }
            }
        }

        // Top Voices & Series
        val voices = buildList {
            b.topNarrators.take(3).forEach { n -> add("Narrator: ${n.name} (${n.books} ${if (n.books == 1) "book" else "books"})") }
            b.topSeries.take(3).forEach { s -> add("Series: ${s.name} (${s.books} ${if (s.books == 1) "book" else "books"})") }
        }
        if (voices.isNotEmpty()) {
            item {
                Surface(color = AbsSurface, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("TOP VOICES & SERIES", color = Color(0xFFA78BFA), fontWeight = FontWeight.ExtraBold, fontSize = 14.sp, letterSpacing = 0.8.sp)
                        voices.forEach { line ->
                            PosterBulletRow(bulletColor = Color(0xFFA78BFA), text = line)
                        }
                    }
                }
            }
        }

        // Full-width View Full Details button
        item {
            Button(
                onClick = onOpenDetails,
                colors = ButtonDefaults.buttonColors(containerColor = AbsGold, contentColor = Color(0xFF18140E)),
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth().height(46.dp)
            ) {
                Icon(Icons.Default.BarChart, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("View Full Details & Charts →", fontWeight = FontWeight.Bold, fontSize = 14.sp)
            }
        }
    }
}

@Composable
private fun CoverGridRows(
    covers: List<YearReviewCoverDto>,
    columns: Int,
    api: CompanionApi,
    onOpenBook: (String) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        covers.chunked(columns).forEach { rowItems ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                rowItems.forEach { cov ->
                    PosterCoverTile(
                        cover = cov,
                        coverUrl = api.coverUrl(cov.itemId),
                        modifier = Modifier.weight(1f).aspectRatio(1f),
                        onClick = { onOpenBook(cov.itemId) }
                    )
                }
                repeat(columns - rowItems.size) {
                    Spacer(Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun PosterCoverTile(
    cover: YearReviewCoverDto,
    coverUrl: String,
    modifier: Modifier,
    onClick: () -> Unit
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(6.dp))
            .background(AbsBgDark)
            .border(1.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(6.dp))
            .clickable(onClick = onClick)
    ) {
        AsyncImage(
            model = coverUrl,
            contentDescription = cover.title,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize()
        )
        cover.rating?.let { r ->
            Box(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(4.dp)
                    .clip(RoundedCornerShape(4.dp))
                    .background(Color(0xDE141414))
                    .padding(horizontal = 5.dp, vertical = 2.dp)
            ) {
                Text("★ ${fmtRating(r)}", color = AbsGold, fontSize = 10.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun PosterBulletRow(bulletColor: Color, text: String) {
    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("•", color = bulletColor, fontWeight = FontWeight.Black, fontSize = 15.sp)
        Text(text, color = AbsText, fontSize = 13.sp, lineHeight = 18.sp)
    }
}

@Composable
private fun HabitsDetailsContent(data: YearReviewResponse) {
    val h = data.habits
    val maxMonth = (h.monthlyHours.maxOrNull() ?: 0.0).coerceAtLeast(1.0)
    val maxDow = (DAYS_ORDER.maxOfOrNull { h.dayOfWeek[it] ?: 0.0 } ?: 0.0).coerceAtLeast(1.0)
    val todItems = listOf(
        "Morning (5am–12pm)" to h.timeOfDay.morning,
        "Afternoon (12pm–5pm)" to h.timeOfDay.afternoon,
        "Evening (5pm–10pm)" to h.timeOfDay.evening,
        "Late Night (10pm–5am)" to h.timeOfDay.night
    )
    val maxTod = (todItems.maxOfOrNull { it.second } ?: 0.0).coerceAtLeast(1.0)
    val maxDev = (h.devices.maxOfOrNull { it.hours } ?: 0.0).coerceAtLeast(1.0)

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        if (!data.hasAbsData) {
            item {
                Surface(color = Color(0x33E55353), shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                    Text(
                        "Audiobookshelf API history is disabled or unreachable. Enable it in web Settings → Audiobookshelf API Connection to populate listening streaks & charts.",
                        color = AbsText,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }
        }

        // 2-col KPI grid
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiBox("HOURS LISTENED", "${h.totalHours}h", "≈ ${h.totalDaysEquivalent} full days", AbsGold, Modifier.weight(1f))
                    KpiBox("LONGEST STREAK", "${h.longestStreak}d", "${h.activeDays} active days", AbsText, Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiBox("BIGGEST DAY", h.biggestDay?.let { "${it.hours}h" } ?: "—", h.biggestDay?.date ?: "No sessions", AbsText, Modifier.weight(1f))
                    KpiBox("FAVORITE DAY", h.favoriteDay ?: "—", "${h.sessionsCount} sessions", AbsGreenBright, Modifier.weight(1f))
                }
            }
        }

        // Monthly Listening Hours
        item {
            DetailPanelCard("Monthly Listening Hours (${data.year})") {
                MONTHS_SHORT.forEachIndexed { idx, label ->
                    val hrs = h.monthlyHours.getOrNull(idx) ?: 0.0
                    HorizontalBarRow(label, "${hrs}h", (hrs / maxMonth).toFloat(), AbsGreen)
                }
            }
        }

        // Day of Week
        item {
            DetailPanelCard("Day of Week") {
                DAYS_ORDER.forEach { day ->
                    val hrs = h.dayOfWeek[day] ?: 0.0
                    HorizontalBarRow(day.take(3), "${hrs}h", (hrs / maxDow).toFloat(), AbsGold)
                }
            }
        }

        // Time of Day
        item {
            DetailPanelCard("Time of Day · ${h.listenerPersonality.title}") {
                todItems.forEach { (label, hrs) ->
                    StackedBarRow(label, "${hrs}h", (hrs / maxTod).toFloat(), AbsAccent)
                }
            }
        }

        // Apps & Devices
        if (h.devices.isNotEmpty()) {
            item {
                DetailPanelCard("Apps & Devices Used (${data.year})") {
                    h.devices.forEach { d ->
                        StackedBarRow(d.name, "${d.hours}h (${d.sessions})", (d.hours / maxDev).toFloat(), AbsGreenBright)
                    }
                }
            }
        }
    }
}

@Composable
private fun BooksDetailsContent(
    data: YearReviewResponse,
    api: CompanionApi,
    onOpenBook: (String) -> Unit
) {
    val b = data.books
    val maxMonthFin = (b.monthlyFinishes.maxOrNull() ?: 0).coerceAtLeast(1)
    val maxRatingBin = (b.ratingDistribution.maxOfOrNull { it.count } ?: 0).coerceAtLeast(1)

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiBox("BOOKS FINISHED", "${b.uniqueBooks}", "${b.totalListens} listens (${b.relistens} re-listens)", AbsText, Modifier.weight(1f))
                    KpiBox("BOOK HOURS", "${b.totalBookHours}h", "Avg ${b.avgBookHours}h / book", AbsText, Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiBox("AVG RATING", b.avgRating?.let { "★ ${fmtRating(it)}" } ?: "—", b.criticBadge.title, AbsGold, Modifier.weight(1f))
                    KpiBox("SERVER TOTAL", "${b.community.totalListens}", "${b.community.totalHours}h across users", AbsGreenBright, Modifier.weight(1f))
                }
            }
        }

        if (b.hallOfFame.isNotEmpty()) {
            item {
                DetailPanelCard("Top-Rated Hall of Fame (${data.year})") {
                    b.hallOfFame.forEach { hof ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(AbsSurface2)
                                .clickable { onOpenBook(hof.itemId) }
                                .padding(10.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.Top
                        ) {
                            AsyncImage(
                                model = api.coverUrl(hof.itemId),
                                contentDescription = hof.title,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.size(52.dp).clip(RoundedCornerShape(6.dp)).background(AbsBgDark)
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Text(hof.title, color = AbsText, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                if (hof.author.isNotBlank()) {
                                    Text(hof.author, color = AbsTextMuted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                Text("★ ${fmtRating(hof.rating)}", color = AbsGold, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                if (hof.review.isNotBlank()) {
                                    Text("\"${hof.review}\"", color = AbsTextMuted, fontSize = 12.sp, fontStyle = FontStyle.Italic, maxLines = 3, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                    }
                }
            }
        }

        item { RankedListCard("Top Authors (${data.year})", b.topAuthors) }
        item { RankedListCard("Top Narrators (${data.year})", b.topNarrators) }
        if (b.topSeries.isNotEmpty()) {
            item { RankedListCard("Top Series Binged (${data.year})", b.topSeries) }
        }

        item {
            DetailPanelCard("Books Finished by Month (${data.year})") {
                MONTHS_SHORT.forEachIndexed { idx, label ->
                    val cnt = b.monthlyFinishes.getOrNull(idx) ?: 0
                    HorizontalBarRow(label, "$cnt", cnt.toFloat() / maxMonthFin.toFloat(), AbsGold)
                }
            }
        }

        if (b.ratingDistribution.isNotEmpty()) {
            item {
                DetailPanelCard("Your Rating Curve (${data.year})") {
                    b.ratingDistribution.forEach { bin ->
                        HorizontalBarRow("★ ${fmtRating(bin.star)}", "${bin.count}", bin.count.toFloat() / maxRatingBin.toFloat(), AbsGold)
                    }
                }
            }
        }
    }
}

@Composable
private fun KpiBox(label: String, value: String, sub: String, valueColor: Color, modifier: Modifier) {
    Surface(color = AbsSurface, shape = RoundedCornerShape(10.dp), modifier = modifier) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(label, color = AbsTextMuted, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.6.sp, maxLines = 1)
            Spacer(Modifier.height(4.dp))
            Text(value, color = valueColor, fontSize = 20.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(2.dp))
            Text(sub, color = AbsTextMuted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun DetailPanelCard(title: String, content: @Composable () -> Unit) {
    Surface(color = AbsSurface, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(title, color = AbsText, fontWeight = FontWeight.Bold, fontSize = 15.sp)
            content()
        }
    }
}

@Composable
private fun HorizontalBarRow(label: String, value: String, fraction: Float, barColor: Color) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(label, color = AbsText, fontSize = 12.sp, modifier = Modifier.width(44.dp), maxLines = 1)
        Box(
            modifier = Modifier
                .weight(1f)
                .height(9.dp)
                .clip(RoundedCornerShape(99.dp))
                .background(AbsBgDark)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction.coerceIn(0f, 1f))
                    .height(9.dp)
                    .clip(RoundedCornerShape(99.dp))
                    .background(barColor)
            )
        }
        Text(value, color = AbsTextMuted, fontSize = 12.sp, textAlign = TextAlign.End, modifier = Modifier.width(44.dp), maxLines = 1)
    }
}

@Composable
private fun StackedBarRow(label: String, value: String, fraction: Float, barColor: Color) {
    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, color = AbsText, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            Spacer(Modifier.width(8.dp))
            Text(value, color = AbsTextMuted, fontSize = 12.sp, maxLines = 1)
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(9.dp)
                .clip(RoundedCornerShape(99.dp))
                .background(AbsBgDark)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction.coerceIn(0f, 1f))
                    .height(9.dp)
                    .clip(RoundedCornerShape(99.dp))
                    .background(barColor)
            )
        }
    }
}

@Composable
private fun RankedListCard(title: String, items: List<YearReviewRankedDto>) {
    DetailPanelCard(title) {
        if (items.isEmpty()) {
            Text("No data recorded yet.", color = AbsTextMuted, fontSize = 13.sp)
        } else {
            items.forEachIndexed { idx, item ->
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text("#${idx + 1}", color = AbsGold, fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.width(26.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(item.name, color = AbsText, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${item.books} ${if (item.books == 1) "book" else "books"} · ${item.hours}h", color = AbsTextMuted, fontSize = 11.sp)
                    }
                }
            }
        }
    }
}
