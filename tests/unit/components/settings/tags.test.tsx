import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { TagsManager } from "@/components/settings/tags";
import { deleteTagAction, saveTagAction } from "@/server/actions/tags";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/tags", () => ({ deleteTagAction: vi.fn(), saveTagAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.tags;
const ok = { ok: true, data: undefined } as const;
const tags = [
  { id: "t1", name: "rgaa", usage: 0 },
  { id: "t2", name: "owasp", usage: 3 },
];
const sent = () =>
  Object.fromEntries(vi.mocked(saveTagAction).mock.lastCall!.at(-1) as unknown as FormData);
const row = (name: string) => within(screen.getByText(name).closest("li")!);

describe("TagsManager", () => {
  it("shows an empty state", () => {
    renderUi(<TagsManager tags={[]} />);
    expect(screen.getByText(t.emptyTitle)).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows each tag with its usage", () => {
    renderUi(<TagsManager tags={tags} />);
    expect(row("rgaa").getByText("inutilisé")).toBeInTheDocument();
    expect(row("owasp").getByText("3 utilisations")).toBeInTheDocument();
  });

  it("adds a tag, toasts and empties the field", async () => {
    vi.mocked(saveTagAction).mockResolvedValue(ok);
    const { user } = renderUi(<TagsManager tags={[]} />);
    const input = screen.getByRole("textbox", { name: t.name });
    await user.type(input, "seo");
    await user.click(screen.getByRole("button", { name: t.add }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(t.saved));
    expect(sent()).toEqual({ name: "seo" });
    expect(input).toHaveValue("");
  });

  it.each([
    [{ name: ["name_taken"] }, messages.validation.name_taken],
    [{ _: ["required"] }, messages.validation.required],
  ])("shows the field error %j", async (fieldErrors, message) => {
    vi.mocked(saveTagAction).mockResolvedValue({ ok: false, error: "validation", fieldErrors });
    const { user } = renderUi(<TagsManager tags={[]} />);
    await user.type(screen.getByRole("textbox"), "seo");
    await user.click(screen.getByRole("button", { name: t.add }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts errors that concern no field", async () => {
    vi.mocked(saveTagAction).mockResolvedValue({ ok: false, error: "forbidden" });
    const { user } = renderUi(<TagsManager tags={[]} />);
    await user.type(screen.getByRole("textbox"), "seo");
    await user.click(screen.getByRole("button", { name: t.add }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.forbidden));
  });

  it("renames a tag in place and closes the editor", async () => {
    vi.mocked(saveTagAction).mockResolvedValue(ok);
    const { user } = renderUi(<TagsManager tags={tags} />);
    await user.click(row("rgaa").getByRole("button", { name: t.rename }));
    const input = screen.getByDisplayValue("rgaa");
    expect(input).toHaveFocus();
    await user.clear(input);
    await user.type(input, "a11y");
    await user.click(screen.getByRole("button", { name: messages.common.save }));
    await waitFor(() => expect(screen.queryByDisplayValue("a11y")).not.toBeInTheDocument());
    expect(sent()).toEqual({ id: "t1", name: "a11y" });
    expect(toast.success).toHaveBeenCalledWith(t.saved);
  });

  it("cancels a rename without saving", async () => {
    const { user } = renderUi(<TagsManager tags={tags} />);
    await user.click(row("rgaa").getByRole("button", { name: t.rename }));
    await user.click(screen.getByRole("button", { name: messages.common.cancel }));
    expect(screen.getByText("rgaa")).toBeInTheDocument();
    expect(saveTagAction).not.toHaveBeenCalled();
  });

  it("deletes a tag only once confirmed", async () => {
    vi.mocked(deleteTagAction).mockResolvedValue(ok);
    const { user } = renderUi(<TagsManager tags={tags} />);
    const ask = async () => {
      await user.click(row("owasp").getByRole("button", { name: t.delete }));
      return within(await screen.findByRole("alertdialog", { name: t.deleteTitle }));
    };
    let dialog = await ask();
    expect(dialog.getByText("Le tag « owasp » sera retiré de tous les critères.")).toBeVisible();
    await user.click(dialog.getByRole("button", { name: messages.common.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(deleteTagAction).not.toHaveBeenCalled();

    dialog = await ask();
    await user.click(dialog.getByRole("button", { name: messages.common.confirm }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(t.deleted));
    expect(deleteTagAction).toHaveBeenCalledWith("t2");
  });
});
