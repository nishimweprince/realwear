import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight } from "lucide-react";
import { FormProvider, useForm } from "react-hook-form";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import { apiErrorMessage } from "../../api/client";
import { FormError, TextField } from "../../components/form/fields";
import { Button } from "../../components/ui/button";
import { useAuth } from "./auth-context";

const schema = z.object({
  organizationSlug: z
    .string()
    .min(2, "Enter your workspace")
    .regex(/^[a-z0-9-]+$/, "Use the workspace slug from your administrator"),
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Enter your password"),
});

type LoginForm = z.infer<typeof schema>;

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const methods = useForm<LoginForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      organizationSlug: "northstar",
      email: "admin@northstar.example",
      password: "ChangeMe123!",
    },
  });

  if (user) return <Navigate to="/" replace />;

  const submit = methods.handleSubmit(async (values) => {
    try {
      await login(values);
      const destination =
        (location.state as { from?: string } | null)?.from ?? "/";
      navigate(destination, { replace: true });
    } catch (error) {
      methods.setError("root", { message: apiErrorMessage(error) });
    }
  });

  return (
    <main className="grid min-h-screen place-items-center bg-[#f6f9fb] px-4 py-10">
      <section className="w-full max-w-[400px]">
        <div className="mb-5 flex items-center gap-2.5">
          <div className="grid size-8 place-items-center rounded-md border border-[#9eb8c8] bg-white font-display text-base font-medium text-[#173b57]">
            VC
          </div>
          <div>
            <div className="font-display text-lg font-medium leading-none text-[#173b57]">
              FIELDLINE
            </div>
            <div className="equipment-label mt-1 text-[#667987]">
              Consultation control plane
            </div>
          </div>
        </div>
        <div className="rounded-lg border border-[#d7e1e8] bg-white p-6 shadow-[0_12px_34px_rgba(23,59,87,.08)] sm:p-7">
          <p className="equipment-label text-[#667987]">Secure workspace</p>
          <h1 className="mt-3 font-display text-[1.65rem] font-medium leading-none text-[#173b57]">
            Sign in
          </h1>
          <p className="mt-2 text-[13px] leading-5 text-[#667987]">
            Use the workspace name and credentials supplied by your organization
            administrator.
          </p>

          <FormProvider {...methods}>
            <form className="mt-6 space-y-4" onSubmit={submit}>
              <TextField<LoginForm>
                name="organizationSlug"
                label="Workspace"
                description="For the demo, use northstar."
              />
              <TextField<LoginForm>
                name="email"
                label="Email address"
                type="email"
                autoComplete="email"
              />
              <TextField<LoginForm>
                name="password"
                label="Password"
                type="password"
                autoComplete="current-password"
              />
              <FormError message={methods.formState.errors.root?.message} />
              <Button
                type="submit"
                className="w-full"
                disabled={methods.formState.isSubmitting}
              >
                {methods.formState.isSubmitting ? "Signing in…" : "Sign in"}
                <ArrowRight size={17} />
              </Button>
            </form>
          </FormProvider>
          <p className="mono mt-6 border-t border-[#d7e1e8] pt-4 text-[10px] leading-5 text-[#667987]">
            DEMO · northstar / admin@northstar.example / ChangeMe123!
          </p>
        </div>
      </section>
    </main>
  );
}
