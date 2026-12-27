import { randomBytes } from "node:crypto";
import { generateText } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLanguageModel, ProviderConfigError } from "@/lib/ai/registry";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { ForbiddenError } from "@/lib/permissions";
import { requirePermission } from "@/lib/session";
import {
  deleteAIProviderAction,
  saveAIProviderAction,
  setDefaultAIProviderAction,
  testAIProviderAction,
} from "@/server/actions/ai-providers";
import { formData, orgContext } from "../helpers/fixtures";
import { prismaMock } from "../helpers/prisma-mock";

vi.mock("@/lib/session", () => ({ requirePermission: vi.fn() }));
vi.mock("ai", () => ({ generateText: vi.fn() }));
vi.mock("@/lib/ai/registry", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/ai/registry")>()),
  createLanguageModel: vi.fn(),
}));

const ok = { ok: true, data: undefined };
const values = {
  name: "Claude",
  type: "ANTHROPIC",
  apiKey: "sk-secret-key",
  models: "m2, m1\nm2",
  defaultModel: "m1",
  enabled: "on",
};

beforeEach(() => {
  vi.stubEnv("ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  vi.mocked(requirePermission).mockResolvedValue(orgContext("ADMIN"));
  prismaMock.aIProvider.count.mockResolvedValue(1);
});

describe("saveAIProviderAction", () => {
  const created = () => prismaMock.aIProvider.create.mock.lastCall![0].data;
  const updated = () => prismaMock.aIProvider.update.mock.lastCall![0].data;

  it("creates a provider with an encrypted key and unique models", async () => {
    expect(await saveAIProviderAction(null, formData(values))).toEqual(ok);
    expect(requirePermission).toHaveBeenCalledWith("aiProvider:manage");
    expect(created()).toMatchObject({
      organizationId: "org1",
      name: "Claude",
      baseUrl: null,
      models: ["m2", "m1"],
      enabled: true,
      isDefault: false,
    });
    expect(created().apiKeyEncrypted).not.toContain("sk-secret-key");
    expect(decryptSecret(created().apiKeyEncrypted)).toBe("sk-secret-key");
    expect(prismaMock.aIProvider.updateMany).not.toHaveBeenCalled();
  });

  it("makes the first provider the default and lists its default model", async () => {
    prismaMock.aIProvider.count.mockResolvedValue(0);
    const form = formData({ ...values, models: "m2", enabled: "" });
    expect(await saveAIProviderAction(null, form)).toEqual(ok);
    expect(created()).toMatchObject({ isDefault: true, enabled: false, models: ["m1", "m2"] });
  });

  it("removes the default flag of the others", async () => {
    await saveAIProviderAction(null, formData({ ...values, isDefault: "on" }));
    expect(prismaMock.aIProvider.updateMany).toHaveBeenCalledWith({
      where: { organizationId: "org1", isDefault: true },
      data: { isDefault: false },
    });
  });

  it("keeps the stored key when the field is left empty", async () => {
    prismaMock.aIProvider.findFirst
      .mockResolvedValueOnce({ id: "p1", apiKeyEncrypted: "stored" })
      .mockResolvedValueOnce(null);
    const form = formData({ ...values, id: "p1", apiKey: "" });
    expect(await saveAIProviderAction(null, form)).toEqual(ok);
    expect(prismaMock.aIProvider.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: "p1", organizationId: "org1" },
    });
    expect(updated()).toMatchObject({ apiKeyEncrypted: "stored" });
    expect(prismaMock.aIProvider.create).not.toHaveBeenCalled();
  });

  it("clears the key of a provider that does not need one", async () => {
    prismaMock.aIProvider.findFirst
      .mockResolvedValueOnce({ id: "p1", apiKeyEncrypted: "stored" })
      .mockResolvedValueOnce(null);
    const form = formData({
      ...values,
      id: "p1",
      type: "OPENAI_COMPATIBLE",
      baseUrl: "http://ollama.test/v1",
      apiKey: "",
      clearApiKey: "on",
    });
    expect(await saveAIProviderAction(null, form)).toEqual(ok);
    expect(updated()).toMatchObject({ apiKeyEncrypted: null, baseUrl: "http://ollama.test/v1" });
  });

  it("requires a key or a base URL according to the type", async () => {
    expect(await saveAIProviderAction(null, formData({ ...values, apiKey: "" }))).toMatchObject({
      fieldErrors: { apiKey: ["required"] },
    });
    expect(
      await saveAIProviderAction(null, formData({ ...values, type: "OPENAI_COMPATIBLE" })),
    ).toMatchObject({ fieldErrors: { baseUrl: ["required"] } });
    expect(
      await saveAIProviderAction(null, formData({ ...values, baseUrl: "not a url" })),
    ).toMatchObject({ fieldErrors: { baseUrl: ["invalid_url"] } });
  });

  it("refuses duplicate names and providers of another organization", async () => {
    prismaMock.aIProvider.findFirst.mockResolvedValueOnce({ id: "p2" });
    expect(await saveAIProviderAction(null, formData(values))).toMatchObject({
      error: "conflict",
      fieldErrors: { name: ["name_taken"] },
    });
    expect(await saveAIProviderAction(null, formData({ ...values, id: "p9" }))).toMatchObject({
      error: "not_found",
    });
    expect(prismaMock.aIProvider.create).not.toHaveBeenCalled();
  });
});

