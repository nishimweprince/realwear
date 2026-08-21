import { forwardRef, type ComponentPropsWithoutRef } from "react";
import PhoneInputWithCountry, {
  getCountryCallingCode,
  type Country,
} from "react-phone-number-input";
import countryLabels from "react-phone-number-input/locale/en.json";
import { cn } from "../../lib/utils";
import { Combobox } from "./combobox";
import { controlClass } from "./control";

interface CountrySelectProps {
  value?: Country;
  onChange: (country?: Country) => void;
  options: Array<{ value?: Country; label: string; divider?: boolean }>;
  disabled?: boolean;
  readOnly?: boolean;
}

/**
 * The country selector the phone control mounts. It is the same combobox used
 * elsewhere in the app, narrowed to the calling code so the number itself keeps
 * the room it needs.
 */
function CountryCallingCodeSelect({
  value,
  onChange,
  options,
  disabled,
  readOnly,
}: CountrySelectProps) {
  const countries = options.flatMap((option) =>
    option.value && !option.divider
      ? [
          {
            value: option.value,
            label: option.label,
            hint: "+" + getCountryCallingCode(option.value),
          },
        ]
      : [],
  );

  return (
    <Combobox
      value={value ?? ""}
      onValueChange={(next) => onChange((next as Country) || undefined)}
      options={countries}
      disabled={disabled || readOnly}
      ariaLabel="Country calling code"
      placeholder="Country"
      searchPlaceholder="Search countries"
      emptyText="No matching country"
      triggerLabel={
        value ? value + " +" + getCountryCallingCode(value) : undefined
      }
      triggerClassName="w-auto min-w-[7rem] shrink-0"
      contentClassName="w-72 max-w-[calc(100vw-3rem)]"
    />
  );
}

const PhoneNumberField = forwardRef<
  HTMLInputElement,
  ComponentPropsWithoutRef<"input">
>(function PhoneNumberField({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(controlClass, "min-w-0 flex-1", className)}
      {...props}
    />
  );
});

export function PhoneInput({
  value,
  onValueChange,
  onBlur,
  id,
  invalid,
  disabled,
  defaultCountry = "US",
  placeholder = "Phone number",
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  id?: string;
  invalid?: boolean;
  disabled?: boolean;
  defaultCountry?: Country;
  placeholder?: string;
  className?: string;
}) {
  return (
    <PhoneInputWithCountry
      id={id}
      defaultCountry={defaultCountry}
      // A stored number is shown the same way a typed one is: the calling code
      // stays in the selector rather than being repeated in the input.
      initialValueFormat="national"
      labels={countryLabels}
      value={value || undefined}
      onChange={(next) => onValueChange(next ?? "")}
      onBlur={onBlur}
      disabled={disabled}
      placeholder={placeholder}
      aria-invalid={invalid}
      countrySelectComponent={CountryCallingCodeSelect}
      inputComponent={PhoneNumberField}
      numberInputProps={invalid ? { className: "border-[#a54b4b]" } : undefined}
      className={cn("flex items-center gap-2", className)}
    />
  );
}
