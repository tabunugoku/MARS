package io.github.tabunugoku.mars.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

sealed interface HealthResult {
    data class Ok(val version: String) : HealthResult
    data object NotMars : HealthResult
    data class Unreachable(val reason: String) : HealthResult
}

object HealthClient {
    suspend fun check(baseUrl: String, timeoutMs: Int = 4000): HealthResult =
        withContext(Dispatchers.IO) {
            var conn: HttpURLConnection? = null
            try {
                val endpoint = URL("$baseUrl/api/v1/healthz")
                conn = (endpoint.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = timeoutMs
                    readTimeout = timeoutMs
                    instanceFollowRedirects = true
                    setRequestProperty("Accept", "application/json")
                }
                val code = conn.responseCode
                if (code !in 200..299) {
                    return@withContext HealthResult.Unreachable("HTTP $code")
                }
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)
                val status = json.optString("status", "")
                val version = json.optString("version", "")
                if (status.isEmpty() && version.isEmpty()) {
                    HealthResult.NotMars
                } else {
                    HealthResult.Ok(version = version)
                }
            } catch (e: org.json.JSONException) {
                HealthResult.NotMars
            } catch (e: Exception) {
                HealthResult.Unreachable(e.message ?: e.javaClass.simpleName)
            } finally {
                conn?.disconnect()
            }
        }
}
