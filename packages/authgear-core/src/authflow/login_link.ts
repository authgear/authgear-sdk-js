import { AuthgearError, CancelError } from "../error";
import { type AuthflowLoginLinkState, type AuthflowState } from "./state";

/**
 * @internal
 */
export type _ReceiveResult =
  | { kind: "message"; text: string }
  // Nothing arrived in the time given.
  | { kind: "timeout" }
  // An open connection was lost or closed.
  | { kind: "lost" };

/**
 * @internal
 */
export interface _AuthflowLoginLinkConnection {
  /** Resolves once the server accepted the connection. Rejects when it cannot be opened. */
  open(): Promise<void>;
  receive(timeoutMs: number): Promise<_ReceiveResult>;
  close(): void;
}

/**
 * @internal
 */
export interface _AuthflowLoginLinkEnvironment {
  connect(url: string): _AuthflowLoginLinkConnection;
  refresh(state: AuthflowState): Promise<AuthflowState>;
  check(state: AuthflowState): Promise<AuthflowState>;
  sleep(ms: number): Promise<void>;
}

export const _AUTHFLOW_LOGIN_LINK_RECONNECT_DELAY_MS = 1000;
// A JS WebSocket cannot ping, so a connection that dies silently is covered by retrieving the state again.
export const _AUTHFLOW_LOGIN_LINK_POLL_INTERVAL_MS = 30000;

/**
 * True when the state is a login link step that can be checked now.
 *
 * @internal
 */
export function _authflowCanCheck(state: AuthflowState): boolean {
  const data = state.action.data;
  return data.type === "verify_oob_otp_data" && data.canCheck;
}

/**
 * @internal
 */
export function _isAuthflowRefreshEvent(text: string): boolean {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e: unknown) {
    if (e instanceof SyntaxError) {
      return false;
    }
    throw e;
  }
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    (value as Record<string, unknown>)["kind"] === "refresh"
  );
}

/**
 * Settles as `promise` does, or rejects with `CancelError` when `signal` aborts first.
 * Both outcomes of `promise` are handled, so what an abandoned step later fails with is never unhandled.
 *
 * @internal
 */
export async function _raceAbort<T>(
  signal: AbortSignal | undefined,
  promise: Promise<T>
): Promise<T> {
  if (signal == null) {
    return promise;
  }
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      promise.then(
        () => {},
        () => {}
      );
      reject(new CancelError("The wait was cancelled."));
      return;
    }
    const onAbort = () => {
      reject(new CancelError("The wait was cancelled."));
    };
    signal.addEventListener("abort", onAbort);
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      }
    );
  });
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) {
    throw new CancelError("The wait was cancelled.");
  }
}

// What one connection ended with: the state once it can be checked, or the latest state when the connection was lost.
interface Listened {
  state: AuthflowState;
  approved: boolean;
}

async function listen(
  connection: _AuthflowLoginLinkConnection,
  environment: _AuthflowLoginLinkEnvironment,
  signal: AbortSignal | undefined,
  from: AuthflowState
): Promise<Listened> {
  await _raceAbort(signal, connection.open());
  // Retrieved after the connection is open, so an approval made before is not missed.
  let current = await _raceAbort(signal, environment.refresh(from));
  while (!_authflowCanCheck(current)) {
    const r = await _raceAbort(
      signal,
      connection.receive(_AUTHFLOW_LOGIN_LINK_POLL_INTERVAL_MS)
    );
    if (r.kind === "lost") {
      return { state: current, approved: false };
    }
    // Any other message is ignored. It restarts the wait for the next poll, which is harmless: the server sends only refresh.
    if (r.kind === "message" && !_isAuthflowRefreshEvent(r.text)) {
      continue;
    }
    current = await _raceAbort(signal, environment.refresh(current));
  }
  return { state: current, approved: true };
}

/**
 * Waits until the login link can be checked, then checks it and returns the next state.
 *
 * @internal
 */
export async function _awaitLoginLinkApproval(
  state: AuthflowLoginLinkState,
  environment: _AuthflowLoginLinkEnvironment,
  signal: AbortSignal | undefined
): Promise<AuthflowState> {
  const url = state.data.websocketUrl;
  if (url == null) {
    throw new AuthgearError("a login link state has no websocket URL");
  }
  // Kept across connections, so a lost connection does not reset it.
  let latest: AuthflowState = state;
  let listened: Listened;
  for (;;) {
    throwIfAborted(signal);
    const connection = environment.connect(url);
    try {
      listened = await listen(connection, environment, signal, latest);
    } finally {
      connection.close();
    }
    if (listened.approved) {
      break;
    }
    latest = listened.state;
    throwIfAborted(signal);
    await _raceAbort(
      signal,
      environment.sleep(_AUTHFLOW_LOGIN_LINK_RECONNECT_DELAY_MS)
    );
  }

  // A cancel that arrived after the approval is seen here, and the check is never sent.
  throwIfAborted(signal);
  // Neither raced nor retried: once sent, the flow has moved on.
  return environment.check(listened.state);
}
