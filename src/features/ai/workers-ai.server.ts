// Cloudflare Workers AI access for server functions.
//
// The Worker is configured with an `AI` binding (see nitro.config.ts). Nitro's Cloudflare
// runtime exposes the Worker's bindings on `globalThis.__env__` for the current request, so
// no API key or secret is needed. Self-hosted servers (deploy/vps) have no binding and use the
// Workers AI REST API instead, with CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_API_TOKEN set in the
// server environment. Server-only: never import this from browser code.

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
  if (binding && typeof binding.run === "function") return binding;
  return restBinding();
}

/** Workers AI over HTTPS, for servers outside Cloudflare. Null when not configured. */
export function restBinding(
  vars: Record<string, string | undefined> = typeof process === "undefined" ? {} : process.env,
  fetcher: typeof fetch = fetch,
): AiBinding | null {
  const account = vars["CLOUDFLARE_ACCOUNT_ID"]?.trim();
  const token = vars["CLOUDFLARE_AI_API_TOKEN"]?.trim();
  if (!account || !token) return null;
  return {
    async run(model, input) {
      const res = await fetcher(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${model}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
      );
      if (!res.ok) throw new Error(`Workers AI request failed (${res.status})`);
      const body = (await res.json()) as { result?: unknown };
      return body.result ?? null;
    },
  };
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
