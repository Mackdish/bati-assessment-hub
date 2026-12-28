import { describe, expect, it } from "vitest";
import { isTestSite } from "./environment";

describe("which BATI system", () => {
  it("treats the VPS addresses as live", () => {
    expect(isTestSite("bati-index.com")).toBe(false);
    expect(isTestSite("www.bati-index.com")).toBe(false);
    expect(isTestSite("localhost")).toBe(false);
  });
  it("treats the Cloudflare and Lovable addresses as the test system", () => {
    expect(isTestSite("bati.macknonvulimu.workers.dev")).toBe(true);
    expect(isTestSite("BATI.MACKNONVULIMU.WORKERS.DEV")).toBe(true);
    expect(isTestSite("preview--bati.lovable.app")).toBe(true);
    expect(isTestSite("abc.lovableproject.com")).toBe(true);
  });
});
