// Runs the built app on a COPY of your data, so testing a branch cannot change your real words.
// The copy is made the first time. Delete the folder it prints to start again from fresh data.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

if (!process.env.APPDATA) throw new Error("This script is written for Windows (no APPDATA folder).");
const real = path.join(process.env.APPDATA, "pdf-vocab-reader");
const copy = `${real}-experiment`;

if (!fs.existsSync(copy)) {
  fs.mkdirSync(copy, { recursive: true });
  try {
    // API keys are not copied: add a cloud provider's key again in AI settings if you need it.
    for (const file of ["reading-state.json", "ai-providers.json"]) {
      if (fs.existsSync(path.join(real, file))) fs.copyFileSync(path.join(real, file), path.join(copy, file));
    }
    if (fs.existsSync(path.join(real, "vocabulary.db"))) {
      const db = new DatabaseSync(path.join(real, "vocabulary.db"), { readOnly: true });
      db.prepare("VACUUM INTO ?").run(path.join(copy, "vocabulary.db"));
      db.close();
    }
  } catch (err) {
    fs.rmSync(copy, { recursive: true, force: true }); // no half copy: the next run tries again
    throw err;
  }
}
console.log(`Testing with a copy of your data in ${copy}`);

spawn(require("electron"), [path.join(__dirname, ".."), `--user-data-dir=${copy}`], {
  stdio: "inherit",
}).on("exit", (code) => process.exit(code ?? 0));
