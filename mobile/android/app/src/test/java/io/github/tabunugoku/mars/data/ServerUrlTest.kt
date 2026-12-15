package io.github.tabunugoku.mars.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerUrlTest {
    @Test
    fun normalizeAddsHttpSchemeAndTrimsTrailingSlashes() {
        assertEquals("http://192.168.10.128:25600", ServerUrl.normalize("192.168.10.128:25600/"))
        assertEquals("https://mars.example.com", ServerUrl.normalize("  https://MARS.Example.com:443/// "))
        assertEquals("http://nas.local/mars", ServerUrl.normalize("http://nas.local:80/mars/"))
    }

    @Test
    fun normalizeRejectsInvalidOrUnsafeUrls() {
        assertNull(ServerUrl.normalize(""))
        assertNull(ServerUrl.normalize("   "))
        assertNull(ServerUrl.normalize("ftp://192.168.10.128"))
        assertNull(ServerUrl.normalize("javascript:alert(1)"))
        assertNull(ServerUrl.normalize("http://user:pass@192.168.10.128:25600"))
        assertNull(ServerUrl.normalize("http://192.168.10.128:25600?foo=bar"))
        assertNull(ServerUrl.normalize("http://192.168.10.128:25600#frag"))
    }

    @Test
    fun isSameOriginHandlesDefaultPortsAndPaths() {
        assertTrue(
            ServerUrl.isSameOrigin(
                "http://192.168.10.128:25600/read/123",
                "http://192.168.10.128:25600",
            ),
        )
        assertTrue(
            ServerUrl.isSameOrigin(
                "https://mars.example.com:443/series/1",
                "https://mars.example.com/mars",
            ),
        )
        assertFalse(
            ServerUrl.isSameOrigin(
                "https://github.com/tabunugoku/MARS",
                "http://192.168.10.128:25600",
            ),
        )
        assertFalse(
            ServerUrl.isSameOrigin(
                "http://192.168.10.128:25601",
                "http://192.168.10.128:25600",
            ),
        )
    }
}
