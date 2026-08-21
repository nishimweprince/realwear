package com.fieldline.headset

import android.content.Context
import io.livekit.android.LiveKit
import io.livekit.android.events.RoomEvent
import io.livekit.android.events.collect
import io.livekit.android.room.Room
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

class LiveKitSession(
    context: Context,
    private val scope: CoroutineScope,
    private val onControl: suspend (ControlFrame) -> Unit,
) {
    private val room: Room = LiveKit.create(context)

    suspend fun connect(url: String, token: String) {
        scope.launch {
            room.events.collect { event ->
                if (event is RoomEvent.DataReceived && event.topic == "control") {
                    onControl(ControlFrame.parse(event.data.decodeToString()))
                }
            }
        }
        room.connect(url, token)
        room.localParticipant.setMicrophoneEnabled(true)
        room.localParticipant.setCameraEnabled(true)
    }

    fun disconnect() = room.disconnect()
}
