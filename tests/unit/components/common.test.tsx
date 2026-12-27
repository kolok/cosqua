import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmButton, ConfirmDialog } from "@/components/common/confirm-button";
import { FormField } from "@/components/common/form-field";
import { Markdown } from "@/components/common/markdown";
import { PageHeader } from "@/components/common/page-header";
import { SearchInput } from "@/components/common/search-input";
import { SubmitButton } from "@/components/common/submit-button";
import {
  useActionToast,
  useErrorMessage,
  useFieldError,
} from "@/components/common/use-action-feedback";
import type { ActionResult } from "@/lib/action";
import { navigation, router } from "../helpers/navigation";
import { messages, renderUi } from "../helpers/render";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.common;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe("ConfirmDialog", () => {
  const ok: ActionResult<unknown> = { ok: true, data: undefined };

  it("locks both buttons while running, then toasts and closes", async () => {
    const result = deferred<ActionResult<unknown>>();
    const onOpenChange = vi.fn();
    const { user } = renderUi(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Delete?"
        description="Forever"
        successMessage="Deleted"
        onConfirm={() => result.promise}
      />,
    );
    expect(screen.getByRole("alertdialog", { name: "Delete?" })).toHaveAccessibleDescription(
      "Forever",
    );
    const confirm = screen.getByRole("button", { name: t.confirm });
    expect(confirm).toHaveClass("text-destructive");
    await user.click(confirm);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.cancel })).toBeDisabled();
    expect(screen.getByRole("button", { name: new RegExp(t.confirm) })).toBeDisabled();
    await act(async () => result.resolve(ok));
    expect(toast.success).toHaveBeenCalledWith("Deleted");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("stays open and toasts the translated error on failure", async () => {
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn(async () => ({ ok: false as const, error: "invalid_token" }));
    const { user } = renderUi(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Delete?"
        confirmLabel="Remove"
        destructive={false}
        onConfirm={onConfirm}
      />,
    );
    const confirm = screen.getByRole("button", { name: "Remove" });
    expect(confirm).not.toHaveClass("text-destructive");
    await user.click(confirm);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.invalid_token));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Remove" })).toBeEnabled();
  });
});

