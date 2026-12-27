import { randomBytes } from "node:crypto";
import { createUIMessageStreamResponse, streamText, toUIMessageStream } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ai/criteria/[id]/route";
import { GET } from "@/app/api/libraries/[id]/export/route";
import { DEFAULT_QUESTION } from "@/lib/ai/prompt";
import { createLanguageModel, ProviderConfigError } from "@/lib/ai/registry";
import { encryptSecret } from "@/lib/crypto";
import { ForbiddenError } from "@/lib/permissions";
import { getCurrentUser, getOrgContext, requirePermission } from "@/lib/session";
import { orgContext } from "../helpers/fixtures";
import { prismaMock } from "../helpers/prisma-mock";

vi.mock("@/lib/session", () => ({
  getCurrentUser: vi.fn(),
  getOrgContext: vi.fn(),
  requirePermission: vi.fn(),
}));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn(async () => "en") }));
vi.mock("ai", () => ({
  createUIMessageStreamResponse: vi.fn(() => new Response("stream")),
  streamText: vi.fn(() => ({ stream: "model-stream" })),
  toUIMessageStream: vi.fn(() => "ui-stream"),
}));
vi.mock("@/lib/ai/registry", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/ai/registry")>()),
  createLanguageModel: vi.fn(() => "the-model"),
}));

const ctx = orgContext("WRITER");
const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("GET /api/libraries/[id]/export", () => {
  const library = {
    slug: "rgaa",
    organizationId: "org1" as string | null,
    criteria: ["1.10", "1.2"].map((publicId) => ({
      publicId,
      name: "N",
      description: "",
      tags: [{ name: "Web" }],
    })),
  };
  const get = () => GET(new Request("https://cosqua.test"), params("l1"));

  beforeEach(() => {
    vi.mocked(getCurrentUser).mockResolvedValue(ctx.user);
    vi.mocked(getOrgContext).mockResolvedValue(ctx);
    prismaMock.auditLibrary.findUnique.mockResolvedValue(library);
  });

  it("downloads the criteria in natural order", async () => {
    const response = await get();
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="rgaa.csv"');
    const lines = (await response.text()).split("\r\n");
    expect(lines.map((l) => l.split(",")[0])).toEqual(["public_id", "1.2", "1.10"]);
  });

  it("requires a session, and hides unknown or foreign libraries", async () => {
    vi.mocked(getOrgContext).mockResolvedValue({
      ...ctx,
      organization: { ...ctx.organization, id: "org2" },
    });
    expect((await get()).status).toBe(404);
    vi.mocked(getOrgContext).mockResolvedValue(null);
    expect((await get()).status).toBe(404);
    prismaMock.auditLibrary.findUnique.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    expect((await get()).status).toBe(401);
  });

  it("gives global libraries to any signed-in user", async () => {
    vi.mocked(getOrgContext).mockResolvedValue(null);
    prismaMock.auditLibrary.findUnique.mockResolvedValue({ ...library, organizationId: null });
    expect((await get()).status).toBe(200);
  });
});

