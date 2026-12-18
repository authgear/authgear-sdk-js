import { AuthflowInvalidLinkError, AuthgearError } from "../error";
import { type UserInfo } from "../types";
import { type _AuthflowDelegate } from "./delegate";
import { _decodeAuthflowState } from "./decoder";
import { _authflowLinkCode } from "./link";
import {
  AUTHFLOW_CREATE_PATH,
  AUTHFLOW_INPUT_PATH,
  AUTHFLOW_LOGIN_LINK_APPROVE_PATH,
  AUTHFLOW_LOGIN_LINK_INSPECT_PATH,
  _authflowLoginLinkCodeBody,
  _authflowAccountRecoveryUrlQuery,
  _authflowAuthorizationBody,
  _authflowCreateBody,
  _authflowInputBody,
} from "./requests";
import { _parseSerializedAuthflowState } from "./serialization";
import {
  AuthflowFinishedState,
  type AuthflowState,
  _authflowFinishFunction,
} from "./state";
import { type AuthflowType } from "./types";

/**
 * @public
 */
export interface AuthflowOptions {
  /**
   * The name of the flow in `authentication_flow` of `authgear.yaml`.
   * @defaultValue "default"
   */
  name?: string;
  /** UI locale tags. */
  uiLocales?: string[];
}

/**
 * @public
 */
export interface AuthflowAuthorizationOptions extends AuthflowOptions {
  /**
   * Resource indicator (RFC 8707). Defaults to the `resource` given to `configure()`.
   */
  resource?: string;
  /**
   * Scopes of the API Resource given in `resource`. They are merged with the scopes required by the SDK,
   * and default to the `scopes` given to `configure()`.
   */
  scopes?: string[];
}

/**
 * Runs an Authentication Flow with your own UI instead of AuthUI, reached as `authflow` of a container.
 *
 * Start a flow with `login()`, `signup()`, `signupLogin()`, `reauth()`, `promote()` or `accountRecovery()`.
 * Each returns an {@link AuthflowState}, which tells what step the flow is on.
 * Pass the user's input to `AuthflowState.input()` to get the next state.
 * When the state is an {@link AuthflowFinishedState}, pass it to the finish method of the flow, such as
 * `finishLogin()`, to sign the user in.
 *
 * The flow needs a server that supports the Pushed Authorization Request endpoint (`/oauth2/par`),
 * and an OAuth client that is first-party. Like every other call, it sends its requests with the `fetch` given
 * to `configure()`. The SDK sends and stores no cookie of the flow. In a browser, the origin of the page must be
 * allowed by the CORS settings of the project (`http.allowed_origins`).
 *
 * @public
 */
export class Authflow {
  private delegate: _AuthflowDelegate;

  /**
   * @internal
   */
  constructor(delegate: _AuthflowDelegate) {
    this.delegate = delegate;
  }

  /**
   * Starts a login flow, the counterpart of `authenticate()`.
   */
  async login(options?: AuthflowAuthorizationOptions): Promise<AuthflowState> {
    return this.start("login", options);
  }

  /**
   * Starts a signup flow. See {@link Authflow.login} for the options.
   */
  async signup(options?: AuthflowAuthorizationOptions): Promise<AuthflowState> {
    return this.start("signup", options);
  }

  /**
   * Starts a flow that lets the user sign up or log in. The `type` of its states becomes `login` or `signup`
   * as it runs. See {@link Authflow.login} for the options.
   */
  async signupLogin(
    options?: AuthflowAuthorizationOptions
  ): Promise<AuthflowState> {
    return this.start("signup_login", options);
  }

  /**
   * Starts a reauthentication flow, the counterpart of `reauthenticate()`.
   * Call `refreshIDToken()` first: the flow needs the ID token of the user, and fails without one.
   * It does not check `canReauthenticate()`. See {@link Authflow.login} for the options.
   */
  async reauth(options?: AuthflowAuthorizationOptions): Promise<AuthflowState> {
    return this.start("reauth", options);
  }

  /**
   * Starts a flow that promotes the anonymous user of this device, the counterpart of `promoteAnonymousUser()`.
   * It fails when this device has no anonymous user. See {@link Authflow.login} for the options.
   */
  async promote(
    options?: AuthflowAuthorizationOptions
  ): Promise<AuthflowState> {
    return this.start("promote", options);
  }

  /**
   * Starts an account recovery flow, for a user who forgot the password.
   * It has no finish method: the flow is complete when the state is an {@link AuthflowFinishedState}.
   */
  async accountRecovery(options?: AuthflowOptions): Promise<AuthflowState> {
    const clientID = this.requireClientID();
    const result = await this.delegate.authflowRequest(
      AUTHFLOW_CREATE_PATH,
      _authflowCreateBody("account_recovery", options?.name ?? "default", {
        urlQuery: _authflowAccountRecoveryUrlQuery(
          clientID,
          options?.uiLocales
        ),
      })
    );
    return _decodeAuthflowState(result, {
      delegate: this.delegate,
      createdFlowType: "account_recovery",
    });
  }

