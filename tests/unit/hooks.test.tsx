import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { useIsMobile } from "@/hooks/use-mobile";

function media(initial: boolean) {
  const listeners = new Set<() => void>();
  const mql = {
    matches: initial,
    addEventListener: (_: string, l: () => void) => void listeners.add(l),
    removeEventListener: (_: string, l: () => void) => void listeners.delete(l),
  };
  const matchMedia = vi.fn(() => mql);
  vi.stubGlobal("matchMedia", matchMedia);
  const resize = (matches: boolean) => {
    mql.matches = matches;
    listeners.forEach((l) => l());
  };
  return { listeners, matchMedia, resize };
}

describe("useIsMobile", () => {
  it("follows the media query below the md breakpoint and unsubscribes", () => {
    const { listeners, matchMedia, resize } = media(false);
    const { result, unmount } = renderHook(() => useIsMobile());
    expect(matchMedia).toHaveBeenCalledWith("(max-width: 767px)");
    expect(result.current).toBe(false);
    act(() => resize(true));
    expect(result.current).toBe(true);
    unmount();
    expect(listeners.size).toBe(0);
  });

  it("is false during server rendering", () => {
    media(true);
    const Probe = () => createElement("p", null, String(useIsMobile()));
    expect(renderToString(createElement(Probe))).toBe("<p>false</p>");
  });
});
