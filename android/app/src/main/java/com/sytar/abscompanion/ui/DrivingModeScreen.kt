package com.sytar.abscompanion.ui

import android.app.Activity
import android.view.WindowManager
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Forward30
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import kotlinx.coroutines.delay
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.sytar.abscompanion.player.PlayerUiState
import com.sytar.abscompanion.ui.theme.AbsGold
import com.sytar.abscompanion.ui.theme.AbsGreenBright
import com.sytar.abscompanion.ui.theme.AbsSurface
import com.sytar.abscompanion.ui.theme.AbsSurface2
import com.sytar.abscompanion.ui.theme.AbsText
import com.sytar.abscompanion.ui.theme.AbsTextMuted

fun formatClock(sec: Double): String {
    val s = sec.toLong().coerceAtLeast(0L)
    val h = s / 3600
    val m = (s % 3600) / 60
    val r = s % 60
    return if (h > 0) "%d:%02d:%02d".format(h, m, r) else "%d:%02d".format(m, r)
}

@Composable
fun DrivingModeScreen(
    state: PlayerUiState,
    onExit: () -> Unit,
    onTogglePlay: () -> Unit,
    onSeekBy: (Double) -> Unit,
    onSeekTo: (Double) -> Unit,
    onPrevChapter: () -> Unit,
    onNextChapter: () -> Unit,
    onCycleSpeed: () -> Unit,
    onCycleSleep: () -> Unit
) {
    // Keep screen awake while actively playing; allow screen to sleep after 15 minutes paused
    val context = LocalContext.current
    var keepScreenOn by remember { mutableStateOf(true) }

    LaunchedEffect(state.playing) {
        if (state.playing) {
            keepScreenOn = true
        } else {
            delay(15 * 60 * 1000L)
            keepScreenOn = false
        }
    }

    DisposableEffect(keepScreenOn) {
        val window = (context as? Activity)?.window
        if (keepScreenOn) {
            window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    var dragging by remember { mutableStateOf(false) }
    var dragPos by remember { mutableFloatStateOf(state.currentTime.toFloat()) }
    val shownPos = if (dragging) dragPos.toDouble() else state.currentTime

    val speedLabel = if (state.playbackSpeed % 1f == 0f) {
        "${state.playbackSpeed.toInt()}×"
    } else {
        "${state.playbackSpeed}×"
    }
    val sleepLabel = when {
        state.sleepMinutesRemaining != null -> "Sleep: ${state.sleepMinutesRemaining}m"
        state.sleepEndOfChapter -> "Sleep: Ch"
        else -> "Sleep: Off"
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF121212))
            .systemBarsPadding()
            .padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        // Top header
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                Text(
                    text = state.title,
                    color = AbsText,
                    fontSize = 22.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = state.currentChapterTitle.ifBlank { state.author },
                    color = AbsGold,
                    fontSize = 16.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                if (state.isOfflinePlayback) {
                    Text(
                        text = "Playing from Offline Download",
                        color = AbsGreenBright,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
            FilledTonalButton(
                onClick = onExit,
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.filledTonalButtonColors(
                    containerColor = AbsSurface2,
                    contentColor = AbsText
                ),
                modifier = Modifier.height(52.dp)
            ) {
                Icon(Icons.Default.Close, contentDescription = "Exit Driving Mode")
                Spacer(Modifier.size(6.dp))
                Text("Exit", fontSize = 16.sp, fontWeight = FontWeight.Bold)
            }
        }

        // Cover + Scrubber
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            if (!state.coverUri.isNullOrBlank()) {
                AsyncImage(
                    model = state.coverUri,
                    contentDescription = state.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(180.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(AbsSurface)
                )
                Spacer(Modifier.height(18.dp))
            }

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
                Text(formatClock(shownPos), color = AbsTextMuted, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    "-${formatClock((state.duration - shownPos).coerceAtLeast(0.0))}",
                    color = AbsTextMuted,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }

        // Oversized Primary Controls
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Button(
                onClick = { onSeekBy(-15.0) },
                shape = RoundedCornerShape(18.dp),
                colors = ButtonDefaults.buttonColors(containerColor = AbsSurface, contentColor = AbsText),
                modifier = Modifier.weight(1f).height(88.dp)
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Default.Replay10, contentDescription = "Back 15s", modifier = Modifier.size(30.dp))
                    Text("-15s", fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                }
            }

            Button(
                onClick = onTogglePlay,
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(containerColor = AbsGold, contentColor = Color(0xFF18140E)),
                modifier = Modifier.size(108.dp)
            ) {
                Icon(
                    imageVector = if (state.playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                    contentDescription = if (state.playing) "Pause" else "Play",
                    modifier = Modifier.size(54.dp)
                )
            }

            Button(
                onClick = { onSeekBy(30.0) },
                shape = RoundedCornerShape(18.dp),
                colors = ButtonDefaults.buttonColors(containerColor = AbsSurface, contentColor = AbsText),
                modifier = Modifier.weight(1f).height(88.dp)
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Default.Forward30, contentDescription = "Forward 30s", modifier = Modifier.size(30.dp))
                    Text("+30s", fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)
                }
            }
        }

        // Secondary Large Controls
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (state.chapters.isNotEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Button(
                        onClick = onPrevChapter,
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = AbsSurface, contentColor = AbsText),
                        modifier = Modifier.weight(1f).height(58.dp)
                    ) {
                        Icon(Icons.Default.SkipPrevious, contentDescription = null)
                        Spacer(Modifier.size(6.dp))
                        Text("Prev Ch", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    }
                    Button(
                        onClick = onNextChapter,
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = AbsSurface, contentColor = AbsText),
                        modifier = Modifier.weight(1f).height(58.dp)
                    ) {
                        Text("Next Ch", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.size(6.dp))
                        Icon(Icons.Default.SkipNext, contentDescription = null)
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Button(
                    onClick = onCycleSpeed,
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AbsSurface, contentColor = AbsText),
                    modifier = Modifier.weight(1f).height(58.dp)
                ) {
                    Text("Speed: $speedLabel", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                }
                Button(
                    onClick = onCycleSleep,
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (state.sleepMinutesRemaining != null || state.sleepEndOfChapter) Color(0xFF3E341D) else AbsSurface,
                        contentColor = if (state.sleepMinutesRemaining != null || state.sleepEndOfChapter) AbsGold else AbsText
                    ),
                    modifier = Modifier.weight(1f).height(58.dp)
                ) {
                    Text(sleepLabel, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}
