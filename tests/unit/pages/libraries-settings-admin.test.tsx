import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "@/app/(app)/admin/layout";
import AdminLibraryPage from "@/app/(app)/admin/libraries/[slug]/page";
import AdminImportPage from "@/app/(app)/admin/libraries/import/page";
import AdminNewLibraryPage from "@/app/(app)/admin/libraries/new/page";
import AdminLibrariesPage from "@/app/(app)/admin/libraries/page";
import AdminIndex from "@/app/(app)/admin/page";
import AdminUsersPage from "@/app/(app)/admin/users/page";
import LibraryPage from "@/app/(app)/libraries/[slug]/page";
import GlobalLibraryPage from "@/app/(app)/libraries/global/[slug]/page";
import ImportLibraryPage from "@/app/(app)/libraries/import/page";
import NewLibraryPage from "@/app/(app)/libraries/new/page";
import LibrariesPage, * as librariesPage from "@/app/(app)/libraries/page";
import AIProvidersPage, * as aiProvidersPage from "@/app/(app)/settings/ai-providers/page";
import MembersPage, * as membersPage from "@/app/(app)/settings/members/page";
import OrganizationSettingsPage, * as orgPage from "@/app/(app)/settings/organization/page";
import SettingsIndex from "@/app/(app)/settings/page";
import TagsPage, * as tagsPage from "@/app/(app)/settings/tags/page";
import { UsersTable } from "@/components/admin/users-table";
import { ImportWizard } from "@/components/libraries/import-wizard";
import { LibraryForm } from "@/components/libraries/library-form";
import {
  LibraryEmpty,
  LibraryGrid,
  LibraryHeaderActions,
} from "@/components/libraries/library-views";
import { AIProvidersManager } from "@/components/settings/ai-providers";
import { Members } from "@/components/settings/members";
import { TagsManager } from "@/components/settings/tags";
import type { Role } from "@/generated/prisma/enums";
import {
  requireOrgContext,
  requirePagePermission,
  requireSuperAdmin,
  requireUser,
} from "@/lib/session";
import { orgContext } from "../helpers/fixtures";
import { expectNotFound, expectRedirect } from "../helpers/navigation";
import { prismaMock } from "../helpers/prisma-mock";
import { messages, renderUi } from "../helpers/render";

vi.mock("@/lib/session", () => ({
  requireOrgContext: vi.fn(),
  requirePagePermission: vi.fn(),
  requireSuperAdmin: vi.fn(),
  requireUser: vi.fn(),
}));
vi.mock("@/server/actions/libraries", () => ({
  deleteCriterionAction: vi.fn(),
  deleteLibraryAction: vi.fn(),
  saveCriterionAction: vi.fn(),
}));
vi.mock("@/server/actions/organizations", () => ({
  deleteOrganizationAction: vi.fn(),
  setDefaultOrganizationAction: vi.fn(),
  updateOrganizationAction: vi.fn(),
}));
vi.mock("@/server/actions/members", () => ({ leaveOrganizationAction: vi.fn() }));
// Tested on their own: here we check what the pages give them.
vi.mock("@/components/admin/users-table", () => ({ UsersTable: vi.fn(() => null) }));
vi.mock("@/components/libraries/import-wizard", () => ({ ImportWizard: vi.fn(() => null) }));
vi.mock("@/components/libraries/library-form", () => ({ LibraryForm: vi.fn(() => null) }));
// Async server components, which cannot be rendered as children on the client.
vi.mock("@/components/libraries/library-views", () => ({
  LibraryDetail: vi.fn(),
  LibraryEmpty: vi.fn(() => null),
  LibraryGrid: vi.fn(() => null),
  LibraryHeaderActions: vi.fn(() => null),
  libraryCardInclude: {},
}));
vi.mock("@/components/settings/ai-providers", () => ({ AIProvidersManager: vi.fn(() => null) }));
vi.mock("@/components/settings/members", () => ({ Members: vi.fn(() => null) }));
vi.mock("@/components/settings/tags", () => ({ TagsManager: vi.fn(() => null) }));

const as = (role: Role, isSuperAdmin = false) => {
  const ctx = orgContext(role, { isSuperAdmin });
  vi.mocked(requireOrgContext).mockResolvedValue(ctx);
  vi.mocked(requirePagePermission).mockResolvedValue(ctx);
  vi.mocked(requireSuperAdmin).mockResolvedValue(ctx.user);
  vi.mocked(requireUser).mockResolvedValue(ctx.user);
};
const props = <P extends object>(params: P, searchParams: Record<string, string> = {}) => ({
  params: Promise.resolve(params),
  searchParams: Promise.resolve(searchParams),
});
const given = (component: (...args: never[]) => unknown) =>
  vi.mocked(component).mock.lastCall![0] as unknown;
