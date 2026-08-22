import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { FormError, TextField } from "../../components/form/fields";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { platformApi, platformApiErrorMessage } from "../client";
import {
  clearFragmentTokenMemory,
  consumeFragmentToken,
} from "../../features/auth/auth-flow";

const schema = z
  .object({
    newPassword: z.string().min(12, "Use at least 12 characters"),
    passwordConfirmation: z.string(),
  })
  .refine((value) => value.newPassword === value.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Passwords do not match",
  });
type Form = z.infer<typeof schema>;

export function PlatformAcceptInvitationPage() {
  const [token] = useState(() => consumeFragmentToken() ?? "");
  const [state, setState] = useState<
    "loading" | "valid" | "invalid" | "accepted"
  >(token ? "loading" : "invalid");
  const [identity, setIdentity] = useState<{
    email: string;
    firstName: string;
  } | null>(null);
  const methods = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { newPassword: "", passwordConfirmation: "" },
  });
  useEffect(() => {
    if (!token) {
      return;
    }
    clearFragmentTokenMemory();
    platformApi
      .post("/platform/auth/invitations/inspect", { token })
      .then(({ data }) => {
        if (data.state === "valid") {
          setIdentity(data);
          setState("valid");
        } else setState("invalid");
      })
      .catch(() => setState("invalid"));
  }, [token]);
  const submit = methods.handleSubmit(async (values) => {
    try {
      await platformApi.post("/platform/auth/invitations/accept", {
        token,
        ...values,
      });
      setState("accepted");
    } catch (error) {
      methods.setError("root", { message: platformApiErrorMessage(error) });
    }
  });
  return (
    <main className="grid min-h-screen place-items-center bg-[#f6f9fb] px-4 py-10">
      <section className="panel w-full max-w-lg p-6 sm:p-8">
        <p className="equipment-label text-[#3f7ca6]">Platform invitation</p>
        <h1 className="mt-3 text-[1.7rem] font-medium text-[#173b57]">
          Activate operator access
        </h1>
        {state === "loading" && <LoadingState label="Inspecting invitation" />}
        {state === "invalid" && (
          <ErrorState
            title="This invitation is not available"
            description="It may be expired, revoked, already used, or incomplete. Ask a PlatformOwner for a new invitation."
          />
        )}
        {state === "accepted" && (
          <div className="mt-6">
            <p className="text-[13px] text-[#667987]">
              Your password is set. MFA enrollment is required when you first
              sign in.
            </p>
            <Button asChild className="mt-5">
              <Link to="/platform/login">Continue to platform sign in</Link>
            </Button>
          </div>
        )}
        {state === "valid" && (
          <>
            <p className="mt-2 text-[13px] text-[#667987]">
              Welcome {identity?.firstName}. Set a password for{" "}
              {identity?.email}; MFA comes next.
            </p>
            <FormProvider {...methods}>
              <form className="mt-6 space-y-4" onSubmit={submit}>
                <TextField<Form>
                  name="newPassword"
                  label="Password"
                  type="password"
                  autoComplete="new-password"
                />
                <TextField<Form>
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
      </section>
    </main>
  );
}
