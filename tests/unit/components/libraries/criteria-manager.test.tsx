import { screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { CriteriaManager, type CriterionItem } from "@/components/libraries/criteria-manager";
import { deleteCriterionAction, saveCriterionAction } from "@/server/actions/libraries";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/libraries", () => ({
  deleteCriterionAction: vi.fn(),
  saveCriterionAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.criteria;
const c = messages.common;
const criteria: CriterionItem[] = [
  { id: "c1", publicId: "A-1", name: "Contrast", description: "Use **bold**", tags: ["a11y"] },
  { id: "c2", publicId: "B-2", name: "Passwords", description: "", tags: [] },
];
const sent = () => Object.fromEntries(vi.mocked(saveCriterionAction).mock.lastCall![1] as FormData);

function setup(editable = true, items = criteria) {
  return renderUi(<CriteriaManager libraryId="lib1" criteria={items} editable={editable} />);
}

async function openMenu(user: ReturnType<typeof setup>["user"], item: string) {
  await user.click(screen.getAllByRole("button", { name: c.actions })[0]);
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

describe("CriteriaManager", () => {
  it("filters by identifier, name and tag", async () => {
    const { user } = setup();
    const search = screen.getByPlaceholderText(t.search);
    expect(screen.getByText("2 sur 2")).toBeInTheDocument();
    for (const [query, kept, hidden] of [
      ["b-2", "Passwords", "Contrast"],
      ["contr", "Contrast", "Passwords"],
      [" A11Y ", "Contrast", "Passwords"],
    ]) {
      await user.clear(search);
      await user.type(search, query);
      expect(screen.getByText(kept)).toBeInTheDocument();
      expect(screen.queryByText(hidden)).not.toBeInTheDocument();
      expect(screen.getByText("1 sur 2")).toBeInTheDocument();
    }
  });

  it("expands one description at a time, or says there is none", async () => {
    const { user } = setup();
    const first = screen.getByRole("button", { name: /Contrast/ });
    await user.click(first);
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("bold").tagName).toBe("STRONG");
    await user.click(screen.getByRole("button", { name: /Passwords/ }));
    expect(screen.queryByText("bold")).not.toBeInTheDocument();
    expect(screen.getByText(t.noDescription)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Passwords/ }));
    expect(screen.queryByText(t.noDescription)).not.toBeInTheDocument();
  });

  it("hides every edition control from readers", () => {
    setup(false);
    expect(screen.queryByRole("button", { name: t.new })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: c.actions })).not.toBeInTheDocument();
  });

  it.each([
    [true, t.emptyEditable],
    [false, t.emptyText],
  ])("shows the empty state (editable: %s)", (editable, text) => {
    setup(editable, []);
    expect(screen.getByText(t.emptyTitle)).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("creates a criterion then closes the dialog", async () => {
    vi.mocked(saveCriterionAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: t.new }));
    await user.type(screen.getByLabelText(new RegExp(t.publicId)), "C-3");
    await user.type(screen.getByLabelText(new RegExp(t.name)), "Backups");
    await user.type(screen.getByLabelText(t.description), "Daily");
    await user.type(screen.getByLabelText(messages.libraries.tags), "ops, data");
    await user.click(screen.getByRole("button", { name: c.save }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent()).toEqual({
      libraryId: "lib1",
      publicId: "C-3",
      name: "Backups",
      description: "Daily",
      tags: "ops, data",
    });
    expect(toast.success).toHaveBeenCalledWith(t.saved);
  });

  it("edits an existing criterion and shows field errors", async () => {
    vi.mocked(saveCriterionAction).mockResolvedValue({
      ok: false,
      error: "validation",
      fieldErrors: { publicId: ["required"] },
    });
    const { user } = setup();
    await openMenu(user, c.edit);
    expect(screen.getByRole("heading", { name: t.edit })).toBeInTheDocument();
    expect(screen.getByLabelText(new RegExp(t.name))).toHaveValue("Contrast");
    expect(screen.getByLabelText(messages.libraries.tags)).toHaveValue("a11y");
    await user.click(screen.getByRole("button", { name: c.save }));
    await waitFor(() => expect(sent()).toMatchObject({ id: "c1", publicId: "A-1" }));
    const validation: Record<string, string> = messages.validation;
    expect(await screen.findByText(validation.required ?? "required")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts errors that concern no field, and can be cancelled or dismissed", async () => {
    vi.mocked(saveCriterionAction).mockResolvedValue({ ok: false, error: "conflict" });
    const { user } = setup();
    await openMenu(user, c.edit);
    await user.click(screen.getByRole("button", { name: c.save }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.conflict));
    await user.click(screen.getByRole("button", { name: c.cancel }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: t.new }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("deletes a criterion after confirmation", async () => {
    vi.mocked(deleteCriterionAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = setup();
    await openMenu(user, c.delete);
    expect(screen.getByRole("alertdialog")).toHaveTextContent(t.deleteText.replace("{id}", "A-1"));
    expect(deleteCriterionAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: c.delete }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(deleteCriterionAction).toHaveBeenCalledWith("c1");
    expect(toast.success).toHaveBeenCalledWith(t.deleted);
  });

  it("deletes nothing when the confirmation is cancelled", async () => {
    const { user } = setup();
    await openMenu(user, c.delete);
    await user.click(screen.getByRole("button", { name: c.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(deleteCriterionAction).not.toHaveBeenCalled();
  });
});