describe("deleteAIProviderAction and setDefaultAIProviderAction", () => {
  it("act on a provider of the organization", async () => {
    prismaMock.aIProvider.findFirst.mockResolvedValue({ id: "p1" });
    expect(await setDefaultAIProviderAction("p1")).toEqual(ok);
    expect(prismaMock.aIProvider.updateMany).toHaveBeenCalledWith({
      where: { organizationId: "org1", isDefault: true },
      data: { isDefault: false },
    });
    expect(prismaMock.aIProvider.update).toHaveBeenCalledWith({
      where: { id: "p1" },
      data: { isDefault: true, enabled: true },
    });
    expect(await deleteAIProviderAction("p1")).toEqual(ok);
    expect(prismaMock.aIProvider.delete).toHaveBeenCalledWith({ where: { id: "p1" } });
  });

  it("do not touch other organizations", async () => {
    expect(await setDefaultAIProviderAction("p9")).toMatchObject({ error: "not_found" });
    expect(await deleteAIProviderAction("p9")).toMatchObject({ error: "not_found" });
    expect(prismaMock.aIProvider.update).not.toHaveBeenCalled();
    expect(prismaMock.aIProvider.delete).not.toHaveBeenCalled();
  });
});

describe("testAIProviderAction", () => {
  const provider = { id: "p1", type: "ANTHROPIC", baseUrl: null, defaultModel: "m1" };

  it("sends a minimal prompt with the decrypted key", async () => {
    prismaMock.aIProvider.findFirst.mockResolvedValue({
      ...provider,
      apiKeyEncrypted: encryptSecret("sk-live"),
    });
    vi.mocked(createLanguageModel).mockReturnValue("the-model");
    vi.mocked(generateText).mockResolvedValue({ text: "OK" } as never);
    expect(await testAIProviderAction("p1")).toEqual({ ok: true, data: { reply: "OK" } });
    expect(createLanguageModel).toHaveBeenCalledWith(
      { type: "ANTHROPIC", apiKey: "sk-live", baseUrl: null },
      "m1",
    );
    expect(generateText).toHaveBeenCalledWith(
      expect.objectContaining({ model: "the-model", maxRetries: 0 }),
    );
  });

  it("reports configuration and connection errors", async () => {
    prismaMock.aIProvider.findFirst.mockResolvedValue({ ...provider, apiKeyEncrypted: null });
    vi.mocked(createLanguageModel).mockImplementationOnce(() => {
      throw new ProviderConfigError("missing_api_key");
    });
    expect(await testAIProviderAction("p1")).toMatchObject({ error: "missing_api_key" });
    vi.mocked(generateText).mockRejectedValueOnce(new Error("401 unauthorized"));
    expect(await testAIProviderAction("p1")).toEqual({
      ok: false,
      error: "connection_failed",
      fieldErrors: { _: ["401 unauthorized"] },
    });
    vi.mocked(generateText).mockRejectedValueOnce("offline");
    expect(await testAIProviderAction("p1")).toMatchObject({ fieldErrors: { _: ["offline"] } });
  });

  it("is refused without the permission", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new ForbiddenError("aiProvider:manage"));
    expect(await testAIProviderAction("p1")).toMatchObject({ error: "forbidden" });
    expect(generateText).not.toHaveBeenCalled();
  });
});
