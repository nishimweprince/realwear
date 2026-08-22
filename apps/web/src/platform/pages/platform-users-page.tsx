import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import { DataTable } from "../../components/data-table/data-table";
import { useTableState } from "../../components/data-table/use-table-state";
import {
  FormError,
  MultiSelectField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { ConfirmationDialog } from "../../components/ui/confirmation-dialog";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { platformApi, platformApiErrorMessage } from "../client";
import type { Page, PlatformRole, PlatformUserRecord } from "../types";
import { formatPlatformDate } from "../platform-formatters";

const schema = z.object({
  email: z.email("Enter a valid email"),
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  roleIds: z.array(z.string()).min(1, "Select at least one role"),
});
type Form = z.infer<typeof schema>;

export function PlatformUsersPage() {
  const [table, setTable] = useTableState();
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const users = useQuery({
    queryKey: ["platform", "users", table],
    queryFn: () =>
      platformApi
        .get<Page<PlatformUserRecord>>("/platform/users", { params: table })
        .then((response) => response.data),
  });
  const roles = useQuery({
    queryKey: ["platform", "roles"],
    queryFn: () =>
      platformApi
        .get<PlatformRole[]>("/platform/roles")
        .then((response) => response.data),
  });
  const methods = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", firstName: "", lastName: "", roleIds: [] },
  });
  const invite = useMutation({
    mutationFn: (values: Form) => platformApi.post("/platform/users", values),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["platform", "users"] });
      setOpen(false);
      methods.reset();
    },
  });
  const update = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: "active" | "disabled";
    }) =>
      platformApi.patch(`/platform/users/${id}`, {
        status,
        disabledReason:
          status === "disabled" ? "Disabled by platform owner" : "",
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["platform", "users"] }),
  });
  const columns = useMemo<ColumnDef<PlatformUserRecord>[]>(
    () => [
      {
        accessorKey: "email",
        header: "Platform person",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-[#173b57]">
              {row.original.firstName} {row.original.lastName}
            </p>
            <p className="mt-0.5 text-[11px] text-[#667987]">
              {row.original.email}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <Badge>{getValue<string>()}</Badge>,
      },
      {
        id: "roles",
        header: "Roles",
        cell: ({ row }) =>
          row.original.roles.map((role) => role.name).join(", "),
      },
      {
        accessorKey: "mfaEnrolledAt",
        header: "MFA",
        cell: ({ getValue }) =>
          getValue() ? <Badge>active</Badge> : <Badge>pending</Badge>,
      },
      {
        accessorKey: "lastLoginAt",
        header: "Last sign-in",
        cell: ({ getValue }) => formatPlatformDate(getValue<string | null>()),
      },
      {
        id: "action",
        header: "",
        enableHiding: false,
        cell: ({ row }) =>
          row.original.status === "disabled" ? (
            <Button
              variant="quiet"
              size="sm"
              disabled={update.isPending}
              onClick={() =>
                void update.mutateAsync({
                  id: row.original.id,
                  status: "active",
                })
              }
            >
              Enable
            </Button>
          ) : (
            <ConfirmationDialog
              trigger={
                <Button
                  variant="quiet"
                  size="sm"
                  disabled={
                    update.isPending || row.original.status === "invited"
                  }
                >
                  Disable
                </Button>
              }
              title={`Disable ${row.original.firstName} ${row.original.lastName}?`}
              description="Their sessions end immediately and they can no longer sign in to platform operations until re-enabled."
              actionLabel="Disable access"
              onConfirm={() =>
                void update.mutateAsync({
                  id: row.original.id,
                  status: "disabled",
                })
              }
            />
          ),
      },
    ],
    [update],
  );
  const submit = methods.handleSubmit(async (values) => {
    try {
      await invite.mutateAsync(values);
    } catch (error) {
      methods.setError("root", { message: platformApiErrorMessage(error) });
    }
  });
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform principals"
        title="Platform people"
        description="Operator identities, MFA posture, and platform-only roles. These records never belong to an organization."
        actions={
          <Button onClick={() => setOpen(true)}>
            <UserPlus size={16} />
            Invite platform person
          </Button>
        }
      />
      <DataTable
        data={users.data?.data ?? []}
        meta={users.data?.meta}
        columns={columns}
        state={table}
        onStateChange={setTable}
        loading={users.isLoading}
        error={users.isError}
        onRetry={() => void users.refetch()}
        searchPlaceholder="Search platform people"
        emptyTitle="No platform people"
        emptyDescription="Invite a trusted operator and assign a bounded platform role."
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="Invite platform person"
          description="The invitation sets a password; first sign-in then requires authenticator enrollment."
        >
          <FormProvider {...methods}>
            <form className="space-y-4 p-5" onSubmit={submit}>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField<Form> name="firstName" label="First name" />
                <TextField<Form> name="lastName" label="Last name" />
              </div>
              <TextField<Form> name="email" label="Email" type="email" />
              <MultiSelectField<Form>
                name="roleIds"
                label="Platform roles"
                options={(roles.data ?? []).map((role) => ({
                  value: role.id,
                  label: role.name,
                  description: role.description,
                }))}
              />
              <FormError message={methods.formState.errors.root?.message} />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={invite.isPending}>
                  {invite.isPending ? "Sending…" : "Send invitation"}
                </Button>
              </div>
            </form>
          </FormProvider>
        </DialogContent>
      </Dialog>
    </div>
  );
}
