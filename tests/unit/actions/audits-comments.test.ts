import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requirePermission } from "@/lib/session";
import {
  createAuditAction,
  deleteAuditAction,
  setAuditStatusAction,
  setCriterionStatusAction,
} from "@/server/actions/audits";
import {
  addCommentAction,
  deleteCommentAction,
  updateCommentAction,
} from "@/server/actions/comments";
import { formData, orgContext } from "../helpers/fixtures";
import { expectRedirect } from "../helpers/navigation";
import { prismaMock } from "../helpers/prisma-mock";

vi.mock("@/lib/session", () => ({ requirePermission: vi.fn() }));

const ok = { ok: true, data: undefined };
const project = { id: "p1", slug: "site" };
const item = (status = "ACTIVE") => ({ id: "ac1", audit: { id: "a1", status, project } });
const criterionPath = "/projects/site/audits/a1/criteria/ac1";

beforeEach(() => {
  vi.mocked(requirePermission).mockResolvedValue(orgContext("WRITER"));
});

describe("createAuditAction", () => {
  const form = () => formData({ projectId: "p1", libraryId: "l1" });

  beforeEach(() => {
    prismaMock.project.findFirst.mockResolvedValue(project);
  });

  it("starts an audit with every criterion of an own or global library", async () => {
    prismaMock.auditLibrary.findFirst.mockResolvedValue({
      id: "l1",
      criteria: [{ id: "c1" }, { id: "c2" }],
    });
    prismaMock.projectAudit.create.mockResolvedValue({ id: "a1" });
    await expectRedirect(createAuditAction(null, form()), "/projects/site/audits/a1");
    expect(requirePermission).toHaveBeenCalledWith("audit:create");
    expect(prismaMock.auditLibrary.findFirst.mock.calls[0][0].where).toEqual({
      id: "l1",
      OR: [{ organizationId: "org1" }, { organizationId: null }],
    });
    expect(prismaMock.projectAudit.create).toHaveBeenCalledWith({
      data: {
        projectId: "p1",
        libraryId: "l1",
        criteria: { createMany: { data: [{ criterionId: "c1" }, { criterionId: "c2" }] } },
      },
    });
  });

  it("requires a known project and a usable, non-empty library", async () => {
    expect(await createAuditAction(null, formData({ projectId: "p1" }))).toMatchObject({
      error: "validation",
      fieldErrors: { libraryId: ["required"] },
    });
    expect(await createAuditAction(null, form())).toMatchObject({ error: "not_found" });
    prismaMock.auditLibrary.findFirst.mockResolvedValue({ id: "l1", criteria: [] });
    expect(await createAuditAction(null, form())).toMatchObject({ error: "library_empty" });
    prismaMock.project.findFirst.mockResolvedValue(null);
    expect(await createAuditAction(null, formData({}))).toMatchObject({ error: "not_found" });
    expect(prismaMock.projectAudit.create).not.toHaveBeenCalled();
  });
});

describe("setAuditStatusAction", () => {
  it("archives an audit of the organization", async () => {
    prismaMock.projectAudit.findFirst.mockResolvedValue({ id: "a1", project });
    expect(await setAuditStatusAction("a1", "ARCHIVED")).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("audit:update");
    expect(prismaMock.projectAudit.update).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: { status: "ARCHIVED" },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/projects/site", "layout");
  });

  it("refuses an unknown audit or status", async () => {
    expect(await setAuditStatusAction("a1", "ARCHIVED")).toMatchObject({ error: "not_found" });
    prismaMock.projectAudit.findFirst.mockResolvedValue({ id: "a1", project });
    expect(await setAuditStatusAction("a1", "X" as "ACTIVE")).toMatchObject({
      error: "validation",
    });
    expect(prismaMock.projectAudit.update).not.toHaveBeenCalled();
  });
});

describe("deleteAuditAction", () => {
  it("deletes the audit and goes back to the project", async () => {
    prismaMock.projectAudit.findFirst.mockResolvedValue({ id: "a1", project });
    await expectRedirect(deleteAuditAction("a1"), "/projects/site");
    expect(requirePermission).toHaveBeenCalledWith("audit:delete");
    expect(prismaMock.projectAudit.delete).toHaveBeenCalledWith({ where: { id: "a1" } });
    expect(revalidatePath).toHaveBeenCalledWith("/projects/site");
  });

  it("does not delete an audit of another organization", async () => {
    expect(await deleteAuditAction("a1")).toMatchObject({ error: "not_found" });
    expect(prismaMock.projectAudit.delete).not.toHaveBeenCalled();
  });
});

