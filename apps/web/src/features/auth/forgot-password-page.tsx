import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, MailCheck } from "lucide-react";
import { useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { Link, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import { FormError, TextField } from "../../components/form/fields";
import { Button } from "../../components/ui/button";
import { AuthFlowShell } from "./auth-flow-shell";

const schema = z.object({
  organizationSlug: z
    .string()
    .min(2, "Enter your workspace")
    .regex(/^[a-z0-9-]+$/, "Use a valid workspace slug"),
  email: z.email("Enter a valid email address"),
});
type ForgotForm = z.infer<typeof schema>;

export function ForgotPasswordPage() {
  const [search] = useSearchParams();
  const [submitted, setSubmitted] = useState(false);
  const methods = useForm<ForgotForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      organizationSlug: search.get("workspace") ?? "",
      email: search.get("email") ?? "",
    },
  });
  const submit = methods.handleSubmit(async (values) => {
    try {
      await api.post("/auth/password/forgot", values);
      setSubmitted(true);
    } catch (error) {
      methods.setError("root", { message: apiErrorMessage(error) });
    }
  });

  return (
    <AuthFlowShell
      eyebrow="Account recovery"
      title={submitted ? "Check your email" : "Reset your password"}
      description="Recovery is scoped to your FIELDLINE workspace. For privacy, the response is the same whether or not an eligible account exists."
      steps={["Identify workspace", "Verify email link", "Set new credential"]}
      activeStep={submitted ? 1 : 0}
    >
      {submitted ? (
        <div className="rounded-md border border-[#b9d0d6] bg-[#f1f7f8] p-5">
          <MailCheck size={22} className="text-[#4f8795]" aria-hidden />
          <p className="mt-3 text-sm font-medium text-[#173b57]">
            If the account is eligible, reset instructions are on the way.
          </p>
          <p className="mt-2 text-[13px] text-[#667987]">
            The secure link expires shortly and can be used once. Check spam if
            it does not arrive.
          </p>
        </div>
      ) : (
        <FormProvider {...methods}>
          <form className="space-y-4" onSubmit={submit}>
            <TextField<ForgotForm>
              name="organizationSlug"
              label="Workspace"
              autoComplete="organization"
            />
            <TextField<ForgotForm>
              name="email"
              label="Email address"
              type="email"
              autoComplete="email"
            />
            <FormError message={methods.formState.errors.root?.message} />
            <Button
              className="w-full"
              type="submit"
              disabled={methods.formState.isSubmitting}
            >
              {methods.formState.isSubmitting
                ? "Sending…"
                : "Send reset instructions"}
              <ArrowRight size={16} />
            </Button>
          </form>
        </FormProvider>
      )}
      <Button asChild variant="quiet" size="sm" className="mt-5 px-0">
        <Link to="/login">
          <ArrowLeft size={15} />
          Back to sign in
        </Link>
      </Button>
    </AuthFlowShell>
  );
}
