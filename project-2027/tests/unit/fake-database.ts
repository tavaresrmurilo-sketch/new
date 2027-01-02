import net from "node:net";
import type { AddressInfo } from "node:net";

/** Como o servidor recebe cada conexão nova: bem, ou com um dos problemas vistos na prática. */
export type Mode = "ok" | "vencida" | "cai" | "muda" | "senha" | "cai na consulta";

const message = (type: string, body: Buffer) => {
  const size = Buffer.alloc(4);
  size.writeInt32BE(body.length + 4);
  return Buffer.concat([Buffer.from(type), size, body]);
};
const READY = message("Z", Buffer.from("I"));
const failure = (code: string, text: string) => message("E", Buffer.from(`SFATAL\0VFATAL\0C${code}\0M${text}\0\0`));

/** Um Postgres de mentira: fala o mínimo do protocolo, anota cada consulta que chega e falha na hora marcada. */
export class FakeDatabase {
  readonly queries: string[] = [];
  connections = 0;
  private muted = new WeakSet<net.Socket>();
  private readonly sockets = new Set<net.Socket>();
  private readonly server = net.createServer((socket) => this.accept(socket));
  constructor(private readonly plan: Mode[], private readonly after: Mode = "ok") {}

  async listen(): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    return `postgresql://p@127.0.0.1:${(this.server.address() as AddressInfo).port}/b`;
  }
  async close(): Promise<void> {
    this.dropAll();
    await new Promise((resolve) => this.server.close(resolve));
  }
  /** Encerra as conexões abertas, como o banco faz ao dormir. */
  dropAll(): void {
    for (const socket of this.sockets) socket.destroy();
  }
  /** As conexões abertas continuam de pé e param de responder, como quando a rede no caminho as esquece. */
  muteAll(): void {
    for (const socket of this.sockets) this.muted.add(socket);
  }

  private accept(socket: net.Socket) {
    this.sockets.add(socket);
    socket.on("error", () => undefined);
    const mode = this.plan[this.connections++] ?? this.after;
    if (mode === "cai") return void socket.destroy();
    let started = false;
    let pending = Buffer.alloc(0);
    socket.on("data", (data: Buffer) => {
      if (mode === "muda" || this.muted.has(socket)) return;
      if (!started) {
        started = true;
        if (mode === "vencida") return void socket.end(failure("08P01", "Authentication timed out"));
        if (mode === "senha") return void socket.end(failure("28P01", "password authentication failed"));
        return void socket.write(Buffer.concat([message("R", Buffer.alloc(4)), READY]));
      }
      pending = Buffer.concat([pending, data]);
      while (pending.length >= 5 && pending.length >= 1 + pending.readInt32BE(1)) {
        const end = 1 + pending.readInt32BE(1);
        const [type, text] = [String.fromCharCode(pending[0]!), pending.subarray(5, end - 1).toString()];
        pending = pending.subarray(end);
        if (type !== "Q") continue;
        this.queries.push(text);
        if (mode === "cai na consulta") return void socket.destroy();
        socket.write(Buffer.concat([message("C", Buffer.from("SELECT 0\0")), READY]));
      }
    });
  }
}
