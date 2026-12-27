import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { getCurrentUser, requirePermission, requireUser } from "@/lib/session";
import {
  addMemberAction,
  changeMemberRoleAction,
  leaveOrganizationAction,
  removeMemberAction,
} from "@/server/actions/members";
import {
  createOrganizationAction,
  deleteOrganizationAction,
  setDefaultOrganizationAction,
  updateOrganizationAction,
} from "@/server/actions/organizations";
import { setLocaleAction, switchOrganizationAction } from "@/server/actions/preferences";
import { formData, orgContext } from "../helpers/fixtures";
import { expectRedirect } from "../helpers/navigation";
import { prismaMock } from "../helpers/prisma-mock";
import { cookieStore } from "../helpers/request";

vi.mock("@/lib/session", () => ({
  CURRENT_ORG_COOKIE: "cosqua_org",
  getCurrentUser: vi.fn(),
  requirePermission: vi.fn(),
  requireUser: vi.fn(),
}));

const ctx = orgContext("ADMIN");
const ok = { ok: true, data: undefined };
const orgCookie = expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" });

beforeEach(() => {
  vi.mocked(requirePermission).mockResolvedValue(ctx);
  vi.mocked(requireUser).mockResolvedValue(ctx.user);
  vi.mocked(getCurrentUser).mockResolvedValue(ctx.user);
});

describe("addMemberAction", () => {
  const form = () => formData({ email: "Bob@Example.test", role: "WRITER" });

  it.each([
    [0, true],
    [1, false],
  ])("adds a user having %i default organization (default: %s)", async (count, isDefault) => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "user2" });
    prismaMock.membership.count.mockResolvedValue(count);
    expect(await addMemberAction(null, form())).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("member:manage");
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { email: "bob@example.test" },
    });
    expect(prismaMock.membership.create).toHaveBeenCalledWith({
      data: { userId: "user2", organizationId: "org1", role: "WRITER", isDefault },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/settings/members");
  });

  it("refuses unknown users, existing members and invalid input", async () => {
    expect(await addMemberAction(null, form())).toMatchObject({ error: "user_not_found" });
    prismaMock.user.findUnique.mockResolvedValue({ id: "user2" });
    prismaMock.membership.findUnique.mockResolvedValue({ id: "m2" });
    expect(await addMemberAction(null, form())).toMatchObject({ error: "already_member" });
    expect(await addMemberAction(null, formData({ email: "x", role: "OWNER" }))).toMatchObject({
      error: "validation",
      fieldErrors: { email: ["invalid_email"] },
    });
    expect(prismaMock.membership.create).not.toHaveBeenCalled();
  });
});

describe("changing, removing and leaving", () => {
  const admin = { id: "m1", role: "ADMIN" };
  const lastAdmin = () => prismaMock.membership.findMany.mockResolvedValue([{ id: "m1" }]);
  const twoAdmins = () =>
    prismaMock.membership.findMany.mockResolvedValue([{ id: "m1" }, { id: "m2" }]);

  it("changes a role, scoped to the organization", async () => {
    prismaMock.membership.findFirst.mockResolvedValue(admin);
    twoAdmins();
    expect(await changeMemberRoleAction("m1", "READER")).toEqual(ok);
    expect(prismaMock.membership.findFirst).toHaveBeenCalledWith({
      where: { id: "m1", organizationId: "org1" },
    });
    expect(prismaMock.membership.update).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { role: "READER" },
    });
  });

  it("promotes without looking for the other admins", async () => {
    prismaMock.membership.findFirst.mockResolvedValue({ id: "m3", role: "READER" });
    expect(await changeMemberRoleAction("m3", "ADMIN")).toEqual(ok);
    expect(prismaMock.membership.findMany).not.toHaveBeenCalled();
  });

  it("removes a member", async () => {
    prismaMock.membership.findFirst.mockResolvedValue({ id: "m3", role: "READER" });
    expect(await removeMemberAction("m3")).toEqual(ok);
    expect(prismaMock.membership.delete).toHaveBeenCalledWith({ where: { id: "m3" } });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("lets a member leave", async () => {
    prismaMock.membership.findUniqueOrThrow.mockResolvedValue(admin);
    twoAdmins();
    expect(await leaveOrganizationAction()).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("org:view");
    expect(prismaMock.membership.delete).toHaveBeenCalledWith({ where: { id: "m1" } });
  });

  it("always keeps an admin", async () => {
    prismaMock.membership.findFirst.mockResolvedValue(admin);
    prismaMock.membership.findUniqueOrThrow.mockResolvedValue(admin);
    lastAdmin();
    for (const attempt of [
      () => changeMemberRoleAction("m1", "WRITER"),
      () => removeMemberAction("m1"),
      () => leaveOrganizationAction(),
    ]) {
      expect(await attempt()).toMatchObject({ error: "last_admin" });
    }
    expect(prismaMock.membership.update).not.toHaveBeenCalled();
    expect(prismaMock.membership.delete).not.toHaveBeenCalled();
  });

  it("does not find members of another organization, and refuses unknown roles", async () => {
    expect(await changeMemberRoleAction("m9", "READER")).toMatchObject({ error: "not_found" });
    expect(await removeMemberAction("m9")).toMatchObject({ error: "not_found" });
    expect(await changeMemberRoleAction("m1", "OWNER")).toMatchObject({ error: "validation" });
  });
});

