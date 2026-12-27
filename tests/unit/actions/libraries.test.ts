import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/lib/permissions";
import { requirePermission, requireSuperAdmin } from "@/lib/session";
import {
  applyImportAction,
  createLibraryAction,
  deleteCriterionAction,
  deleteLibraryAction,
  previewImportAction,
  saveCriterionAction,
  updateLibraryAction,
} from "@/server/actions/libraries";
import { applyImport, planImport } from "@/server/import";
import { formData, orgContext } from "../helpers/fixtures";
import { expectRedirect } from "../helpers/navigation";
import { prismaMock } from "../helpers/prisma-mock";

vi.mock("@/lib/session", () => ({ requirePermission: vi.fn(), requireSuperAdmin: vi.fn() }));
vi.mock("@/server/import", () => ({ applyImport: vi.fn(), planImport: vi.fn() }));

const ctx = orgContext("ADMIN");
const ok = { ok: true, data: undefined };
const own = { id: "l1", organizationId: "org1" };
const global = { id: "l0", organizationId: null };

beforeEach(() => {
  vi.mocked(requirePermission).mockResolvedValue(ctx);
  vi.mocked(requireSuperAdmin).mockResolvedValue({ ...ctx.user, isSuperAdmin: true });
});

describe("createLibraryAction", () => {
  it("creates an organization library, reusing or creating its tags", async () => {
    prismaMock.tag.findFirst.mockImplementation(async ({ where }) =>
      where.slug === "web" ? { id: "t1" } : null,
    );
    prismaMock.tag.create.mockResolvedValue({ id: "t2" });
    await expectRedirect(
      createLibraryAction(null, formData({ scope: "org", name: "RGAA 4", tags: "Web, A11y" })),
      "/libraries/rgaa-4",
    );
    expect(requirePermission).toHaveBeenCalledWith("library:manage");
    expect(prismaMock.tag.create).toHaveBeenCalledExactlyOnceWith({
      data: { organizationId: "org1", name: "A11y", slug: "a11y" },
    });
    expect(prismaMock.auditLibrary.create).toHaveBeenCalledWith({
      data: {
        organizationId: "org1",
        name: "RGAA 4",
        slug: "rgaa-4",
        description: "",
        tags: { connect: [{ id: "t1" }, { id: "t2" }] },
      },
    });
  });

  it("creates a global library for super-admins only", async () => {
    const form = () => formData({ scope: "global", name: "OWASP" });
    await expectRedirect(createLibraryAction(null, form()), "/admin/libraries/owasp");
    expect(prismaMock.auditLibrary.create.mock.lastCall![0].data.organizationId).toBeNull();
    expect(requirePermission).not.toHaveBeenCalled();
    prismaMock.auditLibrary.create.mockClear();
    vi.mocked(requireSuperAdmin).mockRejectedValue(new ForbiddenError());
    expect(await createLibraryAction(null, form())).toMatchObject({ error: "forbidden" });
    expect(prismaMock.auditLibrary.create).not.toHaveBeenCalled();
  });

  it("refuses a name already used", async () => {
    prismaMock.auditLibrary.findFirst.mockResolvedValue(own);
    expect(await createLibraryAction(null, formData({ name: "RGAA" }))).toMatchObject({
      error: "conflict",
      fieldErrors: { name: ["name_taken"] },
    });
  });
});

