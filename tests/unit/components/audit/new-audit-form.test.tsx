import { screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { NewAuditForm, type LibraryOption } from "@/components/audit/new-audit-form";
import { createAuditAction } from "@/server/actions/audits";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/audits", () => ({ createAuditAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.audits;
const libraries: LibraryOption[] = [
  {
    id: "l1",
    name: "RGAA",
    description: "Accessibility",
    criteriaCount: 2,
    isGlobal: true,
    alreadyActive: true,
  },
  {
    id: "l2",
    name: "Empty",
    description: "",
    criteriaCount: 0,
    isGlobal: false,
    alreadyActive: false,
  },
];
const start = () => screen.getByRole("button", { name: t.start });
const rgaa = () => screen.getByRole("radio", { name: /RGAA/ });
const setup = () =>
  renderUi(<NewAuditForm projectId="p1" projectSlug="site" libraries={libraries} />);

describe("NewAuditForm", () => {
  it("describes the libraries and disables empty ones", () => {
    setup();
    const card = rgaa().closest("label")!;
    for (const text of ["Accessibility", "2 critères", messages.libraries.global, t.alreadyActive])
      expect(card).toHaveTextContent(text);
    expect(screen.getByRole("radio", { name: /Empty/ })).toBeDisabled();
    expect(screen.getByRole("link", { name: messages.common.cancel })).toHaveAttribute(
      "href",
      "/projects/site",
    );
    expect(start()).toBeDisabled();
  });

  it("starts the audit for the selected library", async () => {
    vi.mocked(createAuditAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = setup();
    await user.click(rgaa());
    expect(rgaa()).toBeChecked();
    await user.click(start());
    await waitFor(() => expect(createAuditAction).toHaveBeenCalled());
    const form = vi.mocked(createAuditAction).mock.lastCall![1] as FormData;
    expect(Object.fromEntries(form)).toEqual({ projectId: "p1", libraryId: "l1" });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("shows a library field error", async () => {
    vi.mocked(createAuditAction).mockResolvedValue({
      ok: false,
      error: "validation",
      fieldErrors: { libraryId: ["pick_one"] },
    });
    const { user } = setup();
    await user.click(rgaa());
    await user.click(start());
    expect(await screen.findByText("pick_one")).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts other errors", async () => {
    vi.mocked(createAuditAction).mockResolvedValue({ ok: false, error: "library_empty" });
    const { user } = setup();
    await user.click(rgaa());
    await user.click(start());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.library_empty));
  });
});
