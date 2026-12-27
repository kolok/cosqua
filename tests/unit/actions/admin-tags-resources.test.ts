import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { requirePermission, requireSuperAdmin } from "@/lib/session";
import { setSuperAdminAction } from "@/server/actions/admin";
import { deleteResourceAction, saveResourceAction } from "@/server/actions/resources";
import { deleteTagAction, saveTagAction } from "@/server/actions/tags";
import { formData, orgContext } from "../helpers/fixtures";
import { prismaMock } from "../helpers/prisma-mock";

vi.mock("@/lib/session", () => ({ requirePermission: vi.fn(), requireSuperAdmin: vi.fn() }));

const ctx = orgContext("ADMIN");
const ok = { ok: true, data: undefined };

beforeEach(() => {
  vi.mocked(requirePermission).mockResolvedValue(ctx);
  vi.mocked(requireSuperAdmin).mockResolvedValue({ ...ctx.user, isSuperAdmin: true });
});

describe("setSuperAdminAction", () => {
  it("changes the flag of another user", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "user2" });
    expect(await setSuperAdminAction("user2", true)).toEqual(ok);
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "user2" },
      data: { isSuperAdmin: true },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/users");
  });

  it("prevents super-admins from demoting themselves", async () => {
    expect(await setSuperAdminAction("user1", false)).toMatchObject({
      error: "cannot_demote_self",
    });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("reports an unknown user", async () => {
    expect(await setSuperAdminAction("nobody", true)).toMatchObject({ error: "not_found" });
  });

  it("is reserved to super-admins", async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValue(new ForbiddenError());
    expect(await setSuperAdminAction("user2", true)).toMatchObject({ error: "forbidden" });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });
});

describe("saveTagAction", () => {
  it("creates a tag in the organization", async () => {
    expect(await saveTagAction(null, formData({ name: " Sécurité " }))).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("tag:manage");
    expect(prismaMock.tag.create).toHaveBeenCalledWith({
      data: { organizationId: "org1", name: "Sécurité", slug: "securite" },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/settings/tags");
  });

  it("renames a tag, ignoring itself when looking for a clash", async () => {
    prismaMock.tag.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "t1" });
    expect(await saveTagAction(null, formData({ id: "t1", name: "New" }))).toEqual(ok);
    expect(prismaMock.tag.findFirst.mock.calls).toEqual([
      [{ where: { organizationId: "org1", slug: "new", NOT: { id: "t1" } } }],
      [{ where: { id: "t1", organizationId: "org1" } }],
    ]);
    expect(prismaMock.tag.update).toHaveBeenCalledWith({
      where: { id: "t1" },
      data: { name: "New", slug: "new" },
    });
  });

  it("refuses a duplicate, an empty name and a tag of another organization", async () => {
    prismaMock.tag.findFirst.mockResolvedValueOnce({ id: "t2" });
    expect(await saveTagAction(null, formData({ name: "Dup" }))).toMatchObject({
      error: "conflict",
      fieldErrors: { name: ["name_taken"] },
    });
    expect(await saveTagAction(null, formData({}))).toMatchObject({ error: "validation" });
    expect(await saveTagAction(null, formData({ id: "foreign", name: "X" }))).toMatchObject({
      error: "not_found",
    });
    expect(prismaMock.tag.create).not.toHaveBeenCalled();
    expect(prismaMock.tag.update).not.toHaveBeenCalled();
  });
});

describe("deleteTagAction", () => {
  it("deletes a tag of the organization only", async () => {
    expect(await deleteTagAction("t1")).toMatchObject({ error: "not_found" });
    expect(prismaMock.tag.delete).not.toHaveBeenCalled();
    prismaMock.tag.findFirst.mockResolvedValue({ id: "t1" });
    expect(await deleteTagAction("t1")).toEqual(ok);
    expect(prismaMock.tag.findFirst).toHaveBeenLastCalledWith({
      where: { id: "t1", organizationId: "org1" },
    });
    expect(prismaMock.tag.delete).toHaveBeenCalledWith({ where: { id: "t1" } });
  });
});

describe("saveResourceAction", () => {
  const values = {
    projectId: "p1",
    name: "Repo",
    type: "FRONTEND_CODE",
    url: "https://example.test/repo",
    description: "Code",
  };
  const data = {
    name: "Repo",
    type: "FRONTEND_CODE",
    url: "https://example.test/repo",
    description: "Code",
  };

  beforeEach(() => {
    prismaMock.project.findFirst.mockResolvedValue({ id: "p1", slug: "site" });
  });

  it("creates a resource", async () => {
    expect(await saveResourceAction(null, formData(values))).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("resource:create");
    expect(prismaMock.resource.create).toHaveBeenCalledWith({ data: { ...data, projectId: "p1" } });
    expect(revalidatePath).toHaveBeenCalledWith("/projects/site");
  });

  it("updates a resource", async () => {
    prismaMock.resource.findFirst.mockResolvedValue({ id: "r1" });
    expect(await saveResourceAction(null, formData({ ...values, id: "r1" }))).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("resource:update");
    expect(prismaMock.resource.update).toHaveBeenCalledWith({ where: { id: "r1" }, data });
  });

  it("validates the type and the URL", async () => {
    expect(
      await saveResourceAction(null, formData({ ...values, type: "X", url: "ftp://x" })),
    ).toEqual({
      ok: false,
      error: "validation",
      fieldErrors: { type: ["required"], url: ["invalid_url"] },
    });
  });

  it("does not find the project of another organization", async () => {
    prismaMock.project.findFirst.mockResolvedValue(null);
    expect(await saveResourceAction(null, formData({ name: "x" }))).toMatchObject({
      error: "not_found",
    });
    expect(prismaMock.resource.create).not.toHaveBeenCalled();
  });
});

describe("deleteResourceAction", () => {
  it("deletes a resource of the organization only", async () => {
    expect(await deleteResourceAction("r1")).toMatchObject({ error: "not_found" });
    prismaMock.resource.findFirst.mockResolvedValue({ id: "r1" });
    expect(await deleteResourceAction("r1")).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("resource:delete");
    expect(prismaMock.resource.delete).toHaveBeenCalledExactlyOnceWith({ where: { id: "r1" } });
    expect(revalidatePath).toHaveBeenCalledWith("/projects", "layout");
  });
});
