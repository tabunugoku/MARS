package io.github.tabunugoku.mars.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerUrlTest {
    @Test
    fun normalizeAddsHttpSchemeAndTrimsRootSlash() {
        assertEquals("http://192.168.10.128:25600", ServerUrl.normalize("192.168.10.128:25600/"))
        assertEquals("https://mars.example.com", ServerUrl.normalize("  https://MARS.Example.com:443/ "))
        assertEquals("http://nas.local", ServerUrl.normalize("http://nas.local:80"))
    }

    @Test
    fun normalizeCanonicalizesIpv6Hosts() {
        assertEquals(
            "http://[2001:db8::1]:25600",
            ServerUrl.normalize("http://[2001:0db8:0000:0000:0000:0000:0000:0001]:25600/"),
        )
        assertEquals(
            "http://[::1]:25600",
            ServerUrl.normalize("[0:0:0:0:0:0:0:1]:25600"),
        )
        assertTrue(
            ServerUrl.isSameOrigin(
                "http://[2001:0db8::0001]:25600/read/1",
                "http://[2001:db8::1]:25600",
            ),
        )
    }

    @Test
    fun normalizeRejectsInvalidNonRootOrUnsafeUrls() {
        assertNull(ServerUrl.normalize(""))
        assertNull(ServerUrl.normalize("   "))
        assertNull(ServerUrl.normalize("ftp://192.168.10.128"))
        assertNull(ServerUrl.normalize("javascript:alert(1)"))
        assertNull(ServerUrl.normalize("http://user:pass@192.168.10.128:25600"))
        assertNull(ServerUrl.normalize("http://@192.168.10.128:25600"))
        assertNull(ServerUrl.normalize("http://192.168.10.128:25600/mars"))
        assertNull(ServerUrl.normalize("http://192.168.10.128:25600/.."))
        assertNull(ServerUrl.normalize("http://192.168.10.128:99999"))
        assertNull(ServerUrl.normalize("http://192.168.10.128:abc"))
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
                "https://mars.example.com",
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
