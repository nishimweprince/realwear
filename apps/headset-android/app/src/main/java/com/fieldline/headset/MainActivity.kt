package com.fieldline.headset

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.view.Gravity
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.Instant
import java.util.Locale

class MainActivity : ComponentActivity(), TextToSpeech.OnInitListener {
    private val client by lazy { FieldlineClient(this) }
    private val validator = ControlValidator()
    private lateinit var media: LiveKitSession
    private lateinit var speech: TextToSpeech
    private var screen: HeadsetScreen = HeadsetScreen.Pairing()
    private var activeGrantId: String? = null
    private var pendingGrantId: String? = null
    private var pendingActions = emptySet<ControlAction>()
    private var controlHolder = "Remote observer"
    private var grantExpiresAt = 0L
    private var gateway: okhttp3.WebSocket? = null
    private val custodyClock = Handler(Looper.getMainLooper())
    private val custodyTick = object : Runnable {
        override fun run() {
            if (activeGrantId != null) {
                render()
                custodyClock.postDelayed(this, 1_000)
            }
        }
    }

    private val speechReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            intent?.getStringExtra(EXTRA_COMMAND)?.let(::onVoiceCommand)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        speech = TextToSpeech(this, this)
        media = LiveKitSession(this, lifecycleScope, ::executeControl)
        requestMediaPermissions()
        if (client.deviceId != null) lifecycleScope.launch {
            runCatching { client.refresh(); connectGateway() }
                .onFailure { show(HeadsetScreen.Pairing(message = "Pairing expired. Speak a new code.")) }
        } else render()
    }

    override fun onResume() {
        super.onResume()
        ContextCompat.registerReceiver(this, speechReceiver, IntentFilter(ACTION_SPEECH), ContextCompat.RECEIVER_EXPORTED)
        Handler(Looper.getMainLooper()).postDelayed({ registerCommands() }, 150)
    }

    override fun onPause() {
        unregisterReceiver(speechReceiver)
        sendBroadcast(Intent(ACTION_RESTORE).putExtra(EXTRA_SOURCE, packageName))
        super.onPause()
    }

    override fun onDestroy() {
        gateway?.close(1000, "activity_closed")
        custodyClock.removeCallbacks(custodyTick)
        media.disconnect()
        speech.shutdown()
        super.onDestroy()
    }

    override fun onInit(status: Int) { if (status == TextToSpeech.SUCCESS) speech.language = Locale.US }

    private fun onVoiceCommand(command: String) {
        when {
            screen is HeadsetScreen.Pairing && DIGITS.containsKey(command) -> {
                val pairing = screen as HeadsetScreen.Pairing
                if (pairing.code.length < 6) show(pairing.copy(code = pairing.code + DIGITS.getValue(command)))
            }
            command == "Delete digit" && screen is HeadsetScreen.Pairing -> {
                val pairing = screen as HeadsetScreen.Pairing
                show(pairing.copy(code = pairing.code.dropLast(1)))
            }
            command == "Pair device" && screen is HeadsetScreen.Pairing -> pair()
            command == "Accept call" && screen is HeadsetScreen.Ring -> {
                val ring = screen as HeadsetScreen.Ring
                acceptCall(ring.callId, ring.agenda)
            }
            command == "Decline" && screen is HeadsetScreen.Ring -> declineCall((screen as HeadsetScreen.Ring).callId)
            command == "Grant control" && pendingGrantId != null -> grantControl(pendingGrantId!!)
            command == "Stop control" && activeGrantId != null -> revokeControl(activeGrantId!!)
            command == "Mute" -> speak("Microphone muted")
            command == "Call target" -> show(HeadsetScreen.Targets(DEVICE_CALL_TARGETS))
            screen is HeadsetScreen.Targets && command.startsWith("Call ") -> {
                val target = (screen as HeadsetScreen.Targets).targets.firstOrNull {
                    command == "Call ${it.first}"
                }
                if (target != null) show(HeadsetScreen.Agendas(target.first, target.second, QUICK_AGENDAS))
            }
            screen is HeadsetScreen.Agendas && command.startsWith("Agenda ") -> {
                val agendas = screen as HeadsetScreen.Agendas
                val choice = agendas.choices.firstOrNull { command == "Agenda ${it.command}" }
                if (choice != null) startDeviceCall(agendas.target, agendas.userId, choice.agenda)
            }
            command == "Back" && screen is HeadsetScreen.Agendas -> show(HeadsetScreen.Targets(DEVICE_CALL_TARGETS))
            command == "End call" && screen is HeadsetScreen.Active -> {
                media.disconnect(); show(HeadsetScreen.Message("Call ended", "You left the consultation.", "Say \"Call target\""))
            }
        }
        registerCommands()
    }

    private fun pair() = lifecycleScope.launch {
        val pairing = screen as HeadsetScreen.Pairing
        if (pairing.code.length != 6) return@launch show(pairing.copy(message = "Six digits are required"))
        runCatching { client.pair(WORKSPACE, DEVICE_IDENTIFIER, pairing.code, BuildConfig.VERSION_NAME) }
            .onSuccess { connectGateway(); show(HeadsetScreen.Message("Headset paired", "Credential secured on this device.", "Waiting for calls")) }
            .onFailure { show(pairing.copy(message = "${it.message}. Say the code again.")) }
    }

    private fun acceptCall(callId: String, agenda: String) = lifecycleScope.launch {
        runCatching {
            client.respond(callId, "accept")
            val joined = client.join(callId)
            val connection = joined.getJSONObject("connection")
            media.connect(connection.getString("url"), connection.getString("token"))
        }.onSuccess {
            show(HeadsetScreen.Active(callId, agenda, "Remote participant connected", "You hold camera"))
        }.onFailure { show(HeadsetScreen.Message("Call unavailable", it.message ?: "Join failed", "Say \"Try again\"")) }
    }

    private fun declineCall(callId: String) = lifecycleScope.launch {
        client.respond(callId, "decline")
        show(HeadsetScreen.Message("Call declined", "The caller was notified.", "Waiting for another call"))
    }

    private fun startDeviceCall(name: String, userId: String, agenda: String) = lifecycleScope.launch {
        show(HeadsetScreen.Waiting(name, agenda, "Calling · waiting for answer"))
        runCatching {
            val created = client.startCall(listOf(userId), agenda)
            val connection = created.getJSONObject("connection")
            media.connect(connection.getString("url"), connection.getString("token"))
        }.onFailure {
            show(HeadsetScreen.Message("No answer", it.message ?: "Call could not start", "Say \"Call target\""))
        }
    }

    private fun grantControl(grantId: String) = lifecycleScope.launch {
        val actions = pendingActions
        val granted = client.grant(grantId, actions)
        activeGrantId = grantId
        pendingGrantId = null
        grantExpiresAt = Instant.parse(granted.getString("expiresAt")).toEpochMilli()
        validator.open(grantId, actions)
        val active = screen as? HeadsetScreen.Active ?: return@launch
        show(active.copy(custody = "$controlHolder holds ${actions.joinToString { it.name.lowercase() }}"))
        custodyClock.removeCallbacks(custodyTick)
        custodyClock.post(custodyTick)
        speak("Camera control granted")
    }

    private fun revokeControl(grantId: String) = lifecycleScope.launch {
        client.revoke(grantId)
        validator.revoke(grantId)
        activeGrantId = null
        custodyClock.removeCallbacks(custodyTick)
        val active = screen as? HeadsetScreen.Active ?: return@launch
        show(active.copy(custody = "You hold camera", confirmation = "Remote control revoked"))
        speak("Camera control stopped")
    }

    private suspend fun executeControl(frame: ControlFrame) {
        validator.validate(frame)?.let { return speak(it) }
        val result = when (frame.action) {
            ControlAction.ZOOM -> JSONObject().put("level", frame.args.optDouble("level", 1.0).coerceIn(1.0, 5.0))
            ControlAction.TORCH -> JSONObject().put("enabled", frame.args.optBoolean("enabled"))
            ControlAction.CAPTURE -> JSONObject().put("capture", "requested")
        }
        client.confirm(frame, result)
        val message = when (frame.action) {
            ControlAction.ZOOM -> "Remote zoom ${result.getDouble("level")} times"
            ControlAction.TORCH -> "Remote torch ${if (result.getBoolean("enabled")) "on" else "off"}"
            ControlAction.CAPTURE -> "Remote capture taken"
        }
        val active = screen as? HeadsetScreen.Active
        if (active != null) show(active.copy(confirmation = message))
        speak(message)
    }

    private fun connectGateway() {
        gateway = client.gateway { event -> runOnUiThread { onGatewayEvent(event) } }
    }

    private fun onGatewayEvent(event: JSONObject) {
        when (event.optString("type")) {
            "call.ring" -> {
                val payload = event.getJSONObject("payload")
                show(HeadsetScreen.Ring(
                    payload.getString("callId"),
                    payload.optString("callerName", "Organization colleague"),
                    WORKSPACE,
                    payload.optString("agenda", "Agenda not recorded"),
                    payload.optString("recordingMode", "off"),
                ))
            }
            "control.requested" -> {
                val payload = event.getJSONObject("payload")
                pendingGrantId = payload.getString("grantId")
                controlHolder = payload.optString("holderName", "Remote observer")
                pendingActions = payload.getJSONArray("actions").let { values ->
                    (0 until values.length()).map {
                        ControlAction.valueOf(values.getString(it).uppercase())
                    }.toSet()
                }
                val active = screen as? HeadsetScreen.Active
                if (active != null) show(active.copy(custody = "Control requested · wearer decision required"))
            }
            "control.revoked", "control.lapsed" -> {
                activeGrantId?.let(validator::revoke); activeGrantId = null
                custodyClock.removeCallbacks(custodyTick)
                val active = screen as? HeadsetScreen.Active
                if (active != null) show(active.copy(custody = "You hold camera", confirmation = if (event.optString("type") == "control.lapsed") "Control lapsed normally" else "Control revoked"))
            }
            "call.cancelled", "call.expired", "call.missed" -> show(
                HeadsetScreen.Message(
                    event.optString("type").removePrefix("call.").replaceFirstChar { it.uppercase() },
                    "The invitation is no longer available.",
                    "Say \"Call target\"",
                ),
            )
        }
    }

    private fun show(next: HeadsetScreen) { screen = next; render(); registerCommands() }

    private fun render() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(42, 28, 42, 28)
            setBackgroundColor(Color.rgb(14, 36, 54))
        }
        val custody = when (val value = screen) {
            is HeadsetScreen.Active -> if (activeGrantId != null) {
                val remaining = ((grantExpiresAt - System.currentTimeMillis()).coerceAtLeast(0) + 999) / 1_000
                "$controlHolder holds camera · ${remaining / 60}:${(remaining % 60).toString().padStart(2, '0')} left"
            } else value.custody
            else -> "YOU HOLD CAMERA"
        }
        root.addView(line(custody, 22, Color.rgb(159, 179, 192)))
        when (val value = screen) {
            is HeadsetScreen.Pairing -> {
                root.addView(line("PAIR HEADSET", 22, Color.rgb(159, 179, 192)))
                root.addView(line(value.code.padEnd(6, '—').chunked(3).joinToString(" "), 34, Color.WHITE))
                root.addView(line(value.message, 22, Color.rgb(216, 183, 116)))
                root.addView(command("Say each digit")); root.addView(command("Say \"Delete digit\"")); root.addView(command("Say \"Pair device\""))
            }
            is HeadsetScreen.Ring -> {
                root.addView(line("INCOMING ${value.captureMode.uppercase()} CALL", 22, Color.rgb(216, 183, 116)))
                root.addView(line(value.agenda, 34, Color.WHITE))
                root.addView(line("${value.caller} · ${value.organization}", 22, Color.rgb(159, 179, 192)))
                root.addView(command("Say \"Accept call\"")); root.addView(command("Say \"Decline\""))
            }
            is HeadsetScreen.Waiting -> {
                root.addView(line(value.agenda, 34, Color.WHITE))
                root.addView(line("${value.target} · ${value.state}", 22, Color.rgb(159, 179, 192)))
                root.addView(command("Say \"Cancel call\""))
            }
            is HeadsetScreen.Targets -> {
                root.addView(line("CALL AN ORGANIZATION TARGET", 34, Color.WHITE))
                value.targets.forEach { (name, _) -> root.addView(command("Say \"Call $name\"")) }
            }
            is HeadsetScreen.Agendas -> {
                root.addView(line("WHAT NEEDS ATTENTION?", 22, Color.rgb(216, 183, 116)))
                root.addView(line(value.target, 30, Color.WHITE))
                value.choices.forEach { choice ->
                    root.addView(command("Say \"Agenda ${choice.command}\""))
                    root.addView(line(choice.agenda, 18, Color.rgb(159, 179, 192)))
                }
                root.addView(command("Say \"Back\""))
            }
            is HeadsetScreen.Active -> {
                root.addView(line(value.agenda, 30, Color.WHITE))
                root.addView(line(value.participants, 22, Color.rgb(159, 179, 192)))
                root.addView(line(value.confirmation, 22, Color.rgb(159, 179, 192)))
                if (pendingGrantId != null) root.addView(command("Say \"Grant control\""))
                if (activeGrantId != null) root.addView(command("Say \"Stop control\""))
                root.addView(command("Say \"Mute\"")); root.addView(command("Say \"End call\""))
            }
            is HeadsetScreen.Message -> {
                root.addView(line(value.title, 34, Color.WHITE)); root.addView(line(value.detail, 22, Color.rgb(159, 179, 192))); root.addView(command(value.nextCommand))
            }
        }
        setContentView(root)
    }

    private fun line(text: String, size: Int, color: Int) = TextView(this).apply {
        this.text = text; textSize = size.toFloat(); setTextColor(color); gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { setMargins(0, 12, 0, 12) }
        contentDescription = "hf_no_overlay"
    }
    private fun command(text: String) = line(text, 28, Color.WHITE)
    private fun speak(text: String) { speech.speak(text, TextToSpeech.QUEUE_FLUSH, null, "fieldline") }

    private fun registerCommands() {
        val commands = when (screen) {
            is HeadsetScreen.Pairing -> DIGITS.keys + listOf("Delete digit", "Pair device")
            is HeadsetScreen.Ring -> listOf("Accept call", "Decline")
            is HeadsetScreen.Active -> listOfNotNull("Mute", "End call", pendingGrantId?.let { "Grant control" }, activeGrantId?.let { "Stop control" })
            is HeadsetScreen.Targets -> screen.let { value ->
                (value as HeadsetScreen.Targets).targets.map { "Call ${it.first}" }
            }
            is HeadsetScreen.Agendas -> screen.let { value ->
                (value as HeadsetScreen.Agendas).choices.map { "Agenda ${it.command}" } + "Back"
            }
            is HeadsetScreen.Message -> listOf("Call target")
            else -> emptyList()
        }
        sendBroadcast(Intent(ACTION_OVERRIDE).putExtra(EXTRA_SOURCE, packageName).putStringArrayListExtra(EXTRA_COMMANDS, ArrayList(commands)))
    }

    private fun requestMediaPermissions() {
        val permissions = arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO)
        if (permissions.any { ActivityCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED })
            ActivityCompat.requestPermissions(this, permissions, 200)
    }

    companion object {
        private const val WORKSPACE = "northstar"
        private const val DEVICE_IDENTIFIER = "RW-NAV5-CEN-001"
        private const val ACTION_OVERRIDE = "com.realwear.wearhf.intent.action.OVERRIDE_COMMANDS"
        private const val ACTION_RESTORE = "com.realwear.wearhf.intent.action.RESTORE_COMMANDS"
        private const val ACTION_SPEECH = "com.realwear.wearhf.intent.action.SPEECH_EVENT"
        private const val EXTRA_SOURCE = "com.realwear.wearhf.intent.extra.SOURCE_PACKAGE"
        private const val EXTRA_COMMANDS = "com.realwear.wearhf.intent.extra.COMMANDS"
        private const val EXTRA_COMMAND = "com.realwear.wearhf.intent.extra.COMMAND"
        private val DIGITS = mapOf("Zero" to "0", "One" to "1", "Two" to "2", "Three" to "3", "Four" to "4", "Five" to "5", "Six" to "6", "Seven" to "7", "Eight" to "8", "Nine" to "9")
        private val DEVICE_CALL_TARGETS = listOf(
            "Avery" to "00000000-0000-4000-8000-000000000001",
            "Jordan" to "00000000-0000-4000-8000-000000000002",
            "Safety desk" to "00000000-0000-4000-8000-000000000003",
        )
        // Compile-time defaults keep the headset flow deterministic and voice
        // friendly. A later configuration surface can replace these without
        // changing the required agenda contract.
        private val QUICK_AGENDAS = listOf(
            QuickAgenda("equipment inspection", "Inspect equipment condition and identify the next safe action"),
            QuickAgenda("troubleshoot fault", "Troubleshoot an active equipment fault and confirm corrective steps"),
            QuickAgenda("safety review", "Review the work area for hazards before continuing"),
            QuickAgenda("parts check", "Confirm replacement part identity, fit, and installation direction"),
        )
    }
}
