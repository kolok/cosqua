import { describe, expect, it, vi } from "vitest";
import { buildSystemPrompt, languageName } from "@/lib/ai/prompt";
import { listUsableProviders, toProviderDTO } from "@/lib/ai/providers";
import { encryptSecret } from "@/lib/crypto";
import {
  MAX_IMPORT_ROWS,
  detectKind,
  parseCsv,
  parseImportFile,
  parseXlsx,
} from "@/lib/import/parse";
import { validateRows } from "@/lib/import/validate";
import { readSheet } from "read-excel-file/universal-single-thread";
import { prismaMock } from "../helpers/prisma-mock";

vi.mock("read-excel-file/universal-single-thread", () => ({ readSheet: vi.fn() }));

describe("AI providers", () => {
  it("lists the enabled providers of the organization, with at least one model", async () => {
    const provider = { id: "p1", name: "A", type: "OPENAI", defaultModel: "m1", isDefault: true };
    prismaMock.aIProvider.findMany.mockResolvedValue([
      { ...provider, models: ["m1", "m2"], apiKeyEncrypted: "secret" },
      { ...provider, models: [], apiKeyEncrypted: "secret" },
    ]);
    expect(await listUsableProviders("org1")).toEqual([
      { ...provider, models: ["m1", "m2"] },
      { ...provider, models: ["m1"] },
    ]);
    expect(prismaMock.aIProvider.findMany.mock.lastCall![0].where).toEqual({
      organizationId: "org1",
      enabled: true,
    });
  });

  it("flags a key that cannot be decrypted", () => {
    const dto = toProviderDTO({ apiKeyEncrypted: "broken" } as Parameters<typeof toProviderDTO>[0]);
    expect(dto).toMatchObject({ hasApiKey: true, apiKeyHint: "⚠" });
  });

  it("requires ENCRYPTION_KEY", () => {
    vi.stubEnv("ENCRYPTION_KEY", undefined);
    expect(() => encryptSecret("x")).toThrow(/not set/);
  });
});

describe("system prompt", () => {
  const ctx = {
    criterionPublicId: "1.1",
    criterionName: "Alt text",
    criterionDescription: "",
    resources: [],
    language: languageName("fr-FR"),
  };

  it("handles missing descriptions and resources", () => {
    const prompt = buildSystemPrompt(ctx);
    expect(prompt).toContain("Detailed description: (none)");
    expect(prompt).toContain("No resources were provided");
    expect(prompt).toContain("Respond in French.");
    expect(languageName("en")).toBe("English");
  });

  it("lists the resources", () => {
    const resources = [
      { name: "Repo", type: "CODE", url: "https://r.test", description: "Main" },
      { name: "Doc", type: "DOC", url: "", description: "" },
    ];
    expect(buildSystemPrompt({ ...ctx, resources })).toContain(
      "- Repo (CODE) — https://r.test: Main\n- Doc (DOC)",
    );
  });
});

describe("import parsing", () => {
  it("converts spreadsheet cells to text", async () => {
    vi.mocked(readSheet).mockResolvedValue([
      ["id", "name", null, "description"],
      [1.1, new Date("2026-01-15T00:00:00Z"), "ignored", null],
      [null, null, null, null],
    ] as never);
    expect(await parseXlsx(new ArrayBuffer(0))).toEqual([
      { line: 2, values: { public_id: "1.1", name: "2026-01-15", description: "" } },
    ]);
  });

  it("limits the number of rows", () => {
    expect(() => parseCsv(`id\n${"1\n".repeat(MAX_IMPORT_ROWS + 1)}`)).toThrow("too_many_rows");
  });

  it("decodes CSV and text files", async () => {
    const buffer = new TextEncoder().encode("id,nom\n1,Été\n").buffer as ArrayBuffer;
    expect(detectKind("a.txt")).toBe("csv");
    expect((await parseImportFile("a.csv", buffer))[0].values.name).toBe("Été");
  });

  it("reports missing columns", () => {
    expect(validateRows([{ line: 2, values: {} }]).errors).toEqual([
      { line: 2, field: "public_id", code: "required" },
      { line: 2, field: "name", code: "required" },
    ]);
  });
});
