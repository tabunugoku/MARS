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
    fun codecHandlesBlankOrMalformedJsonGracefully() {
        assertEquals(StoredServers(), ServerStoreCodec.decode(null))
        assertEquals(StoredServers(), ServerStoreCodec.decode(""))
        assertEquals(StoredServers(), ServerStoreCodec.decode("{not-json"))
        assertNull(ServerStoreCodec.decode("{}").active)
        assertTrue(ServerStoreCodec.decode("{}").autoFallback)
    }
}
