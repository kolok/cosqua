import { expect, vi } from "vitest";

/** What the mocked `next/navigation` hooks return (see setup-dom.ts). */
export const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  prefetch: vi.fn(),
};

export const navigation = { pathname: "/", searchParams: new URLSearchParams() };

export function resetNavigation() {
  navigation.pathname = "/";
  navigation.searchParams = new URLSearchParams();
}

/** Next's redirect() and notFound() throw errors identified by their digest. */
export async function expectRedirect(promise: Promise<unknown>, url: string) {
  await expect(promise).rejects.toMatchObject({
    digest: expect.stringMatching(/^NEXT_REDIRECT;/),
  });
  const error = await promise.catch((e: { digest: string }) => e);
  expect((error as { digest: string }).digest.split(";")[2]).toBe(url);
}

export async function expectNotFound(promise: Promise<unknown>) {
  await expect(promise).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
}
