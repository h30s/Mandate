import { AgentClient } from '@croo-network/sdk';

let clientSingleton: AgentClient | undefined;

/**
 * Lazily constructs the single AgentClient instance for this process.
 * Validates env presence at call time (not import time) so unit tests that
 * never touch the CAP network don't need these vars set.
 */
export function getCapClient(): AgentClient {
  if (clientSingleton) return clientSingleton;

  const baseURL = requireEnv('CROO_API_URL');
  const wsURL = requireEnv('CROO_WS_URL');
  const sdkKey = requireEnv('CROO_SDK_KEY');
  const rpcURL = process.env.BASE_RPC_URL || undefined;

  clientSingleton = new AgentClient({ baseURL, wsURL, rpcURL }, sdkKey);
  return clientSingleton;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set — check .env against .env.example`);
  }
  return value;
}
