package io.github.tabunugoku.mars.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// Darker Mars vermilion (#C84322) ensures >= 4.8:1 contrast with white button labels.
private val MarsPrimary = Color(0xFFC84322)

private val MarsDarkColors = darkColorScheme(
    primary = MarsPrimary,
    onPrimary = Color.White,
    background = Color(0xFF14100E),
    onBackground = Color(0xFFF3ECE8),
    surface = Color(0xFF1E1816),
    onSurface = Color(0xFFF3ECE8),
    surfaceVariant = Color(0xFF2B221E),
    onSurfaceVariant = Color(0xFFC5B6AF),
    outline = Color(0xFF473933),
)

private val MarsLightColors = lightColorScheme(
    primary = MarsPrimary,
    onPrimary = Color.White,
    background = Color(0xFFFAF7F5),
    onBackground = Color(0xFF1D1512),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF1D1512),
    surfaceVariant = Color(0xFFF2EAE6),
    onSurfaceVariant = Color(0xFF5D4E47),
    outline = Color(0xFFD7C8C0),
)

@Composable
fun MarsTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = if (darkTheme) MarsDarkColors else MarsLightColors,
        content = content,
    )
}
