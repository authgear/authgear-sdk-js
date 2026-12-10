import { AuthgearError } from "../error";
import { type _AuthflowStateContext } from "./context";
import { FakeDelegate } from "./test_support";
import { _authflowDecodeDate } from "./json";
import { _decodeAuthflowResult, _decodeAuthflowState } from "./decoder";
import {
  AuthflowFinishedState,
  AuthflowLoginLinkState,
  AuthflowState,
} from "./state";
import { type AuthflowData } from "./types";

function context(createdFlowType = "login"): _AuthflowStateContext {
  return {
    delegate: new FakeDelegate(),
    createdFlowType,
    codeVerifier: createdFlowType === "account_recovery" ? undefined : "v",
  };
}

function responseJSON(type: string, action: string | undefined): any {
  const a = action === undefined ? "" : `,"action":${action}`;
  return JSON.parse(
    `{"result":{"state_token":"token1","type":"${type}","name":"default"${a}}}`
  );
}

function decode(
  action: string | undefined,
  options: { type?: string; flowType?: string } = {}
): AuthflowState {
  return _decodeAuthflowState(
    _decodeAuthflowResult(responseJSON(options.type ?? "login", action)),
    context(options.flowType)
  );
}

function dataOf(state: AuthflowState): AuthflowData {
  return state.action.data;
}

function verifyData(
  extra = "",
  options: {
    otpForm?: string;
    deliveryStatus?: string;
    canResendAt?: string;
  } = {}
) {
  return (
    `{"type":"verify_oob_otp_data","channel":"email","otp_form":"${
      options.otpForm ?? "link"
    }",` +
    `"masked_claim_value":"u***@example.com","code_length":6,` +
    `"can_resend_at":"${
      options.canResendAt ?? "2026-12-08T03:04:05Z"
    }","can_check":false,` +
    `"failed_attempt_rate_limit_exceeded":false,"delivery_status":"${
      options.deliveryStatus ?? ""
    }"${extra}}`
  );
}

describe("choice of class", () => {
  it("a finished flow is an AuthflowFinishedState", () => {
    const s = decode(`{"type":"finished","data":{"code":"c1"}}`);
    expect(s).toBeInstanceOf(AuthflowFinishedState);
    expect(s.isFinished).toEqual(true);
    expect((s as AuthflowFinishedState)._code).toEqual("c1");
    expect(s.action.data).toEqual({
      type: "finished",
      finishRedirectUri: undefined,
    });
  });

  it("a finished account recovery flow is a finished state with no code", () => {
    const s = decode(`{"type":"finished","data":{}}`, {
      type: "account_recovery",
      flowType: "account_recovery",
    });
    expect(s).toBeInstanceOf(AuthflowFinishedState);
    expect(s.isFinished).toEqual(true);
    expect((s as AuthflowFinishedState)._code).toBeUndefined();
  });

  it("a finished flow without a code fails", () => {
    expect(() => decode(`{"type":"finished","data":{}}`)).toThrow(
      AuthgearError
    );
  });

  it("a login link is an AuthflowLoginLinkState", () => {
    const s = decode(
      `{"type":"authenticate","authentication":"primary_oob_otp_email","data":${verifyData(
        ',"websocket_url":"ws://localhost:3000/ws?channel=abc"'
      )}}`
    );
    expect(s).toBeInstanceOf(AuthflowLoginLinkState);
    const data = (s as AuthflowLoginLinkState).data;
    expect(data.websocketUrl).toEqual("ws://localhost:3000/ws?channel=abc");
    expect(data.otpForm).toEqual("link");
    expect(data.channel).toEqual("email");
    expect(data.maskedClaimValue).toEqual("u***@example.com");
    expect(data.codeLength).toEqual(6);
    expect(data.canCheck).toEqual(false);
  });

  it("an otp_form of code is a plain state", () => {
    const s = decode(
      `{"type":"authenticate","data":${verifyData("", { otpForm: "code" })}}`
    );
    expect(s).not.toBeInstanceOf(AuthflowLoginLinkState);
    expect(s.action.data.type).toEqual("verify_oob_otp_data");
  });

  it("an invalid websocket_url fails", () => {
    expect(() =>
      decode(
        `{"type":"authenticate","data":${verifyData(
          ',"websocket_url":"not a url"'
        )}}`
      )
    ).toThrow(AuthgearError);
  });

  it("an empty data and an unknown data type", () => {
    expect(
      decode(`{"type":"identify","identification":"email","data":{}}`).action
        .data
    ).toEqual({ type: "empty" });
    const unknown = decode(
      `{"type":"identify","data":{"type":"new_thing_data","x":1}}`
    );
    expect(unknown.action.data).toEqual({
      type: "unknown",
      rawType: "new_thing_data",
    });
    expect(unknown.action.rawData).toEqual({ type: "new_thing_data", x: 1 });
  });

  it("a server data type named like an own member is unknown, not that member", () => {
    expect(
      decode(`{"type":"identify","data":{"type":"empty"}}`).action.data
    ).toEqual({ type: "unknown", rawType: "empty" });
    expect(
      decode(`{"type":"identify","data":{"type":"finished"}}`).action.data
    ).toEqual({ type: "unknown", rawType: "finished" });
  });

  it("a response without action", () => {
    const s = decode(undefined);
    expect(s.action.type).toEqual("");
    expect(s.action.data).toEqual({ type: "empty" });
    expect(s.action.rawData).toEqual({});
  });

  it("the data narrows by type", () => {
    const s = decode(
      `{"type":"create_authenticator","data":{"type":"create_totp_data","secret":"S","otpauth_uri":"otpauth://x"}}`
    );
    const data = dataOf(s);
    switch (data.type) {
      case "create_totp_data":
        expect(data.secret).toEqual("S");
        expect(data.otpauthUri).toEqual("otpauth://x");
        break;
      default:
        throw new Error("must narrow");
    }
  });
});

