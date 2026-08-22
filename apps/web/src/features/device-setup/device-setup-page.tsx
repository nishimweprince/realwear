import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Cpu, PhoneOff, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useSearchParams } from "react-router-dom";
import { z } from "zod";
import { apiErrorMessage, publicApi } from "../../api/client";
import type {
  ClaimedEnrollment,
  CollectedHardwareProfile,
  ResolvedEnrollment,
} from "../../api/types";
import { FormError, TextField } from "../../components/form/fields";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { describeEndReason } from "../../lib/utils";
import { formatRemaining, useCountdown } from "../../lib/use-countdown";
import { useDeviceSessionStore } from "../../stores/device-session-store";
import { useDeviceGateway } from "../device-gateway/device-gateway-context";
import {
  readDeviceCredential,
  writeDeviceCredential,
  type StoredDeviceCredential,
} from "./device-credential-store";
import { DeviceCallRoom } from "./device-call-room";
import { DeviceRingBanner } from "./device-ring-banner";
import { collectHardwareProfile, describeHardware } from "./hardware-profile";

const schema = z.object({
  identifier: z
    .string()
    .min(2, "Enter an identifier for this device")
    .max(160, "Use a shorter identifier"),
  label: z
    .string()
    .min(2, "Enter a name for this device")
    .max(120, "Use a shorter name"),
});

type SetupForm = z.infer<typeof schema>;

export function DeviceSetupPage() {
  const gateway = useDeviceGateway();
  const activeCallId = useDeviceSessionStore((state) => state.activeCallId);
  const [params] = useSearchParams();
  const token = params.get("t") ?? "";
  const [profile, setProfile] = useState<CollectedHardwareProfile | null>(null);
  const [enrolled, setEnrolled] = useState<StoredDeviceCredential | null>(() =>
    readDeviceCredential(),
  );

  useEffect(() => {
    void collectHardwareProfile().then(setProfile);
  }, []);

  // If the device access token could not be minted right after claiming (a
  // real possibility on the field networks this app targets), the gateway
  // provider silently wipes the stored credential. Without this, the UI would
  // keep showing "This device is enrolled" indefinitely even though nothing
  // is actually connected.
  const skippedInitialStatus = useRef(false);
  useEffect(() => {
    if (!skippedInitialStatus.current) {
      skippedInitialStatus.current = true;
      return;
    }
    // Synchronizing with an external system (localStorage via
    // readDeviceCredential), not a value derivable from props/state.
    // oxlint-disable-next-line react/set-state-in-effect
    if (enrolled && !readDeviceCredential()) setEnrolled(null);
  }, [gateway.status, enrolled]);

  const invitation = useQuery({
    queryKey: ["device-enrollment", token],
    enabled: Boolean(token),
    retry: false,
    queryFn: async () => {
      const response = await publicApi.post<ResolvedEnrollment>(
        "/device-enrollment/invitations/resolve",
        { token },
      );
      return response.data;
    },
  });

  const claim = useMutation({
    mutationFn: async (values: SetupForm) => {
      const response = await publicApi.post<ClaimedEnrollment>(
        "/device-enrollment/invitations/claim",
        { token, ...values, hardwareProfile: profile ?? undefined },
      );
      return response.data;
    },
    onSuccess: (data) => {
      const record: StoredDeviceCredential = {
        deviceId: data.device.id,
        credential: data.credential,
        internalId: data.device.internalId,
        label: data.device.label,
      };
      writeDeviceCredential(record);
      setEnrolled(record);
      gateway.connect();
    },
  });

  if (enrolled) {
    return (
      <SetupShell wide={Boolean(activeCallId)}>
        <EnrolledPanel
          record={enrolled}
          onForget={() => {
            gateway.disconnect();
            setEnrolled(null);
          }}
        />
      </SetupShell>
    );
  }

  if (!token) {
    return (
      <SetupShell>
        <ErrorState
          title="This page needs a setup link"
          description="Scan the QR code shown in the device list, or open the setup link an administrator sent you."
        />
      </SetupShell>
    );
  }

  if (invitation.isPending) {
    return (
      <SetupShell>
        <LoadingState label="Checking setup link" />
      </SetupShell>
    );
  }

  if (invitation.isError) {
    return (
      <SetupShell>
        <ErrorState
          title="This setup link cannot be used"
          description={apiErrorMessage(invitation.error)}
          onRetry={() => void invitation.refetch()}
        />
      </SetupShell>
    );
  }

  if (invitation.data.alreadyPaired) {
    return (
      <SetupShell>
        <ErrorState
          title="This device is already paired"
          description="Unpair it from the device list before setting it up again."
        />
      </SetupShell>
    );
  }

  return (
    <SetupShell>
      <ReviewPanel
        invitation={invitation.data}
        profile={profile}
        pending={claim.isPending}
        error={claim.isError ? apiErrorMessage(claim.error) : undefined}
        onSubmit={(values) => claim.mutate(values)}
      />
    </SetupShell>
  );
}

