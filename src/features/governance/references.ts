/** The next reference in a series such as EV-001, EV-002 (ignores other formats). */
export function nextReference(prefix: string, existing: (string | null | undefined)[], width = 3) {
  const pattern = new RegExp(`^${prefix.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}-(\\d+)$`, "i");
  const max = existing.reduce((m, ref) => {
    const n = Number(pattern.exec(String(ref ?? "").trim())?.[1] ?? 0);
    return Math.max(m, n);
  }, 0);
  return `${prefix}-${String(max + 1).padStart(width, "0")}`;
}
