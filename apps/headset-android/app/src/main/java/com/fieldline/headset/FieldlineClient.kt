package com.fieldline.headset

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import kotlinx.coroutines.Dispatchers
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
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

class FieldlineClient(context: Context) {
    private val http = OkHttpClient()
    private val json = "application/json".toMediaType()
    private val heartbeatExecutor = Executors.newSingleThreadScheduledExecutor()
    private val preferences = EncryptedSharedPreferences.create(
        context,
        "device-credential",
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )
    var accessToken: String? = null
        private set
    var deviceId: String? = preferences.getString("deviceId", null)
        private set

    suspend fun pair(workspace: String, identifier: String, code: String, appVersion: String) =
        post("/device-auth/pair", JSONObject()
            .put("organizationSlug", workspace)
            .put("identifier", identifier)
            .put("code", code)
            .put("appVersion", appVersion), false).also { result ->
            deviceId = result.getJSONObject("device").getString("id")
            accessToken = result.getString("accessToken")
            preferences.edit()
                .putString("deviceId", deviceId)
                .putString("credential", result.getString("credential"))
                .apply()
        }

    suspend fun refresh() {
        val id = deviceId ?: error("Device has not paired")
        val credential = preferences.getString("credential", null) ?: error("Credential unavailable")
        accessToken = post("/device-auth/token", JSONObject()
            .put("deviceId", id)
            .put("credential", credential), false).getString("accessToken")
    }

    suspend fun invitations() = get("/device/calls/invitations")

    suspend fun respond(callId: String, response: String) =
        post("/device/calls/$callId/invitations/respond", JSONObject().put("response", response))

    suspend fun join(callId: String) = post("/device/calls/$callId/join", JSONObject())

    suspend fun startCall(userIds: List<String>, agenda: String) =
        post("/device/calls", JSONObject()
            .put("agenda", agenda.trim())
            .put("mode", "video")
            .put("invitedUserIds", JSONArray(userIds)))

    suspend fun grant(grantId: String, actions: Set<ControlAction>) =
        post("/device/control-grants/$grantId/grant", JSONObject().put(
            "actions",
            JSONArray(actions.map { it.name.lowercase() }),
        ))

    suspend fun revoke(grantId: String) =
        post("/device/control-grants/$grantId/revoke", JSONObject())

    suspend fun confirm(frame: ControlFrame, result: JSONObject) =
        post("/device/control-grants/${frame.grantId}/actions/confirm", JSONObject()
            .put("seq", frame.sequence)
            .put("action", frame.action.name.lowercase())
            .put("args", frame.args)
            .put("result", result))

    fun gateway(onEvent: (JSONObject) -> Unit): WebSocket {
        val request = Request.Builder()
            .url(BuildConfig.API_ORIGIN.replace("https://", "wss://").replace("/api/v1", "/device-gateway"))
            .header("Authorization", "Bearer ${accessToken ?: error("Access token unavailable")}")
            .header("X-Device-App-Version", BuildConfig.VERSION_NAME)
            .build()
        return http.newWebSocket(request, object : WebSocketListener() {
            private var heartbeat: ScheduledFuture<*>? = null

            override fun onOpen(webSocket: WebSocket, response: Response) {
                webSocket.send(JSONObject().put("type", "session.start").put("appVersion", BuildConfig.VERSION_NAME).toString())
                heartbeat = heartbeatExecutor.scheduleAtFixedRate(
                    {
                        webSocket.send(
                            JSONObject()
                                .put("type", "heartbeat")
                                .put("appVersion", BuildConfig.VERSION_NAME)
                                .toString(),
                        )
                    },
                    30,
                    30,
                    TimeUnit.SECONDS,
                )
            }
            override fun onMessage(webSocket: WebSocket, text: String) = onEvent(JSONObject(text))
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                heartbeat?.cancel(false)
            }
            override fun onFailure(webSocket: WebSocket, error: Throwable, response: Response?) {
                heartbeat?.cancel(false)
            }
        })
    }

    private suspend fun get(path: String) = request(path, "GET", null, true)
    private suspend fun post(path: String, body: JSONObject, authenticated: Boolean = true) =
        request(path, "POST", body, authenticated)

    private suspend fun request(path: String, method: String, body: JSONObject?, authenticated: Boolean) =
        withContext(Dispatchers.IO) {
            val builder = Request.Builder().url(BuildConfig.API_ORIGIN + path)
            if (authenticated) builder.header("Authorization", "Bearer ${accessToken ?: error("Access token unavailable")}")
            builder.method(method, body?.toString()?.toRequestBody(json))
            http.newCall(builder.build()).execute().use { response ->
                val text = response.body?.string().orEmpty()
                if (!response.isSuccessful) error(JSONObject(text).optString("message", "Request failed"))
                if (text.startsWith("[")) JSONObject().put("items", JSONArray(text)) else JSONObject(text.ifBlank { "{}" })
            }
        }
}
