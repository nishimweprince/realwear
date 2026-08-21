import { describe, expect, it } from "vitest";
import { createUserSchema } from "./user-schema";

const valid = {
  firstName: "Alex",
  lastName: "Rivera",
  email: "alex@example.test",
  status: "invited" as const,
  temporaryPassword: "",
  roleIds: [],
};

describe("createUserSchema", () => {
  it("allows an invitation without a temporary password", () => {
    expect(createUserSchema.safeParse(valid).success).toBe(true);
  });

  it("requires a usable password for an active account", () => {
    const result = createUserSchema.safeParse({ ...valid, status: "active" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["temporaryPassword"]);
    }
  });
});
