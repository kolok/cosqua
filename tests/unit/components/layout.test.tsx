import { screen, waitFor } from "@testing-library/react";
import { ThemeProvider, useTheme } from "next-themes";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Logo } from "@/components/layout/logo";
import { OrgSwitcher } from "@/components/layout/org-switcher";
import { Providers } from "@/components/layout/providers";
import { userInitials, UserMenu } from "@/components/layout/user-menu";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { logoutAction } from "@/server/actions/auth";
import { setLocaleAction, switchOrganizationAction } from "@/server/actions/preferences";
import { navigation, router } from "../helpers/navigation";
import { messages, renderUi } from "../helpers/render";

vi.mock("@/server/actions/auth", () => ({ logoutAction: vi.fn() }));
vi.mock("@/server/actions/preferences", () => ({
  setLocaleAction: vi.fn(),
  switchOrganizationAction: vi.fn(),
}));

const t = messages.nav;
const org = {
  current: { id: "o1", name: "Org One" },
  role: "ADMIN",
  organizations: [
    { id: "o1", name: "Org One", role: "ADMIN" },
    { id: "o2", name: "second big team", role: "READER" },
  ],
};

// Keeps jsdom from attempting a real navigation when a link is clicked.
const stopNavigation = (e: Event) => e.preventDefault();
beforeEach(() => {
  window.addEventListener("click", stopNavigation);
  // next-themes renders an inline <script>, which React 19 reports on client-only renders.
  const { error } = console;
  vi.spyOn(console, "error").mockImplementation((message: unknown, ...rest) => {
    if (!String(message).includes("Encountered a script tag")) error(message, ...rest);
  });
});
afterEach(() => window.removeEventListener("click", stopNavigation));

