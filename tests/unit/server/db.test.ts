import { PrismaPg } from "@prisma/adapter-pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";

// The only test of the real module: the client and its driver are mocked.
vi.unmock("@/lib/db");
vi.mock("@prisma/adapter-pg", () => ({ PrismaPg: vi.fn(class {}) }));
vi.mock("@/generated/prisma/client", () => ({ PrismaClient: vi.fn(class {}) }));

const store = globalThis as { prisma?: unknown };
const load = async () => {
  vi.resetModules();
  return (await import("@/lib/db")).prisma;
};
const reset = () => {
  delete store.prisma;
};

beforeEach(reset);
afterEach(reset);

describe("prisma client", () => {
  it("connects to DATABASE_URL and is reused across hot reloads", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://test");
    const first = await load();
    expect(PrismaPg).toHaveBeenCalledWith({ connectionString: "postgresql://test" });
    expect(await load()).toBe(first);
    expect(PrismaClient).toHaveBeenCalledOnce();
  });

  it("is not kept on globalThis in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await load();
    expect(store.prisma).toBeUndefined();
  });
});
