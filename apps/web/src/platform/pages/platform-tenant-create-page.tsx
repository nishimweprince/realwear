import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2 } from "lucide-react";
import { FormProvider, useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import {
  FormError,
  SelectField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Button } from "../../components/ui/button";
import { platformApi, platformApiErrorMessage } from "../client";
import type { PlatformTenant } from "../types";

const schema = z.object({
  name: z.string().min(2, "Enter an organization name"),
  slug: z
    .string()
    .min(2)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens"),
  adminFirstName: z.string().min(2, "Enter the administrator’s first name"),
  adminLastName: z.string().min(2, "Enter the administrator’s last name"),
  adminEmail: z.email("Enter a valid email address"),
  timezone: z.string().min(1, "Enter a timezone"),
  retentionDays: z
    .string()
    .regex(/^\d+$/, "Enter a whole number of days")
    .refine(
      (value) => Number(value) >= 1 && Number(value) <= 3650,
      "Use 1 to 3650 days",
    ),
  defaultRecordingMode: z.enum(["off", "screenshots", "full"]),
});
type Form = z.infer<typeof schema>;

export function PlatformTenantCreatePage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const methods = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      slug: "",
      adminFirstName: "",
      adminLastName: "",
      adminEmail: "",
      timezone: "UTC",
      retentionDays: "30",
      defaultRecordingMode: "off",
    },
  });
  const mutation = useMutation({
    mutationFn: (values: Form) =>
      platformApi
        .post<PlatformTenant>("/platform/tenants", {
          name: values.name,
          slug: values.slug,
          adminFirstName: values.adminFirstName,
          adminLastName: values.adminLastName,
          adminEmail: values.adminEmail,
          settings: {
            timezone: values.timezone,
            retentionDays: Number(values.retentionDays),
            defaultRecordingMode: values.defaultRecordingMode,
          },
        })
        .then((response) => response.data),
    onSuccess: async (tenant) => {
      await client.invalidateQueries({ queryKey: ["platform", "tenants"] });
      navigate(`/platform/organizations/${tenant.id}`, { replace: true });
    },
  });
  const submit = methods.handleSubmit(async (values) => {
    try {
      await mutation.mutateAsync(values);
    } catch (error) {
      methods.setError("root", { message: platformApiErrorMessage(error) });
    }
  });
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform-controlled provisioning"
        title="Provision organization"
        description="This atomically creates the organization, standard tenant roles, and a secure invitation for the first OrgAdmin."
        actions={
          <Button asChild variant="secondary">
            <Link to="/platform/organizations">
              <ArrowLeft size={16} />
              Organizations
            </Link>
          </Button>
        }
      />
      <FormProvider {...methods}>
        <form onSubmit={submit} className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <section className="panel p-5 sm:p-6">
            <h2 className="text-lg font-medium text-[#173b57]">
              Organization identity
            </h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <TextField<Form>
                name="name"
                label="Organization name"
                className="sm:col-span-2"
              />
              <TextField<Form>
                name="slug"
                label="Workspace slug"
                description="Permanent tenant login identifier."
                className="sm:col-span-2"
              />
              <TextField<Form> name="adminFirstName" label="Admin first name" />
              <TextField<Form> name="adminLastName" label="Admin last name" />
              <TextField<Form>
                name="adminEmail"
                label="Admin email"
                type="email"
                className="sm:col-span-2"
              />
            </div>
          </section>
          <aside className="space-y-5">
            <section className="panel p-5">
              <h2 className="text-base font-medium text-[#173b57]">
                Standard access
              </h2>
              <p className="mt-2 text-[12px] leading-5 text-[#667987]">
                All organizations receive the same capabilities. Plans, billing,
                quotas, and feature tiers are not part of provisioning.
              </p>
            </section>
            <section className="panel p-5">
              <h2 className="text-base font-medium text-[#173b57]">Defaults</h2>
              <div className="mt-4 space-y-4">
                <TextField<Form> name="timezone" label="Timezone" />
                <TextField<Form>
                  name="retentionDays"
                  label="Retention days"
                  type="number"
                />
                <SelectField<Form>
                  name="defaultRecordingMode"
                  label="Recording mode"
                  options={[
                    { value: "off", label: "Off" },
                    { value: "screenshots", label: "Screenshots" },
                    { value: "full", label: "Full recording" },
                  ]}
                />
              </div>
            </section>
            <FormError message={methods.formState.errors.root?.message} />
            <Button
              type="submit"
              className="w-full"
              disabled={mutation.isPending}
            >
              <Building2 size={16} />
              {mutation.isPending
                ? "Provisioning…"
                : "Provision and invite admin"}
            </Button>
          </aside>
        </form>
      </FormProvider>
    </div>
  );
}
