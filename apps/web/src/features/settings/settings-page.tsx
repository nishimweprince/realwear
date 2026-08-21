import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Cloud, LockKeyhole } from "lucide-react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import type { Organization } from "../../api/types";
import {
  FormError,
  SelectField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";

const settingsSchema = z.object({
  name: z.string().min(2, "Enter the organization name"),
  timezone: z.string().min(2, "Enter an IANA timezone"),
  retentionDays: z.string().regex(/^\d+$/, "Enter a whole number of days"),
  defaultRecordingMode: z.enum(["off", "screenshots", "full"]),
});
type SettingsForm = z.infer<typeof settingsSchema>;

export function SettingsPage() {
  const queryClient = useQueryClient();
  const organization = useQuery({
    queryKey: ["organization"],
    queryFn: async () =>
      (await api.get<Organization>("/organizations/current")).data,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tenant settings"
        title="Organization"
        description="Maintain the identity, timezone, retention intent, and future capture default for this workspace."
      />
      {organization.isPending ? (
        <div className="panel">
          <LoadingState />
        </div>
      ) : organization.isError ? (
        <div className="panel">
          <ErrorState onRetry={() => void organization.refetch()} />
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <SettingsFormPanel
            organization={organization.data}
            onSaved={async () => {
              await queryClient.invalidateQueries({
                queryKey: ["organization"],
              });
              await queryClient.invalidateQueries({ queryKey: ["readiness"] });
            }}
          />
          <aside className="space-y-4">
            <section className="panel p-5">
              <div className="flex items-center gap-3">
                <div className="grid size-10 place-items-center rounded-md border border-[#c7d5de] bg-[#f6f9fb]">
                  <Building2 size={18} />
                </div>
                <div>
                  <p className="equipment-label text-[#667987]">
                    Workspace slug
                  </p>
                  <p className="mono mt-1 text-[13px] font-normal">
                    {organization.data.slug}
                  </p>
                </div>
              </div>
              <p className="mt-4 text-sm leading-6 text-[#667987]">
                The slug is used during sign-in and remains fixed in Phase 1.
              </p>
            </section>
            <section className="panel p-5">
              <div className="flex items-center gap-3">
                <Cloud size={20} className="text-[#4f8795]" />
                <h2 className="font-display text-lg font-medium">
                  Cloudinary boundary
                </h2>
              </div>
              <p className="mt-3 text-sm leading-6 text-[#667987]">
                Future screenshots and recordings use authenticated Cloudinary
                assets. The browser never receives the API secret or a durable
                unsigned delivery URL.
              </p>
              <div className="mt-4 flex items-center gap-2 rounded-md border border-[#d7e1e8] bg-[#f6f9fb] p-3 text-[12px] font-normal text-[#435d70]">
                <LockKeyhole size={15} />
                Permission-checked access
              </div>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}

function SettingsFormPanel({
  organization,
  onSaved,
}: {
  organization: Organization;
  onSaved: () => Promise<void>;
}) {
  const methods = useForm<SettingsForm>({
    resolver: zodResolver(settingsSchema),
    values: {
      name: organization.name,
      timezone: organization.settings.timezone,
      retentionDays: String(organization.settings.retentionDays),
      defaultRecordingMode: organization.settings.defaultRecordingMode,
    },
  });
  const save = useMutation({
    mutationFn: (values: SettingsForm) =>
      api.patch("/organizations/current", {
        name: values.name,
        settings: {
          timezone: values.timezone,
          retentionDays: Number(values.retentionDays),
          defaultRecordingMode: values.defaultRecordingMode,
        },
      }),
    onSuccess: onSaved,
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });
  return (
    <section className="panel overflow-hidden">
      <div className="panel-label">Organization profile</div>
      <FormProvider {...methods}>
        <form
          className="space-y-5 p-5 sm:p-6"
          onSubmit={methods.handleSubmit((values) => save.mutate(values))}
        >
          <TextField<SettingsForm> name="name" label="Organization name" />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField<SettingsForm>
              name="timezone"
              label="Timezone"
              description="Use an IANA value such as America/Chicago."
            />
            <TextField<SettingsForm>
              name="retentionDays"
              label="Retention days"
              type="number"
            />
          </div>
          <SelectField<SettingsForm>
            name="defaultRecordingMode"
            label="Future capture default"
            description="Stored in Phase 1. Capture remains disabled until Phase 2."
            options={[
              { value: "off", label: "Off" },
              { value: "screenshots", label: "On-demand screenshots" },
              { value: "full", label: "Full-session recording" },
            ]}
          />
          <FormError message={methods.formState.errors.root?.message} />
          <div className="flex justify-end border-t border-[#d7e1e8] pt-4">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </FormProvider>
    </section>
  );
}
