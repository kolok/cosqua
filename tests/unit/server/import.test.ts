import { beforeEach, describe, expect, it } from "vitest";
import type { ParsedCriterion, ValidationResult } from "@/lib/import/validate";
import { applyImport, planImport } from "@/server/import";
import { prismaMock } from "../helpers/prisma-mock";

const org = { kind: "org", organizationId: "org1" } as const;
const existingTarget = { mode: "existing", libraryId: "l1" } as const;

const row = (publicId: string, extra: Partial<ParsedCriterion> = {}): ParsedCriterion => ({
  line: 2,
  publicId,
  name: `Name ${publicId}`,
  description: "",
  tags: [],
  library: null,
  ...extra,
});
const valid = (...criteria: ParsedCriterion[]): ValidationResult => ({
  criteria,
  errors: [],
  libraries: [],
});
const stored = (publicId: string, extra: object = {}) => ({
  id: `c-${publicId}`,
  publicId,
  name: `Name ${publicId}`,
  description: "",
  tags: [],
  ...extra,
});

beforeEach(() => {
  prismaMock.criterion.findMany.mockResolvedValue([]);
  prismaMock.projectAudit.findMany.mockResolvedValue([]);
  prismaMock.criterion.create.mockImplementation(async ({ data }) => ({
    id: `c-${data.publicId}`,
  }));
});

describe("planImport", () => {
  it("counts creations, updates and unchanged criteria of an existing library", async () => {
    prismaMock.auditLibrary.findFirst.mockResolvedValue({ id: "l1", name: "RGAA" });
    prismaMock.criterion.findMany.mockResolvedValue([
      stored("same", { tags: [{ name: "B" }, { name: "Été" }] }),
      stored("name", { name: "Old" }),
      stored("desc", { description: "Old" }),
      stored("tags", { tags: [{ name: "old" }] }),
    ]);
    const error = { line: 9, field: "name", code: "required" };
    const plan = await planImport(org, existingTarget, {
      ...valid(
        row("same", { tags: ["ete", "b"] }),
        row("name"),
        row("desc"),
        row("tags"),
        row("new"),
      ),
      errors: [error],
    });
    expect(prismaMock.auditLibrary.findFirst.mock.lastCall![0].where).toEqual({
      id: "l1",
      organizationId: "org1",
    });
    expect(plan).toEqual({
      libraries: [
        {
          key: "l1",
          name: "RGAA",
          libraryId: "l1",
          isNew: false,
          toCreate: 1,
          toUpdate: 3,
          unchanged: 1,
        },
      ],
      errors: [error],
      totalRows: 6,
    });
  });

  it("does not find a library outside the scope", async () => {
    await expect(planImport({ kind: "global" }, existingTarget, valid())).rejects.toMatchObject({
      code: "not_found",
    });
    expect(prismaMock.auditLibrary.findFirst.mock.lastCall![0].where.organizationId).toBeNull();
  });

  it("plans a new library, whose name must be given and free", async () => {
    const plan = await planImport(org, { mode: "new", name: " Lib " }, valid(row("1")));
    expect(plan.libraries).toEqual([
      expect.objectContaining({ name: "Lib", libraryId: null, isNew: true, toCreate: 1 }),
    ]);
    await expect(planImport(org, { mode: "new", name: " " }, valid())).rejects.toMatchObject({
      fieldErrors: { newLibraryName: ["required"] },
    });
    prismaMock.auditLibrary.findFirst.mockResolvedValue({ id: "l1", name: "Lib" });
    await expect(planImport(org, { mode: "new", name: "Lib" }, valid())).rejects.toMatchObject({
      fieldErrors: { newLibraryName: ["name_taken"] },
    });
  });

  it("groups the rows by library in file mode", async () => {
    prismaMock.auditLibrary.findFirst.mockImplementation(async ({ where }) =>
      where.OR[0].slug === "rgaa" ? { id: "l1", name: "RGAA" } : null,
    );
    const plan = await planImport(
      org,
      { mode: "file" },
      valid(
        row("1", { library: "RGAA" }),
        row("2", { library: "Other" }),
        row("3", { library: "rgaa" }),
        row("4", { line: 5 }),
      ),
    );
    expect(plan.libraries).toMatchObject([
      { key: "rgaa", name: "RGAA", libraryId: "l1", isNew: false, toCreate: 2 },
      { key: "other", name: "Other", libraryId: null, isNew: true, toCreate: 1 },
    ]);
    expect(plan.errors).toEqual([{ line: 5, field: "audit_library", code: "library_required" }]);
  });
});

describe("applyImport", () => {
  it("creates a library with a free slug, and each tag once", async () => {
    // The name is free, but the slug is taken by a library with another name.
    prismaMock.auditLibrary.findFirst.mockImplementation(async ({ where }) =>
      where.slug === "lib" ? { id: "l9" } : null,
    );
    prismaMock.auditLibrary.create.mockImplementation(async ({ data }) => ({ id: "l2", ...data }));
    prismaMock.tag.findFirst.mockImplementation(async ({ where }) =>
      where.slug === "known" ? { id: "t1" } : null,
    );
    prismaMock.tag.create.mockResolvedValue({ id: "t2" });

    const summary = await applyImport(
      org,
      { mode: "new", name: "Lib" },
      valid(row("1", { tags: ["Known", "New"] }), row("2", { tags: ["new"] })),
    );
    expect(summary).toEqual({
      libraries: [{ id: "l2", name: "Lib", slug: "lib-2" }],
      created: 2,
      updated: 0,
    });
    expect(prismaMock.tag.create).toHaveBeenCalledExactlyOnceWith({
      data: { organizationId: "org1", name: "New", slug: "new" },
      select: { id: true },
    });
    expect(prismaMock.criterion.create.mock.calls.map(([arg]) => arg.data.tags)).toEqual([
      { connect: [{ id: "t1" }, { id: "t2" }] },
      { connect: [{ id: "t2" }] },
    ]);
    expect(prismaMock.projectAuditCriterion.createMany).not.toHaveBeenCalled();
  });

  it("updates what changed and adds new criteria to the active audits", async () => {
    const library = { id: "l1", name: "RGAA", slug: "rgaa" };
    prismaMock.auditLibrary.findFirst.mockResolvedValue(library);
    prismaMock.auditLibrary.findUniqueOrThrow.mockResolvedValue(library);
    prismaMock.criterion.findMany.mockResolvedValue([
      stored("same"),
      stored("changed", { name: "Old" }),
    ]);
    prismaMock.projectAudit.findMany.mockResolvedValue([{ id: "a1" }]);

    const summary = await applyImport(
      org,
      existingTarget,
      valid(row("same"), row("changed"), row("new")),
    );
    expect(summary).toEqual({ libraries: [library], created: 1, updated: 1 });
    expect(prismaMock.auditLibrary.create).not.toHaveBeenCalled();
    expect(prismaMock.criterion.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: "c-changed" },
      data: { name: "Name changed", description: "", tags: { set: [] } },
    });
    expect(prismaMock.projectAuditCriterion.createMany).toHaveBeenCalledExactlyOnceWith({
      data: [{ auditId: "a1", criterionId: "c-new" }],
      skipDuplicates: true,
    });
  });
});
