import { screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { AuditActions } from "@/components/audit/audit-actions";
import { deleteAuditAction, setAuditStatusAction } from "@/server/actions/audits";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/audits", () => ({
  deleteAuditAction: vi.fn(),
  setAuditStatusAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.audits;
const c = messages.common;

function setup(props: Partial<React.ComponentProps<typeof AuditActions>> = {}) {
  return renderUi(
    <AuditActions
      audit={{ id: "a1", name: "Q3", status: "ACTIVE" }}
      canUpdate
      canDelete
      {...props}
    />,
  );
}
async function openMenu(user: ReturnType<typeof setup>["user"]) {
  await user.click(screen.getByRole("button", { name: c.actions }));
  await screen.findByRole("menu");
}

describe("AuditActions", () => {
  it("renders nothing without any permission", () => {
    const { container } = setup({ canUpdate: false, canDelete: false });
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    [true, false, [t.archive]],
    [false, true, [c.delete]],
  ])("shows only what is allowed (update %s, delete %s)", async (canUpdate, canDelete, items) => {
    const { user } = setup({ canUpdate, canDelete, variant: "outline" });
    await openMenu(user);
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent?.trim())).toEqual(items);
  });

  it.each([
    ["ACTIVE", t.archive, t.archiveTitle, "ARCHIVED", t.archived],
    ["ARCHIVED", t.unarchive, t.unarchiveTitle, "ACTIVE", t.unarchived],
  ] as const)("changes the status of an %s audit", async (status, label, title, next, done) => {
    vi.mocked(setAuditStatusAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = setup({ audit: { id: "a1", name: "Q3", status } });
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: label }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(title);
    await user.click(screen.getByRole("button", { name: label }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(setAuditStatusAction).toHaveBeenCalledWith("a1", next);
    expect(toast.success).toHaveBeenCalledWith(done);
  });

  it("can cancel the archive confirmation", async () => {
    const { user } = setup();
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: t.archive }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      t.archiveText.replace("{name}", "Q3"),
    );
    await user.click(screen.getByRole("button", { name: c.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(setAuditStatusAction).not.toHaveBeenCalled();
  });

  it("deletes after confirmation", async () => {
    vi.mocked(deleteAuditAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = setup();
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: c.delete }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(t.deleteText.replace("{name}", "Q3"));
    await user.click(screen.getByRole("button", { name: c.delete }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(deleteAuditAction).toHaveBeenCalledWith("a1");
  });

  it("closes the delete confirmation on cancel", async () => {
    const { user } = setup();
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: c.delete }));
    await user.click(screen.getByRole("button", { name: c.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(deleteAuditAction).not.toHaveBeenCalled();
  });
});
