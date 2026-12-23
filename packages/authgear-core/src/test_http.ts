/* global fetch, Request, Response */
import { createHash, randomBytes } from "crypto";

// Test support for the containers' tests: a fake transport, and the server's decoding. It is not exported from the
// package.

/** A request as the server received it. Header names are lower case. */
export interface RecordedRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
}

export interface ScriptedResponse {
  status: number;
  json: unknown;
}

/**
 * The responses of the fake server, by `"<METHOD> <path>"`, such as `"POST /oauth2/par"`. A single response answers
 * every request to it; a list answers one request each, in order.
 */
export type ScriptedResponses = Record<
  string,
  ScriptedResponse | ScriptedResponse[]
>;

export const TEST_ENDPOINT = "https://auth.example.com";

/** The OIDC discovery document of TEST_ENDPOINT, which the SDK fetches before its first request. */
export const TEST_DISCOVERY_RESPONSES: ScriptedResponses = {
  "GET /.well-known/openid-configuration": {
    status: 200,
    json: {
      authorization_endpoint: `${TEST_ENDPOINT}/oauth2/authorize`,
      token_endpoint: `${TEST_ENDPOINT}/oauth2/token`,
      userinfo_endpoint: `${TEST_ENDPOINT}/oauth2/userinfo`,
      revocation_endpoint: `${TEST_ENDPOINT}/oauth2/revoke`,
      end_session_endpoint: `${TEST_ENDPOINT}/oauth2/end_session`,
    },
  },
};

/**
 * A fetch that answers from `responses` and records every request. A request with no response scripted for it rejects,
 * and is still recorded, so the test sees it.
 */
export function fakeFetch(responses: ScriptedResponses): {
  fetch: typeof fetch;
  requests: RecordedRequest[];
} {
  const requests: RecordedRequest[] = [];
  const scripted: ScriptedResponses = { ...responses };
  const fake = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const headers: Record<string, string> = {};
    request.headers.forEach((value, name) => {
      headers[name.toLowerCase()] = value;
    });
    requests.push({
      method: request.method,
      url: request.url,
      headers,
      body: await request.text(),
    });
    const key = `${request.method} ${new URL(request.url).pathname}`;
    const entry: ScriptedResponse | ScriptedResponse[] | undefined =
      scripted[key];
    let response: ScriptedResponse | undefined;
    if (Array.isArray(entry)) {
      response = entry.length > 0 ? entry[0] : undefined;
      scripted[key] = entry.slice(1);
    } else {
      response = entry;
    }
    if (response == null) {
      throw new Error(`no response is scripted for ${key}`);
    }
    return new Response(JSON.stringify(response.json), {
      status: response.status,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetch: fake as typeof fetch, requests };
}

/**
 * A form or a query decoded the way the server decodes it (Go's url.ParseQuery: + is a space, then percent-decoding).
 * A key sent twice fails the test.
 */
export function serverForm(query: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const pair of query.split("&")) {
    if (pair === "") {
      continue;
    }
    const i = pair.indexOf("=");
    const [key, value] = (
      i < 0 ? [pair, ""] : [pair.slice(0, i), pair.slice(i + 1)]
    ).map((s) => decodeURIComponent(s.replace(/\+/g, " ")));
    if (key in result) {
      throw new Error(`${key} is sent twice`);
    }
    result[key] = value;
  }
  return result;
}

/** The S256 code challenge of a verifier, computed apart from the SDK. */
export function codeChallengeOf(verifier: string): string {
  return createHash("sha256").update(verifier, "utf8").digest("base64url");
}

/**
 * A fake of the DPoP keys of a native module: it records the keys it creates, and signs a proof as text that names
 * the key, method and URL, so a request's DPoP header shows which request it was signed for.
 */
export class FakeDPoPKeys {
  createdKeys: string[] = [];
  private uuid = 0;

  newUUID(): string {
    this.uuid += 1;
    return `uuid-${this.uuid}`;
  }

  create(kid: string): void {
    this.createdKeys.push(kid);
  }

  has(kid: string): boolean {
    return this.createdKeys.indexOf(kid) >= 0;
  }

  // eslint-disable-next-line class-methods-use-this
  jkt(kid: string): string {
    return `jkt of ${kid}`;
  }

  // eslint-disable-next-line class-methods-use-this
  sign(kid: string, payload: { htm: string; htu: string }): string {
    return `proof by ${kid} for ${payload.htm} ${payload.htu}`;
  }
}

/** What a native module answers for randomBytes() and sha256String(), from Node's crypto. */
export const nodeCrypto = {
  randomBytes(length: number): number[] {
    return Array.from(randomBytes(length));
  },
  sha256(input: string): number[] {
    return Array.from(createHash("sha256").update(input, "utf8").digest());
  },
};
