import { log } from "@parikshahub/shared";
log("info", "ingest-worker ready", { traceId: "startup", worker: "ingest" });
setInterval(() => {}, 60_000);
