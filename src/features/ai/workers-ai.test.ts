// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_TEXT_MODEL,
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
