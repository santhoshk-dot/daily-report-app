// Stops Kiro from running dangerous terminal commands.
// Exit code 0 allows the command. Exit code 2 blocks it and tells Kiro why.
const { readFileSync } = require("node:fs");

const dangerousCommands = [
  {
    pattern: /\bgit\s+(?:-\S+\s+(?:\S+\s+)?)*?push\b[^;&|\n]*\s(?:--force\S*|-f\b|\+\S)/i,
    reason: "A force push can delete work that is already on the server.",
  },
  {
    pattern: /\bgit\s+(?:-\S+\s+(?:\S+\s+)?)*?reset\b[^;&|\n]*\s--hard\b/i,
    reason: "A hard reset deletes changes that are not committed.",
  },
  {
    pattern: /\bgit\s+(?:-\S+\s+(?:\S+\s+)?)*?clean\b[^;&|\n]*\s(?:-[a-z]*f|--force)/i,
    reason: "git clean deletes files that are not in Git.",
  },
  {
    pattern: /(?<![-\w])(?:rm|ri|rd|rmdir|del|erase|Remove-Item)\b[^;&|\n]*\s(?:-[dfirv]*r[dfirv]*\b|-rec\w*|--recursive|\/s\b)/i,
    reason: "This deletes a whole folder.",
  },
  {
    pattern: /\s-rec\w*[^;\n]*\|\s*(?:rm|ri|del|erase|Remove-Item)\b/i,
    reason: "This deletes many files at once.",
  },
];

function block(message) {
  console.error(message);
  process.exit(2);
}

let hookEvent;
try {
  hookEvent = JSON.parse(readFileSync(0, "utf8"));
} catch {
  block("Blocked: the command guard could not read what Kiro sent it.");
}

if (!hookEvent || typeof hookEvent.tool_input !== "object" || hookEvent.tool_input === null) {
  block("Blocked: the command guard did not receive the command, so it could not check it.");
}

const command = String(hookEvent.tool_input.command ?? "");
const match = dangerousCommands.find((rule) => rule.pattern.test(command));

if (match) {
  block(`Blocked by the command guard. ${match.reason} Do not try another way. Ask the user to run it themselves if they really want it.`);
}
