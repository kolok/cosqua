import { useChat } from "@ai-sdk/react";
import { screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import {
  Assistant,
  type AssistantProvider,
  type AssistantSession,
} from "@/components/criteria/assistant";
import { router } from "../../helpers/navigation";
import { messages, renderUi } from "../../helpers/render";

type Request = { messages: unknown[]; body?: object };
type TransportOptions = {
  api: string;
  prepareSendMessagesRequest: (request: Request) => { body: object };
};
const transports = vi.hoisted(() => [] as TransportOptions[]);

vi.mock("@ai-sdk/react", () => ({ useChat: vi.fn() }));
// No real transport: nothing can reach the network.
vi.mock("ai", () => ({
  DefaultChatTransport: class {
    constructor(options: TransportOptions) {
      transports.push(options);
    }
  },
}));

const t = messages.ai;
const providers: AssistantProvider[] = [
  { id: "p1", name: "Anthropic", models: ["a-1", "a-2"], defaultModel: "a-1", isDefault: false },
  { id: "p2", name: "Local", models: ["org::m", "m2"], defaultModel: "org::m", isDefault: true },
];
const session = (over: Partial<AssistantSession> = {}): AssistantSession => ({
  id: "s1",
  title: "First talk",
  updatedAt: "2026-01-01T00:00:00Z",
  providerId: "p1",
  model: "a-2",
  messages: [
    { id: "m1", role: "USER", content: "Question?" },
    { id: "m2", role: "ASSISTANT", content: "**Answer**" },
    { id: "m3", role: "ERROR", content: "quota exceeded" },
  ],
  ...over,
});

const sendMessage = vi.fn();
const stop = vi.fn();
type ChatOptions = { id: string; messages: unknown[]; onFinish: () => void };
let chat: ChatOptions;

function mockChat(state: { status?: string; error?: Error; messages?: unknown[] } = {}) {
  vi.mocked(useChat).mockImplementation(((options: ChatOptions) => {
    chat = options;
    return {
      messages: state.messages ?? options.messages,
      status: state.status ?? "ready",
      error: state.error,
      sendMessage,
      stop,
    };
  }) as never);
}

function setup(
  props: Partial<React.ComponentProps<typeof Assistant>> = {},
  state: Parameters<typeof mockChat>[0] = {},
) {
  transports.length = 0;
  mockChat(state);
  return renderUi(
    <NextIntlClientProvider
      locale="fr"
      messages={messages}
      timeZone="UTC"
      now={new Date("2026-01-03T00:00:00Z")}
    >
      <Assistant
        auditCriterionId="r1"
        providers={providers}
        sessions={[]}
        canConfigure={false}
        {...props}
      />
    </NextIntlClientProvider>,
  );
}
const input = () => screen.getByRole("textbox", { name: t.placeholder });
const modelSelect = () => screen.getByRole("combobox", { name: t.model });

describe("Assistant without provider", () => {
  it("lets admins configure one", () => {
    setup({ providers: [], canConfigure: true });
    expect(screen.getByText(t.noProviderAdmin)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.configure })).toHaveAttribute(
      "href",
      "/settings/ai-providers",
    );
    expect(useChat).not.toHaveBeenCalled();
  });

  it("asks members to contact an admin", () => {
    setup({ providers: [] });
    expect(screen.getByText(t.noProviderMember)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("Assistant chat", () => {
  it("starts an empty conversation on the default provider", () => {
    setup();
    expect(screen.getByText(t.intro)).toBeInTheDocument();
    expect(modelSelect()).toHaveValue("p2::org::m");
    expect(chat.messages).toEqual([]);
    expect(chat.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.queryByRole("button", { name: /Historique/ })).not.toBeInTheDocument();
  });

  it("sends the typed question, or the default one, with the chosen model", async () => {
    const { user } = setup();
    await user.selectOptions(modelSelect(), "p1::a-2");
    await user.click(screen.getByRole("button", { name: t.askGeneral }));
    expect(sendMessage).toHaveBeenLastCalledWith(
      { text: t.defaultQuestion },
      { body: { providerId: "p1", model: "a-2" } },
    );
    await user.selectOptions(modelSelect(), "p2::org::m");
    await user.type(input(), "  Why?  ");
    await user.click(screen.getByRole("button", { name: t.send }));
    expect(sendMessage).toHaveBeenLastCalledWith(
      { text: "Why?" },
      { body: { providerId: "p2", model: "org::m" } },
    );
    expect(input()).toHaveValue("");
  });

  it("sends on Enter but not on Shift+Enter", async () => {
    const { user } = setup();
    await user.type(input(), "a{Shift>}{Enter}{/Shift}b");
    expect(sendMessage).not.toHaveBeenCalled();
    expect(input()).toHaveValue("a\nb");
    await user.keyboard("{Enter}");
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith({ text: "a\nb" }, expect.anything());
  });

  it("builds a request holding only the last message and the session", async () => {
    setup({ sessions: [session()] });
    const transport = transports.at(-1)!;
    expect(transport.api).toBe("/api/ai/criteria/r1");
    const part = (text: string) => ({ type: "text", text });
    expect(
      transport.prepareSendMessagesRequest({
        messages: [
          { parts: [part("old")] },
          { parts: [part("Hel"), { type: "step-start" }, part("lo")] },
        ],
        body: { providerId: "p1", model: "a-1" },
      }),
    ).toEqual({ body: { providerId: "p1", model: "a-1", sessionId: "s1", message: "Hello" } });
  });

  it("shows the saved conversation with its model", () => {
    setup({ sessions: [session()] });
    expect(modelSelect()).toHaveValue("p1::a-2");
    expect(screen.getByText("Question?")).toBeInTheDocument();
    expect(screen.getByText("Answer").tagName).toBe("STRONG");
    expect(screen.getByText(/quota exceeded/)).toHaveTextContent(`${t.errorPrefix} quota exceeded`);
    expect(screen.queryByText(t.intro)).not.toBeInTheDocument();
  });

  it.each([
    [{ model: "gone" }, "p1::a-1"],
    [{ providerId: "deleted" }, "p2::org::m"],
  ])("falls back when the saved model is unavailable %o", (over, value) => {
    setup({ sessions: [session(over)] });
    expect(modelSelect()).toHaveValue(value);
  });

  it("uses the first provider when none is the default", () => {
    setup({ providers: [providers[0]] });
    expect(modelSelect()).toHaveValue("p1::a-1");
  });

  it("browses the history and starts a new conversation", async () => {
    const { user } = setup({
      sessions: [session(), session({ id: "s2", title: "", messages: [] })],
    });
    const history = screen.getByRole("button", { name: "Historique (2)" });
    await user.click(history);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    for (const item of screen.getAllByRole("listitem"))
      expect(item).toHaveTextContent("il y a 2 jours");
    await user.click(screen.getByRole("button", { name: new RegExp(t.untitled) }));
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(chat.id).toBe("s2");
    expect(screen.getByText(t.intro)).toBeInTheDocument();
    await user.click(history);
    await user.click(history);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    await user.click(history);
    await user.click(screen.getByRole("button", { name: t.newChat }));
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(["s1", "s2"]).not.toContain(chat.id);
    expect(chat.messages).toEqual([]);
  });

  it("can stop while busy, and does not send again", async () => {
    const { user } = setup({}, { status: "submitted" });
    expect(screen.getByText(t.thinking)).toBeInTheDocument();
    await user.type(input(), "more{Enter}");
    expect(sendMessage).not.toHaveBeenCalled();
    expect(input()).toHaveValue("more");
    await user.click(screen.getByRole("button", { name: t.stop }));
    expect(stop).toHaveBeenCalled();
  });

  it("shows a spinner while the streamed answer is still empty", () => {
    setup({}, { status: "streaming", messages: [{ id: "x", role: "assistant", parts: [] }] });
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText(t.thinking)).not.toBeInTheDocument();
  });

  it.each([
    ['{"error":"no_provider"}', messages.errors.no_provider],
    ['{"message":"x"}', '{"message":"x"}'],
    ["Network down", "Network down"],
  ])("shows the error %s", (message, text) => {
    setup({}, { error: new Error(message) });
    expect(screen.getByRole("alert")).toHaveTextContent(`${t.errorPrefix} ${text}`);
  });

  it("refreshes the page when an answer is complete", () => {
    setup();
    chat.onFinish();
    expect(router.refresh).toHaveBeenCalled();
  });
});
