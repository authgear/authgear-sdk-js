/* global jest, afterEach */
import {
  TEST_DISCOVERY_RESPONSES,
  TEST_ENDPOINT,
  FakeDPoPKeys,
  fakeFetch,
  type RecordedRequest,
  type ScriptedResponses,
} from "../../authgear-core/src/test_http";
import type { ConfigureOptions, ReactNativeContainer } from "./index";

// Test support: a real ReactNativeContainer that talks to a fake server. The native module runs only on a device, so a
// fake stands in for it (storage in memory, Node's crypto, fake DPoP keys) on Android. Everything between the container
// and the native module, including the module wrappers, is real. Each test starts with an empty native module.

interface FakeNative {
  items: Map<string, string>;
  dpop: FakeDPoPKeys;
}

jest.mock("react-native", () => {
  const http = jest.requireActual("../../authgear-core/src/test_http");
  const nodeCrypto = http.nodeCrypto;
  const native: FakeNative = {
    items: new Map(),
    dpop: new http.FakeDPoPKeys(),
  };
  const nativeModule = {
    storageGetItem: async (key: string) => native.items.get(key) ?? null,
    storageSetItem: async (key: string, value: string) => {
      native.items.set(key, value);
    },
    storageDeleteItem: async (key: string) => {
      native.items.delete(key);
    },
    randomBytes: async (length: number) => nodeCrypto.randomBytes(length),
    sha256String: async (input: string) => nodeCrypto.sha256(input),
    generateUUID: async () => native.dpop.newUUID(),
    // The native module answers booleans as strings.
    checkDPoPSupported: async () => "true",
    createDPoPPrivateKey: async ({ kid }: { kid: string }) => {
      native.dpop.create(kid);
    },
    checkDPoPPrivateKey: async ({ kid }: { kid: string }) =>
      String(native.dpop.has(kid)),
    computeDPoPJKT: async ({ kid }: { kid: string }) => native.dpop.jkt(kid),
    signWithDPoPPrivateKey: async ({
      kid,
      payload,
    }: {
      kid: string;
      payload: { htm: string; htu: string };
    }) => native.dpop.sign(kid, payload),
  };
  return {
    Platform: { OS: "android" },
    TurboModuleRegistry: { getEnforcing: () => nativeModule },
    NativeModules: {},
    mockNative: native,
  };
});

export interface TestAuthgear {
  authgear: ReactNativeContainer;
  /** Every request the container sent, in order. */
  requests: RecordedRequest[];
  /** The DPoP keys the native module created, and the proofs it signs. */
  dpopKeys: FakeDPoPKeys;
}

/**
 * Configures a real ReactNativeContainer whose fetch answers from `responses`, after the OIDC discovery document of
 * TEST_ENDPOINT. `configure` adds to or replaces the configure() options.
 */
export async function createTestAuthgear(options: {
  clientID: string;
  responses?: ScriptedResponses;
  configure?: Partial<ConfigureOptions>;
}): Promise<TestAuthgear> {
  const { ReactNativeContainer: Container } =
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
  return jest.requireMock<{ mockNative: FakeNative }>("react-native")
    .mockNative;
}

afterEach(() => {
  const native = fakeNative();
  native.items.clear();
  native.dpop = new FakeDPoPKeys();
});
