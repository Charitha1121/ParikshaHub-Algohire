import { spawn } from "node:child_process";

const scenarios = [
  ["P1", "node", ["scenarios/run-p1.mjs"]],
  ["P2", "node", ["scenarios/run-p2.mjs"]],
  ["P3-P5", "node", ["scenarios/run-p3-p5.mjs"]],
  ["COMPLETION", "node", ["scenarios/run-completion.mjs"]],
];

for (const [name, command, args] of scenarios) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", shell: false });
    child.on("error", reject);
    child.on("exit", (code) => code === 0
      ? resolve()
      : reject(new Error(`${name} failed with exit code ${code}`)));
  });
}

console.log(JSON.stringify({ scenario: "ALL", passed: true, tiers: ["P1", "P2", "P3-P5", "COMPLETION"] }, null, 2));
