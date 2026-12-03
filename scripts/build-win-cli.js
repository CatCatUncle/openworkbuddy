// SPDX-License-Identifier: MIT
// Copyright (c) 2026 OpenWorkBuddy Contributors
"use strict";

const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const version = "v22.23.5";
const checksums = {
  x64: "4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3",
  arm64: "c1856817f611738c77534efbff8a5a17990593eab24046bc8d2c23a77a160d13",
};

async function buildRuntime(arch, expectedChecksum) {
  const name = `node-${version}-win-${arch}`;
  const url = `https://nodejs.org/dist/${version}/${name}.zip`;
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Node.js download failed (${response.status}): ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== expectedChecksum) {
    throw new Error(`Node.js download checksum mismatch: ${url}`);
  }

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "owb-win-runtime-"));
  try {
    const archive = path.join(temp, name + ".zip");
    fs.writeFileSync(archive, bytes);
    execFileSync(process.platform === "win32" ? "tar.exe" : "tar", ["-xf", archive, "-C", temp, `${name}/node.exe`, `${name}/LICENSE`]);
    const dest = path.join(__dirname, "..", "native", "cli-runtime", arch);
    fs.mkdirSync(dest, { recursive: true });
    for (const filename of ["node.exe", "LICENSE"]) {
      fs.copyFileSync(path.join(temp, name, filename), path.join(dest, filename));
    }
    console.log(`[打包] Windows CLI 运行时 Node.js ${version} (${arch})`);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

(async () => {
  for (const [arch, checksum] of Object.entries(checksums)) await buildRuntime(arch, checksum);
})().catch(error => { console.error(error); process.exitCode = 1; });
