import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, CheckCircle2, Mic, RefreshCw } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Select } from "../../components/ui/select";

export interface DeviceSelection {
  cameraId?: string;
  microphoneId?: string;
}

export function DevicePreflight({
  mode,
  simulated = false,
  onReady,
}: {
  mode: "audio" | "video";
  simulated?: boolean;
  onReady: (selection: DeviceSelection) => void;
}) {
  const preview = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [cameraId, setCameraId] = useState("");
  const [microphoneId, setMicrophoneId] = useState("");

  useEffect(() => {
    return () => stream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    if (preview.current) preview.current.srcObject = stream.current;
  }, [checked]);

  async function checkDevices() {
    setChecking(true);
    setError(null);
    stream.current?.getTracks().forEach((track) => track.stop());
    if (simulated) {
      setCameras([
        { deviceId: "simulated-camera", label: "Simulated camera" },
      ] as MediaDeviceInfo[]);
      setMicrophones([
        { deviceId: "simulated-microphone", label: "Simulated microphone" },
      ] as MediaDeviceInfo[]);
      setCameraId("simulated-camera");
      setMicrophoneId("simulated-microphone");
      setChecked(true);
      setChecking(false);
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: microphoneId ? { deviceId: { exact: microphoneId } } : true,
        video:
          mode === "video"
            ? cameraId
              ? { deviceId: { exact: cameraId } }
              : true
            : false,
      });
      stream.current = media;
      if (preview.current) preview.current.srcObject = media;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const nextCameras = devices.filter((item) => item.kind === "videoinput");
      const nextMicrophones = devices.filter(
        (item) => item.kind === "audioinput",
      );
      setCameras(nextCameras);
      setMicrophones(nextMicrophones);
      const activeCamera = media.getVideoTracks()[0]?.getSettings().deviceId;
      const activeMicrophone = media
        .getAudioTracks()[0]
        ?.getSettings().deviceId;
      setCameraId(activeCamera ?? nextCameras[0]?.deviceId ?? "");
      setMicrophoneId(activeMicrophone ?? nextMicrophones[0]?.deviceId ?? "");
      setChecked(true);
    } catch (caught) {
      const reason = caught instanceof DOMException ? caught.name : "unknown";
      setChecked(false);
      setError(
        reason === "NotAllowedError"
          ? "Camera or microphone permission was denied. Allow access in your browser settings, then check again."
          : reason === "NotFoundError"
            ? "A required camera or microphone is not available on this device."
            : "The browser could not prepare your camera and microphone. Check the device connection and try again.",
      );
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-[1.2fr_.8fr]">
      <div className="overflow-hidden rounded-xl border border-[#c7d5de] bg-[#173b57] shadow-[0_18px_48px_rgba(23,59,87,.12)]">
        <div className="relative grid aspect-video place-items-center">
          {mode === "video" && checked ? (
            <video
              ref={preview}
              muted
              autoPlay
              playsInline
              className="absolute inset-0 size-full scale-x-[-1] object-cover"
              aria-label="Camera preview"
            />
          ) : (
            <div className="text-center text-[#c2d1db]">
              {mode === "video" ? (
                <CameraOff className="mx-auto" size={30} />
              ) : (
                <Mic className="mx-auto" size={30} />
              )}
              <p className="mt-3 text-[12px]">
                {checked
                  ? "Microphone is ready"
                  : "Run the device check before joining"}
              </p>
            </div>
          )}
          {checked && (
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-[#173b57]/80 px-2.5 py-1 text-[10px] text-white backdrop-blur-sm">
              <CheckCircle2 size={13} className="text-[#83b6c3]" /> Devices
              ready
            </span>
          )}
        </div>
      </div>
      <div className="panel p-5">
        <p className="equipment-label text-[#667987]">Pre-join check</p>
        <h1 className="mt-2 text-2xl font-medium text-[#173b57]">
          Prepare your devices
        </h1>
        <p className="mt-2 text-[12px] leading-5 text-[#667987]">
          {simulated
            ? "Fake-provider mode simulates device readiness without opening local media."
            : "Media stays between this browser and the consultation provider. The control plane never receives your camera stream."}
        </p>

        <div className="mt-5 space-y-4">
          {mode === "video" && (
            <div>
              <label className="text-[12px] font-medium text-[#28475e]">
                Camera
              </label>
              <Select
                value={cameraId}
                onValueChange={(value) => {
                  setCameraId(value);
                  setChecked(false);
                }}
                options={cameras.map((device, index) => ({
                  value: device.deviceId,
                  label: device.label || `Camera ${index + 1}`,
                }))}
                placeholder="Available after device check"
                disabled={!cameras.length}
                className="mt-1.5"
              />
            </div>
          )}
          <div>
            <label className="text-[12px] font-medium text-[#28475e]">
              Microphone
            </label>
            <Select
              value={microphoneId}
              onValueChange={(value) => {
                setMicrophoneId(value);
                setChecked(false);
              }}
              options={microphones.map((device, index) => ({
                value: device.deviceId,
                label: device.label || `Microphone ${index + 1}`,
              }))}
              placeholder="Available after device check"
              disabled={!microphones.length}
              className="mt-1.5"
            />
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-md bg-[#fbf1f1] p-3 text-[11px] leading-5 text-[#874343]"
          >
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <Button
            variant={checked ? "secondary" : "primary"}
            disabled={checking}
            onClick={() => void checkDevices()}
          >
            {checked ? <RefreshCw size={15} /> : <Camera size={15} />}
            {checking ? "Checking…" : checked ? "Check again" : "Check devices"}
          </Button>
          <Button
            disabled={!checked}
            onClick={() => {
              stream.current?.getTracks().forEach((track) => track.stop());
              onReady({
                cameraId: cameraId || undefined,
                microphoneId: microphoneId || undefined,
              });
            }}
          >
            Join consultation
          </Button>
        </div>
      </div>
    </section>
  );
}
