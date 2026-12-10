import {
  _oidcTokenRequestBody,
  _readAPIResult,
  _readPARResponse,
} from "./client";
import { OAuthError, ServerError } from "./error";

// Reads a form body as Go's url.ParseQuery does: a + is a space, then %XX is decoded.
function serverParse(body: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const pair of body.split("&")) {
    const i = pair.indexOf("=");
    const key = decodeURIComponent(pair.substring(0, i).replace(/\+/g, " "));
    const value = decodeURIComponent(pair.substring(i + 1).replace(/\+/g, " "));
    if (!(key in result)) {
      result[key] = value;
    }
  }
  return result;
}

describe("_oidcTokenRequestBody", () => {
  it("is the body of an authorization code exchange of a redirect", () => {
    expect(
      serverParse(
        _oidcTokenRequestBody({
          grant_type: "authorization_code",
          client_id: "client id",
          code: "code",
          redirect_uri: "https://example.com/cb?a=b&c=d#frag",
          code_verifier: "verifier",
          x_device_info: "info",
        })
      )
    ).toEqual({
      grant_type: "authorization_code",
      client_id: "client id",
      code: "code",
      redirect_uri: "https://example.com/cb?a=b&c=d#frag",
      code_verifier: "verifier",
      x_device_info: "info",
    });
  });

  // oidc.md, Code from an Authentication Flow: the code has no redirect URI.
  it("has no redirect_uri for the code of an Authentication Flow", () => {
    expect(
      serverParse(
        _oidcTokenRequestBody({
          grant_type: "authorization_code",
          client_id: "client-id",
          code: "code",
          code_verifier: "verifier",
        })
      )
    ).toEqual({
      grant_type: "authorization_code",
      client_id: "client-id",
      code: "code",
      code_verifier: "verifier",
    });
  });

  it("is the body of a refresh token request, and of a scope and resource request", () => {
    expect(
      serverParse(
        _oidcTokenRequestBody({
          grant_type: "refresh_token",
          client_id: "client-id",
          refresh_token: "a+b&c=d%e",
        })
      )
    ).toEqual({
      grant_type: "refresh_token",
      client_id: "client-id",
      refresh_token: "a+b&c=d%e",
    });
    expect(
      serverParse(
        _oidcTokenRequestBody({
          grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
          client_id: "client-id",
          scope: ["openid", "https://api.example.com/read"],
          resource: "https://api.example.com/ é",
        })
      )
    ).toEqual({
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      client_id: "client-id",
      resource: "https://api.example.com/ é",
      scope: "openid https://api.example.com/read",
    });
  });
});

describe("_readPARResponse", () => {
  it("is the request_uri and expires_in of a 201 response", () => {
    expect(
      _readPARResponse(201, {
        request_uri: "urn:ietf:params:oauth:request_uri:abc123",
        expires_in: 60,
      })
    ).toEqual({
      request_uri: "urn:ietf:params:oauth:request_uri:abc123",
      expires_in: 60,
    });
  });

  it("throws the OAuth error of an error response", () => {
    let error: unknown;
    try {
      _readPARResponse(429, {
        error: "x_rate_limited",
        error_description: "rate limit exceeded, please try again later.",
      });
    } catch (e: unknown) {
      error = e;
    }
    expect(error).toBeInstanceOf(OAuthError);
    expect(error).toMatchObject({
      error: "x_rate_limited",
      error_description: "rate limit exceeded, please try again later.",
    });
  });

  it("throws a ServerError for a success response without a request_uri", () => {
    expect(() => _readPARResponse(201, { expires_in: 60 })).toThrow(
      ServerError
    );
  });
});

describe("_readAPIResult", () => {
  const state = { state_token: "authflowstate_x", type: "signup" };

  it("is the result of a success response", async () => {
    const response = new Response(JSON.stringify({ result: state }), {
      status: 200,
    });
    expect(await _readAPIResult(response)).toEqual(state);
  });

  it("rejects with the error of a response that carries the state too", async () => {
    // The Authentication Flow API answers a rejected input with the current state and the error.
    const response = new Response(
      JSON.stringify({
        result: state,
        error: {
          name: "Invalid",
          reason: "ValidationFailed",
          message: "invalid target",
          code: 400,
        },
      }),
      { status: 400 }
    );
    await expect(_readAPIResult(response)).rejects.toBeInstanceOf(ServerError);
  });
});
