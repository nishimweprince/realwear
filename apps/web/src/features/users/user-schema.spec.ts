import { describe, expect, it } from "vitest";
import { createUserSchema } from "./user-schema";

const valid = {
  firstName: "Alex",
  lastName: "Rivera",
  email: "alex@example.test",
  status: "active" as const,
  roleIds: ["57081c46-f7c1-4de3-9f63-7ac3df107011"],
};

describe("createUserSchema", () => {
  it("allows an invitation with an initial role and no password", () => {
    expect(createUserSchema.safeParse(valid).success).toBe(true);
  });

  it("requires at least one initial role", () => {
    const result = createUserSchema.safeParse({ ...valid, roleIds: [] });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["roleIds"]);
    }
  });
});