describe("POST /api/ai/criteria/[id]", () => {
  const body = { sessionId: "session-1", providerId: "p1", model: "m1", message: " Why? " };
  const post = (payload: unknown = body) =>
    POST(
      new Request("https://cosqua.test", {
        method: "POST",
        body: typeof payload === "string" ? payload : JSON.stringify(payload),
      }),
      params("ac1"),
    );
  const failure = async (response: Response) => [response.status, (await response.json()).error];
  const provider = {
    id: "p1",
    type: "ANTHROPIC",
    baseUrl: null,
    models: ["m1", "m2"],
    defaultModel: "m1",
    apiKeyEncrypted: null as string | null,
  };
  const callbacks = () =>
    vi.mocked(streamText).mock.lastCall![0] as unknown as {
      onError: (event: { error: unknown }) => Promise<void>;
      onEnd: (event: { text: string }) => Promise<void>;
    };

  beforeEach(() => {
    vi.stubEnv("ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    vi.mocked(requirePermission).mockResolvedValue(ctx);
    prismaMock.projectAuditCriterion.findFirst.mockResolvedValue({
      id: "ac1",
      criterion: { publicId: "1.1", name: "Alt text", description: "D" },
      audit: { projectId: "proj1" },
    });
    prismaMock.aIProvider.findFirst.mockResolvedValue(provider);
    prismaMock.aiSession.create.mockResolvedValue({ id: "session-1", messages: [] });
    prismaMock.resource.findMany.mockResolvedValue([
      { name: "Repo", type: "FRONTEND_CODE", url: "https://repo.test", description: "" },
    ]);
  });

  it("creates the session, stores the question and streams the answer", async () => {
    prismaMock.aIProvider.findFirst.mockResolvedValue({
      ...provider,
      apiKeyEncrypted: encryptSecret("sk-live"),
    });
    expect(await (await post()).text()).toBe("stream");
    expect(requirePermission).toHaveBeenCalledWith("ai:use");
    expect(prismaMock.aIProvider.findFirst).toHaveBeenCalledWith({
      where: { id: "p1", organizationId: "org1", enabled: true },
    });
    expect(createLanguageModel).toHaveBeenCalledWith(
      { type: "ANTHROPIC", apiKey: "sk-live", baseUrl: null },
      "m1",
    );
    expect(prismaMock.aiSession.create.mock.lastCall![0].data).toEqual({
      id: "session-1",
      auditCriterionId: "ac1",
      userId: "user1",
      aiProviderId: "p1",
      model: "m1",
      title: "Why?",
    });
    expect(prismaMock.aiMessage.create).toHaveBeenCalledExactlyOnceWith({
      data: { sessionId: "session-1", role: "USER", content: "Why?" },
    });
    expect(streamText).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "the-model",
        messages: [{ role: "user", content: "Why?" }],
        instructions: expect.stringMatching(
          /1\.1 — Alt text[^]*in English[^]*https:\/\/repo\.test/,
        ),
      }),
    );
    expect(createUIMessageStreamResponse).toHaveBeenCalledWith({ stream: "ui-stream" });
  });

  it("continues a session with its history, in the language of the user", async () => {
    vi.mocked(requirePermission).mockResolvedValue(orgContext("WRITER", { locale: "fr" }));
    prismaMock.aiSession.findUnique.mockResolvedValue({
      id: "session-1",
      auditCriterionId: "ac1",
      messages: [
        { role: "USER", content: "q1" },
        { role: "ASSISTANT", content: "a1" },
      ],
    });
    await post({ ...body, message: " " });
    expect(prismaMock.aiSession.create).not.toHaveBeenCalled();
    expect(prismaMock.aiSession.update).toHaveBeenCalledWith({
      where: { id: "session-1" },
      data: { aiProviderId: "p1", model: "m1" },
    });
    expect(streamText).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          { role: "user", content: "q1" },
          { role: "assistant", content: "a1" },
          { role: "user", content: DEFAULT_QUESTION },
        ],
        instructions: expect.stringContaining("Respond in French"),
      }),
    );
  });

  it("stores the answer when the stream ends", async () => {
    await post();
    prismaMock.aiMessage.create.mockClear();
    await callbacks().onEnd({ text: "" });
    expect(prismaMock.aiMessage.create).not.toHaveBeenCalled();
    await callbacks().onEnd({ text: "Because" });
    expect(prismaMock.aiMessage.create).toHaveBeenCalledExactlyOnceWith({
      data: { sessionId: "session-1", role: "ASSISTANT", content: "Because" },
    });
    expect(prismaMock.aiSession.update).toHaveBeenCalled();
  });

  it("stores provider errors instead of the answer", async () => {
    await post();
    prismaMock.aiMessage.create.mockClear();
    await callbacks().onError({ error: new Error("overloaded") });
    await callbacks().onError({ error: "offline" });
    await callbacks().onEnd({ text: "partial" });
    expect(prismaMock.aiMessage.create.mock.calls.map(([arg]) => arg.data)).toEqual([
      { sessionId: "session-1", role: "ERROR", content: "overloaded" },
      { sessionId: "session-1", role: "ERROR", content: "offline" },
    ]);
    const { onError } = vi.mocked(toUIMessageStream).mock.lastCall![0];
    expect(onError!(new Error("overloaded"))).toBe("overloaded");
    expect(onError!("x")).toBe("AI provider error");
  });

  it("refuses users without the permission", async () => {
    vi.mocked(requirePermission).mockRejectedValueOnce(new ForbiddenError("ai:use"));
    expect(await failure(await post())).toEqual([403, "forbidden"]);
    vi.mocked(requirePermission).mockRejectedValueOnce(new Error("db down"));
    await expect(post()).rejects.toThrow("db down");
  });

  it("validates the body and the model", async () => {
    expect(await failure(await post("not json"))).toEqual([400, "validation"]);
    expect(await failure(await post({ ...body, sessionId: "../x" }))).toEqual([400, "validation"]);
    expect(await failure(await post({ ...body, model: "m9" }))).toEqual([400, "validation"]);
    prismaMock.aIProvider.findFirst.mockResolvedValue({ ...provider, models: [] });
    expect((await post()).status).toBe(200);
  });

  it("hides criteria, providers and sessions the user cannot reach", async () => {
    prismaMock.aiSession.findUnique.mockResolvedValue({
      id: "session-1",
      auditCriterionId: "other",
      messages: [],
    });
    expect(await failure(await post())).toEqual([404, "not_found"]);
    prismaMock.aIProvider.findFirst.mockResolvedValue(null);
    expect(await failure(await post())).toEqual([404, "no_provider"]);
    prismaMock.projectAuditCriterion.findFirst.mockResolvedValue(null);
    expect(await failure(await post())).toEqual([404, "not_found"]);
    prismaMock.projectAuditCriterion.findFirst.mockRejectedValue(new Error("db down"));
    await expect(post()).rejects.toThrow("db down");
    expect(streamText).not.toHaveBeenCalled();
  });

  it("reports a misconfigured provider or an unreadable key", async () => {
    vi.mocked(createLanguageModel).mockImplementationOnce(() => {
      throw new ProviderConfigError("missing_api_key");
    });
    expect(await failure(await post())).toEqual([400, "missing_api_key"]);
    prismaMock.aIProvider.findFirst.mockResolvedValue({ ...provider, apiKeyEncrypted: "broken" });
    expect(await failure(await post())).toEqual([500, "provider_key_unreadable"]);
  });
});
