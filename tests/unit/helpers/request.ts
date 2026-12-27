import { vi } from "vitest";

/** In-memory `cookies()` / `headers()` (see setup.ts), emptied before each test. */
const jar = new Map<string, string>();

export const cookieStore = {
  get: vi.fn((name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined)),
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  set: vi.fn((name: string, value: string, options?: object) => void jar.set(name, value)),
  delete: vi.fn((name: string) => void jar.delete(name)),
};

export const headerStore = new Headers();

export function resetRequest() {
  jar.clear();
  for (const key of [...headerStore.keys()]) headerStore.delete(key);
}
