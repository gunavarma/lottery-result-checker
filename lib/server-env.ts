import { env as cloudflareEnv } from 'cloudflare:workers';

/**
 * Reads a server-only runtime setting across Cloudflare Workers bindings,
 * Vercel/Node `process.env`, and Vitest stubbed environments.
 *
 * Never import this file into client-side components.
 */
export function getServerEnv(name: string): string | undefined {
  const bindings = cloudflareEnv as Record<string, unknown>;
  const bound = bindings?.[name];
  if (typeof bound === 'string' && bound.trim()) {
    return bound.trim();
  }

  if (typeof process !== 'undefined' && process.env) {
    const value = process.env[name];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}