describe("ConfirmButton", () => {
  it("only runs the action once confirmed", async () => {
    const onConfirm = vi.fn(async () => ({ ok: true as const, data: undefined }));
    const { user } = renderUi(
      <ConfirmButton title="Sure?" onConfirm={onConfirm} size="sm" className="trigger">
        Delete
      </ConfirmButton>,
    );
    const button = screen.getByRole("button", { name: "Delete" });
    expect(button).toHaveClass("trigger", "h-7", "text-destructive");
    await user.click(button);
    await user.click(screen.getByRole("button", { name: t.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onConfirm).not.toHaveBeenCalled();
    await user.click(button);
    await user.click(screen.getByRole("button", { name: t.confirm }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("uses a neutral confirmation for non destructive variants", async () => {
    const { user } = renderUi(
      <ConfirmButton title="Sure?" variant="outline" onConfirm={vi.fn()}>
        Archive
      </ConfirmButton>,
    );
    await user.click(screen.getByRole("button", { name: "Archive" }));
    expect(screen.getByRole("button", { name: t.confirm })).toHaveClass("bg-primary");
  });
});

describe("FormField", () => {
  it("links the label and marks required, described and invalid fields", () => {
    const { rerender } = renderUi(
      <FormField label="Name" htmlFor="n" required description="Help" error="Required">
        <input id="n" />
      </FormField>,
    );
    expect(screen.getByLabelText("Name*")).toBeInTheDocument();
    expect(screen.getByText("Help")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Required");
    expect(screen.getByRole("group")).toHaveAttribute("data-invalid", "true");
    rerender(
      <FormField label="Name" htmlFor="n">
        <input id="n" />
      </FormField>,
    );
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.queryByText("*")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("group")).not.toHaveAttribute("data-invalid");
  });
});

describe("Markdown", () => {
  it("renders GFM, opens links in a new tab and ignores raw HTML", () => {
    const { container } = renderUi(
      <Markdown className="extra">
        {"**bold** [doc](https://example.test)\n\n| a |\n|---|\n| 1 |\n\n<img src=x onerror=a()>"}
      </Markdown>,
    );
    expect(screen.getByText("bold").tagName).toBe("STRONG");
    const link = screen.getByRole("link", { name: "doc" });
    expect(link).toHaveAttribute("href", "https://example.test");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer noopener");
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(container.firstChild).toHaveClass("prose", "extra");
  });

  it("drops dangerous link protocols", () => {
    renderUi(<Markdown>{"[x](javascript:alert(1))"}</Markdown>);
    expect(screen.getByText("x")).toHaveAttribute("href", "");
  });
});

describe("PageHeader", () => {
  it("renders the title, description, actions and breadcrumbs", () => {
    renderUi(
      <PageHeader
        title="Projects"
        description="All of them"
        actions={<button>New</button>}
        breadcrumbs={[{ label: "Home", href: "/home" }, { label: "Projects page" }]}
        className="extra"
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeInTheDocument();
    expect(screen.getByText("All of them")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/home");
    expect(screen.getByText("Projects page").closest("a")).toBeNull();
    expect(nav.querySelectorAll("svg")).toHaveLength(1);
  });

  it.each([undefined, []])("omits the breadcrumbs when %s", (breadcrumbs) => {
    renderUi(<PageHeader title="T" breadcrumbs={breadcrumbs} />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});

describe("SearchInput", () => {
  afterEach(() => void vi.useRealTimers());

  function setup(query = "") {
    vi.useFakeTimers();
    navigation.pathname = "/projects";
    navigation.searchParams = new URLSearchParams(query);
    renderUi(<SearchInput placeholder="Search" />);
    return screen.getByPlaceholderText<HTMLInputElement>("Search");
  }
  const type = (input: HTMLElement, value: string) =>
    fireEvent.change(input, { target: { value } });
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  it("starts from ?q= and does not navigate when unchanged", () => {
    const input = setup("q=abc");
    expect(input).toHaveValue("abc");
    wait(1000);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("debounces typing and keeps other params", () => {
    const input = setup("page=2");
    type(input, "a");
    wait(200);
    type(input, "ab");
    wait(249);
    expect(router.replace).not.toHaveBeenCalled();
    wait(1);
    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/projects?page=2&q=ab", {
      scroll: false,
    });
  });

  it("removes q when cleared", () => {
    const input = setup("q=abc&page=2");
    type(input, "");
    wait(250);
    expect(router.replace).toHaveBeenCalledWith("/projects?page=2", { scroll: false });
  });
});

describe("SubmitButton", () => {
  it("is a submit button, busy when forced pending", () => {
    const { rerender } = renderUi(<SubmitButton>Save</SubmitButton>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    rerender(<SubmitButton pending>Save</SubmitButton>);
    expect(screen.getByRole("button")).toBeDisabled();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("honours the disabled prop", () => {
    renderUi(<SubmitButton disabled>Save</SubmitButton>);
    expect(screen.getByRole("button")).toBeDisabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("follows the status of the enclosing form action", async () => {
    const done = deferred<void>();
    const { user } = renderUi(
      <form action={() => done.promise}>
        <SubmitButton>Save</SubmitButton>
      </form>,
    );
    await user.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toBeDisabled();
    expect(screen.getByRole("status")).toBeInTheDocument();
    await act(async () => done.resolve());
    expect(screen.getByRole("button")).toBeEnabled();
  });
});

describe("action feedback hooks", () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <NextIntlClientProvider locale="fr" messages={messages}>
      {children}
    </NextIntlClientProvider>
  );

  it("translates error codes with a generic fallback", () => {
    const { result } = renderHook(() => useErrorMessage(), { wrapper });
    expect(result.current("invalid_token")).toBe(messages.errors.invalid_token);
    expect(result.current("nope")).toBe(messages.errors.unexpected);
  });

  it("translates the first field error, keeping unknown codes", () => {
    const { result } = renderHook(() => useFieldError(), { wrapper });
    const errors = { a: ["invalid_email", "other"], b: ["custom_code"], c: [] };
    expect(result.current(errors, "a")).toBe(messages.validation.invalid_email);
    expect(result.current(errors, "b")).toBe("custom_code");
    expect(result.current(errors, "c")).toBeUndefined();
    expect(result.current(errors, "z")).toBeUndefined();
    expect(result.current(undefined, "a")).toBeUndefined();
  });

  it("toasts results and returns ok", () => {
    const { result } = renderHook(() => useActionToast(), { wrapper });
    expect(result.current({ ok: true, data: null })).toBe(true);
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current({ ok: true, data: null }, "Done")).toBe(true);
    expect(toast.success).toHaveBeenCalledWith("Done");
    expect(result.current({ ok: false, error: "nope" }, "Done")).toBe(false);
    expect(toast.error).toHaveBeenCalledWith(messages.errors.unexpected);
  });
});
