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
            val seenIds = HashSet<String>()
            val profiles = buildList {
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    val rawId = item.opt("id") as? String ?: continue
                    val rawUrl = item.opt("url") as? String ?: continue
                    val rawName = when (val n = item.opt("name")) {
                        null, JSONObject.NULL -> ""
                        is String -> n
                        else -> continue
                    }
                    val id = rawId.trim()
                    if (id.isEmpty() || !seenIds.add(id)) continue
                    val url = ServerUrl.normalize(rawUrl) ?: continue
                    add(ServerProfile(id = id, name = rawName.trim(), url = url))
                }
            }
            val activeId = (obj.opt("activeId") as? String)?.trim()?.takeIf { it.isNotEmpty() }
            val autoFallback = (obj.opt("autoFallback") as? Boolean) ?: true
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

    fun upsertAndActivate(current: StoredServers, name: String, normalizedUrl: String): StoredServers {
        val existing = current.profiles.firstOrNull { it.url == normalizedUrl }
        val updatedProfile = if (existing != null) {
            existing.copy(name = name.trim().ifBlank { existing.name })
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
        return current.copy(profiles = nextProfiles, activeId = updatedProfile.id)
    }

    fun activate(current: StoredServers, id: String): StoredServers {
        if (current.profiles.none { it.id == id }) return current
        return current.copy(activeId = id)
    }

    fun delete(current: StoredServers, id: String): StoredServers {
        val remaining = current.profiles.filterNot { it.id == id }
        val nextActive = if (current.activeId == id) remaining.firstOrNull()?.id else current.activeId
        return current.copy(profiles = remaining, activeId = nextActive)
    }
}

class ServerStore(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun load(): StoredServers = ServerStoreCodec.decode(prefs.getString(KEY_STATE, null))

    fun save(state: StoredServers) {
        prefs.edit().putString(KEY_STATE, ServerStoreCodec.encode(state)).apply()
    }

    fun upsertAndActivate(name: String, normalizedUrl: String): StoredServers {
        val next = ServerStoreCodec.upsertAndActivate(load(), name, normalizedUrl)
        save(next)
        return next
    }

    fun activate(id: String): StoredServers {
        val next = ServerStoreCodec.activate(load(), id)
        save(next)
        return next
    }

    fun delete(id: String): StoredServers {
        val next = ServerStoreCodec.delete(load(), id)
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
