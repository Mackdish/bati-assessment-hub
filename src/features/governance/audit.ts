// Security and activity log helpers (migration 0035): labels, browser summaries and CSV export.

export type AuditCategory = "security" | "activity";
export type AuditRow = {
  id: string;
  created_at: string;
  action: string;
  category?: AuditCategory | null;
  actor_id: string | null;
  organization_id: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  details?: Record<string, unknown> | null;
};

/** "Chrome on Windows" from a user-agent string; empty when there is none. */
export function describeUserAgent(ua: string | null | undefined): string {
  if (!ua) return "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /curl|python|node|axios|okhttp/i.test(ua)
              ? "Script"
              : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iOS/.test(ua)
        ? "iOS"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

/** Plain-language extra detail for an entry, e.g. the email of a deleted account. */
export function describeDetails(row: AuditRow): string {
  const d = row.details ?? {};
  const parts: string[] = [];
  if (row.action === "Changed sign-in email" && d["from"] && d["to"])
    parts.push(`${String(d["from"])} → ${String(d["to"])}`);
  else if (d["email"]) parts.push(String(d["email"]));
  if (d["invited"] === true) parts.push("invited");
  if (row.ip_address) parts.push(`IP ${row.ip_address}`);
  const agent = describeUserAgent(row.user_agent);
  if (agent) parts.push(agent);
  return parts.join(" · ");
}

export function matchesAuditFilter(
  row: AuditRow,
  filter: { category: "all" | AuditCategory; search: string },
  names: { actor: string; organisation: string },
): boolean {
  if (filter.category !== "all" && (row.category ?? "activity") !== filter.category) return false;
  const q = filter.search.trim().toLowerCase();
  if (!q) return true;
  return [row.action, names.actor, names.organisation, describeDetails(row)]
    .join(" ")
    .toLowerCase()
    .includes(q);
}

function csvCell(value: string): string {
  // Quote every cell; neutralise spreadsheet formulas (CSV injection).
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** CSV of the shown entries, for auditors. */
export function auditCsv(
  rows: AuditRow[],
  nameOf: (row: AuditRow) => { actor: string; organisation: string },
): string {
  const header = ["Time (UTC)", "Category", "Action", "Actor", "Organisation", "Details"];
  const lines = rows.map((row) => {
    const names = nameOf(row);
    return [
      new Date(row.created_at).toISOString(),
      row.category ?? "activity",
      row.action,
      names.actor,
      names.organisation,
      describeDetails(row),
    ]
      .map(csvCell)
      .join(",");
  });
  return [header.map(csvCell).join(","), ...lines].join("\r\n");
}
