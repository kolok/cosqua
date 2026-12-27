import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { OrganizationPreferences } from "@/components/settings/organization-danger-zone";
import { leaveOrganizationAction } from "@/server/actions/members";
import {
  deleteOrganizationAction,
  setDefaultOrganizationAction,
} from "@/server/actions/organizations";
import { router } from "../../helpers/navigation";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/members", () => ({ leaveOrganizationAction: vi.fn() }));
vi.mock("@/server/actions/organizations", () => ({
  deleteOrganizationAction: vi.fn(),
  setDefaultOrganizationAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.organization;
const ok = { ok: true, data: undefined } as const;
const setup = (props: { isDefault?: boolean; canDelete?: boolean } = {}) =>
  renderUi(<OrganizationPreferences name="Org One" isDefault={false} canDelete {...props} />);

async function confirm(
  user: ReturnType<typeof renderUi>["user"],
  trigger: string,
  title: string,
  answer = trigger,
) {
  await user.click(screen.getByRole("button", { name: trigger }));
  const dialog = within(await screen.findByRole("alertdialog", { name: title }));
  await user.click(dialog.getByRole("button", { name: answer }));
}

describe("OrganizationPreferences", () => {
  it("hides the make-default button on the default organization", () => {
    setup({ isDefault: true });
    expect(screen.getByText(t.isDefault)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.makeDefault })).not.toBeInTheDocument();
  });

  it("hides the deletion without permission", () => {
    setup({ canDelete: false });
    expect(screen.getByRole("button", { name: t.leave })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.delete })).not.toBeInTheDocument();
  });

  it.each([
    [ok, "success", t.defaultSet],
    [{ ok: false, error: "forbidden" }, "error", messages.errors.forbidden],
  ] as const)("makes the organization the default (%j)", async (result, kind, message) => {
    vi.mocked(setDefaultOrganizationAction).mockResolvedValue(result);
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: t.makeDefault }));
    await waitFor(() => expect(toast[kind]).toHaveBeenCalledWith(message));
    expect(setDefaultOrganizationAction).toHaveBeenCalledOnce();
  });

  it("leaves once confirmed and goes to the dashboard", async () => {
    vi.mocked(leaveOrganizationAction).mockResolvedValue(ok);
    const { user } = setup();
    await confirm(user, t.leave, t.leaveTitle);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard"));
    expect(router.refresh).toHaveBeenCalled();
  });

  it("stays when leaving fails", async () => {
    vi.mocked(leaveOrganizationAction).mockResolvedValue({ ok: false, error: "last_admin" });
    const { user } = setup();
    await confirm(user, t.leave, t.leaveTitle);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.last_admin));
    expect(router.push).not.toHaveBeenCalled();
  });

  it("does nothing when a confirmation is cancelled", async () => {
    const { user } = setup();
    await confirm(user, t.leave, t.leaveTitle, messages.common.cancel);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await confirm(user, t.delete, t.deleteTitle, messages.common.cancel);
    expect(leaveOrganizationAction).not.toHaveBeenCalled();
    expect(deleteOrganizationAction).not.toHaveBeenCalled();
  });

  it("deletes once confirmed", async () => {
    vi.mocked(deleteOrganizationAction).mockResolvedValue(ok);
    const { user } = setup();
    await confirm(user, t.delete, t.deleteTitle);
    await waitFor(() => expect(deleteOrganizationAction).toHaveBeenCalledOnce());
  });
});
