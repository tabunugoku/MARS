package io.github.tabunugoku.mars.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerStoreTest {
    @Test
    fun codecRoundTripsProfilesAndFlags() {
        val input = StoredServers(
            profiles = listOf(
                ServerProfile("p1", "Home LAN", "http://192.168.10.128:25600"),
                ServerProfile("p2", "Tailscale", "https://mars.tailnet.ts.net"),
            ),
            activeId = "p2",
            autoFallback = false,
        )
        val encoded = ServerStoreCodec.encode(input)
        val decoded = ServerStoreCodec.decode(encoded)

        assertEquals(input, decoded)
        assertEquals("p2", decoded.active?.id)
        assertFalse(decoded.autoFallback)
    }

    @Test
    fun codecFiltersInvalidNonStringAndDuplicateProfiles() {
        val raw = """
            {
              "profiles": [
                {"id": "p1", "name": "Good", "url": "http://192.168.10.128:25600/"},
                {"id": "p1", "name": "Dup", "url": "https://dup.example.com"},
                {"id": 123, "name": "BadId", "url": "https://bad.example.com"},
                {"id": "p2", "name": 456, "url": "https://badname.example.com"},
                {"id": "p3", "name": "Subpath", "url": "https://bad.example.com/mars"}
              ],
              "activeId": "missing",
              "autoFallback": true
            }
        """.trimIndent()
        val decoded = ServerStoreCodec.decode(raw)
        assertEquals(1, decoded.profiles.size)
        assertEquals("p1", decoded.profiles[0].id)
        assertEquals("p1", decoded.active?.id)
    }

    @Test
    fun upsertActivateAndDeleteMaintainActiveSelection() {
        var state = ServerStoreCodec.upsertAndActivate(StoredServers(), "LAN", "http://192.168.10.128:25600")
        val firstId = state.active!!.id
        state = ServerStoreCodec.upsertAndActivate(state, "Remote", "https://mars.example.com")
        val secondId = state.active!!.id
        assertEquals(2, state.profiles.size)
        assertEquals(secondId, state.active?.id)

        // Updating existing URL keeps its ID and updates label.
        state = ServerStoreCodec.upsertAndActivate(state, "Home", "http://192.168.10.128:25600")
        assertEquals(2, state.profiles.size)
        assertEquals(firstId, state.active?.id)
        assertEquals("Home", state.active?.name)

        // Deleting active falls back to remaining profile.
        state = ServerStoreCodec.delete(state, firstId)
        assertEquals(1, state.profiles.size)
        assertEquals(secondId, state.active?.id)

        // Deleting last profile leaves active null.
        state = ServerStoreCodec.delete(state, secondId)
        assertTrue(state.profiles.isEmpty())
        assertNull(state.active)
    }

    @Test
    fun codecHandlesBlankOrMalformedJsonGracefully() {
        assertEquals(StoredServers(), ServerStoreCodec.decode(null))
        assertEquals(StoredServers(), ServerStoreCodec.decode(""))
        assertEquals(StoredServers(), ServerStoreCodec.decode("{not-json"))
        assertNull(ServerStoreCodec.decode("{}").active)
        assertTrue(ServerStoreCodec.decode("{}").autoFallback)
    }
}
