package io.github.tabunugoku.mars.ui

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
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
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import io.github.tabunugoku.mars.R
import io.github.tabunugoku.mars.bridge.MarsWebMessageBridge
import io.github.tabunugoku.mars.data.ServerUrl
import java.util.Locale
import kotlin.math.hypot

@SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
@Composable
fun MarsWebViewScreen(
    serverUrl: String,
    immersive: Boolean,
    webMessageBridge: MarsWebMessageBridge,
    onWebViewReady: (WebView) -> Unit,
    onWebViewReleased: (WebView) -> Unit,
    onResetReaderState: () -> Unit,
    onShowFileChooser: (ValueCallback<Array<Uri>>, WebChromeClient.FileChooserParams) -> Boolean,
    onOpenServerSettings: () -> Unit,
) {
    var rendererGeneration by remember(serverUrl) { mutableIntStateOf(0) }
    var loadError by remember(serverUrl, rendererGeneration) { mutableStateOf<String?>(null) }
    var webViewRef by remember(serverUrl, rendererGeneration) { mutableStateOf<WebView?>(null) }

    val insetsModifier = if (immersive) {
        Modifier.fillMaxSize()
    } else {
        Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.systemBars)
            .imePadding()
    }

    Box(modifier = insetsModifier) {
        // Key by serverUrl and rendererGeneration so switching servers or recovering from
        // renderer loss creates a fresh WebView with clean navigation history.
        key(serverUrl, rendererGeneration) {
            var cancelGesture by remember { mutableStateOf<(() -> Unit)?>(null) }

            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { context ->
                    val handler = Handler(Looper.getMainLooper())
                    val touchSlop = ViewConfiguration.get(context).scaledTouchSlop.toFloat()
                    val pointerStarts = mutableMapOf<Int, Pair<Float, Float>>()
                    var gestureArmed = false
                    val threeFingerTrigger = Runnable {
                        gestureArmed = false
                        pointerStarts.clear()
                        onOpenServerSettings()
                    }
                    val cancelAllGesture: () -> Unit = {
                        gestureArmed = false
                        pointerStarts.clear()
                        handler.removeCallbacks(threeFingerTrigger)
                    }
                    cancelGesture = cancelAllGesture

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
                            allowFileAccess = false
                            allowContentAccess = false
                            loadWithOverviewMode = true
                            useWideViewPort = true
                            builtInZoomControls = false
                            displayZoomControls = false
                            mediaPlaybackRequiresUserGesture = false
                            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                            userAgentString = "$userAgentString MarsAndroid"
                        }

                        val webViewInstance = this
                        CookieManager.getInstance().apply {
                            setAcceptCookie(true)
                            setAcceptThirdPartyCookies(webViewInstance, false)
                        }

                        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                            val allowedOrigin = ServerUrl.originOf(serverUrl)
                            if (allowedOrigin != null) {
                                WebViewCompat.addWebMessageListener(
                                    this,
                                    "MarsNative",
                                    setOf(allowedOrigin),
                                    webMessageBridge,
                                )
                            }
                        }

                        // Stationary 3-finger long press opens server settings as an escape hatch.
                        // Cancels immediately if any finger moves beyond touch slop.
                        setOnTouchListener { _, event ->
                            when (event.actionMasked) {
                                MotionEvent.ACTION_POINTER_DOWN -> {
                                    if (event.pointerCount == 3) {
                                        pointerStarts.clear()
                                        for (i in 0 until event.pointerCount) {
                                            pointerStarts[event.getPointerId(i)] =
                                                event.getX(i) to event.getY(i)
                                        }
                                        gestureArmed = true
                                        handler.removeCallbacks(threeFingerTrigger)
                                        handler.postDelayed(threeFingerTrigger, 700L)
                                    } else {
                                        cancelAllGesture()
                                    }
                                }
                                MotionEvent.ACTION_MOVE -> {
                                    if (gestureArmed) {
                                        if (event.pointerCount != 3) {
                                            cancelAllGesture()
                                        } else {
                                            for (i in 0 until event.pointerCount) {
                                                val start = pointerStarts[event.getPointerId(i)]
                                                if (start == null ||
                                                    hypot(
                                                        (event.getX(i) - start.first).toDouble(),
                                                        (event.getY(i) - start.second).toDouble(),
                                                    ) > touchSlop
                                                ) {
                                                    cancelAllGesture()
                                                    break
                                                }
                                            }
                                        }
                                    }
                                }
                                MotionEvent.ACTION_POINTER_UP,
                                MotionEvent.ACTION_UP,
                                MotionEvent.ACTION_CANCEL -> {
                                    cancelAllGesture()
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
                                val target = request.url?.toString() ?: return true
                                if (ServerUrl.isSameOrigin(target, serverUrl)) {
                                    return false
                                }
                                // Fail closed on non-same-origin navigation: only hand off explicit
                                // user-initiated main-frame http(s) links to the external browser.
                                val scheme = request.url?.scheme?.lowercase(Locale.ROOT)
                                if (request.isForMainFrame &&
                                    request.hasGesture() &&
                                    (scheme == "http" || scheme == "https")
                                ) {
                                    try {
                                        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(target))
                                        view.context.startActivity(intent)
                                    } catch (_: Exception) {
                                        // Still block in-WebView navigation to foreign origins.
                                    }
                                }
                                return true
                            }

                            override fun onPageStarted(
                                view: WebView,
                                url: String?,
                                favicon: android.graphics.Bitmap?,
                            ) {
                                super.onPageStarted(view, url, favicon)
                                loadError = null
                                onResetReaderState()
                            }

                            override fun onReceivedError(
                                view: WebView,
                                request: WebResourceRequest,
                                error: WebResourceError,
                            ) {
                                super.onReceivedError(view, request, error)
                                if (request.isForMainFrame) {
                                    onResetReaderState()
                                    loadError = error.description?.toString().orEmpty()
                                }
                            }

                            override fun onReceivedHttpError(
                                view: WebView,
                                request: WebResourceRequest,
                                errorResponse: WebResourceResponse,
                            ) {
                                super.onReceivedHttpError(view, request, errorResponse)
                                if (request.isForMainFrame && errorResponse.statusCode >= 500) {
                                    onResetReaderState()
                                    loadError = "HTTP ${errorResponse.statusCode}"
                                }
                            }

                            override fun onRenderProcessGone(
                                view: WebView,
                                detail: RenderProcessGoneDetail,
                            ): Boolean {
                                onResetReaderState()
                                rendererGeneration++
                                return true
                            }
                        }

                        loadUrl(serverUrl)
                        webViewRef = this
                        onWebViewReady(this)
                    }
                },
                onRelease = { view ->
                    cancelGesture?.invoke()
                    cancelGesture = null
                    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                        try {
                            WebViewCompat.removeWebMessageListener(view, "MarsNative")
                        } catch (_: Exception) {
                            // Ignore if already removed.
                        }
                    }
                    onResetReaderState()
                    onWebViewReleased(view)
                    view.webViewClient = WebViewClient()
                    view.webChromeClient = null
                    view.setOnTouchListener(null)
                    view.stopLoading()
                    view.destroy()
                },
            )
        }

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
                    val detail = loadError.orEmpty()
                    Text(
                        text = if (detail.isNotBlank()) "$serverUrl\n$detail" else serverUrl,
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