describe("open values", () => {
  it("unknown values pass through as their string", () => {
    const s = decode(
      `{"type":"future_action","identification":"future_id","authentication":"future_auth","data":{}}`,
      { type: "future_type" }
    );
    expect(s.type).toEqual("future_type");
    expect(s.action.type).toEqual("future_action");
    expect(s.action.identification).toEqual("future_id");
    expect(s.action.authentication).toEqual("future_auth");
  });

  it("known values decode", () => {
    const s = decode(
      `{"type":"authenticate","identification":"email","authentication":"primary_oob_otp_sms","data":{}}`,
      { type: "signup_login" }
    );
    expect(s.type).toEqual("signup_login");
    expect(s.action.type).toEqual("authenticate");
    expect(s.action.identification).toEqual("email");
    expect(s.action.authentication).toEqual("primary_oob_otp_sms");
  });

  it("delivery_status", () => {
    const status = (v: string) => {
      const data = decode(
        `{"type":"verify","data":${verifyData("", { deliveryStatus: v })}}`
      ).action.data;
      return data.type === "verify_oob_otp_data"
        ? data.deliveryStatus
        : "wrong";
    };
    expect(status("")).toBeUndefined();
    expect(status("sent")).toEqual("sent");
    expect(status("queued")).toEqual("queued");
  });
});

describe("dates", () => {
  const resendAt = (text: string): Date => {
    const data = decode(
      `{"type":"verify","data":${verifyData("", { canResendAt: text })}}`
    ).action.data;
    if (data.type !== "verify_oob_otp_data") throw new Error("wrong");
    return data.canResendAt;
  };

  it("the zero time Go sends for an unset time", () => {
    const d = resendAt("0001-01-01T00:00:00Z");
    expect(d.getTime()).toEqual(-62135596800000);
    expect(Date.now() >= d.getTime()).toEqual(true);
  });

  it("an offset and fractional seconds", () => {
    expect(resendAt("2026-12-08T03:04:05+08:00").toISOString()).toEqual(
      "2026-12-07T19:04:05.000Z"
    );
    expect(resendAt("2026-12-08T03:04:05-05:30").toISOString()).toEqual(
      "2026-12-08T08:34:05.000Z"
    );
    expect(resendAt("2026-12-08T03:04:05.123456789Z").toISOString()).toEqual(
      "2026-12-08T03:04:05.123Z"
    );
    expect(resendAt("2026-12-08T03:04:05.5Z").toISOString()).toEqual(
      "2026-12-08T03:04:05.500Z"
    );
    expect(resendAt("2026-12-08T03:04:05Z").toISOString()).toEqual(
      "2026-12-08T03:04:05.000Z"
    );
  });

  it("an invalid time fails", () => {
    for (const bad of [
      "tomorrow",
      "2026-12-08t03:04:05z",
      "2026-13-08T03:04:05Z",
      "2026-02-30T03:04:05Z",
      "2026-12-08T24:04:05Z",
      "2026-12-08 03:04:05Z",
      "2026-12-08T03:04:05",
    ]) {
      expect(() => _authflowDecodeDate(bad)).toThrow(AuthgearError);
    }
  });
});

