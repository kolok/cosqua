import { screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { Comments, type CommentView } from "@/components/criteria/comments";
import {
  addCommentAction,
  deleteCommentAction,
  updateCommentAction,
} from "@/server/actions/comments";
import { router } from "../../helpers/navigation";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/comments", () => ({
  addCommentAction: vi.fn(),
  deleteCommentAction: vi.fn(),
  updateCommentAction: vi.fn(),
}));
// Imported by the user menu, of which only userInitials is used here.
vi.mock("@/server/actions/auth", () => ({ logoutAction: vi.fn() }));
vi.mock("@/server/actions/preferences", () => ({ setLocaleAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.comments;
const date = "2026-01-01T00:00:00Z";
const comments: CommentView[] = [
  {
    id: "c1",
    body: "My **note**",
    createdAt: date,
    updatedAt: date,
    author: { id: "me", name: "Ada Lovelace", email: "ada@example.test", image: null },
  },
  {
    id: "c2",
    body: "Other note",
    createdAt: date,
    updatedAt: "2026-01-02T00:00:00Z",
    author: { id: "bob", name: null, email: "bob@example.test", image: "/bob.png" },
  },
];

function setup(props: Partial<React.ComponentProps<typeof Comments>> = {}) {
  return renderUi(
    <NextIntlClientProvider
      locale="fr"
      messages={messages}
      timeZone="UTC"
      now={new Date("2026-01-03T00:00:00Z")}
    >
      <Comments
        auditCriterionId="r1"
        comments={comments}
        currentUserId="me"
        canCreate
        canModerate={false}
        {...props}
      />
    </NextIntlClientProvider>,
  );
}
const items = () => screen.getAllByRole("listitem");
const boxes = () => screen.getAllByRole("textbox", { name: t.placeholder });
const addButton = () => screen.getByRole("button", { name: t.add });
const ok = { ok: true, data: undefined } as const;

describe("Comments", () => {
  it("shows authors, initials, dates and the edited marker", () => {
    setup();
    const [mine, other] = items();
    expect(mine).toHaveTextContent("Ada Lovelace");
    expect(mine).toHaveTextContent("AL");
    expect(mine).not.toHaveTextContent(t.edited);
    expect(other).toHaveTextContent("bob@example.test");
    expect(other).toHaveTextContent(t.edited);
    expect(screen.getByText("note").tagName).toBe("STRONG");
    expect(mine.querySelector("time")).toHaveAttribute("datetime", date);
  });

  it("limits edit and delete to the author", () => {
    setup();
    const [mine, other] = items();
    expect(mine.querySelectorAll("button")).toHaveLength(2);
    expect(other.querySelectorAll("button")).toHaveLength(0);
  });

  it("lets moderators delete, not edit, others' comments", () => {
    setup({ canModerate: true, canCreate: false });
    for (const item of items()) {
      expect(item.querySelectorAll("button")).toHaveLength(1);
      expect(item.querySelector("button")).toHaveAccessibleName(t.delete);
    }
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("shows the empty state", () => {
    setup({ comments: [] });
    expect(screen.getByText(t.emptyTitle)).toBeInTheDocument();
    expect(addButton()).toBeDisabled();
  });

  it("adds a comment with the button, then empties the field", async () => {
    vi.mocked(addCommentAction).mockResolvedValue(ok as never);
    const { user } = setup({ comments: [] });
    await user.type(boxes()[0], "   ");
    expect(addButton()).toBeDisabled();
    await user.type(boxes()[0], "Hello");
    await user.click(addButton());
    await waitFor(() => expect(boxes()[0]).toHaveValue(""));
    expect(addCommentAction).toHaveBeenCalledWith("r1", "   Hello");
    expect(router.refresh).toHaveBeenCalled();
  });

  it.each(["Control", "Meta"])(
    "submits with %s+Enter and keeps the text on failure",
    async (key) => {
      vi.mocked(addCommentAction).mockResolvedValue({ ok: false, error: "forbidden" });
      const { user } = setup({ comments: [] });
      await user.type(boxes()[0], `Hi{${key}>}{Enter}{/${key}}`);
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.forbidden));
      // user-event may add the newline that browsers omit for this shortcut.
      expect((boxes()[0] as HTMLTextAreaElement).value.trim()).toBe("Hi");
      expect(router.refresh).not.toHaveBeenCalled();
    },
  );

  it("edits a comment and closes the editor once saved", async () => {
    vi.mocked(updateCommentAction).mockResolvedValue(ok as never);
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: t.edit }));
    expect(screen.queryByRole("button", { name: t.edit })).not.toBeInTheDocument();
    const box = boxes()[0];
    expect(box).toHaveValue("My **note**");
    await user.clear(box);
    await user.type(box, "Updated");
    await user.click(screen.getByRole("button", { name: t.save }));
    await waitFor(() => expect(boxes()).toHaveLength(1));
    expect(updateCommentAction).toHaveBeenCalledWith("c1", "Updated");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("keeps the editor open on failure, and cancels it", async () => {
    vi.mocked(updateCommentAction).mockResolvedValue({ ok: false, error: "not_found" });
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: t.edit }));
    await user.click(screen.getByRole("button", { name: t.save }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.not_found));
    expect(boxes()[0]).toHaveValue("My **note**");
    await user.click(screen.getByRole("button", { name: messages.common.cancel }));
    expect(boxes()).toHaveLength(1);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("deletes after confirmation", async () => {
    vi.mocked(deleteCommentAction).mockResolvedValue(ok as never);
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: t.delete }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(t.deleteText);
    await user.click(screen.getByRole("button", { name: messages.common.confirm }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(deleteCommentAction).toHaveBeenCalledWith("c1");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("keeps the confirmation on failure and can cancel it", async () => {
    vi.mocked(deleteCommentAction).mockResolvedValue({ ok: false, error: "forbidden" });
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: t.delete }));
    await user.click(screen.getByRole("button", { name: messages.common.confirm }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(router.refresh).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: messages.common.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});
