import {
  _BaseContainer,
  _decodeIDToken,
  _canReauthenticate,
  _getAuthTime,
  _buildAuthorizationURL,
} from "./container";
import { _OIDCAuthenticationRequest, ColorScheme, PromptOption } from "./types";

const ID_TOKEN =
  "eyJhbGciOiJSUzI1NiIsImtpZCI6IjhmY2UyYzMyLTBhOTYtNDQzMS1iYTQwLWE3ZjA2OGVlZDI3NiIsInR5cCI6IkpXVCJ9.eyJhdWQiOlsicG9ydGFsIl0sImF1dGhfdGltZSI6MTYyNDUxOTgwOCwiZXhwIjoxNjI0NTIwMTA4LCJodHRwczovL2F1dGhnZWFyLmNvbS9jbGFpbXMvdXNlci9jYW5fcmVhdXRoZW50aWNhdGUiOnRydWUsImh0dHBzOi8vYXV0aGdlYXIuY29tL2NsYWltcy91c2VyL2lzX2Fub255bW91cyI6ZmFsc2UsImh0dHBzOi8vYXV0aGdlYXIuY29tL2NsYWltcy91c2VyL2lzX3ZlcmlmaWVkIjp0cnVlLCJpYXQiOjE2MjQ1MTk4MDgsImlzcyI6Imh0dHA6Ly9sb2NhbGhvc3Q6MzAwMCIsInNpZCI6ImIyWm1iR2x1WlY5bmNtRnVkRG80TTJReFpXVmlaQzB6TmpVekxUUmlNbVl0WW1VMU55MHpZamd5Wm1aa05qTTJOVEkiLCJzdWIiOiI3MTMyYjQwNi0yNTY3LTRhNDUtYWFkZS1hOTU3NmE2MDMxODcifQ.rQg2bkDsZGap8cm6WR5lfh4Kr_Go2EQQZ0bxvk_GexAy8Vxa0gWakMjsgXkn4hiA3oGL2YCEwz4Qd3EiH8BYeLoyQC3vJC4mXqvSQTS2jAXVFwFPBQNVTkAo4PWBc4snTDgB_4D7vcbcvGlnfXhJyw86CoBQvsrEgUPOb9p_bWSuuGNU7pQ3wKbn0uqqN82blwHdu0H5_tYfSleJ_BSXPWiTWiA0hKiPvtEVkkjjdO7IE5jFZfQCNO37N0jTdE6H_HFH6BDrXX-TfcanmKCcZcH6IQRS_1T5AxBFQw44raCYRPhA8R79umd025eSSirDA-tMJIdWRgnSyLyNkl3rbQ";

const PAYLOAD = {
  aud: ["portal"],
  auth_time: 1624519808,
  exp: 1624520108,
  "https://authgear.com/claims/user/can_reauthenticate": true,
  "https://authgear.com/claims/user/is_anonymous": false,
  "https://authgear.com/claims/user/is_verified": true,
  iat: 1624519808,
  iss: "http://localhost:3000",
  sid: "b2ZmbGluZV9ncmFudDo4M2QxZWViZC0zNjUzLTRiMmYtYmU1Ny0zYjgyZmZkNjM2NTI",
  sub: "7132b406-2567-4a45-aade-a9576a603187",
};

describe("_decodeIDToken", () => {
  it("returns undefined for undefined", () => {
    expect(_decodeIDToken(undefined)).toEqual(undefined);
  });
  it("returns undefined for invalid ID token", () => {
    expect(_decodeIDToken("")).toEqual(undefined);
  });
  it("returns payload for valid ID token", () => {
    expect(_decodeIDToken(ID_TOKEN)).toEqual(PAYLOAD);
  });
});

describe("_canReauthenticate", () => {
  it("returns true", () => {
    expect(_canReauthenticate(PAYLOAD)).toEqual(true);
  });
});

describe("_getAuthTime", () => {
  it("returns JavaScript Date", () => {
    expect(_getAuthTime(PAYLOAD)).toEqual(new Date("2021-06-24T07:30:08.000Z"));
  });
});

