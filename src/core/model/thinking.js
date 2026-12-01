// @ts-check
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 开发者猫叔 (DeveloperCatUncle) · 商业使用需授权：COMMERCIAL-LICENSE.md
"use strict";
/**
 * 思考模式开关 —— 「有思考模式的模型可以支持关闭思考模式」。
 *
 * 为什么值得单开一个文件：关思考这件事，各家参数名没有一个是通的。
 * OpenRouter 叫 reasoning、OpenAI 叫 reasoning_effort、通义叫 enable_thinking、
 * 智谱叫 thinking.type、Anthropic 是「不发这个字段就等于关」、本机 CLI 又是命令行参数。
 * 散在各处写 if 迟早写歪，所以集中成一张表，配一份「这次到底会发什么」的自述，
 * 设置页直接把这句话显示给用户看。
 *
 * 三条规矩：
 *
 * 1）**默认 auto = 一个字段都不发**。老用户的行为一个字节都不变，
 *    只有用户自己去点了「关/低/中/高」，才会开始发厂商参数。
 *
 * 2）**认不出来的接口就说认不出来**，不瞎发。乱发一个参数换来的是 400，
 *    用户的任务当场挂掉，比"开关没生效"糟得多。认不出时如实告诉用户
 *    「这个接口我不认识，可以自己在模型条目的 extra_body 里填」。
 *
 * 3）**关不到零就别谎称关到零**。OpenAI 的推理模型最低只有 minimal，
 *    deepseek-reasoner 压根没有关闭开关（要不思考得换 deepseek-chat）。
 *    这些都在 note 里直说，不许拿一句"已关闭"糊过去。
 *
 * extra_body 的优先级高于这里推导出来的参数：它是老资格的逃生口，
 * 用户手填的东西不该被一个下拉框覆盖掉；万一这张表哪家猜错了，
 * 用户也能自己纠正。
 */

/** 用户能选的档位。auto 排第一 = 默认 */
const LEVELS = ["auto", "off", "low", "medium", "high"];
const LEVEL_LABEL = { auto: "跟随模型默认", off: "关闭思考", low: "低", medium: "中", high: "高" };
const PROTOCOLS = {
  openai: "OpenAI 兼容",
  openrouter: "OpenRouter 兼容",
  qwen: "通义 Qwen 兼容",
  zhipu: "智谱 GLM 兼容",
  deepseek: "DeepSeek 兼容",
};

/** Anthropic 的思考预算（token）。max_tokens 是 32000，预算必须小于它 */
const CLAUDE_BUDGET = { low: 4000, medium: 10000, high: 24000 };
/** 通义的思考预算 */
const QWEN_BUDGET = { low: 1024, medium: 4096, high: 16384 };
/** DeepSeek V4 的强度：它只有 low / high / max，「中」落在它的默认 high 上 */
const DEEPSEEK_EFFORT = { low: "low", medium: "high", high: "max" };

/** base_url 的主机名；写坏了返回空串 */
function hostOf(url) {
  try { return new URL(String(url || "")).hostname.toLowerCase(); } catch { return ""; }
}

function norm(level) {
  const s = String(level || "").trim().toLowerCase();
  return LEVELS.includes(s) ? s : "auto";
}

/** 这一档是不是「要它想」 */
const isOn = (lv) => lv === "low" || lv === "medium" || lv === "high";

/**
 * Claude 里哪些型号真有 extended thinking。老型号（claude-3-5 及以前）发 thinking 字段会被 400，
 * 所以只在认得出的型号上开。关闭那一档不受影响 —— 不发字段本来就等于关。
 */
const CLAUDE_THINKS = /claude-(?:3[-.]7|4|opus-[45]|sonnet-[45]|haiku-4)|-thinking\b/i;

/**
 * 一条模型配置 + 一个档位 → 这次请求要额外带的参数。
 *
 * @param {any} entry  config.models 里的那一条（provider / base_url / model / extra_body）
 * @param {string} level  auto | off | low | medium | high
 * @returns {{level:string, vendor:string, supported:boolean, params:object, note:string}}
 *   supported=false 表示这个开关对它不生效，note 里写清为什么 —— 界面要如实显示，不许装作生效了
 */
