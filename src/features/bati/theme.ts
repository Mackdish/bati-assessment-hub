// Light/dark theme. The choice is kept in localStorage; until the user chooses, the
// operating system's preference applies. THEME_INIT_SCRIPT runs in <head> before the
// first paint so pages never flash the wrong theme.

export type Theme = "light" | "dark";
export const THEME_STORAGE_KEY = "bati-theme";

export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="light"&&t!=="dark")t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";var d=document.documentElement;d.classList.toggle("dark",t==="dark");d.style.colorScheme=t;}catch(e){}})();`;

/** The theme currently applied to the page. */
export function currentTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/** Applies a theme and remembers it (storage can be unavailable; the page still switches). */
export function setTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* Private browsing or blocked storage: the choice lasts for this page only. */
  }
}
