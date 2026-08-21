import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { FormProvider, useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { api, apiErrorMessage } from "../../api/client";
import type { Contact, PageResponse } from "../../api/types";
import {
  ComboboxField,
  FormError,
  SelectField,
  TextField,
} from "../../components/form/fields";
import { PageHeader } from "../../components/layout/page-header";
import { Button } from "../../components/ui/button";

const deviceSchema = z.object({
  contactId: z.string().uuid("Select a contact"),
  label: z.string().min(2, "Enter a device label"),
  type: z.enum(["realwear", "web", "mobile", "other"]),
  identifier: z.string().min(2, "Enter the hardware or endpoint identifier"),
});
type DeviceForm = z.infer<typeof deviceSchema>;

export function RegisterDevicePage() {
  const navigate = useNavigate();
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
  const save = useMutation({
    mutationFn: (values: DeviceForm) => api.post("/devices", values),
    onSuccess: () => navigate("/devices"),
    onError: (error) =>
      methods.setError("root", { message: apiErrorMessage(error) }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Endpoint registry"
        title="Register device"
        description="Add a RealWear or web endpoint against the contact responsible for it. Issue a pairing code or setup link from the device list afterward."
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
              label="Assigned contact"
              placeholder="Search contacts"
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
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? "Registering…" : "Register device"}
                <ShieldCheck size={16} />
              </Button>
            </div>
          </form>
        </FormProvider>
      </div>
    </div>
  );
}
