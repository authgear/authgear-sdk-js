/* global beforeEach */
import {
  AuthflowInvalidLinkError,
  AuthflowInvalidSerializedStateError,
  AuthgearError,
  OAuthError,
  ServerError,
} from "../error";
import { Authflow, _validateAuthflowFinish } from "./authflow";
import { _decodeAuthflowResult, _decodeAuthflowState } from "./decoder";
import { AuthflowFinishedState } from "./state";
import { FakeDelegate } from "./test_support";

const identify =
  '{"result":{"state_token":"t1","type":"login","name":"default","action":{"type":"identify","data":{}}}}';
const finishedBody = (code = "code1") =>
  `{"result":{"state_token":"t2","type":"login","name":"default","action":{"type":"finished","data":${
    code === "" ? "{}" : `{"code":"${code}"}`
  }}}}`;

function finishedState(
  d: FakeDelegate,
  flowType: string,
  codeVerifier: string | undefined = "verifier1",
  code = "code1"
): AuthflowFinishedState {
  const s = _decodeAuthflowState(
    _decodeAuthflowResult(JSON.parse(finishedBody(code))),
    { delegate: d, createdFlowType: flowType, codeVerifier }
  );
  expect(s).toBeInstanceOf(AuthflowFinishedState);
  return s as AuthflowFinishedState;
}

function serverParse(body: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const pair of body.split("&")) {
    const i = pair.indexOf("=");
    result[decodeURIComponent(pair.substring(0, i).replace(/\+/g, " "))] =
      decodeURIComponent(pair.substring(i + 1).replace(/\+/g, " "));
  }
  return result;
}

function message(f: () => unknown): string {
  try {
    f();
  } catch (e: any) {
    expect(e).toBeInstanceOf(AuthgearError);
    return e.message;
  }
  throw new Error("must throw");
}

