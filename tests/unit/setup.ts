/**
 * Runs before every unit test file. Unit tests never reach a database, the
 * network or a third party: Prisma and Next's request APIs are mocked here, and
 * any socket or fetch that slips through fails the test.
 */
import { Socket } from "node:net";
import { beforeEach, vi } from "vitest";

vi.mock("@/lib/db", async () => ({
  prisma: (await import("./helpers/prisma-mock")).prismaMock,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

vi.mock("next/headers", async () => {
  const { cookieStore, headerStore } = await import("./helpers/request");
  return { cookies: vi.fn(async () => cookieStore), headers: vi.fn(async () => headerStore) };
});

const blocked = (what: string) => () => {
  throw new Error(`Unit tests must not use the network (${what}): mock the call.`);
};
Socket.prototype.connect = blocked("socket") as never;

beforeEach(async () => {
  vi.stubGlobal("fetch", vi.fn(blocked("fetch")));
  (await import("./helpers/request")).resetRequest();
});
