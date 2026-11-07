import "../integration/isolated-database";
import express from "express";
import { createServer } from "node:http";
import path from "node:path";
import { registerRoutes } from "../../server/routes";

globalThis.fetch = async () => { throw new Error("External calls disabled"); };
const app = express();
app.use(express.json());
const server = createServer(app);
await registerRoutes(server, app);
app.use(express.static(path.resolve("dist/public")));
app.get("/{*path}", (_req, res) => res.sendFile(path.resolve("dist/public/index.html")));
server.listen(0, "127.0.0.1", () => {
  process.send?.({ port: (server.address() as { port: number }).port });
});
// Do not leave descendants alive if the test runner is interrupted.
process.on("disconnect", () => process.exit(0));
