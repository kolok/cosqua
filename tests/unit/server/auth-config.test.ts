import NextAuth, { type NextAuthConfig } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
// Loaded before vi.resetModules(), so that "@/auth" gets the same prismaMock as this file.
import "@/lib/db";
import { verifyPassword } from "@/lib/passwords";
import { prismaMock } from "../helpers/prisma-mock";

vi.mock("next-auth", () => ({
  default: vi.fn(() => ({ handlers: { GET: "get", POST: "post" } })),
}));
vi.mock("@auth/prisma-adapter", () => ({ PrismaAdapter: vi.fn() }));
vi.mock("@/lib/passwords", () => ({ verifyPassword: vi.fn() }));

type Credentials = { id: string; options: { authorize: (raw: unknown) => Promise<unknown> } };

async function loadConfig(github = false) {
  vi.resetModules();
  vi.stubEnv("AUTH_GITHUB_ID", github ? "id" : "");
  vi.stubEnv("AUTH_GITHUB_SECRET", github ? "secret" : "");
  const { githubEnabled } = await import("@/auth");
  const config = vi.mocked(NextAuth).mock.lastCall![0] as NextAuthConfig;
  return { githubEnabled, config, providers: config.providers as unknown as Credentials[] };
}

describe("Auth.js configuration", () => {
  it("enables GitHub only when it is configured", async () => {
    const without = await loadConfig();
    expect(without.githubEnabled).toBe(false);
    expect(without.providers.map((p) => p.id)).toEqual(["credentials"]);
    const withGithub = await loadConfig(true);
    expect(withGithub.githubEnabled).toBe(true);
    expect(withGithub.providers.map((p) => p.id)).toEqual(["credentials", "github"]);
  });

  it("carries the user id from the token to the session", async () => {
    const { jwt, session } = (await loadConfig()).config.callbacks!;
    expect(jwt!({ token: {}, user: { id: "user1" } } as never)).toEqual({ sub: "user1" });
    expect(jwt!({ token: { sub: "user1" } } as never)).toEqual({ sub: "user1" });
    expect(session!({ session: { user: {} }, token: { sub: "user1" } } as never)).toEqual({
      user: { id: "user1" },
    });
    expect(session!({ session: { user: {} }, token: {} } as never)).toEqual({ user: {} });
  });

  it("exposes the route handlers", async () => {
    const route = await import("@/app/api/auth/[...nextauth]/route");
    expect(route).toMatchObject({ GET: "get", POST: "post" });
  });
});

describe("credentials sign-in", () => {
  const user = { id: "user1", email: "ada@example.test", name: "Ada", image: null };
  const credentials = { email: "Ada@Example.test", password: "secret" };
  let authorize: Credentials["options"]["authorize"];

  beforeEach(async () => {
    authorize = (await loadConfig()).providers[0].options.authorize;
  });

  it("returns the user, without the hash, when the password matches", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ ...user, passwordHash: "hash" });
    vi.mocked(verifyPassword).mockResolvedValue(true);
    expect(await authorize(credentials)).toEqual(user);
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { email: "ada@example.test" },
    });
    expect(verifyPassword).toHaveBeenCalledWith("secret", "hash");
  });

  it("refuses invalid input, unknown users, OAuth-only users and wrong passwords", async () => {
    expect(await authorize({ email: "x", password: "" })).toBeNull();
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
    expect(await authorize(credentials)).toBeNull();
    prismaMock.user.findUnique.mockResolvedValue({ ...user, passwordHash: null });
    expect(await authorize(credentials)).toBeNull();
    expect(verifyPassword).not.toHaveBeenCalled();
    prismaMock.user.findUnique.mockResolvedValue({ ...user, passwordHash: "hash" });
    vi.mocked(verifyPassword).mockResolvedValue(false);
    expect(await authorize(credentials)).toBeNull();
  });
});
