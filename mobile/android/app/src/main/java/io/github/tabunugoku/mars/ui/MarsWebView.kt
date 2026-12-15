package io.github.tabunugoku.mars.ui

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import io.github.tabunugoku.mars.R
import io.github.tabunugoku.mars.bridge.MarsJsBridge
import io.github.tabunugoku.mars.data.ServerUrl

@SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
@Composable
fun MarsWebViewScreen(
    serverUrl: String,
    immersive: Boolean,
    jsBridge: MarsJsBridge,
    onWebViewReady: (WebView) -> Unit,
    onCurrentUrlChanged: (String?) -> Unit,
    onShowFileChooser: (ValueCallback<Array<Uri>>, WebChromeClient.FileChooserParams) -> Boolean,
    onOpenServerSettings: () -> Unit,
) {
    var loadError by remember(serverUrl) { mutableStateOf<String?>(null) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }

    val insetsModifier = if (immersive) {
        Modifier.fillMaxSize()
    } else {
        Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.systemBars)
            .imePadding()
    }

    Box(modifier = insetsModifier) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { context ->
                val handler = Handler(Looper.getMainLooper())
                val threeFingerTrigger = Runnable { onOpenServerSettings() }

                WebView(context).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
                    setBackgroundColor(Color.parseColor("#14100E"))

                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        databaseEnabled = true
                        loadWithOverviewMode = true
                        useWideViewPort = true
                        builtInZoomControls = false
                        displayZoomControls = false
                        mediaPlaybackRequiresUserGesture = false
                        mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                        userAgentString = "$userAgentString MarsAndroid"
                    }

                    CookieManager.getInstance().apply {
                        setAcceptCookie(true)
                        setAcceptThirdPartyCookies(this@apply, false)
                    }

                    addJavascriptInterface(jsBridge, "MarsNative")

                    // Subtle 3-finger long-press escape hatch to open server settings
                    // even when connected to an older MARS server without the bridge button.
                    setOnTouchListener { _, event ->
                        when (event.actionMasked) {
                            MotionEvent.ACTION_POINTER_DOWN -> {
                                if (event.pointerCount == 3) {
                                    handler.postDelayed(threeFingerTrigger, 700L)
                                } else {
                                    handler.removeCallbacks(threeFingerTrigger)
                                }
                            }
                            MotionEvent.ACTION_POINTER_UP,
                            MotionEvent.ACTION_UP,
                            MotionEvent.ACTION_CANCEL -> {
                                handler.removeCallbacks(threeFingerTrigger)
                            }
                        }
                        false
                    }

                    webChromeClient = object : WebChromeClient() {
                        override fun onShowFileChooser(
                            webView: WebView?,
                            filePathCallback: ValueCallback<Array<Uri>>,
                            fileChooserParams: FileChooserParams,
                        ): Boolean = onShowFileChooser(filePathCallback, fileChooserParams)
                    }

                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(
                            view: WebView,
                            request: WebResourceRequest,
                        ): Boolean {
                            val target = request.url?.toString() ?: return false
                            val expected = view.tag as? String ?: serverUrl
                            if (ServerUrl.isSameOrigin(target, expected)) {
                                return false
                            }
                            return try {
                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(target))
                                view.context.startActivity(intent)
                                true
                            } catch (_: Exception) {
                                false
                            }
                        }

                        override fun onPageFinished(view: WebView, url: String?) {
                            super.onPageFinished(view, url)
                            onCurrentUrlChanged(url)
                        }

                        override fun onReceivedError(
                            view: WebView,
                            request: WebResourceRequest,
                            error: WebResourceError,
                        ) {
                            super.onReceivedError(view, request, error)
                            if (request.isForMainFrame) {
                                loadError = error.description?.toString() ?: "Connection error"
                            }
                        }
                    }

                    tag = serverUrl
                    loadUrl(serverUrl)
                    webViewRef = this
                    onWebViewReady(this)
                }
            },
            update = { view ->
                val currentBase = view.tag as? String
                if (currentBase != serverUrl) {
                    loadError = null
                    view.tag = serverUrl
                    view.loadUrl(serverUrl)
                }
            },
        )

        if (loadError != null) {
            Surface(
                modifier = Modifier.fillMaxSize(),
                color = MaterialTheme.colorScheme.background,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(24.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = stringResource(R.string.offline_title),
                        style = MaterialTheme.typography.headlineSmall,
                    )
                    Text(
                        text = "$serverUrl\n${loadError ?: ""}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Button(
                            onClick = {
                                loadError = null
                                webViewRef?.loadUrl(serverUrl)
                            },
                        ) {
                            Text(stringResource(R.string.offline_retry))
                        }
                        OutlinedButton(onClick = onOpenServerSettings) {
                            Text(stringResource(R.string.offline_switch))
                        }
                    }
                }
            }
        }
    }
}
