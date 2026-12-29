// Stands in for herdr on a socket of its own. Refuses to focus the pane `refused`.
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

export async function fakeHerdr(snapshot, refused) {
  const dir = mkdtempSync(path.join(tmpdir(), "hex-"));
  const herdr = { path: path.join(dir, "h.sock"), calls: [], reply: null };
  const server = net.createServer((socket) => socket.once("data", (data) => {
    const { method, params } = JSON.parse(data);
    herdr.calls.push(params.target ? `${method} ${params.target}` : method);
    let reply = herdr.reply;
    if (reply === null && method === "session.snapshot") reply = JSON.stringify({ result: { snapshot } });
    reply ??= JSON.stringify(params.target === refused ? { error: { message: "private" } } : { result: {} });
    socket.end(`${reply}\n`);
  }));
  server.listen(herdr.path);
  await once(server, "listening");
  herdr.close = () => { server.close(); rmSync(dir, { recursive: true, force: true }); };
  return herdr;
}
