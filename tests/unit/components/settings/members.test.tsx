import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { Members, type MemberRow } from "@/components/settings/members";
import {
  addMemberAction,
  changeMemberRoleAction,
  removeMemberAction,
} from "@/server/actions/members";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/members", () => ({
  addMemberAction: vi.fn(),
  changeMemberRoleAction: vi.fn(),
  removeMemberAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.members;
const ok = { ok: true, data: undefined } as const;
const members: MemberRow[] = [
  {
    id: "m1",
    role: "ADMIN",
    user: { id: "u1", name: "Ada Lovelace", email: "ada@example.test", image: null },
  },
  {
    id: "m2",
    role: "READER",
    user: {
      id: "u2",
      name: null,
      email: "bob@example.test",
      image: "https://example.test/b.png",
    },
  },
];
const row = (email: string) =>
  within(screen.getAllByText(email).at(-1)!.closest("li") as HTMLElement);
const setup = (canManage = true) =>
  renderUi(<Members members={members} currentUserId="u1" canManage={canManage} />);

describe("Members list", () => {
  it("shows names, initials, the current user and the role descriptions", () => {
    setup();
    const me = row("ada@example.test");
    expect(me.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(me.getByText("AL")).toBeInTheDocument();
    expect(me.getByText(t.you)).toBeInTheDocument();
    expect(row("bob@example.test").queryByText(t.you)).not.toBeInTheDocument();
    expect(screen.getByText(messages.roles.READER_desc)).toBeInTheDocument();
  });

  it("is read-only without the management permission", () => {
    setup(false);
    expect(screen.queryByRole("heading", { name: t.addTitle })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.remove })).not.toBeInTheDocument();
    expect(row("bob@example.test").getByText(messages.roles.READER)).toBeInTheDocument();
  });

  it("does not let users remove themselves", () => {
    setup();
    expect(
      row("ada@example.test").queryByRole("button", { name: t.remove }),
    ).not.toBeInTheDocument();
    expect(row("bob@example.test").getByRole("button", { name: t.remove })).toBeInTheDocument();
  });
});

describe("Members role and removal", () => {
  it.each([
    [ok, "success", t.roleChanged],
    [{ ok: false, error: "last_admin" }, "error", messages.errors.last_admin],
  ] as const)("changes a role (%j)", async (result, kind, message) => {
    vi.mocked(changeMemberRoleAction).mockResolvedValue(result);
    const { user } = setup();
    await user.selectOptions(row("bob@example.test").getByRole("combobox"), "WRITER");
    await waitFor(() => expect(toast[kind]).toHaveBeenCalledWith(message));
    expect(changeMemberRoleAction).toHaveBeenCalledWith("m2", "WRITER");
  });

  it("removes a member only once confirmed", async () => {
    vi.mocked(removeMemberAction).mockResolvedValue(ok);
    const { user } = setup();
    const ask = async () => {
      await user.click(row("bob@example.test").getByRole("button", { name: t.remove }));
      return within(await screen.findByRole("alertdialog", { name: t.removeTitle }));
    };
    let dialog = await ask();
    expect(
      dialog.getByText("bob@example.test perdra l'accès à l'organisation."),
    ).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: messages.common.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(removeMemberAction).not.toHaveBeenCalled();

    dialog = await ask();
    await user.click(dialog.getByRole("button", { name: t.remove }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(t.removed));
    expect(removeMemberAction).toHaveBeenCalledWith("m2");
  });

  it("keeps the dialog open when removal fails", async () => {
    vi.mocked(removeMemberAction).mockResolvedValue({ ok: false, error: "last_admin" });
    const { user } = setup();
    await user.click(row("bob@example.test").getByRole("button", { name: t.remove }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: t.remove }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.last_admin));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

describe("Members addition form", () => {
  async function submit(role?: string) {
    const { user } = setup();
    const email = screen.getByRole("textbox", { name: messages.auth.email });
    await user.type(email, "new@example.test");
    const form = within(email.closest("form")!);
    if (role) await user.selectOptions(form.getByRole("combobox"), role);
    await user.click(form.getByRole("button", { name: t.add }));
    return email;
  }
  const sent = () =>
    Object.fromEntries(vi.mocked(addMemberAction).mock.lastCall!.at(-1) as unknown as FormData);

  it("adds a contributor by default, toasts and empties the field", async () => {
    vi.mocked(addMemberAction).mockResolvedValue(ok);
    const email = await submit();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(t.added));
    expect(sent()).toEqual({ email: "new@example.test", role: "WRITER" });
    expect(email).toHaveValue("");
  });

  it("shows the email error without a toast", async () => {
    vi.mocked(addMemberAction).mockResolvedValue({
      ok: false,
      error: "user_not_found",
      fieldErrors: { email: ["user_not_found"] },
    });
    const email = await submit("ADMIN");
    expect(await screen.findByText(messages.validation.user_not_found)).toBeInTheDocument();
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(sent()).toMatchObject({ role: "ADMIN" });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts errors that concern no field", async () => {
    vi.mocked(addMemberAction).mockResolvedValue({ ok: false, error: "forbidden" });
    await submit();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.forbidden));
  });
});
