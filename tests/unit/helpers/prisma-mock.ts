import { vi, type Mock } from "vitest";

// Loosely typed on purpose: tests return the few fields the code under test reads.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyMock = Mock<(...args: any[]) => any>;
type ModelMock = Record<string, AnyMock>;
type PrismaMock = Record<string, ModelMock> & { $transaction: AnyMock };

function lazy<T>(create: (key: string) => T): Record<string, T> {
  const cache = new Map<string, T>();
  return new Proxy({} as Record<string, T>, {
    get(_target, key) {
      // Not a thenable, and symbols are never models.
      if (typeof key !== "string" || key === "then") return undefined;
      if (!cache.has(key)) cache.set(key, create(key));
      return cache.get(key);
    },
  });
}

/**
 * Stand-in for the Prisma client: `prismaMock.<model>.<method>` is a `vi.fn()`
 * created on first access (resolves to undefined until configured).
 * `$transaction` supports both forms: callback (receives the mock) and array.
 */
export const prismaMock = lazy((key) =>
  key === "$transaction"
    ? vi.fn((arg: unknown) =>
        typeof arg === "function" ? arg(prismaMock) : Promise.all(arg as Promise<unknown>[]),
      )
    : lazy(() => vi.fn(async () => undefined)),
) as unknown as PrismaMock;
