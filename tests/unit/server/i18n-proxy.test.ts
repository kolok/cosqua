import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { isLocale, negotiateLocale } from "@/i18n/config";
import getConfig from "@/i18n/request";
import { config, proxy } from "@/proxy";
import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import { cookieStore, headerStore } from "../helpers/request";

vi.mock("next-intl/server", () => ({ getRequestConfig: (create: unknown) => create }));

describe("locale negotiation", () => {
  it("recognizes supported locales", () => {
    expect(["fr", "en", "de", "", undefined, 1].map(isLocale)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it.each([
    ["en-US,en;q=0.9", "en"],
    ["de-DE, fr;q=0.8", "fr"],
    ["de", "fr"],
    ["", "fr"],
    [null, "fr"],
  ])("Accept-Language %s gives %s", (header, locale) => {
    expect(negotiateLocale(header)).toBe(locale);
  });
});

describe("next-intl request config", () => {
  const load = () => getConfig({ requestLocale: Promise.resolve(undefined) });

  it("prefers the cookie, then the browser language", async () => {
    headerStore.set("accept-language", "en");
    expect(await load()).toEqual({ locale: "en", messages: en });
    cookieStore.set("NEXT_LOCALE", "fr");
    expect(await load()).toEqual({ locale: "fr", messages: fr });
    cookieStore.set("NEXT_LOCALE", "xx");
    expect(await load()).toMatchObject({ locale: "en" });
  });
});

describe("proxy", () => {
  const visit = (path: string, cookie?: string) =>
    proxy(new NextRequest(`https://cosqua.test${path}`, { headers: cookie ? { cookie } : {} }));
  const passes = (response: Response) => response.headers.get("x-middleware-next") === "1";

  it.each(["/", "/login", "/signup", "/forgot-password", "/reset-password/token"])(
    "lets visitors open %s",
    (path) => expect(passes(visit(path))).toBe(true),
  );

  it("sends visitors to the login page and remembers the target", () => {
    for (const path of ["/projects?q=a b", "/loginx"]) {
      const response = visit(path);
      expect(response.status).toBe(307);
      const url = new URL(response.headers.get("location")!);
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("callbackUrl")).toBe(path.replaceAll(" ", "%20"));
    }
  });

  it.each(["authjs.session-token", "__Secure-authjs.session-token"])(
    "lets requests with the %s cookie through",
    (name) => expect(passes(visit("/projects", `${name}=x`))).toBe(true),
  );

  it("skips API routes and static files", () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    expect(matcher.test("/projects/site")).toBe(true);
    for (const path of ["/api/auth/session", "/_next/static/x.js", "/logo.svg", "/samples/a.csv"])
      expect(matcher.test(path)).toBe(false);
  });
});
