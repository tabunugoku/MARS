package io.github.tabunugoku.mars.bridge

import android.webkit.WebView
import androidx.webkit.WebViewCompat
import io.github.tabunugoku.mars.data.ServerUrl
import org.json.JSONException
import org.json.JSONObject

sealed interface MarsBridgeMessage {
    data class ReaderState(val reading: Boolean, val interceptVolume: Boolean) : MarsBridgeMessage
    data object OpenServerSettings : MarsBridgeMessage

    companion object {
        fun parse(raw: String?): MarsBridgeMessage? {
            if (raw.isNullOrBlank()) return null
            return try {
                val obj = JSONObject(raw)
                when (obj.opt("type") as? String) {
                    "readerState" -> {
                        val reading = obj.opt("reading") as? Boolean ?: return null
                        val intercept = obj.opt("interceptVolume") as? Boolean ?: return null
                        ReaderState(reading = reading, interceptVolume = intercept)
                    }
                    "openServerSettings" -> OpenServerSettings
                    else -> null
                }
            } catch (_: JSONException) {
                null
            }
        }
    }
}

/**
 * Origin-scoped, main-frame-only WebMessageListener for `window.MarsNative`.
 * Rejects messages from subframes, foreign origins, or detached WebViews.
 */
class MarsWebMessageBridge(
    private val expectedServerUrl: () -> String?,
    private val isActiveWebView: (WebView) -> Boolean,
    private val onReaderStateChanged: (reading: Boolean, interceptVolume: Boolean) -> Unit,
    private val onOpenServerSettings: () -> Unit,
) : WebViewCompat.WebMessageListener {

    override fun onPostMessage(
        view: WebView,
        message: androidx.webkit.WebMessageCompat,
        sourceOrigin: android.net.Uri,
        isMainFrame: Boolean,
        replyProxy: androidx.webkit.JavaScriptReplyProxy,
    ) {
        if (!isMainFrame) return
        if (!isActiveWebView(view)) return
        val expected = expectedServerUrl() ?: return
        if (!ServerUrl.isSameOrigin(sourceOrigin.toString(), expected)) return

        when (val parsed = MarsBridgeMessage.parse(message.data)) {
            is MarsBridgeMessage.ReaderState -> onReaderStateChanged(parsed.reading, parsed.interceptVolume)
            MarsBridgeMessage.OpenServerSettings -> onOpenServerSettings()
            null -> Unit
        }
    }
}
