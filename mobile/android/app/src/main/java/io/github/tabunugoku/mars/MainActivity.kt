package io.github.tabunugoku.mars

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import io.github.tabunugoku.mars.bridge.MarsJsBridge
import io.github.tabunugoku.mars.data.HealthClient
import io.github.tabunugoku.mars.data.HealthResult
import io.github.tabunugoku.mars.data.ServerStore
import io.github.tabunugoku.mars.data.ServerUrl
import io.github.tabunugoku.mars.data.StoredServers
import io.github.tabunugoku.mars.ui.MarsTheme
import io.github.tabunugoku.mars.ui.MarsWebViewScreen
import io.github.tabunugoku.mars.ui.ServerSetupScreen

class MainActivity : ComponentActivity() {
    private lateinit var store: ServerStore
    private var storedState by mutableStateOf(StoredServers())
    private var showSetup by mutableStateOf(false)
    private var probingStartup by mutableStateOf(false)

    private var readerActive by mutableStateOf(false)
    private var interceptVolume by mutableStateOf(false)

    private var webView: WebView? = null
    private var currentWebUrl: String? = null
    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val callback = pendingFileCallback
        pendingFileCallback = null
        if (callback == null) return@registerForActivityResult
        val uris = if (result.resultCode == Activity.RESULT_OK) {
            WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        } else {
            null
        }
        callback.onReceiveValue(uris)
    }

    private lateinit var jsBridge: MarsJsBridge

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        store = ServerStore(this)
        storedState = store.load()
        showSetup = storedState.active == null
        probingStartup = storedState.autoFallback && storedState.profiles.size >= 2

        jsBridge = MarsJsBridge(
            appVersion = BuildConfig.VERSION_NAME,
            isSameOriginAllowed = {
                val expected = storedState.active?.url
                ServerUrl.isSameOrigin(currentWebUrl ?: webView?.url, expected)
            },
            onReaderStateChanged = { reading, intercept ->
                readerActive = reading
                interceptVolume = reading && intercept
                applyReaderWindowMode(reading)
            },
            onOpenServerSettings = {
                applyReaderWindowMode(false)
                readerActive = false
                interceptVolume = false
                showSetup = true
            },
        )

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (showSetup && storedState.active != null) {
                        showSetup = false
                        return
                    }
                    val view = webView
                    if (view != null && view.canGoBack()) {
                        view.goBack()
                        return
                    }
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            },
        )

        setContent {
            MarsTheme {
                // Optional startup auto-fallback across saved servers (e.g., Home LAN -> Tailscale).
                LaunchedEffect(Unit) {
                    if (probingStartup) {
                        val active = storedState.active
                        val candidates = buildList {
                            if (active != null) add(active)
                            addAll(storedState.profiles.filter { it.id != active?.id })
                        }
                        for (candidate in candidates) {
                            if (HealthClient.check(candidate.url, timeoutMs = 2000) is HealthResult.Ok) {
                                if (candidate.id != storedState.active?.id) {
                                    storedState = store.activate(candidate.id)
                                }
                                break
                            }
                        }
                        probingStartup = false
                    }
                }

                when {
                    probingStartup -> {
                        Surface(
                            modifier = Modifier.fillMaxSize(),
                            color = MaterialTheme.colorScheme.background,
                        ) {
                            Column(
                                modifier = Modifier.fillMaxSize(),
                                verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                CircularProgressIndicator()
                                Text(
                                    text = stringResource(R.string.connecting),
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                        }
                    }

                    showSetup || storedState.active == null -> {
                        ServerSetupScreen(
                            state = storedState,
                            canCancel = storedState.active != null,
                            onAddAndConnect = { name, normalizedUrl ->
                                storedState = store.upsertAndActivate(name, normalizedUrl)
                                showSetup = false
                            },
                            onSelectProfile = { profile ->
                                storedState = store.activate(profile.id)
                                showSetup = false
                            },
                            onDeleteProfile = { profile ->
                                storedState = store.delete(profile.id)
                            },
                            onToggleAutoFallback = { enabled ->
                                storedState = store.setAutoFallback(enabled)
                            },
                            onCancel = {
                                showSetup = false
                            },
                        )
                    }

                    else -> {
                        val active = storedState.active!!
                        MarsWebViewScreen(
                            serverUrl = active.url,
                            immersive = readerActive,
                            jsBridge = jsBridge,
                            onWebViewReady = { webView = it },
                            onCurrentUrlChanged = { url ->
                                currentWebUrl = url
                            },
                            onShowFileChooser = { callback, params ->
                                pendingFileCallback?.onReceiveValue(null)
                                pendingFileCallback = callback
                                try {
                                    val intent: Intent = params.createIntent()
                                    fileChooserLauncher.launch(intent)
                                    true
                                } catch (_: Exception) {
                                    pendingFileCallback = null
                                    callback.onReceiveValue(null)
                                    false
                                }
                            },
                            onOpenServerSettings = {
                                applyReaderWindowMode(false)
                                readerActive = false
                                interceptVolume = false
                                showSetup = true
                            },
                        )
                    }
                }
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (readerActive && interceptVolume && !showSetup) {
            val jsKey = when (event.keyCode) {
                KeyEvent.KEYCODE_VOLUME_DOWN -> "AudioVolumeDown"
                KeyEvent.KEYCODE_VOLUME_UP -> "AudioVolumeUp"
                else -> null
            }
            if (jsKey != null) {
                if (event.action == KeyEvent.ACTION_DOWN) {
                    val script =
                        "window.dispatchEvent(new KeyboardEvent('keydown',{key:'$jsKey',bubbles:true,cancelable:true}));"
                    webView?.evaluateJavascript(script, null)
                }
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun applyReaderWindowMode(reading: Boolean) {
        if (reading) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        if (reading) {
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
        }
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onStop() {
        super.onStop()
        CookieManager.getInstance().flush()
    }
}
