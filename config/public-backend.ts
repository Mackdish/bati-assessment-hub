import publicBackend from './public-backend.json';

// These are browser-public settings, never administrative credentials.
export function publicBackendDefines(env: Record<string, string | undefined>) {
  return Object.fromEntries(
    Object.entries(publicBackend).map(([key, fallback]) => [
      `import.meta.env.${key}`,
      JSON.stringify(env[key]?.trim() || fallback),
    ]),
  );
}