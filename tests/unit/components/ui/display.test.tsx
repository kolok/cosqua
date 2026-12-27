import { act, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "@/components/ui/avatar";
import { Badge, badgeVariants } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@/components/ui/progress";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, tabsListVariants, TabsTrigger } from "@/components/ui/tabs";
import { renderUi } from "../../helpers/render";

const theme = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: theme.value }) }));

const slot = (name: string) => document.querySelector(`[data-slot=${name}]`);

describe("Avatar", () => {
  it("shows the fallback until the image has loaded", () => {
    renderUi(
      <AvatarGroup>
        <Avatar size="lg">
          <AvatarImage src="/a.png" alt="Ada" />
          <AvatarFallback>AL</AvatarFallback>
          <AvatarBadge>on</AvatarBadge>
        </Avatar>
        <AvatarGroupCount>+2</AvatarGroupCount>
      </AvatarGroup>,
    );
    expect(screen.getByText("AL")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(slot("avatar")).toHaveAttribute("data-size", "lg");
    expect(slot("avatar-badge")).toHaveTextContent("on");
    expect(slot("avatar-group-count")).toHaveTextContent("+2");
    expect(slot("avatar-group")).toContainElement(screen.getByText("AL"));
  });

  it("replaces the fallback with a loaded image", async () => {
    vi.stubGlobal(
      "Image",
      class {
        onload?: () => void;
        complete = false;
        naturalWidth = 1;
        set src(_: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    renderUi(
      <Avatar>
        <AvatarImage src="/a.png" alt="Ada" />
        <AvatarFallback>AL</AvatarFallback>
      </Avatar>,
    );
    expect(await screen.findByRole("img", { name: "Ada" })).toHaveAttribute("src", "/a.png");
    await waitFor(() => expect(screen.queryByText("AL")).not.toBeInTheDocument());
  });
});

describe("Badge", () => {
  it("renders a span with the variant, or the element given by render", () => {
    renderUi(
      <>
        <Badge variant="destructive">Late</Badge>
        <Badge render={<a href="/x" />} className="extra">
          Link
        </Badge>
      </>,
    );
    expect(screen.getByText("Late").tagName).toBe("SPAN");
    expect(screen.getByText("Late")).toHaveClass("text-destructive");
    const link = screen.getByRole("link", { name: "Link" });
    expect(link).toHaveAttribute("href", "/x");
    expect(link).toHaveClass("bg-primary", "extra");
    expect(badgeVariants({ variant: "outline" })).toContain("border-border");
  });
});

describe("Card and Empty", () => {
  it("renders every card part with forwarded props", () => {
    renderUi(
      <Card size="sm" className="c" id="card">
        <CardHeader>
          <CardTitle>T</CardTitle>
          <CardDescription>D</CardDescription>
          <CardAction>A</CardAction>
        </CardHeader>
        <CardContent>B</CardContent>
        <CardFooter>F</CardFooter>
      </Card>,
    );
    expect(slot("card")).toHaveAttribute("data-size", "sm");
    expect(slot("card")).toHaveAttribute("id", "card");
    expect(slot("card")).toHaveClass("c");
    for (const [name, text] of [
      ["card-title", "T"],
      ["card-description", "D"],
      ["card-action", "A"],
      ["card-content", "B"],
      ["card-footer", "F"],
    ] as const)
      expect(slot(name)).toHaveTextContent(text);
    expect(slot("card-header")).toHaveTextContent("TDA");
  });

  it("renders every empty-state part and the media variants", () => {
    renderUi(
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">I</EmptyMedia>
          <EmptyTitle>Nothing</EmptyTitle>
          <EmptyDescription>Add one</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <button>Add</button>
        </EmptyContent>
        <EmptyMedia>plain</EmptyMedia>
      </Empty>,
    );
    expect(screen.getByText("I")).toHaveAttribute("data-variant", "icon");
    expect(screen.getByText("I")).toHaveClass("bg-muted");
    expect(screen.getByText("plain")).toHaveClass("bg-transparent");
    expect(slot("empty-title")).toHaveTextContent("Nothing");
    expect(slot("empty-description")).toHaveTextContent("Add one");
    expect(slot("empty-content")).toContainElement(screen.getByRole("button", { name: "Add" }));
    expect(slot("empty")).toContainElement(slot("empty-header") as HTMLElement);
  });
});

describe("Table", () => {
  it("renders semantic table parts inside a scroll container", () => {
    renderUi(
      <Table className="t">
        <TableCaption>Caption</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>H</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow data-state="selected">
            <TableCell colSpan={2}>C</TableCell>
          </TableRow>
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell>F</TableCell>
          </TableRow>
        </TableFooter>
      </Table>,
    );
    const table = screen.getByRole("table", { name: "Caption" });
    expect(table).toHaveClass("t");
    expect(table.parentElement).toHaveClass("overflow-x-auto");
    expect(screen.getByRole("columnheader", { name: "H" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "C" })).toHaveAttribute("colspan", "2");
    expect(screen.getAllByRole("row")[1]).toHaveAttribute("data-state", "selected");
    expect(slot("table-footer")).toHaveTextContent("F");
  });
});

describe("Skeleton, Spinner and Separator", () => {
  it("forwards props and exposes accessible roles", () => {
    renderUi(
      <>
        <Skeleton data-testid="sk" className="h-4" />
        <Spinner className="size-8" />
        <Separator />
        <Separator orientation="vertical" />
      </>,
    );
    expect(screen.getByTestId("sk")).toHaveClass("animate-pulse", "h-4");
    expect(screen.getByRole("status", { name: "Loading" })).toHaveClass("animate-spin", "size-8");
    expect(screen.getAllByRole("separator").map((s) => s.getAttribute("aria-orientation"))).toEqual(
      ["horizontal", "vertical"],
    );
  });
});

describe("Progress", () => {
  it("exposes its value, label and indicator width", () => {
    renderUi(
      <Progress value={40}>
        <ProgressLabel>Done</ProgressLabel>
        <ProgressValue />
      </Progress>,
    );
    const bar = screen.getByRole("progressbar", { name: "Done" });
    expect(bar).toHaveAttribute("aria-valuenow", "40");
    expect(slot("progress-value")).toHaveTextContent(/40\s*%/);
    expect(slot("progress-indicator")).toHaveStyle({ width: "40%" });
  });

  it("lets the track and indicator be composed with classes", () => {
    renderUi(
      <Progress value={null} aria-label="p">
        <ProgressTrack className="my-track">
          <ProgressIndicator className="my-indicator" />
        </ProgressTrack>
      </Progress>,
    );
    expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
    expect(document.querySelector(".my-track .my-indicator")).toBeInTheDocument();
  });
});

describe("ScrollArea", () => {
  it("puts the content in a viewport and supports a horizontal bar", () => {
    renderUi(
      <ScrollArea className="h-10">
        <p>Long</p>
        <ScrollBar orientation="horizontal" keepMounted className="h-bar" />
      </ScrollArea>,
    );
    expect(slot("scroll-area")).toHaveClass("relative", "h-10");
    expect(slot("scroll-area-viewport")).toContainElement(screen.getByText("Long"));
    expect(document.querySelector(".h-bar")).toHaveAttribute("data-orientation", "horizontal");
  });
});

describe("Tabs", () => {
  it("switches panels by click and arrow keys", async () => {
    const onValueChange = vi.fn();
    const { user } = renderUi(
      <Tabs defaultValue="a" onValueChange={onValueChange}>
        <TabsList variant="line">
          <TabsTrigger value="a">A</TabsTrigger>
          <TabsTrigger value="b">B</TabsTrigger>
        </TabsList>
        <TabsContent value="a">Panel A</TabsContent>
        <TabsContent value="b">Panel B</TabsContent>
      </Tabs>,
    );
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Panel A");
    expect(screen.getByRole("tablist")).toHaveAttribute("data-variant", "line");
    await user.click(screen.getByRole("tab", { name: "B" }));
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveTextContent("Panel B"));
    expect(onValueChange.mock.lastCall?.[0]).toBe("b");
    await user.keyboard("{ArrowLeft}{Enter}");
    expect(screen.getByRole("tab", { name: "A" })).toHaveAttribute("aria-selected", "true");
    expect(slot("tabs")).toHaveAttribute("data-orientation", "horizontal");
    expect(tabsListVariants()).toContain("bg-muted");
  });
});

describe("Collapsible", () => {
  it("opens and closes its content", async () => {
    const { user } = renderUi(
      <Collapsible>
        <CollapsibleTrigger>More</CollapsibleTrigger>
        <CollapsibleContent>Details</CollapsibleContent>
      </Collapsible>,
    );
    const trigger = screen.getByRole("button", { name: "More" });
    expect(screen.queryByText("Details")).not.toBeInTheDocument();
    await user.click(trigger);
    expect(screen.getByText("Details")).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByText("Details")).not.toBeInTheDocument());
  });
});

describe("Toaster", () => {
  it.each([
    [undefined, "light"],
    ["dark", "dark"],
  ])("shows toasts with the app theme (%s)", async (value, expected) => {
    theme.value = value;
    renderUi(<Toaster position="top-center" />);
    act(() => void toast.success("Saved!"));
    expect(await screen.findByText("Saved!")).toBeInTheDocument();
    const list = document.querySelector("[data-sonner-toaster]");
    expect(list).toHaveAttribute("data-sonner-theme", expected);
    expect(list).toHaveAttribute("data-x-position", "center");
    expect(screen.getByText("Saved!").closest("li")).toHaveClass("cn-toast");
    act(() => void toast.dismiss());
  });
});
