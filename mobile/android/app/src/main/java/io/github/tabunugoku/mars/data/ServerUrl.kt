package io.github.tabunugoku.mars.data

import java.net.URI
import java.util.Locale

object ServerUrl {
    /**
     * Normalizes user-entered server addresses into a clean http(s) base URL
     * without trailing slashes, query parameters, fragments, or userinfo.
     * Returns null if the input cannot be parsed as a valid http(s) URL.
     */
    fun normalize(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        val withScheme = if ("://" in trimmed) trimmed else "http://$trimmed"
        val uri = try {
            URI(withScheme)
        } catch (_: Exception) {
            return null
        }
        val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return null
        if (scheme != "http" && scheme != "https") return null
        if (!uri.rawUserInfo.isNullOrEmpty()) return null
        if (uri.rawQuery != null || uri.rawFragment != null) return null

        val host = uri.host?.lowercase(Locale.ROOT) ?: return null
        if (host.isEmpty()) return null

        val port = uri.port
        if (port != -1 && (port < 1 || port > 65535)) return null

        val cleanPath = (uri.rawPath ?: "").trimEnd('/')
        val portPart = when {
            port == -1 -> ""
            scheme == "http" && port == 80 -> ""
            scheme == "https" && port == 443 -> ""
            else -> ":$port"
        }
        return "$scheme://$host$portPart$cleanPath"
    }

    /**
     * Returns canonical `scheme://host[:port]` (omitting default ports 80/443),
     * or null if invalid.
     */
    fun originOf(raw: String?): String? {
        if (raw.isNullOrBlank()) return null
        val uri = try {
            URI(raw.trim())
        } catch (_: Exception) {
            return null
        }
        val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return null
        if (scheme != "http" && scheme != "https") return null
        val host = uri.host?.lowercase(Locale.ROOT) ?: return null
        if (host.isEmpty()) return null
        val port = uri.port
        val portPart = when {
            port == -1 -> ""
            scheme == "http" && port == 80 -> ""
            scheme == "https" && port == 443 -> ""
            else -> ":$port"
        }
        return "$scheme://$host$portPart"
    }

    fun isSameOrigin(a: String?, b: String?): Boolean {
        val oa = originOf(a) ?: return false
        val ob = originOf(b) ?: return false
        return oa == ob
    }
}
