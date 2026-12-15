package io.github.tabunugoku.mars.data

import io.github.tabunugoku.mars.bridge.MarsBridgeMessage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class HealthAndBridgeTest {
    @Test
    fun healthParserRequiresStatusOkAndNonEmptyVersion() {
        assertEquals(
            HealthResult.Ok("1.0.2"),
            HealthClient.parseHealthBody("""{"status":"ok","version":"1.0.2"}"""),
        )
        assertEquals(
            HealthResult.NotMars,
            HealthClient.parseHealthBody("""{"status":"down","version":"1.0.2"}"""),
        )
        assertEquals(
            HealthResult.NotMars,
            HealthClient.parseHealthBody("""{"status":"ok"}"""),
        )
        assertEquals(
            HealthResult.NotMars,
            HealthClient.parseHealthBody("""{"version":"1.0.2"}"""),
        )
        assertEquals(
            HealthResult.NotMars,
            HealthClient.parseHealthBody("not json"),
        )
    }

    @Test
    fun bridgeMessageParserValidatesTypes() {
        assertEquals(
            MarsBridgeMessage.ReaderState(reading = true, interceptVolume = false),
            MarsBridgeMessage.parse("""{"type":"readerState","reading":true,"interceptVolume":false}"""),
        )
        assertEquals(
            MarsBridgeMessage.OpenServerSettings,
            MarsBridgeMessage.parse("""{"type":"openServerSettings"}"""),
        )
        assertNull(MarsBridgeMessage.parse("""{"type":"readerState","reading":"yes","interceptVolume":true}"""))
        assertNull(MarsBridgeMessage.parse("""{"type":"unknown"}"""))
        assertNull(MarsBridgeMessage.parse(null))
    }
}
