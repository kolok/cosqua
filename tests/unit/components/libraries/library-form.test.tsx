import { screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { LibraryForm } from "@/components/libraries/library-form";
import { createLibraryAction, updateLibraryAction } from "@/server/actions/libraries";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/libraries", () => ({
  createLibraryAction: vi.fn(),
  updateLibraryAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.libraries;
const name = () => screen.getByLabelText(new RegExp(t.name));
const create = () => screen.getByRole("button", { name: t.create });

describe("LibraryForm", () => {
  it("creates a library with the typed values", async () => {
    vi.mocked(createLibraryAction).mockResolvedValue({ ok: true, data: undefined });
    const onSaved = vi.fn();
    const { user } = renderUi(<LibraryForm scope="global" onSaved={onSaved} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    await user.type(name(), "RGAA");
    await user.type(screen.getByLabelText(t.description), "Desc");
    await user.type(screen.getByLabelText(t.tags), "a11y");
    await user.click(create());
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const form = vi.mocked(createLibraryAction).mock.lastCall![1] as FormData;
    expect(Object.fromEntries(form)).toEqual({
      scope: "global",
      name: "RGAA",
      description: "Desc",
      tags: "a11y",
    });
    expect(toast.success).toHaveBeenCalledWith(t.saved);
    expect(updateLibraryAction).not.toHaveBeenCalled();
  });

  it("shows field errors without a toast", async () => {
    vi.mocked(createLibraryAction).mockResolvedValue({
      ok: false,
      error: "validation",
      fieldErrors: { name: ["name_error"], description: ["desc_error"], tags: ["tags_error"] },
    });
    const { user } = renderUi(<LibraryForm scope="org" />);
    await user.type(name(), "R");
    await user.click(create());
    for (const code of ["name_error", "desc_error", "tags_error"])
      expect(await screen.findByText(code)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts other errors and offers to cancel", async () => {
    vi.mocked(updateLibraryAction).mockResolvedValue({ ok: false, error: "forbidden" });
    const { user } = renderUi(
      <LibraryForm
        scope="org"
        cancelHref="/libraries"
        library={{ id: "l1", name: "RGAA", description: "", tags: [] }}
      />,
    );
    expect(screen.getByRole("link", { name: messages.common.cancel })).toHaveAttribute(
      "href",
      "/libraries",
    );
    await user.click(screen.getByRole("button", { name: messages.common.save }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.forbidden));
    expect(toast.success).not.toHaveBeenCalled();
  });
});
