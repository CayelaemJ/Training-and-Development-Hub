package za.co.cabosolutions.learninghub

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

// No passwords/cookies and no plaintext learner data are stored.
// PKCE verifier/state and short-lived native session stay encrypted under
// a non-exportable Android Keystore key; app backup is disabled.
internal class NativeSecrets(context: Context) {
    private companion object {
        val accountLock = Any()
        const val SESSION = "native_session"
    }

    private val prefs = context.applicationContext.getSharedPreferences("cabo_native_secrets_v1", Context.MODE_PRIVATE)
    private val alias = "cabo_native_auth_key_v1"

    private fun secretKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = store.getKey(alias, null) as? SecretKey
        if (existing != null) return existing
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build())
        return generator.generateKey()
    }

    @Synchronized
    fun put(name: String, value: String?) {
        if (value == null) {
            prefs.edit().remove(name).apply()
            return
        }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        val result = cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        prefs.edit().putString(name, Base64.encodeToString(result, Base64.NO_WRAP)).apply()
    }

    @Synchronized
    fun get(name: String): String? {
        val encoded = prefs.getString(name, null) ?: return null
        return try {
            val stored = Base64.decode(encoded, Base64.NO_WRAP)
            if (stored.size < 13) return null
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, stored.copyOfRange(0, 12)))
            cipher.doFinal(stored.copyOfRange(12, stored.size)).toString(Charsets.UTF_8)
        } catch (_: Exception) {
            put(name, null)
            null
        }
    }

    fun <T> withAccountLock(action: () -> T): T = synchronized(accountLock, action)

    fun storeSession(token: String, expiresInSeconds: Int) = withAccountLock {
        require(expiresInSeconds in 1..3600)
        clearSession()
        put(SESSION, "${System.currentTimeMillis() + expiresInSeconds * 1000L}:$token")
    }

    fun activeToken(now: Long = System.currentTimeMillis()): String? = withAccountLock {
        val record = get(SESSION)
        val expiresAt = record?.substringBefore(':')?.toLongOrNull()
        val token = record?.substringAfter(':', missingDelimiterValue = "")
        if (expiresAt == null || expiresAt <= now || token.isNullOrBlank()) {
            if (record != null || prefs.contains("token") || prefs.contains("support_drafts_owner") ||
                prefs.contains("support_drafts") || prefs.contains("support_courses")) clearSession()
            null
        } else token
    }

    fun expireSession(expectedToken: String): Boolean = withAccountLock {
        if (activeToken() != expectedToken) return@withAccountLock false
        clearSession()
        true
    }

    fun clearSession() = withAccountLock {
        prefs.edit()
            .remove(SESSION).remove("token")
            .remove("support_drafts").remove("support_courses").remove("support_drafts_owner")
            .apply()
    }

    fun clearChallenge() { put("verifier", null); put("state", null) }
}
