// Checks TypeScript types after Kiro edits a file, and reports any errors back to Kiro.
const { spawnSync } = require("node:child_process");

const check = spawnSync("npm run --silent typecheck", { shell: true, encoding: "utf8" });

if (check.status !== 0) {
  const errors = `${check.stdout}${check.stderr}`.trim();
  const finding = {
    decision: "block",
    reason: `Type check failed. Fix these errors:\n${errors}`,
    systemMessage: "Type check failed.",
  };
  console.log(JSON.stringify(finding));
}
