import { describe, expect, it } from "vitest";
import { timeAgo } from "./notification-bell";

describe("timeAgo", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  it("describes recent times", () => {
    expect(timeAgo("2026-12-23T11:59:30Z", now)).toBe("just now");
    expect(timeAgo("2026-12-23T11:45:00Z", now)).toBe("15 min ago");
    expect(timeAgo("2026-12-23T09:00:00Z", now)).toBe("3 h ago");
    expect(timeAgo("2026-12-20T12:00:00Z", now)).toBe("3 d ago");
  });
  it("never shows negative ages for clock skew", () => {
    expect(timeAgo("2026-12-23T12:00:05Z", now)).toBe("just now");
  });
});
