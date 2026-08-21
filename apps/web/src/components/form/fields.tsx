import * as Label from "@radix-ui/react-label";
import * as Switch from "@radix-ui/react-switch";
import {
  Controller,
  useFormContext,
  type FieldValues,
  type Path,
} from "react-hook-form";
import { cn } from "../../lib/utils";

interface FieldProps<T extends FieldValues> {
  name: Path<T>;
  label: string;
  description?: string;
  className?: string;
}

const controlClass =
  "mt-1.5 min-h-10 w-full rounded-md border border-[#b9c5d1] bg-white px-3 text-[15px] text-[#14213d] shadow-none placeholder:text-[#8490a3] focus:border-[#2764d7] focus:outline-none disabled:bg-[#eaf0f5]";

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
  return (
    <div className={className}>
      <Label.Root
        htmlFor={name}
        className="text-sm font-semibold text-[#263552]"
      >
        {label}
      </Label.Root>
      <input
        id={name}
        type={type}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={description || error ? name + "-help" : undefined}
        className={cn(controlClass, error && "border-[#b23b3b]")}
        {...register(name)}
      />
      {(description || error) && (
        <p
          id={name + "-help"}
          className={cn(
            "mt-1 text-xs text-[#66748c]",
            error && "text-[#9b3030]",
          )}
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
      <Label.Root
        htmlFor={name}
        className="text-sm font-semibold text-[#263552]"
      >
        {label}
      </Label.Root>
      <textarea
        id={name}
        rows={3}
        aria-invalid={Boolean(error)}
        className={cn(
          controlClass,
          "resize-y py-2",
          error && "border-[#b23b3b]",
        )}
        {...register(name)}
      />
      {(description || error) && (
        <p
          className={cn(
            "mt-1 text-xs text-[#66748c]",
            error && "text-[#9b3030]",
          )}
        >
          {String(error ?? description)}
        </p>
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
    register,
    formState: { errors },
  } = useFormContext<T>();
  const error = errors[name]?.message;
  return (
    <div className={className}>
      <Label.Root
        htmlFor={name}
        className="text-sm font-semibold text-[#263552]"
      >
        {label}
      </Label.Root>
      <select
        id={name}
        className={cn(controlClass, error && "border-[#b23b3b]")}
        {...register(name)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {(description || error) && (
        <p
          className={cn(
            "mt-1 text-xs text-[#66748c]",
            error && "text-[#9b3030]",
          )}
        >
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
        <div className="flex items-start justify-between gap-4 rounded-md border border-[#d9e0e8] p-3">
          <div>
            <Label.Root className="text-sm font-semibold text-[#263552]">
              {label}
            </Label.Root>
            {description && (
              <p className="mt-0.5 text-xs text-[#66748c]">{description}</p>
            )}
          </div>
          <Switch.Root
            checked={Boolean(field.value)}
            onCheckedChange={field.onChange}
            className="relative h-6 w-11 rounded-full bg-[#b9c5d1] data-[state=checked]:bg-[#2764d7]"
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
  const { control } = useFormContext<T>();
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
            <legend className="text-sm font-semibold text-[#263552]">
              {label}
            </legend>
            {description && (
              <p className="mt-0.5 text-xs text-[#66748c]">{description}</p>
            )}
            <div className="mt-2 max-h-60 divide-y divide-[#d9e0e8] overflow-y-auto rounded-md border border-[#d9e0e8]">
              {options.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-start gap-3 p-3 hover:bg-[#f4f7fa]"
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
                    className="mt-0.5 size-4 accent-[#2764d7]"
                  />
                  <span>
                    <span className="block text-sm font-semibold">
                      {option.label}
                    </span>
                    {option.description && (
                      <span className="block text-xs text-[#66748c]">
                        {option.description}
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </div>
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
      className="rounded-md border border-[#d7b1b1] bg-[#fbeeee] p-3 text-sm text-[#8d3434]"
    >
      {message}
    </div>
  );
}
