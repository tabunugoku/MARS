package io.github.tabunugoku.mars.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

sealed interface HealthResult {
    data class Ok(val version: String) : HealthResult
    data object NotMars : HealthResult
    data class Unreachable(val reason: String) : HealthResult
}

object HealthClient {
    private const val MAX_BODY_BYTES = 16 * 1024

    suspend fun check(baseUrl: String, timeoutMs: Int = 4000): HealthResult =
        withContext(Dispatchers.IO) {
            var conn: HttpURLConnection? = null
            try {
                val endpoint = URL("$baseUrl/api/v1/healthz")
                conn = (endpoint.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = timeoutMs
                    readTimeout = timeoutMs
                    // Do not silently follow redirects to another origin during health checks.
                    instanceFollowRedirects = false
                    setRequestProperty("Accept", "application/json")
                }
                val code = conn.responseCode
                if (code != HttpURLConnection.HTTP_OK) {
                    return@withContext HealthResult.Unreachable("HTTP $code")
                }
                val body = readBoundedUtf8(conn.inputStream, MAX_BODY_BYTES)
                    ?: return@withContext HealthResult.NotMars
                parseHealthBody(body)
            } catch (e: Exception) {
                HealthResult.Unreachable(e.message ?: e.javaClass.simpleName)
            } finally {
                conn?.disconnect()
            }
        }

    internal fun parseHealthBody(body: String): HealthResult {
        return try {
            val json = JSONObject(body)
            val status = json.opt("status") as? String
            val version = (json.opt("version") as? String)?.trim()
            if (status == "ok" && !version.isNullOrEmpty()) {
                HealthResult.Ok(version = version)
            } else {
                HealthResult.NotMars
            }
        } catch (_: JSONException) {
            HealthResult.NotMars
        }
    }

    private fun readBoundedUtf8(stream: InputStream, maxBytes: Int): String? {
        stream.use { input ->
            val out = ByteArrayOutputStream()
            val buf = ByteArray(4096)
            var total = 0
            while (true) {
                val n = input.read(buf)
                if (n == -1) break
                total += n
                if (total > maxBytes) return null
                out.write(buf, 0, n)
            }
            return out.toString(Charsets.UTF_8.name())
        }
    }
}
