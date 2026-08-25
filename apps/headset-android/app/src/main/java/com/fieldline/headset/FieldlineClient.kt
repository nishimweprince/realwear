package com.fieldline.headset

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import kotlin.math.min
import kotlin.random.Random

class FieldlineException(
    val status: Int,
    val code: String,
    message: String,
) : Exception(message)

class FieldlineClient(context: Context) {
    private val http = OkHttpClient()
    private val json = "application/json".toMediaType()
    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val refreshMutex = Mutex()
    private val preferences = EncryptedSharedPreferences.create(
        context.applicationContext,
        "device-credential",
        MasterKey.Builder(context.applicationContext).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    @Volatile
    var accessToken: String? = null
        private set
    @Volatile
    private var accessTokenExpiresAtMillis = 0L
    @Volatile
    private var tokenSkewMillis = MAX_TOKEN_SKEW_MILLIS
    var deviceId: String? = preferences.getString("deviceId", null)
        private set

    @Volatile
    private var gatewayRunning = false
    @Volatile
    private var gatewaySocket: WebSocket? = null
    @Volatile
    private var gatewayGeneration = 0L
    private var reconnectAttempt = 0
    private var heartbeatFuture: ScheduledFuture<*>? = null
    private var reconnectFuture: ScheduledFuture<*>? = null
    private var refreshFuture: ScheduledFuture<*>? = null
    private var onGatewayEvent: (JSONObject) -> Unit = {}
    private var onGatewayStatus: (GatewayConnectionState) -> Unit = {}
    private var onCredentialRevoked: () -> Unit = {}

    suspend fun pair(
        workspace: String,
        identifier: String,
        code: String,
        appVersion: String,
        hardwareProfile: JSONObject,
    ) = post(
        "/device-auth/pair",
        JSONObject()
            .put("organizationSlug", workspace)
            .put("identifier", identifier)
            .put("code", code)
            .put("appVersion", appVersion)
            .put("hardwareProfile", hardwareProfile),
        false,
    ).also { result ->
        deviceId = result.getJSONObject("device").getString("id")
        storeAccessToken(result)
        preferences.edit()
            .putString("deviceId", deviceId)
            .putString("credential", result.getString("credential"))
            .apply()
    }

    suspend fun refresh(): String = ensureFreshAccessToken(force = true)

    suspend fun invitations() = get("/device/calls/invitations")

    suspend fun respond(callId: String, response: String) =
        post("/device/calls/$callId/invitations/respond", JSONObject().put("response", response))

    suspend fun join(callId: String) = post("/device/calls/$callId/join", JSONObject())

    suspend fun startCall(userIds: List<String>, agenda: String) =
        post(
            "/device/calls",
            JSONObject()
                .put("agenda", agenda.trim())
                .put("mode", "video")
                .put("invitedUserIds", JSONArray(userIds)),
        )

    suspend fun grant(grantId: String, actions: Set<ControlAction>) =
        post(
            "/device/control-grants/$grantId/grant",
            JSONObject().put("actions", JSONArray(actions.map { it.name.lowercase() })),
        )

    suspend fun revoke(grantId: String) =
        post("/device/control-grants/$grantId/revoke", JSONObject())

    suspend fun confirm(frame: ControlFrame, result: JSONObject) =
        post(
            "/device/control-grants/${frame.grantId}/actions/confirm",
            JSONObject()
                .put("seq", frame.sequence)
                .put("action", frame.action.name.lowercase())
                .put("args", frame.args)
                .put("result", result),
        )

    @Synchronized
    fun startGateway(
        onEvent: (JSONObject) -> Unit,
        onStatus: (GatewayConnectionState) -> Unit,
        onRevoked: () -> Unit,
    ) {
        onGatewayEvent = onEvent
        onGatewayStatus = onStatus
        onCredentialRevoked = onRevoked
        if (gatewayRunning) return
        gatewayRunning = true
        reconnectAttempt = 0
        connectGateway(GatewayConnectionState.CONNECTING)
    }

    @Synchronized
    fun stopGateway() {
        gatewayRunning = false
        gatewayGeneration += 1
        heartbeatFuture?.cancel(false)
        reconnectFuture?.cancel(false)
        heartbeatFuture = null
        reconnectFuture = null
        val socket = gatewaySocket
        gatewaySocket = null
        socket?.close(1000, "client_stopped")
    }

    fun shutdown() {
        stopGateway()
        refreshFuture?.cancel(false)
        refreshFuture = null
        scope.cancel()
        scheduler.shutdownNow()
    }

    @Synchronized
    fun clearCredential() {
        accessToken = null
        accessTokenExpiresAtMillis = 0L
        deviceId = null
        refreshFuture?.cancel(false)
        refreshFuture = null
        preferences.edit().clear().apply()
    }

    private fun connectGateway(status: GatewayConnectionState) {
        val generation: Long
        synchronized(this) {
            if (!gatewayRunning) return
            gatewayGeneration += 1
            generation = gatewayGeneration
            reconnectFuture?.cancel(false)
            reconnectFuture = null
            gatewaySocket?.cancel()
            gatewaySocket = null
        }
        onGatewayStatus(status)
        scope.launch {
            try {
                val token = ensureFreshAccessToken()
                if (!isCurrentGeneration(generation)) return@launch
                val request = Request.Builder()
                    .url(
                        BuildConfig.API_ORIGIN
                            .replace("https://", "wss://")
                            .replace("http://", "ws://")
                            .replace("/api/v1", "/device-gateway"),
                    )
                    .header("Authorization", "Bearer $token")
                    .header("X-Device-App-Version", BuildConfig.VERSION_NAME)
                    .build()
                val socket = http.newWebSocket(request, gatewayListener(generation))
                synchronized(this@FieldlineClient) {
                    if (isCurrentGeneration(generation)) gatewaySocket = socket else socket.cancel()
                }
            } catch (error: Throwable) {
                if (isCurrentGeneration(generation) && gatewayRunning) {
                    scheduleReconnect(generation)
                }
            }
        }
    }

    private fun gatewayListener(generation: Long) = object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            if (!isCurrent(webSocket, generation)) return
            webSocket.send(
                JSONObject()
                    .put("type", "session.start")
                    .put("appVersion", BuildConfig.VERSION_NAME)
                    .toString(),
            )
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            if (!isCurrent(webSocket, generation)) return
            val event = runCatching { JSONObject(text) }.getOrNull() ?: return
            if (event.optString("type") == "gateway.ready") {
                val intervalSeconds = event.optLong("heartbeatIntervalSeconds", 30).coerceAtLeast(1)
                synchronized(this@FieldlineClient) {
                    if (!isCurrent(webSocket, generation)) return
                    reconnectAttempt = 0
                    heartbeatFuture?.cancel(false)
                    heartbeatFuture = scheduler.scheduleAtFixedRate(
                        {
                            if (isCurrent(webSocket, generation)) {
                                webSocket.send(
                                    JSONObject()
                                        .put("type", "heartbeat")
                                        .put("appVersion", BuildConfig.VERSION_NAME)
                                        .toString(),
                                )
                            }
                        },
                        intervalSeconds,
                        intervalSeconds,
                        TimeUnit.SECONDS,
                    )
                }
                onGatewayStatus(GatewayConnectionState.CONNECTED)
                return
            }
            onGatewayEvent(event)
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            if (!isCurrent(webSocket, generation)) return
            when (code) {
                4001 -> terminateRevokedCredential()
                4000 -> scheduleReconnect(generation)
                else -> scheduleReconnect(generation)
            }
        }

