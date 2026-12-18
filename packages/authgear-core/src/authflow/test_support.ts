import { type UserInfo } from "../types";
import { type _AuthflowDelegate } from "./delegate";

/**
 * A delegate that records every call, returns scripted values, and fails the test for a call a case does not expect.
 */
export class FakeDelegate implements _AuthflowDelegate {
  calls: string[] = [];
  parBodies: string[] = [];
  requests: { path: string; body: string }[] = [];
  exchanges: string[] = [];
  reply?: (path: string, body: string) => unknown;
  exchangeError?: Error;

  name = "default";
  clientID: string | undefined = "clientID";
  idTokenHint: string | undefined = undefined;
  platform: string | undefined = undefined;
  defaultResource: string | undefined = undefined;
  defaultScopes: string[] | undefined = undefined;
  loginHint: string | undefined = undefined;
  unsupported?: Error;

  resolveResource(resource: string | undefined): string | undefined {
    return resource ?? this.defaultResource;
  }

  resolveScopes(scopes: string[] | undefined): string[] | undefined {
    return scopes ?? this.defaultScopes;
  }

  // eslint-disable-next-line class-methods-use-this
  getAuthenticateScopes(additionalScopes: string[] | undefined): string[] {
    return [
      "openid",
      "https://authgear.com/scopes/full-access",
      "offline_access",
    ].concat(additionalScopes ?? []);
  }

  // eslint-disable-next-line class-methods-use-this
  getReauthenticateScopes(additionalScopes: string[] | undefined): string[] {
    return ["openid", "https://authgear.com/scopes/full-access"].concat(
      additionalScopes ?? []
    );
  }

  checkTokenFlowSupported(): void {
    this.calls.push("checkTokenFlowSupported");
    if (this.unsupported != null) {
      throw this.unsupported;
    }
  }

  async newCodeVerifier(): Promise<{ verifier: string; challenge: string }> {
    this.calls.push("newCodeVerifier");
    return { verifier: "verifier1", challenge: "challenge1" };
  }

  async computeDPoPJKT(): Promise<string | null> {
    this.calls.push("computeDPoPJKT");
    return "jkt";
  }

  async makeAnonymousPromotionLoginHint(): Promise<string | undefined> {
    this.calls.push("makeAnonymousPromotionLoginHint");
    return this.loginHint;
  }

  async pushedAuthorizationRequest(
    body: string
  ): Promise<{ request_uri: string }> {
    this.calls.push("par");
    this.parBodies.push(body);
    return { request_uri: "urn:ietf:params:oauth:request_uri:abc" };
  }

  async authflowRequest(path: string, body: string): Promise<unknown> {
    this.calls.push("request " + path);
    this.requests.push({ path, body });
    if (this.reply == null) {
      throw new Error("unexpected request to " + path);
    }
    return this.reply(path, body);
  }

  async exchangeCode(code: string, codeVerifier: string): Promise<UserInfo> {
    this.calls.push("exchange");
    this.exchanges.push(code + "/" + codeVerifier);
    if (this.exchangeError != null) {
      throw this.exchangeError;
    }
    return { sub: "u1" } as unknown as UserInfo;
  }

  async exchangeCodeForReauthentication(
    code: string,
    codeVerifier: string
  ): Promise<UserInfo> {
    this.calls.push("exchangeReauth");
    this.exchanges.push(code + "/" + codeVerifier);
    return { sub: "u1" } as unknown as UserInfo;
  }

  async didPromote(): Promise<void> {
    this.calls.push("didPromote");
  }
}

/** The client ID of the container tests of Authflow, with the characters that a form and a JSON body must encode. */
export const AUTHFLOW_TEST_CLIENT_ID = "client id+&=%#é";

export const AUTHFLOW_TEST_REQUEST_URI =
  "urn:ietf:params:oauth:request_uri:a+b&c";

/** What the server answers to a login that reaches its first step. */
export const AUTHFLOW_LOGIN_RESPONSES = {
  "POST /oauth2/par": {
    status: 201,
    json: { request_uri: AUTHFLOW_TEST_REQUEST_URI, expires_in: 60 },
  },
  "POST /api/v1/authentication_flows": {
    status: 200,
    json: {
      result: {
        state_token: "state+token",
        type: "login",
        name: "default",
        action: {
          type: "identify",
          data: {
            type: "identification_data",
            options: [{ identification: "email" }],
          },
        },
      },
    },
  },
};
