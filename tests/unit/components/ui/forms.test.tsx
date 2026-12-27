import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { renderUi } from "../../helpers/render";

describe("Button", () => {
  it("applies variant, size and extra classes", () => {
    renderUi(
      <Button variant="destructive" size="sm" className="extra">
        Go
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Go" })).toHaveClass(
      "text-destructive",
      "h-7",
      "extra",
    );
    expect(buttonVariants()).toContain("bg-primary");
    expect(buttonVariants({ variant: "link", size: "icon" })).toContain("size-8");
  });

  it("forwards clicks, except when disabled", async () => {
    const onClick = vi.fn();
    const { user, rerender } = renderUi(<Button onClick={onClick}>Go</Button>);
    await user.click(screen.getByRole("button"));
    rerender(
      <Button onClick={onClick} disabled>
        Go
      </Button>,
    );
    await user.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByRole("button")).toBeDisabled();
  });
});

describe("Input, Textarea and Label", () => {
  it("focuses and fills controls through their labels", async () => {
    const onChange = vi.fn();
    const { user } = renderUi(
      <>
        <Label htmlFor="i">Name</Label>
        <Input id="i" type="email" className="c-input" onChange={onChange} />
        <Label htmlFor="t">Notes</Label>
        <Textarea id="t" rows={4} className="c-area" />
      </>,
    );
    const input = screen.getByLabelText("Name");
    await user.click(screen.getByText("Name"));
    expect(input).toHaveFocus();
    await user.keyboard("ab");
    expect(input).toHaveValue("ab");
    expect(input).toHaveAttribute("type", "email");
    expect(input).toHaveClass("c-input");
    expect(onChange).toHaveBeenCalledTimes(2);
    const area = screen.getByLabelText("Notes");
    await user.type(area, "hello");
    expect(area).toHaveValue("hello");
    expect(area).toHaveAttribute("rows", "4");
    expect(area).toHaveClass("c-area");
  });
});

describe("Checkbox and Switch", () => {
  it.each([
    ["checkbox", Checkbox],
    ["switch", Switch],
  ] as const)("toggles a %s with the mouse and keyboard", async (role, Control) => {
    const onCheckedChange = vi.fn();
    const { user } = renderUi(<Control aria-label="Opt" onCheckedChange={onCheckedChange} />);
    const control = screen.getByRole(role, { name: "Opt" });
    expect(control).not.toBeChecked();
    await user.click(control);
    expect(control).toBeChecked();
    await user.keyboard(" ");
    expect(control).not.toBeChecked();
    expect(onCheckedChange.mock.calls.map((c) => c[0])).toEqual([true, false]);
  });

  it.each([
    ["checkbox", Checkbox],
    ["switch", Switch],
  ] as const)("keeps a controlled or disabled %s unchanged", async (role, Control) => {
    const onCheckedChange = vi.fn();
    const { user, rerender } = renderUi(
      <Control checked={false} onCheckedChange={onCheckedChange} />,
    );
    await user.click(screen.getByRole(role));
    expect(screen.getByRole(role)).not.toBeChecked();
    expect(onCheckedChange).toHaveBeenCalledOnce();
    rerender(<Control checked disabled onCheckedChange={onCheckedChange} />);
    await user.click(screen.getByRole(role));
    expect(screen.getByRole(role)).toBeChecked();
    expect(onCheckedChange).toHaveBeenCalledOnce();
  });

  it("sizes the switch", () => {
    renderUi(<Switch size="sm" />);
    expect(screen.getByRole("switch")).toHaveAttribute("data-size", "sm");
  });
});

describe("NativeSelect", () => {
  it("selects grouped options and reports the change", async () => {
    const onChange = vi.fn();
    const { user, container } = renderUi(
      <NativeSelect aria-label="Pick" size="sm" className="wrap" onChange={onChange}>
        <NativeSelectOption value="a">A</NativeSelectOption>
        <NativeSelectOptGroup label="More">
          <NativeSelectOption value="b">B</NativeSelectOption>
        </NativeSelectOptGroup>
      </NativeSelect>,
    );
    const select = screen.getByRole("combobox", { name: "Pick" });
    await user.selectOptions(select, "b");
    expect(select).toHaveValue("b");
    expect(onChange).toHaveBeenCalledOnce();
    expect(screen.getByRole("group", { name: "More" })).toBeInTheDocument();
    expect(select).toHaveAttribute("data-size", "sm");
    expect(container.querySelector("[data-slot=native-select-wrapper]")).toHaveClass("wrap");
  });
});

describe("Field family", () => {
  it("renders a fieldset with legend, labelled control and helpers", async () => {
    const { user } = renderUi(
      <FieldSet disabled={false}>
        <FieldLegend>Profile</FieldLegend>
        <FieldLegend variant="label">Sub</FieldLegend>
        <FieldGroup data-testid="group">
          <Field orientation="horizontal">
            <FieldContent data-testid="content">
              <FieldTitle>Title</FieldTitle>
              <FieldLabel htmlFor="f">Field</FieldLabel>
              <FieldDescription>Help</FieldDescription>
            </FieldContent>
            <Input id="f" />
          </Field>
        </FieldGroup>
      </FieldSet>,
    );
    expect(screen.getByRole("group", { name: "Profile" })).toBeInTheDocument();
    expect(screen.getByText("Sub")).toHaveAttribute("data-variant", "label");
    expect(screen.getByText("Help").tagName).toBe("P");
    expect(screen.getByText("Title")).toBeInTheDocument();
    expect(screen.getByTestId("content")).toHaveAttribute("data-slot", "field-content");
    expect(screen.getByTestId("group")).toHaveAttribute("data-slot", "field-group");
    await user.click(screen.getByText("Field"));
    expect(screen.getByRole("textbox")).toHaveFocus();
    expect(screen.getByRole("textbox").parentElement).toHaveAttribute(
      "data-orientation",
      "horizontal",
    );
  });

  it("separates with or without a text", () => {
    const { container, rerender } = renderUi(<FieldSeparator>or</FieldSeparator>);
    expect(screen.getByText("or")).toBeInTheDocument();
    expect(container.firstChild).toHaveAttribute("data-content", "true");
    rerender(<FieldSeparator />);
    expect(screen.queryByText("or")).not.toBeInTheDocument();
    expect(container.firstChild).toHaveAttribute("data-content", "false");
    expect(screen.getByRole("separator")).toBeInTheDocument();
  });
});

describe("FieldError", () => {
  it.each([
    ["nothing", undefined],
    ["an empty list", []],
    ["an undefined entry", [undefined]],
    ["a message-less entry", [{}]],
  ])("renders nothing for %s", (_, errors) => {
    const { container } = renderUi(<FieldError errors={errors} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("prefers children over errors", () => {
    renderUi(<FieldError errors={[{ message: "ignored" }]}>Own text</FieldError>);
    expect(screen.getByRole("alert")).toHaveTextContent("Own text");
    expect(screen.queryByText("ignored")).not.toBeInTheDocument();
  });

  it("shows a single deduplicated message without a list", () => {
    renderUi(<FieldError errors={[{ message: "Bad" }, { message: "Bad" }]} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/^Bad$/);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("lists distinct messages, skipping empty ones", () => {
    renderUi(<FieldError errors={[{ message: "A" }, undefined, { message: "B" }]} />);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["A", "B"]);
  });
});
