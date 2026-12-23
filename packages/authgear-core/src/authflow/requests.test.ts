import {
  AUTHFLOW_CREATE_PATH,
  AUTHFLOW_INPUT_PATH,
  AUTHFLOW_LOGIN_LINK_APPROVE_PATH,
  AUTHFLOW_LOGIN_LINK_INSPECT_PATH,
  AUTHFLOW_RETRIEVE_PATH,
  _authflowAccountRecoveryUrlQuery,
  _authflowAuthorizationBody,
  _authflowCreateBody,
  _authflowInputBody,
  _authflowLoginLinkCodeBody,
  _authflowStateTokenBody,
} from "./requests";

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

describe("_authflowAuthorizationBody", () => {
  it("is the body of a login with every option unset", () => {
    const body = _authflowAuthorizationBody({
      clientID: "clientID",
      scope: [
        "openid",
        "https://authgear.com/scopes/full-access",
        "offline_access",
      ],
      codeChallenge: "challenge",
      platform: "android",
    });
    expect(serverParse(body)).toEqual({
      client_id: "clientID",
      response_type: "code",
      scope: "openid https://authgear.com/scopes/full-access offline_access",
      code_challenge: "challenge",
      code_challenge_method: "S256",
      x_platform: "android",
    });
    expect(Object.keys(serverParse(body))).toEqual([
      "client_id",
      "response_type",
      "scope",
      "code_challenge",
      "code_challenge_method",
      "x_platform",
    ]);
  });

  it("has no x_platform without a platform", () => {
    const body = _authflowAuthorizationBody({
      clientID: "c",
      scope: ["openid"],
      codeChallenge: "ch",
    });
    expect(serverParse(body)["x_platform"]).toBeUndefined();
  });

  it("has ui locales, resource and dpop_jkt when given", () => {
    expect(
      serverParse(
        _authflowAuthorizationBody({
          clientID: "clientID",
          scope: ["openid"],
          codeChallenge: "challenge",
          uiLocales: ["zh-HK", "en"],
          resource: "https://api.example.com/",
          dpopJKT: "jkt",
          platform: "ios",
        })
      )
    ).toEqual({
      client_id: "clientID",
      response_type: "code",
      scope: "openid",
      code_challenge: "challenge",
      code_challenge_method: "S256",
      x_platform: "ios",
      ui_locales: "zh-HK en",
      resource: "https://api.example.com/",
      dpop_jkt: "jkt",
    });
  });

  it("leaves out empty ui locales and a null dpop_jkt", () => {
    const body = serverParse(
      _authflowAuthorizationBody({
        clientID: "c",
        scope: ["openid"],
        codeChallenge: "ch",
        uiLocales: [],
        dpopJKT: null,
      })
    );
    expect(body["ui_locales"]).toBeUndefined();
    expect(body["dpop_jkt"]).toBeUndefined();
  });

  it("has id_token_hint for reauth and login_hint for promote, which survive the form encoding", () => {
    const hint =
      "https://authgear.com/login_hint?type=anonymous&jwt=a.b+c%2Fd=&x=#y é";
    const body = serverParse(
      _authflowAuthorizationBody({
        clientID: "c",
        scope: ["openid"],
        codeChallenge: "ch",
        idTokenHint: "id+token",
        loginHint: hint,
      })
    );
    expect(body["id_token_hint"]).toEqual("id+token");
    expect(body["login_hint"]).toEqual(hint);
  });

  it("keeps values with special characters", () => {
    const resource = "https://api.example.com/a+b&c=d%e#f g/é";
    const locale = "zh-HK+&=%#é";
    const body = serverParse(
      _authflowAuthorizationBody({
        clientID: "client id",
        scope: ["openid"],
        codeChallenge: "ch",
        uiLocales: [locale],
        resource,
      })
    );
    expect(body["resource"]).toEqual(resource);
    expect(body["ui_locales"]).toEqual(locale);
    expect(body["client_id"]).toEqual("client id");
  });
});

describe("_authflowCreateBody", () => {
  it("is the body of a create with an authorization request", () => {
    expect(
      JSON.parse(
        _authflowCreateBody("login", "default", {
          oauth: {
            requestUri: "urn:ietf:params:oauth:request_uri:abc",
            clientID: "client id+&=%#é",
          },
        })
      )
    ).toEqual({
      type: "login",
      name: "default",
      oauth: {
        request_uri: "urn:ietf:params:oauth:request_uri:abc",
        client_id: "client id+&=%#é",
      },
    });
  });

  it("is the body of an account recovery with a url_query", () => {
    const query = _authflowAccountRecoveryUrlQuery("client id", [
      "zh-HK",
      "en",
    ]);
    expect(
      _authflowCreateBody("account_recovery", "default", { urlQuery: query })
    ).toEqual(
      JSON.stringify({
        type: "account_recovery",
        name: "default",
        url_query: query,
      })
    );
    expect(serverParse(query)).toEqual({
      client_id: "client id",
      ui_locales: "zh-HK en",
    });
    expect(_authflowAccountRecoveryUrlQuery("c")).toEqual("client_id=c");
  });
});

describe("input bodies", () => {
  it("has the input", () => {
    expect(
      _authflowInputBody("token", {
        identification: "email",
        login_id: "a@b.c",
      })
    ).toEqual(
      '{"state_token":"token","input":{"identification":"email","login_id":"a@b.c"}}'
    );
  });

  it("has the batch input", () => {
    expect(
      _authflowInputBody("token", undefined, [{ a: 1 }, { b: true }])
    ).toEqual('{"state_token":"token","batch_input":[{"a":1},{"b":true}]}');
  });

  it("has no state token for a link", () => {
    expect(
      _authflowInputBody(undefined, { account_recovery_code: "code" })
    ).toEqual('{"input":{"account_recovery_code":"code"}}');
  });

  it("rejects a bad input before anything is sent", () => {
    expect(() => _authflowInputBody("token", { a: () => 1 })).toThrow();
  });

  it("has the state token, and the login link code", () => {
    expect(_authflowStateTokenBody("token")).toEqual('{"state_token":"token"}');
    expect(
      _authflowLoginLinkCodeBody("M6CGA4WV6M9XTXNWFYFHRQDWF6VFR7K4")
    ).toEqual('{"code":"M6CGA4WV6M9XTXNWFYFHRQDWF6VFR7K4"}');
  });
});

it("has the paths of the server", () => {
  expect(AUTHFLOW_CREATE_PATH).toEqual("/api/v1/authentication_flows");
  expect(AUTHFLOW_INPUT_PATH).toEqual(
    "/api/v1/authentication_flows/states/input"
  );
  expect(AUTHFLOW_RETRIEVE_PATH).toEqual("/api/v1/authentication_flows/states");
  expect(AUTHFLOW_LOGIN_LINK_INSPECT_PATH).toEqual(
    "/api/v1/login_link/inspect"
  );
  expect(AUTHFLOW_LOGIN_LINK_APPROVE_PATH).toEqual(
    "/api/v1/login_link/approve"
  );
});