describe("getAuthenticateScopes", () => {
  // The container only reads preAuthenticatedURLEnabled here, so the other
  // dependencies are not needed.
  const makeContainer = (preAuthenticatedURLEnabled: boolean) => {
    const container = new _BaseContainer(
      { name: "test" },
      {} as any,
      {} as any
    );
    container.preAuthenticatedURLEnabled = preAuthenticatedURLEnabled;
    return container;
  };

  it("returns the scopes required by the SDK", () => {
    expect(
      makeContainer(false).getAuthenticateScopes({ requestOfflineAccess: true })
    ).toEqual([
      "openid",
      "https://authgear.com/scopes/full-access",
      "offline_access",
    ]);
  });

  it("merges additional scopes after the scopes required by the SDK", () => {
    expect(
      makeContainer(true).getAuthenticateScopes({
        requestOfflineAccess: true,
        additionalScopes: ["email", "profile"],
      })
    ).toEqual([
      "openid",
      "https://authgear.com/scopes/full-access",
      "offline_access",
      "device_sso",
      "https://authgear.com/scopes/pre-authenticated-url",
      "email",
      "profile",
    ]);
  });

  it("does not duplicate scopes and never drops the scopes required by the SDK", () => {
    expect(
      makeContainer(false).getAuthenticateScopes({
        requestOfflineAccess: false,
        additionalScopes: ["email", "openid", "email"],
      })
    ).toEqual(["openid", "https://authgear.com/scopes/full-access", "email"]);
  });
});

describe("resolveResource and resolveScopes", () => {
  const container = new _BaseContainer({ name: "test" }, {} as any, {} as any);

  it("returns the call value when no default is configured", () => {
    expect(container.resolveResource("https://a.example.com")).toEqual(
      "https://a.example.com"
    );
    expect(container.resolveResource(undefined)).toBeUndefined();
    expect(container.resolveScopes(["email"])).toEqual(["email"]);
    expect(container.resolveScopes(undefined)).toBeUndefined();
  });

  it("falls back to the configured defaults only when the call has no value", () => {
    container.defaultResource = "https://default.example.com";
    container.defaultScopes = ["default"];
    expect(container.resolveResource(undefined)).toEqual(
      "https://default.example.com"
    );
    expect(container.resolveScopes(undefined)).toEqual(["default"]);
  });

  it("replaces the defaults with the call value", () => {
    container.defaultResource = "https://default.example.com";
    container.defaultScopes = ["default"];
    expect(container.resolveResource("https://a.example.com")).toEqual(
      "https://a.example.com"
    );
    expect(container.resolveScopes(["email"])).toEqual(["email"]);
  });
});

describe("authorizeEndpoint x_settings_action_query", () => {
  const makeContainer = () => {
    const apiClient = {
      _fetchOIDCConfiguration: async () => ({
        authorization_endpoint: "https://example.com/oauth2/authorize",
      }),
    };
    const delegate = {
      _setupCodeVerifier: async () => ({
        verifier: "verifier",
        challenge: "challenge",
      }),
      storage: { setOIDCCodeVerifier: async () => {} },
    };
    const container = new _BaseContainer(
      { name: "test" },
      apiClient as any,
      delegate as any
    );
    container.clientID = "client";
    return container;
  };

  const settingsActionQuery = async (qLoginID: string | undefined) => {
    const url = await makeContainer().authorizeEndpoint({
      redirectURI: "com.example://host/path",
      responseType: "urn:authgear:params:oauth:response-type:settings-action",
      xSettingsAction: "change_password",
      xSettingsActionQuery: { q_login_id: qLoginID },
    });
    return new URL(url).searchParams.get("x_settings_action_query");
  };

  it("passes q_login_id when it is given", async () => {
    expect(await settingsActionQuery("user@example.com")).toEqual(
      "q_login_id=user%40example.com"
    );
  });

  it("omits the query when q_login_id is undefined", async () => {
    expect(await settingsActionQuery(undefined)).toBeNull();
  });
});

