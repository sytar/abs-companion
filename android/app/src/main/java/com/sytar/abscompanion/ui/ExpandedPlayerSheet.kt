package com.sytar.abscompanion.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DirectionsCar
import androidx.compose.material.icons.filled.Forward30
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.NightlightRound
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.sytar.abscompanion.player.PlayerUiState
import com.sytar.abscompanion.ui.theme.AbsBgDark
import com.sytar.abscompanion.ui.theme.AbsGold
import com.sytar.abscompanion.ui.theme.AbsGreenBright
import com.sytar.abscompanion.ui.theme.AbsSurface
import com.sytar.abscompanion.ui.theme.AbsSurface2
import com.sytar.abscompanion.ui.theme.AbsText
import com.sytar.abscompanion.ui.theme.AbsTextMuted

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ExpandedPlayerSheet(
    state: PlayerUiState,
    onCollapse: () -> Unit,
    onOpenDrivingMode: () -> Unit,
    onOpenBookDetails: () -> Unit,
    onTogglePlay: () -> Unit,
    onSeekBy: (Double) -> Unit,
    onSeekTo: (Double) -> Unit,
    onPrevChapter: () -> Unit,
    onNextChapter: () -> Unit,
    onCycleSpeed: () -> Unit,
    onCycleSleep: () -> Unit,
    onStopAndClose: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var dragging by remember { mutableStateOf(false) }
    var dragPos by remember { mutableFloatStateOf(state.currentTime.toFloat()) }
    var showChapters by remember { mutableStateOf(false) }
    val shownPos = if (dragging) dragPos.toDouble() else state.currentTime

    val speedLabel = if (state.playbackSpeed % 1f == 0f) {
        "${state.playbackSpeed.toInt()}×"
    } else {
        "${state.playbackSpeed}×"
    }
    val sleepLabel = when {
        state.sleepMinutesRemaining != null -> "${state.sleepMinutesRemaining}m"
        state.sleepEndOfChapter -> "End Ch"
        else -> "Sleep"
    }
    val hasChapters = state.chapters.isNotEmpty()

    ModalBottomSheet(
        onDismissRequest = onCollapse,
        sheetState = sheetState,
        containerColor = AbsBgDark
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 18.dp)
                .padding(bottom = 22.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Header row: Collapse | Driving Mode | Close Player
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                IconButton(onClick = onCollapse) {
                    Icon(Icons.Default.KeyboardArrowDown, contentDescription = "Minimize player", tint = AbsText, modifier = Modifier.size(28.dp))
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Button(
                        onClick = onOpenDrivingMode,
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 0.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF3E341D),
                            contentColor = AbsGold
                        ),
                        modifier = Modifier.height(40.dp)
                    ) {
                        Icon(Icons.Default.DirectionsCar, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Driving Mode", fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    }
                    IconButton(onClick = onStopAndClose) {
                        Icon(Icons.Default.Close, contentDescription = "Stop & close player", tint = AbsTextMuted)
                    }
                }
            }

            // Cover + Title + Chapter
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onOpenBookDetails() },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                if (!state.coverUri.isNullOrBlank()) {
                    AsyncImage(
                        model = state.coverUri,
                        contentDescription = state.title,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(86.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(AbsSurface2)
                    )
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(
                        text = state.title,
                        color = AbsText,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = state.author,
                        color = AbsTextMuted,
                        fontSize = 13.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = if (state.loading) "Starting playback…" else state.currentChapterTitle.ifBlank { "" },
                        color = AbsGold,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (state.isOfflinePlayback) {
                        Text(
                            text = "Playing offline download",
                            color = AbsGreenBright,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    state.recoveryBookmarkSec?.let { recSec ->
                        Text(
                            text = "Recovery bookmark: ${formatClock(recSec)}",
                            color = AbsGold,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }

            // Scrubber + Elapsed / Remaining
            Column(modifier = Modifier.fillMaxWidth()) {
                Slider(
                    value = shownPos.toFloat().coerceIn(0f, state.duration.toFloat().coerceAtLeast(1f)),
                    onValueChange = {
                        dragging = true
                        dragPos = it
                    },
                    onValueChangeFinished = {
                        dragging = false
                        onSeekTo(dragPos.toDouble())
                    },
                    valueRange = 0f..state.duration.toFloat().coerceAtLeast(1f),
                    colors = SliderDefaults.colors(
                        thumbColor = AbsGold,
                        activeTrackColor = AbsGold,
                        inactiveTrackColor = AbsSurface2
                    ),
                    modifier = Modifier.fillMaxWidth()
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(formatClock(shownPos), color = AbsTextMuted, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    Text(
                        "-${formatClock((state.duration - shownPos).coerceAtLeast(0.0))}",
                        color = AbsTextMuted,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium
                    )
                }
            }

            // Primary Playback Controls
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                if (hasChapters) {
                    IconButton(onClick = onPrevChapter, modifier = Modifier.size(48.dp)) {
                        Icon(Icons.Default.SkipPrevious, contentDescription = "Previous chapter", tint = AbsText, modifier = Modifier.size(30.dp))
                    }
                }

                Button(
                    onClick = { onSeekBy(-15.0) },
                    shape = RoundedCornerShape(14.dp),
                    contentPadding = PaddingValues(horizontal = 12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AbsSurface, contentColor = AbsText),
                    modifier = Modifier.height(54.dp)
                ) {
                    Icon(Icons.Default.Replay10, contentDescription = "Back 15s", modifier = Modifier.size(24.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("-15s", fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }

                Button(
                    onClick = onTogglePlay,
                    shape = CircleShape,
                    contentPadding = PaddingValues(0.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AbsGold, contentColor = Color(0xFF18140E)),
                    modifier = Modifier.size(70.dp)
                ) {
                    Icon(
                        if (state.playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = if (state.playing) "Pause" else "Play",
                        modifier = Modifier.size(38.dp)
                    )
                }

                Button(
                    onClick = { onSeekBy(30.0) },
                    shape = RoundedCornerShape(14.dp),
                    contentPadding = PaddingValues(horizontal = 12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AbsSurface, contentColor = AbsText),
                    modifier = Modifier.height(54.dp)
                ) {
                    Text("+30s", fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.width(4.dp))
                    Icon(Icons.Default.Forward30, contentDescription = "Forward 30s", modifier = Modifier.size(24.dp))
                }

                if (hasChapters) {
                    IconButton(onClick = onNextChapter, modifier = Modifier.size(48.dp)) {
                        Icon(Icons.Default.SkipNext, contentDescription = "Next chapter", tint = AbsText, modifier = Modifier.size(30.dp))
                    }
                }
            }

            // Secondary Row: Speed | Sleep | Chapters
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = onCycleSpeed,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f).height(46.dp)
                ) {
                    Text("Speed $speedLabel", color = AbsText, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                }

                OutlinedButton(
                    onClick = onCycleSleep,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f).height(46.dp)
                ) {
                    Icon(
                        Icons.Default.NightlightRound,
                        contentDescription = null,
                        tint = if (state.sleepMinutesRemaining != null || state.sleepEndOfChapter) AbsGold else AbsText,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        sleepLabel,
                        color = if (state.sleepMinutesRemaining != null || state.sleepEndOfChapter) AbsGold else AbsText,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.sp
                    )
                }

                if (hasChapters) {
                    OutlinedButton(
                        onClick = { showChapters = !showChapters },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f).height(46.dp)
                    ) {
                        Icon(
                            Icons.Default.List,
                            contentDescription = null,
                            tint = if (showChapters) AbsGold else AbsText,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            "Chapters",
                            color = if (showChapters) AbsGold else AbsText,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp
                        )
                    }
                }
            }

            // Optional expandable Chapter list right inside the half-page sheet
            if (showChapters && hasChapters) {
                HorizontalDivider(color = AbsSurface2)
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 220.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    items(state.chapters) { ch ->
                        val isCurrent = ch.title == state.currentChapterTitle
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (isCurrent) Color(0xFF3E341D) else Color.Transparent)
                                .clickable {
                                    onSeekTo(ch.start)
                                    showChapters = false
                                }
                                .padding(horizontal = 10.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = ch.title,
                                color = if (isCurrent) AbsGold else AbsText,
                                fontWeight = if (isCurrent) FontWeight.Bold else FontWeight.Normal,
                                fontSize = 14.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f).padding(end = 8.dp)
                            )
                            Text(
                                text = formatClock(ch.start),
                                color = AbsTextMuted,
                                fontSize = 12.sp
                            )
                        }
                    }
                }
            }
        }
    }
}
