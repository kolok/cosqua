import { Socket } from "node:net";
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { prismaMock } from "./helpers/prisma-mock";

describe("unit test isolation", () => {
  it("replaces the database client", () => {
    expect(prisma).toBe(prismaMock);
  });

  it("blocks the network", () => {
    expect(() => fetch("https://example.test")).toThrow(/must not use the network/);
    expect(() => new Socket().connect(5433, "localhost")).toThrow(/must not use the network/);
  });
});
