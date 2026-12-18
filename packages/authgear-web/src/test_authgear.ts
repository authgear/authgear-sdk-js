/* global afterEach, globalThis */
import {
  TEST_DISCOVERY_RESPONSES,
  TEST_ENDPOINT,
  fakeFetch,
  type RecordedRequest,
  type ScriptedResponses,
} from "../../authgear-core/src/test_http";
import { WebContainer, type ConfigureOptions } from "./container";

// Test support: a real WebContainer that talks to a fake server. Node has no window, so this file gives the container
// one, with Node's WebCrypto and an in-memory localStorage, and removes it after each test.

export interface TestAuthgear {
  authgear: WebContainer;
  /** Every request the container sent, in order. */
  requests: RecordedRequest[];
}

/**
 * Configures a real WebContainer whose fetch answers from `responses`, after the OIDC discovery document of
 * TEST_ENDPOINT. `configure` adds to or replaces the configure() options.
 */
export async function createTestAuthgear(options: {
  clientID: string;
  responses?: ScriptedResponses;
  configure?: Partial<ConfigureOptions>;
}): Promise<TestAuthgear> {
  const items = new Map<string, string>();
  (globalThis as any).window = {
    fetch: () => {
      throw new Error("configure() must replace window.fetch");
    },
    crypto: (globalThis as any).crypto,
    localStorage: {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => items.set(k, v),
      removeItem: (k: string) => items.delete(k),
    },
  };
  const { fetch, requests } = fakeFetch({
    ...TEST_DISCOVERY_RESPONSES,
    ...options.responses,
  });
  const authgear = new WebContainer();
  await authgear.configure({
    clientID: options.clientID,
    endpoint: TEST_ENDPOINT,
    fetch,
    ...options.configure,
  });
  return { authgear, requests };
}

afterEach(() => {
  delete (globalThis as any).window;
});
