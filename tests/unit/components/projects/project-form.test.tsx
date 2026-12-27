import { screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { ProjectForm } from "@/components/projects/project-form";
import { createProjectAction, updateProjectAction } from "@/server/actions/projects";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/projects", () => ({
  createProjectAction: vi.fn(),
  updateProjectAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.projects;
const project = { id: "pr1", name: "Site", description: "Vitrine" };
const name = () => screen.getByRole("textbox", { name: new RegExp(`^${t.name}`) });
const description = () => screen.getByRole("textbox", { name: t.description });
const sent = (action: typeof createProjectAction) =>
  Object.fromEntries(vi.mocked(action).mock.lastCall!.at(-1) as unknown as FormData);

describe("ProjectForm", () => {
  it("creates a project and links back on cancel", async () => {
    vi.mocked(createProjectAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = renderUi(<ProjectForm cancelHref="/projects" />);
    expect(screen.getByRole("link", { name: messages.common.cancel })).toHaveAttribute(
      "href",
      "/projects",
    );
    await user.type(name(), "Site");
    await user.type(description(), "Vitrine");
    await user.click(screen.getByRole("button", { name: t.create }));
    await waitFor(() => expect(createProjectAction).toHaveBeenCalled());
    expect(sent(createProjectAction)).toEqual({ name: "Site", description: "Vitrine" });
    expect(updateProjectAction).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("updates an existing project", async () => {
    vi.mocked(updateProjectAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = renderUi(<ProjectForm project={project} cancelHref="/projects/site" />);
    expect(description()).toHaveValue("Vitrine");
    await user.type(name(), " web");
    await user.click(screen.getByRole("button", { name: messages.common.save }));
    await waitFor(() => expect(updateProjectAction).toHaveBeenCalled());
    expect(sent(updateProjectAction)).toEqual({
      id: "pr1",
      name: "Site web",
      description: "Vitrine",
    });
    expect(createProjectAction).not.toHaveBeenCalled();
  });

  it("shows field errors without a toast", async () => {
    vi.mocked(createProjectAction).mockResolvedValue({
      ok: false,
      error: "validation",
      fieldErrors: { name: ["name_taken"], description: ["too_long"] },
    });
    const { user } = renderUi(<ProjectForm cancelHref="/projects" />);
    await user.type(name(), "Site");
    await user.click(screen.getByRole("button", { name: t.create }));
    expect(await screen.findByText(messages.validation.name_taken)).toBeInTheDocument();
    expect(screen.getByText(messages.validation.too_long)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts errors that concern no field", async () => {
    vi.mocked(createProjectAction).mockResolvedValue({ ok: false, error: "forbidden" });
    const { user } = renderUi(<ProjectForm cancelHref="/projects" />);
    await user.type(name(), "Site");
    await user.click(screen.getByRole("button", { name: t.create }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.forbidden));
  });
});
