import { z } from "zod";

export const userSchema = z.object({
  firstName: z.string().min(2, "Enter a first name"),
  lastName: z.string().min(2, "Enter a last name"),
  email: z.email("Enter a valid email"),
  status: z.enum(["active", "disabled"]),
  roleIds: z.array(z.string()).min(1, "Assign at least one role"),
});

export const createUserSchema = z.object({
  firstName: z.string().min(2, "Enter a first name"),
  lastName: z.string().min(2, "Enter a last name"),
  email: z.email("Enter a valid email"),
  status: z.literal("active"),
  roleIds: z.array(z.string()).min(1, "Assign at least one role"),
});

export type UserForm = z.infer<typeof userSchema>;