function SetupShell({
  children,
  wide = false,
}: {
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f6f9fb] px-4 py-10">
      <section className={wide ? "w-full max-w-6xl" : "w-full max-w-[460px]"}>
        <div className="mb-5 flex items-center gap-2.5">
          <div className="grid size-8 place-items-center rounded-md border border-[#9eb8c8] bg-white text-base font-medium text-[#173b57]">
            VC
          </div>
          <div>
            <div className="text-lg font-medium text-[#173b57]">FIELDLINE</div>
            <div className="equipment-label mt-1 text-[#667987]">
              Device setup
            </div>
          </div>
        </div>
        <div className="rounded-lg border border-[#d7e1e8] bg-white shadow-[0_12px_34px_rgba(23,59,87,.08)]">
          {children}
        </div>
      </section>
    </main>
  );
}

function ReviewPanel({
  invitation,
  profile,
  pending,
  error,
  onSubmit,
}: {
  invitation: ResolvedEnrollment;
  profile: CollectedHardwareProfile | null;
  pending: boolean;
  error?: string;
  onSubmit: (values: SetupForm) => void;
}) {
  const methods = useForm<SetupForm>({
    resolver: zodResolver(schema),
    values: { identifier: invitation.identifier, label: invitation.label },
  });
  const remaining = useCountdown(invitation.expiresAt);

  return (
    <div className="p-6 sm:p-7">
      <p className="equipment-label text-[#667987]">
        {invitation.organizationName}
      </p>
      <h1 className="mt-3 text-[1.65rem] font-medium text-[#173b57]">
        Set up this device
      </h1>
      <p className="mt-2 text-[13px] text-[#667987]">
        Confirm the details below to enroll the browser you are reading this on.
      </p>

      <div className="mt-5 rounded-lg border border-[#b9cedb] bg-[#f6f9fb] p-5 text-center">
        <p className="equipment-label text-[#667987]">Internal ID</p>
        <p className="mt-2 font-mono text-2xl tracking-[.2em] text-[#173b57]">
          {invitation.internalId ?? "Not assigned"}
        </p>
        <p className="mt-2 text-[12px] text-[#667987]" role="timer">
          {remaining > 0
            ? `Setup link expires in ${formatRemaining(remaining)}`
            : "Expired — ask for a new setup link."}
        </p>
      </div>

      <div className="mt-5 rounded-lg border border-[#d7e1e8] p-4">
        <div className="flex items-center gap-2">
          <Cpu size={15} className="text-[#3f7ca6]" aria-hidden />
          <p className="equipment-label text-[#667987]">Detected hardware</p>
        </div>
        {profile ? (
          <>
            <p className="mt-2 text-[13px] text-[#173b57]">
              {describeHardware(profile)}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px] text-[#667987]">
              <SpecRow
                label="Display"
                value={
                  profile.screen
                    ? `${profile.screen.width}×${profile.screen.height} @${profile.screen.pixelRatio}x`
                    : null
                }
              />
              <SpecRow
                label="CPU threads"
                value={profile.hardwareConcurrency?.toString() ?? null}
              />
              <SpecRow
                label="Memory"
                value={
                  profile.deviceMemoryGb ? `${profile.deviceMemoryGb} GB` : null
                }
              />
              <SpecRow
                label="Cameras"
                value={profile.media?.videoInputs.toString() ?? null}
              />
              <SpecRow
                label="Microphones"
                value={profile.media?.audioInputs.toString() ?? null}
              />
              <SpecRow label="Time zone" value={profile.timeZone} />
            </dl>
          </>
        ) : (
          <p className="mt-2 text-[13px] text-[#667987]">Reading hardware…</p>
        )}
      </div>

      <FormProvider {...methods}>
        <form
          className="mt-5 space-y-4"
          onSubmit={methods.handleSubmit(onSubmit)}
        >
          <TextField<SetupForm>
            name="label"
            label="Device name"
            description="Shown to operators in the device list and during calls."
          />
          <TextField<SetupForm>
            name="identifier"
            label="Device identifier"
            description="Leave as-is unless your organization uses its own asset tags."
          />
          <FormError message={error} />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Enrolling…" : "Enroll this device"}
            <ShieldCheck size={17} />
          </Button>
        </form>
      </FormProvider>
    </div>
  );
}

function SpecRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-2">
      <dt>{label}</dt>
      <dd className="text-[#28475e]">{value ?? "—"}</dd>
    </div>
  );
}

function EnrolledPanel({
  record,
  onForget,
}: {
  record: StoredDeviceCredential;
  onForget: () => void;
}) {
  const activeCallId = useDeviceSessionStore((state) => state.activeCallId);
  const activeCallMode = useDeviceSessionStore((state) => state.activeCallMode);
  const callEndNotice = useDeviceSessionStore((state) => state.callEndNotice);
  const dismissCallEndNotice = useDeviceSessionStore(
    (state) => state.dismissCallEndNotice,
  );

  if (activeCallId && activeCallMode) {
    return <DeviceCallRoom callId={activeCallId} mode={activeCallMode} />;
  }

  return (
    <div className="p-6 text-center sm:p-7">
      <CheckCircle2 className="mx-auto text-[#3f7ca6]" aria-hidden />
      <h1 className="mt-3 text-[1.65rem] font-medium text-[#173b57]">
        This device is enrolled
      </h1>
      <p className="mt-2 text-[13px] text-[#667987]">
        {record.label} stays enrolled on this browser. Operators can now reach
        it from the consultation control plane.
      </p>
      {callEndNotice && (
        <div
          role="status"
          className="mt-5 flex items-start gap-3 rounded-lg border border-[#9ebdce] bg-[#eef5f8] p-4 text-left shadow-[inset_3px_0_0_#3f7ca6]"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-white text-[#3f7ca6] ring-1 ring-[#b9cedb]">
            <PhoneOff size={17} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="equipment-label text-[#527086]">Call released</p>
            <p className="mt-1 text-[13px] font-medium text-[#173b57]">
              {describeEndReason(callEndNotice.endReason)}
            </p>
            <p className="mt-1 text-[12px] leading-5 text-[#667987]">
              This device is ready for another consultation.
            </p>
          </div>
          <Button
            size="icon"
            variant="quiet"
            aria-label="Dismiss ended consultation notice"
            onClick={dismissCallEndNotice}
          >
            <X size={15} />
          </Button>
        </div>
      )}
      <div className="mt-5 rounded-lg border border-[#b9cedb] bg-[#f6f9fb] p-5">
        <p className="equipment-label text-[#667987]">Internal ID</p>
        <p className="mt-2 font-mono text-2xl tracking-[.2em] text-[#173b57]">
          {record.internalId ?? "Not assigned"}
        </p>
      </div>
      <DeviceRingBanner />
      <Button variant="quiet" className="mt-5" onClick={onForget}>
        Forget this device
      </Button>
    </div>
  );
}
