package io.github.tabunugoku.mars.data

import java.net.Inet6Address
import java.net.InetAddress
import java.net.URI
import java.util.Locale

object ServerUrl {
    /**
     * Normalizes user-entered server addresses into a root http(s) origin URL
     * without path prefixes, trailing slashes, query parameters, fragments, or
     * userinfo (MARS serves its SPA and /api/v1 from the origin root).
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
        if (uri.rawUserInfo != null) return null
        if (uri.rawQuery != null || uri.rawFragment != null) return null

        val path = uri.rawPath ?: ""
        if (path.isNotEmpty() && path != "/") return null

        val canonicalHost = canonicalizeHost(uri.host) ?: return null
        val portPart = canonicalPort(scheme, uri.port, uri.rawAuthority) ?: return null
        return "$scheme://$canonicalHost$portPart"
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
        val canonicalHost = canonicalizeHost(uri.host) ?: return null
        val portPart = canonicalPort(scheme, uri.port, uri.rawAuthority) ?: return null
        return "$scheme://$canonicalHost$portPart"
    }

    fun isSameOrigin(a: String?, b: String?): Boolean {
        val oa = originOf(a) ?: return false
        val ob = originOf(b) ?: return false
        return oa == ob
    }

    private fun canonicalizeHost(rawHost: String?): String? {
        if (rawHost.isNullOrEmpty()) return null
        val lower = rawHost.lowercase(Locale.ROOT)
        if (lower.startsWith("[") && lower.endsWith("]")) {
            val inner = lower.substring(1, lower.length - 1)
            if (inner.isEmpty() || "%" in inner) return null
            val addr = try {
                InetAddress.getByName(inner)
            } catch (_: Exception) {
                return null
            }
            if (addr !is Inet6Address) return null
            return "[${compressIpv6(addr.address)}]"
        }
        return lower
    }

    private fun canonicalPort(scheme: String, port: Int, rawAuthority: String?): String? {
        if (rawAuthority != null) {
            // Reject malformed trailing/non-numeric port segments like http://host:abc
            val afterHost = if (rawAuthority.startsWith("[")) {
                val close = rawAuthority.indexOf(']')
                if (close == -1) return null
                rawAuthority.substring(close + 1)
            } else {
                val colon = rawAuthority.indexOf(':')
                if (colon == -1) "" else rawAuthority.substring(colon)
            }
            if (afterHost.isNotEmpty()) {
                if (!afterHost.startsWith(":")) return null
                val parsed = afterHost.substring(1).toIntOrNull() ?: return null
                if (parsed !in 1..65535) return null
            }
        }
        if (port != -1 && port !in 1..65535) return null
        return when {
            port == -1 -> ""
            scheme == "http" && port == 80 -> ""
            scheme == "https" && port == 443 -> ""
            else -> ":$port"
        }
    }

    /** RFC 5952 IPv6 canonical compression matching browser URL serialization. */
    private fun compressIpv6(bytes: ByteArray): String {
        val groups = IntArray(8) { i ->
            ((bytes[i * 2].toInt() and 0xFF) shl 8) or (bytes[i * 2 + 1].toInt() and 0xFF)
        }
        var bestStart = -1
        var bestLen = 0
        var curStart = -1
        var curLen = 0
        for (i in 0 until 8) {
            if (groups[i] == 0) {
                if (curStart == -1) curStart = i
                curLen++
                if (curLen > bestLen) {
                    bestStart = curStart
                    bestLen = curLen
                }
            } else {
                curStart = -1
                curLen = 0
            }
        }
        if (bestLen < 2) bestStart = -1

        val sb = StringBuilder()
        var i = 0
        while (i < 8) {
            if (i == bestStart) {
                sb.append("::")
                i += bestLen
            } else {
                if (i > 0 && sb.last() != ':') sb.append(':')
                sb.append(groups[i].toString(16))
                i++
            }
        }
        return sb.toString()
    }
}
