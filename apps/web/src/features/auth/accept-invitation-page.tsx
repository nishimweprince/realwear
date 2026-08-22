import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import type { AuthTokenInspection } from "../../api/types";
import { FormError, TextField } from "../../components/form/fields";
import { StatePanel } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { clearFragmentTokenMemory, consumeFragmentToken } from "./auth-flow";
import { AuthFlowShell } from "./auth-flow-shell";
import { useSessionStore } from "../../stores/session-store";

const schema = z
  .object({
    newPassword: z.string().min(12, "Use at least 12 characters").max(128),
    passwordConfirmation: z.string().min(12, "Confirm your password"),
  })
  .refine((value) => value.newPassword === value.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Passwords do not match",
  });
type AcceptForm = z.infer<typeof schema>;

export function AcceptInvitationPage() {
  const [token] = useState(() => consumeFragmentToken());
  const [inspection, setInspection] = useState<AuthTokenInspection | null>(
    () => (token ? null : { state: "invalid" }),
  );
  const [completed, setCompleted] = useState<{ loginPath: string } | null>(
    null,
  );
  const clearSession = useSessionStore((state) => state.clearSession);
  const methods = useForm<AcceptForm>({
    resolver: zodResolver(schema),
    defaultValues: { newPassword: "", passwordConfirmation: "" },
  });
  useEffect(() => {
    if (!token) return;
    clearFragmentTokenMemory();
    api
      .post<AuthTokenInspection>("/auth/invitations/inspect", { token })
      .then(({ data }) => setInspection(data))
      .catch(() => setInspection({ state: "invalid" }));
  }, [token]);
  const submit = methods.handleSubmit(async (values) => {
    try {
      const { data } = await api.post<{ loginPath: string }>(
        "/auth/invitations/accept",
        { token, ...values },
      );
      clearSession();
      setCompleted(data);
    } catch (error) {
      methods.setError("root", { message: apiErrorMessage(error) });
    }
  });
  return (
    <AuthFlowShell
      eyebrow="Workspace invitation"
      title={
        completed
          ? "Account ready"
          : `Join ${inspection?.organizationName ?? "your workspace"}`
      }
      description="Confirm the invitation and establish a private credential. FIELDLINE never gives administrators access to your password."
      steps={["Validate invitation", "Set credential", "Sign in to workspace"]}
      activeStep={completed ? 2 : inspection?.state === "valid" ? 1 : 0}
    >
      {!inspection ? (
        <StatePanel
          title="Checking invitation…"
          description="Validating the one-time invitation credential."
        />
      ) : completed ? (
        <div className="rounded-md border border-[#b9d0d6] bg-[#f1f7f8] p-5">
          <CheckCircle2 size={22} className="text-[#4f8795]" />
          <p className="mt-3 font-medium">Your FIELDLINE account is active.</p>
          <p className="mt-2 text-[13px] text-[#667987]">
            Sign in to enter the workspace.
          </p>
          <Button asChild className="mt-5">
            <Link to={completed.loginPath}>Continue to sign in</Link>
          </Button>
        </div>
      ) : inspection.state !== "valid" ? (
        <StatePanel
          title="This invitation cannot be used"
          description={`The invitation is ${inspection.state}. Ask a workspace administrator to resend it.`}
          action={
            <Button asChild variant="secondary">
              <Link to="/login">Return to sign in</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-5 rounded-md border border-[#d7e1e8] bg-[#f6f9fb] p-3">
            <p className="text-[13px] font-medium text-[#173b57]">
              {inspection.firstName} {inspection.lastName}
            </p>
            <p className="mt-1 text-[12px] text-[#667987]">
              {inspection.email} · {inspection.organizationName}
            </p>
          </div>
          <FormProvider {...methods}>
            <form className="space-y-4" onSubmit={submit}>
              <TextField<AcceptForm>
                name="newPassword"
                label="Create password"
                type="password"
                autoComplete="new-password"
                description="Use at least 12 characters."
              />
              <TextField<AcceptForm>
                name="passwordConfirmation"
                label="Confirm password"
                type="password"
                autoComplete="new-password"
              />
              <FormError message={methods.formState.errors.root?.message} />
              <Button
                type="submit"
                className="w-full"
                disabled={methods.formState.isSubmitting}
              >
                {methods.formState.isSubmitting
                  ? "Activating…"
                  : "Activate account"}
              </Button>
            </form>
          </FormProvider>
        </>
      )}
    </AuthFlowShell>
  );
}
