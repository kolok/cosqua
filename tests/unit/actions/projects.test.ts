import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { requirePermission } from "@/lib/session";
import {
  createProjectAction,
  deleteProjectAction,
  updateProjectAction,
} from "@/server/actions/projects";
import { formData, orgContext } from "../helpers/fixtures";
import { expectRedirect } from "../helpers/navigation";
import { prismaMock } from "../helpers/prisma-mock";

vi.mock("@/lib/session", () => ({ requirePermission: vi.fn() }));

beforeEach(() => {
  vi.mocked(requirePermission).mockResolvedValue(orgContext("WRITER"));
});

const existing = { id: "p1", slug: "site", organizationId: "org1" };

describe("createProjectAction", () => {
  it("creates the project in the current organization with a free slug", async () => {
    prismaMock.project.findUnique.mockImplementation(async ({ where }) =>
      where.organizationId_slug?.slug === "mon-site" ? existing : null,
    );
    await expectRedirect(
      createProjectAction(null, formData({ name: " Mon site ", description: "Desc" })),
      "/projects/mon-site-2",
    );
    expect(requirePermission).toHaveBeenCalledWith("project:create");
    expect(prismaMock.project.create).toHaveBeenCalledWith({
      data: {
        name: "Mon site",
        description: "Desc",
        slug: "mon-site-2",
        organizationId: "org1",
      },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/projects");
  });

  it("refuses a name already used in the organization", async () => {
    prismaMock.project.findUnique.mockResolvedValue(existing);
    expect(await createProjectAction(null, formData({ name: "Site" }))).toEqual({
      ok: false,
      error: "conflict",
      fieldErrors: { name: ["name_taken"] },
    });
    expect(prismaMock.project.create).not.toHaveBeenCalled();
  });

  it("validates the name", async () => {
    expect(await createProjectAction(null, formData({ name: " " }))).toEqual({
      ok: false,
      error: "validation",
      fieldErrors: { name: ["required"] },
    });
  });

  it("is refused without the permission", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new ForbiddenError("project:create"));
    expect(await createProjectAction(null, formData({ name: "Site" }))).toMatchObject({
      error: "forbidden",
    });
    expect(prismaMock.project.create).not.toHaveBeenCalled();
  });
});

describe("updateProjectAction", () => {
  it("updates the project and keeps its slug", async () => {
    prismaMock.project.findFirst.mockResolvedValueOnce(existing).mockResolvedValueOnce(null);
    await expectRedirect(
      updateProjectAction(null, formData({ id: "p1", name: "Renamed", description: "" })),
      "/projects/site",
    );
    expect(requirePermission).toHaveBeenCalledWith("project:update");
    expect(prismaMock.project.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: "p1", organizationId: "org1" },
    });
    expect(prismaMock.project.update).toHaveBeenCalledWith({
      where: { id: "p1" },
      data: { name: "Renamed", description: "" },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/projects/site");
  });

  it("refuses the name of another project", async () => {
    prismaMock.project.findFirst.mockResolvedValue(existing);
    expect(await updateProjectAction(null, formData({ id: "p1", name: "Other" }))).toMatchObject({
      error: "conflict",
      fieldErrors: { name: ["name_taken"] },
    });
    expect(prismaMock.project.update).not.toHaveBeenCalled();
  });

  it("does not find a project of another organization", async () => {
    expect(await updateProjectAction(null, formData({ name: "X" }))).toMatchObject({
      error: "not_found",
    });
    expect(prismaMock.project.update).not.toHaveBeenCalled();
  });
});

describe("deleteProjectAction", () => {
  it("deletes the project and goes back to the list", async () => {
    prismaMock.project.findFirst.mockResolvedValue(existing);
    await expectRedirect(deleteProjectAction("p1"), "/projects");
    expect(requirePermission).toHaveBeenCalledWith("project:delete");
    expect(prismaMock.project.delete).toHaveBeenCalledWith({ where: { id: "p1" } });
    expect(revalidatePath).toHaveBeenCalledWith("/projects");
  });

  it("does not delete a project of another organization", async () => {
    expect(await deleteProjectAction("p1")).toMatchObject({ error: "not_found" });
    expect(prismaMock.project.delete).not.toHaveBeenCalled();
  });
});