describe("data types", () => {
  it("identification_data with legacy keys and a form", () => {
    const d = dataOf(
      decode(`{"type":"identify","data":{"type":"identification_data","options":[
      {"identification":"email","bot_protection":{"enabled":true,"provider":{"type":"cloudflare"}}},
      {"identification":"oauth","provider_type":"google","alias":"g","provider_status":"active"},
      {"identification":"passkey","request_options":{"challenge":"abc","allowCredentials":[]}},
      {"identification":"ldap","server_name":"s","display_name":"S","user_id":"u1"},
      {"identification":"email","form":{"name":"f","fields":[]}},
      {"identification":"wechat_future"}
    ]}}`)
    );
    if (d.type !== "identification_data") throw new Error("wrong");
    expect(d.options).toHaveLength(6);
    expect(d.options[0].botProtection).toEqual({
      enabled: true,
      providerType: "cloudflare",
    });
    expect(d.options[1].oauthProviderType).toEqual("google");
    expect(d.options[1].oauthProviderAlias).toEqual("g");
    expect(d.options[1].providerStatus).toEqual("active");
    expect(d.options[2].requestOptions).toEqual({
      challenge: "abc",
      allowCredentials: [],
    });
    expect(d.options[3].serverName).toEqual("s");
    expect(d.options[3].displayName).toEqual("S");
    expect(d.options[3].userId).toEqual("u1");
    expect(d.options[4].form?.name).toEqual("f");
    expect(d.options[5].identification).toEqual("wechat_future");
  });

  it("authentication_data", () => {
    const d = dataOf(
      decode(`{"type":"authenticate","data":{"type":"authentication_data","device_token_enabled":true,"options":[
      {"authentication":"primary_oob_otp_email","otp_form":"link","masked_display_name":"u***","channels":["email"]},
      {"authentication":"secondary_oob_otp_sms","channels":null}
    ]}}`)
    );
    if (d.type !== "authentication_data") throw new Error("wrong");
    expect(d.deviceTokenEnabled).toEqual(true);
    expect(d.options[0].otpForm).toEqual("link");
    expect(d.options[0].channels).toEqual(["email"]);
    expect(d.options[1].channels).toEqual([]);
    expect(d.options[1].otpForm).toBeUndefined();
  });

  it("oauth_data keeps the legacy alias", () => {
    const d = dataOf(
      decode(
        `{"type":"identify","data":{"type":"oauth_data","alias":"google","oauth_authorization_url":"https://x/y"}}`
      )
    );
    if (d.type !== "oauth_data") throw new Error("wrong");
    expect(d.oauthProviderAlias).toEqual("google");
    expect(d.oauthAuthorizationUrl).toEqual("https://x/y");
  });

  it("create_authenticator_data", () => {
    const d = dataOf(
      decode(`{"type":"create_authenticator","data":{"type":"create_authenticator_data","options":[
      {"authentication":"primary_password","password_policy":{"minimum_length":8,"digit_required":true,"history":{"enabled":true,"size":3,"days":30},"excluded_keywords":["a"]}},
      {"authentication":"secondary_oob_otp_sms","target":{"masked_display_name":"+8**","verification_required":true}}
    ]}}`)
    );
    if (d.type !== "create_authenticator_data") throw new Error("wrong");
    const p = d.options[0].passwordPolicy!;
    expect(p.minimumLength).toEqual(8);
    expect(p.digitRequired).toEqual(true);
    expect(p.uppercaseRequired).toEqual(false);
    expect(p.history).toEqual({ enabled: true, size: 3, days: 30 });
    expect(p.excludedKeywords).toEqual(["a"]);
    expect(d.options[1].target?.verificationRequired).toEqual(true);
  });

  it("fill_form_data", () => {
    const d = dataOf(
      decode(`{"type":"fill_form","data":{"type":"fill_form_data","form":{"name":"f","fields":[
      {"key":"age","type":"number","value":1},
      {"key":"score","type":"number","value":1.5},
      {"key":"b","type":"boolean","value":true},
      {"key":"e","type":"enum","options":[{"value":"a"},{"value":"b"}],"suggestions":["a"]},
      {"key":"s","type":"string","constraints":{"min_length":1,"max_length":5,"allowed_characters":["a-z"],"pattern":"x","minimum":1,"maximum":2.5}},
      {"key":"f","type":"future_type"}
    ]}}}`)
    );
    if (d.type !== "fill_form_data") throw new Error("wrong");
    const f = d.form.fields;
    expect(f[0].value).toEqual(1);
    expect(f[1].value).toEqual(1.5);
    expect(f[2].value).toEqual(true);
    expect(f[3].options).toEqual(["a", "b"]);
    expect(f[3].suggestions).toEqual(["a"]);
    expect(f[4].constraints).toEqual({
      minLength: 1,
      maxLength: 5,
      allowedCharacters: ["a-z"],
      pattern: "x",
      minimum: 1,
      maximum: 2.5,
    });
    expect(f[5].type).toEqual("future_type");
  });

  it("small data types", () => {
    const small = (action: string) => dataOf(decode(action));
    expect(
      small(
        `{"type":"view_recovery_code","data":{"type":"view_recovery_code_data","recovery_codes":["a","b"]}}`
      )
    ).toEqual({ type: "view_recovery_code_data", recoveryCodes: ["a", "b"] });
    expect(
      small(
        `{"type":"verify","data":{"type":"select_oob_otp_channels_data","channels":["sms","whatsapp"],"masked_claim_value":"+8**"}}`
      )
    ).toEqual({
      type: "select_oob_otp_channels_data",
      channels: ["sms", "whatsapp"],
      maskedClaimValue: "+8**",
    });
    expect(
      small(
        `{"type":"prompt_create_passkey","data":{"type":"create_passkey_data","creation_options":{"rp":{"name":"x"}},"allow_do_not_ask_again":true}}`
      )
    ).toEqual({
      type: "create_passkey_data",
      creationOptions: { rp: { name: "x" } },
      allowDoNotAskAgain: true,
    });
    expect(
      small(
        `{"type":"change_password","data":{"type":"new_password_data","masked_target":"u***","force_change_reason":"expiry"}}`
      )
    ).toEqual({
      type: "new_password_data",
      passwordPolicy: undefined,
      maskedTarget: "u***",
      forceChangeReason: "expiry",
    });
    expect(
      small(
        `{"type":"identify","data":{"type":"account_linking_identification_data","options":[{"identification":"oauth","action":"login_and_link","masked_display_name":"u***","provider_type":"google"}]}}`
      )
    ).toEqual({
      type: "account_linking_identification_data",
      options: [
        {
          identification: "oauth",
          action: "login_and_link",
          maskedDisplayName: "u***",
          botProtection: undefined,
          oauthProviderType: "google",
          oauthProviderAlias: undefined,
          providerStatus: undefined,
        },
      ],
    });
  });

  it("account recovery data types", () => {
    const ctx = { flowType: "account_recovery", type: "account_recovery" };
    expect(
      dataOf(
        decode(
          `{"type":"identify","data":{"type":"account_recovery_identification_data","options":[{"identification":"email"}]}}`,
          ctx
        )
      )
    ).toEqual({
      type: "account_recovery_identification_data",
      options: [{ identification: "email", botProtection: undefined }],
    });
    expect(
      dataOf(
        decode(
          `{"type":"select_destination","data":{"type":"account_recovery_select_destination_data","options":[{"masked_display_name":"u***","channel":"email","otp_form":"link"}]}}`,
          ctx
        )
      )
    ).toEqual({
      type: "account_recovery_select_destination_data",
      options: [
        { maskedDisplayName: "u***", channel: "email", otpForm: "link" },
      ],
    });
    const verify = dataOf(
      decode(
        `{"type":"verify_account_recovery_code","data":{"type":"account_recovery_verify_code_data","masked_display_name":"u***","channel":"email","otp_form":"code","code_length":6,"can_resend_at":"2026-12-08T03:04:05Z","failed_attempt_rate_limit_exceeded":true}}`,
        ctx
      )
    );
    if (verify.type !== "account_recovery_verify_code_data")
      throw new Error("wrong");
    expect(verify.codeLength).toEqual(6);
    expect(verify.failedAttemptRateLimitExceeded).toEqual(true);
  });

  it("delivery_error", () => {
    const d = dataOf(
      decode(
        `{"type":"verify","data":${verifyData(
          ',"delivery_error":{"name":"Invalid","reason":"SMSGatewayError","message":"failed","info":{"a":1}}'
        )}}`
      )
    );
    if (d.type !== "verify_oob_otp_data") throw new Error("wrong");
    expect(d.deliveryError?.reason).toEqual("SMSGatewayError");
    expect(d.deliveryError?.message).toEqual("failed");
    expect(d.deliveryError?.info).toEqual({ a: 1 });
  });
});

