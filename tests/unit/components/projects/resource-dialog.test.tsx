import { screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import {
  RESOURCE_TYPES,
  ResourceDialog,
  type ResourceValue,
} from "@/components/projects/resource-dialog";
import { saveResourceAction } from "@/server/actions/resources";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/resources", () => ({ saveResourceAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.resources;
const resource: ResourceValue = {
  id: "r1",
  name: "API",
  type: "BACKEND_CODE",
  url: "https://example.test/api",
  description: "Service",
};
const field = (label: string) => screen.getByLabelText(new RegExp(`^${label}\\*?$`));
const sent = () =>
  Object.fromEntries(vi.mocked(saveResourceAction).mock.lastCall!.at(-1) as unknown as FormData);

function setup(value?: ResourceValue) {
  const onOpenChange = vi.fn<(open: boolean) => void>();
  const view = renderUi(
    <ResourceDialog projectId="pr1" resource={value} open onOpenChange={onOpenChange} />,
  );
  return { ...view, onOpenChange };
}

async function fillAndSave(user: ReturnType<typeof renderUi>["user"]) {
  await user.type(field(t.name), "Front");
  await user.selectOptions(field(t.type), "FRONTEND_CODE");
  await user.click(screen.getByRole("button", { name: messages.common.save }));
}

describe("RESOURCE_TYPES", () => {
  it("has a label for each type", () => {
    expect(Object.keys(messages.resourceTypes).sort()).toEqual([...RESOURCE_TYPES].sort());
  });
});

describe("ResourceDialog", () => {
  it("renders nothing while closed", () => {
    renderUi(<ResourceDialog projectId="pr1" open={false} onOpenChange={() => {}} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("creates a resource, toasts and closes", async () => {
    vi.mocked(saveResourceAction).mockResolvedValue({ ok: true, data: undefined });
    const { user, onOpenChange } = setup();
    expect(screen.getByRole("dialog", { name: t.new })).toBeInTheDocument();
    expect(field(t.type)).toHaveValue("");
    await fillAndSave(user);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(toast.success).toHaveBeenCalledWith(t.saved);
    expect(sent()).toEqual({
      projectId: "pr1",
      name: "Front",
      type: "FRONTEND_CODE",
      url: "",
      description: "",
    });
  });

  it("prefills the edited resource and sends its id", async () => {
    vi.mocked(saveResourceAction).mockResolvedValue({ ok: true, data: undefined });
    const { user } = setup(resource);
    expect(screen.getByRole("dialog", { name: t.edit })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: messages.common.save }));
    await waitFor(() => expect(saveResourceAction).toHaveBeenCalled());
    expect(sent()).toEqual({ projectId: "pr1", ...resource });
  });

  it("shows field errors and stays open", async () => {
    vi.mocked(saveResourceAction).mockResolvedValue({
      ok: false,
      error: "validation",
      fieldErrors: {
        name: ["too_long"],
        type: ["required"],
        url: ["invalid_url"],
        description: ["invalid_type"],
      },
    });
    const { user, onOpenChange } = setup();
    await fillAndSave(user);
    for (const code of ["too_long", "required", "invalid_url", "invalid_type"] as const)
      expect(await screen.findByText(messages.validation[code])).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts errors that concern no field", async () => {
    vi.mocked(saveResourceAction).mockResolvedValue({ ok: false, error: "not_found" });
    const { user, onOpenChange } = setup();
    await fillAndSave(user);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.not_found));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes on cancel without saving", async () => {
    const { user, onOpenChange } = setup();
    await user.click(screen.getByRole("button", { name: messages.common.cancel }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(saveResourceAction).not.toHaveBeenCalled();
  });
});