// The query of url decoded the way the server decodes it (Go's
// url.ParseQuery: + is a space, then percent-decoding). The fragment never
// reaches the server.
function serverQuery(url: string): Record<string, string> {
  const withoutFragment = url.split("#")[0];
  const query = withoutFragment.slice(withoutFragment.indexOf("?") + 1);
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

describe("_buildAuthorizationURL", () => {
  const authorizationEndpoint = "https://auth.example.com/oauth2/authorize";
  const fullAccess = "https://authgear.com/scopes/full-access";
  const preAuthenticatedURL =
    "https://authgear.com/scopes/pre-authenticated-url";

  const makeContainer = (preAuthenticatedURLEnabled = false) => {
    const container = new _BaseContainer(
      { name: "test" },
      {} as any,
      {} as any
    );
    container.preAuthenticatedURLEnabled = preAuthenticatedURLEnabled;
    return container;
  };

  const build = (
    request: _OIDCAuthenticationRequest,
    options: { isSSOEnabled?: boolean; codeChallenge?: string } = {}
  ) =>
    _buildAuthorizationURL({
      authorizationEndpoint,
      clientID: "client-id",
      isSSOEnabled: options.isSSOEnabled ?? false,
      codeChallenge: options.codeChallenge,
      request,
    });

  it("builds the authenticate URL with defaults", () => {
    const url = build(
      {
        redirectURI: "com.example.app://host/path",
        responseType: "code",
        scope: makeContainer().getAuthenticateScopes({
          requestOfflineAccess: true,
        }),
      },
      { codeChallenge: "challenge" }
    );

    expect(url.split("?")[0]).toEqual(authorizationEndpoint);
    expect(serverQuery(url)).toEqual({
      response_type: "code",
      client_id: "client-id",
      redirect_uri: "com.example.app://host/path",
      scope: `openid ${fullAccess} offline_access`,
      code_challenge_method: "S256",
      code_challenge: "challenge",
      x_sso_enabled: "false",
      x_suppress_idp_session_cookie: "true",
    });
  });

  it("builds the authenticate URL with every option", () => {
    const url = build(
      {
        redirectURI: "com.example.app://host/path",
        responseType: "code",
        responseMode: "query",
        scope: makeContainer().getAuthenticateScopes({
          requestOfflineAccess: true,
          additionalScopes: ["api:read", "api:write"],
        }),
        state: "state",
        xState: "x-state",
        prompt: [PromptOption.Login, PromptOption.SelectAccount],
        loginHint: "login-hint",
        uiLocales: ["en", "zh-HK"],
        colorScheme: ColorScheme.Dark,
        wechatRedirectURI: "com.example.app://wechat",
        platform: "ios",
        page: "signup",
        oauthProviderAlias: "google",
        authenticationFlowGroup: "flow-group",
        dpopJKT: "jkt",
        resource: "https://api.example.com",
      },
      { isSSOEnabled: true, codeChallenge: "challenge" }
    );

    expect(serverQuery(url)).toEqual({
      response_type: "code",
      response_mode: "query",
      client_id: "client-id",
      redirect_uri: "com.example.app://host/path",
      scope: `openid ${fullAccess} offline_access api:read api:write`,
      code_challenge_method: "S256",
      code_challenge: "challenge",
      state: "state",
      x_state: "x-state",
      prompt: "login select_account",
      login_hint: "login-hint",
      ui_locales: "en zh-HK",
      x_color_scheme: "dark",
      x_wechat_redirect_uri: "com.example.app://wechat",
      x_platform: "ios",
      x_page: "signup",
      x_oauth_provider_alias: "google",
      x_authentication_flow_group: "flow-group",
      dpop_jkt: "jkt",
      resource: "https://api.example.com",
      // SSO enabled: x_suppress_idp_session_cookie is not sent.
      x_sso_enabled: "true",
    });
  });

  it("sends a single prompt and omits an empty one", () => {
    const request: _OIDCAuthenticationRequest = {
      redirectURI: "com.example.app://host/path",
      responseType: "none",
    };
    expect(
      serverQuery(build({ ...request, prompt: PromptOption.None }))
    ).toEqual({
      response_type: "none",
      client_id: "client-id",
      redirect_uri: "com.example.app://host/path",
      prompt: "none",
      x_sso_enabled: "false",
      x_suppress_idp_session_cookie: "true",
    });
    expect(serverQuery(build({ ...request, prompt: [] }))).toEqual({
      response_type: "none",
      client_id: "client-id",
      redirect_uri: "com.example.app://host/path",
      x_sso_enabled: "false",
      x_suppress_idp_session_cookie: "true",
    });
  });

  it("requests the pre-authenticated URL scopes when enabled", () => {
    const query = serverQuery(
      build({
        redirectURI: "com.example.app://host/path",
        responseType: "code",
        scope: makeContainer(true).getAuthenticateScopes({
          requestOfflineAccess: true,
        }),
      })
    );
    expect(query["scope"]).toEqual(
      `openid ${fullAccess} offline_access device_sso ${preAuthenticatedURL}`
    );
  });

  it("uses the configured resource and scopes unless the call gives its own", () => {
    const container = makeContainer();
    container.defaultResource = "https://default.example.com";
    container.defaultScopes = ["default:read"];
    // As the platform containers build the authenticate request.
    const query = (resource?: string, scopes?: string[]) =>
      serverQuery(
        build({
          redirectURI: "com.example.app://host/path",
          responseType: "code",
          resource: container.resolveResource(resource),
          scope: container.getAuthenticateScopes({
            requestOfflineAccess: true,
            additionalScopes: container.resolveScopes(scopes),
          }),
        })
      );

    const withDefaults = query();
    expect(withDefaults["resource"]).toEqual("https://default.example.com");
    expect(withDefaults["scope"]).toEqual(
      `openid ${fullAccess} offline_access default:read`
    );

    const overridden = query("https://call.example.com", ["call:read"]);
    expect(overridden["resource"]).toEqual("https://call.example.com");
    expect(overridden["scope"]).toEqual(
      `openid ${fullAccess} offline_access call:read`
    );
  });

  it("sends the code challenge only when given", () => {
    const request: _OIDCAuthenticationRequest = {
      redirectURI: "com.example.app://host/path",
      responseType: "code",
    };
    const withChallenge = serverQuery(
      build(request, { codeChallenge: "challenge" })
    );
    expect(withChallenge["code_challenge_method"]).toEqual("S256");
    expect(withChallenge["code_challenge"]).toEqual("challenge");

    const withoutChallenge = serverQuery(build(request));
    expect(withoutChallenge).not.toHaveProperty("code_challenge_method");
    expect(withoutChallenge).not.toHaveProperty("code_challenge");
  });

  it("delivers app-supplied values to the server unchanged", () => {
    const special = "a+b c&d=e%f#g?h/é漢😀";
    const url = build({
      redirectURI: "https://example.com/callback?from=app&lang=en#frag",
      responseType: "none",
      state: special,
      xState: special,
      loginHint: `https://authgear.com/login_hint?type=login_id&email=${encodeURIComponent(
        "user+tag@example.com"
      )}`,
      uiLocales: ["zh-Hant-HK"],
      oauthProviderAlias: special,
      authenticationFlowGroup: special,
    });

    expect(url).not.toContain("#");
    expect(serverQuery(url)).toEqual({
      response_type: "none",
      client_id: "client-id",
      redirect_uri: "https://example.com/callback?from=app&lang=en#frag",
      state: special,
      x_state: special,
      login_hint:
        "https://authgear.com/login_hint?type=login_id&email=user%2Btag%40example.com",
      ui_locales: "zh-Hant-HK",
      x_oauth_provider_alias: special,
      x_authentication_flow_group: special,
      x_sso_enabled: "false",
      x_suppress_idp_session_cookie: "true",
    });
  });

  it("builds the reauthenticate URL", () => {
    const url = build(
      {
        redirectURI: "com.example.app://host/path",
        responseType: "code",
        scope: makeContainer(true).getReauthenticateScopes(),
        xState: "x-state",
        uiLocales: ["ja"],
        colorScheme: ColorScheme.Light,
        platform: "android",
        oauthProviderAlias: "apple",
        idTokenHint: "id-token",
        // The containers send 0 when the app gives no maxAge, which forces the
        // user to authenticate again.
        maxAge: 0,
      },
      { codeChallenge: "challenge" }
    );

    expect(serverQuery(url)).toEqual({
      response_type: "code",
      client_id: "client-id",
      redirect_uri: "com.example.app://host/path",
      // No offline_access: reauthentication must not create a new refresh token.
      scope: `openid ${fullAccess}`,
      code_challenge_method: "S256",
      code_challenge: "challenge",
      x_state: "x-state",
      id_token_hint: "id-token",
      ui_locales: "ja",
      x_color_scheme: "light",
      max_age: "0",
      x_platform: "android",
      x_oauth_provider_alias: "apple",
      x_sso_enabled: "false",
      x_suppress_idp_session_cookie: "true",
    });
    expect(
      serverQuery(
        build({
          redirectURI: "com.example.app://host/path",
          responseType: "code",
          idTokenHint: "id-token",
          maxAge: 300,
        })
      )["max_age"]
    ).toEqual("300");
  });

  it("builds the settings action URL", () => {
    const url = build(
      {
        redirectURI: "com.example.app://host/path",
        responseType: "urn:authgear:params:oauth:response-type:settings-action",
        scope: makeContainer().getSettingsActionScopes(),
        loginHint: "login-hint",
        idTokenHint: "id-token",
        xSettingsAction: "change_email",
        xSettingsActionQuery: { q_login_id: "user+tag@example.com" },
      },
      { codeChallenge: "challenge" }
    );

    const query = serverQuery(url);
    expect(query).toEqual({
      response_type: "urn:authgear:params:oauth:response-type:settings-action",
      client_id: "client-id",
      redirect_uri: "com.example.app://host/path",
      scope: `openid ${fullAccess}`,
      code_challenge_method: "S256",
      code_challenge: "challenge",
      login_hint: "login-hint",
      id_token_hint: "id-token",
      x_settings_action: "change_email",
      x_settings_action_query: "q_login_id=user%2Btag%40example.com",
      x_sso_enabled: "false",
      x_suppress_idp_session_cookie: "true",
    });
    // The server parses x_settings_action_query as a query again.
    expect(serverQuery(`?${query["x_settings_action_query"]}`)).toEqual({
      q_login_id: "user+tag@example.com",
    });
  });

  it("omits the settings action query when q_login_id is undefined", () => {
    // The containers pass { q_login_id: options.qLoginID } for every settings
    // action, and an undefined qLoginID (e.g. changePassword) must not be sent
    // as the string "undefined".
    const query = serverQuery(
      build({
        redirectURI: "com.example.app://host/path",
        responseType: "urn:authgear:params:oauth:response-type:settings-action",
        xSettingsAction: "change_password",
        xSettingsActionQuery: { q_login_id: undefined },
      })
    );
    expect(query).not.toHaveProperty("x_settings_action_query");
  });
});

describe("getReauthenticateScopes", () => {
  const container = new _BaseContainer({ name: "test" }, {} as any, {} as any);

  it("never asks for offline_access or the device_sso scopes", () => {
    container.preAuthenticatedURLEnabled = true;
    expect(container.getReauthenticateScopes()).toEqual([
      "openid",
      "https://authgear.com/scopes/full-access",
    ]);
  });

  it("merges additional scopes after the scopes required by the SDK, without repeating one", () => {
    expect(
      container.getReauthenticateScopes([
        "https://api.example.com/read",
        "openid",
        "https://api.example.com/read",
      ])
    ).toEqual([
      "openid",
      "https://authgear.com/scopes/full-access",
      "https://api.example.com/read",
    ]);
  });
});