describe("updateLibraryAction", () => {
  it("updates an own library", async () => {
    prismaMock.auditLibrary.findUnique.mockResolvedValue(own);
    expect(await updateLibraryAction(null, formData({ id: "l1", name: "New" }))).toEqual(ok);
    expect(prismaMock.auditLibrary.update).toHaveBeenCalledWith({
      where: { id: "l1" },
      data: { name: "New", description: "", tags: { set: [] } },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/libraries", "layout");
  });

  it("requires a super-admin for a global library", async () => {
    prismaMock.auditLibrary.findUnique.mockResolvedValue(global);
    expect(await updateLibraryAction(null, formData({ id: "l0", name: "New" }))).toEqual(ok);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/libraries", "layout");
    vi.mocked(requireSuperAdmin).mockRejectedValue(new ForbiddenError());
    expect(await updateLibraryAction(null, formData({ id: "l0", name: "New" }))).toMatchObject({
      error: "forbidden",
    });
    expect(prismaMock.auditLibrary.update).toHaveBeenCalledOnce();
  });

  it("refuses unknown libraries, other organizations and duplicate names", async () => {
    expect(await updateLibraryAction(null, formData({ name: "X" }))).toMatchObject({
      error: "not_found",
    });
    prismaMock.auditLibrary.findUnique.mockResolvedValue({ id: "l2", organizationId: "org2" });
    expect(await updateLibraryAction(null, formData({ id: "l2", name: "X" }))).toMatchObject({
      error: "not_found",
    });
    prismaMock.auditLibrary.findUnique.mockResolvedValue(own);
    prismaMock.auditLibrary.findFirst.mockResolvedValue({ id: "l3" });
    expect(await updateLibraryAction(null, formData({ id: "l1", name: "X" }))).toMatchObject({
      error: "conflict",
    });
    expect(prismaMock.auditLibrary.update).not.toHaveBeenCalled();
  });
});

describe("deleteLibraryAction", () => {
  it("deletes an unused library", async () => {
    prismaMock.auditLibrary.findUnique.mockResolvedValue(own);
    prismaMock.projectAudit.count.mockResolvedValue(0);
    await expectRedirect(deleteLibraryAction("l1"), "/libraries");
    expect(prismaMock.auditLibrary.delete).toHaveBeenCalledWith({ where: { id: "l1" } });
  });

  it("keeps a library used by audits", async () => {
    prismaMock.auditLibrary.findUnique.mockResolvedValue(own);
    prismaMock.projectAudit.count.mockResolvedValue(2);
    expect(await deleteLibraryAction("l1")).toMatchObject({ error: "library_in_use" });
    expect(prismaMock.auditLibrary.delete).not.toHaveBeenCalled();
  });
});

describe("saveCriterionAction", () => {
  const values = { libraryId: "l1", publicId: "1.1", name: "Alt text", description: "D" };

  beforeEach(() => {
    prismaMock.auditLibrary.findUnique.mockResolvedValue(own);
    prismaMock.criterion.create.mockResolvedValue({ id: "c1" });
  });

  it("adds the criterion to the active audits of the library", async () => {
    prismaMock.projectAudit.findMany.mockResolvedValue([{ id: "a1" }, { id: "a2" }]);
    expect(await saveCriterionAction(null, formData(values))).toEqual(ok);
    expect(prismaMock.criterion.create).toHaveBeenCalledWith({
      data: { ...values, tags: { connect: [] } },
    });
    expect(prismaMock.projectAudit.findMany.mock.lastCall![0].where).toEqual({
      libraryId: "l1",
      status: "ACTIVE",
    });
    expect(prismaMock.projectAuditCriterion.createMany).toHaveBeenCalledWith({
      data: [
        { auditId: "a1", criterionId: "c1" },
        { auditId: "a2", criterionId: "c1" },
      ],
      skipDuplicates: true,
    });
  });

  it("creates the criterion alone when there is no active audit", async () => {
    prismaMock.projectAudit.findMany.mockResolvedValue([]);
    expect(await saveCriterionAction(null, formData(values))).toEqual(ok);
    expect(prismaMock.projectAuditCriterion.createMany).not.toHaveBeenCalled();
  });

  it("updates a criterion of the library", async () => {
    prismaMock.criterion.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "c1" });
    expect(await saveCriterionAction(null, formData({ ...values, id: "c1" }))).toEqual(ok);
    expect(prismaMock.criterion.findFirst).toHaveBeenLastCalledWith({
      where: { id: "c1", libraryId: "l1" },
    });
    expect(prismaMock.criterion.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { publicId: "1.1", name: "Alt text", description: "D", tags: { set: [] } },
    });
  });

  it("refuses duplicate ids, foreign criteria and unknown libraries", async () => {
    prismaMock.criterion.findFirst.mockResolvedValueOnce({ id: "c2" });
    expect(await saveCriterionAction(null, formData(values))).toMatchObject({
      error: "conflict",
      fieldErrors: { publicId: ["duplicate"] },
    });
    expect(await saveCriterionAction(null, formData({ ...values, id: "c9" }))).toMatchObject({
      error: "not_found",
    });
    prismaMock.auditLibrary.findUnique.mockResolvedValue(null);
    expect(await saveCriterionAction(null, formData({}))).toMatchObject({ error: "not_found" });
  });
});

