import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  KeyRound,
  Laptop,
  LogOut,
  RotateCcwKey,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { FormError, TextField } from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { formatDate } from "../../lib/utils";
import { usePlatformSessionStore } from "../../stores/platform-session-store";
import { platformApi, platformApiErrorMessage } from "../client";
import type { PlatformAuthSession, PlatformSecurityOverview } from "../types";

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(12, "Use at least 12 characters").max(128),
    passwordConfirmation: z.string().min(12, "Confirm your new password"),
  })
  .refine((value) => value.newPassword === value.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Passwords do not match",
  });

const mfaSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  verificationCode: z
    .string()
    .min(6, "Enter an authenticator or recovery code"),
});

type PasswordForm = z.infer<typeof passwordSchema>;
type MfaForm = z.infer<typeof mfaSchema>;

export function PlatformSecurityPage() {
  const navigate = useNavigate();
  const clearSession = usePlatformSessionStore((state) => state.clearSession);
  const queryClient = useQueryClient();
  const [showAllActive, setShowAllActive] = useState(false);
  const [showRevoked, setShowRevoked] = useState(false);
  const security = useQuery({
    queryKey: ["platform", "security"],
    queryFn: () =>
      platformApi
        .get<PlatformSecurityOverview>("/platform/auth/security")
        .then((response) => response.data),
  });
  const sessions = useQuery({
    queryKey: ["platform", "auth-sessions"],
    queryFn: () =>
      platformApi
        .get<PlatformAuthSession[]>("/platform/auth/sessions")
        .then((response) => response.data),
  });
  const passwordMethods = useForm<PasswordForm>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      passwordConfirmation: "",
    },
  });
  const mfaMethods = useForm<MfaForm>({
    resolver: zodResolver(mfaSchema),
    defaultValues: { currentPassword: "", verificationCode: "" },
  });
  const leave = () => {
    clearSession();
    navigate("/platform/login", { replace: true });
  };
  const changePassword = useMutation({
    mutationFn: (values: PasswordForm) =>
      platformApi.post("/platform/auth/password/change", values),
    onSuccess: leave,
    onError: (error) =>
      passwordMethods.setError("root", {
        message: platformApiErrorMessage(error),
      }),
  });
  const resetMfa = useMutation({
    mutationFn: ({ currentPassword, verificationCode }: MfaForm) => {
      const normalized = verificationCode.trim();
      const compact = normalized.replaceAll(" ", "");
      return platformApi.post("/platform/auth/mfa/reset", {
        currentPassword,
        ...(compact.length === 6
          ? { mfaCode: compact }
          : { recoveryCode: normalized }),
      });
    },
    onSuccess: leave,
    onError: (error) =>
      mfaMethods.setError("root", {
        message: platformApiErrorMessage(error),
      }),
  });
  const revoke = useMutation({
    mutationFn: (session: PlatformAuthSession) =>
      platformApi.delete<{ currentSessionRevoked: boolean }>(
        `/platform/auth/sessions/${session.id}`,
      ),
    onSuccess: ({ data }) =>
      data.currentSessionRevoked
        ? leave()
        : void queryClient.invalidateQueries({
            queryKey: ["platform", "auth-sessions"],
          }),
  });
  const revokeAll = useMutation({
    mutationFn: () => platformApi.post("/platform/auth/sessions/revoke-all"),
    onSuccess: leave,
  });
  const activeSessions = (sessions.data ?? [])
    .filter((session) => !session.revokedAt)
    .sort((left, right) => Number(right.current) - Number(left.current));
  const revokedSessions = (sessions.data ?? []).filter(
    (session) => session.revokedAt,
  );
  const visibleSessions = [
    ...(showAllActive ? activeSessions : activeSessions.slice(0, 5)),
    ...(showRevoked ? revokedSessions : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operator account controls"
        title="Security"
        description="Manage the credentials that protect your platform administrator identity and review the browsers that can renew access."
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="panel overflow-hidden">
          <div className="panel-label">
            <KeyRound size={14} className="mr-2" />
            Password
          </div>
          <FormProvider {...passwordMethods}>
            <form
              className="space-y-4 p-5 sm:p-6"
              onSubmit={passwordMethods.handleSubmit((values) =>
                changePassword.mutate(values),
              )}
            >
              <TextField<PasswordForm>
                name="currentPassword"
                label="Current password"
                type="password"
                autoComplete="current-password"
              />
              <TextField<PasswordForm>
                name="newPassword"
                label="New password"
                type="password"
                autoComplete="new-password"
                description="Use at least 12 characters. Reusing the current password is blocked."
              />
              <TextField<PasswordForm>
                name="passwordConfirmation"
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
              />
              <FormError
                message={passwordMethods.formState.errors.root?.message}
              />
              <div className="flex items-center justify-between gap-4 border-t border-[#d7e1e8] pt-4">
                <p className="text-[11px] text-[#667987]">
                  This closes every platform session.
                </p>
                <Button type="submit" disabled={changePassword.isPending}>
                  <ShieldCheck size={16} />
                  {changePassword.isPending ? "Changing…" : "Change password"}
                </Button>
              </div>
            </form>
          </FormProvider>
        </section>

        <section className="panel overflow-hidden">
          <div className="panel-label justify-between">
            <span className="flex items-center">
              <ShieldCheck size={14} className="mr-2" />
              Two-factor authentication
            </span>
            <Badge>
              {security.data?.mfa.enrolledAt ? "Active" : "Required"}
            </Badge>
          </div>
          <div className="border-b border-[#d7e1e8] bg-[#f9fbfc] px-5 py-4 text-[12px] text-[#667987] sm:px-6">
            {security.isPending ? (
              "Reading authenticator status…"
            ) : security.isError || !security.data ? (
              <span role="alert" className="text-[#a54b4b]">
                Authenticator status could not be loaded.
              </span>
            ) : (
              <div className="flex flex-wrap gap-x-6 gap-y-1">
                <span>Enrolled {formatDate(security.data.mfa.enrolledAt)}</span>
                <span>
                  {security.data.mfa.recoveryCodesRemaining} unused recovery
                  codes
                </span>
              </div>
            )}
          </div>
          <FormProvider {...mfaMethods}>
            <form
              className="space-y-4 p-5 sm:p-6"
              onSubmit={mfaMethods.handleSubmit((values) =>
                resetMfa.mutate(values),
              )}
            >
              <div>
                <h2 className="text-[15px] font-medium text-[#173b57]">
                  Replace your authenticator
                </h2>
                <p className="mt-1 text-[12px] leading-5 text-[#667987]">
                  Two-factor authentication is mandatory for platform
                  administrators and cannot be disabled. Verify your identity to
                  enroll a replacement at your next sign-in.
                </p>
              </div>
              <TextField<MfaForm>
                name="currentPassword"
                label="Current password"
                type="password"
                autoComplete="current-password"
              />
              <TextField<MfaForm>
                name="verificationCode"
                label="Authenticator or recovery code"
                autoComplete="one-time-code"
                description="Use a newly generated code. An authenticator code already used to sign in cannot be reused."
              />
              <FormError message={mfaMethods.formState.errors.root?.message} />
              <div className="flex items-center justify-between gap-4 border-t border-[#d7e1e8] pt-4">
                <p className="text-[11px] text-[#667987]">
                  Existing recovery codes will be retired.
                </p>
                <Button type="submit" disabled={resetMfa.isPending}>
                  <RotateCcwKey size={16} />
                  {resetMfa.isPending ? "Verifying…" : "Replace authenticator"}
                </Button>
              </div>
            </form>
          </FormProvider>
        </section>
      </div>

      <section className="panel overflow-hidden">
        <div className="panel-label justify-between">
          <span className="flex items-center">
            <Laptop size={14} className="mr-2" />
            Platform sessions
          </span>
          <span>{activeSessions.length} active</span>
        </div>
        <div className="divide-y divide-[#d7e1e8]">
          {sessions.isPending && (
            <p className="p-5 text-[13px] text-[#667987]">
              Reading session ledger…
            </p>
          )}
          {sessions.isError && (
            <p role="alert" className="p-5 text-[13px] text-[#a54b4b]">
              Sessions could not be loaded.
            </p>
          )}
          {visibleSessions.map((session) => (
            <div
              key={session.id}
              className={session.revokedAt ? "p-4 opacity-55" : "p-4"}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-[13px] font-medium">
                      {session.userAgent
                        ? browserLabel(session.userAgent)
                        : "Unknown browser"}
                    </p>
                    {session.current && <Badge>Current</Badge>}
                    {session.revokedAt && <Badge>Revoked</Badge>}
                  </div>
                  <p className="mt-1 truncate text-[11px] text-[#667987]">
                    {session.ip ?? "IP unavailable"} · started{" "}
                    {formatDate(session.createdAt)}
                  </p>
                  <p className="mt-1 text-[11px] text-[#667987]">
                    Expires {formatDate(session.expiresAt)}
                  </p>
                </div>
                {!session.revokedAt && (
                  <Button
                    variant="quiet"
                    size="icon"
                    aria-label="Revoke platform session"
                    onClick={() => revoke.mutate(session)}
                    disabled={revoke.isPending}
                  >
                    <Trash2 size={15} />
                  </Button>
                )}
              </div>
            </div>
          ))}
          {activeSessions.length > 5 && (
            <button
              type="button"
              className="w-full p-3 text-left text-[12px] font-medium text-[#285f7d] hover:bg-[#f4f8fa]"
              onClick={() => setShowAllActive((shown) => !shown)}
            >
              {showAllActive
                ? "Show fewer active sessions"
                : `Show ${activeSessions.length - 5} more active sessions`}
            </button>
          )}
          {revokedSessions.length > 0 && (
            <button
              type="button"
              className="w-full p-3 text-left text-[12px] font-medium text-[#667987] hover:bg-[#f4f8fa]"
              onClick={() => setShowRevoked((shown) => !shown)}
            >
              {showRevoked
                ? "Hide revoked session history"
                : `Show revoked session history (${revokedSessions.length})`}
            </button>
          )}
        </div>
        <div className="border-t border-[#d7e1e8] bg-[#f9fbfc] p-4">
          <ConfirmationDialog
            trigger={
              <Button variant="secondary">
                <LogOut size={15} />
                Sign out everywhere
              </Button>
            }
            title="Sign out every platform session?"
            description="Every browser will need your password and second factor again, including this one."
            actionLabel="Sign out everywhere"
            onConfirm={() => revokeAll.mutate()}
          />
        </div>
      </section>
    </div>
  );
}

function browserLabel(userAgent: string) {
  if (userAgent.includes("Firefox")) return "Firefox";
  if (userAgent.includes("Edg/")) return "Microsoft Edge";
  if (userAgent.includes("Chrome")) return "Chrome";
  if (userAgent.includes("Safari")) return "Safari";
  return "Browser session";
}
