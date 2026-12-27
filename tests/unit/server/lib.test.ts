import nodemailer from "nodemailer";
import { redirect } from "next/navigation";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { ActionError, formToObject, runAction, zodFieldErrors } from "@/lib/action";
import { sendMail } from "@/lib/mail";
import { hashPassword, verifyPassword } from "@/lib/passwords";
import { ForbiddenError, NotFoundError } from "@/lib/permissions";
import {
  descriptionSchema,
  emailSchema,
  idSchema,
  nameSchema,
  optionalUrlSchema,
  passwordSchema,
} from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { formData } from "../helpers/fixtures";
import { expectRedirect } from "../helpers/navigation";

vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn() } }));

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError("db", { code, clientVersion: "7" });
const failWith = (error: unknown) => runAction(() => Promise.reject(error));

describe("runAction", () => {
  it("wraps the result", async () => {
    expect(await runAction(async () => 42)).toEqual({ ok: true, data: 42 });
  });

  it("maps known errors to codes", async () => {
    expect(await failWith(new ActionError("last_admin", { role: ["x"] }))).toEqual({
      ok: false,
      error: "last_admin",
      fieldErrors: { role: ["x"] },
    });
    const invalid = z.object({ a: z.string("required") }).safeParse({}).error;
    expect(await failWith(invalid)).toEqual({
      ok: false,
      error: "validation",
      fieldErrors: { a: ["required"] },
    });
    expect(await failWith(new ForbiddenError())).toEqual({ ok: false, error: "forbidden" });
    expect(await failWith(new NotFoundError())).toEqual({ ok: false, error: "not_found" });
    expect(await failWith(prismaError("P2002"))).toEqual({ ok: false, error: "conflict" });
    expect(await failWith(prismaError("P2025"))).toEqual({ ok: false, error: "not_found" });
  });

  it("logs unexpected errors without exposing them", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await failWith(new Error("secret detail"))).toEqual({ ok: false, error: "unexpected" });
    expect(await failWith(prismaError("P1001"))).toEqual({ ok: false, error: "unexpected" });
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("lets redirects through", async () => {
    await expectRedirect(
      runAction(async () => redirect("/x")),
      "/x",
    );
  });
});

describe("action helpers", () => {
  it("zodFieldErrors groups messages by path, root errors under _", () => {
    const schema = z.object({ a: z.object({ b: z.string().min(2, "short").regex(/x/, "x") }) });
    expect(zodFieldErrors(schema.safeParse({ a: { b: "a" } }).error!)).toEqual({
      "a.b": ["short", "x"],
    });
    expect(zodFieldErrors(z.string("root").safeParse(1).error!)).toEqual({ _: ["root"] });
  });

  it("formToObject keeps strings only", () => {
    expect(formToObject(formData({ a: "1", file: new File(["x"], "x.csv") }))).toEqual({ a: "1" });
  });
});

describe("schemas", () => {
  const code = (schema: z.ZodType, value: unknown) =>
    schema.safeParse(value).error?.issues[0].message;

  it("normalize and validate values with translation keys", () => {
    expect(nameSchema.parse(" a ")).toBe("a");
    expect(code(nameSchema, " ")).toBe("required");
    expect(code(nameSchema, "a".repeat(256))).toBe("too_long");
    expect(descriptionSchema.parse(undefined)).toBe("");
    expect(code(descriptionSchema, "a".repeat(20001))).toBe("too_long");
    expect(emailSchema.parse(" A@B.test ")).toBe("a@b.test");
    expect(code(emailSchema, "nope")).toBe("invalid_email");
    expect(code(passwordSchema, "1234567")).toBe("password_too_short");
    expect(code(passwordSchema, "a".repeat(201))).toBe("too_long");
    expect(optionalUrlSchema.parse(undefined)).toBe("");
    expect(optionalUrlSchema.parse("https://a.test")).toBe("https://a.test");
    expect(code(optionalUrlSchema, "javascript:alert(1)")).toBe("invalid_url");
    expect(idSchema.safeParse("").success).toBe(false);
  });
});

describe("passwords", () => {
  it("hashes and verifies", async () => {
    const hash = await hashPassword("secret-1");
    expect(hash).not.toContain("secret-1");
    expect(await verifyPassword("secret-1", hash)).toBe(true);
    expect(await verifyPassword("secret-2", hash)).toBe(false);
  });
});

describe("cn", () => {
  it("joins classes, the last Tailwind utility winning", () => {
    expect(cn("p-2", false, "p-4")).toBe("p-4");
  });
});

describe("sendMail", () => {
  const mail = { to: "ada@example.test", subject: "Hi", text: "Body" };

  it("logs the email when SMTP is not configured", async () => {
    vi.stubEnv("SMTP_HOST", "");
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    await sendMail(mail);
    expect(log.mock.lastCall![0]).toContain("Body");
    expect(nodemailer.createTransport).not.toHaveBeenCalled();
  });

  it("sends through SMTP, with credentials when given", async () => {
    const send = vi.fn();
    vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail: send } as never);
    vi.stubEnv("SMTP_HOST", "smtp.test");
    vi.stubEnv("SMTP_PORT", undefined);
    vi.stubEnv("SMTP_USER", undefined);
    vi.stubEnv("SMTP_FROM", undefined);
    await sendMail(mail);
    expect(nodemailer.createTransport).toHaveBeenLastCalledWith({
      host: "smtp.test",
      port: 587,
      secure: false,
      auth: undefined,
    });
    expect(send).toHaveBeenCalledWith({ from: "COSQUA <no-reply@cosqua.local>", ...mail });

    vi.stubEnv("SMTP_PORT", "465");
    vi.stubEnv("SMTP_USER", "u");
    vi.stubEnv("SMTP_PASSWORD", "p");
    vi.stubEnv("SMTP_FROM", "from@cosqua.test");
    await sendMail(mail);
    expect(nodemailer.createTransport).toHaveBeenLastCalledWith({
      host: "smtp.test",
      port: 465,
      secure: true,
      auth: { user: "u", pass: "p" },
    });
    expect(send).toHaveBeenLastCalledWith({ from: "from@cosqua.test", ...mail });
  });
});
