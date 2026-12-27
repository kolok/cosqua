import { describe, expect, it } from "vitest";
import { NotFoundError } from "@/lib/permissions";
import { kpisForAudit, kpisForAudits } from "@/server/data/kpis";
import {
  getAuditCriterionForOrg,
  getAuditForOrg,
  getGlobalLibrary,
  getOwnLibraryForOrg,
  getProjectByIdForOrg,
  getProjectForOrg,
  getResourceForOrg,
  or404,
  usableLibrariesWhere,
} from "@/server/data/scoped";
import { expectNotFound } from "../helpers/navigation";
import { prismaMock } from "../helpers/prisma-mock";

describe("organization-scoped loaders", () => {
  it.each([
    [
      "getProjectForOrg",
      () => getProjectForOrg("org1", "site"),
      () => prismaMock.project.findUnique,
      { organizationId_slug: { organizationId: "org1", slug: "site" } },
    ],
    [
      "getProjectByIdForOrg",
      () => getProjectByIdForOrg("org1", "x"),
      () => prismaMock.project.findFirst,
      { id: "x", organizationId: "org1" },
    ],
    [
      "getResourceForOrg",
      () => getResourceForOrg("org1", "x"),
      () => prismaMock.resource.findFirst,
      { id: "x", project: { organizationId: "org1" } },
    ],
    [
      "getAuditForOrg",
      () => getAuditForOrg("org1", "x"),
      () => prismaMock.projectAudit.findFirst,
      { id: "x", project: { organizationId: "org1" } },
    ],
    [
      "getAuditCriterionForOrg",
      () => getAuditCriterionForOrg("org1", "x"),
      () => prismaMock.projectAuditCriterion.findFirst,
      { id: "x", audit: { project: { organizationId: "org1" } } },
    ],
    [
      "getOwnLibraryForOrg",
      () => getOwnLibraryForOrg("org1", "rgaa"),
      () => prismaMock.auditLibrary.findUnique,
      { organizationId_slug: { organizationId: "org1", slug: "rgaa" } },
    ],
    [
      "getGlobalLibrary",
      () => getGlobalLibrary("rgaa"),
      () => prismaMock.auditLibrary.findFirst,
      { slug: "rgaa", organizationId: null },
    ],
  ])(
    "%s filters by organization and throws when nothing matches",
    async (_n, load, query, where) => {
      await expect(load()).rejects.toBeInstanceOf(NotFoundError);
      const record = { id: "x" };
      query().mockResolvedValue(record);
      expect(await load()).toBe(record);
      expect(query().mock.lastCall![0].where).toEqual(where);
    },
  );

  it("usableLibrariesWhere accepts own and global libraries", () => {
    expect(usableLibrariesWhere("org1")).toEqual({
      OR: [{ organizationId: "org1" }, { organizationId: null }],
    });
  });
});

describe("or404", () => {
  it("returns the value, turns NotFoundError into a 404 and rethrows the rest", async () => {
    expect(await or404(Promise.resolve(1))).toBe(1);
    await expectNotFound(or404(Promise.reject(new NotFoundError())));
    await expect(or404(Promise.reject(new Error("db down")))).rejects.toThrow("db down");
  });
});

describe("KPI queries", () => {
  it("aggregates every audit in one query", async () => {
    prismaMock.projectAuditCriterion.groupBy.mockResolvedValue([
      { auditId: "a1", status: "COMPLIANT", _count: { _all: 1 } },
      { auditId: "a1", status: "NOT_HANDLED_YET", _count: { _all: 1 } },
    ]);
    const kpis = await kpisForAudits(["a1", "a2"]);
    expect(prismaMock.projectAuditCriterion.groupBy).toHaveBeenCalledOnce();
    expect(kpis.get("a1")).toMatchObject({ completion: 50, compliance: { compliant: 50 } });
    expect(kpis.get("a2")).toMatchObject({ completion: 0, counts: { ALL: 0 } });
    expect((await kpisForAudit("a1")).completion).toBe(50);
  });

  it("does not query without audits", async () => {
    expect((await kpisForAudits([])).size).toBe(0);
    expect(prismaMock.projectAuditCriterion.groupBy).not.toHaveBeenCalled();
  });
});
