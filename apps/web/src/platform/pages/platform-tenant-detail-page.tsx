import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, PauseCircle, PlayCircle, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { Link, useParams } from "react-router-dom";
import { z } from "zod";
import {
  FormError,
  SelectField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { usePlatformSessionStore } from "../../stores/platform-session-store";
import { platformApi, platformApiErrorMessage } from "../client";
import { formatPlatformDate } from "../platform-formatters";
import type { PlatformTenant } from "../types";
import { OrganizationLifecycleLine, TenantStatus } from "../platform-ui";

const schema = z.object({
  name: z.string().min(2),
  timezone: z.string().min(1),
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

export function PlatformTenantDetailPage() {
  const { id = "" } = useParams();
  const client = useQueryClient();
  const permissions = usePlatformSessionStore(
    (state) => state.user?.permissions ?? [],
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteSlug, setDeleteSlug] = useState("");
  const [deleteWord, setDeleteWord] = useState("");
  const [actionError, setActionError] = useState<string>();
  const query = useQuery({
    queryKey: ["platform", "tenant", id],
    queryFn: () =>
      platformApi
        .get<PlatformTenant>(`/platform/tenants/${id}`)
        .then((response) => response.data),
    enabled: Boolean(id),
  });
  const methods = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      timezone: "UTC",
      retentionDays: "30",
      defaultRecordingMode: "off",
    },
  });
  useEffect(() => {
    const tenant = query.data;
    if (tenant)
      methods.reset({
        name: tenant.name,
        timezone: tenant.settings.timezone,
        retentionDays: String(tenant.settings.retentionDays),
        defaultRecordingMode: tenant.settings.defaultRecordingMode,
      });
  }, [methods, query.data]);
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["platform", "tenant", id] }),
      client.invalidateQueries({ queryKey: ["platform", "tenants"] }),
      client.invalidateQueries({ queryKey: ["platform", "metrics"] }),
    ]);
  };
  const save = useMutation({
    mutationFn: (values: Form) =>
      platformApi.patch(`/platform/tenants/${id}`, {
        name: values.name,
        settings: {
          timezone: values.timezone,
          retentionDays: Number(values.retentionDays),
          defaultRecordingMode: values.defaultRecordingMode,
        },
      }),
    onSuccess: refresh,
  });
  const lifecycle = useMutation({
    mutationFn: (action: "suspend" | "reactivate") =>
      platformApi.post(`/platform/tenants/${id}/${action}`),
    onSuccess: refresh,
  });
  const deletion = useMutation({
    mutationFn: () =>
      platformApi.delete(`/platform/tenants/${id}`, {
        data: { slug: deleteSlug, acknowledgement: deleteWord },
      }),
    onSuccess: async () => {
      await refresh();
      setDeleteOpen(false);
      setDeleteSlug("");
      setDeleteWord("");
    },
  });
  const handle = async (work: () => Promise<unknown>) => {
    setActionError(undefined);
    try {
      await work();
    } catch (error) {
      setActionError(platformApiErrorMessage(error));
    }
  };
  if (query.isLoading)
    return (
      <section className="panel">
        <LoadingState />
      </section>
    );
  if (query.isError || !query.data)
    return (
      <section className="panel">
        <ErrorState onRetry={() => void query.refetch()} />
      </section>
    );
  const tenant = query.data;
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Organization record"
        title={tenant.name}
        description={`${tenant.slug} · provisioned ${formatPlatformDate(tenant.createdAt)}`}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link to="/platform/organizations">
                <ArrowLeft size={16} />
                Organizations
              </Link>
            </Button>
            <TenantStatus tenant={tenant} />
          </>
        }
      />
      <section className="panel p-5">
        <div className="panel-label -mx-5 -mt-5 mb-5">Lifecycle state</div>
        <OrganizationLifecycleLine tenant={tenant} />
        {tenant.deletedAt && (
          <div
            className={`mt-5 rounded-md border p-4 text-[13px] ${tenant.purgeStatus === "failed" ? "border-[#dababa] bg-[#fbf1f1] text-[#874343]" : "border-[#dac49f] bg-[#fbf6ed] text-[#765a2b]"}`}
          >
            <strong className="font-medium">
              {tenant.purgeStatus === "failed"
                ? "Purge requires attention"
                : "Deletion grace period active"}
            </strong>
            <p className="mt-1">
              Scheduled: {formatPlatformDate(tenant.purgeScheduledAt)} ·
              Attempts: {tenant.purgeAttempts}
              {tenant.purgeFailureCode
                ? ` · Failure: ${tenant.purgeFailureCode}`
                : ""}
            </p>
          </div>
        )}
      </section>
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <FormProvider {...methods}>
          <form
            className="panel p-5"
            onSubmit={methods.handleSubmit(async (values) =>
              handle(() => save.mutateAsync(values)),
            )}
          >
            <h2 className="text-lg font-medium text-[#173b57]">
              Organization metadata
            </h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <TextField<Form>
                name="name"
                label="Organization name"
                className="sm:col-span-2"
              />
              <TextField<Form> name="timezone" label="Timezone" />
              <TextField<Form>
                name="retentionDays"
                label="Retention days"
                type="number"
              />
              <SelectField<Form>
                name="defaultRecordingMode"
                label="Recording mode"
                className="sm:col-span-2"
                options={[
                  { value: "off", label: "Off" },
                  { value: "screenshots", label: "Screenshots" },
                  { value: "full", label: "Full recording" },
                ]}
              />
            </div>
            <FormError message={methods.formState.errors.root?.message} />
            <div className="mt-5 flex justify-end">
              <Button
                type="submit"
                disabled={
                  !permissions.includes("tenant.update") || save.isPending
                }
              >
                <Save size={16} />
                {save.isPending ? "Saving…" : "Save metadata"}
              </Button>
            </div>
          </form>
        </FormProvider>
        <aside className="space-y-5">
          <section className="panel p-5">
            <h2 className="text-base font-medium text-[#173b57]">
              Access state
            </h2>
            <p className="mt-2 text-[12px] leading-5 text-[#667987]">
              Suspension centrally revokes tenant sessions and device
              credentials. Reactivation preserves data; devices must be
              reprovisioned.
            </p>
            {!tenant.deletedAt && (
              <div className="mt-4">
                {tenant.status === "active" ? (
                  <ConfirmationDialog
                    trigger={
                      <Button
                        variant="secondary"
                        className="w-full"
                        disabled={
                          !permissions.includes("tenant.suspend") ||
                          lifecycle.isPending
                        }
                      >
                        <PauseCircle size={16} />
                        Suspend organization
                      </Button>
                    }
                    title={`Suspend ${tenant.name}?`}
                    description="Tenant logins, refresh, devices, rooms, media tokens, assets, and new consultation activity will be blocked. Data remains intact."
                    actionLabel="Suspend access"
                    onConfirm={() =>
                      void handle(() => lifecycle.mutateAsync("suspend"))
                    }
                  />
                ) : (
                  <Button
                    className="w-full"
                    disabled={
                      !permissions.includes("tenant.reactivate") ||
                      lifecycle.isPending
                    }
                    onClick={() =>
                      void handle(() => lifecycle.mutateAsync("reactivate"))
                    }
                  >
                    <PlayCircle size={16} />
                    Reactivate organization
                  </Button>
                )}
              </div>
            )}
          </section>
          <section className="rounded-lg border border-[#dababa] bg-[#fdf7f7] p-5">
            <h2 className="text-base font-medium text-[#874343]">
              Deletion lifecycle
            </h2>
            <p className="mt-2 text-[12px] leading-5 text-[#8a6c6c]">
              Soft deletion starts a recoverable grace period. The purge worker
              later removes provider assets by immutable ID and tenant database
              rows.
            </p>
            {!tenant.deletedAt ? (
              <Button
                variant="danger"
                className="mt-4 w-full"
                disabled={!permissions.includes("tenant.delete")}
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 size={16} />
                Delete organization
              </Button>
            ) : (
              <Button
                variant="secondary"
                className="mt-4 w-full"
                disabled={
                  !permissions.includes("tenant.reactivate") ||
                  lifecycle.isPending
                }
                onClick={() =>
                  void handle(() => lifecycle.mutateAsync("reactivate"))
                }
              >
                Cancel deletion and reactivate
              </Button>
            )}
          </section>
        </aside>
      </div>
      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-[#dababa] bg-[#fbf1f1] p-3 text-[13px] text-[#874343]"
        >
          {actionError}
        </div>
      )}
      <Dialog
        open={deleteOpen}
        onOpenChange={(next) => {
          setDeleteOpen(next);
          if (!next) {
            setDeleteSlug("");
            setDeleteWord("");
          }
        }}
      >
        <DialogContent
          title={`Delete ${tenant.name}?`}
          description="This starts a recoverable grace period, then the purge worker permanently removes provider assets and every tenant database row. Confirm you have the right organization."
        >
          <div className="space-y-4 p-5">
            <label className="block text-[12px] text-[#435d70]">
              Type the workspace slug ({tenant.slug})
              <input
                autoFocus
                value={deleteSlug}
                onChange={(event) => setDeleteSlug(event.target.value)}
                className="mt-1.5 h-9 w-full rounded-md border border-[#c7d5de] bg-white px-3 text-[13px] outline-none focus:border-[#3f7ca6]"
              />
            </label>
            <label className="block text-[12px] text-[#435d70]">
              Type DELETE
              <input
                value={deleteWord}
                onChange={(event) => setDeleteWord(event.target.value)}
                className="mt-1.5 h-9 w-full rounded-md border border-[#c7d5de] bg-white px-3 text-[13px] outline-none focus:border-[#3f7ca6]"
              />
            </label>
            {actionError && (
              <p role="alert" className="text-[12px] text-[#874343]">
                {actionError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
                Keep it
              </Button>
              <Button
                variant="danger"
                disabled={
                  deleteSlug !== tenant.slug ||
                  deleteWord !== "DELETE" ||
                  deletion.isPending
                }
                onClick={() => void handle(() => deletion.mutateAsync())}
              >
                <Trash2 size={16} />
                {deletion.isPending ? "Scheduling…" : "Schedule deletion"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
