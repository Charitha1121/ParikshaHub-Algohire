import express from "express";
import { traceIdFromHeader } from "@parikshahub/shared";

const app = express();
app.use(express.json());
app.get("/health", (_req, res) => res.json({ status: "ok", service: "scanning-scoring" }));
app.use((req, res, next) => {
  res.setHeader("x-trace-id", traceIdFromHeader(req.header("x-trace-id")));
  next();
});
const port = Number(process.env.PORT ?? 3003);
app.listen(port, () => process.stdout.write(`scanning-scoring listening on ${port}\n`));
