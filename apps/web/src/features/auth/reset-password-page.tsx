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
import { useSessionStore } from "../../stores/session-store";
import { clearFragmentTokenMemory, consumeFragmentToken } from "./auth-flow";
import { AuthFlowShell } from "./auth-flow-shell";

const schema = z
  .object({
    newPassword: z.string().min(12, "Use at least 12 characters").max(128),
    passwordConfirmation: z.string().min(12, "Confirm your new password"),
  })
  .refine((value) => value.newPassword === value.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Passwords do not match",
  });
type PasswordForm = z.infer<typeof schema>;

export function ResetPasswordPage() {
  const [token] = useState(() => consumeFragmentToken());
  const [inspection, setInspection] = useState<AuthTokenInspection | null>(
    () => (token ? null : { state: "invalid" }),
  );
  const [completed, setCompleted] = useState<{ loginPath: string } | null>(
    null,
  );
  const clearSession = useSessionStore((state) => state.clearSession);
  const methods = useForm<PasswordForm>({
    resolver: zodResolver(schema),
    defaultValues: { newPassword: "", passwordConfirmation: "" },
  });
  useEffect(() => {
    if (!token) return;
    clearFragmentTokenMemory();
    api
      .post<AuthTokenInspection>("/auth/password/reset/inspect", { token })
      .then(({ data }) => setInspection(data))
      .catch(() => setInspection({ state: "invalid" }));
  }, [token]);
  const submit = methods.handleSubmit(async (values) => {
    try {
      const { data } = await api.post<{ loginPath: string }>(
        "/auth/password/reset",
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
      eyebrow="Credential recovery"
      title={completed ? "Password reset" : "Set a new password"}
      description="Your reset credential is removed from the address bar before it is inspected. Completing this step signs out every existing session."
      steps={[
        "Validate recovery token",
        "Set new credential",
        "Return to workspace",
      ]}
      activeStep={completed ? 2 : inspection?.state === "valid" ? 1 : 0}
    >
      {!inspection ? (
        <StatePanel
          title="Checking secure link…"
          description="Validating the one-time recovery credential."
        />
      ) : completed ? (
        <Success loginPath={completed.loginPath} />
      ) : inspection.state !== "valid" ? (
        <Invalid state={inspection.state} />
      ) : (
        <>
          <div className="mb-5 rounded-md border border-[#d7e1e8] bg-[#f6f9fb] p-3 text-[13px] text-[#667987]">
            Resetting{" "}
            <strong className="font-medium text-[#173b57]">
              {inspection.email}
            </strong>{" "}
            in {inspection.organizationName}.
          </div>
          <FormProvider {...methods}>
            <form className="space-y-4" onSubmit={submit}>
              <TextField<PasswordForm>
                name="newPassword"
                label="New password"
                type="password"
                autoComplete="new-password"
                description="Use at least 12 characters."
              />
              <TextField<PasswordForm>
                name="passwordConfirmation"
                label="Confirm new password"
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
                  ? "Resetting…"
                  : "Reset password"}
              </Button>
            </form>
          </FormProvider>
        </>
      )}
    </AuthFlowShell>
  );
}

function Invalid({ state }: { state: string }) {
  return (
    <StatePanel
      title="This reset link cannot be used"
      description={`The recovery credential is ${state}. Request a new link to continue.`}
      action={
        <Button asChild>
          <Link to="/forgot-password">Request another link</Link>
        </Button>
      }
    />
  );
}
function Success({ loginPath }: { loginPath: string }) {
  return (
    <div className="rounded-md border border-[#b9d0d6] bg-[#f1f7f8] p-5">
      <CheckCircle2 size={22} className="text-[#4f8795]" />
      <p className="mt-3 font-medium">Your password has been updated.</p>
      <p className="mt-2 text-[13px] text-[#667987]">
        All prior sessions were closed. Sign in again with the new credential.
      </p>
      <Button asChild className="mt-5">
        <Link to={loginPath}>Return to sign in</Link>
      </Button>
    </div>
  );
}