describe("Authflow", () => {
  let d: FakeDelegate;
  let authflow: Authflow;

  beforeEach(() => {
    d = new FakeDelegate();
    d.reply = () => JSON.parse(identify).result;
    authflow = new Authflow(d);
  });

  describe("_validateAuthflowFinish", () => {
    it("names the right method for a state of another flow type", () => {
      expect(
        message(() =>
          _validateAuthflowFinish(
            finishedState(d, "signup_login"),
            "login",
            "finishLogin()",
            "default"
          )
        )
      ).toEqual(
        "finishLogin() was called with a state from signupLogin(). Use finishSignupLogin() for this state."
      );
    });

    it("says an account recovery state has no finish method", () => {
      const s = finishedState(d, "account_recovery", undefined, "");
      expect(s._code).toBeUndefined();
      expect(
        message(() =>
          _validateAuthflowFinish(s, "login", "finishLogin()", "default")
        )
      ).toEqual(
        "finishLogin() was called with a state from accountRecovery(), which has no finish method. The flow is complete when isFinished is true."
      );
    });

    it("names both containers", () => {
      d.name = "a";
      expect(
        message(() =>
          _validateAuthflowFinish(
            finishedState(d, "login"),
            "login",
            "finishLogin()",
            "b"
          )
        )
      ).toEqual(
        'This state belongs to the Authgear container named "a", but finishLogin() was called on "b". Finish it with the container that created or restored it.'
      );
    });

    it("rejects something that is not a finished state", () => {
      const plain = _decodeAuthflowState(JSON.parse(identify).result, {
        delegate: d,
        createdFlowType: "login",
        codeVerifier: "v",
      });
      expect(
        message(() =>
          _validateAuthflowFinish(plain, "login", "finishLogin()", "default")
        )
      ).toEqual(
        "finishLogin() needs the state that isFinished. Keep calling input() until state.isFinished is true."
      );
      expect(
        message(() =>
          _validateAuthflowFinish(
            undefined,
            "login",
            "finishLogin()",
            "default"
          )
        )
      ).toContain("needs the state that isFinished");
    });

    it("returns the code and the verifier of a matching state, and no message holds them", () => {
      expect(
        _validateAuthflowFinish(
          finishedState(d, "login"),
          "login",
          "finishLogin()",
          "default"
        )
      ).toEqual({
        code: "code1",
        codeVerifier: "verifier1",
      });
      const m = message(() =>
        _validateAuthflowFinish(
          finishedState(d, "signup_login"),
          "login",
          "finishLogin()",
          "default"
        )
      );
      expect(m).not.toContain("code1");
      expect(m).not.toContain("verifier1");
    });
  });

  describe("running a state", () => {
    const plain = () =>
      _decodeAuthflowState(JSON.parse(identify).result, {
        delegate: d,
        createdFlowType: "login",
        codeVerifier: "v",
      });

    it("sends the exact path and body of input, and keeps the context", async () => {
      const s = plain();
      const next = await s.input({
        identification: "email",
        login_id: "a@b.c",
      });
      expect(d.requests).toEqual([
        {
          path: "/api/v1/authentication_flows/states/input",
          body: '{"state_token":"t1","input":{"identification":"email","login_id":"a@b.c"}}',
        },
      ]);
      expect(next._context).toBe(s._context);
    });

    it("sends batch input and refresh", async () => {
      const s = plain();
      await s.batchInput([{ a: 1 }, { b: 2 }]);
      await s.refresh();
      expect(d.requests).toEqual([
        {
          path: "/api/v1/authentication_flows/states/input",
          body: '{"state_token":"t1","batch_input":[{"a":1},{"b":2}]}',
        },
        {
          path: "/api/v1/authentication_flows/states",
          body: '{"state_token":"t1"}',
        },
      ]);
    });

    it("rejects input, batchInput and refresh on a finished state without a request", async () => {
      d.reply = undefined;
      for (const [s, expected] of [
        [
          finishedState(d, "signup_login"),
          "The flow has finished. Pass the state to finishSignupLogin().",
        ],
        [
          finishedState(d, "account_recovery", undefined, ""),
          "The flow has finished.",
        ],
      ] as const) {
        for (const call of [
          async () => s.input({ a: 1 }),
          async () => s.batchInput([]),
          async () => s.refresh(),
        ]) {
          const error = await call().catch((e: unknown) => e);
          expect(error).toBeInstanceOf(AuthgearError);
          expect((error as Error).message).toEqual(expected);
        }
      }
      expect(d.requests).toEqual([]);
    });

    it("rejects the same for a finished account recovery state", async () => {
      const s = finishedState(d, "account_recovery", undefined, "");
      d.reply = undefined;
      await expect(s.input({ a: 1 })).rejects.toBeInstanceOf(AuthgearError);
      expect(d.requests).toEqual([]);
    });

    it("rejects a bad input before any request", async () => {
      await expect(plain().input({ a: () => 1 })).rejects.toBeInstanceOf(
        AuthgearError
      );
      expect(d.requests).toEqual([]);
    });

    it("leaves the state usable after a server error", async () => {
      const s = plain();
      d.reply = () => {
        throw new ServerError("m", "Invalid", "ValidationFailed");
      };
      await expect(s.input({})).rejects.toBeInstanceOf(ServerError);
      d.reply = () => JSON.parse(identify).result;
      await s.input({});
    });

    it("returns a finished state when the flow finishes", async () => {
      d.reply = () => JSON.parse(finishedBody()).result;
      expect(await plain().input({})).toBeInstanceOf(AuthflowFinishedState);
    });

    it("serializes and restores through the container", () => {
      const restored = authflow.restore(plain().serialize());
      expect(restored.stateToken).toEqual("t1");
      expect(restored._context.createdFlowType).toEqual("login");
      expect(restored._context.codeVerifier).toEqual("v");
    });

    it("refuses to restore a string saved under another container", () => {
      const text = plain().serialize();
      d.name = "other";
      expect(message(() => authflow.restore(text))).toEqual(
        'This state was saved by the Authgear container named "default". Restore it with that container, not "other".'
      );
      expect(() => authflow.restore("nope")).toThrow(
        AuthflowInvalidSerializedStateError
      );
    });
  });

  describe("starting a flow", () => {
    it("login: the calls in order, and the bodies", async () => {
      d.defaultScopes = ["a"];
      d.defaultResource = "https://default.example.com/";
      d.platform = "android";
      const s = await authflow.login({ uiLocales: ["zh-HK"] });
      expect(d.calls).toEqual([
        "checkTokenFlowSupported",
        "newCodeVerifier",
        "computeDPoPJKT",
        "par",
        "request /api/v1/authentication_flows",
      ]);
      expect(serverParse(d.parBodies[0])).toEqual({
        client_id: "clientID",
        response_type: "code",
        scope:
          "openid https://authgear.com/scopes/full-access offline_access a",
        code_challenge: "challenge1",
        code_challenge_method: "S256",
        x_platform: "android",
        ui_locales: "zh-HK",
        resource: "https://default.example.com/",
        dpop_jkt: "jkt",
      });
      expect(JSON.parse(d.requests[0].body)).toEqual({
        type: "login",
        name: "default",
        oauth: {
          request_uri: "urn:ietf:params:oauth:request_uri:abc",
          client_id: "clientID",
        },
      });
      expect(s._context.createdFlowType).toEqual("login");
      expect(s._context.codeVerifier).toEqual("verifier1");
    });

    it("sends the type and name of each start method", async () => {
      await authflow.signup({ name: "my_flow" });
      await authflow.signupLogin();
      expect(d.requests[0].body).toContain('"type":"signup","name":"my_flow"');
      expect(d.requests[1].body).toContain(
        '"type":"signup_login","name":"default"'
      );
    });

    it("lets the call replace the defaults", async () => {
      d.defaultScopes = ["default"];
      d.defaultResource = "https://default.example.com/";
      await authflow.login({ resource: "https://call/", scopes: ["call"] });
      const body = serverParse(d.parBodies[0]);
      expect(body["resource"]).toEqual("https://call/");
      expect(body["scope"]).toMatch(/ call$/);
      expect(body["scope"]).not.toContain("default");
    });

    it("reauth without an ID token rejects without a request", async () => {
      d.reply = undefined;
      await expect(authflow.reauth()).rejects.toThrow(
        "reauth() needs an ID token. Call refreshIDToken() first."
      );
      expect(d.calls).toEqual(["checkTokenFlowSupported"]);
    });

    it("reauth with an ID token sends id_token_hint and no offline_access", async () => {
      d.idTokenHint = "hint";
      await authflow.reauth();
      const body = serverParse(d.parBodies[0]);
      expect(body["id_token_hint"]).toEqual("hint");
      expect(body["scope"]).toEqual(
        "openid https://authgear.com/scopes/full-access"
      );
      expect(d.requests[0].body).toContain('"type":"reauth"');
    });

    it("promote without an anonymous user rejects without a request", async () => {
      d.reply = undefined;
      await expect(authflow.promote()).rejects.toThrow(
        "promote() needs an anonymous user on this device. Call authenticateAnonymously() first."
      );
      expect(d.calls).toEqual([
        "checkTokenFlowSupported",
        "makeAnonymousPromotionLoginHint",
      ]);
    });

    it("promote sends login_hint", async () => {
      d.loginHint = "https://authgear.com/login_hint?type=anonymous&jwt=x";
      await authflow.promote();
      expect(serverParse(d.parBodies[0])["login_hint"]).toEqual(d.loginHint);
    });

    it("a missing client ID rejects with the message the core already uses", async () => {
      d.clientID = undefined;
      await expect(authflow.login()).rejects.toThrow("missing client ID");
      await expect(authflow.accountRecovery()).rejects.toThrow(
        "missing client ID"
      );
    });

    it("an unsupported container stops the flows that issue tokens, and not account recovery", async () => {
      d.unsupported = new AuthgearError("not supported");
      d.reply = () => JSON.parse(identify).result;
      await expect(authflow.login()).rejects.toThrow("not supported");
      await expect(authflow.reauth()).rejects.toThrow("not supported");
      await expect(authflow.promote()).rejects.toThrow("not supported");
      await expect(
        authflow.finishLogin(finishedState(d, "login"))
      ).rejects.toThrow("not supported");
      expect(d.parBodies).toEqual([]);
      expect(d.exchanges).toEqual([]);
      await authflow.accountRecovery();
      expect(d.requests).toHaveLength(1);
    });

    it("account recovery sends no PAR, and has a url_query", async () => {
      const s = await authflow.accountRecovery({
        name: "recover",
        uiLocales: ["en"],
      });
      expect(d.parBodies).toEqual([]);
      expect(d.requests[0].body).toEqual(
        '{"type":"account_recovery","name":"recover","url_query":"client_id=clientID&ui_locales=en"}'
      );
      expect(s._context.createdFlowType).toEqual("account_recovery");
      expect(s._context.codeVerifier).toBeUndefined();
    });

    it("a PAR failure sends no create request", async () => {
      d.pushedAuthorizationRequest = async () => {
        throw new OAuthError({ error: "invalid_client" });
      };
      await expect(authflow.login()).rejects.toBeInstanceOf(OAuthError);
      expect(d.requests).toEqual([]);
    });
  });

  describe("accountRecoveryWithLink", () => {
    it("rejects a link without a code, and sends nothing", async () => {
      d.reply = undefined;
      await expect(
        authflow.accountRecoveryWithLink("https://example.com/reset")
      ).rejects.toBeInstanceOf(AuthflowInvalidLinkError);
      expect(d.requests).toEqual([]);
    });

    it("sends the code with no state token", async () => {
      const s = await authflow.accountRecoveryWithLink(
        "https://example.com/reset?code=a+b"
      );
      expect(d.requests).toEqual([
        {
          path: "/api/v1/authentication_flows/states/input",
          body: '{"input":{"account_recovery_code":"a b"}}',
        },
      ]);
      expect(s._context.createdFlowType).toEqual("account_recovery");
    });
  });

  describe("finishing", () => {
    it("exchanges the code with the verifier for login, signup and signupLogin", async () => {
      await authflow.finishLogin(finishedState(d, "login"));
      await authflow.finishSignup(finishedState(d, "signup"));
      await authflow.finishSignupLogin(finishedState(d, "signup_login"));
      expect(d.exchanges).toEqual([
        "code1/verifier1",
        "code1/verifier1",
        "code1/verifier1",
      ]);
      expect(d.calls.filter((c) => c === "exchange")).toHaveLength(3);
    });

    it("uses the reauthentication exchange for reauth", async () => {
      await authflow.finishReauth(finishedState(d, "reauth"));
      expect(d.calls).toEqual(["checkTokenFlowSupported", "exchangeReauth"]);
    });

    it("removes the anonymous key after the exchange of a promotion, and not when it fails", async () => {
      await authflow.finishPromote(finishedState(d, "promote"));
      expect(d.calls).toEqual([
        "checkTokenFlowSupported",
        "exchange",
        "didPromote",
      ]);
      d.calls = [];
      d.exchangeError = new OAuthError({ error: "invalid_grant" });
      await expect(
        authflow.finishPromote(finishedState(d, "promote"))
      ).rejects.toBeInstanceOf(OAuthError);
      expect(d.calls).toEqual(["checkTokenFlowSupported", "exchange"]);
    });

    it("fails the wrong finish method before any exchange", async () => {
      await expect(
        authflow.finishLogin(finishedState(d, "signup"))
      ).rejects.toBeInstanceOf(AuthgearError);
      expect(d.exchanges).toEqual([]);
    });
  });
});

