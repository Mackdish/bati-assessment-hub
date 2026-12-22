// Cloudflare Workers AI access for server functions.
//
// The Worker is configured with an `AI` binding (see nitro.config.ts). Nitro's Cloudflare
// runtime exposes the Worker's bindings on `globalThis.__env__` for the current request, so
// no API key or secret is needed. Server-only: never import this from browser code.

export const DEFAULT_TEXT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

type AiBinding = {
  run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
};

export class WorkersAiUnavailableError extends Error {
  constructor() {
    super("Workers AI is not configured for this deployment.");
    this.name = "WorkersAiUnavailableError";
  }
}

export function getAiBinding(): AiBinding | null {
  const env = (globalThis as { __env__?: Record<string, unknown> }).__env__;
  const binding = env?.["AI"] as AiBinding | undefined;
  return binding && typeof binding.run === "function" ? binding : null;
}

/**
 * Runs a Workers AI text model in JSON mode and returns the parsed object.
 * JSON mode does not stream, and the model may still fail to match the schema, so callers
 * must validate the result.
 */
export async function runWorkersAiJson(options: {
  system: string;
  user: string;
  schema: Record<string, unknown>;
  model?: string;
  maxTokens?: number;
  binding?: AiBinding | null;
}): Promise<unknown> {
  const ai = options.binding === undefined ? getAiBinding() : options.binding;
  if (!ai) throw new WorkersAiUnavailableError();
  const result = (await ai.run(options.model ?? DEFAULT_TEXT_MODEL, {
    messages: [
      { role: "system", content: options.system },
      { role: "user", content: options.user },
    ],
    response_format: { type: "json_schema", json_schema: options.schema },
    max_tokens: options.maxTokens ?? 1200,
    temperature: 0.2,
  })) as { response?: unknown } | null;
  const response = result?.response;
  if (typeof response === "string") {
    try {
      return JSON.parse(response);
    } catch {
      return null;
    }
  }
  return response ?? null;
}
