// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 开发者猫叔 (DeveloperCatUncle) · 商业使用需授权：COMMERCIAL-LICENSE.md
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const store = require("../platform/store");
const { dataPath } = require("../platform/paths");
const { mergeImPatch, maskIm } = require("./im-config");

const types = new Set(["feishu", "wechat_ilink", "wecom_app"]);
const idPattern = /^[0-9a-f]{24}$/;
const actions = {
  feishu: new Set(["POST /feishu/test"]),
  wechat_ilink: new Set(["POST /wechat/qrcode", "GET /wechat/qrcode-status", "POST /wechat/disconnect"]),
  wecom_app: new Set(["POST /wechat/test"]),
};
const hooks = { feishu: "/feishu/events", wecom_app: "/wecom/events" };
const identity = {
  feishu: (cfg) => cfg.app_id || "",
  wechat_ilink: (cfg) => cfg.ilink_bot_id || "",
  wecom_app: (cfg) => cfg.corp_id && cfg.agent_id ? cfg.corp_id + ":" + cfg.agent_id : "",
};

/** Each connection keeps its own credentials, callbacks and runtime state. */
function createImConnections({ config, makeInstance, problemOf, legacyImOf = () => [], idleHoursOf = () => config.im?.session_idle_hours, dir = dataPath("data", "im-connections") }) {
  const records = new Map();
  const router = express.Router();
  const json = express.json({ limit: "32kb" });
  const fileOf = (id) => path.join(dir, id + ".json");

  function persist(rec, im = rec.im, name = rec.name) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    store.writeJsonAtomic(fileOf(rec.id), { id: rec.id, owner: rec.owner, type: rec.type, name, im }, { backup: false, mode: 0o600 });
    rec.im = im;
    rec.name = name;
  }

  function checkIdentity(rec, im) {
    const identify = identity[rec.type];
    const value = identify(im[rec.type] || {});
    if (!value) return;
    const other = [...records.values()].some((r) => r !== rec && r.type === rec.type && identify(r.im[rec.type] || {}) === value);
    if (other || legacyImOf().some((c) => identify((c || {})[rec.type] || {}) === value)) {
      throw new Error("这个渠道账号已绑定，请使用另一个账号");
    }
  }

  function ensure(rec) {
    if (rec.inst) return rec.inst;
    let inst;
    const active = () => records.get(rec.id) === rec && rec.inst === inst && !problemOf(rec.owner);
    const view = new Proxy(config, {
      get: (target, key) => key === "im" ? rec.im : target[key],
      set: (_target, key, value) => { if (key === "im") rec.im = value || {}; return true; },
    });
    inst = makeInstance({
      owner: rec.owner, connectionId: rec.id, connectionName: () => rec.name, config: view, active,
      idleHours: () => idleHoursOf(rec.owner),
      saveConfig: () => { if (active()) persist(rec); },
      saveWechatLogin: (credentials) => {
        if (!active()) throw new Error("这个连接已移除或账号已停用");
        const next = { wechat_ilink: credentials };
        checkIdentity(rec, next);
        persist(rec, next);
      },
    });
    rec.inst = inst;
    return inst;
  }

  function describe(rec) {
    const status = rec.inst?.status()[rec.type] || { configured: false };
    return {
      id: rec.id, type: rec.type, name: rec.name, status, settings: maskIm(rec.im)[rec.type] || {},
      callback: hooks[rec.type] ? "/im/c/" + rec.id + hooks[rec.type] : "",
    };
  }

  function summary(owner) {
    return [...records.values()].filter(rec => rec.owner === owner)
      .map(rec => ({ type: rec.type, name: rec.name, status: rec.inst?.status()[rec.type] || { configured: false } }));
  }

  function refresh(rec) {
    const inst = ensure(rec);
    if (rec.type === "feishu") void inst.startFeishuWs(true).catch(() => {});
    if (rec.type === "wechat_ilink") void inst.startIlink().catch(() => {});
  }

  router.use("/im/connections", (req, res, next) => {
    const who = req.user?.username;
    if (!who) return res.status(401).json({ ok: false, error: "未登录" });
    const problem = problemOf(who);
    if (problem) return res.status(403).json({ ok: false, error: problem });
    next();
  });

  router.get("/im/connections", (req, res) => {
    res.json({ ok: true, connections: [...records.values()].filter(r => r.owner === req.user.username).map(describe) });
  });

  router.post("/im/connections", json, (req, res) => {
    const { type, name } = req.body || {};
    if (!types.has(type) || typeof name !== "string" || !name.trim() || name.trim().length > 60) {
      return res.status(400).json({ ok: false, error: "请选择渠道，并填写 1 到 60 字的连接名称" });
    }
    const rec = { id: crypto.randomBytes(12).toString("hex"), owner: req.user.username, type, name: name.trim(), im: {} };
    persist(rec);
    records.set(rec.id, rec);
    res.status(201).json({ ok: true, connection: describe(rec) });
  });

  router.use("/im/connections/:id", (req, res, next) => {
    const rec = records.get(req.params.id);
    if (!rec || rec.owner !== req.user.username) return res.status(404).json({ ok: false, error: "找不到这个连接" });
    res.locals.imConnection = rec;
    next();
  });

  router.patch("/im/connections/:id", json, (req, res) => {
    const rec = res.locals.imConnection;
    const { name, settings } = req.body || {};
    const nextName = name === undefined ? rec.name : typeof name === "string" ? name.trim() : "";
    if (!nextName || nextName.length > 60) return res.status(400).json({ ok: false, error: "连接名称须为 1 到 60 字" });
    let next = rec.im;
    if (settings !== undefined) {
      if (rec.type === "wechat_ilink" || !settings || typeof settings !== "object" || Array.isArray(settings)) {
        return res.status(400).json({ ok: false, error: "这个渠道不接受这组配置" });
      }
      const fields = rec.type === "feishu" ? ["app_id", "app_secret", "verification_token", "group_reply_mode"]
        : ["corp_id", "agent_id", "secret", "token", "aes_key"];
      if (Object.keys(settings).some((key) => !fields.includes(key) || typeof settings[key] !== "string")) {
        return res.status(400).json({ ok: false, error: "渠道配置包含不支持的字段" });
      }
      next = { [rec.type]: { ...(rec.im[rec.type] || {}) } };
      mergeImPatch(next, { [rec.type]: settings }, { own: true });
      try { checkIdentity(rec, next); }
      catch (e) { return res.status(409).json({ ok: false, error: e.message }); }
      if (JSON.stringify(next) === JSON.stringify(rec.im)) next = rec.im;
    }
    const changed = next !== rec.im;
    persist(rec, next, nextName);
    if (changed) refresh(rec);
    res.json({ ok: true, connection: describe(rec) });
  });

  router.delete("/im/connections/:id", async (req, res, next) => {
    const rec = res.locals.imConnection;
    try {
      fs.unlinkSync(fileOf(rec.id));
      records.delete(rec.id);
      await rec.inst?.stopAll();
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.use("/im/connections/:id", (req, res, next) => {
    const rec = res.locals.imConnection;
    if (!actions[rec.type].has(req.method + " " + req.path)) return next();
    if (rec.type === "wecom_app") req.body = { which: "wecom" };
    ensure(rec).router(req, res, next);
  });

  router.use("/im/c/:id", (req, res, next) => {
    const rec = records.get(req.params.id);
    if (!rec || hooks[rec.type] !== req.path) return res.status(404).end();
    if (problemOf(rec.owner)) return res.status(403).end();
    if (rec.type === "feishu") {
      const { app_id, verification_token: token } = rec.im.feishu || {};
      if (!token || (req.body?.header?.token || req.body?.token) !== token) return res.status(403).end();
      if (req.body?.header?.app_id && req.body.header.app_id !== app_id) return res.status(403).end();
    }
    ensure(rec).router(req, res, next);
  });

  function boot() {
    let files;
    try { files = fs.readdirSync(dir); }
    catch (e) {
      if (e.code !== "ENOENT") console.warn("[消息渠道] 读取绑定目录失败:", e.message);
      return;
    }
    for (const file of files) {
      const id = file.replace(/\.json$/, "");
      if (!idPattern.test(id) || file !== id + ".json" || records.has(id)) continue;
      const rec = store.readJson(fileOf(id), null);
      if (rec?.id === id && rec.owner && types.has(rec.type) && rec.im) records.set(id, rec);
    }
    for (const rec of records.values()) {
      if (!rec.inst && !problemOf(rec.owner) && rec.im[rec.type]) refresh(rec);
    }
  }
  const sweep = setInterval(() => {
    for (const rec of records.values()) {
      const problem = problemOf(rec.owner);
      if (rec.inst && problem) {
        const inst = rec.inst;
        rec.inst = null;
        void inst.stopAll().catch(() => {});
      }
      if (!rec.inst && !problem && rec.im[rec.type]) refresh(rec);
    }
  }, 60000);
  sweep.unref();
  return { router, boot, summary, close: async () => {
    clearInterval(sweep);
    const instances = [...records.values()].map(rec => rec.inst).filter(Boolean);
    records.clear();
    await Promise.allSettled(instances.map(inst => inst.stopAll()));
  } };
}

module.exports = { createImConnections };