describe("setCriterionStatusAction", () => {
  it("records the status and its author", async () => {
    prismaMock.projectAuditCriterion.findFirst.mockResolvedValue(item());
    expect(await setCriterionStatusAction("ac1", "COMPLIANT")).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("criterion:update");
    expect(prismaMock.projectAuditCriterion.update).toHaveBeenCalledWith({
      where: { id: "ac1" },
      data: { status: "COMPLIANT", updatedById: "user1" },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/projects/site/audits/a1", "layout");
  });

  it("refuses archived audits and unknown statuses", async () => {
    prismaMock.projectAuditCriterion.findFirst.mockResolvedValueOnce(item("ARCHIVED"));
    expect(await setCriterionStatusAction("ac1", "COMPLIANT")).toMatchObject({
      error: "audit_archived",
    });
    prismaMock.projectAuditCriterion.findFirst.mockResolvedValueOnce(item());
    expect(await setCriterionStatusAction("ac1", "NOPE")).toMatchObject({ error: "validation" });
    expect(prismaMock.projectAuditCriterion.update).not.toHaveBeenCalled();
  });
});

describe("comments", () => {
  const comment = { id: "cm1", userId: "user1", auditCriterionId: "ac1" };

  beforeEach(() => {
    prismaMock.projectAuditCriterion.findFirst.mockResolvedValue(item());
  });

  it("adds a trimmed comment signed by the current user", async () => {
    expect(await addCommentAction("ac1", " Hello ")).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("comment:create");
    expect(prismaMock.comment.create).toHaveBeenCalledWith({
      data: { auditCriterionId: "ac1", userId: "user1", body: "Hello" },
    });
    expect(revalidatePath).toHaveBeenCalledWith(criterionPath);
  });

  it("refuses an empty comment", async () => {
    expect(await addCommentAction("ac1", "  ")).toMatchObject({
      error: "validation",
      fieldErrors: { _: ["required"] },
    });
    expect(prismaMock.comment.create).not.toHaveBeenCalled();
  });

  it("lets authors edit their comment", async () => {
    prismaMock.comment.findFirst.mockResolvedValue(comment);
    expect(await updateCommentAction("cm1", "Edited")).toEqual(ok);
    expect(prismaMock.comment.findFirst).toHaveBeenCalledWith({
      where: { id: "cm1", auditCriterion: { audit: { project: { organizationId: "org1" } } } },
    });
    expect(prismaMock.comment.update).toHaveBeenCalledWith({
      where: { id: "cm1" },
      data: { body: "Edited" },
    });
    expect(revalidatePath).toHaveBeenCalledWith(criterionPath);
  });

  it("refuses to edit someone else's or an unknown comment, even for admins", async () => {
    vi.mocked(requirePermission).mockResolvedValue(orgContext("ADMIN"));
    prismaMock.comment.findFirst.mockResolvedValueOnce({ ...comment, userId: "user2" });
    expect(await updateCommentAction("cm1", "x")).toMatchObject({ error: "forbidden" });
    expect(await updateCommentAction("cm1", "x")).toMatchObject({ error: "not_found" });
    expect(prismaMock.comment.update).not.toHaveBeenCalled();
  });

  it.each([
    ["ADMIN", "user2", true],
    ["WRITER", "user1", true],
    ["WRITER", "user2", false],
    ["READER", "user1", false],
  ] as const)("delete as %s a comment written by %s: %s", async (role, userId, allowed) => {
    vi.mocked(requirePermission).mockResolvedValue(orgContext(role));
    prismaMock.comment.findFirst.mockResolvedValue({ ...comment, userId });
    const result = await deleteCommentAction("cm1");
    if (allowed) {
      expect(result).toEqual(ok);
      expect(prismaMock.comment.delete).toHaveBeenCalledWith({ where: { id: "cm1" } });
    } else {
      expect(result).toMatchObject({ error: "forbidden" });
      expect(prismaMock.comment.delete).not.toHaveBeenCalled();
    }
  });
});
