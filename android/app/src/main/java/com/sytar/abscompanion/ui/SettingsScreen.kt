package com.sytar.abscompanion.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sytar.abscompanion.data.CompanionApi
import com.sytar.abscompanion.data.OfflineStore
import com.sytar.abscompanion.ui.theme.AbsGold
import com.sytar.abscompanion.ui.theme.AbsGreen
import com.sytar.abscompanion.ui.theme.AbsGreenBright
import com.sytar.abscompanion.ui.theme.AbsRed
import com.sytar.abscompanion.ui.theme.AbsSurface
import com.sytar.abscompanion.ui.theme.AbsSurface2
import com.sytar.abscompanion.ui.theme.AbsText
import com.sytar.abscompanion.ui.theme.AbsTextMuted
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(
    store: OfflineStore,
    api: CompanionApi,
    isOnline: Boolean,
    reconnecting: Boolean,
    pendingSyncCount: Int,
    downloadedCount: Int,
    versionName: String,
    onBack: () -> Unit,
    onForceSync: () -> Unit,
    onServerChanged: (String) -> Unit,
    onSwitchUser: () -> Unit,
    onClearDownloads: () -> Unit
) {
    BackHandler(onBack = onBack)

    val scope = rememberCoroutineScope()
    var serverUrlInput by remember(store.serverUrl) { mutableStateOf(store.serverUrl) }
    var testStatus by remember { mutableStateOf<String?>(null) }
    var testIsError by remember { mutableStateOf(false) }
    var testing by remember { mutableStateOf(false) }
    var playbackSpeed by remember { mutableStateOf(store.playbackSpeed) }
    val speeds = listOf(0.75f, 1.0f, 1.15f, 1.25f, 1.5f, 1.75f, 2.0f)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth()
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = AbsText)
            }
            Text(
                text = "Settings",
                color = AbsText,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.clickable { onBack() }
            )
        }

        // Connection & Force Sync Card
        Surface(color = AbsSurface, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(if (isOnline) AbsGreenBright else AbsGold)
                    )
                    Icon(
                        imageVector = if (isOnline) Icons.Default.CloudDone else Icons.Default.CloudOff,
                        contentDescription = null,
                        tint = if (isOnline) AbsGreenBright else AbsGold,
                        modifier = Modifier.size(18.dp)
                    )
                    Text(
                        text = if (isOnline) "Connected to ABS Companion" else "Offline / Disconnected",
                        color = AbsText,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 15.sp
                    )
                }

                Text(
                    text = if (pendingSyncCount > 0) {
                        "$pendingSyncCount queued offline update(s) waiting to sync."
                    } else {
                        "All playback progress, ratings, and notes are synced."
                    },
                    color = AbsTextMuted,
                    fontSize = 13.sp
                )

                Button(
                    onClick = onForceSync,
                    enabled = !reconnecting,
                    colors = ButtonDefaults.buttonColors(containerColor = AbsGold, contentColor = Color(0xFF18140E)),
                    modifier = Modifier.fillMaxWidth().height(46.dp)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(
                        if (reconnecting) "Reconnecting & Syncing…" else "Force Reconnect & Sync Now",
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }

        // Server Configuration Card
        Surface(color = AbsSurface, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Server Connection", color = AbsText, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                OutlinedTextField(
                    value = serverUrlInput,
                    onValueChange = {
                        serverUrlInput = it
                        testStatus = null
                    },
                    label = { Text("ABS Companion Server URL") },
                    placeholder = { Text("http://192.168.1.50:13379") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                if (testStatus != null) {
                    Text(
                        text = testStatus!!,
                        color = if (testIsError) AbsRed else AbsGreenBright,
                        fontSize = 13.sp
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(
                        onClick = {
                            scope.launch {
                                testing = true
                                testStatus = null
                                try {
                                    val norm = api.normalizedBaseUrl(serverUrlInput)
                                    val health = api.health(baseOverride = norm)
                                    serverUrlInput = norm
                                    testIsError = false
                                    testStatus = "✓ Connected to ${health.appTitle} at $norm"
                                } catch (err: Exception) {
                                    testIsError = true
                                    testStatus = err.message ?: "Connection failed"
                                } finally {
                                    testing = false
                                }
                            }
                        },
                        enabled = !testing && serverUrlInput.isNotBlank(),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(if (testing) "Testing…" else "Test")
                    }

                    Button(
                        onClick = {
                            val norm = api.normalizedBaseUrl(serverUrlInput)
                            if (norm.isNotBlank()) {
                                serverUrlInput = norm
                                onServerChanged(norm)
                            }
                        },
                        enabled = !testing && serverUrlInput.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(containerColor = AbsGreen, contentColor = Color.White),
                        modifier = Modifier.weight(1.3f)
                    ) {
                        Text("Save & Reconnect")
                    }
                }
            }
        }

        // User Account Card
        Surface(color = AbsSurface, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Account", color = AbsText, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Default.Person, contentDescription = null, tint = AbsGold)
                    Text(
                        text = "Signed in as ${store.username.ifBlank { "Unknown" }}",
                        color = AbsText,
                        fontSize = 14.sp
                    )
                }
                OutlinedButton(
                    onClick = onSwitchUser,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Switch User / Sign Out")
                }
            }
        }

        // Playback & Offline Storage Card
        Surface(color = AbsSurface, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Playback & Offline Storage", color = AbsText, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Default Playback Speed", color = AbsTextMuted, fontSize = 14.sp)
                    OutlinedButton(onClick = {
                        val idx = speeds.indexOfFirst { kotlin.math.abs(it - playbackSpeed) < 0.02f }
                        val next = speeds[(idx + 1) % speeds.size]
                        playbackSpeed = next
                        store.playbackSpeed = next
                    }) {
                        val lbl = if (playbackSpeed % 1f == 0f) "${playbackSpeed.toInt()}×" else "${playbackSpeed}×"
                        Text(lbl, color = AbsGold, fontWeight = FontWeight.Bold)
                    }
                }

                HorizontalDivider(color = AbsSurface2)

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Downloaded books: $downloadedCount", color = AbsTextMuted, fontSize = 14.sp)
                    if (downloadedCount > 0) {
                        OutlinedButton(onClick = onClearDownloads) {
                            Icon(Icons.Default.Delete, contentDescription = null, tint = AbsRed, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Clear All", color = AbsRed)
                        }
                    }
                }
            }
        }

        Text(
            text = "ABS Companion Android v$versionName",
            color = AbsTextMuted,
            fontSize = 12.sp,
            modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp)
        )
        Spacer(Modifier.height(16.dp))
    }
}
