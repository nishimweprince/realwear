import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Crosshair, ShieldCheck } from "lucide-react";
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
    <main className="grid min-h-screen bg-[#f4f7fa] lg:grid-cols-[minmax(0,1fr)_minmax(420px,560px)]">
      <section className="relative hidden overflow-hidden bg-[#14213d] p-12 text-white lg:flex lg:flex-col">
        <div
          className="absolute inset-y-0 left-[18%] w-px bg-[#31405c]"
          aria-hidden
        />
        <div
          className="absolute inset-y-0 left-[52%] w-px bg-[#31405c]"
          aria-hidden
        />
        <div className="relative flex items-center gap-3">
          <div className="grid size-10 place-items-center border border-[#71809a]">
            <span className="font-display text-xl font-semibold tracking-wider">
              VC
            </span>
          </div>
          <div>
            <div className="font-display text-2xl font-semibold tracking-[.04em]">
              FIELDLINE
            </div>
            <div className="equipment-label mt-1 text-[#9eabc0]">
              Consultation control plane
            </div>
          </div>
        </div>
        <div className="relative my-auto max-w-2xl">
          <div className="equipment-label flex items-center gap-2 text-[#7ec1cf]">
            <Crosshair size={14} />
            Operational readiness
          </div>
          <h1 className="mt-5 max-w-xl font-display text-6xl font-semibold leading-[.92] tracking-[.01em]">
            Prepare every person and endpoint before the field call.
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-[#b8c3d4]">
            Manage consultation access, contacts, and hands-free devices from
            one tenant-scoped workspace.
          </p>
          <div className="mt-10 flex items-center gap-3 border-t border-[#3a4a67] pt-5 text-sm text-[#aebacd]">
            <ShieldCheck size={18} className="text-[#7ec1cf]" />
            Access is scoped to your organization and recorded in the audit log.
          </div>
        </div>
        <div className="relative equipment-label text-[#7888a2]">
          Phase 1 · Administrative controls
        </div>
      </section>

      <section className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden">
            <div className="font-display text-2xl font-semibold tracking-[.04em]">
              FIELDLINE
            </div>
            <div className="equipment-label mt-1 text-[#66748c]">
              Consultation control plane
            </div>
          </div>
          <p className="equipment-label text-[#66748c]">Secure workspace</p>
          <h2 className="mt-3 font-display text-4xl font-semibold leading-none">
            Sign in
          </h2>
          <p className="mt-3 text-sm leading-6 text-[#66748c]">
            Use the workspace name and credentials supplied by your organization
            administrator.
          </p>

          <FormProvider {...methods}>
            <form className="mt-8 space-y-5" onSubmit={submit}>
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
          <p className="mono mt-8 border-t border-[#d9e0e8] pt-4 text-[11px] leading-5 text-[#7a879b]">
            DEMO · northstar / admin@northstar.example / ChangeMe123!
          </p>
        </div>
      </section>
    </main>
  );
}