        override fun onFailure(webSocket: WebSocket, error: Throwable, response: Response?) {
            if (!isCurrent(webSocket, generation)) return
            if (response?.code == 401) {
                accessToken = null
                accessTokenExpiresAtMillis = 0L
            }
            scheduleReconnect(generation)
        }
    }

    private fun scheduleReconnect(generation: Long) {
        synchronized(this) {
            if (!gatewayRunning || generation != gatewayGeneration || reconnectFuture != null) return
            heartbeatFuture?.cancel(false)
            heartbeatFuture = null
            gatewaySocket = null
            val ceiling = min(MAX_RECONNECT_DELAY_MILLIS, MIN_RECONNECT_DELAY_MILLIS * (1L shl reconnectAttempt.coerceAtMost(15)))
            reconnectAttempt += 1
            val delay = if (ceiling <= 1) 0 else Random.nextLong(ceiling)
            onGatewayStatus(GatewayConnectionState.RECONNECTING)
            reconnectFuture = scheduler.schedule(
                {
                    synchronized(this@FieldlineClient) { reconnectFuture = null }
                    connectGateway(GatewayConnectionState.RECONNECTING)
                },
                delay,
                TimeUnit.MILLISECONDS,
            )
        }
    }

    private fun terminateRevokedCredential() {
        synchronized(this) {
            if (!gatewayRunning && deviceId == null) return
            gatewayRunning = false
            gatewayGeneration += 1
            heartbeatFuture?.cancel(false)
            reconnectFuture?.cancel(false)
            heartbeatFuture = null
            reconnectFuture = null
            gatewaySocket = null
        }
        clearCredential()
        onGatewayStatus(GatewayConnectionState.REVOKED)
        onCredentialRevoked()
    }

    private fun isCurrentGeneration(generation: Long) =
        gatewayRunning && generation == gatewayGeneration

    private fun isCurrent(webSocket: WebSocket, generation: Long) =
        isCurrentGeneration(generation) && (gatewaySocket == null || gatewaySocket === webSocket)

    private suspend fun ensureFreshAccessToken(force: Boolean = false): String {
        val current = accessToken
        if (!force && current != null && accessTokenExpiresAtMillis - System.currentTimeMillis() > tokenSkewMillis) {
            return current
        }
        return refreshMutex.withLock {
            val lockedCurrent = accessToken
            if (!force && lockedCurrent != null && accessTokenExpiresAtMillis - System.currentTimeMillis() > tokenSkewMillis) {
                return@withLock lockedCurrent
            }
            try {
                exchangeCredential()
            } catch (error: FieldlineException) {
                if (error.status == 401) terminateRevokedCredential()
                throw error
            }
        }
    }

    private suspend fun refreshRejectedAccessToken(rejectedToken: String?): String =
        refreshMutex.withLock {
            val current = accessToken
            if (
                current != null &&
                current != rejectedToken &&
                accessTokenExpiresAtMillis - System.currentTimeMillis() > tokenSkewMillis
            ) {
                return@withLock current
            }
            try {
                exchangeCredential()
            } catch (error: FieldlineException) {
                if (error.status == 401) terminateRevokedCredential()
                throw error
            }
        }

    private suspend fun exchangeCredential(): String {
        val id = deviceId ?: error("Device has not paired")
        val credential = preferences.getString("credential", null) ?: error("Credential unavailable")
        val result = post(
            "/device-auth/token",
            JSONObject().put("deviceId", id).put("credential", credential),
            authenticated = false,
        )
        storeAccessToken(result)
        return result.getString("accessToken")
    }

    private fun storeAccessToken(result: JSONObject) {
        val expiresAt = Instant.parse(result.getString("expiresAt")).toEpochMilli()
        val ttlMillis = (expiresAt - System.currentTimeMillis()).coerceAtLeast(0)
        accessToken = result.getString("accessToken")
        accessTokenExpiresAtMillis = expiresAt
        tokenSkewMillis = min(MAX_TOKEN_SKEW_MILLIS, (ttlMillis * 0.2).toLong().coerceAtLeast(1_000))
        scheduleProactiveRefresh(ttlMillis)
    }

    private fun scheduleProactiveRefresh(ttlMillis: Long) {
        refreshFuture?.cancel(false)
        if (ttlMillis <= 0 || deviceId == null) return
        refreshFuture = scheduler.schedule(
            { refreshInBackground(0) },
            (ttlMillis * 0.8).toLong().coerceAtLeast(1_000),
            TimeUnit.MILLISECONDS,
        )
    }

    private fun refreshInBackground(attempt: Int) {
        scope.launch {
            runCatching { refresh() }
                .onFailure { error ->
                    if (deviceId == null || error is FieldlineException && error.status == 401) return@onFailure
                    val ceiling = min(MAX_RECONNECT_DELAY_MILLIS, MIN_RECONNECT_DELAY_MILLIS * (1L shl attempt.coerceAtMost(15)))
                    val delay = if (ceiling <= 1) 0 else Random.nextLong(ceiling)
                    refreshFuture = scheduler.schedule(
                        { refreshInBackground(attempt + 1) },
                        delay,
                        TimeUnit.MILLISECONDS,
                    )
                }
        }
    }

    private suspend fun get(path: String) = request(path, "GET", null, true)

    private suspend fun post(path: String, body: JSONObject, authenticated: Boolean = true) =
        request(path, "POST", body, authenticated)

    private suspend fun request(
        path: String,
        method: String,
        body: JSONObject?,
        authenticated: Boolean,
        retryAfterRefresh: Boolean = true,
    ): JSONObject {
        val requestToken = if (authenticated) ensureFreshAccessToken() else null
        val (status, text) = withContext(Dispatchers.IO) {
            val builder = Request.Builder().url(BuildConfig.API_ORIGIN + path)
            if (authenticated) {
                builder.header("Authorization", "Bearer ${requestToken ?: error("Access token unavailable")}")
            }
            builder.method(method, body?.toString()?.toRequestBody(json))
            http.newCall(builder.build()).execute().use { response ->
                response.code to response.body?.string().orEmpty()
            }
        }
        if (status !in 200..299) {
            if (authenticated && status == 401 && retryAfterRefresh) {
                refreshRejectedAccessToken(requestToken)
                return request(path, method, body, authenticated, retryAfterRefresh = false)
            }
            throw parseFailure(status, text)
        }
        return if (text.startsWith("[")) {
            JSONObject().put("items", JSONArray(text))
        } else {
            JSONObject(text.ifBlank { "{}" })
        }
    }

    private fun parseFailure(status: Int, text: String): FieldlineException {
        val envelope = runCatching { JSONObject(text).optJSONObject("error") }.getOrNull()
        return FieldlineException(
            status = envelope?.optInt("status", status) ?: status,
            code = envelope?.optString("code")?.takeIf { it.isNotBlank() } ?: "HTTP_$status",
            message = envelope?.optString("message")?.takeIf { it.isNotBlank() } ?: "Request failed",
        )
    }

    companion object {
        private const val MAX_TOKEN_SKEW_MILLIS = 120_000L
        private const val MIN_RECONNECT_DELAY_MILLIS = 1_000L
        private const val MAX_RECONNECT_DELAY_MILLIS = 30_000L
    }
}
