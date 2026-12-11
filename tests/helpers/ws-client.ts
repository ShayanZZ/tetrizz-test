/**
 * A real WebSocket client for the tests of the real server: it records every frame, can be waited
 * on, and lets a test choose the Origin header (the `ws` package). Players are spoken of by name;
 * see helpers/identity.ts.
 */
import { WebSocket } from "ws";
import { fromWire, helloFor, toWire } from "./identity";

export type Msg = Record<string, unknown> & { t: string };

export class Client {
  readonly frames: string[] = [];
  readonly messages: Msg[] = [];
  closed: { code: number; reason: string } | null = null;
  private wake: Array<() => void> = [];

  private constructor(readonly ws: WebSocket) {
    ws.on("message", (data: Buffer) => {
      const text = data.toString("utf8");
      this.frames.push(text);
      this.messages.push(JSON.parse(fromWire(text)) as Msg);
      this.notify();
    });
    ws.on("close", (code: number, reason: Buffer) => {
      this.closed = { code, reason: reason.toString() };
      this.notify();
    });
    ws.on("error", () => {});
  }

  /** Opens a socket; rejects with the HTTP status when the handshake is refused. */
  static open(
    port: number,
    options: { origin?: string | null; autoPong?: boolean } = {},
  ): Promise<Client> {
    const origin = options.origin === undefined ? `http://127.0.0.1:${port}` : options.origin;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
        ...(origin === null ? {} : { origin }),
        ...(options.autoPong === false ? { autoPong: false } : {}),
      });
      ws.on("unexpected-response", (_req, res) => {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
      });
      ws.on("error", () => {});
      ws.on("open", () => resolve(new Client(ws)));
    });
  }

  private notify(): void {
    const waiting = this.wake;
    this.wake = [];
    for (const fn of waiting) fn();
  }

  send(message: object | string): void {
    this.ws.send(typeof message === "string" ? message : JSON.stringify(toWire(message)));
  }

  /** Waits until `check` returns something, rechecking on every frame, close and every 20 ms. */
  async until<T>(check: () => T | undefined | false, ms = 3000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const value = check();
      if (value) return value;
      if (Date.now() > end) throw new Error("timed out waiting");
      await new Promise<void>((resolve) => {
        this.wake.push(resolve);
        setTimeout(resolve, 20);
      });
    }
  }

  /** Takes the first unread message of kind `t` (that passes `where`) out of the inbox. */
  async take(t: string, where: (m: Msg) => boolean = () => true, ms = 3000): Promise<Msg> {
    return this.until(() => {
      const i = this.messages.findIndex((m) => m.t === t && where(m));
      return i < 0 ? undefined : this.messages.splice(i, 1)[0];
    }, ms);
  }

  async closedWith(ms = 3000): Promise<{ code: number; reason: string }> {
    return this.until(() => this.closed, ms);
  }

  async hello(id: string, name = id, v = 1): Promise<Msg> {
    this.send(helloFor(id, { v, name }));
    return this.take("welcome");
  }

  async create(room: string, id: string, password = ""): Promise<Msg> {
    this.send({ t: "create", rid: 1, room, name: id, settings: { seed: 7 }, password });
    return this.take("created");
  }

  async join(room: string, password = ""): Promise<Msg> {
    this.send({ t: "join", rid: 2, room, name: "guest", password });
    return this.take("joined");
  }

  close(): void {
    this.ws.terminate();
  }
}
