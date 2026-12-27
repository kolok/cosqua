import { screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { OrganizationForm } from "@/components/org/organization-form";
import type { ActionResult } from "@/lib/action";
import { messages, renderUi } from "../helpers/render";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.organization;
type Props = React.ComponentProps<typeof OrganizationForm>;

function setup(result: ActionResult, props: Partial<Props> = {}) {
  const action = vi.fn<Props["action"]>(async () => result);
  const view = renderUi(
    <OrganizationForm action={action} submitLabel="Save" successMessage="Saved" {...props} />,
  );
  const submit = async () => {
    await view.user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(action).toHaveBeenCalled());
  };
  const sent = () => Object.fromEntries(action.mock.lastCall![1]);
  return { ...view, action, submit, sent };
}
const name = () => screen.getByLabelText(new RegExp(`^${t.name}`));
const description = () => screen.getByLabelText(t.description);

describe("OrganizationForm", () => {
  it("submits the typed values and toasts success", async () => {
    const { user, submit, sent } = setup({ ok: true, data: undefined });
    await user.type(name(), "Acme");
    await user.type(description(), "Audits");
    await submit();
    expect(sent()).toEqual({ name: "Acme", description: "Audits" });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Saved"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("starts from the initial values and stays silent without a success message", async () => {
    const { submit, sent } = setup(
      { ok: true, data: undefined },
      { initial: { name: "Org", description: "Desc" }, successMessage: undefined },
    );
    await submit();
    expect(sent()).toEqual({ name: "Org", description: "Desc" });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("does not submit without a name", async () => {
    const { user, action } = setup({ ok: true, data: undefined });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(name()).toBeInvalid();
    expect(action).not.toHaveBeenCalled();
  });

  it("shows field errors under the fields, without a toast", async () => {
    const { user, submit } = setup({
      ok: false,
      error: "validation",
      fieldErrors: { name: ["invalid_email"], description: ["password_too_short"] },
    });
    await user.type(name(), "Acme");
    await submit();
    expect(await screen.findByText(messages.validation.invalid_email)).toBeInTheDocument();
    expect(screen.getByText(messages.validation.password_too_short)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts errors that concern no field", async () => {
    const { user, submit } = setup({ ok: false, error: "unexpected" });
    await user.type(name(), "Acme");
    await submit();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.unexpected));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("is read only when disabled", () => {
    setup({ ok: true, data: undefined }, { disabled: true });
    expect(name()).toBeDisabled();
    expect(description()).toBeDisabled();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
