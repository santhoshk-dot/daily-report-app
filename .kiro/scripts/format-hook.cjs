// Formats a TypeScript file with Prettier after Kiro saves it.
// Kiro sends the file path as JSON. Each run adds one line to .kiro/logs/format-hook.log,
// because Kiro does not show the output of a PostFileSave hook in the chat.
const { spawnSync } = require("node:child_process");
const { appendFileSync, existsSync, mkdirSync, readFileSync } = require("node:fs");
const path = require("node:path");

const projectFolder = path.join(__dirname, "..", "..");
const sourceFolder = path.join(projectFolder, "src");
const logFolder = path.join(projectFolder, ".kiro", "logs");
const prettier = path.join(projectFolder, "node_modules", "prettier", "bin", "prettier.cjs");

function writeLog(message) {
  mkdirSync(logFolder, { recursive: true });
  const time = new Date().toLocaleString("en-GB");
  appendFileSync(path.join(logFolder, "format-hook.log"), `${time}  ${message}\n`);
}

function readSavedFile() {
  try {
    const hookEvent = JSON.parse(readFileSync(0, "utf8"));
    return path.resolve(projectFolder, hookEvent.file_path);
  } catch {
    return null;
  }
}

function formatFile(savedFile) {
  const fileName = path.relative(projectFolder, savedFile);
  const isInSource = savedFile.toLowerCase().startsWith(`${sourceFolder}${path.sep}`.toLowerCase());

  if (!isInSource || !savedFile.endsWith(".ts") || !existsSync(savedFile)) {
    writeLog(`skipped    ${fileName}`);
    return;
  }

  const textBefore = readFileSync(savedFile, "utf8");
  const result = spawnSync(process.execPath, [prettier, "--no-color", "--write", savedFile], {
    cwd: projectFolder,
    encoding: "utf8",
  });

  if (result.status !== 0) {
    const reason = `${result.stderr}`.trim().split("\n")[0];
    writeLog(`failed     ${fileName}  ${reason}`);
    process.exitCode = 1;
    return;
  }

  const wasTidy = readFileSync(savedFile, "utf8") === textBefore;
  writeLog(`${wasTidy ? "no change " : "formatted "} ${fileName}`);
}

const savedFile = readSavedFile();
if (savedFile === null) {
  writeLog("failed     Kiro did not send a file path");
  process.exitCode = 1;
} else {
  formatFile(savedFile);
}
