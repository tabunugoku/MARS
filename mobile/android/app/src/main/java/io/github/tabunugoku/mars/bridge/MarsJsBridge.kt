package io.github.tabunugoku.mars.bridge

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface

/**
 * Minimal native bridge exposed to the MARS Web UI as `window.MarsNative`.
 * All mutating calls are gated on a strict same-origin check against the
 * currently configured MARS server.
 */
class MarsJsBridge(
    private val appVersion: String,
    private val isSameOriginAllowed: () -> Boolean,
    private val onReaderStateChanged: (reading: Boolean, interceptVolume: Boolean) -> Unit,
    private val onOpenServerSettings: () -> Unit,
) {
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun setReaderState(reading: Boolean, interceptVolume: Boolean) {
        mainHandler.post {
            if (!isSameOriginAllowed()) return@post
            onReaderStateChanged(reading, interceptVolume)
        }
    }

    @JavascriptInterface
    fun openServerSettings() {
        mainHandler.post {
            if (!isSameOriginAllowed()) return@post
            onOpenServerSettings()
        }
    }

    @JavascriptInterface
    fun getAppVersion(): String = appVersion
}
