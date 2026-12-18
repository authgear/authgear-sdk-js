import { OAuthError } from "@authgear/core";
import {
  AUTHFLOW_LOGIN_RESPONSES,
  AUTHFLOW_TEST_CLIENT_ID,
  AUTHFLOW_TEST_REQUEST_URI,
} from "../../authgear-core/src/authflow/test_support";
import { codeChallengeOf, serverForm } from "../../authgear-core/src/test_http";
import { createTestAuthgear } from "./test_authgear";

describe("ReactNativeContainer.authflow over HTTP", () => {
  const configure = {
    resource: "https://api.example.com/a?b=c&d=e",
    scopes: ["api:read"],
  };

  it("login sends the PAR with DPoP, then creates the flow with its request_uri, and decodes the first state", async () => {
    const { authgear, requests, dpopKeys } = await createTestAuthgear({
      clientID: AUTHFLOW_TEST_CLIENT_ID,
      responses: AUTHFLOW_LOGIN_RESPONSES,
      configure,
    });

    const state = await authgear.authflow.login({ uiLocales: ["zh-HK", "en"] });

    // One DPoP key signs every request, and its thumbprint is the dpop_jkt of the PAR.
    expect(dpopKeys.createdKeys).toHaveLength(1);
    const kid = dpopKeys.createdKeys[0];
    const proof = (method: string, url: string) =>
      `proof by ${kid} for ${method} ${url}`;
    expect(
      requests.map(({ method, url, headers }) => ({
        method,
        url,
        contentType: headers["content-type"],
        dpop: headers["dpop"],
      }))
    ).toEqual([
      {
        method: "GET",
        url: "https://auth.example.com/.well-known/openid-configuration",
        contentType: undefined,
        dpop: proof(
          "GET",
          "https://auth.example.com/.well-known/openid-configuration"
        ),
      },
      {
        method: "POST",
        url: "https://auth.example.com/oauth2/par",
        contentType: "application/x-www-form-urlencoded",
        dpop: proof("POST", "https://auth.example.com/oauth2/par"),
      },
      {
        method: "POST",
        url: "https://auth.example.com/api/v1/authentication_flows",
        contentType: "application/json",
        dpop: proof(
          "POST",
          "https://auth.example.com/api/v1/authentication_flows"
        ),
      },
    ]);
    const par = serverForm(requests[1].body);
    expect(par).toEqual({
      client_id: "client id+&=%#é",
      response_type: "code",
      scope:
        "openid https://authgear.com/scopes/full-access offline_access api:read",
      code_challenge_method: "S256",
      code_challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      x_platform: "android",
      ui_locales: "zh-HK en",
      resource: "https://api.example.com/a?b=c&d=e",
      dpop_jkt: `jkt of ${kid}`,
    });
    // The challenge is of the verifier the flow keeps for the code exchange.
    expect(par["code_challenge"]).toEqual(
      codeChallengeOf(state._context.codeVerifier ?? "")
    );
    expect(JSON.parse(requests[2].body)).toEqual({
      type: "login",
      name: "default",
      oauth: {
        request_uri: AUTHFLOW_TEST_REQUEST_URI,
        client_id: "client id+&=%#é",
      },
    });
    expect(state.stateToken).toEqual("state+token");
    expect(state.type).toEqual("login");
    expect(state.name).toEqual("default");
    expect(state.isFinished).toEqual(false);
    expect(state.action.type).toEqual("identify");
    const data = state.action.data;
    if (data.type !== "identification_data") {
      throw new Error(`unexpected data type ${data.type}`);
    }
    expect(data.options.map((o) => o.identification)).toEqual(["email"]);
  });

  it("login rejects with the OAuthError of a failed PAR, and creates no flow", async () => {
    const { authgear, requests } = await createTestAuthgear({
      clientID: AUTHFLOW_TEST_CLIENT_ID,
      responses: {
        "POST /oauth2/par": { status: 429, json: { error: "x_rate_limited" } },
      },
      configure,
    });

    const error = await authgear.authflow.login().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(OAuthError);
    expect((error as OAuthError).error).toEqual("x_rate_limited");
    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      "GET https://auth.example.com/.well-known/openid-configuration",
      "POST https://auth.example.com/oauth2/par",
    ]);
  });
});
