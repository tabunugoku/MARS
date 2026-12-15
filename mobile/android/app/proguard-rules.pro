# Keep @JavascriptInterface methods on MarsJsBridge for R8 release minification.
-keepclassmembers class io.github.tabunugoku.mars.bridge.MarsJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