describe("createOrganizationAction", () => {
  it("creates the organization, its admin, and switches to it", async () => {
    prismaMock.organization.findUnique.mockImplementation(async ({ where }) =>
      where.slug === "acme" ? { id: "other" } : null,
    );
    prismaMock.membership.count.mockResolvedValue(0);
    prismaMock.organization.create.mockResolvedValue({ id: "org2" });
    await expectRedirect(createOrganizationAction(null, formData({ name: "Acme" })), "/dashboard");
    expect(prismaMock.organization.create).toHaveBeenCalledWith({
      data: {
        name: "Acme",
        slug: "acme-2",
        description: "",
        memberships: { create: { userId: "user1", role: "ADMIN", isDefault: true } },
      },
    });
    expect(cookieStore.set).toHaveBeenCalledWith("cosqua_org", "org2", orgCookie);
  });

  it("refuses a name already used", async () => {
    prismaMock.organization.findUnique.mockResolvedValue({ id: "other" });
    expect(await createOrganizationAction(null, formData({ name: "Acme" }))).toMatchObject({
      error: "conflict",
      fieldErrors: { name: ["name_taken"] },
    });
    expect(prismaMock.organization.create).not.toHaveBeenCalled();
  });
});

describe("updateOrganizationAction", () => {
  it("updates the current organization", async () => {
    const form = formData({ name: "Renamed", description: "D" });
    expect(await updateOrganizationAction(null, form)).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("org:update");
    expect(prismaMock.organization.update).toHaveBeenCalledWith({
      where: { id: "org1" },
      data: { name: "Renamed", description: "D" },
    });
  });

  it("refuses the name of another organization", async () => {
    prismaMock.organization.findFirst.mockResolvedValue({ id: "org2" });
    expect(await updateOrganizationAction(null, formData({ name: "Taken" }))).toMatchObject({
      error: "conflict",
    });
    expect(prismaMock.organization.update).not.toHaveBeenCalled();
  });
});

describe("deleteOrganizationAction", () => {
  it("deletes the current organization and forgets the cookie", async () => {
    await expectRedirect(deleteOrganizationAction(), "/dashboard");
    expect(requirePermission).toHaveBeenCalledWith("org:delete");
    expect(prismaMock.organization.delete).toHaveBeenCalledWith({ where: { id: "org1" } });
    expect(cookieStore.delete).toHaveBeenCalledWith("cosqua_org");
  });

  it("is refused without the permission", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new ForbiddenError("org:delete"));
    expect(await deleteOrganizationAction()).toMatchObject({ error: "forbidden" });
    expect(prismaMock.organization.delete).not.toHaveBeenCalled();
  });
});

describe("setDefaultOrganizationAction", () => {
  it("moves the default flag to the current organization", async () => {
    expect(await setDefaultOrganizationAction()).toEqual(ok);
    expect(prismaMock.membership.updateMany).toHaveBeenCalledWith({
      where: { userId: "user1", isDefault: true },
      data: { isDefault: false },
    });
    expect(prismaMock.membership.update).toHaveBeenCalledWith({
      where: { userId_organizationId: { userId: "user1", organizationId: "org1" } },
      data: { isDefault: true },
    });
  });
});

describe("setLocaleAction", () => {
  it("stores the locale in the cookie and on the user", async () => {
    await setLocaleAction("en");
    expect(cookieStore.set).toHaveBeenCalledWith("NEXT_LOCALE", "en", expect.anything());
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "user1" },
      data: { locale: "en" },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("only sets the cookie for visitors", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    await setLocaleAction("fr");
    expect(cookieStore.set).toHaveBeenCalled();
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("ignores unsupported locales", async () => {
    await setLocaleAction("de");
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
});

describe("switchOrganizationAction", () => {
  it("switches to an organization of the user", async () => {
    prismaMock.membership.findUnique.mockResolvedValue({ id: "m2" });
    expect(await switchOrganizationAction("org2")).toEqual(ok);
    expect(prismaMock.membership.findUnique).toHaveBeenCalledWith({
      where: { userId_organizationId: { userId: "user1", organizationId: "org2" } },
    });
    expect(cookieStore.set).toHaveBeenCalledWith("cosqua_org", "org2", orgCookie);
  });

  it("refuses other organizations and visitors", async () => {
    expect(await switchOrganizationAction("org9")).toMatchObject({ error: "forbidden" });
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    expect(await switchOrganizationAction("org2")).toMatchObject({ error: "forbidden" });
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
});