it("an unknown flow type is named in the message", () => {
  const d = new FakeDelegate();
  const s = _decodeAuthflowState(JSON.parse(finishedBody()).result, {
    delegate: d,
    createdFlowType: "future_flow",
    codeVerifier: "v",
  });
  expect(
    message(() =>
      _validateAuthflowFinish(s, "login", "finishLogin()", "default")
    )
  ).toContain("an unknown flow");
});

describe("login link requests", () => {
  const link =
    "https://example.com/login_link?code=M6CGA4WV6M9XTXNWFYFHRQDWF6VFR7K4";
  const cases: [string, string, "inspectLoginLink" | "approveLoginLink"][] = [
    ["inspect", "/api/v1/login_link/inspect", "inspectLoginLink"],
    ["approve", "/api/v1/login_link/approve", "approveLoginLink"],
  ];

  for (const [name, path, method] of cases) {
    it(`${name} posts the code, without a flow check`, async () => {
      const d = new FakeDelegate();
      d.reply = () => ({});
      await new Authflow(d)[method](link);
      expect(d.requests).toEqual([
        { path, body: '{"code":"M6CGA4WV6M9XTXNWFYFHRQDWF6VFR7K4"}' },
      ]);
      expect(d.calls).not.toContain("checkTokenFlowSupported");
    });

    it(`${name} rejects a link without a code, sending nothing`, async () => {
      const d = new FakeDelegate();
      const authflow = new Authflow(d);
      await expect(
        authflow[method]("https://example.com/login_link")
      ).rejects.toBeInstanceOf(AuthflowInvalidLinkError);
      await expect(authflow[method]("not a url")).rejects.toBeInstanceOf(
        AuthflowInvalidLinkError
      );
      expect(d.requests).toEqual([]);
    });
  }
});