/** Links built by each rendered LibraryGrid. */
const gridLinks = () =>
  vi
    .mocked(LibraryGrid)
    .mock.calls.map(([{ libraries, hrefFor }]) => libraries.map((l) => hrefFor(l)));

beforeEach(() => as("ADMIN"));

describe("libraries page", () => {
  const list = (own: object[], global: object[]) =>
    prismaMock.auditLibrary.findMany.mockImplementation(async ({ where }) =>
      where.organizationId === "org1" ? own : global,
    );

  it("separates own and global libraries", async () => {
    list([{ slug: "rgaa" }], [{ slug: "owasp" }]);
    renderUi(await LibrariesPage());
    expect(requirePagePermission).toHaveBeenCalledWith("library:view");
    expect(gridLinks()).toEqual([["/libraries/rgaa"], ["/libraries/global/owasp"]]);
    expect(given(LibraryHeaderActions)).toEqual({ basePath: "/libraries" });
    expect(LibraryEmpty).not.toHaveBeenCalled();
  });

  it("offers nothing to create to writers", async () => {
    as("WRITER");
    list([], []);
    renderUi(await LibrariesPage());
    expect(given(LibraryEmpty)).toEqual({ canManage: false, basePath: "/libraries" });
    expect(LibraryHeaderActions).not.toHaveBeenCalled();
    expect(screen.queryByText(messages.libraries.globalText)).not.toBeInTheDocument();
  });
});

describe("library detail pages", () => {
  const library = { id: "l1", slug: "rgaa", name: "RGAA" };

  it.each([
    ["ADMIN", true],
    ["WRITER", false],
  ] as const)("own library, as %s (editable: %s)", async (role, editable) => {
    as(role);
    prismaMock.auditLibrary.findUnique.mockResolvedValue(library);
    expect((await LibraryPage(props({ slug: "rgaa" }))).props).toMatchObject({
      libraryId: "l1",
      scope: "org",
      editable,
      importHref: "/libraries/import?into=rgaa",
    });
  });

  it("a global library is read-only outside the administration", async () => {
    prismaMock.auditLibrary.findFirst.mockResolvedValue(library);
    const page = () => GlobalLibraryPage(props({ slug: "rgaa" }));
    const readOnly = { scope: "global", editable: false };
    expect((await page()).props).toMatchObject({ ...readOnly, importHref: "/libraries" });
    as("READER", true);
    const importHref = "/admin/libraries/import?into=rgaa";
    expect((await page()).props).toMatchObject({ ...readOnly, importHref });
    expect((await AdminLibraryPage(props({ slug: "rgaa" }))).props).toMatchObject({
      scope: "global",
      editable: true,
      importHref,
    });
  });

  it("are not found for an unknown slug", async () => {
    for (const Page of [LibraryPage, GlobalLibraryPage, AdminLibraryPage])
      await expectNotFound(Page(props({ slug: "x" })));
  });
});

describe("library forms and import", () => {
  it("open in the scope of the page", async () => {
    renderUi(await NewLibraryPage());
    expect(requirePagePermission).toHaveBeenCalledWith("library:manage");
    expect(given(LibraryForm)).toEqual({ scope: "org", cancelHref: "/libraries" });
    renderUi(await AdminNewLibraryPage());
    expect(given(LibraryForm)).toEqual({ scope: "global", cancelHref: "/admin/libraries" });
  });

  it.each([
    [ImportLibraryPage, "org", "org1", "/libraries"],
    [AdminImportPage, "global", null, "/admin/libraries"],
  ] as const)(
    "import preselects the library of the URL (%#)",
    async (Page, scope, owner, basePath) => {
      const libraries = [{ id: "l1", name: "RGAA", slug: "rgaa" }];
      prismaMock.auditLibrary.findMany.mockResolvedValue(libraries);
      renderUi(await Page(props({}, { into: "rgaa" })));
      expect(prismaMock.auditLibrary.findMany.mock.lastCall![0].where).toEqual({
        organizationId: owner,
      });
      const expected = { scope, libraries, basePath };
      expect(given(ImportWizard)).toEqual({ ...expected, initialLibraryId: "l1" });
      renderUi(await Page(props({}, { into: "unknown" })));
      expect(given(ImportWizard)).toEqual({ ...expected, initialLibraryId: undefined });
    },
  );
});

