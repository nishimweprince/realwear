import { Slot } from "@radix-ui/react-slot";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "quiet" | "danger";
  size?: "sm" | "md" | "icon";
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      asChild = false,
      type = "button",
      ...props
    },
    ref,
  ) => {
    const Component = asChild ? Slot : "button";
    return (
      <Component
        ref={ref}
        type={asChild ? undefined : type}
        className={cn(
          "inline-flex shrink-0 items-center justify-center gap-2 rounded-md border font-semibold transition-colors disabled:pointer-events-none disabled:opacity-45",
          size === "sm" && "h-8 px-3 text-sm",
          size === "md" && "h-10 px-4 text-sm",
          size === "icon" && "size-9",
          variant === "primary" &&
            "border-[#2764d7] bg-[#2764d7] text-white hover:border-[#1f4fa9] hover:bg-[#1f4fa9]",
          variant === "secondary" &&
            "border-[#c9d4df] bg-white text-[#14213d] hover:bg-[#eaf0f5]",
          variant === "quiet" &&
            "border-transparent bg-transparent text-[#44526b] hover:bg-[#eaf0f5] hover:text-[#14213d]",
          variant === "danger" &&
            "border-[#b23b3b] bg-[#b23b3b] text-white hover:bg-[#8e2f2f]",
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