  /**
   * Continues the account recovery flow that sent a link, and returns the state after the code of the link is
   * verified. `link` is the URL the email or SMS links to.
   * It rejects with {@link AuthflowInvalidLinkError} when the link has no `code`.
   */
  async accountRecoveryWithLink(link: string): Promise<AuthflowState> {
    const code = _authflowLinkCode(link);
    if (code === undefined) {
      throw new AuthflowInvalidLinkError("The link cannot be used.");
    }
    const result = await this.delegate.authflowRequest(
      AUTHFLOW_INPUT_PATH,
      _authflowInputBody(undefined, { account_recovery_code: code })
    );
    return _decodeAuthflowState(result, {
      delegate: this.delegate,
      createdFlowType: "account_recovery",
    });
  }

  /**
   * Signs the user in with the code of a finished login flow.
   * It saves the new session, replacing any current one, and the session state becomes `Authenticated`.
   * On React Native and Capacitor, biometric login is disabled.
   *
   * It rejects with an `AuthgearError` when the state was not started, or restored, by `login()`,
   * or by another container. The code can be used once.
   */
  async finishLogin(state: AuthflowFinishedState): Promise<UserInfo> {
    return this.finish(state, "login", "finishLogin()");
  }

  /**
   * As {@link Authflow.finishLogin}, for a flow started by `signup()`.
   */
  async finishSignup(state: AuthflowFinishedState): Promise<UserInfo> {
    return this.finish(state, "signup", "finishSignup()");
  }

  /**
   * As {@link Authflow.finishLogin}, for a flow started by `signupLogin()`.
   */
  async finishSignupLogin(state: AuthflowFinishedState): Promise<UserInfo> {
    return this.finish(state, "signup_login", "finishSignupLogin()");
  }

  /**
   * As {@link Authflow.finishLogin}, for a flow started by `promote()`.
   * On React Native, the anonymous user's key is removed from the device.
   */
  async finishPromote(state: AuthflowFinishedState): Promise<UserInfo> {
    return this.finish(state, "promote", "finishPromote()");
  }

  /**
   * Finishes a flow started by `reauth()`. It replaces the ID token, which then has a new `auth_time`.
   * Nothing else changes, and the container's delegate is not notified, as `reauthenticate()` does.
   */
  async finishReauth(state: AuthflowFinishedState): Promise<UserInfo> {
    return this.finish(state, "reauth", "finishReauth()");
  }

  /**
   * Resumes a flow saved with `AuthflowState.serialize()`, such as after the app was ended.
   * It makes no request.
   *
   * It throws {@link AuthflowInvalidSerializedStateError} when the string cannot be read,
   * for example one saved by an older SDK: start a new flow.
   * It throws an `AuthgearError` when the string was saved by another container.
   */
  restore(serialized: string): AuthflowState {
    const saved = _parseSerializedAuthflowState(serialized);
    if (saved.containerName !== this.delegate.name) {
      throw new AuthgearError(
        'This state was saved by the Authgear container named "' +
          saved.containerName +
          '". Restore it with that container, not "' +
          this.delegate.name +
          '".'
      );
    }
    return _decodeAuthflowState(saved.result, {
      delegate: this.delegate,
      createdFlowType: saved.createdFlowType,
      codeVerifier: saved.codeVerifier,
    });
  }

  /**
   * Tells the server the login link was opened, as the page of the link does before it asks the user to approve.
   * It rejects with {@link AuthflowInvalidLinkError} when the link has no `code`,
   * and with a `ServerError` when the server rejects the code.
   */
  async inspectLoginLink(link: string): Promise<void> {
    await this.sendLoginLinkCode(AUTHFLOW_LOGIN_LINK_INSPECT_PATH, link);
  }

  /**
   * Approves the login link, so that the device waiting for it can continue.
   * It rejects like `inspectLoginLink()`.
   */
  async approveLoginLink(link: string): Promise<void> {
    await this.sendLoginLinkCode(AUTHFLOW_LOGIN_LINK_APPROVE_PATH, link);
  }

  private async sendLoginLinkCode(path: string, link: string): Promise<void> {
    const code = _authflowLinkCode(link);
    if (code === undefined) {
      throw new AuthflowInvalidLinkError("The link cannot be used.");
    }
    await this.delegate.authflowRequest(path, _authflowLoginLinkCodeBody(code));
  }

