import express from "express";
import { traceIdFromHeader } from "@parikshahub/shared";

const app = express();
app.use(express.json());
app.get("/health", (_req, res) => res.json({ status: "ok", service: "allocation" }));
app.use((req, res, next) => {
  res.setHeader("x-trace-id", traceIdFromHeader(req.header("x-trace-id")));
  next();
});
const port = Number(process.env.PORT ?? 3002);
app.listen(port, () => process.stdout.write(`allocation listening on ${port}\n`));
