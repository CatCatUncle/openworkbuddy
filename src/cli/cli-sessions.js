// @ts-check
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 开发者猫叔 (DeveloperCatUncle) · 商业使用需授权：COMMERCIAL-LICENSE.md
"use strict";

const fs = require("fs");
const path = require("path");

/** 查询会话时只读正本和备份。恢复或隔离交给打开会话的流程。 */
function readSession(file) {
  for (const candidate of [file, file + ".bak"]) {
    try {
      const saved = JSON.parse(fs.readFileSync(candidate, "utf8"));
      if (saved && typeof saved === "object" && !Array.isArray(saved)) return saved;
    } catch {}
  }
  return null;
}

/** @param {string} dir @param {number} count */
function listSessions(dir, count, { cliOnly = false, project = "", search = "", includeBody = false } = {}) {
  let names;
  try { names = fs.readdirSync(dir); } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const recent = [];
  for (const name of names) {
    if (!name.endsWith(".json") || (cliOnly && !name.startsWith("cli_"))) continue;
    const file = path.join(dir, name);
    try {
      const stat = fs.statSync(file);
      if (stat.isFile()) recent.push({ name, file, mtime: stat.mtimeMs });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  recent.sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name));
  const query = search.trim().toLowerCase();
  const digestOf = (query || includeBody) ? require("../core/memory/session-search").digestOf : null;
  const limit = Math.floor(count);
  const rows = [];
  for (const { name, file, mtime } of recent) {
    if (rows.length >= limit) break;
    const session = readSession(file);
    if (!session || (project && session.project !== project)) continue;
    const id = name.slice(0, -5);
    const title = String(session.title || "");
    const body = digestOf && (includeBody || !`${id}\n${title}`.toLowerCase().includes(query)) ?
      digestOf(session, includeBody ? 1200 : undefined) : "";
    if (query && !`${id}\n${title}\n${body}`.toLowerCase().includes(query)) continue;
    const transcript = Array.isArray(session.transcript) ? session.transcript : [];
    const turns = transcript.filter((turn) => turn?.type === "user").length;
    rows.push({ id, mtime, title, turns, from: id.startsWith("cli_") ? "命令行" : "桌面", engine: session.engine || "", body });
  }
  return rows;
}

module.exports = { listSessions };
