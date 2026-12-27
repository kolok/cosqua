import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { UsersTable, type AdminUserRow } from "@/components/admin/users-table";
import { setSuperAdminAction } from "@/server/actions/admin";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/admin", () => ({ setSuperAdminAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const users: AdminUserRow[] = [
  {
    id: "u1",
    name: "Ada",
    email: "ada@example.test",
    createdAt: "2026-03-05T10:00:00.000Z",
    isSuperAdmin: true,
    organizations: 2,
    providers: ["credentials", "github"],
  },
  {
    id: "u2",
    name: null,
    email: "bob@example.test",
    createdAt: "2026-04-01T10:00:00.000Z",
    isSuperAdmin: false,
    organizations: 0,
    providers: [],
  },
];
const row = (email: string) => within(screen.getByText(email).closest("tr")!);
const toggle = (email: string) =>
  row(email).getByRole("switch", { name: messages.admin.superAdmin });
const setup = () => renderUi(<UsersTable users={users} currentUserId="u1" />);

describe("UsersTable", () => {
  it("shows each account", () => {
    setup();
    const ada = row("ada@example.test");
    for (const text of ["Ada", "credentials", "github", "2", "5 mars 2026"])
      expect(ada.getByText(text)).toBeInTheDocument();
    expect(row("bob@example.test").getByText("—")).toBeInTheDocument();
    expect(toggle("ada@example.test")).toBeChecked();
    expect(toggle("bob@example.test")).not.toBeChecked();
  });

  it("does not let users change their own rights", async () => {
    const { user } = setup();
    expect(toggle("ada@example.test")).toHaveAttribute("aria-disabled", "true");
    await user.click(toggle("ada@example.test"));
    expect(setSuperAdminAction).not.toHaveBeenCalled();
  });

  it.each([
    [{ ok: true, data: undefined }, "success", messages.admin.updated],
    [{ ok: false, error: "forbidden" }, "error", messages.errors.forbidden],
  ] as const)("grants super-admin rights (%j)", async (result, kind, message) => {
    vi.mocked(setSuperAdminAction).mockResolvedValue(result);
    const { user } = setup();
    await user.click(toggle("bob@example.test"));
    await waitFor(() => expect(toast[kind]).toHaveBeenCalledWith(message));
    expect(setSuperAdminAction).toHaveBeenCalledWith("u2", true);
  });
});