describe("immutability", () => {
  it("raw JSON cannot be modified", () => {
    const s = decode(
      `{"type":"identify","data":{"type":"identification_data","options":[{"identification":"passkey","request_options":{"a":[1]}}]}}`
    );
    expect(() => {
      (s.action.rawData as any).x = 1;
    }).toThrow(TypeError);
    expect(() => (s.action.rawData as any).options.push(1)).toThrow(TypeError);
    const data = s.action.data;
    if (data.type !== "identification_data") throw new Error("wrong");
    expect(() => {
      (data.options[0].requestOptions as any).x = 1;
    }).toThrow(TypeError);
    expect(() => (data.options[0].requestOptions as any).a.push(1)).toThrow(
      TypeError
    );
    expect(() => {
      (s._rawResult as any).x = 1;
    }).toThrow(TypeError);
  });

  it("an edit of the source object does not reach the state", () => {
    const source: any = {
      state_token: "t",
      type: "login",
      name: "n",
      action: { type: "identify", data: {} },
    };
    const s = _decodeAuthflowState(source, context());
    source.action.type = "authenticate";
    expect(s.action.type).toEqual("identify");
    expect((s._rawResult as any).action.type).toEqual("identify");
  });
});

describe("errors", () => {
  it("not an object, no result, no state_token", () => {
    expect(() => _decodeAuthflowResult("nope")).toThrow(AuthgearError);
    expect(() => _decodeAuthflowResult({})).toThrow(AuthgearError);
    expect(() => _decodeAuthflowResult({ result: 1 })).toThrow(AuthgearError);
    expect(() => _decodeAuthflowState({ type: "login" }, context())).toThrow(
      AuthgearError
    );
    expect(() => _decodeAuthflowState(1, context())).toThrow(AuthgearError);
  });

  it("a known type with a missing required key", () => {
    expect(() =>
      decode(
        `{"type":"create_authenticator","data":{"type":"create_totp_data","secret":"S"}}`
      )
    ).toThrow(AuthgearError);
    expect(() =>
      decode(`{"type":"fill_form","data":{"type":"fill_form_data"}}`)
    ).toThrow(AuthgearError);
  });

  it("the message holds the key and no value", () => {
    try {
      decode(
        `{"type":"create_authenticator","data":{"type":"create_totp_data","secret":"SECRETVALUE"}}`
      );
      throw new Error("must throw");
    } catch (e: any) {
      expect(e).toBeInstanceOf(AuthgearError);
      expect(e.message).toContain("otpauth_uri");
      expect(e.message).not.toContain("SECRETVALUE");
    }
  });
});

it("name and type default", () => {
  const s = _decodeAuthflowState({ state_token: "t" }, context());
  expect(s.name).toEqual("");
  expect(s.type).toEqual("");
});

describe("narrowing a state", () => {
  it("instanceof AuthflowFinishedState narrows both branches", () => {
    const s: AuthflowState = decode(`{"type":"finished","data":{"code":"c"}}`);
    // The else branch compiles only when the class is not structurally the same as AuthflowState.
    if (s instanceof AuthflowFinishedState) {
      expect(s.isFinished).toEqual(true);
    } else {
      expect(typeof s.input).toEqual("function");
    }
    expect(decode(`{"type":"identify","data":{}}`).isFinished).toEqual(false);
  });
});
