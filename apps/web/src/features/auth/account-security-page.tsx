import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Laptop, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { FormProvider, useForm } from "react-hook-form";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import type { AuthSession } from "../../api/types";
import { FormError, TextField } from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { formatDate } from "../../lib/utils";
import { useSessionStore } from "../../stores/session-store";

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
type PasswordForm = z.infer<typeof passwordSchema>;

export function AccountSecurityPage() {
  const navigate = useNavigate();
  const clearSession = useSessionStore((state) => state.clearSession);
  const queryClient = useQueryClient();
  const [showAllActive, setShowAllActive] = useState(false);
  const [showRevoked, setShowRevoked] = useState(false);
  const sessions = useQuery({
    queryKey: ["auth-sessions"],
    queryFn: async () => (await api.get<AuthSession[]>("/auth/sessions")).data,
  });
  const methods = useForm<PasswordForm>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      passwordConfirmation: "",
    },
  });
  const leave = () => {
    clearSession();
    navigate("/login", { replace: true });
  };
  const changePassword = useMutation({
    mutationFn: (values: PasswordForm) =>
      api.post("/auth/password/change", values),
    onSuccess: leave,
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });
  const revoke = useMutation({
    mutationFn: (session: AuthSession) =>
      api.delete<{ currentSessionRevoked: boolean }>(
        `/auth/sessions/${session.id}`,
      ),
    onSuccess: ({ data }) =>
      data.currentSessionRevoked
        ? leave()
        : void queryClient.invalidateQueries({ queryKey: ["auth-sessions"] }),
  });
  const revokeAll = useMutation({
    mutationFn: () => api.post("/auth/sessions/revoke-all"),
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
        eyebrow="Account controls"
        title="Security"
        description="Change your private credential and review the browsers that can renew access to this workspace."
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(360px,.75fr)]">
        <section className="panel overflow-hidden">
          <div className="panel-label">
            <KeyRound size={14} className="mr-2" />
            Password
          </div>
          <FormProvider {...methods}>
            <form
              className="space-y-4 p-5 sm:p-6"
              onSubmit={methods.handleSubmit((values) =>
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
              <FormError message={methods.formState.errors.root?.message} />
              <div className="flex items-center justify-between gap-4 border-t border-[#d7e1e8] pt-4">
                <p className="text-[11px] text-[#667987]">
                  This closes every signed-in session.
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
              <Laptop size={14} className="mr-2" />
              Sessions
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
                      aria-label="Revoke session"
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
                <Button variant="secondary" className="w-full">
                  <LogOut size={15} />
                  Sign out everywhere
                </Button>
              }
              title="Sign out every session?"
              description="Every browser will need the password again, including this one."
              onConfirm={() => revokeAll.mutate()}
            />
          </div>
        </section>
      </div>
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
