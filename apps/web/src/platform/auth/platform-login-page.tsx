import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import { FormError, TextField } from "../../components/form/fields";
import { Button } from "../../components/ui/button";
import { platformApi, platformApiErrorMessage } from "../client";
import type { PlatformUserIdentity } from "../types";
import { usePlatformAuth } from "./platform-auth-context";

const credentialsSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(12, "Enter your platform password"),
});
const verificationSchema = z.object({
  code: z.string().min(6, "Enter an authenticator or recovery code"),
});
type Credentials = z.infer<typeof credentialsSchema>;
type Verification = z.infer<typeof verificationSchema>;

interface Challenge {
  token: string;
  mode: "enroll" | "mfa";
  otpauthUri?: string;
  setupKey?: string;
}

export function PlatformLoginPage() {
  const { user, setAuthenticated } = usePlatformAuth();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const credentials = useForm<Credentials>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { email: "", password: "" },
  });
  const verification = useForm<Verification>({
    resolver: zodResolver(verificationSchema),
    defaultValues: { code: "" },
  });

  if (user && !recoveryCodes) return <Navigate to="/platform" replace />;

  const submitCredentials = credentials.handleSubmit(async (values) => {
    try {
      const { data } = await platformApi.post<{
        challengeToken: string;
        next: "enroll" | "mfa";
      }>("/platform/auth/login", values);
      const next: Challenge = {
        token: data.challengeToken,
        mode: data.next,
      };
      if (data.next === "enroll") {
        const enrollment = await platformApi.post<{
          setupKey: string;
          otpauthUri: string;
        }>("/platform/auth/mfa/enrollment", {
          challengeToken: data.challengeToken,
        });
        next.setupKey = enrollment.data.setupKey;
        next.otpauthUri = enrollment.data.otpauthUri;
      }
      setChallenge(next);
    } catch (error) {
      credentials.setError("root", { message: platformApiErrorMessage(error) });
    }
  });

  const submitVerification = verification.handleSubmit(async ({ code }) => {
    if (!challenge) return;
    try {
      const normalized = code.trim();
      const { data } = await platformApi.post<{
        accessToken: string;
        user: PlatformUserIdentity;
        recoveryCodes?: string[];
      }>("/platform/auth/mfa/verify", {
        challengeToken: challenge.token,
        ...(normalized.replaceAll(" ", "").length === 6
          ? { mfaCode: normalized.replaceAll(" ", "") }
          : { recoveryCode: normalized }),
      });
      setAuthenticated(data.accessToken, data.user);
      if (data.recoveryCodes?.length) {
        setRecoveryCodes(data.recoveryCodes);
      } else {
        const destination =
          (location.state as { from?: string } | null)?.from ?? "/platform";
        navigate(destination, { replace: true });
      }
    } catch (error) {
      verification.setError("root", {
        message: platformApiErrorMessage(error),
      });
    }
  });

  if (recoveryCodes) {
    return (
      <PlatformAccessShell
        eyebrow="Recovery set"
        title="Store these recovery codes"
        description="Each code can restore access once. They will not be displayed again."
      >
        <div className="rounded-md border border-[#d8c2ae] bg-[#fcf8f4] p-4">
          <ul
            className="grid grid-cols-2 gap-2 font-mono text-[13px] text-[#493b30]"
            aria-label="Recovery codes"
          >
            {recoveryCodes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
        </div>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button
            variant="secondary"
            onClick={() =>
              void navigator.clipboard.writeText(recoveryCodes.join("\n"))
            }
          >
            <Copy size={16} />
            Copy codes
          </Button>
          <Button
            className="sm:ml-auto"
            onClick={() => navigate("/platform", { replace: true })}
          >
            I stored them safely
            <Check size={16} />
          </Button>
        </div>
      </PlatformAccessShell>
    );
  }

  return (
    <PlatformAccessShell
      eyebrow={challenge ? "Second factor" : "Restricted operator access"}
      title={
        !challenge
          ? "Sign in to platform operations"
          : challenge.mode === "enroll"
            ? "Protect this operator account"
            : "Confirm it’s you"
      }
      description={
        !challenge
          ? "Platform identities are separate from organization accounts. Every sign-in requires a second factor."
          : challenge.mode === "enroll"
            ? "Scan the code in your authenticator app, then confirm the generated code."
            : "Enter the current authenticator code or one unused recovery code."
      }
    >
      {!challenge ? (
        <FormProvider {...credentials}>
          <form className="space-y-4" onSubmit={submitCredentials}>
            <TextField<Credentials>
              name="email"
              label="Platform email"
              type="email"
              autoComplete="email"
            />
            <TextField<Credentials>
              name="password"
              label="Password"
              type="password"
              autoComplete="current-password"
            />
            <FormError message={credentials.formState.errors.root?.message} />
            <Button
              type="submit"
              className="w-full"
              disabled={credentials.formState.isSubmitting}
            >
              {credentials.formState.isSubmitting ? "Verifying…" : "Continue"}
              <ArrowRight size={17} />
            </Button>
          </form>
        </FormProvider>
      ) : (
        <>
          {challenge.mode === "enroll" && challenge.otpauthUri && (
            <div className="mb-5 grid gap-4 rounded-md border border-[#dfd7d0] bg-[#faf9f7] p-4 sm:grid-cols-[148px_1fr] sm:items-center">
              <div
                className="rounded-md border border-[#dfd7d0] bg-white p-2"
                data-testid="platform-mfa-qr"
              >
                <QRCodeSVG
                  value={challenge.otpauthUri}
                  size={130}
                  title="Authenticator enrollment code"
                />
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-[#2f2924]">
                  Can’t scan?
                </p>
                <p className="mt-1 text-[12px] text-[#73675d]">
                  Enter this setup key manually.
                </p>
                <code className="mt-2 block break-all rounded bg-white p-2 text-[11px] text-[#493b30]">
                  {challenge.setupKey}
                </code>
              </div>
            </div>
          )}
          <FormProvider {...verification}>
            <form className="space-y-4" onSubmit={submitVerification}>
              <TextField<Verification>
                name="code"
                label={
                  challenge.mode === "enroll"
                    ? "Six-digit authenticator code"
                    : "Authenticator or recovery code"
                }
                autoComplete="one-time-code"
              />
              <FormError
                message={verification.formState.errors.root?.message}
              />
              <Button
                type="submit"
                className="w-full"
                disabled={verification.formState.isSubmitting}
              >
                {verification.formState.isSubmitting
                  ? "Confirming…"
                  : "Confirm and continue"}
                <ShieldCheck size={17} />
              </Button>
              <button
                type="button"
                className="w-full text-center text-[12px] text-[#7c593b] hover:underline"
                onClick={() => {
                  setChallenge(null);
                  verification.reset();
                }}
              >
                Use another account
              </button>
            </form>
          </FormProvider>
        </>
      )}
    </PlatformAccessShell>
  );
}

function PlatformAccessShell({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f5f2] px-4 py-10">
      <section className="w-full max-w-[500px]">
        <div className="mb-5 flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-md border border-[#c59c78] bg-[#2f2924] text-sm font-medium text-white">
            FL
          </div>
          <div>
            <div className="text-lg font-medium text-[#2f2924]">FIELDLINE</div>
            <div className="equipment-label mt-1 text-[#73675d]">
              Platform operations
            </div>
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border border-[#dfd7d0] bg-white shadow-[0_16px_44px_rgba(47,41,36,.09)]">
          <div className="h-1 bg-[#9a6738]" />
          <div className="p-6 sm:p-8">
            <div className="flex items-center gap-2 text-[#9a6738]">
              <KeyRound size={17} />
              <p className="equipment-label">{eyebrow}</p>
            </div>
            <h1 className="mt-3 text-[1.7rem] font-medium text-[#2f2924]">
              {title}
            </h1>
            <p className="mt-2 text-[13px] leading-5 text-[#73675d]">
              {description}
            </p>
            <div className="mt-7">{children}</div>
          </div>
        </div>
      </section>
    </main>
  );
}
