// The smallest useful service in Node: one query a read, a read and an update a write, JSON out.
// These are TechEmpower's single-query and update rounds, which the catalogue cites.
import http from "node:http";
import pg from "pg";

const db = new pg.Pool({ host: "appdb", user: "postgres", max: 16 });
const READ = { name: "read", text: "select id, v from kv where id = $1" };
const server = http.createServer(async (req, res) => {
  const reply = (status, body) => { res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) }); res.end(body); };
  if (req.url === "/ping") return reply(200, "{}");
  try {
    const id = Number(new URL(req.url, "http://x").searchParams.get("id"));
    const item = (await db.query({ ...READ, values: [id] })).rows[0];
    if (req.method === "POST") {
      item.v = [...item.v].reverse().join("");
      await db.query({ name: "write", text: "update kv set v = $2 where id = $1", values: [id, item.v] });
    }
    reply(200, JSON.stringify(item));
  } catch (e) {
    reply(500, JSON.stringify({ error: String(e) }));
  }
});
server.keepAliveTimeout = 0; // the load generator keeps idle connections
server.listen(8080);
