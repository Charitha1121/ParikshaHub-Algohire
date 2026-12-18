import express from "express";
const app = express();
app.use(express.json());
app.get("/health", (_req, res) => res.json({ status: "ok", simulator: "payment-gateway" }));
const port = Number(process.env.PORT ?? 3010);
app.listen(port, () => process.stdout.write(`payment-gateway listening on ${port}\n`));
