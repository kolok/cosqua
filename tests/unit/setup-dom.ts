/** Extra setup for component tests (*.test.tsx, jsdom). */
import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// CI runners are slow: wait longer than the default second for findBy* and waitFor.
configure({ asyncUtilTimeout: 5_000 });

vi.mock("next/navigation", async (importActual) => {
  const { router, navigation } = await import("./helpers/navigation");
  return {
    // redirect() and notFound() stay real: they throw, see helpers/navigation.ts.
    ...(await importActual<typeof import("next/navigation")>()),
    useRouter: () => router,
    usePathname: () => navigation.pathname,
    useSearchParams: () => navigation.searchParams,
    useParams: () => ({}),
  };
});

vi.mock("next-intl/server", async () => {
  const { createFormatter, createTranslator } = await import("next-intl");
  const { NOW } = await import("./helpers/fixtures");
  const { default: messages } = await import("../../messages/fr.json");
  return {
    getLocale: async () => "fr",
    getMessages: async () => messages,
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: "fr", messages, namespace: namespace as never }),
    getFormatter: async () => createFormatter({ locale: "fr", timeZone: "UTC", now: NOW }),
  };
});

// Browser APIs that jsdom does not implement.
class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

beforeEach(async () => {
  (await import("./helpers/navigation")).resetNavigation();
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.scrollTo = () => {};
  Element.prototype.getAnimations = () => [];
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.cookie = "sidebar_state=; max-age=0";
});
