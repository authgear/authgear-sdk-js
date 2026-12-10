/* global jest, process, setTimeout */
import { AuthgearError, CancelError, ServerError } from "../error";
import { _decodeAuthflowResult, _decodeAuthflowState } from "./decoder";
import {
  _AUTHFLOW_LOGIN_LINK_POLL_INTERVAL_MS,
  _AUTHFLOW_LOGIN_LINK_RECONNECT_DELAY_MS,
  _authflowCanCheck,
  _awaitLoginLinkApproval,
  _isAuthflowRefreshEvent,
  type _AuthflowLoginLinkConnection,
  type _AuthflowLoginLinkEnvironment,
  type _ReceiveResult,
} from "./login_link";
import { AuthflowLoginLinkState, type AuthflowState } from "./state";
import { FakeDelegate } from "./test_support";

const URL = "ws://localhost:3000/ws?channel=abc";

function linkState(canCheck: boolean): AuthflowState {
  const body = {
    result: {
      state_token: "token1",
      type: "login",
      name: "default",
      action: {
        type: "authenticate",
        authentication: "primary_oob_otp_email",
        data: {
          type: "verify_oob_otp_data",
          channel: "email",
          otp_form: "link",
          websocket_url: URL,
          masked_claim_value: "u***@example.com",
          code_length: 6,
          can_resend_at: "2026-12-08T03:04:05Z",
          can_check: canCheck,
          failed_attempt_rate_limit_exceeded: false,
          delivery_status: "",
        },
      },
    },
  };
  return _decodeAuthflowState(_decodeAuthflowResult(body), {
    delegate: new FakeDelegate(),
    createdFlowType: "login",
    codeVerifier: "v",
  });
}

const refreshMessage: _ReceiveResult = {
  kind: "message",
  text: '{"kind":"refresh"}',
};

class FakeConnection implements _AuthflowLoginLinkConnection {
  closed = false;
  receiveTimeouts: number[] = [];
  openError?: Error;
  script: (() => Promise<_ReceiveResult>)[];
  constructor(script: (() => Promise<_ReceiveResult>)[]) {
    this.script = script;
  }

  async open(): Promise<void> {
    if (this.openError != null) {
      throw this.openError;
    }
  }

  async receive(timeoutMs: number): Promise<_ReceiveResult> {
    this.receiveTimeouts.push(timeoutMs);
    const next = this.script.shift();
    if (next == null) {
      // Stays pending until the connection is closed.
      return new Promise<_ReceiveResult>((resolve) => {
        this.onClose = () => resolve({ kind: "lost" });
      });
    }
    return next();
  }

  onClose?: () => void;
  close(): void {
    this.closed = true;
    this.onClose?.();
  }
}

const result = (r: _ReceiveResult) => async () => r;

class Harness implements _AuthflowLoginLinkEnvironment {
  connections: FakeConnection[] = [];
  urls: string[] = [];
  sleeps: number[] = [];
  refreshes = 0;
  checks = 0;
  refreshResults: (() => Promise<AuthflowState>)[] = [];
  checkResult?: () => Promise<AuthflowState>;
  sleepPending = false;

  scripts: FakeConnection[];
  constructor(scripts: FakeConnection[]) {
    this.scripts = scripts;
  }

  connect(url: string): _AuthflowLoginLinkConnection {
    this.urls.push(url);
    const c = this.scripts.shift();
    if (c == null) {
      throw new Error("unexpected connect");
    }
    this.connections.push(c);
    return c;
  }

  async refresh(): Promise<AuthflowState> {
    ++this.refreshes;
    const r = this.refreshResults.shift();
    if (r == null) {
      throw new Error("unexpected refresh");
    }
    return r();
  }

  async check(): Promise<AuthflowState> {
    ++this.checks;
    return this.checkResult != null ? this.checkResult() : linkState(true);
  }

  async sleep(ms: number): Promise<void> {
    this.sleeps.push(ms);
    if (this.sleepPending) {
      await new Promise<void>(() => {});
    }
  }
}

const state = () => linkState(false) as AuthflowLoginLinkState;
const ok = (canCheck: boolean) => async () => linkState(canCheck);