function planFor(entry, level) {
  const lv = norm(level);
  const e = entry || {};
  const model = String(e.model || "");
  const url = String(e.base_url || "");
  const host = hostOf(url);
  const anthropic = e.provider === "anthropic";
  const none = (vendor, note) => ({ level: lv, vendor, supported: false, params: {}, note: note || "" });
  const selected = typeof e.thinking_protocol === "string" && Object.hasOwn(PROTOCOLS, e.thinking_protocol) ? e.thinking_protocol : "";
  const responses = e.provider === "openai-responses";
  const choose = (vendor, detected) => selected ? selected === vendor : detected;
  const relayNote = (note) => selected ? note + " 是否执行由网关决定。" : note;

  if (lv === "auto") return { level: lv, vendor: "", supported: true, params: {}, note: "不发任何思考参数，模型怎么默认就怎么来。" };

  if (selected && (["gemini", "ollama"].includes(e.provider) || (anthropic && selected !== "deepseek"))) {
    return none(selected, "手动选择的网关参数格式与当前接口不匹配。请改为自动识别，或核对服务商的接口配置。");
  }

  if (e.provider === "gemini") {
    if (!isOn(lv) && !/flash/i.test(model)) return none("gemini", "这个 Gemini 型号没有已确认的关闭档。");
    const thinkingBudget = isOn(lv) ? QWEN_BUDGET[lv] : 0;
    return { level: lv, vendor: "gemini", supported: true, params: { thinkingConfig: { thinkingBudget } }, note: `请求思考预算 ${thinkingBudget} token。` };
  }
  if (e.provider === "ollama") {
    if (!isOn(lv) && !/qwen3|deepseek-r1|gpt-oss|magistral|qwq/i.test(model)) return none("ollama", "这个 Ollama 型号没有已确认的关闭档。");
    return { level: lv, vendor: "ollama", supported: true, params: { think: isOn(lv) }, note: isOn(lv) ? "请求开启思考，低、中、高都用模型自己的强度。" : "请求关闭思考。" };
  }

  const deepseekV4 = /(?:^|\/)deepseek-(?:flash|v4)/i.test(model);
  const alwaysReasons = /deepseek.*(?:reasoner|-r1\b)|\bdeepseek\/r1\b/i.test(model);
  if ((!selected || selected === "deepseek") && alwaysReasons) {
    return none("deepseek", "这个 DeepSeek Reasoner / R1 型号没有可用的关闭档。可换支持思考开关的型号，或在服务商仍提供时改用 deepseek-chat。");
  }
  if (choose("deepseek", deepseekV4 && /(^|\.)deepseek\.com$/i.test(host))) {
    const enabled = isOn(lv);
    const effort = enabled ? DEEPSEEK_EFFORT[lv] : "none";
    const toggle = { type: enabled ? "enabled" : "disabled" };
    const params = e.provider === "openai-responses" ? { reasoning: { effort } } :
      e.provider === "anthropic" ? { thinking: toggle, ...(enabled ? { output_config: { effort } } : {}) } :
      { thinking: toggle, ...(enabled ? { reasoning_effort: effort } : {}) };
    const note = enabled ? `请求 DeepSeek 思考强度 ${effort}。` : "请求关闭 DeepSeek 思考。";
    return { level: lv, vendor: "deepseek", supported: true, params, note: relayNote(note) };
  }

  // ── Anthropic 原生接口：不发 thinking 字段 = 关闭，这是接口本身的语义，最省事也最安全
  if (anthropic) {
    if (!isOn(lv)) return { level: lv, vendor: "anthropic", supported: true, params: {}, note: "不发 thinking 字段，Claude 就不会进入扩展思考。" };
    if (!CLAUDE_THINKS.test(model)) return none("anthropic", `${model} 不是带扩展思考的 Claude 型号，开着也没有思考可给。`);
    return {
      level: lv, vendor: "anthropic", supported: true,
      params: { thinking: { type: "enabled", budget_tokens: CLAUDE_BUDGET[lv] } },
      note: `thinking.budget_tokens=${CLAUDE_BUDGET[lv]}`,
    };
  }

  // ── 以下都是 OpenAI 兼容接口。先按网关认，再按模型名认 ——
  //    很多人挂的是自建聚合网关（base_url 看不出厂商），这时候模型名才是真话。
  if (choose("openrouter", /(^|\.)openrouter\.ai$/i.test(host))) {
    if (responses) return none("openrouter", "该渠道的 Responses 思考控制尚未确认，可使用 Chat Completions 协议检查可用档位。");
    if (!isOn(lv)) return { level: lv, vendor: "openrouter", supported: true, params: { reasoning: { enabled: false } }, note: relayNote("请求关闭推理。") };
    return { level: lv, vendor: "openrouter", supported: true, params: { reasoning: { effort: lv } }, note: relayNote(`请求推理强度 ${lv}。`) };
  }

  if (choose("openai", /\bgpt-5|^o[134]\b|^o[134]-/i.test(model))) {
    // OpenAI 的推理模型没有"完全不想"这一档，最低是 minimal。这里如实说，不写"已关闭"
    const eff = isOn(lv) ? lv : "minimal";
    return {
      level: lv, vendor: "openai", supported: true, params: { reasoning_effort: eff },
      note: relayNote(isOn(lv) ? `请求推理强度 ${eff}。` : "关档会请求 minimal，表示尽量降低推理强度。"),
    };
  }

  if (choose("qwen", /qwen|qwq/i.test(model))) {
    if (responses) return none("qwen", "通义 Qwen 的这套参数用于 Chat Completions。请检查当前接口格式。");
    if (!isOn(lv)) return { level: lv, vendor: "qwen", supported: true, params: { enable_thinking: false }, note: relayNote("请求关闭思考。") };
    return {
      level: lv, vendor: "qwen", supported: true,
      params: { enable_thinking: true, thinking_budget: QWEN_BUDGET[lv] },
      note: relayNote(`请求思考预算 ${QWEN_BUDGET[lv]} token。`),
    };
  }

  if (choose("zhipu", /glm|chatglm/i.test(model))) {
    if (responses) return none("zhipu", "智谱 GLM 的这套参数用于 Chat Completions。请检查当前接口格式。");
    const type = isOn(lv) ? "enabled" : "disabled";
    return { level: lv, vendor: "zhipu", supported: true, params: { thinking: { type } },
      note: relayNote(isOn(lv) ? "请求开启思考，低、中、高使用同一个开关。" : "请求关闭思考。") };
  }

  if (/deepseek/i.test(model)) {
    // 老一代是两个型号两条命，不是一个开关：reasoner 永远思考，chat 永远不思考
    if (/reasoner|-r1\b|\br1\b/i.test(model)) return none("deepseek", "deepseek-reasoner 没有关闭思考的参数。要不思考，把模型换成 deepseek-chat。");
    // V4 这一代（deepseek-flash / deepseek-v4-pro）一个型号两种模式，默认就开着思考（强度 high）。
    // 参数照 2026-10-09 的官方文档（api-docs.deepseek.com 的 thinking_mode）：thinking.type 管开关，
    // reasoning_effort 只分 low / high / max。只认官方地址：同一型号挂在别家平台，开关参数不一定一样
    if (deepseekV4 || !/(^|\.)deepseek\.com$/i.test(host)) return none("deepseek", "第三方 DeepSeek 网关未声明支持。若服务商确认兼容，请在设置 → 模型 → 编辑中选择 DeepSeek 思考协议；也可在 extra_body 手填。");
    return none("deepseek", "此 DeepSeek 型号没有已确认的思考开关。");
  }

  return none("", "当前接口或模型的思考参数未识别。如果服务商支持，可在设置 → 模型 → 编辑选择网关参数格式，也可在 extra_body 手填。");
}

