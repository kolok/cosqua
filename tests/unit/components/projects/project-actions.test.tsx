import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { ProjectActions } from "@/components/projects/project-actions";
import { deleteProjectAction } from "@/server/actions/projects";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/projects", () => ({ deleteProjectAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const project = { id: "pr1", slug: "site", name: "Site" };
const c = messages.common;

async function openMenu(canUpdate: boolean, canDelete: boolean) {
  const view = renderUi(
    <ProjectActions project={project} canUpdate={canUpdate} canDelete={canDelete} />,
  );
  await view.user.click(screen.getByRole("button", { name: c.actions }));
  await screen.findByRole("menu");
  return view;
}

describe("ProjectActions", () => {
  it("renders nothing without any permission", () => {
    const { container } = renderUi(
      <ProjectActions project={project} canUpdate={false} canDelete={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("only links to the edition with the update permission", async () => {
    await openMenu(true, false);
    expect(screen.getByRole("menuitem", { name: c.edit })).toHaveAttribute(
      "href",
      "/projects/site/edit",
    );
    expect(screen.queryByRole("menuitem", { name: c.delete })).not.toBeInTheDocument();
  });

  it("only offers the deletion with the delete permission", async () => {
    await openMenu(false, true);
    expect(screen.queryByRole("menuitem", { name: c.edit })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: c.delete })).toBeInTheDocument();
  });

  it.each([
    [c.cancel, 0],
    [c.delete, 1],
  ])("asks for confirmation, then %s", async (answer, calls) => {
    vi.mocked(deleteProjectAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = await openMenu(false, true);
    await user.click(screen.getByRole("menuitem", { name: c.delete }));
    const dialog = within(
      await screen.findByRole("alertdialog", { name: messages.projects.deleteTitle }),
    );
    expect(dialog.getByText(/Le projet « Site »/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: answer }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(deleteProjectAction).toHaveBeenCalledTimes(calls);
    if (calls) expect(deleteProjectAction).toHaveBeenCalledWith("pr1");
  });

  it("toasts a refused deletion", async () => {
    vi.mocked(deleteProjectAction).mockResolvedValue({ ok: false, error: "forbidden" });
    const { user } = await openMenu(false, true);
    await user.click(screen.getByRole("menuitem", { name: c.delete }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: c.delete }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.forbidden));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});
