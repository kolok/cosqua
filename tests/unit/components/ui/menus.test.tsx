import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { renderUi } from "../../helpers/render";

const closed = (role: string) =>
  waitFor(() => expect(screen.queryByRole(role)).not.toBeInTheDocument());

describe("DropdownMenu", () => {
  async function open(props: {
    onEdit?: () => void;
    onCheck?: (v: boolean) => void;
    onRadio?: (v: string) => void;
  }) {
    const view = renderUi(
      <DropdownMenu>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuGroup>
            <DropdownMenuLabel inset>Group</DropdownMenuLabel>
            <DropdownMenuItem onClick={props.onEdit}>
              Edit<DropdownMenuShortcut>⌘E</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" inset disabled>
              Delete
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem onCheckedChange={props.onCheck}>Show</DropdownMenuCheckboxItem>
          <DropdownMenuRadioGroup defaultValue="a" onValueChange={props.onRadio}>
            <DropdownMenuRadioItem value="a">A</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="b">B</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Share</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem>Mail</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    await view.user.click(screen.getByRole("button", { name: "Actions" }));
    await screen.findByRole("menu");
    return view;
  }

  it("shows items with their variants and runs the chosen one, then closes", async () => {
    const onEdit = vi.fn();
    const { user } = await open({ onEdit });
    expect(screen.getByText("Group")).toHaveAttribute("data-inset", "true");
    expect(screen.getByRole("group", { name: "Group" })).toBeInTheDocument();
    const remove = screen.getByRole("menuitem", { name: "Delete" });
    expect(remove).toHaveAttribute("data-variant", "destructive");
    expect(remove).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("⌘E")).toHaveAttribute("data-slot", "dropdown-menu-shortcut");
    expect(screen.getByRole("separator")).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: /Edit/ }));
    expect(onEdit).toHaveBeenCalledOnce();
    await closed("menu");
  });

  it("is navigable with the keyboard and closes on Escape", async () => {
    const onEdit = vi.fn();
    const { user } = await open({ onEdit });
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onEdit).toHaveBeenCalledOnce();
    await closed("menu");
    await user.click(screen.getByRole("button", { name: "Actions" }));
    await screen.findByRole("menu");
    await user.keyboard("{Escape}");
    await closed("menu");
  });

  it("reports checkbox and radio changes", async () => {
    const onCheck = vi.fn();
    const onRadio = vi.fn();
    const { user } = await open({ onCheck, onRadio });
    const check = screen.getByRole("menuitemcheckbox", { name: "Show" });
    await user.click(check);
    expect(check).toHaveAttribute("aria-checked", "true");
    expect(onCheck.mock.lastCall?.[0]).toBe(true);
    expect(screen.getByRole("menuitemradio", { name: "A" })).toBeChecked();
    await user.click(screen.getByRole("menuitemradio", { name: "B" }));
    expect(screen.getByRole("menuitemradio", { name: "B" })).toBeChecked();
    expect(onRadio.mock.lastCall?.[0]).toBe("b");
  });

  it("opens a submenu from the keyboard", async () => {
    const { user } = await open({});
    screen.getByRole("menuitem", { name: "Share" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(await screen.findByRole("menuitem", { name: "Mail" })).toBeInTheDocument();
  });

  it("can portal arbitrary content", () => {
    renderUi(
      <DropdownMenu open>
        <DropdownMenuPortal>
          <p>portalled</p>
        </DropdownMenuPortal>
      </DropdownMenu>,
    );
    expect(
      screen.getByText("portalled").closest("[data-slot=dropdown-menu-portal]"),
    ).not.toBeNull();
  });
});

describe("Select", () => {
  const items = { a: "Alpha", b: "Beta" };

  it("picks a value and displays its label", async () => {
    const onValueChange = vi.fn();
    const { user } = renderUi(
      <Select items={items} onValueChange={onValueChange}>
        <SelectTrigger aria-label="Letter" size="sm">
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Greek</SelectLabel>
            <SelectItem value="a">Alpha</SelectItem>
            <SelectSeparator />
            <SelectItem value="b">Beta</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>,
    );
    const trigger = screen.getByRole("combobox", { name: "Letter" });
    expect(trigger).toHaveTextContent("Choose");
    expect(trigger).toHaveAttribute("data-size", "sm");
    await user.click(trigger);
    expect(await screen.findByRole("group", { name: "Greek" })).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Beta" }));
    expect(onValueChange.mock.lastCall?.[0]).toBe("b");
    expect(trigger).toHaveTextContent("Beta");
    await closed("listbox");
  });

  it("marks the controlled value as selected and closes on Escape", async () => {
    const { user } = renderUi(
      <Select value="a" items={items}>
        <SelectTrigger aria-label="Letter">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectScrollUpButton keepMounted />
          <SelectItem value="a">Alpha</SelectItem>
          <SelectItem value="b">Beta</SelectItem>
          <SelectScrollDownButton keepMounted />
        </SelectContent>
      </Select>,
    );
    await user.click(screen.getByRole("combobox"));
    expect(await screen.findByRole("option", { name: "Alpha" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(document.querySelector("[data-slot=select-content]")).toHaveAttribute(
      "data-align-trigger",
      "false",
    );
    expect(document.querySelector("[data-slot=select-scroll-up-button] svg")).not.toBeNull();
    expect(document.querySelector("[data-slot=select-scroll-down-button] svg")).not.toBeNull();
    await user.keyboard("{Escape}");
    await closed("listbox");
  });
});
