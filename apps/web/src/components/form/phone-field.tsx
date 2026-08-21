import * as Label from "@radix-ui/react-label";
import {
  Controller,
  useFormContext,
  type FieldValues,
  type Path,
} from "react-hook-form";
import type { Country } from "react-phone-number-input";
import { cn } from "../../lib/utils";
import { helpClass, labelClass } from "../ui/control";
import { PhoneInput } from "../ui/phone-input";

/**
 * Lives outside `fields` so the phone metadata this pulls in only loads on the
 * routes that actually record a number.
 */
export function PhoneField<T extends FieldValues>({
  name,
  label,
  description,
  className,
  defaultCountry,
  placeholder,
}: {
  name: Path<T>;
  label: string;
  description?: string;
  className?: string;
  defaultCountry?: Country;
  placeholder?: string;
}) {
  const {
    control,
    formState: { errors },
  } = useFormContext<T>();
  const error = errors[name]?.message;
  return (
    <div className={className}>
      <Label.Root htmlFor={name} className={labelClass}>
        {label}
      </Label.Root>
      <div className="mt-1.5">
        <Controller
          name={name}
          control={control}
          render={({ field }) => (
            <PhoneInput
              id={name}
              value={String(field.value ?? "")}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              defaultCountry={defaultCountry}
              placeholder={placeholder}
              invalid={Boolean(error)}
            />
          )}
        />
      </div>
      {(description || error) && (
        <p className={cn(helpClass, error && "text-[#974444]")}>
          {String(error ?? description)}
        </p>
      )}
    </div>
  );
}
