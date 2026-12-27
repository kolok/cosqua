import { screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { LibraryActions } from "@/components/libraries/library-actions";
import { deleteLibraryAction, updateLibraryAction } from "@/server/actions/libraries";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/libraries", () => ({
  createLibraryAction: vi.fn(),
  deleteLibraryAction: vi.fn(),
  updateLibraryAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.libraries;
const c = messages.common;
const library = { id: "l1", name: "RGAA", description: "Desc", tags: ["a11y", "web"] };

function setup(editable = true) {
  return renderUi(
    <LibraryActions library={library} scope="org" editable={editable} importHref="/imp" />,
  );
}
async function openMenu(user: ReturnType<typeof setup>["user"], item: string) {
  await user.click(screen.getByRole("button", { name: c.actions }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

describe("LibraryActions", () => {
  it("only offers the export to readers", () => {
    setup(false);
    expect(screen.getByRole("link", { name: t.export })).toHaveAttribute(
      "href",
      "/api/libraries/l1/export",
    );
    expect(screen.queryByRole("button", { name: c.actions })).not.toBeInTheDocument();
  });

  it("links to the import page from the menu", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: c.actions }));
    expect(await screen.findByRole("menuitem", { name: t.importInto })).toHaveAttribute(
      "href",
      "/imp",
    );
  });

  it("edits the library in a dialog closed once saved", async () => {
    vi.mocked(updateLibraryAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = setup();
    await openMenu(user, c.edit);
    expect(screen.getByRole("dialog")).toHaveTextContent(t.edit);
    await user.click(screen.getByRole("button", { name: c.save }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const form = vi.mocked(updateLibraryAction).mock.lastCall![1] as FormData;
    expect(Object.fromEntries(form)).toEqual({
      scope: "org",
      id: "l1",
      name: "RGAA",
      description: "Desc",
      tags: "a11y, web",
    });
    expect(toast.success).toHaveBeenCalledWith(t.saved);
  });

  it("closes the edit dialog on Escape", async () => {
    const { user } = setup();
    await openMenu(user, c.edit);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(updateLibraryAction).not.toHaveBeenCalled();
  });

  it("deletes after confirmation, keeping the dialog on failure", async () => {
    vi.mocked(deleteLibraryAction).mockResolvedValue({ ok: false, error: "library_in_use" });
    const { user } = setup();
    await openMenu(user, c.delete);
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      t.deleteText.replace("{name}", "RGAA"),
    );
    await user.click(screen.getByRole("button", { name: c.delete }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.library_in_use));
    expect(deleteLibraryAction).toHaveBeenCalledWith("l1");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: c.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});
