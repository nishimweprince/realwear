import * as Label from "@radix-ui/react-label";
import * as Switch from "@radix-ui/react-switch";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import {
  Controller,
  useFormContext,
  type FieldValues,
  type Path,
} from "react-hook-form";
import { cn } from "../../lib/utils";
import { Combobox } from "../ui/combobox";
import { controlClass, helpClass, labelClass } from "../ui/control";
import { Select, type SelectOption } from "../ui/select";

interface FieldProps<T extends FieldValues> {
  name: Path<T>;
  label: string;
  description?: string;
  className?: string;
}

export function TextField<T extends FieldValues>({
  name,
  label,
  description,
  className,
  type = "text",
  placeholder,
  autoComplete,
  disabled,
}: FieldProps<T> & {
  type?: string;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
}) {
  const {
    register,
    formState: { errors },
  } = useFormContext<T>();
  const error = errors[name]?.message;
  const isPassword = type === "password";
  const [passwordVisible, setPasswordVisible] = useState(false);
  return (
    <div className={className}>
      <Label.Root htmlFor={name} className={labelClass}>
        {label}
      </Label.Root>
      <div className="relative mt-1.5">
        <input
          id={name}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={description || error ? name + "-help" : undefined}
          className={cn(
            controlClass,
            isPassword && "pr-9",
            error && "border-[#a54b4b]",
          )}
          {...register(name)}
          type={isPassword && passwordVisible ? "text" : type}
        />
        {isPassword && (
          <button
            type="button"
            aria-label={
              passwordVisible
                ? "Hide " + label.toLowerCase()
                : "Show " + label.toLowerCase()
            }
            aria-pressed={passwordVisible}
            onClick={() => setPasswordVisible((visible) => !visible)}
            className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded text-[#667987] hover:bg-[#eaf2f7] hover:text-[#173b57]"
          >
            {passwordVisible ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        )}
      </div>
      {(description || error) && (
        <p
          id={name + "-help"}
          className={cn(helpClass, error && "text-[#974444]")}
        >
          {String(error ?? description)}
        </p>
      )}
    </div>
  );
}

export function TextareaField<T extends FieldValues>({
  name,
  label,
  description,
  className,
}: FieldProps<T>) {
  const {
    register,
    formState: { errors },
  } = useFormContext<T>();
  const error = errors[name]?.message;
  return (
    <div className={className}>
      <Label.Root htmlFor={name} className={labelClass}>
        {label}
      </Label.Root>
      <textarea
        id={name}
        rows={3}
        aria-invalid={Boolean(error)}
        className={cn(
          controlClass,
          "mt-1.5 resize-y py-2",
          error && "border-[#a54b4b]",
        )}
        {...register(name)}
      />
      {(description || error) && (
        <p className={cn(helpClass, error && "text-[#974444]")}>
          {String(error ?? description)}
        </p>
      )}
    </div>
  );
}

export function SelectControl({
  id,
  label,
  description,
  options,
  className,
  value,
  onValueChange,
  invalid,
  error,
  disabled,
  ariaLabel,
}: {
  id?: string;
  label: string;
  description?: string;
  options: SelectOption[];
  className?: string;
  value: string;
  onValueChange: (value: string) => void;
  invalid?: boolean;
  error?: string;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const message = error ?? description;
  return (
    <div className={className}>
      <Label.Root htmlFor={id} className={labelClass}>
        {label}
      </Label.Root>
      <Select
        id={id}
        value={value}
        onValueChange={onValueChange}
        options={options}
        invalid={invalid || Boolean(error)}
        disabled={disabled}
        ariaLabel={ariaLabel}
        className="mt-1.5"
      />
      {message && (
        <p className={cn(helpClass, error && "text-[#974444]")}>{message}</p>
      )}
    </div>
  );
}

export function SelectField<T extends FieldValues>({
  name,
  label,
  description,
  options,
  className,
}: FieldProps<T> & {
  options: Array<{ value: string; label: string }>;
}) {
  const {
    control,
    formState: { errors },
  } = useFormContext<T>();
  const error = errors[name]?.message;
  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <SelectControl
          id={name}
          label={label}
          description={description}
          options={options}
          className={className}
          value={String(field.value ?? "")}
          onValueChange={field.onChange}
          invalid={Boolean(error)}
          error={error ? String(error) : undefined}
        />
      )}
    />
  );
}

export function ComboboxField<T extends FieldValues>({
  name,
  label,
  description,
  options,
  className,
  placeholder,
}: FieldProps<T> & {
  options: SelectOption[];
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
            <Combobox
              id={name}
              value={String(field.value ?? "")}
              onValueChange={field.onChange}
              options={options}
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

export function SwitchField<T extends FieldValues>({
  name,
  label,
  description,
}: FieldProps<T>) {
  const { control } = useFormContext<T>();
  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <div className="flex items-start justify-between gap-4 rounded-md border border-[#d7e1e8] p-3">
          <div>
            <Label.Root className={labelClass}>{label}</Label.Root>
            {description && <p className={helpClass}>{description}</p>}
          </div>
          <Switch.Root
            checked={Boolean(field.value)}
            onCheckedChange={field.onChange}
            className="relative h-6 w-11 cursor-pointer rounded-full bg-[#b8c8d3] data-[state=checked]:bg-[#3f7ca6]"
          >
            <Switch.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white transition-transform data-[state=checked]:translate-x-[22px]" />
          </Switch.Root>
        </div>
      )}
    />
  );
}

export function MultiSelectField<T extends FieldValues>({
  name,
  label,
  description,
  options,
}: FieldProps<T> & {
  options: Array<{ value: string; label: string; description?: string }>;
}) {
  const {
    control,
    formState: { errors },
  } = useFormContext<T>();
  const error = errors[name]?.message;
  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => {
        const selected = Array.isArray(field.value)
          ? (field.value as string[])
          : [];
        return (
          <fieldset>
            <legend className={labelClass}>{label}</legend>
            {description && <p className={helpClass}>{description}</p>}
            <div className="mt-2 max-h-60 divide-y divide-[#d7e1e8] overflow-y-auto rounded-md border border-[#d7e1e8]">
              {options.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-start gap-3 p-3 hover:bg-[#f6f9fb]"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(option.value)}
                    onChange={(event) =>
                      field.onChange(
                        event.target.checked
                          ? [...selected, option.value]
                          : selected.filter((value) => value !== option.value),
                      )
                    }
                    className="mt-0.5 size-4 accent-[#3f7ca6]"
                  />
                  <span>
                    <span className="block text-[13px] font-normal">
                      {option.label}
                    </span>
                    {option.description && (
                      <span className="block text-[11px] text-[#667987]">
                        {option.description}
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </div>
            {error && (
              <p className={cn(helpClass, "text-[#974444]")}>{String(error)}</p>
            )}
          </fieldset>
        );
      }}
    />
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-md border border-[#dababa] bg-[#fbf1f1] p-3 text-[13px] text-[#874343]"
    >
      {message}
    </div>
  );
}
