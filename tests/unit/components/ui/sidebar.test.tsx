import { fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { renderUi } from "../../helpers/render";

const slot = (name: string) => document.querySelector<HTMLElement>(`[data-slot=${name}]`)!;

function mobile() {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
}

function State() {
  const { state, open, openMobile, isMobile } = useSidebar();
  return <output>{[state, open, openMobile, isMobile].join()}</output>;
}

const app = (props: Partial<React.ComponentProps<typeof SidebarProvider>> = {}) => (
  <SidebarProvider {...props}>
    <Sidebar collapsible="icon">content</Sidebar>
    <SidebarTrigger />
    <State />
  </SidebarProvider>
);
const state = () => screen.getByRole("status").textContent;
const trigger = () => screen.getByRole("button", { name: "Toggle Sidebar" });

describe("useSidebar", () => {
  it("requires a provider", () => {
    expect(() => renderHook(() => useSidebar())).toThrow(
      "useSidebar must be used within a SidebarProvider.",
    );
  });
});

describe("SidebarProvider on desktop", () => {
  it("toggles with the trigger and remembers the state in a cookie", async () => {
    const { user } = renderUi(app());
    expect(state()).toBe("expanded,true,false,false");
    expect(slot("sidebar")).toHaveAttribute("data-collapsible", "");
    await user.click(trigger());
    expect(state()).toBe("collapsed,false,false,false");
    expect(slot("sidebar")).toHaveAttribute("data-collapsible", "icon");
    expect(document.cookie).toContain("sidebar_state=false");
    await user.click(trigger());
    expect(document.cookie).toContain("sidebar_state=true");
  });

  it.each(["ctrlKey", "metaKey"])("toggles with %s+B only", (modifier) => {
    renderUi(app({ defaultOpen: false }));
    fireEvent.keyDown(window, { key: "b" });
    fireEvent.keyDown(window, { key: "x", [modifier]: true });
    expect(state()).toBe("collapsed,false,false,false");
    // fireEvent returns false when the default action was prevented.
    expect(fireEvent.keyDown(window, { key: "b", [modifier]: true })).toBe(false);
    expect(state()).toBe("expanded,true,false,false");
  });

  it("removes the keyboard listener on unmount", () => {
    const { unmount } = renderUi(app());
    unmount();
    expect(fireEvent.keyDown(window, { key: "b", ctrlKey: true })).toBe(true);
  });

  it("delegates to the parent when controlled", async () => {
    const onOpenChange = vi.fn();
    const { user } = renderUi(app({ open: true, onOpenChange }));
    await user.click(trigger());
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(state()).toBe("expanded,true,false,false");
    expect(document.cookie).toContain("sidebar_state=false");
  });

  it("accepts a direct value in setOpen and custom styles", async () => {
    function Collapse() {
      const { setOpen } = useSidebar();
      return <button onClick={() => setOpen(false)}>collapse</button>;
    }
    const { user } = renderUi(
      <SidebarProvider className="custom" style={{ color: "red" }}>
        <Collapse />
        <State />
      </SidebarProvider>,
    );
    await user.click(screen.getByRole("button", { name: "collapse" }));
    expect(state()).toContain("collapsed");
    expect(slot("sidebar-wrapper")).toHaveClass("custom");
    expect(slot("sidebar-wrapper").style.color).toBe("red");
    expect(slot("sidebar-wrapper").style.getPropertyValue("--sidebar-width")).toBe("16rem");
  });
});

describe("SidebarProvider on mobile", () => {
  it("opens a sheet instead, without touching the cookie", async () => {
    mobile();
    const { user } = renderUi(app());
    expect(screen.queryByText("content")).not.toBeInTheDocument();
    await user.click(trigger());
    const sheet = screen.getByRole("dialog", { name: "Sidebar" });
    expect(sheet).toHaveAttribute("data-mobile", "true");
    expect(sheet).toHaveTextContent("content");
    expect(document.cookie).not.toContain("sidebar_state");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(state()).toBe("expanded,true,false,true");
  });
});

describe("Sidebar layout", () => {
  it.each(["floating", "inset", "sidebar"] as const)("supports the %s variant", (variant) => {
    renderUi(
      <SidebarProvider>
        <Sidebar variant={variant} side="right" className="c">
          x
        </Sidebar>
      </SidebarProvider>,
    );
    expect(slot("sidebar")).toHaveAttribute("data-variant", variant);
    expect(slot("sidebar")).toHaveAttribute("data-side", "right");
    expect(slot("sidebar-container")).toHaveClass(
      "c",
      variant === "sidebar" ? "w-(--sidebar-width)" : "p-2",
    );
  });

  it("is a plain column when not collapsible, even on mobile", () => {
    mobile();
    renderUi(
      <SidebarProvider>
        <Sidebar collapsible="none" id="s">
          always
        </Sidebar>
      </SidebarProvider>,
    );
    expect(slot("sidebar")).toHaveTextContent("always");
    expect(slot("sidebar")).toHaveAttribute("id", "s");
  });
});

describe("SidebarTrigger and SidebarRail", () => {
  it("call the given handler and toggle, with translated labels", async () => {
    const onClick = vi.fn();
    const { user } = renderUi(
      <SidebarProvider>
        <SidebarTrigger label="Basculer" onClick={onClick} />
        <SidebarRail label="Rail" />
        <State />
      </SidebarProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Basculer" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(state()).toContain("collapsed");
    const rail = screen.getByRole("button", { name: "Rail" });
    expect(rail).toHaveAttribute("title", "Rail");
    await user.click(rail);
    expect(state()).toContain("expanded");
  });

  it("have a default rail label", () => {
    renderUi(
      <SidebarProvider>
        <SidebarRail />
      </SidebarProvider>,
    );
    expect(screen.getByRole("button", { name: "Toggle Sidebar" })).toBeInTheDocument();
  });
});

describe("Sidebar parts", () => {
  it("render semantic elements with their slots", () => {
    renderUi(
      <SidebarInset>
        <SidebarHeader>header</SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>label</SidebarGroupLabel>
            <SidebarGroupAction aria-label="add" />
            <SidebarGroupContent>
              <SidebarInput placeholder="find" />
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuAction aria-label="more" />
                  <SidebarMenuAction aria-label="hover" showOnHover />
                  <SidebarMenuBadge>3</SidebarMenuBadge>
                  <SidebarMenuSub>
                    <SidebarMenuSubItem>
                      <SidebarMenuSubButton href="/sub" size="sm" isActive>
                        sub
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  </SidebarMenuSub>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarSeparator />
        <SidebarFooter>footer</SidebarFooter>
      </SidebarInset>,
    );
    expect(screen.getByRole("main")).toHaveAttribute("data-slot", "sidebar-inset");
    for (const [name, text] of [
      ["sidebar-header", "header"],
      ["sidebar-footer", "footer"],
      ["sidebar-group-label", "label"],
      ["sidebar-menu-badge", "3"],
    ] as const)
      expect(slot(name)).toHaveTextContent(text);
    for (const name of ["sidebar-content", "sidebar-group", "sidebar-group-content"])
      expect(slot(name)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("find")).toHaveAttribute("data-slot", "sidebar-input");
    expect(screen.getByRole("button", { name: "add" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "more" })).not.toHaveClass("md:opacity-0");
    expect(screen.getByRole("button", { name: "hover" })).toHaveClass("md:opacity-0");
    expect(screen.getAllByRole("list")).toHaveLength(2);
    const sub = screen.getByRole("link", { name: "sub" });
    expect(sub).toHaveAttribute("data-size", "sm");
    expect(sub).toHaveAttribute("data-active");
    expect(screen.getByRole("separator")).toHaveAttribute("data-slot", "sidebar-separator");
  });

  it("give the menu skeleton a width between 50% and 90%, with an optional icon", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0.5);
    const { rerender } = renderUi(<SidebarMenuSkeleton />);
    const text = () => document.querySelector<HTMLElement>("[data-sidebar=menu-skeleton-text]")!;
    expect(text().style.getPropertyValue("--skeleton-width")).toBe("70%");
    expect(document.querySelector("[data-sidebar=menu-skeleton-icon]")).toBeNull();
    rerender(<SidebarMenuSkeleton showIcon />);
    expect(document.querySelector("[data-sidebar=menu-skeleton-icon]")).not.toBeNull();
  });
});

describe("SidebarMenuButton", () => {
  const button = (props: React.ComponentProps<typeof SidebarMenuButton>, open: boolean) => (
    <SidebarProvider open={open}>
      <SidebarMenuButton {...props}>Home</SidebarMenuButton>
    </SidebarProvider>
  );

  it("marks the active item and supports render", () => {
    renderUi(
      button({ isActive: true, size: "lg", variant: "outline", render: <a href="/h" /> }, true),
    );
    const link = screen.getByRole("link", { name: "Home" });
    expect(link).toHaveAttribute("data-active");
    expect(link).toHaveAttribute("data-size", "lg");
  });

  it.each([
    ["string", "Tip"],
    ["object", { children: "Tip" }],
  ])("shows a %s tooltip when collapsed", async (_, tooltip) => {
    const { user } = renderUi(button({ tooltip }, false));
    await user.hover(screen.getByRole("button", { name: "Home" }));
    expect(await screen.findByText("Tip")).toBeVisible();
  });

  it("hides the tooltip while expanded", async () => {
    const { user } = renderUi(button({ tooltip: "Tip" }, true));
    await user.hover(screen.getByRole("button", { name: "Home" }));
    expect(await screen.findByText("Tip")).not.toBeVisible();
  });
});
