import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DashboardPage, * as dashboard from "@/app/(app)/dashboard/page";
import AppError from "@/app/(app)/error";
import AppLayout from "@/app/(app)/layout";
import Loading from "@/app/(app)/loading";
import EditProjectPage from "@/app/(app)/projects/[slug]/edit/page";
import AuditPage from "@/app/(app)/projects/[slug]/audits/[auditId]/page";
import CriterionPage from "@/app/(app)/projects/[slug]/audits/[auditId]/criteria/[criterionId]/page";
import NewAuditPage from "@/app/(app)/projects/[slug]/audits/new/page";
import ProjectPage, * as projectPage from "@/app/(app)/projects/[slug]/page";
import NewProjectPage, * as newProject from "@/app/(app)/projects/new/page";
import ProjectsPage, * as projectsPage from "@/app/(app)/projects/page";
import { Assistant } from "@/components/criteria/assistant";
import { requireOrgContext, requirePagePermission } from "@/lib/session";
import type { Role } from "@/generated/prisma/enums";
import { orgContext } from "../helpers/fixtures";
import { expectNotFound } from "../helpers/navigation";
import { prismaMock } from "../helpers/prisma-mock";
import { messages, renderUi } from "../helpers/render";
import { cookieStore } from "../helpers/request";

vi.mock("@/lib/session", () => ({ requireOrgContext: vi.fn(), requirePagePermission: vi.fn() }));
vi.mock("@/components/criteria/assistant", () => ({ Assistant: vi.fn(() => <p>assistant</p>) }));
vi.mock("@/server/actions/admin", () => ({}));
vi.mock("@/server/actions/auth", () => ({ logoutAction: vi.fn() }));
vi.mock("@/server/actions/audits", () => ({
  createAuditAction: vi.fn(),
  deleteAuditAction: vi.fn(),
  setAuditStatusAction: vi.fn(),
  setCriterionStatusAction: vi.fn(),
}));
vi.mock("@/server/actions/comments", () => ({
  addCommentAction: vi.fn(),
  deleteCommentAction: vi.fn(),
  updateCommentAction: vi.fn(),
}));
vi.mock("@/server/actions/preferences", () => ({
  setLocaleAction: vi.fn(),
  switchOrganizationAction: vi.fn(),
}));
vi.mock("@/server/actions/projects", () => ({
  createProjectAction: vi.fn(),
  deleteProjectAction: vi.fn(),
  updateProjectAction: vi.fn(),
}));
vi.mock("@/server/actions/resources", () => ({
  deleteResourceAction: vi.fn(),
  saveResourceAction: vi.fn(),
}));

const date = new Date("2026-01-15T10:00:00Z");
const project = { id: "p1", slug: "site", name: "Site", description: "**Bold** goal" };
const library = { id: "l1", name: "RGAA", description: "Accessibility" };
const audit = (id = "a1", status = "ACTIVE") => ({
  id,
  status,
  projectId: "p1",
  createdAt: date,
  project,
  library,
});

const as = (role: Role) => {
  vi.mocked(requireOrgContext).mockResolvedValue(orgContext(role));
  vi.mocked(requirePagePermission).mockResolvedValue(orgContext(role));
};
const props = <P extends object>(params: P, searchParams: Record<string, string> = {}) => ({
  params: Promise.resolve(params),
  searchParams: Promise.resolve(searchParams),
});
const link = (name: string | RegExp) => screen.queryByRole("link", { name });

beforeEach(() => {
  as("WRITER");
  prismaMock.projectAuditCriterion.groupBy.mockResolvedValue([]);
  prismaMock.project.findUnique.mockResolvedValue(project);
});

