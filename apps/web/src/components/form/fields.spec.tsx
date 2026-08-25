import { zodResolver } from "@hookform/resolvers/zod";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { isPhoneValid } from "../../lib/phone";
import { SelectControl, TextField } from "./fields";
import { PhoneField } from "./phone-field";

const schema = z.object({ email: z.email("Enter a valid email") });
type Values = z.infer<typeof schema>;

function TestForm({ onSubmit }: { onSubmit: (values: Values) => void }) {
  const methods = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "" },
  });
  return (
    <FormProvider {...methods}>
      <form onSubmit={methods.handleSubmit(onSubmit)}>
        <TextField<Values> name="email" label="Email address" />
        <button type="submit">Save</button>
      </form>
    </FormProvider>
  );
}

describe("form fields", () => {
  it("shows an accessible validation error and blocks submission", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<TestForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("Email address"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Enter a valid email")).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("rejects a number that cannot be dialed in the selected country", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    const phoneSchema = z.object({
      phone: z
        .string()
        .refine(
          isPhoneValid,
          "Enter a number that can be dialed in that country",
        ),
    });
    type PhoneValues = z.infer<typeof phoneSchema>;

    function PhoneForm() {
      const methods = useForm<PhoneValues>({
        resolver: zodResolver(phoneSchema),
        defaultValues: { phone: "" },
      });
      return (
        <FormProvider {...methods}>
          <form onSubmit={methods.handleSubmit(onSubmit)}>
            <PhoneField<PhoneValues> name="phone" label="Phone" />
            <button type="submit">Save</button>
          </form>
        </FormProvider>
      );
    }

    render(<PhoneForm />);
    expect(
      screen.getByRole("combobox", { name: "Country calling code" }),
    ).toHaveTextContent("US +1");

    await user.type(screen.getByLabelText("Phone"), "555");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(
      screen.getByText("Enter a number that can be dialed in that country"),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Phone"));
    await user.type(screen.getByLabelText("Phone"), "3125550142");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onSubmit).toHaveBeenCalledWith(
      { phone: "+13125550142" },
      expect.anything(),
    );
  });

  it("toggles password visibility from the field control", async () => {
    const user = userEvent.setup();
    function PasswordForm() {
      const methods = useForm({ defaultValues: { password: "secret" } });
      return (
        <FormProvider {...methods}>
          <TextField name="password" label="Password" type="password" />
        </FormProvider>
      );
    }

    render(<PasswordForm />);
    const field = screen.getByLabelText("Password");
    expect(field).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(field).toHaveAttribute("type", "text");

    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(field).toHaveAttribute("type", "password");
  });

  it("lets a standalone select change its value without a form", async () => {
    const user = userEvent.setup();
    function RangeControl() {
      const [range, setRange] = useState("30d");
      return (
        <SelectControl
          id="range"
          label="Range"
          ariaLabel="Dashboard date range"
          value={range}
          onValueChange={setRange}
          options={[
            { value: "7d", label: "Last 7 days" },
            { value: "30d", label: "Last 30 days" },
          ]}
        />
      );
    }

    render(<RangeControl />);
    const control = screen.getByLabelText("Dashboard date range");
    expect(control).toHaveTextContent("Last 30 days");

    await user.click(control);
    await user.click(screen.getByRole("option", { name: "Last 7 days" }));

    expect(control).toHaveTextContent("Last 7 days");
  });
});
