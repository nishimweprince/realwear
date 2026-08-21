import { z } from "zod";

export const userSchema = z.object({
  firstName: z.string().min(2, "Enter a first name"),
  lastName: z.string().min(2, "Enter a last name"),
  email: z.email("Enter a valid email"),
  status: z.enum(["invited", "active", "disabled"]),
  temporaryPassword: z
    .string()
    .min(12, "Use at least 12 characters")
    .or(z.literal("")),
  roleIds: z.array(z.string()),
});

export const createUserSchema = userSchema.superRefine((values, context) => {
  if (values.status === "active" && !values.temporaryPassword) {
    context.addIssue({
      code: "custom",
      path: ["temporaryPassword"],
      message: "Set a temporary password for an active account",
    });
  }
});

export type UserForm = z.infer<typeof userSchema>;
