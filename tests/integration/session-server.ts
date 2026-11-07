import "./isolated-database";
import express from "express";
import { createServer } from "node:http";
import { registerRoutes } from "../../server/routes";

globalThis.fetch = async () => { throw new Error("External calls disabled"); };
const app = express();
app.use(express.json());
const server = createServer(app);
await registerRoutes(server, app);
app.use((err: any, _req: any, res: any, _next: any) => {
  console.error(err);
  res.status(500).json({ message: "Server error" });
});
server.listen(0, "127.0.0.1", () => {
  process.send?.({ port: (server.address() as { port: number }).port });
});
