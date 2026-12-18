import { type UserInfo } from "../types";

/**
 * What `Authflow` and an `AuthflowState` use of the container, so a test can fake it. The containers implement it,
 * through `_ContainerAuthflowDelegate`.
 *
 * @internal
 */
export interface _AuthflowDelegate {
  /** The container name. */
  readonly name: string;
  readonly clientID: string | undefined;
  readonly idTokenHint: string | undefined;
  /** x_platform of the PAR request: "ios", "android", or undefined on web. */
  readonly platform: string | undefined;
  resolveResource(resource: string | undefined): string | undefined;
  resolveScopes(scopes: string[] | undefined): string[] | undefined;
  /** The scopes of login, signup, signupLogin and promote. */
  getAuthenticateScopes(additionalScopes: string[] | undefined): string[];
  getReauthenticateScopes(additionalScopes: string[] | undefined): string[];
  /** Throws AuthgearError when this container cannot run a flow that issues tokens. */
  checkTokenFlowSupported(): void;
  newCodeVerifier(): Promise<{ verifier: string; challenge: string }>;
  /** Null when DPoP is off. */
  computeDPoPJKT(): Promise<string | null>;
  /** The login hint that proves the anonymous user of this device; undefined when there is none. */
  makeAnonymousPromotionLoginHint(): Promise<string | undefined>;
  pushedAuthorizationRequest(body: string): Promise<{ request_uri: string }>;
  /** POSTs `body` to `path` of the Authentication Flow API and returns the `result` of the response. */
  authflowRequest(path: string, body: string): Promise<unknown>;
  /** Exchanges the code of a finished flow, and saves the session. */
  exchangeCode(code: string, codeVerifier: string): Promise<UserInfo>;
  /** Exchanges the code of a finished reauth flow, and replaces the in-memory ID token. */
  exchangeCodeForReauthentication(
    code: string,
    codeVerifier: string
  ): Promise<UserInfo>;
  /** After a successful finishPromote: removes the anonymous key of this device. */
  didPromote(): Promise<void>;
}
