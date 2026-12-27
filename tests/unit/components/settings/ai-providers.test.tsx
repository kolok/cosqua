import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { AIProvidersManager } from "@/components/settings/ai-providers";
import { SUGGESTED_MODELS } from "@/lib/ai/registry";
import type { AIProviderDTO } from "@/lib/ai/providers";
import {
  deleteAIProviderAction,
  saveAIProviderAction,
  setDefaultAIProviderAction,
  testAIProviderAction,
} from "@/server/actions/ai-providers";
import { messages, renderUi } from "../../helpers/render";

vi.mock("@/server/actions/ai-providers", () => ({
  deleteAIProviderAction: vi.fn(),
  saveAIProviderAction: vi.fn(),
  setDefaultAIProviderAction: vi.fn(),
  testAIProviderAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const t = messages.aiProviders;
const ok = { ok: true, data: undefined } as const;

const provider = (over: Partial<AIProviderDTO> = {}): AIProviderDTO => ({
  id: "p1",
  name: "Claude",
  type: "ANTHROPIC",
  baseUrl: null,
  models: ["model-a", "model-b"],
  defaultModel: "model-a",
  enabled: true,
  isDefault: true,
  hasApiKey: true,
  apiKeyHint: "sk-…abcd",
  ...over,
});
const local = provider({
  id: "p2",
  name: "Ollama",
  type: "OPENAI_COMPATIBLE",
  baseUrl: "http://localhost:11434/v1",
  models: ["llama3.1"],
  defaultModel: "llama3.1",
  enabled: false,
  isDefault: false,
  hasApiKey: false,
  apiKeyHint: null,
});

const sent = () =>
  Object.fromEntries(
    vi.mocked(saveAIProviderAction).mock.lastCall!.at(-1) as unknown as FormData,
  ) as Record<string, string>;
const card = (name: string) => within(screen.getByText(name).closest("li")!);
const field = (label: string) =>
  screen.getByLabelText(new RegExp(`^${label}\\*?$`)) as HTMLInputElement;
const button = (name: string) => screen.getByRole("button", { name });

async function openMenu(user: ReturnType<typeof renderUi>["user"], name: string) {
  await user.click(card(name).getByRole("button", { name: messages.common.actions }));
  return screen.findByRole("menu");
}

describe("AIProvidersManager list", () => {
  it("shows an empty state whose buttons open the creation dialog", async () => {
    const { user } = renderUi(<AIProvidersManager providers={[]} />);
    expect(screen.getByText(t.emptyTitle)).toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: t.add });
    expect(buttons).toHaveLength(2);
    await user.click(buttons[1]);
    expect(await screen.findByRole("dialog", { name: t.add })).toBeInTheDocument();
  });

  it("describes each provider", () => {
    renderUi(<AIProvidersManager providers={[provider(), local]} />);
    const claude = card("Claude");
    expect(claude.getByText(t.default)).toBeInTheDocument();
    expect(claude.queryByText(t.disabled)).not.toBeInTheDocument();
    expect(claude.getByText("Clé : sk-…abcd")).toBeInTheDocument();
    expect(claude.getByText("model-b")).toBeInTheDocument();
    const ollama = card("Ollama");
    expect(ollama.getByText(t.disabled)).toBeInTheDocument();
    expect(ollama.getByText(t.noKey)).toBeInTheDocument();
    expect(ollama.getByText("http://localhost:11434/v1")).toBeInTheDocument();
    expect(ollama.queryByText(t.default)).not.toBeInTheDocument();
  });
});

describe("AIProvidersManager connection test", () => {
  it.each([
    [" Bonjour ", "Bonjour"],
    ["  ", "OK"],
  ])("toasts the reply %j as %s", async (reply, shown) => {
    vi.mocked(testAIProviderAction).mockResolvedValue({ ok: true, data: { reply } });
    const { user } = renderUi(<AIProvidersManager providers={[provider()]} />);
    await user.click(button(t.test));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(`Connexion réussie : « ${shown} »`),
    );
    expect(testAIProviderAction).toHaveBeenCalledWith("p1");
  });

  it.each([
    [{ _: ["401 Unauthorized"] }, { description: "401 Unauthorized" }],
    [undefined, undefined],
  ])("toasts a failure with its detail when there is one (%j)", async (fieldErrors, options) => {
    vi.mocked(testAIProviderAction).mockResolvedValue({
      ok: false,
      error: "connection_failed",
      fieldErrors,
    });
    const { user } = renderUi(<AIProvidersManager providers={[provider()]} />);
    await user.click(button(t.test));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(messages.errors.connection_failed, options),
    );
  });

  it("disables every test button while one is running", async () => {
    let finish!: () => void;
    vi.mocked(testAIProviderAction).mockReturnValue(
      new Promise((resolve) => (finish = () => resolve({ ok: true, data: { reply: "ok" } }))),
    );
    const { user } = renderUi(<AIProvidersManager providers={[provider(), local]} />);
    await user.click(card("Claude").getByRole("button", { name: t.test }));
    for (const b of screen.getAllByRole("button", { name: new RegExp(`${t.test}$`) }))
      expect(b).toBeDisabled();
    finish();
    await waitFor(() => expect(card("Ollama").getByRole("button", { name: t.test })).toBeEnabled());
  });
});

