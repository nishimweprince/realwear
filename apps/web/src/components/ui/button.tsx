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
          "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border font-normal transition-colors disabled:pointer-events-none disabled:opacity-45",
          size === "sm" && "h-8 px-3 text-[13px]",
          size === "md" && "h-9 px-3.5 text-[13px]",
          size === "icon" && "size-8",
          variant === "primary" &&
            "border-[#3f7ca6] bg-[#3f7ca6] text-white hover:border-[#346b92] hover:bg-[#346b92]",
          variant === "secondary" &&
            "border-[#c7d5de] bg-white text-[#173b57] hover:bg-[#eaf2f7]",
          variant === "quiet" &&
            "border-transparent bg-transparent text-[#435d70] hover:bg-[#eaf2f7] hover:text-[#173b57]",
          variant === "danger" &&
            "border-[#a54b4b] bg-[#a54b4b] text-white hover:border-[#8d3f3f] hover:bg-[#8d3f3f]",
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
