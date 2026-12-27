import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  LibraryDetail,
  LibraryEmpty,
  LibraryGrid,
  LibraryHeaderActions,
  libraryCardInclude,
} from "@/components/libraries/library-views";
import { prismaMock } from "../../helpers/prisma-mock";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/libraries", () => ({
  createLibraryAction: vi.fn(),
  deleteCriterionAction: vi.fn(),
  deleteLibraryAction: vi.fn(),
  saveCriterionAction: vi.fn(),
  updateLibraryAction: vi.fn(),
}));

const t = messages.libraries;
const card = {
  id: "l1",
  name: "RGAA",
  slug: "rgaa",
  description: "",
  organizationId: null,
  tags: [{ name: "one" }, { name: "two" }, { name: "three" }, { name: "four" }],
  _count: { criteria: 2, audits: 0 },
};

describe("LibraryGrid", () => {
  it("renders one linked card per library with counts and three tags", async () => {
    renderUi(
      await LibraryGrid({
        libraries: [
          card,
          {
            ...card,
            id: "l2",
            slug: "own",
            name: "Own",
            description: "Mine",
            organizationId: "org1",
            tags: [],
            _count: { criteria: 1, audits: 3 },
          },
        ],
        hrefFor: (l) => `/libraries/${l.slug}`,
      }),
    );
    const [global, own] = screen.getAllByRole("link");
    expect(global).toHaveAttribute("href", "/libraries/rgaa");
    expect(global).toHaveTextContent(t.noDescription);
    expect(global).toHaveTextContent("2 critères");
    expect(global).toHaveTextContent("Aucun audit");
    expect(global).toHaveTextContent("three");
    expect(global).not.toHaveTextContent("four");
    expect(own).toHaveAttribute("href", "/libraries/own");
    expect(own).toHaveTextContent("Mine");
    expect(own).toHaveTextContent("Utilisé par 3 audits");
  });

  it("selects what the cards need", () => {
    expect(libraryCardInclude).toEqual({
      tags: { select: { name: true } },
      _count: { select: { criteria: true, audits: true } },
    });
  });
});

describe("LibraryEmpty and LibraryHeaderActions", () => {
  const hrefs = () => screen.queryAllByRole("link").map((a) => a.getAttribute("href"));

  it("offers import and creation to managers only", async () => {
    const { unmount } = renderUi(await LibraryEmpty({ canManage: true, basePath: "/lib" }));
    expect(screen.getByText(t.emptyTitle)).toBeInTheDocument();
    expect(hrefs()).toEqual(["/lib/import", "/lib/new"]);
    unmount();
    renderUi(await LibraryEmpty({ canManage: false, basePath: "/lib" }));
    expect(screen.getByText(t.emptyText)).toBeInTheDocument();
    expect(hrefs()).toEqual([]);
  });

  it("links the header actions", async () => {
    renderUi(await LibraryHeaderActions({ basePath: "/admin/libraries" }));
    expect(hrefs()).toEqual(["/admin/libraries/import", "/admin/libraries/new"]);
  });
});

describe("LibraryDetail", () => {
  const criterion = (publicId: string) => ({
    id: publicId,
    publicId,
    name: `Name ${publicId}`,
    description: "",
    tags: [{ name: "tag" }],
  });
  const load = (over: object = {}) =>
    prismaMock.auditLibrary.findUniqueOrThrow.mockResolvedValue({
      id: "l1",
      name: "RGAA",
      description: "About **this**",
      organizationId: null,
      tags: [{ name: "a11y" }],
      criteria: [criterion("A-10"), criterion("A-2")],
      _count: { audits: 1 },
      ...over,
    });
  const detail = (editable: boolean) =>
    LibraryDetail({
      libraryId: "l1",
      scope: "global",
      editable,
      breadcrumbs: [{ label: "Libs", href: "/libs" }],
      importHref: "/imp",
    });

  it("loads the library and lists criteria in natural order", async () => {
    load();
    renderUi(await detail(true));
    expect(prismaMock.auditLibrary.findUniqueOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "l1" } }),
    );
    expect(screen.getByRole("heading", { name: "RGAA" })).toBeInTheDocument();
    for (const text of [t.global, "2 critères", "Utilisé par 1 audit", "a11y", "this"])
      expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getAllByText(/^A-\d+$/).map((e) => e.textContent)).toEqual(["A-2", "A-10"]);
    expect(screen.getByRole("button", { name: messages.criteria.new })).toBeInTheDocument();
  });

  it("is read-only and omits the global badge and description when not applicable", async () => {
    load({ organizationId: "org1", description: "" });
    const { container } = renderUi(await detail(false));
    expect(screen.queryByText(t.global)).not.toBeInTheDocument();
    expect(container.querySelector(".prose")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: messages.common.actions })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: messages.criteria.new })).not.toBeInTheDocument();
  });
});
