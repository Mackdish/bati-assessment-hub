import { describe, expect, it } from "vitest";
import {
  auditCsv,
  describeDetails,
  describeUserAgent,
  matchesAuditFilter,
  type AuditRow,
} from "./audit";

const chromeWin =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const firefoxLinux = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";
const safariIphone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

const signIn: AuditRow = {
  id: "1",
  created_at: "2026-12-28T10:00:00Z",
  action: "Signed in",
  category: "security",
  actor_id: "u1",
  organization_id: null,
  ip_address: "41.90.1.2",
  user_agent: chromeWin,
};

describe("security log helpers", () => {
  it("summarises browsers", () => {
    expect(describeUserAgent(chromeWin)).toBe("Chrome on Windows");
    expect(describeUserAgent(firefoxLinux)).toBe("Firefox on Linux");
    expect(describeUserAgent(safariIphone)).toBe("Safari on iOS");
    expect(describeUserAgent("curl/8.5.0")).toBe("Script");
    expect(describeUserAgent(null)).toBe("");
  });

  it("describes details in plain words", () => {
    expect(describeDetails(signIn)).toBe("IP 41.90.1.2 · Chrome on Windows");
    expect(
      describeDetails({
        ...signIn,
        action: "Changed sign-in email",
        ip_address: null,
        user_agent: null,
        details: { from: "a@x.org", to: "b@x.org" },
      }),
    ).toBe("a@x.org → b@x.org");
    expect(
      describeDetails({
        ...signIn,
        action: "Account created",
        ip_address: null,
        user_agent: null,
        details: { email: "new@x.org", invited: true },
      }),
    ).toBe("new@x.org · invited");
  });

  it("filters by category and words, including names", () => {
    const names = { actor: "Sant Czola", organisation: "" };
    expect(matchesAuditFilter(signIn, { category: "security", search: "" }, names)).toBe(true);
    expect(matchesAuditFilter(signIn, { category: "activity", search: "" }, names)).toBe(false);
    expect(matchesAuditFilter(signIn, { category: "all", search: "czola" }, names)).toBe(true);
    expect(matchesAuditFilter(signIn, { category: "all", search: "41.90" }, names)).toBe(true);
    expect(matchesAuditFilter(signIn, { category: "all", search: "deleted" }, names)).toBe(false);
    expect(
      matchesAuditFilter(
        { ...signIn, category: null },
        { category: "activity", search: "" },
        names,
      ),
    ).toBe(true);
  });

  it("exports CSV with quoted cells and no spreadsheet formulas", () => {
    const csv = auditCsv(
      [signIn, { ...signIn, id: "2", action: '=HYPERLINK("x")', category: "activity" }],
      () => ({ actor: 'Sant "SC" Czola', organisation: "Cazola" }),
    );
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe('"Time (UTC)","Category","Action","Actor","Organisation","Details"');
    expect(lines[1]).toBe(
      '"2026-12-28T10:00:00.000Z","security","Signed in","Sant ""SC"" Czola","Cazola","IP 41.90.1.2 · Chrome on Windows"',
    );
    expect(lines[2]).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
