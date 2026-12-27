import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import type { ResourceValue } from "@/components/projects/resource-dialog";
import { ResourceList } from "@/components/projects/resource-list";
import { deleteResourceAction, saveResourceAction } from "@/server/actions/resources";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/resources", () => ({
  deleteResourceAction: vi.fn(),
  saveResourceAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.resources;
const c = messages.common;
const resources: ResourceValue[] = [
  {
    id: "r1",
    name: "API",
    type: "BACKEND_CODE",
    url: "https://example.test/api",
    description: "Service",
  },
  { id: "r2", name: "Docs", type: "BUSINESS_DOCUMENTATION", url: "", description: "" },
];
const all = { canCreate: true, canUpdate: true, canDelete: true };
const setup = (props: Partial<typeof all> = {}, list = resources) =>
  renderUi(<ResourceList projectId="pr1" resources={list} {...all} {...props} />);
const row = (name: string) => within(screen.getByText(name).closest("li")!);

async function openMenu(user: ReturnType<typeof renderUi>["user"], name: string) {
  await user.click(row(name).getByRole("button", { name: c.actions }));
  await screen.findByRole("menu");
}

describe("ResourceList", () => {
  it.each([true, false])("shows an empty state (canCreate=%s)", (canCreate) => {
    setup({ canCreate }, []);
    expect(screen.getByText(t.emptyTitle)).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: t.new })).toHaveLength(canCreate ? 1 : 0);
  });

  it("lists type, link and description", () => {
    setup();
    const api = row("API");
    expect(api.getByText(messages.resourceTypes.BACKEND_CODE)).toBeInTheDocument();
    expect(api.getByRole("link")).toHaveAttribute("href", "https://example.test/api");
    expect(api.getByRole("link")).toHaveAttribute("rel", "noreferrer noopener");
    expect(api.getByText("Service")).toBeInTheDocument();
    expect(row("Docs").queryByRole("link")).not.toBeInTheDocument();
  });

  it("hides every control without permissions", () => {
    setup({ canCreate: false, canUpdate: false, canDelete: false });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    [{ canDelete: false }, c.edit, c.delete],
    [{ canUpdate: false }, c.delete, c.edit],
  ])("limits the menu to the permissions %j", async (props, shown, hidden) => {
    const { user } = setup(props);
    await openMenu(user, "API");
    expect(screen.getByRole("menuitem", { name: shown })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: hidden })).not.toBeInTheDocument();
  });

  it("opens an empty creation dialog that can be cancelled", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: t.new }));
    const dialog = within(await screen.findByRole("dialog", { name: t.new }));
    expect(dialog.getByLabelText(new RegExp(`^${t.name}`))).toHaveValue("");
    await user.click(dialog.getByRole("button", { name: c.cancel }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("edits the chosen resource and closes once saved", async () => {
    vi.mocked(saveResourceAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = setup();
    await openMenu(user, "Docs");
    await user.click(screen.getByRole("menuitem", { name: c.edit }));
    const dialog = within(await screen.findByRole("dialog", { name: t.edit }));
    expect(dialog.getByLabelText(new RegExp(`^${t.name}`))).toHaveValue("Docs");
    await user.click(dialog.getByRole("button", { name: c.save }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const data = vi.mocked(saveResourceAction).mock.lastCall!.at(-1) as unknown as FormData;
    expect(data.get("id")).toBe("r2");
    expect(data.get("projectId")).toBe("pr1");
  });

  it("deletes only once confirmed", async () => {
    vi.mocked(deleteResourceAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = setup();
    const ask = async () => {
      await openMenu(user, "API");
      await user.click(screen.getByRole("menuitem", { name: c.delete }));
      return within(await screen.findByRole("alertdialog", { name: t.deleteTitle }));
    };
    let dialog = await ask();
    expect(dialog.getByText("La ressource « API » sera supprimée.")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: c.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(deleteResourceAction).not.toHaveBeenCalled();

    dialog = await ask();
    await user.click(dialog.getByRole("button", { name: c.delete }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(t.deleted));
    expect(deleteResourceAction).toHaveBeenCalledWith("r1");
  });
});
