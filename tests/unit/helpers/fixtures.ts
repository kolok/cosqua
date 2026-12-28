import type { OrgContext } from "@/lib/session";
import type { Role } from "@/generated/prisma/enums";

/** The current time for next-intl, so that relative dates never depend on the clock. */
export const NOW = new Date("2026-03-01T00:00:00Z");

/** Session context of a member of organization "org1", as returned by requirePermission(). */
export function orgContext(role: Role = "ADMIN", user: Partial<OrgContext["user"]> = {}) {
  return {
    user: {
      id: "user1",
      email: "ada@example.test",
      name: "Ada",
      image: null,
      isSuperAdmin: false,
      locale: null,
      ...user,
    },
    role,
    organization: { id: "org1", name: "Org One", slug: "org-one", description: "Desc" },
    organizations: [{ id: "org1", name: "Org One", slug: "org-one", role, isDefault: true }],
  } satisfies OrgContext;
}

export function formData(values: Record<string, string | File>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
