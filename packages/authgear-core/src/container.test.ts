import {
  _BaseContainer,
  _decodeIDToken,
  _canReauthenticate,
  _getAuthTime,
} from "./container";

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
