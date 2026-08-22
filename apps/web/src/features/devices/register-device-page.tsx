import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { FormProvider, useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import type {
  Contact,
  Device,
  EnrollmentInvitation,
  PageResponse,
} from "../../api/types";
import {
  ComboboxField,
  FormError,
  SelectField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Button } from "../../components/ui/button";
import { useAuth } from "../auth/auth-context";
import {
  DEVICE_ASSIGNMENT_DESCRIPTION,
  DEVICE_ASSIGNMENT_LABEL,
  DEVICE_ASSIGNMENT_PLACEHOLDER,
} from "./device-assignment";
import { EnrollmentPanel } from "./enrollment-panel";

const deviceSchema = z.object({
  contactId: z.string().uuid("Select an assigned person"),
  label: z.string().min(2, "Enter a device label"),
  type: z.enum(["realwear", "web", "mobile", "other"]),
  identifier: z.string().min(2, "Enter the hardware or endpoint identifier"),
});
type DeviceForm = z.infer<typeof deviceSchema>;

export function RegisterDevicePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canProvision = user?.permissions.includes("device.provision") ?? false;
  const contacts = useQuery({
    queryKey: ["contacts", "device-options"],
    queryFn: async () =>
      (
        await api.get<PageResponse<Contact>>("/contacts", {
          params: { page: 1, pageSize: 100, sort: "displayName:asc" },
        })
      ).data.data,
  });
  const methods = useForm<DeviceForm>({
    resolver: zodResolver(deviceSchema),
    defaultValues: {
      contactId: "",
      label: "",
      type: "realwear",
      identifier: "",
    },
  });
  // Registering used to drop the operator back on the device list to hunt
  // down the "Pair" action themselves — issue the provisioning code
  // immediately instead, so setup is one continuous flow.
  const issueInvitation = useMutation({
    mutationFn: async (device: Device) => ({
      device,
      invitation: (
        await api.post<EnrollmentInvitation>(
          `/devices/${device.id}/provisioning-codes`,
          {},
        )
      ).data,
    }),
  });
  const save = useMutation({
    mutationFn: async (values: DeviceForm) =>
      (await api.post<Device>("/devices", values)).data,
    onSuccess: (device) => {
      if (canProvision) issueInvitation.mutate(device);
    },
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });

  if (issueInvitation.data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Endpoint registry"
          title={`Pair ${issueInvitation.data.device.label}`}
          description="Shown once. Choose how this endpoint will receive its setup details."
        />
        <div className="panel max-w-xl overflow-hidden p-5">
          <EnrollmentPanel
            device={issueInvitation.data.device}
            invitation={issueInvitation.data.invitation}
            onRevoked={() => issueInvitation.reset()}
          />
          <div className="mt-5 flex justify-end gap-2 border-t border-[#d7e1e8] pt-4">
            <Button
              variant="secondary"
              onClick={() => {
                issueInvitation.reset();
                methods.reset();
              }}
            >
              Register another device
            </Button>
            <Button onClick={() => navigate("/devices")}>Done</Button>
          </div>
        </div>
      </div>
    );
  }

  // The device itself was created successfully; only issuing its pairing
  // code failed. Retry that step directly instead of resubmitting the form,
  // which would try (and fail) to register the same identifier again.
  if (save.data && issueInvitation.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Endpoint registry"
          title={`${save.data.label} registered`}
          description="The device was saved, but issuing its pairing code failed."
        />
        <div className="panel max-w-xl overflow-hidden p-5 text-center">
          <p className="text-[12px] leading-5 text-[#874343]">
            {apiErrorMessage(issueInvitation.error)}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Button variant="secondary" onClick={() => navigate("/devices")}>
              Go to devices
            </Button>
            <Button
              disabled={issueInvitation.isPending}
              onClick={() => issueInvitation.mutate(save.data)}
            >
              <ShieldCheck size={16} />
              {issueInvitation.isPending ? "Retrying…" : "Retry pairing"}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (save.data && !canProvision) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Endpoint registry"
          title={`${save.data.label} registered`}
          description="You don't have permission to issue its pairing code — ask a teammate with device provisioning access to pair it from the device list."
        />
        <div className="panel max-w-xl overflow-hidden p-5 text-center">
          <div className="flex justify-center gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                save.reset();
                methods.reset();
              }}
            >
              Register another device
            </Button>
            <Button onClick={() => navigate("/devices")}>Go to devices</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Endpoint registry"
        title="Register device"
        description="Add an independently authenticated RealWear or web endpoint, assign its responsible person, then pair it right away."
        actions={
          <Button asChild variant="quiet" size="sm">
            <Link to="/devices">
              <ArrowLeft size={15} /> Devices
            </Link>
          </Button>
        }
      />
      <div className="panel max-w-xl overflow-hidden">
        <FormProvider {...methods}>
          <form
            className="space-y-5 p-5"
            onSubmit={methods.handleSubmit((values) => save.mutate(values))}
          >
            <TextField<DeviceForm> name="label" label="Device label" />
            <TextField<DeviceForm>
              name="identifier"
              label="Hardware or endpoint identifier"
            />
            <SelectField<DeviceForm>
              name="type"
              label="Device type"
              options={[
                { value: "realwear", label: "RealWear" },
                { value: "web", label: "Web" },
                { value: "mobile", label: "Mobile" },
                { value: "other", label: "Other" },
              ]}
            />
            <ComboboxField<DeviceForm>
              name="contactId"
              label={DEVICE_ASSIGNMENT_LABEL}
              placeholder={DEVICE_ASSIGNMENT_PLACEHOLDER}
              description={DEVICE_ASSIGNMENT_DESCRIPTION}
              options={(contacts.data ?? []).map((contact) => ({
                value: contact.id,
                label: contact.displayName,
              }))}
            />
            <p className="rounded-lg border border-[#d7e1e8] bg-[#f6f9fb] p-3 text-[11px] leading-5 text-[#667987]">
              Identifiers must be unique within this organization.
            </p>
            <FormError message={methods.formState.errors.root?.message} />
            <div className="flex justify-end gap-2 border-t border-[#d7e1e8] pt-4">
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigate("/devices")}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={save.isPending || issueInvitation.isPending}
              >
                {save.isPending || issueInvitation.isPending
                  ? "Registering…"
                  : "Register device"}
                <ShieldCheck size={16} />
              </Button>
            </div>
          </form>
        </FormProvider>
      </div>
    </div>
  );
}