describe("settings", () => {
  it("opens on the organization", async () => {
    await expectRedirect((async () => SettingsIndex())(), "/settings/organization");
  });

  it("organization: only admins edit and delete", async () => {
    const { unmount } = renderUi(await OrganizationSettingsPage());
    const name = () => screen.getByRole("textbox", { name: /nom/i });
    expect(name()).toHaveValue("Org One");
    expect(name()).toBeEnabled();
    const buttons = screen.getAllByRole("button").length;
    unmount();
    as("READER");
    renderUi(await OrganizationSettingsPage());
    expect(name()).toBeDisabled();
    expect(screen.queryAllByRole("button").length).toBeLessThan(buttons);
  });

  it("members: everyone sees them, admins manage them", async () => {
    const user = { id: "user2", name: "Bob", email: "bob@example.test", image: null };
    prismaMock.membership.findMany.mockResolvedValue([
      { id: "m1", role: "READER", userId: "user2", user },
    ]);
    renderUi(await MembersPage());
    expect(requirePagePermission).toHaveBeenCalledWith("member:view");
    const expected = { members: [{ id: "m1", role: "READER", user }], currentUserId: "user1" };
    expect(given(Members)).toEqual({ ...expected, canManage: true });
    as("WRITER");
    renderUi(await MembersPage());
    expect(given(Members)).toEqual({ ...expected, canManage: false });
  });

  it("tags: counts criteria and libraries", async () => {
    prismaMock.tag.findMany.mockResolvedValue([
      { id: "t1", name: "Web", slug: "web", _count: { criteria: 2, libraries: 1 } },
    ]);
    renderUi(await TagsPage());
    expect(requirePagePermission).toHaveBeenCalledWith("tag:manage");
    expect(given(TagsManager)).toEqual({ tags: [{ id: "t1", name: "Web", usage: 3 }] });
  });

  it("AI providers: never sends the encrypted key to the browser", async () => {
    prismaMock.aIProvider.findMany.mockResolvedValue([
      { id: "p1", name: "Claude", apiKeyEncrypted: "v1:cipher", models: [] },
    ]);
    renderUi(await AIProvidersPage());
    expect(requirePagePermission).toHaveBeenCalledWith("aiProvider:view");
    expect(given(AIProvidersManager)).toMatchObject({ providers: [{ id: "p1", hasApiKey: true }] });
    expect(JSON.stringify(given(AIProvidersManager))).not.toContain("cipher");
  });
});

describe("administration", () => {
  it("is reserved to super-admins", async () => {
    const layout = () => AdminLayout({ children: "content", params: Promise.resolve({}) });
    await expectRedirect(layout(), "/forbidden");
    as("READER", true);
    expect(await layout()).toBe("content");
    await expectRedirect((async () => AdminIndex())(), "/admin/libraries");
  });

  it("lists the global libraries", async () => {
    prismaMock.auditLibrary.findMany.mockResolvedValue([]);
    renderUi(await AdminLibrariesPage());
    expect(given(LibraryEmpty)).toEqual({ canManage: true, basePath: "/admin/libraries" });
    prismaMock.auditLibrary.findMany.mockResolvedValue([{ slug: "owasp" }]);
    renderUi(await AdminLibrariesPage());
    expect(prismaMock.auditLibrary.findMany.mock.lastCall![0].where).toEqual({
      organizationId: null,
    });
    expect(gridLinks()).toEqual([["/admin/libraries/owasp"]]);
  });

  it("lists the users with their sign-in methods, never the hash", async () => {
    const createdAt = new Date("2026-01-15T10:00:00Z");
    const row = { name: null, createdAt, isSuperAdmin: false, _count: { memberships: 2 } };
    prismaMock.user.findMany.mockResolvedValue([
      {
        ...row,
        id: "u1",
        email: "a@x.test",
        passwordHash: "h4sh",
        accounts: [{ provider: "github" }],
      },
      { ...row, id: "u2", email: "b@x.test", passwordHash: null, accounts: [] },
    ]);
    renderUi(await AdminUsersPage());
    expect(requireSuperAdmin).toHaveBeenCalled();
    expect(given(UsersTable)).toMatchObject({
      currentUserId: "user1",
      users: [
        {
          id: "u1",
          createdAt: createdAt.toISOString(),
          organizations: 2,
          providers: ["password", "github"],
        },
        { id: "u2", providers: [] },
      ],
    });
    expect(JSON.stringify(given(UsersTable))).not.toContain("h4sh");
  });
});

it("translates the page titles", async () => {
  const t = messages.nav;
  expect(await librariesPage.generateMetadata()).toEqual({ title: t.libraries });
  expect(await aiProvidersPage.generateMetadata()).toEqual({ title: t.aiProviders });
  expect(await membersPage.generateMetadata()).toEqual({ title: t.members });
  expect(await orgPage.generateMetadata()).toEqual({ title: t.organization });
  expect(await tagsPage.generateMetadata()).toEqual({ title: t.tags });
});
