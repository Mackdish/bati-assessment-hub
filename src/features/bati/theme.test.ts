import { beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY, currentTheme, setTheme } from "./theme";

function runInit(prefersDark: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: prefersDark }) as any;
  new Function(THEME_INIT_SCRIPT)();
}

describe("theme", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
  });

  it("follows the system preference until the user chooses", () => {
    runInit(true);
    expect(currentTheme()).toBe("dark");
    runInit(false);
    expect(currentTheme()).toBe("light");
  });

  it("remembers the user's choice over the system preference", () => {
    setTheme("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    runInit(false);
    expect(currentTheme()).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });
});
