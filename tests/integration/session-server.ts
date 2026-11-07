import "./isolated-database";
import express from "express";
import { createServer } from "node:http";
import { registerRoutes } from "../../server/routes";
import { sessionStore, admitSession } from "../../server/session-store";

globalThis.fetch = async () => { throw new Error("External calls disabled"); };
const app = express();
app.use(express.json());
const server = createServer(app);
let pauseNextAdmission = false;
let releaseAdmission: (() => void) | undefined;
process.on("message", message => {
  if (message === "pause-admission") {
    pauseNextAdmission = true;
    process.send?.("armed");
  }
  if (message === "release-admission") releaseAdmission?.();
});
await registerRoutes(server, app, {
  store: sessionStore,
  async admit(req, identity, version) {
    if (pauseNextAdmission) {
      pauseNextAdmission = false;
      await new Promise<void>(resolve => {
        releaseAdmission = resolve;
        process.send?.("admission-paused");
      });
    }
    return admitSession(req, identity, version);
  },
});
app.use((err: any, _req: any, res: any, _next: any) => {
  console.error(err);
  res.status(500).json({ message: "Server error" });
});
server.listen(0, "127.0.0.1", () => {
  process.send?.({ port: (server.address() as { port: number }).port });
});
