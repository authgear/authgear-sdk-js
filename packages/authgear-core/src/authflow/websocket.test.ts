/* global Buffer, beforeEach, afterEach, globalThis */
import { createHash } from "crypto";
import { createServer, type Server } from "http";
import { type AddressInfo, type Socket } from "net";
import { AuthgearError } from "../error";
import {
  _AUTHFLOW_WEBSOCKET_HANDSHAKE_TIMEOUT_MS,
  _WebSocketLoginLinkConnection,
} from "./websocket";

// A minimal WebSocket server: the upgrade handshake, and unmasked server frames.
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

function frame(opcode: number, payload: Buffer): Buffer {
  return Buffer.concat([Buffer.from([0x80 | opcode, payload.length]), payload]);
}

function text(socket: Socket, t: string): void {
  socket.write(frame(1, Buffer.from(t)));
}
function binary(socket: Socket, bytes: number[]): void {
  socket.write(frame(2, Buffer.from(bytes)));
}
function closeFrame(socket: Socket): void {
  socket.end(frame(8, Buffer.from([0x03, 0xe8])));
}

class TestServer {
  server: Server;
  sockets: Socket[] = [];
  clients: Socket[] = [];
  mode: "accept" | "reject" | "hang" = "accept";
  onClient?: (socket: Socket) => void;

  constructor() {
    this.server = createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    this.server.on("connection", (s) => this.sockets.push(s));
    this.server.on("upgrade", (req, socket: Socket) => {
      if (this.mode === "hang") {
        return;
      }
      if (this.mode === "reject") {
        socket.end("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
        return;
      }
      const key = req.headers["sec-websocket-key"]!;
      const accept = createHash("sha1")
        .update(key + GUID)
        .digest("base64");
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\n" +
          "Upgrade: websocket\r\nConnection: Upgrade\r\n" +
          "Sec-WebSocket-Accept: " +
          accept +
          "\r\n\r\n"
      );
      this.clients.push(socket);
      socket.on("data", () => {});
      socket.on("error", () => {});
      this.onClient?.(socket);
    });
  }

  async start(): Promise<string> {
    await new Promise<void>((resolve) => {
      this.server.listen(0, "127.0.0.1", resolve);
    });
    return (
      "ws://127.0.0.1:" + (this.server.address() as AddressInfo).port + "/"
    );
  }

  async stop(): Promise<void> {
    for (const s of this.sockets) {
      s.destroy();
    }
    await new Promise<void>((resolve) => {
      this.server.close(() => resolve());
    });
  }
}

describe("_WebSocketLoginLinkConnection", () => {
  let server: TestServer;
  let url: string;
  beforeEach(async () => {
    server = new TestServer();
    url = await server.start();
  });
  afterEach(async () => {
    await server.stop();
  });

  it("opens and receives texts in order", async () => {
    server.onClient = (s) => {
      text(s, "one");
      text(s, "two");
    };
    const c = new _WebSocketLoginLinkConnection(url);
    await c.open();
    expect(await c.receive(2000)).toEqual({ kind: "message", text: "one" });
    expect(await c.receive(2000)).toEqual({ kind: "message", text: "two" });
    c.close();
  });

  it("ignores a binary frame", async () => {
    server.onClient = (s) => {
      binary(s, [1, 2, 3]);
      text(s, "text");
    };
    const c = new _WebSocketLoginLinkConnection(url);
    await c.open();
    expect(await c.receive(2000)).toEqual({ kind: "message", text: "text" });
    c.close();
  });

  it("delivers buffered messages before lost, and keeps returning lost", async () => {
    server.onClient = (s) => {
      text(s, "last");
      closeFrame(s);
    };
    const c = new _WebSocketLoginLinkConnection(url);
    await c.open();
    expect(await c.receive(2000)).toEqual({ kind: "message", text: "last" });
    expect(await c.receive(2000)).toEqual({ kind: "lost" });
    expect(await c.receive(2000)).toEqual({ kind: "lost" });
  });

  it("rejects open when the handshake is refused", async () => {
    server.mode = "reject";
    const c = new _WebSocketLoginLinkConnection(url);
    await expect(c.open()).rejects.toBeInstanceOf(AuthgearError);
    expect(await c.receive(100)).toEqual({ kind: "lost" });
  });

  it("bounds the handshake", async () => {
    server.mode = "hang";
    const c = new _WebSocketLoginLinkConnection(url, {
      handshakeTimeoutMs: 300,
    });
    const start = Date.now();
    await expect(c.open()).rejects.toBeInstanceOf(AuthgearError);
    expect(Date.now() - start).toBeLessThan(2000);
    c.close();
  });

  it("times out without losing a message", async () => {
    let client: Socket | undefined;
    server.onClient = (s) => {
      client = s;
    };
    const c = new _WebSocketLoginLinkConnection(url);
    await c.open();
    const start = Date.now();
    expect(await c.receive(100)).toEqual({ kind: "timeout" });
    expect(Date.now() - start).toBeGreaterThanOrEqual(90);
    text(client!, "late");
    expect(await c.receive(2000)).toEqual({ kind: "message", text: "late" });
    c.close();
  });

  it("ends a pending receive as lost on close, and close is repeatable", async () => {
    const c = new _WebSocketLoginLinkConnection(url);
    await c.open();
    const pending = c.receive(5000);
    c.close();
    expect(await pending).toEqual({ kind: "lost" });
    c.close();
  });

  it("rejects open with a clear error without a global WebSocket", async () => {
    const original = (globalThis as any).WebSocket;
    (globalThis as any).WebSocket = undefined;
    try {
      const c = new _WebSocketLoginLinkConnection(url);
      await expect(c.open()).rejects.toThrow(
        "WebSocket is not available in this environment."
      );
    } finally {
      (globalThis as any).WebSocket = original;
    }
  });

  it("has a 10 second handshake timeout", () => {
    expect(_AUTHFLOW_WEBSOCKET_HANDSHAKE_TIMEOUT_MS).toEqual(10000);
  });
});