  private requireClientID(): string {
    const clientID = this.delegate.clientID;
    if (clientID == null) {
      throw new AuthgearError("missing client ID");
    }
    return clientID;
  }

  private async start(
    flowType: AuthflowType,
    options: AuthflowAuthorizationOptions | undefined
  ): Promise<AuthflowState> {
    const delegate = this.delegate;
    delegate.checkTokenFlowSupported();
    const clientID = this.requireClientID();
    let idTokenHint: string | undefined;
    if (flowType === "reauth") {
      // The app calls refreshIDToken() first, which it needs anyway to read canReauthenticate().
      idTokenHint = delegate.idTokenHint;
      if (idTokenHint == null) {
        throw new AuthgearError(
          "reauth() needs an ID token. Call refreshIDToken() first."
        );
      }
    }
    let loginHint: string | undefined;
    if (flowType === "promote") {
      loginHint = await delegate.makeAnonymousPromotionLoginHint();
      if (loginHint == null) {
        throw new AuthgearError(
          "promote() needs an anonymous user on this device. Call authenticateAnonymously() first."
        );
      }
    }
    const verifier = await delegate.newCodeVerifier();
    const scopes = delegate.resolveScopes(options?.scopes);
    const body = _authflowAuthorizationBody({
      clientID,
      scope:
        flowType === "reauth"
          ? delegate.getReauthenticateScopes(scopes)
          : delegate.getAuthenticateScopes(scopes),
      codeChallenge: verifier.challenge,
      uiLocales: options?.uiLocales,
      resource: delegate.resolveResource(options?.resource),
      dpopJKT: await delegate.computeDPoPJKT(),
      idTokenHint,
      loginHint,
      platform: delegate.platform,
    });
    // A failure after this leaves the request_uri unused, and it expires in 60 seconds.
    const par = await delegate.pushedAuthorizationRequest(body);
    const result = await delegate.authflowRequest(
      AUTHFLOW_CREATE_PATH,
      _authflowCreateBody(flowType, options?.name ?? "default", {
        oauth: { requestUri: par.request_uri, clientID },
      })
    );
    return _decodeAuthflowState(result, {
      delegate,
      createdFlowType: flowType,
      codeVerifier: verifier.verifier,
    });
  }

  private async finish(
    state: AuthflowFinishedState,
    flowType: AuthflowType,
    methodName: string
  ): Promise<UserInfo> {
    const delegate = this.delegate;
    delegate.checkTokenFlowSupported();
    const { code, codeVerifier } = _validateAuthflowFinish(
      state,
      flowType,
      methodName,
      delegate.name
    );
    let userInfo: UserInfo;
    if (flowType === "reauth") {
      userInfo = await delegate.exchangeCodeForReauthentication(
        code,
        codeVerifier
      );
    } else {
      userInfo = await delegate.exchangeCode(code, codeVerifier);
    }
    if (flowType === "promote") {
      await delegate.didPromote();
    }
    return userInfo;
  }
}

const START_FUNCTIONS: Record<string, string> = {
  login: "login()",
  signup: "signup()",
  signup_login: "signupLogin()",
  reauth: "reauth()",
  promote: "promote()",
  account_recovery: "accountRecovery()",
};

/**
 * Checks that a state is finished by the method of the flow it was started by, on the container that holds it.
 * These mistakes are the app's, and the messages say how to fix them.
 *
 * @internal
 */
export function _validateAuthflowFinish(
  state: unknown,
  flowType: AuthflowType,
  methodName: string,
  containerName: string
): { code: string; codeVerifier: string } {
  if (!(state instanceof AuthflowFinishedState)) {
    throw new AuthgearError(
      methodName +
        " needs the state that isFinished. Keep calling input() until state.isFinished is true."
    );
  }
  const context = state._context;
  if (context.createdFlowType !== flowType) {
    const start = START_FUNCTIONS[context.createdFlowType] ?? "an unknown flow";
    const finish = _authflowFinishFunction(context.createdFlowType);
    if (finish === undefined) {
      throw new AuthgearError(
        methodName +
          " was called with a state from " +
          start +
          ", which has no finish method. The flow is complete when isFinished is true."
      );
    }
    throw new AuthgearError(
      methodName +
        " was called with a state from " +
        start +
        ". Use " +
        finish +
        " for this state."
    );
  }
  if (context.delegate.name !== containerName) {
    throw new AuthgearError(
      'This state belongs to the Authgear container named "' +
        context.delegate.name +
        '", but ' +
        methodName +
        ' was called on "' +
        containerName +
        '". Finish it with the container that created or restored it.'
    );
  }
  if (state._code === undefined || context.codeVerifier === undefined) {
    throw new AuthgearError("The state has no code or code verifier.");
  }
  return { code: state._code, codeVerifier: context.codeVerifier };
}
