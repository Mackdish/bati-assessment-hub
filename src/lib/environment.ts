// Which BATI system a page is running on. The VPS (bati-index.com) is the live system; the
// Cloudflare and Lovable addresses are the test system, where changes are tried first.

export const LIVE_SITE_URL = "https://bati-index.com";

const TEST_HOST_SUFFIXES = [".workers.dev", ".lovable.app", ".lovableproject.com"];

export function isTestSite(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return TEST_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}
