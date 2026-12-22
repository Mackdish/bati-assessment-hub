// Helpers that keep the workspace loaders bounded under load. Pure functions only,
// so they can be unit-tested without a database.

export const PAGE_SIZE = 1000;

/** Most score-run summaries shown in score history (the current runs are always loaded in full). */
export const MAX_SCORE_RUN_HISTORY = 2000;
/** Most assessment history and release events sent to the browser. */
export const MAX_HISTORY_ROWS = 2000;
export const MAX_RELEASE_EVENTS = 1000;
/** Queued score recomputations processed per page load; the rest wait for the next load. */
export const MAX_RECOMPUTES_PER_REQUEST = 3;
export const RECOMPUTE_TIME_BUDGET_MS = 4000;
/** Concurrent per-assessment database calls (e.g. release-gate checks). */
export const DB_CONCURRENCY = 4;

/** Columns the score-history tables need; full rows are loaded only for current runs. */
export const SCORE_RUN_SUMMARY_COLUMNS =
  "id,assessment_id,computed_at,final_score,trust_level,confidence,confidence_level,source_revision";

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Reads every page of a ranged query, stopping at `maxRows` (default: no limit). */
export async function readPages<T = any>(
  read: (from: number, to: number) => Page<T>,
  maxRows = Number.POSITIVE_INFINITY,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < maxRows; from += PAGE_SIZE) {
    const to = Math.min(from + PAGE_SIZE, maxRows) - 1;
    const result = await read(from, to);
    if (result.error) throw new Error(result.error.message);
    const page = result.data ?? [];
    rows.push(...page);
    if (page.length < to - from + 1) break;
  }
  return rows;
}

/** Maps over items with at most `limit` calls in flight, preserving order. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!, index);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Full current runs replace their summary rows; result is newest first. */
export function mergeScoreRuns<T extends { id: string; computed_at?: string }>(
  summaries: readonly T[],
  fullRuns: readonly T[],
): T[] {
  const byId = new Map<string, T>();
  for (const row of summaries) byId.set(row.id, row);
  for (const row of fullRuns) byId.set(row.id, row);
  return [...byId.values()].sort((a, b) =>
    String(b.computed_at ?? "").localeCompare(String(a.computed_at ?? "")),
  );
}

/** Runs queued work until the item or time budget is spent. Failures stay queued. */
export async function drainWithinBudget<T>(
  items: readonly T[],
  run: (item: T) => Promise<unknown>,
  {
    maxItems,
    budgetMs,
    now = () => Date.now(),
  }: { maxItems: number; budgetMs: number; now?: () => number },
): Promise<number> {
  const started = now();
  let processed = 0;
  for (const item of items.slice(0, maxItems)) {
    if (now() - started >= budgetMs) break;
    try {
      await run(item);
    } catch {
      /* Keep failed work queued for the next workspace refresh. */
    }
    processed++;
  }
  return processed;
}
