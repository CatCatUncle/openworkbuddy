// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 OpenWorkBuddy Contributors
"use strict";

const fs = require("fs");
const path = require("path");
const { createGoalEngine } = require("../src/core/automation/goal");
const goalKit = createGoalEngine({});
let pass = 0, fail = 0;
function ok(name, value) {
  if (value) { pass++; console.log("  ✅", name); }
  else { fail++; console.log("  ❌", name); }
}

const goal = { criteria: [{ done: false }, { done: false }] };
const steps = "已达最大步数（100 步）";
const time = "已达最大运行时间（30 分钟）";
const stalled = "模型响应超时（连续 300 秒没有任何输出）";
for (const reason of [steps, time, "已达最大运行时间"]) {
  const next = goalKit.assessRound(goal, reason, 0, 0);
  ok(`Goal 实例能将「${reason}」作为分段上限继续`, next.reachedLimit && next.stagnantRounds === 1 && !next.paused);
}
ok("真实模型超时暂停，不当成运行时间分段", !!goalKit.assessRound(goal, stalled, 0, 0).paused);
ok("手动停止不会续跑", !!goalKit.assessRound(goal, "已手动停止", 0, 0).paused);
ok("连续三轮没有新增达标项才暂停", goalKit.assessRound(goal, steps, 0, 2).paused.includes("连续 3 轮"));
goal.criteria[0].done = true;
const resumed = goalKit.assessRound(goal, time, 0, 2);
ok("第三轮取得进展时重置连续无进展计数", resumed.stagnantRounds === 0 && !resumed.paused);

const server = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
const cli = fs.readFileSync(path.join(__dirname, "..", "cli.js"), "utf8");
ok("桌面端 Goal 主循环使用步数分段判定", /const round = goalKit\.assessRound/.test(server));
ok("CLI Goal 主循环使用同一分段判定", /const round = goalKit\.assessRound/.test(cli));

console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
