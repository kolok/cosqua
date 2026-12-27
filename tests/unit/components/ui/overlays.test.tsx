import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { renderUi } from "../../helpers/render";

const gone = (role = "dialog") =>
  waitFor(() => expect(screen.queryByRole(role)).not.toBeInTheDocument());

describe("AlertDialog", () => {
  it("opens from its trigger, keeps the action, and closes on cancel", async () => {
    const onAction = vi.fn();
    const { user } = renderUi(
      <AlertDialog>
        <AlertDialogTrigger>Open</AlertDialogTrigger>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogMedia>icon</AlertDialogMedia>
            <AlertDialogTitle>Sure?</AlertDialogTitle>
            <AlertDialogDescription>No undo</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No</AlertDialogCancel>
            <AlertDialogAction onClick={onAction}>Yes</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>,
    );
    await user.click(screen.getByRole("button", { name: "Open" }));
    const dialog = screen.getByRole("alertdialog", { name: "Sure?" });
    expect(dialog).toHaveAccessibleDescription("No undo");
    expect(dialog).toHaveAttribute("data-size", "sm");
    expect(screen.getByText("icon")).toHaveAttribute("data-slot", "alert-dialog-media");
    await user.click(screen.getByRole("button", { name: "Yes" }));
    expect(onAction).toHaveBeenCalledOnce();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "No" }));
    await gone("alertdialog");
  });
});

describe("Dialog", () => {
  const dialog = (props: React.ComponentProps<typeof Dialog>, showCloseButton = true) => (
    <Dialog {...props}>
      <DialogTrigger>Open</DialogTrigger>
      <DialogContent showCloseButton={showCloseButton}>
        <DialogHeader>
          <DialogTitle>Edit</DialogTitle>
          <DialogDescription>Change it</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose>Done</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  it.each(["Close", "Done"])("closes with the %s button", async (name) => {
    const { user } = renderUi(dialog({}));
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("dialog", { name: "Edit" })).toHaveAccessibleDescription("Change it");
    await user.click(screen.getByRole("button", { name }));
    await gone();
  });

  it("asks a controlling parent to close on Escape", async () => {
    const onOpenChange = vi.fn();
    const { user } = renderUi(dialog({ open: true, onOpenChange }, false));
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onOpenChange.mock.lastCall?.[0]).toBe(false);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("can add a close button to the footer", async () => {
    const onOpenChange = vi.fn();
    const { user } = renderUi(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent showCloseButton={false}>
          <DialogTitle>T</DialogTitle>
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>,
    );
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onOpenChange.mock.lastCall?.[0]).toBe(false);
  });
});

describe("Sheet", () => {
  it("opens on the requested side and closes with either close control", async () => {
    const { user } = renderUi(
      <Sheet>
        <SheetTrigger>Menu</SheetTrigger>
        <SheetContent side="left">
          <SheetHeader>
            <SheetTitle>Nav</SheetTitle>
            <SheetDescription>Links</SheetDescription>
          </SheetHeader>
          <SheetFooter>
            <SheetClose>Dismiss</SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>,
    );
    for (const name of ["Dismiss", "Close"]) {
      await user.click(screen.getByRole("button", { name: "Menu" }));
      const sheet = screen.getByRole("dialog", { name: "Nav" });
      expect(sheet).toHaveAccessibleDescription("Links");
      expect(sheet).toHaveAttribute("data-side", "left");
      await user.click(screen.getByRole("button", { name }));
      await gone();
    }
  });

  it("defaults to the right side and can hide the close button", () => {
    renderUi(
      <Sheet open>
        <SheetContent showCloseButton={false}>
          <SheetTitle>Nav</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("data-side", "right");
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  });
});

describe("Tooltip", () => {
  it("shows its content on hover and hides it on Escape", async () => {
    const { user } = renderUi(
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger>Info</TooltipTrigger>
          <TooltipContent side="right" className="tip">
            Explanation
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    expect(screen.queryByText("Explanation")).not.toBeInTheDocument();
    await user.hover(screen.getByRole("button", { name: "Info" }));
    expect(await screen.findByText("Explanation")).toHaveClass("tip");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Explanation")).not.toBeInTheDocument());
  });
});
