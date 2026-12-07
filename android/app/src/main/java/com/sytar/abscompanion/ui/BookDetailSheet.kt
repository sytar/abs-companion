package com.sytar.abscompanion.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.StarBorder
import androidx.compose.material.icons.filled.StarHalf
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.text.HtmlCompat
import coil.compose.AsyncImage
import com.sytar.abscompanion.data.BookDetailResponse
import com.sytar.abscompanion.data.BookItemDto
import com.sytar.abscompanion.ui.theme.AbsGold
import com.sytar.abscompanion.ui.theme.AbsGreen
import com.sytar.abscompanion.ui.theme.AbsGreenBright
import com.sytar.abscompanion.ui.theme.AbsRed
import com.sytar.abscompanion.ui.theme.AbsSurface
import com.sytar.abscompanion.ui.theme.AbsSurface2
import com.sytar.abscompanion.ui.theme.AbsText
import com.sytar.abscompanion.ui.theme.AbsTextMuted

@Composable
fun BookDetailScreen(
    book: BookItemDto,
    detail: BookDetailResponse?,
    coverUri: String,
    isPlayingThis: Boolean,
    isDownloaded: Boolean,
    downloadFraction: Float?,
    onBack: () -> Unit,
    onPlay: () -> Unit,
    onDownload: () -> Unit,
    onDeleteDownload: () -> Unit,
    onSaveRating: (Double?, String, Boolean) -> Unit,
    onToggleFinished: (Boolean) -> Unit,
    onResetProgress: () -> Unit
) {
    BackHandler(onBack = onBack)

    val initialRating = detail?.myRating?.rating ?: book.myRating?.rating
    val initialReview = detail?.myRating?.review ?: book.myRating?.review.orEmpty()
    val initialPrivate = detail?.myRating?.isPrivate ?: (book.myRating?.isPrivate == true)
    val isFinished = detail?.progress?.isFinished ?: book.progress.isFinished
    val hasProgress = isFinished || (detail?.progress?.currentTime ?: book.progress.currentTime) > 0.0

    var rating by remember(book.id, initialRating) { mutableStateOf(initialRating) }
    var review by remember(book.id, initialReview) { mutableStateOf(initialReview) }
    var isPrivate by remember(book.id, initialPrivate) { mutableStateOf(initialPrivate) }

    val cleanDescription = remember(book.description, detail?.item?.description) {
        val raw = detail?.item?.description?.ifBlank { book.description } ?: book.description
        if (raw.isBlank()) "" else HtmlCompat.fromHtml(raw, HtmlCompat.FROM_HTML_MODE_COMPACT).toString().trim()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth()
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back to Library", tint = AbsText)
            }
            Text(
                text = "Back to Library",
                color = AbsTextMuted,
                fontSize = 14.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.clickable { onBack() }
            )
        }
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                AsyncImage(
                    model = coverUri,
                    contentDescription = book.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(96.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(AbsSurface2)
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(book.title, color = AbsText, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text("by ${book.author}", color = AbsTextMuted, fontSize = 14.sp)
                    if (book.series.isNotBlank()) {
                        Text(book.series, color = AbsGold, fontSize = 13.sp)
                    }
                    if (isDownloaded) {
                        Text(
                            "Downloaded for offline playback",
                            color = AbsGreenBright,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }

            // Primary actions: Play + Download
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(
                    onClick = onPlay,
                    colors = ButtonDefaults.buttonColors(containerColor = AbsGold, contentColor = Color(0xFF18140E)),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(if (isPlayingThis) Icons.Default.Pause else Icons.Default.PlayArrow, contentDescription = null)
                    Spacer(Modifier.size(6.dp))
                    Text(if (isPlayingThis) "Pause" else "Play")
                }

                if (isDownloaded) {
                    OutlinedButton(onClick = onDeleteDownload, modifier = Modifier.weight(1f)) {
                        Icon(Icons.Default.Delete, contentDescription = null, tint = AbsRed)
                        Spacer(Modifier.size(4.dp))
                        Text("Remove Offline", color = AbsRed)
                    }
                } else {
                    OutlinedButton(
                        onClick = onDownload,
                        enabled = downloadFraction == null,
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Download, contentDescription = null)
                        Spacer(Modifier.size(4.dp))
                        Text(if (downloadFraction != null) "Downloading…" else "Download")
                    }
                }
            }

            if (downloadFraction != null) {
                LinearProgressIndicator(
                    progress = { downloadFraction.coerceIn(0f, 1f) },
                    color = AbsGold,
                    modifier = Modifier.fillMaxWidth()
                )
            }

            // Finished + Reset progress
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(
                    onClick = { onToggleFinished(!isFinished) },
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        Icons.Default.Check,
                        contentDescription = null,
                        tint = if (isFinished) AbsGreenBright else AbsText
                    )
                    Spacer(Modifier.size(4.dp))
                    Text(
                        if (isFinished) "Finished ✓" else "Mark Finished",
                        color = if (isFinished) AbsGreenBright else AbsText
                    )
                }
                if (hasProgress) {
                    OutlinedButton(onClick = onResetProgress) {
                        Icon(Icons.Default.RestartAlt, contentDescription = null, tint = AbsRed)
                        Spacer(Modifier.size(4.dp))
                        Text("Reset", color = AbsRed)
                    }
                }
            }

            if (cleanDescription.isNotBlank()) {
                Text(cleanDescription, color = AbsTextMuted, fontSize = 13.sp, lineHeight = 18.sp)
            }

            HorizontalDivider(color = AbsSurface2)

            // Half-star rating picker
            Text("My Rating & Notes", color = AbsText, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                for (star in 1..5) {
                    val cur = rating ?: 0.0
                    val icon = when {
                        cur >= star -> Icons.Default.Star
                        cur >= star - 0.5 -> Icons.Default.StarHalf
                        else -> Icons.Default.StarBorder
                    }
                    Icon(
                        imageVector = icon,
                        contentDescription = "$star stars",
                        tint = if (cur >= star - 0.5) AbsGold else AbsTextMuted,
                        modifier = Modifier
                            .size(34.dp)
                            .clickable {
                                rating = when {
                                    rating == star.toDouble() -> star - 0.5
                                    rating == star - 0.5 -> null
                                    else -> star.toDouble()
                                }
                            }
                    )
                }
                Spacer(Modifier.size(8.dp))
                Text(
                    text = rating?.let { "★ $it" } ?: "Unrated",
                    color = AbsGold,
                    fontWeight = FontWeight.Bold
                )
                if (rating != null) {
                    TextButton(onClick = { rating = null }) { Text("Clear") }
                }
            }

            OutlinedTextField(
                value = review,
                onValueChange = { review = it },
                label = { Text("Written review or personal notes") },
                minLines = 2,
                modifier = Modifier.fillMaxWidth()
            )

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = isPrivate, onCheckedChange = { isPrivate = it })
                    Text("Keep private", color = AbsTextMuted, fontSize = 13.sp)
                }
                Button(
                    onClick = { onSaveRating(rating, review, isPrivate) },
                    colors = ButtonDefaults.buttonColors(containerColor = AbsGreen, contentColor = Color.White)
                ) {
                    Text("Save Rating & Note")
                }
            }

            // Community Ratings & Notes
            val community = detail?.householdRatings.orEmpty()
            if (community.isNotEmpty()) {
                HorizontalDivider(color = AbsSurface2)
                Text("Community Ratings & Notes", color = AbsText, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                community.forEach { r ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(AbsSurface2)
                            .padding(10.dp)
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(r.username, color = AbsText, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            r.rating?.let { Text("★ $it", color = AbsGold, fontWeight = FontWeight.Bold, fontSize = 13.sp) }
                        }
                        if (r.review.isNotBlank()) {
                            Spacer(Modifier.height(4.dp))
                            Text(r.review, color = AbsTextMuted, fontSize = 13.sp)
                        }
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
    }
}
