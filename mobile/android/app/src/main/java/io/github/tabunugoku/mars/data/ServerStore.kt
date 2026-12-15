package io.github.tabunugoku.mars.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class ServerProfile(
    val id: String,
    val name: String,
    val url: String,
)

data class StoredServers(
    val profiles: List<ServerProfile> = emptyList(),
    val activeId: String? = null,
    val autoFallback: Boolean = true,
) {
    val active: ServerProfile?
        get() = profiles.firstOrNull { it.id == activeId } ?: profiles.firstOrNull()
}

object ServerStoreCodec {
    fun encode(state: StoredServers): String {
        val arr = JSONArray()
        for (p in state.profiles) {
            arr.put(
                JSONObject()
                    .put("id", p.id)
                    .put("name", p.name)
                    .put("url", p.url),
            )
        }
        return JSONObject()
            .put("profiles", arr)
            .put("activeId", state.activeId ?: JSONObject.NULL)
            .put("autoFallback", state.autoFallback)
            .toString()
    }

    fun decode(raw: String?): StoredServers {
        if (raw.isNullOrBlank()) return StoredServers()
        return try {
            val obj = JSONObject(raw)
            val arr = obj.optJSONArray("profiles") ?: JSONArray()
            val profiles = buildList {
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    val id = item.optString("id", "").trim()
                    val url = ServerUrl.normalize(item.optString("url", "")) ?: continue
                    val name = item.optString("name", "").trim()
                    if (id.isNotEmpty()) {
                        add(ServerProfile(id = id, name = name, url = url))
                    }
                }
            }
            val activeId = obj.optString("activeId", "").takeIf { it.isNotEmpty() && it != "null" }
            val autoFallback = obj.optBoolean("autoFallback", true)
            StoredServers(
                profiles = profiles,
                activeId = activeId?.takeIf { id -> profiles.any { it.id == id } }
                    ?: profiles.firstOrNull()?.id,
                autoFallback = autoFallback,
            )
        } catch (_: Exception) {
            StoredServers()
        }
    }
}

class ServerStore(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun load(): StoredServers = ServerStoreCodec.decode(prefs.getString(KEY_STATE, null))

    fun save(state: StoredServers) {
        prefs.edit().putString(KEY_STATE, ServerStoreCodec.encode(state)).apply()
    }

    fun upsertAndActivate(name: String, normalizedUrl: String): StoredServers {
        val current = load()
        val existing = current.profiles.firstOrNull { it.url == normalizedUrl }
        val updatedProfile = if (existing != null) {
            existing.copy(name = name.ifBlank { existing.name })
        } else {
            ServerProfile(
                id = UUID.randomUUID().toString(),
                name = name.trim(),
                url = normalizedUrl,
            )
        }
        val nextProfiles = if (existing != null) {
            current.profiles.map { if (it.id == existing.id) updatedProfile else it }
        } else {
            current.profiles + updatedProfile
        }
        val next = current.copy(profiles = nextProfiles, activeId = updatedProfile.id)
        save(next)
        return next
    }

    fun activate(id: String): StoredServers {
        val current = load()
        if (current.profiles.none { it.id == id }) return current
        val next = current.copy(activeId = id)
        save(next)
        return next
    }

    fun delete(id: String): StoredServers {
        val current = load()
        val remaining = current.profiles.filterNot { it.id == id }
        val nextActive = if (current.activeId == id) remaining.firstOrNull()?.id else current.activeId
        val next = current.copy(profiles = remaining, activeId = nextActive)
        save(next)
        return next
    }

    fun setAutoFallback(enabled: Boolean): StoredServers {
        val next = load().copy(autoFallback = enabled)
        save(next)
        return next
    }

    private companion object {
        const val PREFS_NAME = "mars_servers"
        const val KEY_STATE = "state_v1"
    }
}
