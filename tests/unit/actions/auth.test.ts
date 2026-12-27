import { createHash } from "node:crypto";
import { AuthError } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { signIn, signOut } from "@/auth";
import { sendMail } from "@/lib/mail";
import {
  forgotPasswordAction,
  githubLoginAction,
  loginAction,
  logoutAction,
  resetPasswordAction,
  signupAction,
} from "@/server/actions/auth";
import { formData } from "../helpers/fixtures";
import { prismaMock } from "../helpers/prisma-mock";
import { headerStore } from "../helpers/request";

vi.mock("@/auth", () => ({ signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/mail", () => ({ sendMail: vi.fn() }));
vi.mock("@/lib/passwords", () => ({
  MIN_PASSWORD_LENGTH: 8,
  hashPassword: vi.fn(async (plain: string) => `hashed:${plain}`),
}));

const ok = { ok: true, data: undefined };
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

describe("signupAction", () => {
  const values = {
    name: "Ada",
    email: "Ada@Example.test",
    password: "password-1",
    confirm: "password-1",
  };

  it("creates the account with a hashed password, then signs in", async () => {
    expect(await signupAction(null, formData(values))).toEqual(ok);
    expect(prismaMock.user.create).toHaveBeenCalledWith({
      data: { name: "Ada", email: "ada@example.test", passwordHash: "hashed:password-1" },
    });
    expect(signIn).toHaveBeenCalledWith("credentials", {
      email: "Ada@Example.test",
      password: "password-1",
      redirectTo: "/onboarding",
    });
  });

  it("refuses an email already used", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "user1" });
    expect(await signupAction(null, formData(values))).toMatchObject({
      error: "email_taken",
      fieldErrors: { email: ["email_taken"] },
    });
    expect(prismaMock.user.create).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("checks the confirmation and the password length", async () => {
    expect(await signupAction(null, formData({ ...values, confirm: "other" }))).toMatchObject({
      fieldErrors: { confirm: ["password_mismatch"] },
    });
    expect(
      await signupAction(null, formData({ ...values, password: "short", confirm: "short" })),
    ).toMatchObject({ fieldErrors: { password: ["password_too_short"] } });
  });
});

describe("loginAction", () => {
  it.each([
    ["/projects?q=a", "/projects?q=a"],
    ["https://evil.test", "/dashboard"],
    ["//evil.test", "/dashboard"],
    [undefined, "/dashboard"],
  ])("only redirects inside the app (%s)", async (callbackUrl, redirectTo) => {
    const form = formData({
      email: "a@b.test",
      password: "x",
      ...(callbackUrl && { callbackUrl }),
    });
    expect(await loginAction(null, form)).toEqual(ok);
    expect(signIn).toHaveBeenCalledWith("credentials", {
      email: "a@b.test",
      password: "x",
      redirectTo,
    });
  });

  it("reports wrong credentials", async () => {
    vi.mocked(signIn).mockRejectedValue(new AuthError("CredentialsSignin"));
    expect(await loginAction(null, formData({}))).toEqual({
      ok: false,
      error: "invalid_credentials",
    });
  });

  it("lets the redirect through", async () => {
    const redirect = new Error("NEXT_REDIRECT");
    vi.mocked(signIn).mockRejectedValue(redirect);
    await expect(loginAction(null, formData({}))).rejects.toBe(redirect);
  });
});

describe("githubLoginAction and logoutAction", () => {
  it("delegates to Auth.js", async () => {
    await githubLoginAction(formData({ callbackUrl: "/libraries" }));
    expect(signIn).toHaveBeenCalledWith("github", { redirectTo: "/libraries" });
    await logoutAction();
    expect(signOut).toHaveBeenCalledWith({ redirectTo: "/login" });
  });
});

describe("forgotPasswordAction", () => {
  const form = () => formData({ email: "ada@example.test" });
  const sentUrl = () => vi.mocked(sendMail).mock.lastCall![0].text.split(": ")[1];

  beforeEach(() => {
    vi.stubEnv("AUTH_URL", "");
    prismaMock.user.findUnique.mockResolvedValue({ id: "user1" });
  });

  it("emails a one-hour link and only stores the hash of the token", async () => {
    vi.stubEnv("AUTH_URL", "https://cosqua.test/");
    const before = Date.now();
    expect(await forgotPasswordAction(null, form())).toEqual(ok);
    expect(vi.mocked(sendMail).mock.lastCall![0].to).toBe("ada@example.test");
    const [, token] = sentUrl().match(/^https:\/\/cosqua\.test\/reset-password\/([\w-]{43})$/)!;
    const { data } = prismaMock.passwordResetToken.create.mock.lastCall![0];
    expect(data).toMatchObject({ userId: "user1", tokenHash: sha256(token) });
    const ttl = data.expiresAt.getTime() - before;
    expect(ttl).toBeGreaterThanOrEqual(3_600_000);
    expect(ttl).toBeLessThan(3_610_000);
  });

  it("derives the URL from the request without AUTH_URL", async () => {
    await forgotPasswordAction(null, form());
    expect(sentUrl()).toMatch(/^http:\/\/localhost:3000\/reset-password\//);
    headerStore.set("host", "app.test");
    await forgotPasswordAction(null, form());
    expect(sentUrl()).toMatch(/^http:\/\/app\.test\/reset-password\//);
    headerStore.set("x-forwarded-host", "public.test");
    headerStore.set("x-forwarded-proto", "https, http");
    await forgotPasswordAction(null, form());
    expect(sentUrl()).toMatch(/^https:\/\/public\.test\/reset-password\//);
  });

  it("answers the same way for unknown emails, without sending anything", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    expect(await forgotPasswordAction(null, form())).toEqual(ok);
    expect(sendMail).not.toHaveBeenCalled();
    expect(prismaMock.passwordResetToken.create).not.toHaveBeenCalled();
  });

  it("validates the email", async () => {
    expect(await forgotPasswordAction(null, formData({}))).toMatchObject({
      error: "validation",
      fieldErrors: { _: ["invalid_email"] },
    });
  });
});

describe("resetPasswordAction", () => {
  const token = "token-1234567890";
  const form = () => formData({ token, password: "new-password", confirm: "new-password" });
  const record = {
    id: "r1",
    userId: "user1",
    usedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
  };

  it("updates the password and consumes the token", async () => {
    prismaMock.passwordResetToken.findUnique.mockResolvedValue(record);
    expect(await resetPasswordAction(null, form())).toEqual(ok);
    expect(prismaMock.passwordResetToken.findUnique).toHaveBeenCalledWith({
      where: { tokenHash: sha256(token) },
    });
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "user1" },
      data: { passwordHash: "hashed:new-password" },
    });
    expect(prismaMock.passwordResetToken.update).toHaveBeenCalledWith({
      where: { id: "r1" },
      data: { usedAt: expect.any(Date) },
    });
  });

  it.each([
    ["unknown", null],
    ["used", { ...record, usedAt: new Date() }],
    ["expired", { ...record, expiresAt: new Date(Date.now() - 1) }],
  ])("refuses an %s token", async (_label, found) => {
    prismaMock.passwordResetToken.findUnique.mockResolvedValue(found);
    expect(await resetPasswordAction(null, form())).toMatchObject({ error: "invalid_token" });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("checks the confirmation", async () => {
    expect(
      await resetPasswordAction(null, formData({ token, password: "new-password", confirm: "x" })),
    ).toMatchObject({ fieldErrors: { confirm: ["password_mismatch"] } });
  });
});
