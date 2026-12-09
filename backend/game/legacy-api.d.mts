import type { Server } from 'node:http';

export interface LegacyApiOptions {
  fetchImpl?: typeof globalThis.fetch;
  timeoutMs?: number;
  maxInFlight?: number;
  rateLimit?: number;
}

export function createServer(options?: LegacyApiOptions): Server;
