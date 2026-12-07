package com.sytar.abscompanion.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val AbsBg = Color(0xFF232323)
val AbsBgDark = Color(0xFF1A1A1A)
val AbsSurface = Color(0xFF2E2E2E)
val AbsSurface2 = Color(0xFF373838)
val AbsGold = Color(0xFFF5B82E)
val AbsAccent = Color(0xFFCD9D49)
val AbsGreen = Color(0xFF4B9E5F)
val AbsGreenBright = Color(0xFF58C272)
val AbsRed = Color(0xFFE55353)
val AbsText = Color(0xFFF3F3F3)
val AbsTextMuted = Color(0xFFA8A8A8)

private val AbsDarkScheme = darkColorScheme(
    primary = AbsGold,
    onPrimary = Color(0xFF18140E),
    secondary = AbsAccent,
    onSecondary = Color(0xFF18140E),
    tertiary = AbsGreenBright,
    background = AbsBg,
    onBackground = AbsText,
    surface = AbsSurface,
    onSurface = AbsText,
    surfaceVariant = AbsSurface2,
    onSurfaceVariant = AbsTextMuted,
    error = AbsRed,
    onError = Color.White
)

@Composable
fun AbsCompanionTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = AbsDarkScheme,
        content = content
    )
}