describe("deleteCriterionAction", () => {
  it("deletes a criterion of an editable library", async () => {
    prismaMock.criterion.findUnique.mockResolvedValue({ id: "c1", libraryId: "l1" });
    prismaMock.auditLibrary.findUnique.mockResolvedValue(own);
    expect(await deleteCriterionAction("c1")).toEqual(ok);
    expect(prismaMock.criterion.delete).toHaveBeenCalledWith({ where: { id: "c1" } });
  });

  it("refuses unknown criteria and libraries of another organization", async () => {
    expect(await deleteCriterionAction("c9")).toMatchObject({ error: "not_found" });
    prismaMock.criterion.findUnique.mockResolvedValue({ id: "c2", libraryId: "l2" });
    prismaMock.auditLibrary.findUnique.mockResolvedValue({ id: "l2", organizationId: "org2" });
    expect(await deleteCriterionAction("c2")).toMatchObject({ error: "not_found" });
    expect(prismaMock.criterion.delete).not.toHaveBeenCalled();
  });
});

describe("import actions", () => {
  const csv = (content = "public_id,name\n1,One\n", name = "criteria.csv") =>
    new File([content], name);
  const plan = { libraries: [], errors: [], totalRows: 1 };
  const validation = expect.objectContaining({
    criteria: [expect.objectContaining({ publicId: "1", name: "One" })],
  });
  const orgScope = { kind: "org", organizationId: "org1" };

  it.each([
    [
      { mode: "existing", libraryId: "l1" },
      { mode: "existing", libraryId: "l1" },
    ],
    [{ mode: "existing" }, { mode: "existing", libraryId: "" }],
    [
      { mode: "new", newLibraryName: "Lib" },
      { mode: "new", name: "Lib" },
    ],
    [{ mode: "new" }, { mode: "new", name: "" }],
    [{}, { mode: "file" }],
  ])("previews with the target %o", async (fields, target) => {
    vi.mocked(planImport).mockResolvedValue(plan);
    const form = formData({ file: csv(), ...(fields as Record<string, string>) });
    expect(await previewImportAction(form)).toEqual({ ok: true, data: plan });
    expect(requirePermission).toHaveBeenCalledWith("library:import");
    expect(planImport).toHaveBeenCalledWith(orgScope, target, validation);
    expect(applyImport).not.toHaveBeenCalled();
  });

  it("applies a valid import", async () => {
    const summary = { libraries: [], created: 1, updated: 0 };
    vi.mocked(planImport).mockResolvedValue(plan);
    vi.mocked(applyImport).mockResolvedValue(summary);
    expect(await applyImportAction(formData({ scope: "global", file: csv() }))).toEqual({
      ok: true,
      data: { ...summary, basePath: "/admin/libraries" },
    });
    expect(requireSuperAdmin).toHaveBeenCalled();
    expect(applyImport).toHaveBeenCalledWith({ kind: "global" }, { mode: "file" }, validation);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/libraries", "layout");
  });

  it("does not apply a plan that has errors", async () => {
    vi.mocked(planImport).mockResolvedValue({
      ...plan,
      errors: [{ line: 2, field: "name", code: "required" }],
    });
    expect(await applyImportAction(formData({ file: csv() }))).toMatchObject({
      error: "import_has_errors",
    });
    expect(applyImport).not.toHaveBeenCalled();
  });

  it("checks the file", async () => {
    const fileError = async (file?: File) =>
      previewImportAction(formData(file ? { file } : {})).then((r) => !r.ok && r.fieldErrors?.file);
    expect(await fileError()).toEqual(["required"]);
    expect(await fileError(csv(""))).toEqual(["required"]);
    expect(await fileError(csv("x".repeat(5 * 1024 * 1024 + 1)))).toEqual(["file_too_large"]);
    expect(await fileError(csv("x", "criteria.pdf"))).toEqual(["unsupported_format"]);
    expect(planImport).not.toHaveBeenCalled();
  });

  it("does not hide unexpected read errors", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const file = csv();
    vi.spyOn(File.prototype, "arrayBuffer").mockRejectedValueOnce(new Error("disk"));
    expect(await previewImportAction(formData({ file }))).toMatchObject({ error: "unexpected" });
    expect(log).toHaveBeenCalled();
  });
});
