// One TCP connection with one request outstanding. `take(buffer)` returns the bytes a complete reply
// used, or 0 to wait for more, and may throw the server's error. A request may bring its own `take`,
// for protocols whose replies can only be read knowing what was asked. Bytes that arrive before
// anything is asked (MySQL greets first) wait for the first request.
import net from "node:net";

export function wire(host, port, take) {
  return new Promise((opened, failed) => {
    const socket = net.connect({ host, port, noDelay: true });
    let buf = Buffer.alloc(0);
    let waiting = null;
    let closed = null;
    const settle = (err, reply) => {
      const w = waiting;
      waiting = null;
      if (w) return err ? w.reject(err) : w.resolve(reply);
      if (err) failed(err);
    };
    const read = () => {
      if (!waiting || !buf.length) return;
      let used = 0;
      let err;
      try {
        used = waiting.take(buf);
      } catch (e) {
        err = e;
        used = buf.length;
      }
      if (!used) return;
      const reply = buf.subarray(0, used);
      buf = buf.subarray(used);
      settle(err, reply);
    };
    socket.on("data", (d) => { buf = buf.length ? Buffer.concat([buf, d]) : d; read(); });
    socket.on("error", (e) => { closed = e; settle(e); });
    socket.on("close", () => { closed ??= new Error("connection closed"); settle(closed); });
    socket.on("connect", () =>
      opened({
        ask: (bytes, takeThis = take) => new Promise((resolve, reject) => {
          if (closed) return reject(closed); // else a request on a dead connection would never end
          waiting = { resolve, reject, take: takeThis };
          if (bytes) socket.write(bytes);
          read();
        }),
        close: () => socket.destroy(),
      }),
    );
  });
}
