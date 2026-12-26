import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

// Shared CI runners are slower than a laptop: give async queries more room than the 1s default.
configure({ asyncUtilTimeout: 5000 });

// Integration tests opt into `// @vitest-environment node`, where there is no
// window. Only install the browser shims when a DOM environment is present.
if (typeof window !== "undefined") {
  Object.defineProperty(window, "scrollTo", {
    writable: true,
    value: () => {},
  });

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    }),
  });
}
