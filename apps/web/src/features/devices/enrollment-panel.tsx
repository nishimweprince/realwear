import { useMutation } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api/client";
import type { Device, EnrollmentInvitation } from "../../api/types";
import { Button } from "../../components/ui/button";
import { formatRemaining, useCountdown } from "../../lib/use-countdown";
import { cn } from "../../lib/utils";

type SetupMethod = "qr" | "code" | "link";

const SETUP_METHODS: { value: SetupMethod; label: string }[] = [
  { value: "qr", label: "QR code" },
  { value: "code", label: "Pair code" },
  { value: "link", label: "Setup link" },
];

/**
 * One invitation, three presentations. The QR and link carry the same token and
 * open the public setup page; the pair code is the spoken path the headset app
 * uses. Revoking retires all three at once. Shared by the devices list (as a
 * dialog) and the register-device flow (inline, right after creation).
 */
export function EnrollmentPanel({
  device,
  invitation,
  onRevoked,
}: {
  device: Device;
  invitation: EnrollmentInvitation;
  onRevoked: () => void;
}) {
  const [method, setMethod] = useState<SetupMethod>(
    device.type === "realwear" ? "code" : "qr",
  );
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const revoke = useMutation({
    mutationFn: () =>
      api.delete(`/devices/${device.id}/provisioning-codes/current`),
    onSuccess: onRevoked,
  });
  const remaining = useCountdown(invitation.expiresAt);
  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Setup method"
        className="flex gap-1 rounded-md border border-[#d7e1e8] bg-[#f6f9fb] p-1"
      >
        {SETUP_METHODS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={method === option.value}
            onClick={() => {
              setMethod(option.value);
              setCopied(false);
            }}
            className={cn(
              "flex-1 rounded px-3 py-1.5 text-[12px] text-[#667987]",
              method === option.value &&
                "bg-white text-[#173b57] shadow-[0_1px_3px_rgba(23,59,87,.12)]",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="rounded-lg border border-[#b9cedb] bg-[#f6f9fb] p-5 text-center">
        {method === "qr" && (
          <>
            <p className="equipment-label text-[#667987]">Scan to set up</p>
            <div className="mt-3 grid place-items-center">
              <div className="rounded-md bg-white p-3">
                <QRCodeSVG
                  value={invitation.setupUrl}
                  size={188}
                  aria-label={`Setup QR code for ${device.label}`}
                />
              </div>
            </div>
            <p className="mt-3 text-[12px] text-[#667987]">
              Scan this from the device you are setting up.
            </p>
          </>
        )}
        {method === "code" && (
          <>
            <p className="equipment-label text-[#667987]">Provisioning code</p>
            <p className="mt-3 font-mono text-4xl tracking-[.25em] text-[#173b57]">
              {invitation.code.slice(0, 3)} {invitation.code.slice(3)}
            </p>
            <p className="mt-3 text-[12px] text-[#667987]">
              Read this into the headset before it expires.
            </p>
          </>
        )}
        {method === "link" && (
          <>
            <p className="equipment-label text-[#667987]">Setup link</p>
            <p className="mt-3 break-all rounded-md border border-[#d7e1e8] bg-white p-3 text-left font-mono text-[11px] text-[#173b57]">
              {invitation.setupUrl}
            </p>
            <p className="mt-3 text-[12px] text-[#667987]">
              Open this in the browser on the device you are setting up.
            </p>
          </>
        )}
        <p className="mt-3 text-[12px] text-[#667987]" role="timer">
          {remaining > 0
            ? `Expires in ${formatRemaining(remaining)}`
            : "Expired — revoke this invitation and issue another."}
        </p>
      </div>

      <div className="flex justify-between gap-2">
        <Button
          variant="secondary"
          onClick={() =>
            void navigator.clipboard
              .writeText(
                method === "code" ? invitation.code : invitation.setupUrl,
              )
              .then(() => setCopied(true))
          }
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}{" "}
          {copied ? "Copied" : method === "code" ? "Copy code" : "Copy link"}
        </Button>
        <Button
          variant="danger"
          disabled={revoke.isPending}
          onClick={() => revoke.mutate()}
        >
          Revoke before use
        </Button>
      </div>
      {revoke.isError && (
        <p role="alert" className="text-[12px] text-[#874343]">
          {apiErrorMessage(revoke.error)}
        </p>
      )}
    </div>
  );
}

export type { SetupMethod };
