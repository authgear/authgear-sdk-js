/* global jest, afterEach, globalThis */
import {
  TEST_DISCOVERY_RESPONSES,
  TEST_ENDPOINT,
  FakeDPoPKeys,
  fakeFetch,
  type RecordedRequest,
  type ScriptedResponses,
} from "../../authgear-core/src/test_http";
import type { CapacitorContainer, ConfigureOptions } from "./index";

// Test support: a real CapacitorContainer that talks to a fake server. The native plugin runs only on a device, so a
// fake stands in for it (storage in memory, Node's crypto, fake DPoP keys) on iOS. Everything between the container
// and the plugin, including the plugin wrappers, is real. Each test starts with an empty plugin.

interface FakeNative {
  items: Map<string, string>;
  dpop: FakeDPoPKeys;
}

jest.mock("@capacitor/core", () => {
  const http = jest.requireActual("../../authgear-core/src/test_http");
  const nodeCrypto = http.nodeCrypto;
  const native: FakeNative = {
    items: new Map(),
    dpop: new http.FakeDPoPKeys(),
  };
  const plugin = {
    storageGetItem: async ({ key }: { key: string }) => ({
      value: native.items.get(key) ?? null,
    }),
    storageSetItem: async ({ key, value }: { key: string; value: string }) => {
      native.items.set(key, value);
    },
    storageDeleteItem: async ({ key }: { key: string }) => {
      native.items.delete(key);
    },
    randomBytes: async ({ length }: { length: number }) => ({
      bytes: nodeCrypto.randomBytes(length),
    }),
    sha256String: async ({ input }: { input: string }) => ({
      bytes: nodeCrypto.sha256(input),
    }),
    generateUUID: async () => ({ uuid: native.dpop.newUUID() }),
    checkDPoPSupported: async () => ({ ok: true }),
    createDPoPPrivateKey: async ({ kid }: { kid: string }) => {
      native.dpop.create(kid);
    },
    checkDPoPPrivateKey: async ({ kid }: { kid: string }) => ({
      ok: native.dpop.has(kid),
    }),
    computeDPoPJKT: async ({ kid }: { kid: string }) => ({
      jkt: native.dpop.jkt(kid),
    }),
    signWithDPoPPrivateKey: async ({
      kid,
      payload,
    }: {
      kid: string;
      payload: { htm: string; htu: string };
    }) => ({ jwt: native.dpop.sign(kid, payload) }),
  };
  return {
    Capacitor: { getPlatform: () => "ios" },
    registerPlugin: () => plugin,
    mockNative: native,
  };
});

export interface TestAuthgear {
  authgear: CapacitorContainer;
  /** Every request the container sent, in order. */
  requests: RecordedRequest[];
  /** The DPoP keys the native plugin created, and the proofs it signs. */
  dpopKeys: FakeDPoPKeys;
}

/**
 * Configures a real CapacitorContainer whose fetch answers from `responses`, after the OIDC discovery document of
 * TEST_ENDPOINT. `configure` adds to or replaces the configure() options.
 */
export async function createTestAuthgear(options: {
  clientID: string;
  responses?: ScriptedResponses;
  configure?: Partial<ConfigureOptions>;
}): Promise<TestAuthgear> {
  // The constructor reads window.fetch, and so does the module, which creates its default container on import.
  (globalThis as any).window = {
    fetch: () => {
      throw new Error("configure() must replace window.fetch");
    },
  };
  const { CapacitorContainer: Container } =
    jest.requireActual<typeof import("./index")>("./index");
  const { fetch, requests } = fakeFetch({
    ...TEST_DISCOVERY_RESPONSES,
    ...options.responses,
  });
  const authgear = new Container();
  await authgear.configure({
    clientID: options.clientID,
    endpoint: TEST_ENDPOINT,
    fetch,
    ...options.configure,
  });
  return { authgear, requests, dpopKeys: fakeNative().dpop };
}

function fakeNative(): FakeNative {
  return jest.requireMock<{ mockNative: FakeNative }>("@capacitor/core")
    .mockNative;
}

afterEach(() => {
  delete (globalThis as any).window;
  const native = fakeNative();
  native.items.clear();
  native.dpop = new FakeDPoPKeys();
});
