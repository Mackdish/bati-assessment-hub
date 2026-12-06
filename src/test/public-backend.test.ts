import { describe, expect, it } from 'vitest';
import publicBackend from '../../config/public-backend.json';
import { publicBackendDefines } from '../../config/public-backend';

describe('published browser connection configuration', () => {
  it('includes the connected public backend when build variables are missing', () => {
    const defines = publicBackendDefines({});
    expect(defines['import.meta.env.VITE_SUPABASE_URL']).toBe(JSON.stringify(publicBackend.VITE_SUPABASE_URL));
    expect(defines['import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY']).toBe(JSON.stringify(publicBackend.VITE_SUPABASE_PUBLISHABLE_KEY));
    expect(publicBackend.VITE_SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_')).toBe(true);
  });

  it('prefers explicitly configured build values and never exposes private variables', () => {
    const defines = publicBackendDefines({
      VITE_SUPABASE_URL: 'https://backend.example.test',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      SUPABASE_SERVICE_ROLE_KEY: 'must-not-be-exposed',
    });
    expect(defines).toEqual({
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://backend.example.test'),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('sb_publishable_test'),
    });
  });
});