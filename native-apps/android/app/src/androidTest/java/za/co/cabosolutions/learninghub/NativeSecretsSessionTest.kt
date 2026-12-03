package za.co.cabosolutions.learninghub

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeSecretsSessionTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val secrets = NativeSecrets(context)
    private val firstToken = "synthetic-cabo-test-session-token-one"
    private val secondToken = "synthetic-cabo-test-session-token-two"
    private val scopedKeys = listOf("support_drafts", "support_courses", "support_drafts_owner")

    @Before
    fun before() { secrets.clearSession() }

    @After
    fun after() { secrets.clearSession() }

    @Test
    fun expiryRemovesSessionAndOfflineSupportData() {
        secrets.storeSession(firstToken, 60)
        scopedKeys.forEach { secrets.put(it, "synthetic fixture") }
        assertEquals(firstToken, secrets.activeToken())
        assertNull(secrets.activeToken(now = System.currentTimeMillis() + 61_000))
        assertNull(secrets.activeToken())
        scopedKeys.forEach { assertNull(secrets.get(it)) }
    }

    @Test
    fun replacingAccountPurgesDraftsAndRejectsPreviousSessionExpiry() {
        secrets.storeSession(firstToken, 60)
        scopedKeys.forEach { secrets.put(it, "synthetic fixture") }
        val otherInstance = NativeSecrets(context)

        otherInstance.storeSession(secondToken, 60)

        assertFalse(secrets.expireSession(firstToken))
        assertEquals(secondToken, secrets.activeToken())
        scopedKeys.forEach { assertNull(secrets.get(it)) }
        assertTrue(secrets.expireSession(secondToken))
        assertNull(otherInstance.activeToken())
    }

    @Test
    fun previousReleaseUnboundedSessionRequiresFreshSignIn() {
        secrets.put("token", firstToken)
        scopedKeys.forEach { secrets.put(it, "synthetic fixture") }
        assertNull(secrets.activeToken())
        assertNull(secrets.get("token"))
        scopedKeys.forEach { assertNull(secrets.get(it)) }
    }
}