describe("app shell", () => {
  it.each([
    [undefined, "expanded"],
    ["false", "collapsed"],
  ])("restores the sidebar (cookie %s: %s)", async (cookie, state) => {
    if (cookie) cookieStore.set("sidebar_state", cookie);
    const { container } = renderUi(
      await AppLayout({ children: "content", params: Promise.resolve({}) }),
    );
    expect(container.querySelector("[data-slot=sidebar]")).toHaveAttribute("data-state", state);
    expect(screen.getByText("content")).toBeInTheDocument();
    expect(link(messages.nav.members)).toBeInTheDocument();
    expect(link(messages.nav.aiProviders)).not.toBeInTheDocument();
  });

  it("offers to retry after an error", async () => {
    const reset = vi.fn();
    const { user } = renderUi(<AppError error={new Error("x")} reset={reset} />);
    await user.click(screen.getByRole("button", { name: messages.errorsPage.retry }));
    expect(reset).toHaveBeenCalled();
  });

  it("shows placeholders while loading", () => {
    const { container } = renderUi(<Loading />);
    expect(container.querySelectorAll("[data-slot=skeleton]")).toHaveLength(7);
  });
});

describe("dashboard", () => {
  const t = messages.dashboard;

  it("averages the KPIs and sorts the audits by last change", async () => {
    prismaMock.project.count.mockResolvedValue(3);
    prismaMock.projectAudit.findMany.mockResolvedValue([
      audit("a1"),
      { ...audit("a2"), library: { ...library, name: "OWASP" } },
      { ...audit("a3"), library: { ...library, name: "Never touched" } },
    ]);
    prismaMock.projectAuditCriterion.groupBy.mockImplementation(async ({ by }) =>
      by.includes("status")
        ? [
            { auditId: "a1", status: "COMPLIANT", _count: { _all: 1 } },
            { auditId: "a2", status: "NOT_COMPLIANT", _count: { _all: 1 } },
          ]
        : [
            { auditId: "a1", _max: { updatedAt: new Date("2026-01-01") } },
            { auditId: "a2", _max: { updatedAt: new Date("2026-02-01") } },
          ],
    );
    renderUi(await DashboardPage());
    expect(prismaMock.projectAudit.findMany.mock.lastCall![0].where).toEqual({
      status: "ACTIVE",
      project: { organizationId: "org1" },
    });
    // Completion (100 + 100 + 0) / 3 and compliance (100 + 0 + 0) / 3.
    expect(screen.getByText("66.7 %")).toBeInTheDocument();
    expect(screen.getByText("33.3 %")).toBeInTheDocument();
    const cards = screen.getAllByRole("link").filter((a) => a.matches("[href*='/audits/']"));
    expect(cards.map((a) => a.getAttribute("href"))).toEqual([
      "/projects/site/audits/a2",
      "/projects/site/audits/a1",
      "/projects/site/audits/a3",
    ]);
  });

  it.each([
    [0, "/projects/new", t.createFirstProject, t.noProjectsText],
    [2, "/projects", t.goToProjects, t.noAuditsText],
  ])("guides users who have %i projects and no audit", async (count, href, label, text) => {
    vi.mocked(requireOrgContext).mockResolvedValue(orgContext("WRITER", { name: null }));
    prismaMock.project.count.mockResolvedValue(count);
    prismaMock.projectAudit.findMany.mockResolvedValue([]);
    renderUi(await DashboardPage());
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(link(label)).toHaveAttribute("href", href);
  });

  it("hides creation from readers", async () => {
    as("READER");
    prismaMock.project.count.mockResolvedValue(0);
    prismaMock.projectAudit.findMany.mockResolvedValue([]);
    renderUi(await DashboardPage());
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("projects list", () => {
  const t = messages.projects;
  const listed = (over: object) => ({
    ...project,
    audits: [],
    _count: { audits: 0, resources: 0 },
    ...over,
  });

  it("lists the projects of the organization matching the search", async () => {
    prismaMock.project.findMany.mockResolvedValue([
      listed({ audits: [{ id: "a1" }, { id: "a2" }, { id: "a3" }] }),
      listed({ id: "p2", slug: "api", name: "API", description: "" }),
    ]);
    renderUi(await ProjectsPage(props({}, { q: " si " })));
    expect(requirePagePermission).toHaveBeenCalledWith("project:view");
    expect(prismaMock.project.findMany.mock.lastCall![0].where).toEqual({
      organizationId: "org1",
      name: { contains: "si", mode: "insensitive" },
    });
    // At most two audits per card.
    expect(within(link(/Site/)!).getAllByRole("img")).toHaveLength(2);
    const second = within(link(/API/)!);
    expect(second.getByText(t.noActiveAudit)).toBeInTheDocument();
    expect(second.getByText(t.noDescription)).toBeInTheDocument();
  });

  it("distinguishes an empty list from an empty search", async () => {
    prismaMock.project.findMany.mockResolvedValue([]);
    const { unmount } = renderUi(await ProjectsPage(props({})));
    expect(prismaMock.project.findMany.mock.lastCall![0].where).toEqual({ organizationId: "org1" });
    expect(screen.getByText(t.emptyTitle)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: t.new })).toHaveLength(2);
    unmount();
    as("READER");
    renderUi(await ProjectsPage(props({}, { q: "zzz" })));
    expect(screen.getByText(t.noResults)).toBeInTheDocument();
    expect(link(t.new)).not.toBeInTheDocument();
  });
});

describe("project page", () => {
  const render = async (search?: Record<string, string>) =>
    renderUi(await ProjectPage(props({ slug: "site" }, search)));

  it("shows the description and the audits", async () => {
    prismaMock.projectAudit.findMany.mockResolvedValue([audit("a1"), audit("a2", "ARCHIVED")]);
    prismaMock.resource.findMany.mockResolvedValue([]);
    await render();
    expect(prismaMock.project.findUnique.mock.lastCall![0].where).toEqual({
      organizationId_slug: { organizationId: "org1", slug: "site" },
    });
    expect(screen.getByText("Bold").tagName).toBe("STRONG");
    expect(screen.getAllByRole("link", { name: "RGAA" })).toHaveLength(2);
    expect(screen.getAllByText(messages.audits.statusArchived)).toHaveLength(1);
  });

  it("opens the resources tab", async () => {
    prismaMock.projectAudit.findMany.mockResolvedValue([]);
    prismaMock.resource.findMany.mockResolvedValue([
      { id: "r1", name: "Repo", type: "FRONTEND_CODE", url: "", description: "" },
    ]);
    await render({ tab: "resources" });
    expect(screen.getByText("Repo")).toBeInTheDocument();
    expect(screen.queryByText(messages.audits.emptyTitle)).not.toBeInTheDocument();
  });

  it("offers a first audit, except to readers", async () => {
    prismaMock.project.findUnique.mockResolvedValue({ ...project, description: "" });
    prismaMock.projectAudit.findMany.mockResolvedValue([]);
    prismaMock.resource.findMany.mockResolvedValue([]);
    const { unmount } = await render();
    expect(screen.getAllByRole("link", { name: messages.audits.new })).toHaveLength(2);
    unmount();
    as("READER");
    await render();
    expect(screen.getByText(messages.audits.emptyTitle)).toBeInTheDocument();
    expect(link(messages.audits.new)).not.toBeInTheDocument();
  });
});

describe("project forms", () => {
  it("creates a project", async () => {
    renderUi(await NewProjectPage());
    expect(requirePagePermission).toHaveBeenCalledWith("project:create");
    expect(screen.getByRole("textbox", { name: /nom/i })).toHaveValue("");
  });

  it("edits a project", async () => {
    renderUi(await EditProjectPage(props({ slug: "site" })));
    expect(requirePagePermission).toHaveBeenCalledWith("project:update");
    expect(screen.getByRole("textbox", { name: /nom/i })).toHaveValue("Site");
  });
});

describe("new audit page", () => {
  const render = async () => renderUi(await NewAuditPage(props({ slug: "site" })));

  it("offers own and global libraries", async () => {
    prismaMock.auditLibrary.findMany.mockResolvedValue([
      { ...library, organizationId: "org1", _count: { criteria: 3 }, audits: [{ id: "a1" }] },
      {
        ...library,
        id: "l0",
        name: "OWASP",
        organizationId: null,
        _count: { criteria: 1 },
        audits: [],
      },
    ]);
    await render();
    expect(requirePagePermission).toHaveBeenCalledWith("audit:create");
    expect(prismaMock.auditLibrary.findMany.mock.lastCall![0].where).toEqual({
      OR: [{ organizationId: "org1" }, { organizationId: null }],
    });
    expect(screen.getByText("RGAA")).toBeInTheDocument();
    expect(screen.getByText("OWASP")).toBeInTheDocument();
  });

  it("offers an import to admins when there is no library", async () => {
    prismaMock.auditLibrary.findMany.mockResolvedValue([]);
    const { unmount } = await render();
    expect(screen.getByText(messages.libraries.emptyTitle)).toBeInTheDocument();
    expect(link(messages.libraries.import)).not.toBeInTheDocument();
    unmount();
    as("ADMIN");
    await render();
    expect(link(messages.libraries.import)).toHaveAttribute("href", "/libraries/import");
  });
});

describe("audit page", () => {
  const params = { slug: "site", auditId: "a1" };
  const items = ["1.10", "1.2"].map((publicId) => ({
    id: `ac-${publicId}`,
    status: "COMPLIANT",
    criterion: { publicId, name: `Criterion ${publicId}`, tags: [{ name: "Web" }] },
    _count: { comments: 1 },
  }));

  beforeEach(() => {
    prismaMock.projectAuditCriterion.findMany.mockResolvedValue(items);
  });

  it("lists the criteria in natural order with their KPIs", async () => {
    prismaMock.projectAudit.findFirst.mockResolvedValue(audit());
    renderUi(await AuditPage(props(params)));
    const hrefs = screen
      .getAllByRole("link", { name: /Criterion/ })
      .map((a) => a.getAttribute("href"));
    expect([...new Set(hrefs)]).toEqual([
      "/projects/site/audits/a1/criteria/ac-1.2",
      "/projects/site/audits/a1/criteria/ac-1.10",
    ]);
    expect(screen.getAllByText("100 %").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("combobox", { name: messages.status.label })).not.toHaveLength(0);
    expect(screen.queryByText(messages.audits.archivedNotice)).not.toBeInTheDocument();
  });

  it("is read-only once archived", async () => {
    prismaMock.projectAudit.findFirst.mockResolvedValue({
      ...audit("a1", "ARCHIVED"),
      library: { ...library, description: "" },
    });
    renderUi(await AuditPage(props(params)));
    expect(screen.getByText(messages.audits.archivedNotice)).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: messages.status.label })).not.toBeInTheDocument();
  });

  it("is not found under another project", async () => {
    prismaMock.projectAudit.findFirst.mockResolvedValue({ ...audit(), projectId: "p2" });
    await expectNotFound(AuditPage(props(params)));
  });
});

