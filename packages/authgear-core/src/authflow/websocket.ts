/* global setTimeout, clearTimeout */
import { AuthgearError } from "../error";
import {
  type _AuthflowLoginLinkConnection,
  type _ReceiveResult,
} from "./login_link";

export const _AUTHFLOW_WEBSOCKET_HANDSHAKE_TIMEOUT_MS = 10000;

/**
 * The websocket of a login link, on the global `WebSocket` of browsers, React Native and the Capacitor web view.
 * It sends no cookie, no DPoP proof and none of the headers of the `fetch` given to `configure()`:
 * `websocket_url` carries what the server needs. It carries no token.
 *
 * @internal
 */
export class _WebSocketLoginLinkConnection
  implements _AuthflowLoginLinkConnection
{
  private readonly url: string;
  private readonly WebSocketConstructor?: typeof WebSocket;
  private readonly handshakeTimeoutMs: number;

  private socket?: WebSocket;
  private lost = false;
  private queue: string[] = [];
  // Wakes the pending receive(), if any.
  private wake?: () => void;

  constructor(
    url: string,
    options?: { WebSocket?: typeof WebSocket; handshakeTimeoutMs?: number }
  ) {
    this.url = url;
    this.WebSocketConstructor = options?.WebSocket;
    this.handshakeTimeoutMs =
      options?.handshakeTimeoutMs ?? _AUTHFLOW_WEBSOCKET_HANDSHAKE_TIMEOUT_MS;
  }

  async open(): Promise<void> {
    // Read now, not when the module loads: the global may not exist in a test or an old runtime.
    const Ctor =
      this.WebSocketConstructor ??
      (typeof WebSocket === "undefined" ? undefined : WebSocket);
    if (Ctor == null) {
      throw new AuthgearError(
        "WebSocket is not available in this environment."
      );
    }
    return new Promise<void>((resolve, reject) => {
      let opened = false;
      let settled = false;
      const handshake: { timer?: ReturnType<typeof setTimeout> } = {};
      const fail = (underlying?: unknown) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(handshake.timer);
        this.markLost();
        const err = new AuthgearError(
          "The websocket of the login link cannot be opened."
        );
        err.underlyingError = underlying;
        reject(err);
      };
      handshake.timer = setTimeout(() => {
        fail();
        this.socket?.close();
      }, this.handshakeTimeoutMs);

      const socket = new Ctor(this.url);
      this.socket = socket;
      socket.onopen = () => {
        if (settled) {
          return;
        }
        opened = true;
        settled = true;
        clearTimeout(handshake.timer);
        resolve();
      };
      socket.onmessage = (event: MessageEvent) => {
        // The server sends only text.
        if (typeof event.data === "string") {
          this.queue.push(event.data);
          this.notify();
        }
      };
      const onEnd = (event: unknown) => {
        if (!opened) {
          fail(event);
          return;
        }
        this.markLost();
      };
      socket.onerror = onEnd;
      socket.onclose = onEnd;
    });
  }

  async receive(timeoutMs: number): Promise<_ReceiveResult> {
    for (;;) {
      const text = this.queue.shift();
      if (text !== undefined) {
        return { kind: "message", text };
      }
      if (this.lost) {
        return { kind: "lost" };
      }
      // A message that arrives as the time runs out is returned by the next turn of the loop.
      if (await this.waitForChange(timeoutMs)) {
        if (this.queue.length === 0 && !this.isLost()) {
          return { kind: "timeout" };
        }
      }
    }
  }

  // Resolves true when the time ran out, false when a message arrived or the connection was lost.
  private async waitForChange(timeoutMs: number): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.wake = undefined;
        resolve(true);
      }, timeoutMs);
      this.wake = () => {
        clearTimeout(timer);
        this.wake = undefined;
        resolve(false);
      };
    });
  }

  private isLost(): boolean {
    return this.lost;
  }

  close(): void {
    this.markLost();
    const socket = this.socket;
    if (socket != null) {
      socket.close();
    }
  }

  private markLost(): void {
    this.lost = true;
    this.notify();
  }

  private notify(): void {
    const wake = this.wake;
    if (wake != null) {
      wake();
    }
  }
}
