/* global jest, beforeEach, afterEach, globalThis */
import {
  _BaseContainer,
  _BaseAPIClient,
  _buildAuthorizationURL,
  _OIDCAuthenticationRequest,
} from "@authgear/core";
import { WebContainer } from "./container";

// The query of url decoded the way the server decodes it (Go's
// url.ParseQuery: + is a space, then percent-decoding).
function serverQuery(url: string): Record<string, string> {
  const query = url.slice(url.indexOf("?") + 1);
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

// The web container adds response_type and scope from sessionType; the rest
// of the URL is covered by the _buildAuthorizationURL tests in core.
describe("WebContainer.makeAuthorizeURL", () => {
  const fullAccess = "https://authgear.com/scopes/full-access";

  // The constructor needs window, so set up only what makeAuthorizeURL reads.
  // The base container's fetch of the OIDC configuration and its storage of
  // the code verifier are replaced by the pure builder.
  const makeContainer = (sessionType: "cookie" | "refresh_token") => {
    const container: WebContainer = Object.create(WebContainer.prototype);
    const baseContainer = new _BaseContainer<_BaseAPIClient>(
      { name: "test" },
      {} as any,
      {} as any
    );
    baseContainer.clientID = "client-id";
    container.baseContainer = baseContainer;
    container.sessionType = sessionType;
    // As configure() sets it.
    container.isSSOEnabled = sessionType === "cookie";
    jest
      .spyOn(baseContainer, "authorizeEndpoint")
      .mockImplementation(async (request: _OIDCAuthenticationRequest) =>
        _buildAuthorizationURL({
          authorizationEndpoint: "https://auth.example.com/oauth2/authorize",
          clientID: "client-id",
          isSSOEnabled: baseContainer.isSSOEnabled,
          codeChallenge:
            request.responseType === "code" ? "challenge" : undefined,
          request,
        })
      );
    return container;
  };

  it("requests a code and a refresh token with sessionType refresh_token", async () => {
    const url = await makeContainer("refresh_token").makeAuthorizeURL({
      redirectURI: "https://example.com/after-authentication",
      scopes: ["api:read"],
    });

    expect(serverQuery(url)).toEqual({
      response_type: "code",
      client_id: "client-id",
      redirect_uri: "https://example.com/after-authentication",
      scope: `openid ${fullAccess} offline_access api:read`,
      code_challenge_method: "S256",
      code_challenge: "challenge",
      x_sso_enabled: "false",
      x_suppress_idp_session_cookie: "true",
    });
  });

  it("requests no code and no refresh token with sessionType cookie", async () => {
    const url = await makeContainer("cookie").makeAuthorizeURL({
      redirectURI: "https://example.com/after-authentication",
    });

    expect(serverQuery(url)).toEqual({
      response_type: "none",
      client_id: "client-id",
      redirect_uri: "https://example.com/after-authentication",
      scope: `openid ${fullAccess}`,
      x_sso_enabled: "true",
    });
  });

  it("keeps the response type given by the caller", async () => {
    const url = await makeContainer("refresh_token").makeAuthorizeURL({
      redirectURI: "https://example.com/after-authentication",
      responseType: "code",
    });

    expect(serverQuery(url)["response_type"]).toEqual("code");
  });
});

describe("WebContainer.authflow", () => {
  // The constructor reads window.fetch and the code verifier reads window.crypto, so the test gives it those. A request
  // made by mistake fails the test, because a flow must stop before it sends one.
  beforeEach(() => {
    (globalThis as any).window = {
      fetch: () => {
        throw new Error("no request is expected");
      },
      crypto: (globalThis as any).crypto,
    };
  });

  afterEach(() => {
    delete (globalThis as any).window;
  });

  it("refuses the flows that issue tokens with sessionType cookie, before any request", async () => {
    const container = new WebContainer();
    container.clientID = "client-id";
    container.sessionType = "cookie";
    const message =
      'The Authflow API needs sessionType: "refresh_token". A flow creates no cookie session.';
    await expect(container.authflow.login()).rejects.toThrow(message);
    await expect(container.authflow.promote()).rejects.toThrow(message);
    await expect(container.authflow.reauth()).rejects.toThrow(message);
  });

  it("promote needs a refresh token, which proves the anonymous user", async () => {
    const container = new WebContainer();
    container.clientID = "client-id";
    jest
      .spyOn(container.tokenStorage, "getRefreshToken")
      .mockResolvedValue(null);
    await expect(container.authflow.promote()).rejects.toThrow(
      "promote() needs an anonymous user on this device."
    );
  });

  it("promote sends the promotion code of the anonymous session as login_hint", async () => {
    const container = new WebContainer();
    container.clientID = "client-id";
    jest
      .spyOn(container.tokenStorage, "getRefreshToken")
      .mockResolvedValue("refresh-token");
    const promotionCode = jest
      .spyOn(container.baseContainer.apiClient, "anonymousUserPromotionCode")
      .mockResolvedValue({
        promotion_code: "a+b",
        expire_at: "2026-12-08T00:00:00Z",
      });
    let body = "";
    jest
      .spyOn(container.baseContainer.apiClient, "_pushedAuthorizationRequest")
      .mockImplementation(async (b: string) => {
        body = b;
        throw new Error("stop after the PAR body");
      });
    await expect(container.authflow.promote()).rejects.toThrow(
      "stop after the PAR body"
    );
    expect(promotionCode).toHaveBeenCalledWith(
      "refresh_token",
      "refresh-token"
    );
    const query = body
      .split("&")
      .map((pair) => pair.split("="))
      .map(([k, v]) => [k, decodeURIComponent(v.replace(/\+/g, " "))]);
    expect(query.filter(([k]) => k === "login_hint")).toEqual([
      [
        "login_hint",
        "https://authgear.com/login_hint?type=anonymous&promotion_code=a%2Bb",
      ],
    ]);
  });
});