describe("criterion page", () => {
  const params = { slug: "site", auditId: "a1", criterionId: "ac2" };
  const item = (over: object = {}) => ({
    id: "ac2",
    auditId: "a1",
    status: "COMPLIANT",
    audit: audit(),
    criterion: {
      publicId: "1.2",
      name: "Alt text",
      description: "Check *images*",
      tags: [{ id: "t1", name: "Web" }],
    },
    ...over,
  });
  const sibling = (id: string, publicId: string) => ({ id, criterion: { publicId } });
  const statusSelect = () => screen.queryByRole("combobox", { name: messages.status.label });

  beforeEach(() => {
    prismaMock.projectAuditCriterion.findFirst.mockResolvedValue(item());
    prismaMock.projectAuditCriterion.findMany.mockResolvedValue([
      sibling("ac10", "1.10"),
      sibling("ac2", "1.2"),
      sibling("ac1", "1.1"),
    ]);
    prismaMock.comment.findMany.mockResolvedValue([
      {
        id: "cm1",
        body: "Looks good",
        createdAt: date,
        updatedAt: date,
        user: { id: "user1", name: "Ada", email: "ada@example.test", image: null },
      },
    ]);
    prismaMock.aIProvider.findMany.mockResolvedValue([]);
    prismaMock.aiSession.findMany.mockResolvedValue([
      {
        id: "s1",
        title: "Chat",
        updatedAt: date,
        aiProviderId: "prov1",
        model: "m1",
        messages: [{ id: "msg1", role: "USER", content: "q", createdAt: date }],
      },
    ]);
  });

  it("shows the criterion, its neighbours, comments and assistant", async () => {
    const { user } = renderUi(await CriterionPage(props(params)));
    const base = "/projects/site/audits/a1/criteria";
    expect(link(messages.criteria.previous)).toHaveAttribute("href", `${base}/ac1`);
    expect(link(messages.criteria.next)).toHaveAttribute("href", `${base}/ac10`);
    expect(screen.getByText("2/3")).toBeInTheDocument();
    expect(screen.getByText("images").tagName).toBe("EM");
    expect(screen.getByText("Looks good")).toBeInTheDocument();
    expect(statusSelect()).toBeEnabled();
    await user.click(screen.getByRole("tab", { name: messages.ai.title }));
    expect(vi.mocked(Assistant).mock.lastCall![0]).toEqual({
      auditCriterionId: "ac2",
      canConfigure: false,
      providers: [],
      sessions: [
        {
          id: "s1",
          title: "Chat",
          updatedAt: date.toISOString(),
          providerId: "prov1",
          model: "m1",
          messages: [{ id: "msg1", role: "USER", content: "q" }],
        },
      ],
    });
  });

  it("is read-only for readers, who have no assistant", async () => {
    as("READER");
    prismaMock.projectAuditCriterion.findFirst.mockResolvedValue(
      item({ criterion: { publicId: "1.2", name: "Alt text", description: "", tags: [] } }),
    );
    prismaMock.projectAuditCriterion.findMany.mockResolvedValue([sibling("ac2", "1.2")]);
    renderUi(await CriterionPage(props(params)));
    expect(statusSelect()).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: messages.ai.title })).not.toBeInTheDocument();
    expect(prismaMock.aiSession.findMany).not.toHaveBeenCalled();
    expect(screen.getByText(messages.criteria.noDescription)).toBeInTheDocument();
    expect(link(messages.criteria.previous)).not.toBeInTheDocument();
    expect(link(messages.criteria.next)).not.toBeInTheDocument();
  });

  it("cannot be updated in an archived audit", async () => {
    prismaMock.projectAuditCriterion.findFirst.mockResolvedValue(
      item({ audit: audit("a1", "ARCHIVED") }),
    );
    renderUi(await CriterionPage(props(params)));
    expect(statusSelect()).not.toBeInTheDocument();
  });

  it("is not found under another audit or project", async () => {
    await expectNotFound(CriterionPage(props({ ...params, auditId: "a9" })));
    await expectNotFound(CriterionPage(props({ ...params, slug: "other" })));
  });
});

it("unknown or foreign projects are not found", async () => {
  prismaMock.project.findUnique.mockResolvedValue(null);
  await expectNotFound(ProjectPage(props({ slug: "x" })));
  await expectNotFound(EditProjectPage(props({ slug: "x" })));
  await expectNotFound(NewAuditPage(props({ slug: "x" })));
  await expectNotFound(AuditPage(props({ slug: "x", auditId: "a1" })));
});

it("sets the page titles", async () => {
  expect(await dashboard.generateMetadata()).toEqual({ title: messages.nav.dashboard });
  expect(await projectsPage.generateMetadata()).toEqual({ title: messages.nav.projects });
  expect(await newProject.generateMetadata()).toEqual({ title: messages.projects.new });
  expect(await projectPage.generateMetadata(props({ slug: "site" }))).toEqual({ title: "site" });
});
