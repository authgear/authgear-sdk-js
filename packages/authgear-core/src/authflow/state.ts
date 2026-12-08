/* global setTimeout */
import { AuthgearError } from "../error";
import { type _AuthflowStateContext } from "./context";
import { _decodeAuthflowState } from "./decoder";
import { type AuthflowInput } from "./input";
import { _awaitLoginLinkApproval } from "./login_link";
import { _WebSocketLoginLinkConnection } from "./websocket";
import {
  AUTHFLOW_INPUT_PATH,
  AUTHFLOW_RETRIEVE_PATH,
  _authflowInputBody,
  _authflowStateTokenBody,
} from "./requests";
import { _serializeAuthflowState } from "./serialization";
import {
  type AuthflowAction,
  type AuthflowJSONObject,
  type AuthflowType,
  type AuthflowVerifyOobOtpData,
} from "./types";

const FINISH_FUNCTIONS: Record<string, string> = {
  login: "finishLogin()",
  signup: "finishSignup()",
  signup_login: "finishSignupLogin()",
  reauth: "finishReauth()",
  promote: "finishPromote()",
};

/**
 * The method that finishes a flow created as `createdFlowType`, such as `"finishLogin()"`.
 * Undefined for account recovery, which has no finish method.
 *
 * @internal
 */
export function _authflowFinishFunction(
  createdFlowType: AuthflowType
): string | undefined {
  return Object.prototype.hasOwnProperty.call(FINISH_FUNCTIONS, createdFlowType)
    ? FINISH_FUNCTIONS[createdFlowType]
    : undefined;
}

/**
 * @internal
 */
export interface _AuthflowStateFields {
  stateToken: string;
  type: AuthflowType;
  name: string;
  action: AuthflowAction;
  rawResult: AuthflowJSONObject;
  context: _AuthflowStateContext;
}

/**
 * A step of an Authentication Flow. It never changes; each call that passes input returns a new state.
 *
 * @public
 */
export class AuthflowState {
  readonly stateToken: string;
  readonly type: AuthflowType;
  readonly name: string;
  readonly action: AuthflowAction;

  /**
   * @internal
   */
  readonly _rawResult: AuthflowJSONObject;

  /**
   * @internal
   */
  readonly _context: _AuthflowStateContext;

  /**
   * @internal
   */
  constructor(fields: _AuthflowStateFields) {
    this.stateToken = fields.stateToken;
    this.type = fields.type;
    this.name = fields.name;
    this.action = fields.action;
    this._rawResult = fields.rawResult;
    this._context = fields.context;
  }

  /**
   * True when `action.type` is `"finished"`.
   */
  get isFinished(): boolean {
    return this.action.type === "finished";
  }

  /**
   * Passes `input` to the step, and returns the next state.
   * This state does not change, so passing input to an earlier state takes another branch.
   *
   * It rejects with a `ServerError` when the server rejects the input; this state stays usable.
   */
  async input(input: AuthflowInput): Promise<AuthflowState> {
    return this.run(
      AUTHFLOW_INPUT_PATH,
      _authflowInputBody(this.stateToken, input)
    );
  }

  /**
   * Passes several inputs at once, and returns the state after the last.
   */
  async batchInput(inputs: AuthflowInput[]): Promise<AuthflowState> {
    return this.run(
      AUTHFLOW_INPUT_PATH,
      _authflowInputBody(this.stateToken, undefined, inputs)
    );
  }

  /**
   * Retrieves this state again.
   */
  async refresh(): Promise<AuthflowState> {
    return this.run(
      AUTHFLOW_RETRIEVE_PATH,
      _authflowStateTokenBody(this.stateToken)
    );
  }

  /**
   * The state as a string to keep, so that `authflow.restore()` can rebuild it,
   * for example after the operating system ended the app.
   * It holds the PKCE code verifier: keep it with the app's own saved state, such as `sessionStorage` on web,
   * and never log it or send it.
   */
  serialize(): string {
    return _serializeAuthflowState(
      this._rawResult,
      this._context.delegate.name,
      this._context.createdFlowType,
      this._context.codeVerifier
    );
  }

  private async run(path: string, body: string): Promise<AuthflowState> {
    if (this.isFinished) {
      const finish = _authflowFinishFunction(this._context.createdFlowType);
      throw new AuthgearError(
        finish === undefined
          ? "The flow has finished."
          : "The flow has finished. Pass the state to " + finish + "."
      );
    }
    const result = await this._context.delegate.authflowRequest(path, body);
    return _decodeAuthflowState(result, this._context);
  }
}

/**
 * @public
 */
export interface AuthflowWaitOptions {
  /**
   * Aborting it stops the wait: the promise rejects with `CancelError`, the connection is closed, and no input is passed.
   * It does nothing once the check was sent.
   */
  signal?: AbortSignal;
}

/**
 * The state of a login link step. Only this state can wait for the link to be approved.
 *
 * @public
 */
export class AuthflowLoginLinkState extends AuthflowState {
  readonly data: AuthflowVerifyOobOtpData;

  /**
   * @internal
   */
  constructor(fields: _AuthflowStateFields, data: AuthflowVerifyOobOtpData) {
    super(fields);
    this.data = data;
  }

  /**
   * Waits until the user opens the login link, then passes `{ check: true }` and returns the next state.
   *
   * It connects a websocket, retrieves the state again after it is open and on every refresh message,
   * and reconnects when an open connection is lost. A browser WebSocket cannot ping, so it also retrieves the state
   * every 30 seconds. It rejects with `AuthgearError` when the connection cannot be opened, and with the error of a
   * failed request, such as a `ServerError` for an expired flow. Call it again to keep waiting.
   *
   * The websocket sends no cookie and none of the headers of the `fetch` given to `configure()`;
   * in a browser the server checks the `Origin` of the page.
   */
  async waitForLoginLinkApproval(
    options?: AuthflowWaitOptions
  ): Promise<AuthflowState> {
    return _awaitLoginLinkApproval(
      this,
      {
        connect: (url) => new _WebSocketLoginLinkConnection(url),
        refresh: async (s) => s.refresh(),
        check: async (s) => s.input({ check: true }),
        sleep: async (ms) =>
          new Promise<void>((resolve) => {
            setTimeout(resolve, ms);
          }),
      },
      options?.signal
    );
  }
}

/**
 * The state of a flow that finished. It accepts no further input.
 * Pass it to the finish method of the flow, if the flow has one:
 * an account recovery flow issues no code, so it has none.
 *
 * @public
 */
export class AuthflowFinishedState extends AuthflowState {
  /**
   * A secret: never log it. Absent for an account recovery flow.
   *
   * @internal
   */
  readonly _code?: string;

  /**
   * @internal
   */
  constructor(fields: _AuthflowStateFields, code: string | undefined) {
    super(fields);
    this._code = code;
  }

  /**
   * Always true. Its type is `true`, which is what lets TypeScript tell this class from `AuthflowState`,
   * so that `if (state instanceof AuthflowFinishedState) {...} else {...}` narrows both branches.
   */
  // eslint-disable-next-line class-methods-use-this
  override get isFinished(): true {
    return true;
  }
}
