import { type _AuthflowStateContext } from "./context";
import {
  type AuthflowAction,
  type AuthflowJSONObject,
  type AuthflowType,
  type AuthflowVerifyOobOtpData,
} from "./types";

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
}
