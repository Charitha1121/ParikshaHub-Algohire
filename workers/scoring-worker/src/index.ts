import { log } from "@parikshahub/shared";
log("info", "scoring-worker ready", { traceId: "startup", worker: "scoring" });
setInterval(() => {}, 60_000);
