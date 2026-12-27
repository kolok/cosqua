import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CriteriaTable, type CriterionRow } from "@/components/audit/criteria-table";
import { setCriterionStatusAction } from "@/server/actions/audits";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/audits", () => ({ setCriterionStatusAction: vi.fn() }));

const t = messages.criteria;
const rows: CriterionRow[] = [
  {
    id: "r1",
    publicId: "A-1",
    name: "Contrast",
    status: "COMPLIANT",
    tags: ["web", "a11y"],
    comments: 3,
  },
  {
    id: "r2",
    publicId: "B-2",
    name: "Passwords",
    status: "NOT_COMPLIANT",
    tags: ["web"],
    comments: 0,
  },
  { id: "r3", publicId: "C-3", name: "Logs", status: "NOT_HANDLED_YET", tags: [], comments: 0 },
];

const setup = (items = rows, canUpdate = true) =>
  renderUi(<CriteriaTable rows={items} basePath="/audit" canUpdate={canUpdate} />);
const names = () => screen.queryAllByRole("link").map((a) => a.getAttribute("href"));

describe("CriteriaTable", () => {
  it("lists rows with links, tags and comment counts", () => {
    setup();
    expect(names()).toEqual(["/audit/criteria/r1", "/audit/criteria/r2", "/audit/criteria/r3"]);
    expect(screen.getByRole("link", { name: /Contrast/ })).toHaveTextContent("3");
    expect(screen.getByText("3 sur 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.clearFilters })).not.toBeInTheDocument();
  });

  it("combines search, status and tag filters, then clears them", async () => {
    const { user } = setup();
    const tagSelect = screen.getByRole("combobox", { name: t.filterTag });
    expect([...tagSelect.querySelectorAll("option")].map((o) => o.value)).toEqual([
      "",
      "a11y",
      "web",
    ]);
    await user.selectOptions(tagSelect, "web");
    expect(names()).toHaveLength(2);
    await user.selectOptions(
      screen.getByRole("combobox", { name: t.filterStatus }),
      "NOT_COMPLIANT",
    );
    expect(names()).toEqual(["/audit/criteria/r2"]);
    await user.type(screen.getByPlaceholderText(t.search), "a-1");
    expect(screen.getByText(t.noMatch)).toBeInTheDocument();
    expect(screen.getByText("0 sur 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t.clearFilters }));
    expect(names()).toHaveLength(3);
    expect(screen.getByPlaceholderText(t.search)).toHaveValue("");
    expect(tagSelect).toHaveValue("");
  });

  it("searches by name and identifier", async () => {
    const { user } = setup();
    const search = screen.getByPlaceholderText(t.search);
    await user.type(search, " PASS ");
    expect(names()).toEqual(["/audit/criteria/r2"]);
    await user.clear(search);
    await user.type(search, "c-3");
    expect(names()).toEqual(["/audit/criteria/r3"]);
  });

  it("has no tag filter when no row is tagged", () => {
    setup([rows[2]]);
    expect(screen.queryByRole("combobox", { name: t.filterTag })).not.toBeInTheDocument();
  });

  it("lets writers change a status", async () => {
    vi.mocked(setCriterionStatusAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = setup([rows[2]]);
    await user.selectOptions(
      screen.getByRole("combobox", { name: messages.status.label }),
      "COMPLIANT",
    );
    await waitFor(() => expect(setCriterionStatusAction).toHaveBeenCalledWith("r3", "COMPLIANT"));
  });

  it("shows read-only statuses without the permission", () => {
    setup([rows[1]], false);
    expect(screen.queryByRole("combobox", { name: messages.status.label })).not.toBeInTheDocument();
    expect(screen.getByRole("listitem")).toHaveTextContent(messages.status.NOT_COMPLIANT);
  });
});
