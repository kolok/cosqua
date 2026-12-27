import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { ForbiddenError } from "@/lib/permissions";
import {
  CURRENT_ORG_COOKIE,
  getCurrentUser,
  getOrgContext,
  requireOrgContext,
  requirePagePermission,
  requirePermission,
  requireSuperAdmin,
  requireUser,
} from "@/lib/session";
import { orgContext } from "../helpers/fixtures";
import { expectRedirect } from "../helpers/navigation";
import { prismaMock } from "../helpers/prisma-mock";
import { cookieStore } from "../helpers/request";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

const { user } = orgContext();
const session = (value: object | null) =>
  vi.mocked(auth as () => Promise<unknown>).mockResolvedValue(value);
const membership = (id: string, role: string, isDefault = false) => ({
  organizationId: id,
  role,
  isDefault,
  organization: { id, name: `Name ${id}`, slug: id, description: "D", createdAt: new Date() },
});

beforeEach(() => {
  session({ user: { id: "user1" } });
  prismaMock.user.findUnique.mockResolvedValue(user);
  prismaMock.membership.findMany.mockResolvedValue([
    membership("a", "READER"),
    membership("b", "WRITER", true),
  ]);
});

describe("current user", () => {
  it("loads the signed-in user without its password hash", async () => {
    expect(await getCurrentUser()).toBe(user);
    const query = prismaMock.user.findUnique.mock.lastCall![0];
    expect(query.where).toEqual({ id: "user1" });
    expect(query.select).not.toHaveProperty("passwordHash");
  });

  it("is null for visitors", async () => {
    for (const value of [null, {}, { user: {} }]) {
      session(value);
      expect(await getCurrentUser()).toBeNull();
    }
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
  });

  it("requireUser redirects visitors to the login page", async () => {
    expect(await requireUser()).toBe(user);
    session(null);
    await expectRedirect(requireUser(), "/login");
  });

  it("requireSuperAdmin refuses regular users", async () => {
    await expect(requireSuperAdmin()).rejects.toBeInstanceOf(ForbiddenError);
    prismaMock.user.findUnique.mockResolvedValue({ ...user, isSuperAdmin: true });
    expect(await requireSuperAdmin()).toMatchObject({ isSuperAdmin: true });
  });
});

describe("current organization", () => {
  const currentId = async () => (await getOrgContext())?.organization.id;

  it("is the one of the cookie, else the default, else the first", async () => {
    cookieStore.set(CURRENT_ORG_COOKIE, "a");
    expect(await currentId()).toBe("a");
    cookieStore.set(CURRENT_ORG_COOKIE, "not-a-member");
    expect(await currentId()).toBe("b");
    prismaMock.membership.findMany.mockResolvedValue([
      membership("a", "READER"),
      membership("c", "ADMIN"),
    ]);
    expect(await currentId()).toBe("a");
  });

  it("carries the role and the organizations of the user", async () => {
    expect(await getOrgContext()).toEqual({
      user,
      role: "WRITER",
      organization: { id: "b", name: "Name b", slug: "b", description: "D" },
      organizations: [
        { id: "a", name: "Name a", slug: "a", role: "READER", isDefault: false },
        { id: "b", name: "Name b", slug: "b", role: "WRITER", isDefault: true },
      ],
    });
  });

  it("is null for visitors and users without organization", async () => {
    prismaMock.membership.findMany.mockResolvedValue([]);
    expect(await getOrgContext()).toBeNull();
    session(null);
    expect(await getOrgContext()).toBeNull();
  });

  it("requireOrgContext redirects to login or onboarding", async () => {
    expect((await requireOrgContext()).role).toBe("WRITER");
    prismaMock.membership.findMany.mockResolvedValue([]);
    await expectRedirect(requireOrgContext(), "/onboarding");
    session(null);
    await expectRedirect(requireOrgContext(), "/login");
  });
});

describe("permission checks", () => {
  it("requirePermission throws unless the role grants the action", async () => {
    expect((await requirePermission("project:create")).role).toBe("WRITER");
    await expect(requirePermission("org:delete")).rejects.toMatchObject({ action: "org:delete" });
    session(null);
    await expect(requirePermission("project:view")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("requirePagePermission redirects to the 403 page", async () => {
    expect((await requirePagePermission("project:view")).role).toBe("WRITER");
    await expectRedirect(requirePagePermission("member:manage"), "/forbidden");
  });
});
