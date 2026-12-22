// @vitest-environment node
import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS, withSecurityHeaders } from "./security-headers";

describe("withSecurityHeaders", () => {
  it("adds every baseline header and keeps status, body and existing headers", async () => {
    const original = new Response("hello", {
      status: 201,
      headers: { "content-type": "text/plain" },
    });
    const result = withSecurityHeaders(original);
    expect(result.status).toBe(201);
    expect(result.headers.get("content-type")).toBe("text/plain");
    expect(await result.text()).toBe("hello");
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(result.headers.get(name)).toBe(value);
    }
  });

  it("does not override a header a route has already set", () => {
    const original = new Response(null, { headers: { "X-Frame-Options": "SAMEORIGIN" } });
    expect(withSecurityHeaders(original).headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
  });

  it("works on responses whose headers are immutable", () => {
    const immutable = Response.redirect("https://example.test/", 302);
    const result = withSecurityHeaders(immutable);
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe("https://example.test/");
    expect(result.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
