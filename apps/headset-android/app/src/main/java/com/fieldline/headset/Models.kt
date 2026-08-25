package com.fieldline.headset

import org.json.JSONObject

enum class ControlAction { ZOOM, TORCH, CAPTURE }

enum class GatewayConnectionState { CONNECTING, CONNECTED, RECONNECTING, REVOKED }

data class QuickAgenda(val command: String, val agenda: String)

data class ControlFrame(
    val version: Int,
    val grantId: String,
    val sequence: Int,
    val action: ControlAction,
    val args: JSONObject,
) {
    companion object {
        fun parse(raw: String): ControlFrame {
            val json = JSONObject(raw)
            return ControlFrame(
                json.getInt("v"),
                json.getString("grantId"),
                json.getInt("seq"),
                ControlAction.valueOf(json.getString("action").uppercase()),
                json.optJSONObject("args") ?: JSONObject(),
            )
        }
    }
}

class ControlValidator {
    private var grantId: String? = null
    private var actions = emptySet<ControlAction>()
    private var lastSequence = 0

    fun open(id: String, granted: Set<ControlAction>) {
        grantId = id
        actions = granted
        lastSequence = 0
    }

    fun revoke(id: String) {
        if (grantId == id) {
            grantId = null
            actions = emptySet()
        }
    }

    fun validate(frame: ControlFrame): String? = when {
        frame.version != 1 -> "Unsupported control version"
        frame.grantId != grantId -> "Stale grant rejected"
        frame.sequence <= lastSequence -> "Replayed control rejected"
        frame.action !in actions -> "Action outside wearer grant"
        else -> null.also { lastSequence = frame.sequence }
    }
}

sealed interface HeadsetScreen {
    data class Pairing(val code: String = "", val message: String = "Speak each digit") : HeadsetScreen
    data class Ring(
        val callId: String,
        val caller: String,
        val organization: String,
        val agenda: String,
        val captureMode: String,
    ) : HeadsetScreen
    data class Waiting(val target: String, val agenda: String, val state: String) : HeadsetScreen
    data class Targets(val targets: List<Pair<String, String>>) : HeadsetScreen
    data class Agendas(
        val target: String,
        val userId: String,
        val choices: List<QuickAgenda>,
    ) : HeadsetScreen
    data class Active(
        val callId: String,
        val agenda: String,
        val participants: String,
        val custody: String,
        val confirmation: String = "Camera under wearer control",
    ) : HeadsetScreen
    data class Message(
        val title: String,
        val detail: String,
        val commands: List<String>,
    ) : HeadsetScreen
}