/** @param {any} entry @param {string} fallback */
function describe(entry, fallback) {
  const current = norm(entry.thinking || fallback);
  const manual = !["anthropic", "gemini"].includes(entry.provider) && ["thinking", "reasoning", "reasoning_effort", "enable_thinking", "thinking_budget", "think"]
    .some((key) => Object.hasOwn(entry.extra_body || {}, key));
  const locked = manual ? "模型的 extra_body 已设置思考参数，会覆盖滑条。请先修改该模型的手填参数。" :
    entry.thinking ? "模型条目固定了思考档位，会优先于这里的偏好。请先修改模型条目的思考档位。" : "";
  return { current, locked, levels: LEVELS.map(level => {
    const { supported, note } = planFor(entry, level);
    return { level, label: LEVEL_LABEL[level], supported, note };
  }) };
}

/**
 * 本机引擎那一路。两个 CLI 的开关长得完全不一样，而且都有坑：
 *
 * · claude：`--thinking enabled|adaptive|disabled`，但这是个**隐藏选项**，而且
 *   claude 对不认识的选项是**静默忽略**的（实测 `claude --nosuchflag x --version` 照样退出 0）。
 *   所以老版本上直接发等于什么也没发，必须先探一下支不支持（见 src/engines/claude-code.js 的 probeThinking）。
 * · codex：`-c model_reasoning_effort="..."`，取值取自 0.146.0 二进制里的枚举
 *   （none/minimal/low/medium/high/xhigh/max/ultra），关掉就是 none。
 *
 * @returns {{args:string[], env:object, supported:boolean, note:string}}
 */
function planForEngine(engineId, level, caps = {}) {
  const lv = norm(level);
  if (lv === "auto") return { args: [], env: {}, supported: true, note: "跟随 CLI 自己的默认设置。" };

  if (engineId === "claude-code") {
    if (caps.thinkingFlag === false) {
      return { args: [], env: {}, supported: false, note: "你装的这版 claude 没有 --thinking 开关（不认识的参数它会静默吞掉，发了也没用）。升级 claude 后即可。" };
    }
    const mode = isOn(lv) ? "enabled" : "disabled";
    // 强度档 claude 这边只有开/关，没有低中高；如实说明，不假装分了档
    return {
      args: ["--thinking", mode], env: {}, supported: true,
      note: isOn(lv) ? "--thinking enabled（claude 只有开/关，不分强度，强度由它自己按题目定）" : "--thinking disabled",
    };
  }

  if (engineId === "codex") {
    const eff = isOn(lv) ? lv : "none";
    return { args: ["-c", `model_reasoning_effort="${eff}"`], env: {}, supported: true, note: `model_reasoning_effort=${eff}` };
  }

  return { args: [], env: {}, supported: false, note: "" };
}

module.exports = { LEVELS, LEVEL_LABEL, PROTOCOLS, norm, planFor, describe, planForEngine, CLAUDE_BUDGET, QWEN_BUDGET };
