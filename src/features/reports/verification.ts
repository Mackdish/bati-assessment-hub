const CODE_PATTERN = /^BATI(-[0-9A-F]{4}){4}$/;

/**
 * Accepts a verification code as people type or paste it (any case, spaces,
 * missing dashes, or the whole verification URL) and returns the canonical
 * BATI-XXXX-XXXX-XXXX-XXXX form, or null when it cannot be a valid code.
 */
export function normaliseVerificationCode(input: string | null | undefined): string | null {
  if (!input) return null;
  let value = String(input).trim();
  const fromUrl = value.match(/[?&]code=([^&#\s]+)/i);
  if (fromUrl) value = decodeURIComponent(fromUrl[1]!);
  const hex = value
    .toUpperCase()
    .replace(/^BATI/, "")
    .replace(/[^0-9A-F]/g, "");
  if (hex.length !== 16) return null;
  const code = `BATI-${hex.match(/.{4}/g)!.join("-")}`;
  return CODE_PATTERN.test(code) ? code : null;
}
