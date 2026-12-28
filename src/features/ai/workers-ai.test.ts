// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_TEXT_MODEL,
  restBinding,
  runWorkersAiJson,
  WorkersAiUnavailableError,
} from "./workers-ai.server";

const schema = { type: "object", properties: { ok: { type: "boolean" } } };

describe("runWorkersAiJson", () => {
  afterEach(() => {
    delete (globalThis as { __env__?: unknown }).__env__;
  });

  it("calls the AI binding in JSON mode and returns the parsed object", async () => {
    const run = vi.fn().mockResolvedValue({ response: { ok: true } });
    (globalThis as { __env__?: unknown }).__env__ = { AI: { run } };
    await expect(runWorkersAiJson({ system: "s", user: "u", schema })).resolves.toEqual({
      ok: true,
    });
    const [model, input] = run.mock.calls[0]!;
    expect(model).toBe(DEFAULT_TEXT_MODEL);
    expect(input.response_format).toEqual({ type: "json_schema", json_schema: schema });
    expect(input.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
  });

  it("parses a JSON string response and returns null for invalid JSON", async () => {
    const binding = { run: vi.fn().mockResolvedValueOnce({ response: '{"ok":false}' }) };
    await expect(runWorkersAiJson({ system: "s", user: "u", schema, binding })).resolves.toEqual({
      ok: false,
    });
    binding.run.mockResolvedValueOnce({ response: "not json" });
    await expect(runWorkersAiJson({ system: "s", user: "u", schema, binding })).resolves.toBeNull();
  });

  it("reports a missing binding instead of failing obscurely", async () => {
    await expect(runWorkersAiJson({ system: "s", user: "u", schema })).rejects.toBeInstanceOf(
      WorkersAiUnavailableError,
    );
  });
});

describe("restBinding (self-hosted servers)", () => {
  it("is off unless both the account and token are set", () => {
    expect(restBinding({})).toBeNull();
    expect(restBinding({ CLOUDFLARE_ACCOUNT_ID: "acc" })).toBeNull();
  });
  it("calls the Workers AI REST API and returns its result", async () => {
    const fetcher = vi.fn(async () => Response.json({ success: true, result: { response: "{}" } }));
    const ai = restBinding(
      { CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_AI_API_TOKEN: "tok" },
      fetcher as unknown as typeof fetch,
    );
    await expect(ai?.run("@cf/meta/model", { messages: [] })).resolves.toEqual({ response: "{}" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/meta/model");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");
  });
  it("reports a failed request", async () => {
    const ai = restBinding(
      { CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_AI_API_TOKEN: "tok" },
      (async () => new Response("no", { status: 403 })) as unknown as typeof fetch,
    );
    await expect(ai?.run("m", {})).rejects.toThrow("403");
  });
});
