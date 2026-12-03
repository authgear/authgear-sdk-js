/* global jest */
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

  // Known bug: `options.responseType ?? this.sessionType === "cookie" ? ...`
  // parses as `(options.responseType ?? ...) ? "none" : "code"`, so any
  // responseType given by the caller becomes "none".
  it.failing("keeps the response type given by the caller", async () => {
    const url = await makeContainer("refresh_token").makeAuthorizeURL({
      redirectURI: "https://example.com/after-authentication",
      responseType: "code",
    });

    expect(serverQuery(url)["response_type"]).toEqual("code");
  });
});