describe("_awaitLoginLinkApproval", () => {
  it("checks at once when the first refresh is already approved", async () => {
    const c = new FakeConnection([]);
    const h = new Harness([c]);
    h.refreshResults = [ok(true)];
    await _awaitLoginLinkApproval(state(), h, undefined);
    expect(h.urls).toEqual([URL]);
    expect(h.checks).toEqual(1);
    expect(c.receiveTimeouts).toEqual([]);
    expect(c.closed).toEqual(true);
  });

  it("refreshes on a refresh message, then checks once", async () => {
    const c = new FakeConnection([result(refreshMessage)]);
    const h = new Harness([c]);
    h.refreshResults = [ok(false), ok(true)];
    await _awaitLoginLinkApproval(state(), h, undefined);
    expect(h.refreshes).toEqual(2);
    expect(h.checks).toEqual(1);
    expect(c.closed).toEqual(true);
  });

  it("ignores other messages", async () => {
    const c = new FakeConnection([
      result({ kind: "message", text: '{"kind":"other"}' }),
      result({ kind: "message", text: "not json" }),
      result(refreshMessage),
    ]);
    const h = new Harness([c]);
    h.refreshResults = [ok(false), ok(true)];
    await _awaitLoginLinkApproval(state(), h, undefined);
    expect(h.refreshes).toEqual(2);
  });

  it("keeps waiting when a refresh stays unapproved", async () => {
    const c = new FakeConnection([
      result(refreshMessage),
      result(refreshMessage),
    ]);
    const h = new Harness([c]);
    h.refreshResults = [ok(false), ok(false), ok(true)];
    await _awaitLoginLinkApproval(state(), h, undefined);
    expect(h.refreshes).toEqual(3);
    expect(h.checks).toEqual(1);
  });

  it("polls when nothing arrives, keeping the connection", async () => {
    const c = new FakeConnection([result({ kind: "timeout" })]);
    const h = new Harness([c]);
    h.refreshResults = [ok(false), ok(true)];
    await _awaitLoginLinkApproval(state(), h, undefined);
    expect(c.receiveTimeouts).toEqual([_AUTHFLOW_LOGIN_LINK_POLL_INTERVAL_MS]);
    expect(_AUTHFLOW_LOGIN_LINK_POLL_INTERVAL_MS).toEqual(30000);
    expect(h.urls.length).toEqual(1);
    expect(h.checks).toEqual(1);
  });

  it("reconnects after 1 s when an open connection is lost, every time", async () => {
    const c1 = new FakeConnection([result({ kind: "lost" })]);
    const c2 = new FakeConnection([result({ kind: "lost" })]);
    const c3 = new FakeConnection([]);
    const h = new Harness([c1, c2, c3]);
    h.refreshResults = [ok(false), ok(false), ok(true)];
    await _awaitLoginLinkApproval(state(), h, undefined);
    expect(h.urls).toEqual([URL, URL, URL]);
    expect(h.sleeps).toEqual([1000, 1000]);
    expect(_AUTHFLOW_LOGIN_LINK_RECONNECT_DELAY_MS).toEqual(1000);
    expect(c1.closed && c2.closed && c3.closed).toEqual(true);
  });

  it("fails when the connection cannot be opened", async () => {
    const c = new FakeConnection([]);
    c.openError = new AuthgearError("cannot open");
    const h = new Harness([c]);
    await expect(_awaitLoginLinkApproval(state(), h, undefined)).rejects.toBe(
      c.openError
    );
    expect(h.sleeps).toEqual([]);
    expect(h.urls.length).toEqual(1);
    expect(c.closed).toEqual(true);
  });

  it("fails with the error of a refresh, without retrying", async () => {
    for (const error of [
      new ServerError("expired", "NotFound", "InvalidFlow"),
      new TypeError("offline"),
    ]) {
      const c = new FakeConnection([]);
      const h = new Harness([c]);
      h.refreshResults = [
        async () => {
          throw error;
        },
      ];
      await expect(_awaitLoginLinkApproval(state(), h, undefined)).rejects.toBe(
        error
      );
      expect(h.urls.length).toEqual(1);
    }
  });

  it("fails when a refresh of the poll fails", async () => {
    const error = new TypeError("offline");
    const c = new FakeConnection([result({ kind: "timeout" })]);
    const h = new Harness([c]);
    h.refreshResults = [
      ok(false),
      async () => {
        throw error;
      },
    ];
    await expect(_awaitLoginLinkApproval(state(), h, undefined)).rejects.toBe(
      error
    );
  });

  it("does not retry a failed check", async () => {
    const error = new TypeError("offline");
    const c = new FakeConnection([]);
    const h = new Harness([c]);
    h.refreshResults = [ok(true)];
    h.checkResult = async () => {
      throw error;
    };
    await expect(_awaitLoginLinkApproval(state(), h, undefined)).rejects.toBe(
      error
    );
    expect(h.checks).toEqual(1);
  });

  it("is cancelled while receiving", async () => {
    const controller = new AbortController();
    const c = new FakeConnection([]);
    const h = new Harness([c]);
    h.refreshResults = [
      async () => {
        setTimeout(() => controller.abort(), 0);
        return linkState(false);
      },
    ];
    await expect(
      _awaitLoginLinkApproval(state(), h, controller.signal)
    ).rejects.toBeInstanceOf(CancelError);
    expect(h.checks).toEqual(0);
    expect(c.closed).toEqual(true);
  });

  it("is cancelled while sleeping", async () => {
    const controller = new AbortController();
    const c = new FakeConnection([result({ kind: "lost" })]);
    const h = new Harness([c]);
    h.sleepPending = true;
    h.refreshResults = [ok(false)];
    const p = _awaitLoginLinkApproval(state(), h, controller.signal);
    setTimeout(() => controller.abort(), 20);
    await expect(p).rejects.toBeInstanceOf(CancelError);
    expect(h.urls.length).toEqual(1);
  });

  it("does not connect when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const h = new Harness([]);
    await expect(
      _awaitLoginLinkApproval(state(), h, controller.signal)
    ).rejects.toBeInstanceOf(CancelError);
    expect(h.urls).toEqual([]);
  });

  it("returns the state of a check already sent when aborted meanwhile", async () => {
    const controller = new AbortController();
    const c = new FakeConnection([]);
    const h = new Harness([c]);
    h.refreshResults = [ok(true)];
    const next = linkState(true);
    h.checkResult = async () => {
      controller.abort();
      return next;
    };
    await expect(
      _awaitLoginLinkApproval(state(), h, controller.signal)
    ).resolves.toBe(next);
  });

  it("does not check when aborted after the approval", async () => {
    const controller = new AbortController();
    const c = new FakeConnection([]);
    const h = new Harness([c]);
    h.refreshResults = [
      async () => {
        controller.abort();
        return linkState(true);
      },
    ];
    await expect(
      _awaitLoginLinkApproval(state(), h, controller.signal)
    ).rejects.toBeInstanceOf(CancelError);
    expect(h.checks).toEqual(0);
  });

  it("reports no unhandled rejection for an abandoned step", async () => {
    const onUnhandled = jest.fn();
    process.on("unhandledRejection", onUnhandled);
    try {
      const controller = new AbortController();
      const c = new FakeConnection([]);
      const h = new Harness([c]);
      let fail: (e: Error) => void = () => {};
      h.refreshResults = [
        async () =>
          new Promise<AuthflowState>((_, reject) => {
            fail = reject;
            setTimeout(() => controller.abort(), 0);
          }),
      ];
      await expect(
        _awaitLoginLinkApproval(state(), h, controller.signal)
      ).rejects.toBeInstanceOf(CancelError);
      fail(new TypeError("late"));
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 20);
      });
      expect(onUnhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});

describe("_authflowCanCheck", () => {
  it("reads can_check of a verify step", () => {
    expect(_authflowCanCheck(linkState(true))).toEqual(true);
    expect(_authflowCanCheck(linkState(false))).toEqual(false);
  });
});

describe("_isAuthflowRefreshEvent", () => {
  it.each([
    ['{"kind":"refresh"}', true],
    ['{"kind":"other"}', false],
    ['{"kind":1}', false],
    ["[]", false],
    ['"refresh"', false],
    ["{}", false],
    ["null", false],
    ["refresh", false],
  ])("%s is %s", (text, expected) => {
    expect(_isAuthflowRefreshEvent(text)).toEqual(expected);
  });
});
