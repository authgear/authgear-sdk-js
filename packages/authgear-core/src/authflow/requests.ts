import URLSearchParams from "core-js-pure/features/url-search-params";
import { type AuthflowInput, _checkAuthflowInput } from "./input";
import { type AuthflowType } from "./types";

// The bodies of the requests of the Authentication Flow API and the PAR endpoint. They are built here, in pure
// functions, so that tests pin the exact bodies the server receives.

export const AUTHFLOW_CREATE_PATH = "/api/v1/authentication_flows";
export const AUTHFLOW_INPUT_PATH = "/api/v1/authentication_flows/states/input";
export const AUTHFLOW_RETRIEVE_PATH = "/api/v1/authentication_flows/states";
export const AUTHFLOW_LOGIN_LINK_INSPECT_PATH = "/api/v1/login_link/inspect";
export const AUTHFLOW_LOGIN_LINK_APPROVE_PATH = "/api/v1/login_link/approve";

/**
 * The form body of `POST /oauth2/par`. It has no `redirect_uri`, `response_mode` or `prompt`, which the server rejects.
 *
 * @internal
 */
export function _authflowAuthorizationBody(p: {
  clientID: string;
  scope: string[];
  codeChallenge: string;
  uiLocales?: string[];
  resource?: string;
  dpopJKT?: string | null;
  idTokenHint?: string;
  loginHint?: string;
  platform?: string;
}): string {
  const query = new URLSearchParams();
  query.append("client_id", p.clientID);
  query.append("response_type", "code");
  query.append("scope", p.scope.join(" "));
  query.append("code_challenge", p.codeChallenge);
  query.append("code_challenge_method", "S256");
  if (p.platform != null) {
    query.append("x_platform", p.platform);
  }
  if (p.uiLocales != null && p.uiLocales.length > 0) {
    query.append("ui_locales", p.uiLocales.join(" "));
  }
  if (p.resource != null) {
    query.append("resource", p.resource);
  }
  if (p.dpopJKT != null) {
    query.append("dpop_jkt", p.dpopJKT);
  }
  if (p.idTokenHint != null) {
    query.append("id_token_hint", p.idTokenHint);
  }
  if (p.loginHint != null) {
    query.append("login_hint", p.loginHint);
  }
  return query.toString();
}

/**
 * @internal
 */
export function _authflowCreateBody(
  type: AuthflowType,
  name: string,
  options: {
    oauth?: { requestUri: string; clientID: string };
    urlQuery?: string;
  }
): string {
  const body: Record<string, unknown> = { type, name };
  if (options.oauth != null) {
    // The server checks that client_id is the client that pushed the request.
    body["oauth"] = {
      request_uri: options.oauth.requestUri,
      client_id: options.oauth.clientID,
    };
  }
  if (options.urlQuery != null) {
    body["url_query"] = options.urlQuery;
  }
  return JSON.stringify(body);
}

/**
 * @internal
 */
export function _authflowAccountRecoveryUrlQuery(
  clientID: string,
  uiLocales?: string[]
): string {
  const query = new URLSearchParams();
  query.append("client_id", clientID);
  if (uiLocales != null && uiLocales.length > 0) {
    query.append("ui_locales", uiLocales.join(" "));
  }
  return query.toString();
}

/**
 * The body of an input request. The inputs are checked here, so a mistake fails before a request is sent.
 *
 * @internal
 */
export function _authflowInputBody(
  stateToken: string | undefined,
  input?: AuthflowInput,
  batchInput?: AuthflowInput[]
): string {
  const body: Record<string, unknown> = {};
  if (stateToken !== undefined) {
    body["state_token"] = stateToken;
  }
  if (input !== undefined) {
    body["input"] = _checkAuthflowInput(input);
  }
  if (batchInput !== undefined) {
    body["batch_input"] = batchInput.map((i) => _checkAuthflowInput(i));
  }
  return JSON.stringify(body);
}

/**
 * @internal
 */
export function _authflowStateTokenBody(stateToken: string): string {
  return JSON.stringify({ state_token: stateToken });
}

/**
 * @internal
 */
export function _authflowLoginLinkCodeBody(code: string): string {
  return JSON.stringify({ code });
}