describe("AIProvidersManager menu", () => {
  it("offers to make default only the other providers", async () => {
    const { user } = renderUi(<AIProvidersManager providers={[provider()]} />);
    const menu = await openMenu(user, "Claude");
    expect(within(menu).queryByRole("menuitem", { name: t.makeDefault })).not.toBeInTheDocument();
  });

  it.each([
    [ok, "success", t.defaultSet],
    [{ ok: false, error: "forbidden" }, "error", messages.errors.forbidden],
  ] as const)("sets the default provider (%j)", async (result, kind, message) => {
    vi.mocked(setDefaultAIProviderAction).mockResolvedValue(result);
    const { user } = renderUi(<AIProvidersManager providers={[local]} />);
    await openMenu(user, "Ollama");
    await user.click(screen.getByRole("menuitem", { name: t.makeDefault }));
    await waitFor(() => expect(toast[kind]).toHaveBeenCalledWith(message));
    expect(setDefaultAIProviderAction).toHaveBeenCalledWith("p2");
  });

  it("deletes only once confirmed", async () => {
    vi.mocked(deleteAIProviderAction).mockResolvedValue(ok);
    const { user } = renderUi(<AIProvidersManager providers={[provider()]} />);
    const askToDelete = async () => {
      await openMenu(user, "Claude");
      await user.click(screen.getByRole("menuitem", { name: messages.common.delete }));
      return within(await screen.findByRole("alertdialog", { name: t.deleteTitle }));
    };
    let dialog = await askToDelete();
    expect(
      dialog.getByText("Le provider « Claude » ne sera plus utilisable par l'assistant."),
    ).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: messages.common.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(deleteAIProviderAction).not.toHaveBeenCalled();

    dialog = await askToDelete();
    await user.click(dialog.getByRole("button", { name: messages.common.delete }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(t.deleted));
    expect(deleteAIProviderAction).toHaveBeenCalledWith("p1");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});

describe("AIProvidersManager form", () => {
  async function create() {
    const view = renderUi(<AIProvidersManager providers={[local]} />);
    await view.user.click(button(t.add));
    await screen.findByRole("dialog", { name: t.add });
    return view;
  }
  async function edit(p: AIProviderDTO) {
    const view = renderUi(<AIProvidersManager providers={[p]} />);
    await openMenu(view.user, p.name);
    await view.user.click(screen.getByRole("menuitem", { name: messages.common.edit }));
    await screen.findByRole("dialog", { name: t.edit });
    return view;
  }
  const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  it("suggests the models of the chosen type on creation", async () => {
    const { user } = await create();
    expect(field(t.defaultModel)).toHaveValue(SUGGESTED_MODELS.ANTHROPIC[0]);
    expect(field(t.apiKey)).toBeInTheDocument();
    expect(screen.getByText(t.apiKeyHint)).toBeInTheDocument();
    expect(screen.getByText(t.baseUrlOptional)).toBeInTheDocument();
    await user.selectOptions(field(t.type), "OPENAI_COMPATIBLE");
    expect(field(t.defaultModel)).toHaveValue(SUGGESTED_MODELS.OPENAI_COMPATIBLE[0]);
    expect(field(t.models)).toHaveValue(SUGGESTED_MODELS.OPENAI_COMPATIBLE.join("\n"));
    expect(screen.getByText(t.baseUrlCompatible)).toBeInTheDocument();
    expect(field(t.baseUrl)).toHaveAttribute("placeholder", "http://localhost:11434/v1");
  });

  it("sends the new provider, then toasts and closes", async () => {
    vi.mocked(saveAIProviderAction).mockResolvedValue(ok);
    const { user } = await create();
    await user.type(field(t.name), "Mistral");
    await user.selectOptions(field(t.type), "MISTRAL");
    await user.type(field(t.apiKey), "secret");
    await user.clear(field(t.defaultModel));
    await user.type(field(t.defaultModel), "m1");
    await user.clear(field(t.models));
    await user.type(field(t.models), "m1{Enter}m2");
    await user.click(screen.getByRole("checkbox", { name: t.isDefault }));
    await user.click(button(messages.common.save));
    await closed();
    expect(toast.success).toHaveBeenCalledWith(t.saved);
    expect(sent()).toEqual({
      name: "Mistral",
      type: "MISTRAL",
      apiKey: "secret",
      baseUrl: "",
      defaultModel: "m1",
      models: "m1\nm2",
      enabled: "on",
      isDefault: "on",
    });
  });

  it("keeps the stored values and models when editing", async () => {
    vi.mocked(saveAIProviderAction).mockResolvedValue(ok);
    const { user } = await edit(provider());
    expect(field(t.name)).toHaveValue("Claude");
    expect(field(t.apiKey)).toHaveAttribute("placeholder", "••••••••");
    expect(
      screen.getByText("Clé actuelle : sk-…abcd. Laissez vide pour la conserver."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: t.clearKey })).not.toBeInTheDocument();
    await user.selectOptions(field(t.type), "OPENAI");
    expect(field(t.defaultModel)).toHaveValue("model-a");
    await user.click(screen.getByRole("switch", { name: t.enabled }));
    await user.click(button(messages.common.save));
    await closed();
    expect(sent()).toMatchObject({
      id: "p1",
      type: "OPENAI",
      apiKey: "",
      enabled: "",
      models: "model-a\nmodel-b",
      isDefault: "on",
    });
  });

  it("can clear the stored key of a provider that does not require one", async () => {
    vi.mocked(saveAIProviderAction).mockResolvedValue(ok);
    const { user } = await edit({ ...local, hasApiKey: true, apiKeyHint: null });
    await user.click(screen.getByRole("checkbox", { name: t.clearKey }));
    await user.click(button(messages.common.save));
    await closed();
    expect(sent()).toMatchObject({ id: "p2", clearApiKey: "on" });
  });

  it("shows field errors and stays open", async () => {
    vi.mocked(saveAIProviderAction).mockResolvedValue({
      ok: false,
      error: "validation",
      fieldErrors: {
        name: ["name_taken"],
        apiKey: ["required"],
        baseUrl: ["invalid_url"],
        defaultModel: ["too_long"],
      },
    });
    const { user } = await create();
    await user.type(field(t.name), "Claude");
    await user.click(button(messages.common.save));
    for (const code of ["name_taken", "required", "invalid_url", "too_long"] as const)
      expect(await screen.findByText(messages.validation[code])).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts errors that concern no field", async () => {
    vi.mocked(saveAIProviderAction).mockResolvedValue({ ok: false, error: "forbidden" });
    const { user } = await create();
    await user.type(field(t.name), "Claude");
    await user.click(button(messages.common.save));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.forbidden));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes on cancel or Escape without saving", async () => {
    const { user } = await create();
    await user.click(button(messages.common.cancel));
    await closed();
    await user.click(button(t.add));
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await closed();
    expect(saveAIProviderAction).not.toHaveBeenCalled();
  });
});