describe("Logo", () => {
  it("links home by default, or to the given href", () => {
    const { rerender } = renderUi(<Logo />);
    expect(screen.getByRole("link", { name: "COSQUA" })).toHaveAttribute("href", "/");
    rerender(<Logo href="/dashboard" className="extra" />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link")).toHaveClass("extra");
  });
});

describe("AppSidebar", () => {
  const show = (canManageOrg: boolean, isSuperAdmin: boolean) =>
    renderUi(
      <SidebarProvider>
        <AppSidebar org={org} canManageOrg={canManageOrg} isSuperAdmin={isSuperAdmin} />
        <SidebarTrigger />
      </SidebarProvider>,
    );
  const hrefs = () => screen.getAllByRole("link").map((a) => a.getAttribute("href"));
  const common = [
    "/dashboard",
    "/projects",
    "/libraries",
    "/settings/organization",
    "/settings/members",
  ];

  it("shows only the member entries to a plain member", () => {
    show(false, false);
    expect(hrefs()).toEqual(common);
    expect(screen.queryByText(t.platform)).not.toBeInTheDocument();
    expect(screen.getByText(t.settings)).toBeInTheDocument();
  });

  it("adds management and platform entries for an admin super-user", () => {
    show(true, true);
    expect(hrefs()).toEqual([
      ...common,
      "/settings/tags",
      "/settings/ai-providers",
      "/admin/libraries",
      "/admin/users",
    ]);
    expect(screen.getByText(t.platform)).toBeInTheDocument();
  });

  it.each(["/projects", "/projects/p1/audit"])("marks projects active on %s", (path) => {
    navigation.pathname = path;
    show(false, false);
    expect(screen.getByRole("link", { name: t.projects })).toHaveAttribute("data-active");
    expect(screen.getByRole("link", { name: t.dashboard })).not.toHaveAttribute("data-active");
  });

  it("does not mark a mere path prefix as active", () => {
    navigation.pathname = "/projects-archive";
    show(false, false);
    expect(screen.getByRole("link", { name: t.projects })).not.toHaveAttribute("data-active");
  });

  it("closes the mobile sheet after following a link", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { user } = show(false, false);
    await user.click(screen.getByRole("button", { name: "Toggle Sidebar" }));
    await user.click(screen.getByRole("link", { name: t.projects }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("OrgSwitcher", () => {
  async function open(props = org) {
    const view = renderUi(
      <SidebarProvider>
        <OrgSwitcher {...props} />
      </SidebarProvider>,
    );
    await view.user.click(screen.getByRole("button", { name: /Org One/ }));
    await screen.findByRole("menu");
    return view;
  }

  it("shows initials, the translated role and every organization", async () => {
    await open();
    expect(screen.getByRole("button", { hidden: true, name: /Org One/ })).toHaveTextContent(
      `OOOrg One${messages.roles.ADMIN}`,
    );
    expect(screen.getByRole("group", { name: t.organizations })).toBeInTheDocument();
    const current = screen.getByRole("menuitem", { name: /Org One/ });
    const other = screen.getByRole("menuitem", { name: /second big team/ });
    expect(current.querySelector("svg")).not.toBeNull();
    expect(other.querySelector("svg")).toBeNull();
    expect(other).toHaveTextContent(/^SB/);
  });

  it("switches to another organization and refreshes the dashboard", async () => {
    let finish!: () => void;
    vi.mocked(switchOrganizationAction).mockReturnValue(
      new Promise((resolve) => (finish = () => resolve(undefined as never))),
    );
    const { user } = await open();
    await user.click(screen.getByRole("menuitem", { name: /second big team/ }));
    expect(switchOrganizationAction).toHaveBeenCalledWith("o2");
    await waitFor(() => expect(screen.getByRole("button", { name: /Org One/ })).toBeDisabled());
    expect(router.push).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard"));
    expect(router.refresh).toHaveBeenCalled();
  });

  it("does nothing when picking the current organization", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("menuitem", { name: /Org One/ }));
    expect(switchOrganizationAction).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("links to the organization creation", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("menuitem", { name: t.createOrganization }));
    expect(router.push).toHaveBeenCalledWith("/onboarding");
  });
});

describe("userInitials", () => {
  it.each([
    ["Ada Lovelace King", "x@y.z", "AL"],
    ["  ", "ada.lovelace@example.test", "AL"],
    [null, "bob@example.test", "BE"],
  ])("derives initials from %s / %s", (name, email, expected) => {
    expect(userInitials(name, email)).toBe(expected);
  });
});

describe("UserMenu", () => {
  const user_ = { name: "Ada Lovelace", email: "ada@example.test", image: null };

  async function open(user = user_) {
    function Theme() {
      return <output>{useTheme().theme}</output>;
    }
    const view = renderUi(
      <ThemeProvider defaultTheme="system">
        <UserMenu user={user} />
        <Theme />
      </ThemeProvider>,
    );
    await view.user.click(screen.getByRole("button", { name: t.account }));
    await screen.findByRole("menu");
    return view;
  }
  const item = (name: string) => screen.getByRole("menuitem", { name });

  it("shows the identity and ticks the current theme and language", async () => {
    await open();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("ada@example.test")).toBeInTheDocument();
    expect(screen.getByText("AL")).toBeInTheDocument();
    const ticked = (name: string) => item(name).querySelectorAll("svg").length;
    expect(ticked(t.system)).toBe(2);
    expect(ticked(t.dark)).toBe(1);
    expect(ticked("Français")).toBe(1);
    expect(ticked("English")).toBe(0);
  });

  it("falls back to the email when the user has no name", async () => {
    await open({ name: null as never, email: "bob@example.test", image: "/me.png" as never });
    expect(screen.getAllByText("bob@example.test")).toHaveLength(2);
  });

  it.each([
    ["light", t.light],
    ["dark", t.dark],
  ])("selects the %s theme", async (value, label) => {
    const { user } = await open();
    await user.click(item(label));
    expect(screen.getByRole("status", { hidden: true })).toHaveTextContent(value);
    expect(localStorage.getItem("theme")).toBe(value);
  });

  it("changes the language and refreshes", async () => {
    const { user } = await open();
    await user.click(item("English"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(setLocaleAction).toHaveBeenCalledWith("en");
  });

  it("signs out", async () => {
    const { user } = await open();
    await user.click(item(t.signOut));
    await waitFor(() => expect(logoutAction).toHaveBeenCalledOnce());
  });
});

describe("Providers", () => {
  it("provides theming and toasts around its children", async () => {
    function Probe() {
      return <button onClick={() => toast("Hello")}>{useTheme().theme}</button>;
    }
    const { user } = renderUi(
      <Providers>
        <Probe />
      </Providers>,
    );
    await user.click(screen.getByRole("button", { name: "system" }));
    expect(await screen.findByText("Hello")).toBeInTheDocument();
  });
});
