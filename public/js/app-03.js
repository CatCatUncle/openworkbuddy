// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (c) 2026 开发者猫叔 (DeveloperCatUncle) · 商业使用需授权：COMMERCIAL-LICENSE.md
/**
 * 缓存命中率。agent 每走一步都要把整段上下文重发一遍，真实账本里 prompt 和 completion
 * 是 64:1 —— 这一大坨到底是全价重买还是走了缓存，光看 tokens 总数完全看不出来，
 * 而它才是账单的大头。命中率低说明系统提示词或历史在被反复改动（换模型、改设置、
 * 时间戳精度太细都会打断前缀），值得去看一眼。
 * cachedOf 是「记过这个字段的那些条的 prompt 总量」：老流水没这个字段，不参与计算，
 * 所以这里返回空串而不是「0%」—— 没统计过不等于没命中。
 */
function cacheTxt(x) {
  if (!x || !x.cachedOf) return "";
  return ` · 缓存命中 ${Math.min(100, Math.round((x.cached || 0) / x.cachedOf * 100))}%`;
}

/**
 * 改自己的密码。
 *
 * 单拎出来是因为用户根本没找着它：接口（POST /api/auth/password）和这一屏一直都在，
 * 可入口是「账号 · 用量」那一屏里、跟「退出登录」挤在一行的一个 float:right 小按钮——
 * 要先点头像、再点「账号与用量」、再在一堆用量图表里找那颗按钮。用户的原话是
 * 「我要能修改自己的账户密码啊，每个账户能自己改密码啊」，这就是「开关存在但找不到＝没有」。
 * 现在头像菜单里直接一行「修改密码」，跟「个人资料」挨着。
 */
function renderPassword() {
  mTitle.textContent = "修改密码";
  mBody.innerHTML = `<div class="card-item"><div class="t">修改密码</div>
    <div class="d" style="margin-bottom:8px">改完后其他设备需重新登录。</div>
    <input id="pw-old" type="password" placeholder="原密码" autocomplete="current-password">
    <input id="pw-new" type="password" placeholder="新密码" autocomplete="new-password">
    <div style="margin-top:8px"><button class="btn-brand" id="pw-go">确认修改</button> <button id="pw-back" style="padding:6px 14px">返回账号</button> <span class="ok-msg" id="pw-msg"></span></div></div>`;
  document.getElementById("pw-back").onclick = () => { mTitle.textContent = "账号 · 用量"; renderAccount(); };
  document.getElementById("pw-go").onclick = async () => {
    const msg = document.getElementById("pw-msg");
    const resp = await fetch("/api/auth/password", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ old_password: document.getElementById("pw-old").value, new_password: document.getElementById("pw-new").value }),
    });
    const r = await resp.json().catch(() => ({}));
    // 密码要求（最短几位、要不要混大小写数字）是管理员在组织设置里定的，前端不猜也不抄一份：
    // 服务端把那句话原样回过来，照着显示就行——抄一份的下场是管理员改完策略，这儿还写着「至少 6 位」
    if (resp.ok) { setMsg(msg, "circle-check", "已修改", "ok"); setTimeout(() => { mTitle.textContent = "账号 · 用量"; renderAccount(); }, 800); }
    else { setMsg(msg, "circle-x", r.error || "修改失败", "err"); }
  };
}

async function renderAccount() {
  // 改完限额开关、充完值也走这里重画：页上已经是账号页就别先换成「加载中…」，不然整块闪一下、滚动跳回顶上
  if (!mBody.querySelector("[data-acct-view]")) mBody.innerHTML = '<div class="ab-empty">加载中…</div>';
  const mark = mBody.firstElementChild;
  const [d, authState] = await Promise.all([
    fetch("/api/usage").then(r => r.json()).catch(() => null),
    fetch("/api/auth/state").then(r => r.json()).catch(() => ({})),
  ]);
  if (mBody.firstElementChild !== mark) return; // 等的这会儿已经点去改密码、换了别的窗口
  if (!d) { mBody.innerHTML = '<div class="ab-empty">加载失败（未登录？）</div>'; return; }
  creditsOn = !!authState.credits_enabled;
  currentUser = d.user; renderUserChip();
  const maxT = Math.max(1, ...d.last7.map(x => x.tokens));
  // 「能不能改别人的额度」这一档，后端算好了发下来（管理员起）。前端不自己数角色名：
  // 每加一档角色就要记得回来补一处，补漏了的样子是「那一项不显示」，没人会报
  const isAdmin = !!d.user.is_admin;
  mBody.innerHTML = `
    <div class="card-item" data-acct-view>
      <div class="t">${(() => { const a = avatarBits(d.user.avatar, d.user.username); return `<span class="ava${a.cls ? " " + a.cls : ""}" style="width:22px;height:22px;border-radius:50%;background:var(--owb-brand-grad);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size: 13px;overflow:hidden;vertical-align:-6px">${a.html}</span>`; })()}
        ${esc(displayName(d.user))}（${esc(d.user.role_label || "成员")}${d.user.nickname ? " · 登录名 " + esc(d.user.username) : ""}）
        <button id="acc-logout" style="float:right;padding:2px 10px;font-size: 13px">退出登录</button>
        <button id="acc-pass" style="float:right;padding:2px 10px;font-size: 13px;margin-right:6px">改密码</button>
        <button id="acc-profile" style="float:right;padding:2px 10px;font-size: 13px;margin-right:6px">改名字 / 头像</button>
      </div>
      <div class="d">${creditsOn
        ? `积分余额 <b style="color: var(--owb-brand-text);font-size:16px">${ic("sparkles")} ${(+d.user.credits).toLocaleString()}</b> · 每 1000 tokens 扣 1 积分，缓存命中按 1/10，每次任务至少 1 积分`
        : `<b style="color: var(--owb-brand-text)">不限额</b> · 用量只统计，不拦任务`}</div>
      ${isAdmin ? `${creditsOn ? `<div style="margin-top:8px;display:flex;gap:8px;align-items:center">
        <input id="topup-user" placeholder="给谁充（留空=自己）" style="max-width:150px">
        <input id="topup-amt" type="number" placeholder="积分数" style="max-width:110px">
        <button class="btn-brand" id="topup-go" style="padding:6px 14px">充值</button><span class="ok-msg" id="topup-msg"></span>
      </div>` : ""}
      <div class="d" style="margin-top:8px">
        <label style="cursor:pointer"><input type="checkbox" id="credits-on" ${creditsOn ? "checked" : ""} style="vertical-align:-2px"> 开启积分限额</label>
        · 多人共用 key、要给成员定额度时才开；额度用完会中断任务
        <span class="ok-msg" id="credits-on-msg"></span>
      </div>
      <div class="d" style="margin-top:8px">
        <label style="cursor:pointer"><input type="checkbox" id="open-reg" ${authState.open_register ? "checked" : ""} style="vertical-align:-2px"> 允许别人自己注册账号</label>
        · 公网部署时开着，任何人都能注册并用你的 key
        <span class="ok-msg" id="open-reg-msg"></span>
      </div>` : ""}
    </div>
    <div class="usage-grid">
      <div class="usage-cell"><div class="n">${d.today.runs}</div><div class="l">今日任务 · ${d.today.tokens.toLocaleString()} tokens${cacheTxt(d.today)}${creditsOn ? ` · ${d.today.credits} 积分` : ""}</div></div>
      <div class="usage-cell"><div class="n">${d.month.runs}</div><div class="l">本月任务 · ${d.month.tokens.toLocaleString()} tokens${cacheTxt(d.month)}${creditsOn ? ` · ${d.month.credits} 积分` : ""}</div></div>
    </div>
    <div class="card-item">
      <div class="t">近 7 天消耗（tokens）</div>
      <div class="usage-bars">${d.last7.map(x => `<div class="b" style="height:${Math.round(x.tokens / maxT * 100)}%" title="${x.day}：${x.tokens.toLocaleString()} tokens · ${x.runs} 次${cacheTxt(x)}${creditsOn ? ` · ${x.credits} 积分` : ""}"><i>${x.day.slice(5)}</i></div>`).join("")}</div>
      <div style="height:16px"></div>
    </div>
    <div class="card-item">
      <div class="t">最近流水${isAdmin ? "（全员）" : ""}</div>
      <div style="overflow-x:auto"><table class="usage-table">
        <tr><th>时间</th><th>类型</th>${isAdmin ? "<th>用户</th>" : ""}<th>来源</th><th>tokens</th>${creditsOn ? "<th>积分</th>" : ""}<th>模型</th></tr>
        ${d.recent.map(e => `<tr>
          <td>${esc((e.ts || "").slice(5, 16).replace("T", " "))}</td>
          <td>${e.kind === "topup" ? ic("wallet") + " 充值" : "任务"}</td>
          ${isAdmin ? `<td>${esc(e.user)}</td>` : ""}
          <td>${e.kind === "topup" ? `by ${esc(e.by || "")}` : esc(SRC_TXT[e.source] || e.source || "")}</td>
          <td${e.kind === "topup" ? "" : ` title="输入 ${(e.prompt || 0).toLocaleString()}（其中缓存命中 ${e.cached != null ? e.cached.toLocaleString() : "未统计"}）· 输出 ${(e.completion || 0).toLocaleString()}"`}>${e.kind === "topup" ? "—" : ((e.prompt || 0) + (e.completion || 0)).toLocaleString()}</td>
          ${creditsOn ? `<td>${e.kind === "topup" ? "+" : "-"}${e.credits}</td>` : ""}
          <td>${esc(e.model || "—")}</td>
        </tr>`).join("") || `<tr><td colspan="7" style="color:var(--owb-text-3)">还没有用量记录</td></tr>`}
      </table></div>
    </div>`;
  document.getElementById("acc-logout").onclick = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    location.reload();
  };
  document.getElementById("acc-profile").onclick = () => renderProfile();
  document.getElementById("acc-pass").onclick = () => renderPassword();
  const credOn = document.getElementById("credits-on");
  if (credOn) credOn.onchange = async () => {
    const msg = document.getElementById("credits-on-msg");
    const resp = await fetch("/api/auth/credits-enabled", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credits_enabled: credOn.checked }),
    }).catch(() => null);
    const r = resp ? await resp.json().catch(() => ({})) : {};
    if (resp && resp.ok) {
      creditsOn = !!r.credits_enabled;
      setMsg(msg, "circle-check", creditsOn ? "已开启限额" : "已改成不限额", "ok");
      renderUserChip();
      setTimeout(() => renderAccount(), 700); // 整块重画，把余额/充值那些跟着显示或收起来
    } else { credOn.checked = !credOn.checked; setMsg(msg, "circle-x", r.error || "改不动", "err"); }
  };
  const openReg = document.getElementById("open-reg");
  if (openReg) openReg.onchange = async () => {
    const msg = document.getElementById("open-reg-msg");
    const resp = await fetch("/api/auth/open-register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ open_register: openReg.checked }),
    }).catch(() => null);
    const r = resp ? await resp.json().catch(() => ({})) : {};
    if (resp && resp.ok) { setMsg(msg, "circle-check", openReg.checked ? "已开放注册" : "已关闭注册", "ok"); }
    else { openReg.checked = !openReg.checked; setMsg(msg, "circle-x", r.error || "改不动", "err"); }
  };
  const topupGo = document.getElementById("topup-go");
  if (topupGo) topupGo.onclick = async () => {
    const resp = await fetch("/api/credits/topup", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: document.getElementById("topup-user").value.trim() || undefined, amount: +document.getElementById("topup-amt").value }),
    });
    const r = await resp.json().catch(() => ({}));
    const msg = document.getElementById("topup-msg");
    if (resp.ok) { setMsg(msg, "circle-check", `${r.username} 余额 ${(+r.balance).toLocaleString()}`, "ok"); setTimeout(() => renderAccount(), 900); }
    else { setMsg(msg, "circle-x", r.error || "充值失败", "err"); }
  };
}

// ================= 登录 / 注册 =================
let authMode = "login"; // login | register | pair
let authSetup = false; // 开服第一个账号：要输两遍密码、建完给一张「记下来」的卡
let canRegister = false; // 管理员开了才给注册入口，省得点进去再被拒
/**
 * 邀请码：管理后台生成、发给人、人拿它注册——这条路后端一直是通的
 * （POST /api/auth/register 收 invite），但登录框上从来就没有填它的地方。
 * 结果是企业版最主要的那条开户路径在界面上根本走不通：管理员把码发过去，
 * 对方打开页面只看到用户名和密码两个框；更糟的是自助注册按安全默认是**关**的，
 * 「注册一个」那行字压根不显示，他连注册页都进不去。
 *
 * 所以这里做三件事：
 *   1. 注册时多一个邀请码框；
 *   2. 「有邀请码？」这个入口跟 open_register 无关，永远在——邀请码本来就是绕开自助注册的那条路；
 *   3. 认 URL 上的 ?invite=xxxx，管理后台复制出去的是一条链接，点开就已经填好了。
 */
let invitePrefill = "";
let pairPrefill = "";
function showAuth(setup) {
  try {
    const u = new URL(location.href);
    invitePrefill = (u.searchParams.get("invite") || "").trim();
    pairPrefill = (u.searchParams.get("pair") || "").trim();
    if (invitePrefill || pairPrefill) {
      // 码留在地址栏上，刷新一次又走一遍、分享链接时还会把码带出去。读完就擦掉。
      // 配对码尤其不能留：它是一把能直接开门的钥匙，而地址栏是这台设备上最公开的地方
      u.searchParams.delete("invite");
      u.searchParams.delete("pair");
      history.replaceState(null, "", u.pathname + (u.search || "") + u.hash);
    }
  } catch {}
  authMode = pairPrefill ? "pair" : setup || invitePrefill ? "register" : "login";
  applyAuthMode(setup);
  document.getElementById("auth-mask").classList.add("show");
  setTimeout(() => document.getElementById(authMode === "pair" ? "auth-pair" : "auth-user").focus(), 50);
}
function applyAuthMode(setup) {
  const reg = authMode === "register";
  const pair = authMode === "pair";
  const inv = document.getElementById("auth-invite");
  // 配对模式下把用户名密码收起来——这条路的全部意义就是**不用**在这台设备上敲密码。
  // 两个框还摆在那儿，人多半还是会去填，那这个功能就白做了
  document.getElementById("auth-user").style.display = pair ? "none" : "";
  document.querySelector(".auth-pw").style.display = pair ? "none" : "";
  const pc = document.getElementById("auth-pair");
  const pn = document.getElementById("auth-pair-name");
  pc.style.display = pair ? "" : "none";
  pn.style.display = pair ? "" : "none";
  if (pair && pairPrefill && !pc.value) pc.value = pairPrefill;
  // pair 要排在 setup 前面，跟上面那行 authMode 的优先级保持一致。
  // 顺序反过来会出这么一幕（真浏览器里量到的）：服务器刚重装、一个账号都还没有，
  // 有人从手机历史里点开旧的配对链接 —— 底下那半张脸已经是配对表单了
  // （用户名密码都收起来了、码也填好了、按钮写着「连接」），
  // 上面标题却还在说「创建管理员账号」，副标题教人怎么开管理员号。两句话互相打架。
  authSetup = !!setup && !pair;
  document.getElementById("auth-pass2").style.display = authSetup ? "" : "none";
  const ownerNote = document.getElementById("auth-owner-note");
  ownerNote.style.display = authSetup ? "" : "none";
  if (authSetup) ownerNote.innerHTML = `<div><b>这个账号是超级管理员。</b>模型 Key、成员、企业设置都归它管，一台服务只有一个。</div><div>请把用户名和密码记好。这里没有邮箱找回，忘了只能到这台机器上用命令重置。</div>`;
  document.getElementById("auth-title").textContent = pair ? "用配对码连接" : setup ? "创建超级管理员账号" : reg ? "注册" : "登录";
  document.getElementById("auth-sub").textContent = pair
    ? "在已登录的电脑上打开 设置 → 安全 → 远程访问，生成配对码填这里。"
    : setup
    ? "首次使用：第一个注册的账号就是超级管理员"
    : reg
    ? invitePrefill
      ? "用管理员给你的邀请码开号，角色和部门都按他设好的来"
      : creditsOn ? "新账号默认为成员（1000 积分）" : "新账号默认为成员"
    : "登录后使用你自己的任务历史";
  document.getElementById("auth-go").textContent = pair ? "连接" : reg ? "注册并登录" : "登录";
  authUserHint();
  // 首次建管理员那次不要邀请码：那会儿一个组织都还没有，没人能给他发码
  inv.style.display = reg && !setup ? "" : "none";
  // 自助注册开着的时候邀请码是可选的，得在框里说明白——不然人看见个空框就以为自己缺了什么东西
  inv.placeholder = canRegister && !invitePrefill ? "邀请码（没有就留空）" : "邀请码（管理员给你的）";
  if (reg && invitePrefill && !inv.value) inv.value = invitePrefill;
  document.getElementById("auth-invite-hint").style.display = reg && !setup && invitePrefill ? "" : "none";
  document.getElementById("auth-alt").style.display = setup || pair || !canRegister ? "none" : "";
  document.getElementById("auth-alt").innerHTML = reg
    ? '已有账号？<a id="auth-switch">去登录</a>'
    : '还没有账号？<a id="auth-switch">注册一个</a>';
  document.getElementById("auth-switch")?.addEventListener("click", () => { authMode = reg ? "login" : "register"; applyAuthMode(false); });
  // 自助注册关着也要留这条路：邀请码是管理员一个一个发的，本来就不该受那个开关管
  const ia = document.getElementById("auth-invite-alt");
  ia.style.display = setup || reg || pair ? "none" : "";
  ia.innerHTML = '有邀请码？<a id="auth-invite-go">用邀请码注册</a>';
  document.getElementById("auth-invite-go")?.addEventListener("click", () => {
    authMode = "register";
    applyAuthMode(false);
    setTimeout(() => document.getElementById("auth-invite").focus(), 30);
  });
  // 首次建管理员那次不显示这条：一个用户都还没有，谁也生不出配对码
  const pa = document.getElementById("auth-pair-alt");
  pa.style.display = setup ? "none" : "";
  pa.innerHTML = pair
    ? '<a id="auth-pair-back">用账号密码登录</a>'
    : '在手机或别的电脑上？<a id="auth-pair-go">用配对码连接</a>';
  pa.querySelector("#auth-pair-go")?.addEventListener("click", () => {
    authMode = "pair";
    applyAuthMode(false);
    setTimeout(() => document.getElementById("auth-pair").focus(), 30);
  });
  pa.querySelector("#auth-pair-back")?.addEventListener("click", () => {
    authMode = "login";
    applyAuthMode(false);
    setTimeout(() => document.getElementById("auth-user").focus(), 30);
  });
  // 忘了密码。**没有「发一封重置邮件」这条路**——本项目默认装在你自己的电脑或自己的 VPS 上，
  // 为一个一年用两次的功能接一整套 SMTP、发信域名、反垃圾记录，代价和攻击面都不划算
  // （那条重置链接本身就是一把能登进来的钥匙，它会躺在邮箱里）。
  // 所以这里不摆一个点了没反应的「发送重置邮件」按钮，而是直说该去哪儿、敲哪一句。
  // 只在登录态显示：注册和首次建管理员时还没有密码可忘，配对那条路压根不用密码。
  const fa = document.getElementById("auth-forgot-alt");
  const fh = document.getElementById("auth-forgot-hint");
  fa.style.display = setup || reg || pair ? "none" : "";
  if (setup || reg || pair) fh.style.display = "none";
  fa.innerHTML = '忘了密码？<a id="auth-forgot-go">改回来的办法</a>';
  fa.querySelector("#auth-forgot-go")?.addEventListener("click", () => {
    const open = fh.style.display === "none";
    fh.style.display = open ? "" : "none";
    if (open) fh.innerHTML = forgotHintHtml();
  });
  document.getElementById("auth-err").textContent = "";
  // 换模式 = 这一次登录重来。上一次输到一半的二次验证状态不能跟过来——
  // 留着的话，人去注册页转一圈回来，框还摆在那儿，他会以为新账号也要填码
  twoFaStep = false;
  document.getElementById("auth-code").value = "";
  document.getElementById("auth-code").style.display = "none";
  document.getElementById("auth-code-hint").style.display = "none";
}
/**
 * 「忘了密码怎么办」那段话。
 *
 * 两种人会点开它，答案不一样，所以两句都得写：
 *   · 服务器就是自己这台 —— 开个终端敲一句就完事；
 *   · 用的是同事/公司的服务器 —— 自己敲不了，得找管理员在后台重置。
 * 只写前一句，第二种人会去翻一个他根本没有权限碰的终端；只写后一句，
 * 一个人单机用的时候就没有任何出路了（而这恰恰是最常见的装法）。
 */
function forgotHintHtml() {
  // 每句话单独一行、命令单独一块：一来照着敲不容易抄错，二来切英文时整句整句地换，
  // 不会出现「半句中文半句英文」——i18n 换的是文本节点，句子被标签劈开就会劈着翻。
  return `<div>在跑着这个服务的那台电脑上开个终端，敲一句：</div>
    <code>openworkbuddy passwd your-username</code>
    <div>会显示一个新密码，登录后到「设置 → 账号」改掉。</div>
    <div>用别人的服务器？请管理员在后台「成员」里重置。</div>
    <div>忘了用户名、不知道谁是超级管理员？敲这句查：</div>
    <code>openworkbuddy owner</code>
    <div>手机也丢了、二次验证进不去？在同一台机器上再敲一句这个：</div>
    <code>openworkbuddy 2fa your-username --off</code>`;
}
/**
 * 登录到了第二步没有：密码对了、还差一个 6 位码。
 *
 * 这一步是**后端说了算**的：密码对但没给码的时候它回 401 + `need_2fa`，这边才把框摆出来。
 * 前端自己猜不得——「这个账号开没开二次验证」得等密码对了才能说，一上来就把框画出来，
 * 等于拿账号名去问服务器「他开了吗」，撞库的人最想先知道的就是这个。
 */
let twoFaStep = false;
async function submitAuth() {
  if (authMode === "pair") return submitPair();
  const username = document.getElementById("auth-user").value.trim();
  const password = document.getElementById("auth-pass").value;
  const invite = document.getElementById("auth-invite").value.trim();
  const code = document.getElementById("auth-code").value.trim();
  const errEl = document.getElementById("auth-err");
  if (!username || !password) { errEl.textContent = "用户名和密码都要填"; return; }
  if (twoFaStep && !code) { errEl.textContent = "把验证器上的 6 位数字填进来"; return; }
  if (authSetup && password !== document.getElementById("auth-pass2").value) { errEl.textContent = "两次输入的密码不一样，再看一眼"; return; }
  const reg = authMode === "register";
  const go = document.getElementById("auth-go");
  go.disabled = true; // scrypt 要算一会儿，不锁住的话用户会连点，服务端那边就多几次限流计数
  const resp = await fetch(reg ? "/api/auth/register" : "/api/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(reg && invite ? { username, password, invite } : code ? { username, password, code } : { username, password }),
  }).catch(() => null);
  go.disabled = false;
  const d = resp ? await resp.json().catch(() => ({})) : {};
  if (resp && resp.ok) {
    // 恢复码剩几条，后端顺手写在响应头上。用掉一条就提醒一次——
    // 剩 0 条的时候手机再丢一次就真进不来了，而这件事没人会主动去查
    const left = resp.headers.get("X-Recovery-Left");
    if (left !== null) { try { sessionStorage.setItem("owb-recovery-left", left); } catch {} }
    if (authSetup) return showOwnerSaved(username);
    return location.reload(); // 带上 cookie 重新初始化整个界面（最省事也最不易漏）
  }
  if (d.need_2fa) {
    const codeEl = document.getElementById("auth-code");
    const first = !twoFaStep;
    twoFaStep = true;
    codeEl.style.display = "";
    document.getElementById("auth-code-hint").style.display = "";
    document.getElementById("auth-go").textContent = "验证并登录";
    // 码错了就把框清空：留着上一次那六位数，人多半会直接再点一次按钮，
    // 白撞一次限流计数（而二次验证的错码是**计次**的）
    if (!first) codeEl.value = "";
    codeEl.focus();
    // 第一次进这一步不算「错」，只是还差一步，别用红字吓人
    errEl.textContent = first ? "" : (d.error || "验证码不对");
    if (first) document.getElementById("auth-code-hint").scrollIntoView?.({ block: "nearest" });
    return;
  }
  // 每种失败都得说出是哪种：服务端给了原话就照着说；没给的分清是没连上、还是服务出了状况
  const what = reg ? "注册" : "登录";
  errEl.textContent = d.error || (!resp ? `没连上服务，${what}没成功` : `${what}没成功：服务返回 ${resp.status}`);
  document.getElementById("auth-user-hint").style.display = "none"; // 红字已经说了，下面那行灰字别再说一遍
  // 「要邀请码才能注册」是后端在自助注册关着时的原话——那就把那个框摆出来给他填
  if (/邀请码/.test(String(d.error || "")) && authMode === "register") {
    document.getElementById("auth-invite").style.display = "";
    document.getElementById("auth-invite").focus();
  }
}
/**
 * 超级管理员建好了：停在这一页说清楚，再进主界面。
 * 这个账号忘了密码没人能替他重置，而这是他唯一一次会认真看这句话的时机。
 * 用户名写在卡上，密码不写：截图、录屏都可能留下来。
 */
function showOwnerSaved(username) {
  const card = document.querySelector("#auth-mask .auth-card");
  card.innerHTML = `<h2>超级管理员已创建</h2>
    <div class="auth-owner-note">
      <div>用户名：<b translate="no">${esc(username)}</b></div>
      <div>现在把用户名和密码存进密码管理器。</div>
      <div>忘了密码，在运行这个服务的电脑上开终端敲：</div>
      <code translate="no">openworkbuddy passwd ${esc(username)}</code>
      <div>忘了用户名，敲这句查：</div>
      <code translate="no">openworkbuddy owner</code>
    </div>
    <button type="button" id="auth-owner-ok" class="btn-brand" style="width:100%;margin-top:12px">记好了，开始使用</button>`;
  document.getElementById("auth-owner-ok").onclick = () => location.reload();
}
/**
 * 拿配对码换一条设备令牌。
 *
 * 这条路存在的全部理由是**密码不用敲进这台设备**——手机丢了，在电脑上把这台踢掉就完了，
 * 不用改密码、不用把别的设备一起踢下线。
 */
async function submitPair() {
  const errEl = document.getElementById("auth-err");
  const code = document.getElementById("auth-pair").value.trim();
  if (!code) { errEl.textContent = "把电脑上显示的那串码填进来"; return; }
  const go = document.getElementById("auth-go");
  go.disabled = true;
  const resp = await fetch("/api/devices/claim", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, name: document.getElementById("auth-pair-name").value.trim() }),
  }).catch(() => null);
  go.disabled = false;
  const d = resp ? await resp.json().catch(() => ({})) : {};
  if (resp && resp.ok) return location.reload();
  errEl.textContent = d.error || "连不上，稍后再试";
  // 码错了就把框清空并选中：这串是照着敲的，错了多半要整串重敲，
  // 让他在一串敲错的字符里找那一个错字，不如直接给个干净的框
  const pc = document.getElementById("auth-pair");
  pc.select();
}
// 敲的时候自动补上中间那道横杠，并统一成大写：码本身是大写的，
// 手机键盘默认小写，不归一化的话第一次十有八九直接被拒
document.getElementById("auth-pair").addEventListener("input", (e) => {
  const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  e.target.value = raw.length > 4 ? raw.slice(0, 4) + "-" + raw.slice(4) : raw;
});
document.getElementById("auth-pair").addEventListener("keydown", (e) => { if (e.key === "Enter") submitAuth(); });
document.getElementById("auth-pair-name").addEventListener("keydown", (e) => { if (e.key === "Enter" && !imeKey(e)) submitAuth(); });
document.getElementById("auth-go").onclick = submitAuth;
document.getElementById("auth-pass").addEventListener("keydown", (e) => { if (e.key === "Enter") submitAuth(); });
document.getElementById("auth-invite").addEventListener("keydown", (e) => { if (e.key === "Enter") submitAuth(); });
// 注册时填了邮箱：当场说清会拿 @ 前面哪段当用户名，那段当不了的话也当场说，不等点了注册才知道
function authUserHint() {
  const el = document.getElementById("auth-user-hint");
  const v = document.getElementById("auth-user").value.trim();
  const at = v.indexOf("@");
  if (authMode !== "register" || at < 1) { el.style.display = "none"; return; }
  const name = v.slice(0, at);
  el.textContent = /^[\w\u4e00-\u9fa5.-]{2,24}$/.test(name)
    ? `用户名会是「${name}」，登录时填邮箱也行`
    : `「${name}」当不了用户名：要 2-24 位中英文、数字或 _.-`;
  el.style.display = "";
}
document.getElementById("auth-user").addEventListener("input", authUserHint);
document.getElementById("auth-user").addEventListener("keydown", (e) => { if (e.key === "Enter" && !imeKey(e)) document.getElementById("auth-pass").focus(); });
// 看一眼密码。管理员重置出来的是一串随机字符，盲打十有八九要错一次
document.getElementById("auth-eye").onclick = () => {
  const el = document.getElementById("auth-pass");
  const show = el.type === "password";
  el.type = show ? "text" : "password";
  document.getElementById("auth-eye").classList.toggle("on", show);
  document.getElementById("auth-eye").setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
  el.focus();
};

/**
 * 登录成功了，但一步也走不了的两种人：等审核的、被停用的。
 *
 * 后端 authGuard 对他们每一个 /api/* 都回 403（pending / disabled 两个标记），
 * 而界面以前照常把整个工作台画出来——于是他点什么都弹一次报错，
 * 完全看不出自己是「排队中」还是「被踢了」。这里在进工作台之前就把话说清楚。
 */
function showAuthBlocked(status, user) {
  const pending = status === "pending";
  const card = document.querySelector("#auth-mask .auth-card");
  card.classList.add("auth-wait");
  card.innerHTML = `
    <div class="ico${pending ? "" : " bad"}">${ic(pending ? "hourglass" : "circle-x")}</div>
    <h2>${pending ? "在等管理员通过" : "这个账号被停用了"}</h2>
    <div class="sub">${
      pending
        ? `<b>${esc(displayName(user) || "")}</b> 已经注册好了，管理员点头之后就能用。催一下比在这儿刷新快。`
        : `管理员把 <b>${esc(displayName(user) || "")}</b> 停用了。账号和你产出的文件都还在，要用得找管理员把它改回「正常」。`
    }</div>
    <div class="row">
      <button id="auth-blocked-retry">再查一次</button>
      <button id="auth-blocked-out">退出登录</button>
    </div>`;
  document.getElementById("auth-mask").classList.add("show");
  document.getElementById("auth-blocked-retry").onclick = () => location.reload();
  document.getElementById("auth-blocked-out").onclick = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    location.reload();
  };
}

/**
 * 组织开了「强制二次验证」，而这个人还没绑：把绑定页挡在工作台前面。
 *
 * 这道门必须在这儿，不能只靠设置页里那张卡——那一刻后端对他每一个 `/api/*` 都回 403，
 * 工作台画出来也是一屏点什么弹什么错的死界面，而唯一的出路（绑定）恰恰藏在
 * 一个他同样打不开的设置页里。管理员今天把开关一拨，昨天还在正常用的人明天就卡在这儿——
 * 卡住是对的，但得告诉他往哪儿走。
 *
 * 绑定流程本身跟设置页里的是同一段代码（app-06.js 的 renderTwoFactorBox），
 * 传 gate:true 让它绑完整页重来：那一刻起后端才肯放行，半途初始化过的界面不如推倒重画。
 */
function showTwoFactorGate(user) {
  const card = document.querySelector("#auth-mask .auth-card");
  card.classList.add("auth-2fa");
  card.innerHTML = `
    <h2>先绑一下二次验证</h2>
    <div class="sub"><span>你的组织要求所有人都开二次验证。</span><b>${esc(displayName(user) || "")}</b><span> 还没绑，绑完即可使用。</span></div>
    <div id="tfa-box" style="font-size:13px">读取中…</div>
    <div class="alt" style="text-align:left;margin-top:14px">
      <span>绑不了？</span><a id="tfa-gate-out">退出登录</a><span>换账号，或请管理员关闭「强制二次验证」。</span>
    </div>`;
  document.getElementById("auth-mask").classList.add("show");
  document.getElementById("tfa-gate-out").onclick = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    location.reload();
  };
  renderTwoFactorBox(card.querySelector("#tfa-box"), { gate: true });
}

/**
 * 登录卡最底下那行授权说明。
 *
 * 登录页是每个用这套软件的人都一定会经过的一屏（管理员发邀请链接过来的同事也一样），
 * 「个人非商用免费、公司和个人商用要买授权」写在这里，比只写在「关于」页里有用得多。
 * 买过授权的换成一句「已授权给 某某」：对他们是确认，对来访的人是交代。
 * 授权方的名字来自服务端读出的授权码，一律走 textContent，不拼进 HTML。
 */
function renderAuthLicense(lic) {
  const el = document.getElementById("auth-lic");
  if (!el) return; // 等审核 / 二次验证那几屏会把整张卡换掉，这一行跟着没了，不用补
  el.textContent = "";
  const link = () => Object.assign(document.createElement("a"), {
    href: "https://github.com/CatCatUncle/openworkbuddy/blob/main/COMMERCIAL-LICENSE.md",
    target: "_blank", rel: "noopener", textContent: "授权说明",
  });
  if (lic && lic.licensed && lic.licensee) {
    el.append("已授权给 ", Object.assign(document.createElement("b"), { textContent: String(lic.licensee) }));
  } else if (lic && lic.expired && lic.licensee) {
    // 到期了照样能用（没有功能锁），但得让人知道，续不续由他们自己定
    el.append(Object.assign(document.createElement("b"), { textContent: String(lic.licensee) }), " 的商业授权已到期 · ", link());
  } else {
    el.append("个人非商用免费 · 公司和个人商用需授权 · ", link());
  }
}

async function initAuth() {
  const st = await fetch("/api/auth/state").then(r => r.json()).catch(() => null);
  if (!st) return; // 服务器没起来时不挡界面
  renderAuthLicense(st.license);
  canRegister = !!st.open_register;
  creditsOn = !!st.credits_enabled;
  if (!st.authed) { showAuth(st.users === 0); return; }
  // 登录了不等于用得了：待审核 / 已停用的人到此为止，后面那一整套初始化全是白跑
  if (st.status === "pending" || st.status === "disabled") return showAuthBlocked(st.status, st.user);
  // 强制二次验证还没绑：同理，后面那一整套初始化全是白跑（每一条都会 403）
  if (st.need_2fa_setup) return showTwoFactorGate(st.user);
  currentUser = st.user;
  renderUserChip();
  // 助理身份要在第一条消息渲染之前就位，否则头像会先闪一下默认值
  assistant = { ...assistant, ...(await fetch("/api/assistant").then(r => r.json()).catch(() => null) || {}) };
  applyAssistantIdentity();
  // 每人一份任务历史：切到带用户名的 key。旧键名按「先私有后公共」认一次就搬走：
  //   owb_sessions          —— 改名后、还没分账号那阵的公共列表
  //   wb_sessions:<用户名>  —— 改名前的私有列表（前缀退休了，浏览器里还留着）
  //   wb_sessions           —— 更早的公共列表
  // 这一段是一次性的：不认这几个旧名字，老用户升上来侧边栏的任务历史会整个空掉。
  SESS_KEY = "owb_sessions:" + st.user.username;
  if (!localStorage.getItem(SESS_KEY)) {
    for (const k of ["owb_sessions", "wb_sessions:" + st.user.username, "wb_sessions"]) {
      const v = localStorage.getItem(k);
      if (v) { localStorage.setItem(SESS_KEY, v); localStorage.removeItem(k); break; }
    }
  }
  sessions = JSON.parse(localStorage.getItem(SESS_KEY) || "[]");
  attnRestoreUnread();
  renderHistory();
  refreshLanes(); // 登录后服务端才知道你是不是这台机器的主人——终端那条线只对主人可见
  await mergeServerSessions();
  await openLinkedSession();
  maybeOnboard();
}
// 桌面壳把任务链接交回已有窗口，不刷新整个工作台。
window.addEventListener("owb-open-session", async (event) => {
  const sid = typeof event.detail === "string" ? event.detail : "";
  if (!/^[\w-]{1,80}$/.test(sid) || sessionId === sid) return;
  if (!sessions.some((s) => s.id === sid)) await mergeServerSessions();
  if (sessionId === sid) return;
  if (!sessions.some((s) => s.id === sid)) { toast("这个任务已经不在了", "circle-x"); return; }
  await openSession(sid);
});
/** 兼容任务链接里的 ?s=会话号：打开后擦掉参数，刷新不再跳一次。 */
async function openLinkedSession() {
  let sid = "";
  try {
    const u = new URL(location.href);
    const shared = u.searchParams.get("shared") || "";
    if (/^[A-Za-z0-9_-]{43}$/.test(shared)) { location.replace("/shared.html#" + shared); return; }
    if (!u.searchParams.has("s")) return;
    sid = u.searchParams.get("s") || "";
    u.searchParams.delete("s");
    history.replaceState(null, "", u.pathname + (u.search || "") + u.hash);
  } catch { return; }
  if (!/^[\w-]{1,80}$/.test(sid)) return;
  // 只开自己侧栏里有的：删掉了的、别人的，打开也是一片「没找到」
  if (!sessions.some((s) => s.id === sid)) { toast("这个任务已经不在了", "circle-x"); return; }
  await openSession(sid);
}

/**
 * 把服务端那份任务历史并回侧栏。
 *
 * 侧栏列表一直只存在 localStorage 里，对话本体却在服务端 data/sessions/。于是「清了浏览器缓存 /
 * 换台机器打开 / 换个账号先登进来把公共列表继承走 / 改了用户名」任意一件事，侧栏就空了，
 * 用户看到的是「我以前的任务全没了」——其实一条都没丢。以服务端为准补齐，本地只当缓存。
 *
 * 只补不删：本地有、服务端没有的（刚建还没落盘的新任务）原样留着。
 */
async function mergeServerSessions() {
  let rows, filling = false;
  try {
    const d = await fetch("/api/sessions").then(r => r.json());
    rows = Array.isArray(d && d.sessions) ? d.sessions : null;
    filling = !!(d && d.filling);
  } catch { return; }
  if (!rows) return; // 老版本服务端没这个接口：维持原来的纯本地行为，不清空任何东西
  const byId = new Map(sessions.map(s => [s.id, s]));
  let added = 0;
  for (const r of rows) {
    const local = byId.get(r.id);
    if (local) { // 标题在服务端会被模型润色过，本地那条是发第一句时截的 24 字
      const editing = (f) => typeof histEditBusy !== "undefined" && histEditBusy.has(r.id + ":" + f); // 正在存的改名 / 挪项目别被旧值盖回去
      if (r.title && r.title !== "未命名任务" && !editing("title")) local.title = r.title;
      // at 是「最后动过的时候」：别的设备上接着聊过，这边也得跟着排上去、归进「今天」
      if (r.at && !(local.at >= r.at)) local.at = r.at;
      if (r.project && !editing("project")) local.project = r.project; // 以服务端为准：换台机器挪过项目的也认
      if (r.lane) local.lane = r.lane; // 服务端存的那份为准：终端里起的活儿只有它知道
      if (r.engine) local.engine = r.engine; // 顶栏按这条任务最后选过的引擎标本机/云端，不跟当前全局设置漂
      if (typeof pinBusy === "undefined" || !pinBusy.has(r.id)) local.pinned_at = r.pinned_at || undefined; // 置顶以服务端为准，换台机器顶的也认；正在改的那条别被旧值盖回去
      if (typeof r.files === "number") local.files = r.files || undefined;
      continue;
    }
    sessions.push({ id: r.id, title: r.title, at: r.at, project: r.project || undefined, lane: r.lane || undefined, engine: r.engine || undefined, pinned_at: r.pinned_at || undefined, files: r.files || undefined });
    added++;
  }
  sessions.sort((a, b) => (b.at || 0) - (a.at || 0));
  saveSessions();
  renderHistory();
  if (added) console.log(`[历史] 从服务端补回 ${added} 条本机没有的任务`);
  // 升级上来头一回：老会话产出过几个文件，服务端还在后台补。过几秒再并一次，行上的文件图标就齐了
  if (filling && (mergeServerSessions._again = (mergeServerSessions._again || 0) + 1) <= 5) setTimeout(mergeServerSessions, 6000);
}
initAuth();

// ================= 首次开箱：引导填模型 Key =================
// 没 key 的话，用户发第一条消息才会看到一句上游报错，然后完全不知道该去哪儿修。
// 所以登录之后先拦一道；只看服务端回的布尔值，界面上永远不显示已存的 key 原文。
// 「去哪拿 Key」总表：向导和设置页共用（app-05.js 的模型/搜索/IM 面板也从这儿取）。
// 键 = 接口地址（模型）/ 服务商 id（搜索）/ 通道 key（IM）；值 = 直达「创建 API Key」那一页的地址，别指到首页让人自己找。
// 全走 https + 新窗口（桌面版由 setWindowOpenHandler 交给系统浏览器）。加新渠道时这里必须同步补一条，e2e 有闸门盯着。
const KEY_SOURCES = {
  // 大模型：按 base_url
  "https://api.openai.com/v1": { url: "https://platform.openai.com/api-keys", name: "OpenAI" },
  "anthropic": { url: "https://console.anthropic.com/settings/keys", name: "Anthropic" },
  "https://openrouter.ai/api/v1": { url: "https://openrouter.ai/settings/keys", name: "OpenRouter" },
  "https://ark.cn-beijing.volces.com/api/v3": { url: "https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey", name: "火山方舟" },
  "https://dashscope.aliyuncs.com/compatible-mode/v1": { url: "https://bailian.console.aliyun.com/?apiKey=1#/api-key", name: "阿里云百炼" },
  "https://dashscope.aliyuncs.com/api/v1": { url: "https://bailian.console.aliyun.com/?apiKey=1#/api-key", name: "阿里云百炼" },
  "https://api.deepseek.com/v1": { url: "https://platform.deepseek.com/api_keys", name: "DeepSeek" },
  "https://open.bigmodel.cn/api/paas/v4": { url: "https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys", name: "智谱" },
  "https://api.moonshot.cn/v1": { url: "https://platform.moonshot.cn/console/api-keys", name: "Kimi" },
  "https://api.siliconflow.cn/v1": { url: "https://cloud.siliconflow.cn/account/ak", name: "硅基流动" },
  "https://api.minimax.chat/v1": { url: "https://platform.minimaxi.com/user-center/basic-information/interface-key", name: "MiniMax 海螺" },
  "http://localhost:11434/v1": { url: "https://ollama.com/download", name: "Ollama", label: "装 Ollama" },
  // 联网搜索：按服务商 id
  "bocha": { url: "https://open.bochaai.com/", name: "博查" },
  "zhipu": { url: "https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys", name: "智谱" },
  "qiniu": { url: "https://portal.qiniu.com/", name: "七牛云" },
  "tavily": { url: "https://app.tavily.com/home", name: "Tavily" },
  "serper": { url: "https://serper.dev/api-key", name: "Serper" },
  "jina": { url: "https://jina.ai/api-dashboard/", name: "Jina" },
  "brave": { url: "https://api-dashboard.search.brave.com/app/keys", name: "Brave" },
  // 地图（行程卡查地点）：高德要的是「Web服务」那种 Key，控制台建应用时选错平台会一直报 Key 不对
  "amap": { url: "https://console.amap.com/dev/key/app", name: "高德开放平台" },
  // IM：按通道 key
  "feishu": { url: "https://open.feishu.cn/app", name: "飞书开放平台", label: "去开放平台建应用" },
  "qq": { url: "https://q.qq.com/#/app/bot", name: "QQ 开放平台", label: "去开放平台建机器人" },
  "wecom_app": { url: "https://work.weixin.qq.com/wework_admin/frame#apps", name: "企业微信后台", label: "去管理后台建应用" },
  "wechat_mp": { url: "https://mp.weixin.qq.com/", name: "微信公众平台", label: "去公众平台拿凭证" },
};
/** 一个「去拿 Key ↗」小链接；查不到来源时返回空串，调用方原样拼进去就行 */
function keyLink(id, label) {
  const src = KEY_SOURCES[id];
  if (!src) return "";
  return `<a class="get-key" href="${esc(src.url)}" target="_blank" rel="noopener" title="${esc(src.name)}：新窗口打开">${esc(label || src.label || "去拿 Key")}${ic("arrow-up-right")}</a>`;
}
/** 模型渠道的来源 id：Anthropic 官方没有 base_url，按 provider 认 */
function modelKeySource(m) {
  if (!m) return "";
  if (m.base_url && KEY_SOURCES[m.base_url]) return m.base_url;
  return m.provider === "anthropic" || !m.base_url ? "anthropic" : "";
}
const ONB_TIPS = {
  "https://openrouter.ai/api/v1": "一个 Key 通吃几十家模型，国内可直连，新号有免费额度。",
  "https://api.deepseek.com/v1": "国产、便宜、中文强，适合当日常主力。",
  "https://dashscope.aliyuncs.com/compatible-mode/v1": "阿里云通义千问，控制台开通百炼后即可建 Key。",
  "https://open.bigmodel.cn/api/paas/v4": "智谱 GLM，国内直连。",
  "https://api.moonshot.cn/v1": "月之暗面 Kimi，长文档强。",
  "https://api.openai.com/v1": "OpenAI 官方，国内需要网络代理。",
  "https://ark.cn-beijing.volces.com/api/v3": "火山方舟，豆包 / DeepSeek 都在里面。",
  "anthropic": "Anthropic 官方 Claude，国内需要网络代理。",
};
// 搜索服务商：[Key 占位符, 一句话推荐语]。顺序 = 推荐顺序。
// 国内几家排前面：这是个中文产品，开箱第一跳得是在国内连得上的那家，
// 不然新用户第一次搜索就是一次超时，而他还以为是自己装错了
const ONB_SEARCH_NAME = {
  bocha: "博查", zhipu: "智谱", qiniu: "七牛云",
  tavily: "Tavily", serper: "Serper", jina: "Jina", brave: "Brave Search", custom: "自定义接口",
};
const ONB_SEARCH = {
  bocha: ["sk-...", "推荐。国内服务商，专做给大模型用的搜索，中文结果好，有免费额度。"],
  zhipu: ["...", "智谱开放平台的 Web Search，国内直连，跟模型 Key 同一个账号。"],
  qiniu: ["sk-...", "七牛云，封装百度搜索，新用户送额度。"],
  tavily: ["tvly-...", "海外，专给 AI 用的搜索，注册就送每月免费额度，不用绑卡。"],
  serper: ["...", "海外，拿 Google 的结果，中文收录一般。"],
  jina: ["jina_...", "海外，注册送免费额度，结果带网页正文。"],
  brave: ["BSA...", "海外，独立索引、隐私友好；有免费档但要绑卡。"],
  // 设置里一直有这一家，向导里以前没有：用阿里云 IQS、秘塔、自建 SearXNG 的人得先跳过、再去设置里找
  custom: ["可留空", "自己填地址：POST 一个 JSON、回一个结果数组就能接。"],
};
// 多媒体五项的一键预设：[名字, 接口地址, 模型名, 默认音色]，点一下就填好，只剩粘 Key
const ONB_MEDIA_PRESETS = {
  image: [["阿里云百炼 · qwen-image", "https://dashscope.aliyuncs.com/api/v1", "qwen-image"], ["OpenAI · gpt-image-1", "https://api.openai.com/v1", "gpt-image-1"]],
  video: [["阿里云百炼 · 万相", "https://dashscope.aliyuncs.com/api/v1", "wan2.2-t2v-plus"], ["火山方舟 · Seedance", "https://ark.cn-beijing.volces.com/api/v3", "doubao-seedance-2-0-mini-260615"], ["智谱 · CogVideoX", "https://open.bigmodel.cn/api/paas/v4", "cogvideox-3"], ["MiniMax · 海螺", "https://api.minimax.chat/v1", "MiniMax-Hailuo-02"], ["硅基流动 · 万相", "https://api.siliconflow.cn/v1", "Wan-AI/Wan2.2-T2V-A14B"]],
  tts: [["阿里云百炼 · qwen-tts", "https://dashscope.aliyuncs.com/api/v1", "qwen-tts", "Cherry"], ["OpenAI · gpt-4o-mini-tts", "https://api.openai.com/v1", "gpt-4o-mini-tts", "alloy"]],
  vision: [["阿里云百炼 · qwen-vl-max", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-vl-max"], ["OpenAI · gpt-5-mini", "https://api.openai.com/v1", "gpt-5-mini"]],
  // 转写只收说 /audio/transcriptions 的型号（百炼那套是异步任务，没接），所以这里没有百炼
  asr: [["OpenAI · gpt-4o-mini-transcribe", "https://api.openai.com/v1", "gpt-4o-mini-transcribe"], ["硅基流动 · SenseVoice", "https://api.siliconflow.cn/v1", "FunAudioLLM/SenseVoiceSmall"]],
};
// 五类多媒体能力：填的都是「OpenAI 兼容接口地址 + Key + 模型名」，说明只写一句它能干什么。
// 设置里有哪几路，这里就得有哪几路——以前少了转写，想接听写的人得先跳过、再去设置里找
const ONB_MEDIA = [
  ["image", "image", "生图", "配图、海报、封面", "mi"],
  ["video", "clapperboard", "生视频", "短视频、动态封面", "mv"],
  ["tts", "mic", "语音", "配音、播客旁白", "mt"],
  ["vision", "eye", "看图", "读截图、识别图片里的字", "mvi"],
  ["asr", "file-audio", "听写", "录音转文字、出字幕", "ma"],
];
// 本机接口（Ollama、自己起的 whisper 服务）本来就没有 Key，别逼人编一个。跟服务端 chat-models.js 的 isLocalBase 同一张名单
const isLocalBase = (u) => /localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]/.test(String(u || ""));
/**
 * 首次开箱向导：五步走完，大脑必配，其余按需。
 *
 * 为什么是向导而不是一张长表单：新用户不知道「要设置哪些 API」，一口气看到十几个输入框只会关掉。
 * 每一步只问一件事、说清楚它是干什么的、能不能跳过；走完给一张能力清单，没配的随时在设置里补。
 * 走完（或大脑已接上时跳过）会记到服务端，下次打开不再弹；「设置 → 关于」里能再打开。
 */
const ONB_STEPS = [
  ["brain", "brain", "大模型"],
  ["search", "search", "联网搜索"],
  ["media", "palette", "图/视频/语音"],
  ["im", "smartphone", "远程指挥"],
  ["done", "sparkles", "完成"],
];
let onbState = null;
// 「本次窗口先跳过」只记在会话存储里：关窗即忘，下次打开还会提醒。存储被禁（file:// / 隐私模式）时退到内存里，别让向导崩掉
let onbSkipMem = false;
function onbSkipFlag(set) {
  try {
    if (set) sessionStorage.setItem("owb_onb_skipped", "1");
    else return onbSkipMem || sessionStorage.getItem("owb_onb_skipped") === "1";
  } catch { /* 存储不可用 */ }
  if (set) onbSkipMem = true;
  return onbSkipMem;
}

async function maybeOnboard() {
  const st = await fetch("/api/onboarding").then(r => r.json()).catch(() => null);
  if (!st || st.error || !st.models) return;
  // 大脑接上了就不再自动弹。以前还要求"向导也走完过"，可最常见的一条路恰恰是：
  // 在第一步把 Key 填好、后面几步不想配、直接跳过——done_at 永远写不上，于是每次开机再拦一遍。
  // 想再看一遍走 设置 → 关于 → 重新打开新手引导。
  if (!st.needs_setup) return;
  if (!st.can_finish) return; // 这是台服务器级的向导，成员走到最后一步也存不下来，别弹
  if (onbSkipFlag()) return; // 本次窗口内跳过一次就别再烦人
  openOnboarding(); // 不把 st 传进去：真要弹了才值得让服务端去探本机 CLI（which + --version）
}

// 设置 → 关于 里「重新打开新手引导」也走这里；传 st 则直接用已拉好的体检表
/**
 * 向导第一屏顶上那张授权说明卡。
 *
 * 刚装好、第一次打开，是「我属不属于免费那一类」最该被说清楚的时候——等人把它用进公司业务里
 * 半年才知道，就晚了。所以放在第一步最上面，跟政策原文一个口径（COMMERCIAL-LICENSE.md）。
 * 只是一张说明：不加勾选框、不加「我已阅读」，也不单占一步（步骤数有闸门盯着），看完照常往下填 Key。
 * 买过授权的只留一行「已授权给 某某」，不再对他们念一遍条款。
 */
const ONB_LIC_URL = "https://github.com/CatCatUncle/openworkbuddy/blob/main/COMMERCIAL-LICENSE.md";
const ONB_LIC_MAIL = "contact@aijentra.com";
/** 授权状态只看 /api/auth/state 里公开的那一小块；拿不到（断网、老服务端）一律按没授权讲政策 */
function onbLicFetch() {
  return fetch("/api/auth/state").then(r => r.json()).then(d => (d && d.license) || null).catch(() => null);
}
function onbLicCard(lic) {
  if (lic && lic.licensed && lic.licensee) {
    return `<div class="onb-lic ok" id="onb-lic">${ic("circle-check")} 已授权给 <b>${esc(lic.licensee)}</b></div>`;
  }
  const head = lic && lic.expired && lic.licensee
    ? `<b>${esc(lic.licensee)}</b> 的商业授权已到期，功能照常能用`
    : "<b>先看一眼：你属不属于免费的那一类</b>";
  return `<div class="onb-lic" id="onb-lic">
    <div>${ic("scale")} ${head}</div>
    <div>个人非商用，学校、科研、公益、政府机构：免费用。</div>
    <div>公司使用（哪怕只在内部）、个人商用（接单、做付费产品）：要买商业授权。</div>
    <div>公司可以先免费试用 30 天，用到实际业务上就得买。</div>
    <div><b>商业授权只能向作者购买；未经授权商用属侵权，须停止使用并赔偿。</b></div>
    <div><a href="${ONB_LIC_URL}" target="_blank" rel="noopener">授权说明${ic("arrow-up-right")}</a> · <a href="mailto:${ONB_LIC_MAIL}" target="_blank" rel="noopener">${ONB_LIC_MAIL}</a></div>
  </div>`;
}

async function openOnboarding(st) {
  const licP = onbLicFetch(); // 跟体检表并排去拿，不多等一趟
  if (!st || !st.models) st = await fetch("/api/onboarding?probe=1").then(r => r.json()).catch(() => null);
  if (!st || st.error || !st.models) { toast("拿不到配置体检表，服务没起来？"); return; }
  onbState = { st, step: 0, skipped: new Set(), dir: "", lic: await licP };
  renderOnb();
  document.getElementById("onb-mask").classList.add("show");
}
function closeOnboarding() {
  document.getElementById("onb-mask").classList.remove("show");
}
/**
 * 关掉向导 = 这次算走过了。
 *
 * 以前只有走完最后一步才往服务端写 done_at，中途跳过只在 sessionStorage 里记一个本窗口标记——
 * 关掉应用再开就没了。于是"Key 填好、剩下几步跳过"的人每次开机都被再拦一次。
 * 只要大脑已经接上就跟走完一样记一笔；没接上不记，那种情况下一句话都发不出去，下次还得提醒他。
 */
async function dismissOnboarding(msg) {
  const ok = !!(onbState && onbState.st && onbState.st.brain && onbState.st.brain.ok);
  const skipped = [...((onbState && onbState.skipped) || [])];
  onbSkipFlag(true);
  closeOnboarding();
  if (msg) toast(msg);
  if (!ok) return;
  try {
    await fetch("/api/onboarding/done", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skipped }),
    });
  } catch { /* 记不上就下次再问一遍，不挡人 */ }
}
async function onbReload() {
  const st = await fetch("/api/onboarding?probe=1").then(r => r.json()).catch(() => null);
  if (st && st.models) onbState.st = st;
  return onbState.st;
}
function onbGo(step) {
  onbState.step = Math.max(0, Math.min(ONB_STEPS.length - 1, step));
  renderOnb();
}
function onbHead(title, sub, tag) {
  const cls = tag === "必需" ? "must" : tag === "推荐" ? "rec" : "opt";
  return `<div class="onb-h"><h2>${title}</h2><span class="onb-tag ${cls}">${tag}</span></div><div class="sub">${sub}</div>`;
}
function onbFoot(primary, skipTxt) {
  return `<div class="onb-foot">${skipTxt ? `<a id="onb-skip-step">${skipTxt}</a>` : "<span></span>"}<button class="go" id="onb-go">${primary}</button></div>`;
}
function renderOnb() {
  const { st, step } = onbState;
  const stepsEl = document.getElementById("onb-steps");
  // 第一次打开就能换语言：装完才发现全是中文的话，引导等于白走一遍
  const i18n = typeof I18N !== "undefined" ? I18N : null;
  const langBar = i18n ? `<div class="onb-lang" data-i18n-skip>${Object.entries(i18n.LANGS).map(([v, l]) =>
    `<button type="button" data-lang="${v}" class="${i18n.getLang() === v ? "on" : ""}" aria-pressed="${i18n.getLang() === v}">${l}</button>`).join("")}</div>` : "";
  stepsEl.innerHTML = langBar + ONB_STEPS.map(([k, icon, lb], i) =>
    `<div class="onb-step ${i === step ? "cur" : i < step ? "done" : ""}" data-i="${i}"><i>${ic(i < step ? "check" : icon)}</i><span>${lb}</span></div>`).join("");
  stepsEl.style.flexWrap = "wrap";
  stepsEl.querySelectorAll(".onb-lang button").forEach((b) => { b.onclick = (e) => { e.stopPropagation(); i18n.setLang(b.dataset.lang); renderOnb(); }; });
  // 大脑没接上之前不许在步骤条上乱跳：跳过去也是一步都干不了
  stepsEl.onclick = (e) => {
    const el = e.target.closest(".onb-step");
    if (!el || !st.brain.ok) return;
    onbGo(+el.dataset.i);
  };
  const body = document.getElementById("onb-body");
  const k = ONB_STEPS[step][0];
  if (k === "brain") renderOnbBrain(body);
  else if (k === "search") renderOnbSearch(body);
  else if (k === "media") renderOnbMedia(body);
  else if (k === "im") renderOnbIm(body);
  else renderOnbDone(body);
}

// ---------- 第一步：大模型（必需） ----------
// 服务商下拉里「自己填地址」那一项的值；跟已配的模型名、tpl: 模板项都撞不上
const ONB_CUSTOM = "custom:";
/** 接口格式清单以服务端为准（API_FORMATS 只有一份）；老服务端没回就只给最常见的两种 */
function onbApiFormats(st) {
  const f = Array.isArray(st.api_formats) && st.api_formats.length ? st.api_formats : null;
  return f || [{ id: "openai", label: "OpenAI 兼容（最通用）" }, { id: "anthropic", label: "Anthropic 兼容" }];
}
/** 跟服务端 chat-models.js 的 trimEndpoint 同一个规矩：文档里抄来的整条 …/chat/completions 去掉尾巴 */
function onbTrimEndpoint(u) {
  return String(u || "").trim().replace(/\/+$/, "")
    .replace(/\/(chat\/completions|completions|responses|messages)$/i, "")
    .replace(/\/+$/, "");
}
/** 只填了域名（没有路径）——中转站的接口多半挂在 /v1 下，问清单时补一次 */
function onbBareHost(u) {
  try { return !new URL(u).pathname.replace(/\/+$/, ""); } catch { return false; }
}

function renderOnbBrain(body) {
  const { st } = onbState;
  const engs = st.engines || [];
  const installed = engs.filter(e => e.installed);
  body.innerHTML = `
    ${onbLicCard(onbState.lic)}
    ${onbHead("先接上一个大模型", "OpenWorkBuddy 不含模型。填服务商的 Key，或用本机已登录的 Claude Code / Codex。", "必需")}
    ${st.brain.ok ? `<div class="onb-ok" id="onb-brain-ok">${ic("circle-check")} 已接上 <b>${esc(st.brain.name)}</b>${st.brain.model ? ` · ${esc(st.brain.model)}` : ""}<a id="onb-brain-change">换一个</a></div>` : ""}
    <div id="onb-brain-form" ${st.brain.ok ? "hidden" : ""}>
      <div class="onb-seg" id="onb-seg">
        <button type="button" class="on" data-v="cloud">${ic("cloud")} 云端 API</button>
        <button type="button" data-v="local">${ic("laptop")} 本机 Claude Code / Codex${installed.length ? "" : "（未装）"}</button>
      </div>
      <div id="onb-cloud">
        <label class="onb-lb">服务商</label>
        <select id="onb-model">${st.models.map(m =>
          `<option value="${esc(m.name)}" data-url="${esc(m.base_url)}" data-api="${esc(m.api || "")}" data-channel="${esc(m.channel || "")}" data-local="${m.local ? 1 : 0}" data-model="${esc(m.model)}">${esc(m.name)}${m.has_key ? "（已配）" : ""}</option>`).join("")}${
          (st.templates || []).length ? `<optgroup label="${st.models.length ? "新接一家" : "选一家服务商"}">${(st.templates || []).map(t =>
          `<option value="tpl:${esc(t.kind)}" data-kind="${esc(t.kind)}" data-url="${esc(t.base_url)}" data-local="${t.local ? 1 : 0}" data-model="${esc(t.model)}">${esc(t.name)}</option>`).join("")}</optgroup>` : ""}<optgroup label="列表里没有"><option value="${ONB_CUSTOM}" data-url="" data-local="0" data-model="">自己填地址（中转站、自建网关）</option></optgroup></select>
        <div class="onb-tip" id="onb-tip"></div>
        <div id="onb-crow" hidden>
          <label class="onb-lb">接口地址</label>
          <input id="onb-curl" placeholder="https://api.example.com/v1" autocomplete="off" spellcheck="false">
          <label class="onb-lb">接口格式</label>
          <select id="onb-cfmt">${onbApiFormats(st).map(f => `<option value="${esc(f.id)}">${esc(f.label)}</option>`).join("")}</select>
        </div>
        <div id="onb-mrow" hidden>
          <label class="onb-lb">用哪个模型</label>
          <select id="onb-mdl"></select>
          <input id="onb-mdl-custom" placeholder="模型或接入点 ID，例如 ep-… / qwen3:8b" autocomplete="off" spellcheck="false" hidden>
          <div class="onb-tip" id="onb-mdl-tip"></div>
        </div>
        <label class="onb-lb">API Key</label>
        <input id="onb-key" type="password" placeholder="粘贴 API Key" autocomplete="off" spellcheck="false">
        <div id="onb-crow2" hidden>
          <label class="onb-lb">模型名</label>
          <input id="onb-cmodel" list="onb-cmodels" placeholder="照接口文档填，例如 deepseek-chat" autocomplete="off" spellcheck="false">
          <datalist id="onb-cmodels"></datalist>
          <div class="onb-tip" id="onb-ctip"></div>
        </div>
      </div>
      <div id="onb-local" hidden>
        ${installed.length
          ? installed.map((e, i) => `<label class="onb-radio"><input type="radio" name="onb-eng" value="${esc(e.id)}" ${i === 0 ? "checked" : ""}><b>${esc(e.label)}</b><span>${esc(e.version || "已安装")}</span></label>`).join("")
          : `<div class="onb-tip">${engs.length ? engs.map(e => `${esc(e.label)}：未安装${e.install ? `，${esc(e.install)}` : ""}`).join("<br>") : "没检测到本机 CLI"}</div>`}
        ${installed.length ? `<label class="onb-lb">用哪个模型</label>
        <input id="onb-emdl" list="onb-emdls" placeholder="必填，选一个或手填" autocomplete="off" spellcheck="false">
        <datalist id="onb-emdls"></datalist>` : ""}
        <div class="onb-tip">本机 CLI 用它自己的登录，无需 API Key；会发一句测试确认可用。</div>
      </div>
      <div class="err" id="onb-err"></div>
    </div>
    ${onbFoot(st.brain.ok ? "下一步" : "验活并继续", st.brain.ok ? "" : "先跳过，我一会儿去设置里填")}`;

  const form = body.querySelector("#onb-brain-form");
  const seg = body.querySelector("#onb-seg");
  const sel = body.querySelector("#onb-model");
  const keyEl = body.querySelector("#onb-key");
  const tipEl = body.querySelector("#onb-tip");
  const err = body.querySelector("#onb-err");
  const go = body.querySelector("#onb-go");
  let mode = "cloud";
  seg.onclick = (e) => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    mode = b.dataset.v;
    seg.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
    body.querySelector("#onb-cloud").hidden = mode !== "cloud";
    body.querySelector("#onb-local").hidden = mode !== "local";
    err.textContent = "";
  };
  // 已经接上大脑的，默认停在正在用的那条——重新打开向导时第一眼看到的该是「现在跑的是它」，
  // 而不是一条空着 Key 的模板（那读起来像「你什么都还没配」）。
  // 还没接上的才默认第一个没配 Key 的云端模型：那种情况下用户十有八九就是要配它。
  // config 里从此只有真配过的行；一行都没有时默认停在服务商清单第一家（模板项的 value 带 tpl: 前缀）
  const cur = st.brain.ok && st.brain.name ? st.models.find(m => m.name === st.brain.name) : null;
  const first = cur || st.models.find(m => !m.has_key && !m.local) || st.models[0];
  if (first) sel.value = first.name;
  else if ((st.templates || []).length) sel.value = "tpl:" + st.templates[0].kind;
  // 每家都能重选型号。预设可能退役，Key 对应的现有清单才是本次接入的候选。
  const mrow = body.querySelector("#onb-mrow");
  const mdl = body.querySelector("#onb-mdl");
  const mdlCustom = body.querySelector("#onb-mdl-custom");
  const mdlTip = body.querySelector("#onb-mdl-tip");
  const CUSTOM = "__custom__";
  const listed = new Map();
  let modelListSeq = 0, modelListPending = Promise.resolve();
  const pickedModel = () => (mdl.value === CUSTOM ? mdlCustom.value.trim() : mdl.value.trim());
  const syncCustom = () => { mdlCustom.hidden = mdl.value !== CUSTOM; if (!mdlCustom.hidden) setTimeout(() => mdlCustom.focus(), 20); };
  mdl.onchange = () => { mdl.dataset.picked = "1"; syncCustom(); };
  const againLink = ` <a href="#" id="onb-mdl-again">刷新列表</a>`;
  const fillModels = (url, fallback, refetch) => {
    const seq = ++modelListSeq;
    const selected = sel.value;
    const cur = sel.selectedOptions[0];
    const local = cur && cur.dataset.local === "1";
    const key = local ? "" : keyEl.value.trim();
    const preserve = mdl.dataset.picked === "1", prior = pickedModel(), wasCustom = mdl.value === CUSTOM;
    const cacheId = JSON.stringify([selected, url, key]);
    const has = refetch ? undefined : listed.get(cacheId);
    const opt = (id) => (id ? `<option value="${esc(id)}">${esc(id)}</option>` : "");
    const bindAgain = () => {
      const a = mdlTip.querySelector("#onb-mdl-again");
      if (a) a.onclick = (e) => { e.preventDefault(); fillModels(url, pickedModel() || fallback, true); };
    };
    if (has === undefined) {
      mdl.innerHTML = opt(fallback) + `<option value="${CUSTOM}">自己填…</option>`;
      if (preserve && wasCustom) { mdl.value = CUSTOM; mdlCustom.value = prior; }
      mdl.dataset.picked = preserve ? "1" : "";
      syncCustom();
      if (!local && !key) {
        mdlTip.innerHTML = `填 Key 查询。${againLink}`;
        bindAgain(); return;
      }
      mdlTip.textContent = local ? "正在问本机 Ollama 装了哪些模型…" : "正在查询这个账号的模型…";
      modelListPending = fetch("/api/provider-models", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base_url: url, api_key: key, ...(cur.dataset.channel ? { id: cur.dataset.channel } : {}),
          ...(cur.dataset.kind ? { kind: cur.dataset.kind } : {}), ...(cur.dataset.api ? { api: cur.dataset.api } : {}), refresh: !!refetch }),
      }).then((r) => r.json()).catch(() => ({ ok: false }))
        .then((d) => {
          const rows = d && d.ok && Array.isArray(d.models) ? d.models : [];
          const got = rows.filter(m => m.chat !== false && (!m.cap || m.cap === "vision")).map(m => String(m.id || m)).filter(Boolean);
          if (got.length) listed.set(cacheId, got); else listed.delete(cacheId);
          if (seq !== modelListSeq || !mdl.isConnected || sel.value !== selected || (!local && keyEl.value.trim() !== key)) return;
          if (got.length) {
            const keep = pickedModel(), custom = mdl.value === CUSTOM, picked = mdl.dataset.picked === "1";
            mdl.innerHTML = got.map(opt).join("") + `<option value="${CUSTOM}">自己填…</option>`;
            // 用户手选/手填的内容不被迟到的网络响应覆盖；未选择时才用当前清单里的候选。
            if (custom || (picked && !got.includes(keep))) { mdl.value = CUSTOM; mdlCustom.value = keep; }
            else mdl.value = got.includes(keep) ? keep : got[0];
            mdlTip.innerHTML = (local ? `这台机器上装了 ${got.length} 个模型。` : `列出 ${got.length} 个对话候选，需验活确认权限和余额。`)
              + `列表里没有想要的，选「自己填…」。${againLink}`;
            bindAgain(); syncCustom(); return;
          }
          if (!local) {
            mdlTip.innerHTML = `${esc(d && d.why || "没有返回对话候选")}；可手填已开通的模型或 ep- 接入点 ID，再验活。${againLink}`;
          } else {
            const pull = `<code>ollama pull ${esc(fallback || "qwen3:8b")}</code>`;
            mdlTip.innerHTML = d && d.ok
              ? `本机 Ollama 连上了，但一个模型都还没装。在终端跑 ${pull} 拉一个（约 5GB），回来刷新。${againLink}`
              : `没连上本机 Ollama（${esc(url)}）。先在终端跑 <code>ollama serve</code> 把它起起来，再 ${pull}；已装别的可选「自己填…」。${againLink}`;
          }
          bindAgain();
        });
      return;
    }
    mdl.innerHTML = has.map(opt).join("") + `<option value="${CUSTOM}">自己填…</option>`;
    if (preserve && (wasCustom || !has.includes(prior))) { mdl.value = CUSTOM; mdlCustom.value = prior; }
    else mdl.value = has.includes(fallback) ? fallback : has[0];
    mdlTip.innerHTML = (local ? `这台机器上装了 ${has.length} 个模型。` : `列出 ${has.length} 个对话候选，需验活确认权限和余额。`) + againLink;
    bindAgain(); syncCustom();
  };
  // 「自己填地址」：中转站、new-api / one-api、公司内网网关。以前得先跳过这一步、进了界面再去设置里找，
  // 可大脑没接上什么都干不了——最需要这条路的恰恰是第一步
  const crow = body.querySelector("#onb-crow");
  const crow2 = body.querySelector("#onb-crow2");
  const curl = body.querySelector("#onb-curl");
  const cfmt = body.querySelector("#onb-cfmt");
  const cmodel = body.querySelector("#onb-cmodel");
  const cmodels = body.querySelector("#onb-cmodels");
  const ctip = body.querySelector("#onb-ctip");
  const isCustom = () => sel.value === ONB_CUSTOM;
  let listSeq = 0;
  // 地址和 Key 都填了就去问一次它有哪些模型，问到了挂进模型名的下拉提示里；问不到不拦路，照文档手填
  const listCustom = async () => {
    const base = onbTrimEndpoint(curl.value);
    const key = keyEl.value.trim();
    const seq = ++listSeq;
    if (!/^https?:\/\/[^/\s]+/i.test(base)) { cmodels.innerHTML = ""; ctip.textContent = ""; return; }
    const ask = (u) => fetch("/api/provider-models", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ base_url: u, api_key: key, api: cfmt.value }),
    }).then((r) => r.json()).catch(() => ({ ok: false }));
    ctip.textContent = "正在问这个地址有哪些模型…";
    let d = await ask(base);
    if (!(d && d.ok && (d.models || []).length) && onbBareHost(base)) d = await ask(base + "/v1");
    if (seq !== listSeq || !ctip.isConnected) return;
    const ids = (d && d.ok && Array.isArray(d.models) ? d.models : []).map((m) => String(m.id || m)).filter(Boolean);
    cmodels.innerHTML = ids.map((id) => `<option value="${esc(id)}"></option>`).join("");
    ctip.textContent = ids.length ? `这个地址列出了 ${ids.length} 个模型，点模型名一栏可以挑` : "没拿到模型清单，照接口文档把模型名填上";
  };
  curl.onchange = listCustom;
  cfmt.onchange = listCustom;
  keyEl.addEventListener("change", () => {
    if (isCustom()) return listCustom();
    const opt = sel.selectedOptions[0];
    if (opt) fillModels(opt.dataset.url || "", pickedModel() || opt.dataset.model || "", true);
  });
  const syncTip = () => {
    const custom = isCustom();
    crow.hidden = crow2.hidden = !custom;
    if (custom) {
      ++modelListSeq;
      tipEl.textContent = "填中转站或自建网关给你的地址、Key 和模型名。";
      keyEl.disabled = false;
      keyEl.placeholder = "粘贴 API Key（本机接口可不填）";
      mrow.hidden = true;
      setTimeout(() => curl.focus(), 20);
      return;
    }
    const opt = sel.selectedOptions[0];
    const local = !!opt && opt.dataset.local === "1";
    const url = opt ? opt.dataset.url : "";
    const srcId = KEY_SOURCES[url] ? url : (url ? "" : "anthropic");
    tipEl.innerHTML = local
      ? `本地模型不需要 Key，确认 Ollama 已经在跑就行。${keyLink(url)}`
      : `${ONB_TIPS[srcId] || ONB_TIPS[url] || "去这家服务商的控制台拿 API Key。"} ${keyLink(srcId)}`;
    keyEl.disabled = local;
    keyEl.placeholder = local ? "本地模型不用填" : "粘贴 API Key";
    mrow.hidden = false;
    fillModels(url, (opt.dataset.model || "").trim());
  };
  sel.onchange = () => { keyEl.value = ""; mdl.dataset.picked = ""; ++modelListSeq; modelListPending = Promise.resolve(); syncTip(); };
  syncTip();
  // 本机 CLI 也得钉一个型号：不填就不让过，不拿 CLI 自己配置里的默认型号顶上（engines/gate.js）
  const emdl = body.querySelector("#onb-emdl");
  const emdls = body.querySelector("#onb-emdls");
  const syncEng = () => {
    const picked = body.querySelector("input[name=onb-eng]:checked");
    const e = picked ? installed.find(x => x.id === picked.value) : null;
    if (!emdl || !e) return;
    emdls.innerHTML = (e.models || []).map(m => `<option value="${esc(m)}">`).join("");
    emdl.value = e.model || "";
  };
  body.querySelectorAll("input[name=onb-eng]").forEach(r => (r.onchange = syncEng));
  syncEng();
  const chg = body.querySelector("#onb-brain-change");
  if (chg) chg.onclick = () => { form.hidden = false; go.textContent = "验活并继续"; chg.closest(".onb-ok").hidden = true; setTimeout(() => keyEl.focus(), 30); };

  go.onclick = async () => {
    if (form.hidden) return onbGo(1);
    err.textContent = "";
    go.disabled = true;
    try {
      if (mode === "cloud") {
        go.textContent = "正在验活…（发一条真实请求，可能要十几秒）";
        const choice = sel.value, key = keyEl.value;
        if (!isCustom()) await modelListPending;
        if (choice !== sel.value || key !== keyEl.value) { err.textContent = "服务商或 Key 已改变，请重新验活"; return; }
        const wantModel = mrow.hidden ? "" : pickedModel();
        if (!mrow.hidden && !wantModel) { err.textContent = "先选一个模型，或选择「自己填…」填写已开通的型号"; return; }
        if (isCustom() && !curl.value.trim()) { err.textContent = "先把接口地址填上"; curl.focus(); return; }
        if (isCustom() && !cmodel.value.trim()) { err.textContent = "模型名还空着，照这家接口文档填"; cmodel.focus(); return; }
        const r = await fetch("/api/onboarding", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.assign(
            isCustom()
              ? { custom: { base_url: curl.value.trim(), api: cfmt.value, model: cmodel.value.trim() }, api_key: keyEl.value.trim() }
              : sel.value.startsWith("tpl:")
                ? { kind: sel.value.slice(4), api_key: keyEl.value.trim() }
                : { model: sel.value, api_key: keyEl.value.trim() },
            wantModel ? { model_id: wantModel } : {})),
        }).then(r => r.json()).catch(() => ({ ok: false, error: "请求失败，服务没起来？" }));
        if (!r.ok) { err.textContent = r.error || "验活没通过"; return; }
        toast(`已接上 ${r.active_model}`, "circle-check");
      } else {
        const picked = body.querySelector("input[name=onb-eng]:checked");
        if (!picked) { err.textContent = "本机没装 Claude Code / Codex，先装好并登录，或者改用云端 API"; return; }
        const em = emdl ? emdl.value.trim() : "";
        if (!em) { err.textContent = "先填用哪个模型，本机 CLI 也要钉死型号"; if (emdl) emdl.focus(); return; }
        go.textContent = "正在连本机 CLI…（真跑一句话，可能要几十秒）";
        const t = await fetch("/api/engines/test", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: picked.value, options: { model: em } }),
        }).then(r => r.json()).catch(() => ({ ok: false, why: "请求失败" }));
        if (!t.ok) { err.textContent = (t.why || t.error || "连不上") + (t.hint ? `。${t.hint}` : ""); return; }
        const s = await fetch("/api/settings", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agent: { engine: picked.value, engine_options: { [picked.value]: { model: em } } } }),
        }).then(r => r.json()).catch(() => ({ error: "保存失败" }));
        if (s && s.error) { err.textContent = s.error; return; }
        toast(`已切到本机 ${picked.value}`, "circle-check");
      }
      refreshSettingsCache(); // 输入卡片右下角的模型名跟着刷新
      await onbReload();
      onbGo(1);
    } finally {
      go.disabled = false;
      // 别在 finally 里 return：它会把 try 里抛出来的错一起吞掉，验活中途出错时界面静默无反应
      if (go.isConnected) go.textContent = form.hidden ? "下一步" : "验活并继续";
    }
  };
  const skip = body.querySelector("#onb-skip-step");
  if (skip) skip.onclick = () => dismissOnboarding("跳过了。随时可以在 设置 → 模型 里补上 API Key");
  setTimeout(() => { if (!form.hidden) keyEl.focus(); }, 60);
}

// ---------- 第二步：联网搜索（推荐） ----------
function renderOnbSearch(body) {
  const { st } = onbState;
  const sc = st.search || {};
  body.innerHTML = `
    ${onbHead("联网搜索", "让它能查资料、看新闻、核对事实。不填也能搜（走不要 Key 的免费通道），但结果一般。", "推荐")}
    ${sc.has_key ? `<div class="onb-ok">${ic("circle-check")} 已配 <b>${esc(ONB_SEARCH_NAME[sc.provider] || sc.provider)}</b></div>` : ""}
    <label class="onb-lb">搜索服务商</label>
    <select id="onb-sp">${Object.entries(ONB_SEARCH).map(([id, [, tip]], i) =>
      `<option value="${id}">${esc(ONB_SEARCH_NAME[id] || id)}${i === 0 ? "（推荐）" : ""}</option>`).join("")}</select>
    <div class="onb-tip" id="onb-sp-tip"></div>
    <div id="onb-sp-custom" hidden>
      <label class="onb-lb">接口地址（POST）</label>
      <input id="onb-sp-url" placeholder="https://……/search" autocomplete="off" spellcheck="false">
      <label class="onb-lb">问题字段名</label>
      <input id="onb-sp-field" placeholder="query（不填就用它）" autocomplete="off" spellcheck="false">
    </div>
    <label class="onb-lb" id="onb-sp-klb">API Key</label>
    <input id="onb-sp-key" type="password" autocomplete="off" spellcheck="false">
    <div class="err" id="onb-err"></div>
    ${onbFoot(sc.has_key ? "下一步" : "保存并测试", "先跳过，用免费的 DuckDuckGo")}`;
  const sel = body.querySelector("#onb-sp");
  const keyEl = body.querySelector("#onb-sp-key");
  const tip = body.querySelector("#onb-sp-tip");
  const err = body.querySelector("#onb-err");
  const go = body.querySelector("#onb-go");
  const cBox = body.querySelector("#onb-sp-custom");
  const cUrl = body.querySelector("#onb-sp-url");
  const cField = body.querySelector("#onb-sp-field");
  const kLb = body.querySelector("#onb-sp-klb");
  // 服务端认的那家不在这张表里（比这一版前端新）就停在第一家，别让下拉框显示成一片空白
  sel.value = ONB_SEARCH[sc.provider] ? sc.provider : Object.keys(ONB_SEARCH)[0];
  const sync = () => {
    const [ph, t] = ONB_SEARCH[sel.value] || ["", ""];
    const custom = sel.value === "custom";
    keyEl.placeholder = ph;
    tip.innerHTML = custom ? esc(t) : `${t} ${keyLink(sel.value)}`;
    cBox.hidden = !custom;
    kLb.textContent = custom ? "接口 Key（不要鉴权就留空）" : "API Key";
  };
  sel.onchange = sync;
  sync();
  go.onclick = async () => {
    const key = keyEl.value.trim();
    const custom = sel.value === "custom";
    const url = custom ? cUrl.value.trim() : "";
    if (custom ? !url : !key) {
      if (sc.has_key) return onbGo(2);
      err.textContent = custom ? "先把接口地址填上。不想填就点「先跳过」" : "没填 Key。不想填就点「先跳过」";
      return;
    }
    if (custom && !/^https?:\/\/[^/\s]+/i.test(url)) { err.textContent = "接口地址要填完整，http(s) 开头"; return; }
    err.textContent = "";
    go.disabled = true;
    go.textContent = "保存并测试中…";
    try {
      // 自定义那家 Key 可以不填；空着就别发，免得把设置里早先填好的那把冲掉
      const patch = custom
        ? { provider: "custom", custom_url: url, ...(cField.value.trim() ? { custom_query_field: cField.value.trim() } : {}), ...(key ? { custom_key: key } : {}) }
        : { provider: sel.value, [sel.value + "_key"]: key };
      const ok = await saveSettings({ search: patch });
      if (!ok) { err.textContent = lastSaveError || "保存失败"; return; } // 服务端说了原因（如「归平台管理员管」）就别用四个字盖掉
      const r = await fetch("/api/search/test").then(x => x.json()).catch(() => ({ ok: false, error: "请求失败" }));
      if (!r.ok) { err.textContent = r.error || "测试失败"; return; }
      toast(`${r.provider} 可用`, "circle-check");
      await onbReload();
      onbGo(2);
    } finally {
      go.disabled = false;
      if (go.isConnected) go.textContent = sc.has_key ? "下一步" : "保存并测试";
    }
  };
  body.querySelector("#onb-skip-step").onclick = () => { onbState.skipped.add("search"); onbGo(2); };
}

// ---------- 第三步：生图 / 视频 / 语音 / 看图 / 听写（可选） ----------
function renderOnbMedia(body) {
  const { st } = onbState;
  const md = st.media || {};
  body.innerHTML = `
    ${onbHead("生图 · 视频 · 语音 · 看图 · 听写", "按需开通，不填也不影响聊天办公。每项填接口地址、Key、模型名，本机接口不用 Key。", "可选")}
    <div class="onb-rows" id="onb-media">${ONB_MEDIA.map(([k, icon, name, use]) => `
      <div class="onb-row" data-kind="${k}">
        <div class="onb-row-h"><i class="ic">${ic(icon)}</i><div class="tt"><b>${name}</b><span>${use}</span></div>
          <span class="onb-chip ${md[k] ? "ok" : ""}">${md[k] ? "已配" : "未配"}</span>
          <button type="button" class="btn-plain onb-fill" data-kind="${k}">${md[k] ? "修改" : "填写"}</button></div>
        <div class="onb-row-b" hidden>
          <div class="onb-presets">${(ONB_MEDIA_PRESETS[k] || []).map(([nm, base, model, voice]) => `<button type="button" class="onb-preset" data-base="${esc(base)}" data-model="${esc(model)}" data-voice="${esc(voice || "")}">${esc(nm)}</button>`).join("")}<span class="onb-tip onb-preset-src"></span></div>
          <input data-f="base_url" placeholder="接口地址（如 https://api.openai.com/v1）">
          <input data-f="api_key" type="password" placeholder="API Key（本机接口可空）" autocomplete="off">
          <input data-f="model" placeholder="模型名">
          ${k === "tts" ? '<input data-f="voice" placeholder="默认音色（可空）">' : ""}
          <div class="onb-act"><button type="button" class="btn-brand onb-save" data-kind="${k}">保存</button><span class="err"></span></div>
        </div>
      </div>`).join("")}</div>
    ${onbFoot("下一步", "都先不填")}`;
  body.querySelector("#onb-media").onclick = async (e) => {
    const fill = e.target.closest(".onb-fill");
    if (fill) {
      const b = fill.closest(".onb-row").querySelector(".onb-row-b");
      b.hidden = !b.hidden;
      if (!b.hidden) b.querySelector("input").focus();
      return;
    }
    const preset = e.target.closest(".onb-preset");
    if (preset) {
      // 一键填地址 + 模型（音色有默认就一并填），旁边亮出这家的「去拿 Key」；Key 本身还得用户自己粘
      const row = preset.closest(".onb-row");
      const set = (f, v) => { const i = row.querySelector(`input[data-f=${f}]`); if (i && v) i.value = v; };
      set("base_url", preset.dataset.base); set("model", preset.dataset.model); set("voice", preset.dataset.voice);
      row.querySelectorAll(".onb-preset").forEach(b => b.classList.toggle("on", b === preset));
      row.querySelector(".onb-preset-src").innerHTML = keyLink(preset.dataset.base);
      row.querySelector("input[data-f=api_key]").focus();
      return;
    }
    const save = e.target.closest(".onb-save");
    if (!save) return;
    const row = save.closest(".onb-row");
    const kind = save.dataset.kind;
    const err = row.querySelector(".err");
    const patch = {};
    row.querySelectorAll("input[data-f]").forEach(i => { patch[i.dataset.f] = i.value.trim(); });
    // 型号也得有：没有型号服务端落不成模型条目，以前这里放过去，存完亮「已配」其实什么都没存下
    if (!patch.base_url || !patch.model || (!patch.api_key && !isLocalBase(patch.base_url))) { err.textContent = isLocalBase(patch.base_url) ? "接口地址和模型名都要填" : "接口地址、Key、模型名都要填"; return; }
    err.textContent = "";
    save.disabled = true;
    const ok = await saveSettings({ media: { [kind]: patch } });
    save.disabled = false;
    if (!ok) { err.textContent = lastSaveError || "保存失败"; return; }
    const chip = row.querySelector(".onb-chip");
    chip.textContent = "已配";
    chip.classList.add("ok");
    row.querySelector(".onb-fill").textContent = "修改";
    row.querySelector(".onb-row-b").hidden = true;
    (onbState.st.media = onbState.st.media || {})[kind] = true;
  };
  body.querySelector("#onb-go").onclick = () => onbGo(3);
  body.querySelector("#onb-skip-step").onclick = () => { onbState.skipped.add("media"); onbGo(3); };
}

// ---------- 第四步：远程指挥（可选） ----------
function renderOnbIm(body) {
  const { st } = onbState;
  const n = (st.im || {}).configured || 0;
  body.innerHTML = `
    ${onbHead("远程指挥", "手机上在飞书 / 微信 / QQ / 企业微信里 @它就能下任务，跑完结果推回聊天。凭证在「助理设置」里按卡片填，等用顺手了再来也不迟。", "可选")}
    <div class="onb-rows">
      <div class="onb-row"><div class="onb-row-h"><i class="ic">${ic("smartphone")} </i><div class="tt"><b>IM 通道</b><span>飞书 · 微信 · QQ · 企业微信 · 钉钉 · Webhook</span></div>
        <span class="onb-chip ${n ? "ok" : ""}">${n ? `已配 ${n} 个` : "未配"}</span>
        <button type="button" class="btn-plain" id="onb-im-open">去助理设置</button></div>
        <div class="onb-row-b onb-im-src">先去各家开放平台建个应用拿凭证：${["feishu", "qq", "wecom_app", "wechat_mp"].map(k => keyLink(k, KEY_SOURCES[k].name)).join("")}</div></div>
    </div>
    ${onbFoot("下一步", "先不接")}`;
  body.querySelector("#onb-im-open").onclick = async () => {
    // 去填凭证要关掉向导；大脑已接上就顺手记成「走完」，别等人回来再弹一遍
    await finishOnb({ silent: true });
    openModal("settings", "im");
  };
  body.querySelector("#onb-go").onclick = () => onbGo(4);
  body.querySelector("#onb-skip-step").onclick = () => { onbState.skipped.add("im"); onbGo(4); };
}

// ---------- 第五步：完成 ----------
function renderOnbDone(body) {
  const { st, skipped } = onbState;
  const md = st.media || {};
  const mediaN = ONB_MEDIA.filter(([k]) => md[k]).length;
  const imN = (st.im || {}).configured || 0;
  const row = (icon, name, ok, txt, warn) => `<div class="onb-row"><div class="onb-row-h"><i class="ic">${ic(icon)}</i><div class="tt"><b>${name}</b><span>${txt}</span></div><span class="onb-chip ${ok ? "ok" : warn ? "warn" : ""}">${ok ? "✓" : warn ? "未配" : "跳过"}</span></div></div>`;
  body.innerHTML = `
    ${onbHead("都齐了", "这是它现在的能力清单。没配的随时到 设置 里补，这个向导在 设置 → 关于 里还能再打开。", "完成")}
    <div class="onb-rows" id="onb-sum">
      ${row("brain", "大模型", st.brain.ok, st.brain.ok ? `${esc(st.brain.name)}${st.brain.model ? " · " + esc(st.brain.model) : ""}` : "还没接上", true)}
      ${row("search", "联网搜索", st.search.has_key, st.search.has_key ? esc(st.search.provider) : "用免费 DuckDuckGo 顶着", !skipped.has("search"))}
      ${row("palette", "图 / 视频 / 语音 / 看图 / 听写", mediaN > 0, mediaN ? `${mediaN} / ${ONB_MEDIA.length} 项已配` : "都没配", !skipped.has("media"))}
      ${row("smartphone", "远程指挥", imN > 0, imN ? `${imN} 个通道已配` : "没接 IM", !skipped.has("im"))}
    </div>
    <label class="onb-lb">工作目录（成果文件都放这儿）</label>
    <input id="onb-dir" placeholder="${esc(st.workspace_dir || "留空就用默认目录")}">
    <div class="err" id="onb-err"></div>
    ${onbFoot("开始使用", "先跳过")}`;
  body.querySelector("#onb-go").onclick = () => finishOnb({ dir: body.querySelector("#onb-dir").value.trim() });
  // 最后一步以前只有一颗「开始使用」。它一旦失败（没权限、服务端报错），整块全屏遮罩就没有出口了——
  // 没有 ✕、Escape 也不管，刷新还照弹。留一条「先跳过」，这一程就总能走出去。
  body.querySelector("#onb-skip-step").onclick = () => dismissOnboarding();
}

async function finishOnb({ dir, silent } = {}) {
  const st = onbState.st;
  if (!st.brain.ok) {
    // 大脑没接上就没法「走完」，服务端也不会记；只在本次窗口内不再弹
    onbSkipFlag(true);
    closeOnboarding();
    if (!silent) toast("还没接上大模型，随时在 设置 → 模型 里补");
    return false;
  }
  const r = await fetch("/api/onboarding/done", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ skipped: [...onbState.skipped], workspace_dir: dir || undefined }),
  }).then(r => r.json()).catch(() => ({ ok: false, error: "请求失败" }));
  if (!r.ok) {
    const err = document.getElementById("onb-err");
    if (err) err.textContent = r.error || "保存失败";
    return false;
  }
  closeOnboarding();
  if (!silent) toast("配好了，开始干活吧", "circle-check");
  refreshSettingsCache(); // 工作目录名跟着刷新
  return true;
}

// ================= 主区页面视图（助理 / 专家广场 / 模板库，都占主区而不是弹窗） =================
// assistViewOn 保留原名：全站多处用它判断"当前不是在聊天"，改名会牵一大片。
let assistViewOn = false;
let pageKind = null;
let assistTimer = null;
/**
 * 按需把脚本拉进来，只拉一次。
 *
 * 首屏原先要背着无限画布那 686KB 走（joint + dagre + 画布本体），而画布是个标签页——
 * 来聊天的人从头到尾不会点它。现在挪到这儿：点进去那一刻才拿。
 */
const scriptCache = new Map(); // src → Promise
function loadScriptOnce(src) {
  if (scriptCache.has(src)) return scriptCache.get(src);
  const p = new Promise((resolve, reject) => {
    const el = document.createElement("script");
    // 动态插进去的脚本默认谁先下完谁先跑。关掉 async 就按插入的先后跑：画布那几片一起下载、照数组顺序执行
    el.async = false;
    el.src = src;
    el.onload = () => resolve();
    // 失败了要把这条从缓存里删掉，否则第一次没网、之后有网了也永远重试不了
    el.onerror = () => { scriptCache.delete(src); reject(new Error(src)); };
    document.head.appendChild(el);
  });
  scriptCache.set(src, p);
  return p;
}
/**
 * 画布本体按原先的先后切成了几片（各片管什么见 app-07-canvas.js 开头），入口 app-07-canvas.js 排最后。
 * 每一项都写成完整的调用、地址写死在引号里，不收成一串路径再循环拼：
 * repo-hygiene 查「谁都不加载的死文件」、测试按加载顺序把几片拼回去，认的都是这种字面写法。
 */
const CANVAS_SCRIPTS = [
  () => loadScriptOnce("js/app-07-canvas-state.js"),
  () => loadScriptOnce("js/app-07-canvas-viewport.js"),
  () => loadScriptOnce("js/app-07-canvas-nodes.js"),
  () => loadScriptOnce("js/app-07-canvas-board.js"),
  () => loadScriptOnce("js/app-07-canvas-generate.js"),
  () => loadScriptOnce("js/app-07-canvas-inspector.js"),
  () => loadScriptOnce("js/app-07-canvas-compose.js"),
  () => loadScriptOnce("js/app-07-canvas-timeline.js"),
  () => loadScriptOnce("js/app-07-canvas-workspace.js"),
  () => loadScriptOnce("js/app-07-canvas-tools.js"),
  () => loadScriptOnce("js/app-07-canvas.js"),
];
/** 画布那几件。有先后：joint 和 dagre 都得先在，画布本体才认得出它们；本体几片一起下、按数组顺序跑 */
async function loadCanvasDeps() {
  await Promise.all([loadScriptOnce("/vendor/joint/joint.min.js"), loadScriptOnce("/vendor/dagre/dagre.min.js")]);
  await Promise.all(CANVAS_SCRIPTS.map((load) => load()));
}
async function renderCanvasLazy() {
  const page = document.getElementById("assist-page");
  // 只在真要等的时候才摆这行字。已经加载过的话，下一帧就画出来了，
  // 闪一下「正在载入」比直接出来更难受
  if (typeof renderCanvasPage === "undefined" && page) {
    page.innerHTML = `<div style="padding:40px;text-align:center;color:var(--owb-text-3)">正在载入画布…</div>`;
  }
  try {
    await loadCanvasDeps();
  } catch {
    if (page) page.innerHTML = `<div style="padding:40px;text-align:center;color:var(--owb-text-3)">画布没载入成功，刷新页面再试。</div>`;
    return;
  }
  return renderCanvasPage();
}

const PAGE_VIEWS = {
  assist: { icon: "bot", title: "助理模式", keepInput: true, render: () => renderAssistPage() },
  hub: { icon: "puzzle", title: "专家 · 技能 · 连接器", wide: true, render: () => renderHubPage() },
  prompts: { icon: "book-open-text", title: "参考模板库", wide: true, render: () => renderPromptPage() },
  proj: { icon: "folder", title: "项目", wide: true, render: () => renderProjPage() },
  canvas: { icon: "map", title: "无限画布", wide: true, render: () => renderCanvasLazy() },
  autom: { icon: "clock", title: "自动化", wide: true, render: () => renderAutomPage() },
  lib: { icon: "book", title: "资料库", wide: true, render: () => renderLibPage() },
  eval: { icon: "flask-conical", title: "评测", wide: true, render: () => renderEvalPage() },
  trace: { icon: "activity", title: "执行追踪", wide: true, render: () => renderTracePage() },
};
function openPageView(kind) {
  closeSidebar();
  closeChatSearch(false);
  const searchButton = document.getElementById("search-conversation");
  if (searchButton) searchButton.hidden = true;
  const deleteButton = document.getElementById("delete-conversation");
  if (deleteButton) deleteButton.hidden = true;
  const v = PAGE_VIEWS[kind];
  if (!v) return;
  releaseSheetDocuments(chatCol);
  if (typeof renderLibPreview === "function" && renderLibPreview.abort) renderLibPreview.abort.abort();
  // Page views own their preview region. Do not squeeze a library between the
  // previous conversation's preview and its file drawer.
  closePreview(false, { now: true });
  document.getElementById("files-panel").classList.remove("show");
  document.getElementById("toggle-files").style.display = kind === "lib" ? "none" : "";
  if (pageKind === kind) { v.render(); return; } // 同页重进 = 刷新内容
  if (assistTimer) { clearInterval(assistTimer); assistTimer = null; }
  assistViewOn = true;
  pageKind = kind;
  inAssistMode = kind === "assist";
  sessionId = null;
  if (typeof resetTaskBillingScope === "function") resetTaskBillingScope();
  pendingModel = defaultPendingModel();
  // 助理模式的模型选择存在配置里，进页面时读回来。模型已经从列表里删掉了就退回全局默认——
  // 标签跟着一起退，不能标签还写着它、真跑起来却是别的
  if (inAssistMode) {
    const am = settingsCache && settingsCache.assist_model;
    assistModel = am && (settingsCache.models || []).some(m => m.name === am) ? am : undefined;
  }
  updateModelLabel();
  renderGoalCard();
  // 这里必须 innerHTML：图标是内联 svg，textContent 会把标签当字面量打出来
  document.getElementById("session-title").innerHTML = ic(v.icon) + " " + esc(v.title);
  document.querySelector(".input-wrap").style.display = v.keepInput ? "" : "none";
  if (kind === "assist") inputEl.placeholder = "直接给助理发消息，和 IM 里 @它 一样，任务在本机执行…";
  renderHistory();
  document.querySelectorAll(".side-nav .item").forEach(el => el.classList.toggle("active", el.dataset.view === kind || (kind === "assist" && el.id === "ab-head")));
  chatCol.classList.toggle("wide-page", !!v.wide);
  chatCol.innerHTML = '<div class="assist-page" id="assist-page"></div>';
  v.render();
}
function openAssistView() {
  if (pageKind === "assist") return;
  openPageView("assist");
  // 上一趟还没回来就不再叠一趟。2026-09-28 实测连接被占满时请求一排半分钟，每 5 秒一条越排越长
  let busy = false;
  assistTimer = setInterval(async () => {
    if (pageKind !== "assist" || !document.getElementById("im-feed")) { clearInterval(assistTimer); assistTimer = null; return; }
    if (busy) return;
    busy = true;
    try {
      renderAssistFeed(await fetch("/im/log").then(r => r.json()).catch(() => []));
      await updateAssistLive();
    } finally { busy = false; }
  }, 5000);
}
function closeAssistView() {
  if (!assistViewOn) return;
  releaseSheetDocuments(chatCol);
  if (typeof renderLibPreview === "function" && renderLibPreview.abort) renderLibPreview.abort.abort();
  assistViewOn = false;
  pageKind = null;
  document.getElementById("toggle-files").style.display = "";
  inAssistMode = false;
  updateModelLabel(); // 离开助理页，标签立刻换回这个对话自己的模型
  if (assistTimer) { clearInterval(assistTimer); assistTimer = null; }
  document.querySelectorAll(".side-nav .item.active").forEach(el => el.classList.remove("active"));
  chatCol.classList.remove("wide-page");
  document.querySelector(".input-wrap").style.display = "";
  setMode(currentMode); // 还原当前模式的输入提示语
}
async function renderAssistPage() {
  const page = document.getElementById("assist-page");
  if (!page) return;
  const [s, log] = await Promise.all([
    fetch("/im/status").then(r => r.json()).catch(() => null),
    fetch("/im/log").then(r => r.json()).catch(() => []),
  ]);
  if (!s) { page.innerHTML = '<div class="ab-empty">状态读取失败</div>'; return; }
  const f = s.feishu;
  const fOk = f.configured && f.ws.state === "connected";
  const q = s.qq || { configured: false, state: "off" };
  const qOk = q.configured && q.state === "connected";
  // 微信侧靠腾讯回调，本地探不了活，只报配置齐不齐
  const wxChip = (c = {}) => !c.configured ? ["", "未配置"] : !c.callback_ready ? ["err", "缺回调配置"] : ["ok", "等腾讯回调"];
  const il = s.wechat_ilink || { configured: false, state: "off" };
  const ilOk = il.configured && il.state === "connected";
  const chip = (icon, name, cls, st) =>
    `<span class="im-chip"><span class="dot ${cls}"></span>${ic(icon)} ${esc(name)}${st ? " · " + esc(st) : ""}</span>`;
  // 官方的顶栏只列「已连接」的通道，没配的不刷存在感（要配去齿轮里配）
  const rows = [
    ["bird", "飞书", f.configured, fOk, WS_STATE_TXT[f.ws.state] || f.ws.state],
    ["message-circle", "QQ", q.configured, qOk, WS_STATE_TXT[q.state] || q.state],
    ["message-square", "微信", il.configured, ilOk, !il.configured ? "未扫码" : WS_STATE_TXT[il.state] || il.state],
    ["building-2", "企微应用", (s.wecom_app || {}).configured, wxChip(s.wecom_app)[0] !== "err" && (s.wecom_app || {}).configured, wxChip(s.wecom_app)[1]],
    ["megaphone", "公众号", (s.wechat_mp || {}).configured, wxChip(s.wechat_mp)[0] !== "err" && (s.wechat_mp || {}).configured, wxChip(s.wechat_mp)[1]],
    ["briefcase", "企微群推送", s.wecom.configured, s.wecom.configured, "推送已配"],
  ];
  const icons = { feishu: "bird", wechat_ilink: "message-square", wecom_app: "building-2" };
  for (const c of s.connections || []) {
    const status = c.status || {};
    const state = c.type === "feishu" ? status.ws?.state : status.state;
    rows.push([icons[c.type], c.name, status.configured, imConnectionOnline(c),
      c.type === "wecom_app" ? wxChip(status)[1] : WS_STATE_TXT[state] || state || "未连接"]);
  }
  const conn = rows.filter((r) => r[2]);
  page.innerHTML = `
    <div class="im-head">
      <div class="im-strip" style="flex:1;border:0;padding:0;background:none">
        <b style="color:var(--owb-text-2);font-weight:500">已连接：</b>
        ${conn.length
          ? conn.map(([icon, nm, _c, ok, st]) => chip(icon, nm, ok ? "ok" : "err", ok ? "" : st)).join("")
          : '<span style="color:var(--owb-text-3)">还没有连接任何 IM 通道</span>'}
      </div>
      <div class="picker" id="im-model-picker">
        <button class="btn-plain" id="im-model-btn" title="助理与远程消息使用的引擎和模型">${ic("sparkles")}<span id="im-model-label">模型</span>${ic("chevron-down")}</button>
        <div class="picker-menu down" id="im-model-menu"></div>
      </div>
      ${canOpenOnHost() ? `<button class="btn-plain" id="im-open-ws">${ic("folder-open")} 打开所在文件夹</button>` : ""}
      <button class="btn-plain" id="im-cfg">${ic("settings")} 设置</button>
    </div>
    <div class="im-feed" id="im-feed"></div>
    <div style="text-align:center;color:var(--owb-text-3);font-size: 13px;margin-top:8px">下方输入框直接对话，任务在本机执行。微信扫码登录；企微应用和公众号需公网 HTTPS 回调。</div>`;
  setupPicker("im-model-btn", "im-model-menu");
  updateModelLabel(); // 顶栏每次重画都是新元素，标签和菜单当场填上
  page.querySelector("#im-cfg").onclick = () => openModal("settings", "im");
  const imWs = page.querySelector("#im-open-ws");
  if (imWs) imWs.onclick = () => openWorkspaceOnHost(); // 以前这里 fetch 完不接结果：403 之后按钮点了一声不吭
  renderAssistFeed(log);
}
// 助理模式下底部输入框发的消息走 local 通道（与 IM 消息同一条会话流），不新建任务。
// 连发多条时排队串行：两条并发 runTask 会交叉写同一份会话历史
let assistChain = Promise.resolve();
function sendAssistLocal(text) {
  // 模型在按下发送这一刻就定死：排队等前一条跑完期间用户可能已经离开助理页或又改了选择，
  // 到时候再读就跟他发的时候看到的标签对不上了
  const model = currentSessModel() || null;
  assistChain = assistChain.then(() => doAssistLocal(text, model)).catch(() => {});
  return assistChain;
}
/** IM 面板里助理那一侧的头像。以前写死 🤖：用户在设置里改了头像，聊天页变了这里还是机器人。 */
function imBotAva() {
  const b = avatarBits(assistant.avatar, assistant.name);
  return `<div class="im-ava${b.cls ? " " + b.cls : ""}">${b.html}</div>`;
}
async function doAssistLocal(text, model) {
  const feed = document.getElementById("im-feed");
  if (feed) {
    feed.insertAdjacentHTML("beforeend",
      `<div class="im-row usr"><div class="im-col" style="text-align:right"><div class="m">本地 · 用户</div><div class="im-b usr">${esc(text)}</div></div><div class="im-ava">${ic("user")} </div></div>` +
      `<div class="im-row bot" id="im-pending">${imBotAva()}<div class="im-col"><div class="im-b bot">执行中…</div></div></div>`);
    feed.scrollTop = feed.scrollHeight;
  }
  // 等结果期间把「执行中…」气泡变成实时进度（第几步、在用哪个工具），跟飞书状态消息同一份文案
  let liveBusy = false; // 上一问没回来不叠问：连接占满时 1.5 秒一条，越排越长
  const liveT = setInterval(async () => {
    const el = document.querySelector("#im-pending .im-b");
    if (!el || liveBusy) return;
    liveBusy = true;
    const p = await fetch("/im/progress").then(r => r.json()).catch(() => null).finally(() => { liveBusy = false; });
    if (p && p.local_assist && p.local_assist.text && el.isConnected) setMsg(el, "hourglass", p.local_assist.text);
  }, 1500);
  try {
    // 模型标签上显示的是哪个就真用哪个：以前这里不带 model，助理页选了模型也是白选，
    // 跑的还是全局默认——标签说一套、实际跑一套，属于静默换模型
    await fetch("/im/local", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text, model: model || null }) });
  } catch {}
  clearInterval(liveT);
  document.getElementById("im-pending")?.remove();
  const fresh = await fetch("/im/log").then(r => r.json()).catch(() => []);
  const f2 = document.getElementById("im-feed");
  if (f2) { f2._n = -1; renderAssistFeed(fresh); f2.scrollTop = f2.scrollHeight; }
}
// 远程会话（飞书等）有任务在跑时，助理页尾部挂一行实时进度——不用翻手机也知道它在干嘛
async function updateAssistLive() {
  const feed = document.getElementById("im-feed");
  if (!feed) return;
  const p = await fetch("/im/progress").then(r => r.json()).catch(() => null);
  const remote = p ? Object.entries(p).filter(([k, v]) => k !== "local_assist" && v && v.text) : [];
  let el = document.getElementById("im-remote-live");
  if (!remote.length) { el?.remove(); return; }
  // 这行最后是塞进 textContent 的，只能是纯文字，别在这儿放图标
  const CH = { feishu: "飞书", qq: "QQ", wechat_ilink: "微信", wecom_app: "企业微信", webhook: "Webhook" };
  const txt = remote.map(([k, v]) => `${CH[v.channel] || v.channel || k} · ${v.text}`).join("；");
  if (!el) {
    feed.insertAdjacentHTML("beforeend", `<div class="im-row bot" id="im-remote-live"><div class="im-ava">${ic("hourglass")} </div><div class="im-col"><div class="im-b bot" style="color:var(--owb-text-2)"></div></div></div>`);
    el = document.getElementById("im-remote-live");
    if (feed.scrollHeight - feed.scrollTop - feed.clientHeight < 120) feed.scrollTop = feed.scrollHeight;
  }
  el.querySelector(".im-b").textContent = "远程任务执行中 · " + txt;
}
function renderAssistFeed(log) {
  const feed = document.getElementById("im-feed");
  if (!feed) return;
  const CH_TXT = { feishu: "飞书", qq: "QQ", wechat_ilink: "微信", wecom_app: "企业微信", wechat_mp: "公众号", wecom: "企业微信", webhook: "Webhook", local: "本地" };
  const CH_ICON = { feishu: "bird", qq: "message-circle", wechat_ilink: "message-square", wecom_app: "building-2", wechat_mp: "megaphone", local: "laptop" };
  const n = (log || []).length;
  if (feed._n === n) return; // 没有新消息就不重绘，避免打断用户滚动/选中
  feed._n = n;
  const atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 60;
  feed.innerHTML = n
    ? log.slice().reverse().map(m => {
        if (m.dir === "error") return `<div class="im-b error">${ic("triangle-alert")} ${esc(m.text)}</div>`;
        const meta = esc([CH_TXT[m.channel] || m.channel, m.connection, m.dir === "in" ? "用户" : "助理", m.ts.slice(11, 19)].filter(Boolean).join(" · "));
        if (m.dir === "in") {
          return `<div class="im-row usr"><div class="im-col" style="text-align:right"><div class="m">${meta}</div><div class="im-b usr">${esc(m.text)}</div></div><div class="im-ava">${ic(CH_ICON[m.channel] || "link")}</div></div>`;
        }
        // fileLinks 关掉：这一屏在助理设置弹层里，文件链接点开的是它背后那个预览面板，
        // 按下去只会「什么都没发生」
        return `<div class="im-row bot">${imBotAva()}<div class="im-col"><div class="m">${meta}</div><div class="im-b bot a-text">${renderMd(m.text, "", false, "", { fileLinks: false })}</div></div></div>`;
      }).join("")
    : '<div class="ab-empty">还没有对话。直接在下方输入框发条消息，或在飞书/微信里 @机器人。</div>';
  if (atBottom || feed._first === undefined) { feed.scrollTop = feed.scrollHeight; feed._first = 1; }
}


// ================= 项目页（主区：卡片广场 + 模板 + 新建/编辑弹窗） =================
// 这里的「项目」不只是切工作目录：一个项目自带指令（背景/规范）和挂载的专家/技能/连接器。
// 指令会真的进系统提示词（服务端 projectContext），不是摆设。
const PROJ_TEMPLATES = [
  { icon: "clipboard-list", tt: "产品需求全流程", dd: "从需求规划、PRD 到研发测试验收", ins: "这是一个产品研发项目。输出遵守：需求先写用户故事和验收标准；PRD 用「背景/目标/方案/边界/里程碑」结构；技术方案要列出取舍理由；每个交付物开头放一段 3 句话内的摘要。" },
  { icon: "bug", tt: "Bug 跟踪/测试验收", dd: "持续跟踪 Bug，统一测试用例和验收", ins: "这是一个测试与质量项目。报 Bug 必须带：复现步骤、期望结果、实际结果、影响范围、严重级别（P0-P3）。测试用例用表格：编号/前置条件/步骤/期望。验收结论只有「通过/不通过+原因」两种，不许写「基本可用」。" },
  { icon: "package", tt: "项目交付", dd: "管理客户需求、计划、风险和周报", ins: "这是一个对客户的交付项目。所有对外文档开头都要有结论摘要；周报固定三段：本周进展/风险与阻塞/下周计划；风险必须写清楚影响和应对，不许只列现象；涉及排期变化要显式标出来。" },
  { icon: "megaphone", tt: "内容营销", dd: "选题、成稿、多平台分发一条线", ins: "这是一个内容营销项目。选题先给出目标人群和钩子；正文口语化、短句、多分段；每篇产出都附一条一句话摘要和 3 个候选标题；发布渠道不同措辞不同：公众号可长文，小红书要点化+emoji。" },
];
async function renderProjPage({ reuse = false } = {}) {
  const page = document.getElementById("assist-page");
  if (!page) return;
  const seq = page._projSeq = (page._projSeq || 0) + 1;
  if (!(reuse && page.querySelector("#pj-q"))) await refreshProjects();
  if (seq !== page._projSeq || !page.isConnected) return;
  const q = (page._q || "").toLowerCase();
  const mine = projects.filter(p => !q || p.name.toLowerCase().includes(q));
  // 路径从**左边**截。右边那两级（.../工程目录/我的项目）才是分得清谁是谁的部分，
  // 用默认的尾部省略号会把它们全吃掉，剩下一串 /Users/xxx/Library/Application… 谁也认不出来
  const shortDir = (d) => {
    const a = String(d || "").replace(/\\/g, "/").split("/").filter(Boolean);
    return !a.length ? "（还没设目录）" : a.length > 2 ? "…/" + a.slice(-2).join("/") : String(d);
  };
  renderSearchPage(page, `
    <div class="pg-hero"><h1>项目</h1><div class="sub">项目 = 工作目录 + 可选的资料库文件夹（AI 只看得到它）</div></div>
    <div class="hub-head">
      <button class="btn-brand" id="pj-new" style="padding:8px 16px">${ic("plus")}新建项目</button>
      <div class="hub-search" style="margin-left:auto">${ic("search")}<input id="pj-q" placeholder="搜索项目" value="${esc(page._q || "")}"></div>
    </div>
    <div class="hub-sec-title">我的项目</div>
    <div class="tpl-grid" style="margin-bottom:22px">${mine.map(p => `
      <div class="proj-card ${p.name === activeProject ? "active" : ""}" data-name="${esc(p.name)}">
        <div class="tt">${ic("folder-open")} ${esc(p.name)} ${p.name === activeProject ? '<span class="badge">当前</span>' : ""}</div>
        <div class="dd">${p.instructions ? esc(p.instructions.slice(0, 60)) + (p.instructions.length > 60 ? "…" : "") : "还没有写项目指令"}</div>
        <div class="dd sp" title="工作空间：${esc(p.dir || "")}">${ic("folder")}<span class="pth">${esc(shortDir(p.dir))}</span></div>
        <div class="dd sp" title="${p.library_dir ? "这个项目的 AI 只看得到资料库的「" + esc(p.library_dir) + "」这一块" : "这个项目的 AI 能看到整个资料库"}">${ic("book-open-text")}<span class="pth">${p.library_dir ? esc(p.library_dir) : "整个资料库"}</span>${p.created_at ? `<span class="at">${esc(p.created_at.slice(0, 10))}</span>` : ""}</div>
        <div class="ops">
          <a class="link" data-act="open" href="#">${p.name === activeProject ? "去新建任务" : "切换到此项目"}</a>
          <a class="link" data-act="edit" href="#">编辑</a>
          ${projRemovable(p) ? '<a class="link danger" data-act="del" href="#">移除</a>' : ""}
        </div>
      </div>`).join("") || '<div class="hub-empty">没有匹配的项目</div>'}
    </div>
    <div class="hub-sec-title">从模版创建 <span class="sub">带着写好的项目指令开工</span></div>
    <div class="tpl-grid">${PROJ_TEMPLATES.map((t, i) => `
      <div class="proj-card" data-tpl="${i}">
        <div class="tt">${ic(t.icon)} ${esc(t.tt)}</div>
        <div class="dd">${esc(t.dd)}</div>
        <div class="ops"><a class="link" href="#">用这个模版新建${ic("arrow-right")}</a></div>
      </div>`).join("")}
    </div>`, "#pj-q", reuse);
  page.querySelector("#pj-new").onclick = () => openProjEditor(null);
  const qEl = page.querySelector("#pj-q");
  bindPageSearch(qEl, value => { page._q = value; renderProjPage({ reuse: true }); });
  page.querySelectorAll(".proj-card[data-tpl]").forEach(el => el.onclick = (e) => { e.preventDefault(); openProjEditor(null, PROJ_TEMPLATES[+el.dataset.tpl]); });
  page.querySelectorAll(".proj-card[data-name]").forEach(el => el.onclick = async (e) => {
    e.preventDefault();
    const name = el.dataset.name;
    const act = (e.target.closest("a[data-act]") || {}).dataset ? e.target.closest("a[data-act]").dataset.act : "open";
    const proj = projects.find(p => p.name === name);
    if (act === "edit") return openProjEditor(proj);
    if (act === "del") {
      if (!(await askConfirm({ title: `把项目「${name}」从列表移除？`, hint: "只从列表移除，不删硬盘上的文件。", ok: "移除" }))) return;
      const r = await fetch("/api/projects/" + encodeURIComponent(name), { method: "DELETE" }).catch(() => null);
      if (!r || !r.ok) {
        const d = r ? await r.json().catch(() => ({})) : {};
        toast(d.error || "没移除成，再试一次", "circle-x");
      }
      refreshProjects().then(refreshSettingsCache);
      renderProjPage();
      return;
    }
    await switchQuickProject(name);
  });
}

/** 新建/编辑项目弹窗（proj 传 null = 新建；tpl 传模板预填指令） */
async function openProjEditor(proj, tpl) {
  mask.classList.add("show");
  modalBox.classList.add("wide");
  mTitle.textContent = proj ? `编辑项目「${proj.name}」` : "新建项目";
  // 可挂载的专家/技能/连接器清单（挂载=写进项目配置；任务执行时优先用这些）
  let [experts, skills, mcp, lib] = await Promise.all([
    fetch("/api/experts").then(r => r.json()).catch(() => []),
    fetch("/api/skills").then(r => r.json()).catch(() => []),
    fetch("/api/mcp").then(r => r.json()).catch(() => []),
    fetch("/api/library").then(r => r.json()).catch(() => ({})),
  ]);
  // /api/mcp 回的是 { servers, total_tools } 不是数组；这里不容错的话整个弹窗都渲染不出来
  mcp = Array.isArray(mcp) ? mcp : (mcp && Array.isArray(mcp.servers) ? mcp.servers : []);
  if (!Array.isArray(experts)) experts = [];
  if (!Array.isArray(skills)) skills = [];
  const sel = {
    connectors: new Set((proj || {}).connectors || []),
    experts: new Set((proj || {}).experts || []),
    skills: new Set((proj || {}).skills || []),
  };
  // 条目一多一个个点太慢：4 个起带全选/清空，超过 12 个再给个筛选框；全选只管筛出来的那些
  const copyFrom = (projects || []).filter(p => p && p.name !== (proj || {}).name
    && ((p.connectors || []).length || (p.experts || []).length || (p.skills || []).length));
  const pickRow = (key, label, items) => `
    <label>${label} <span class="cnt">（可选，已选 <span id="pk-n-${key}">${sel[key].size}</span>）</span></label>
    ${items.length >= 4 ? `<div class="pk-bar" data-key="${key}">
      ${items.length > 12 ? `<input class="pk-q" placeholder="按名字筛选">` : ""}
      <a href="#" class="link" data-pk="all">全选</a><a href="#" class="link" data-pk="none">清空</a>
      <span class="pk-tip">按住 Shift 点两个，中间一段全选上</span>
    </div>` : ""}
    <div class="picks" data-key="${key}">${items.length
      ? items.map(n => `<span class="pk ${sel[key].has(n) ? "on" : ""}" data-v="${esc(n)}">${esc(n)}</span>`).join("")
      : '<span style="font-size: 13px;color:var(--owb-text-3)">还没有可挂载的条目</span>'}</div>`;
  mBody.innerHTML = `<div class="proj-form">
    <label>项目名称 <span class="cnt"><span id="pj-cnt">0</span>/15</span></label>
    <input id="pj-name" maxlength="15" placeholder="请输入项目名称" value="${esc((proj || {}).name || (tpl || {}).tt || "")}">
    <label>指令
      <select id="pj-tpl" class="cnt" style="float:right;font-size: 13px;padding:2px 6px">
        <option value="">选择模板</option>
        ${PROJ_TEMPLATES.map((t, i) => `<option value="${i}">${esc(t.tt)}</option>`).join("")}
      </select>
    </label>
    <textarea id="pj-ins" rows="5" placeholder="提供当前项目的背景信息和规范，让 AI 的回复更精准、更符合要求。比如：项目目标、团队习惯、风格偏好、输出约束等">${esc((proj || {}).instructions || (tpl || {}).ins || "")}</textarea>
    <label>工作空间目录 <span class="cnt">这个项目的任务产出都落在这儿</span></label>
    ${projectsOwn
      ? `<div class="proj-hint">${proj ? esc(proj.dir || "") : "在你自己的工作目录里单独建一个文件夹"}</div>`
      : `<div class="proj-dir">
      <input id="pj-dir" placeholder="${proj ? "留空＝不改" : "留空＝自动建一个（藏在应用数据目录里，不好找）"}" value="${esc((proj || {}).dir || "")}">
      <button type="button" class="btn-plain" id="pj-pick">选择文件夹</button>
    </div>`}
    <label>挂载资料库 <span class="cnt">只让这个项目的 AI 看见其中一块</span></label>
    <select id="pj-lib">
      <option value="">整个资料库（默认）</option>
      ${(lib.folders || []).map(f => `<option value="${esc(f)}" ${((proj || {}).library_dir || "") === f ? "selected" : ""}>${esc(f)}</option>`).join("")}
      ${((proj || {}).library_dir && !(lib.folders || []).includes(proj.library_dir))
        ? `<option value="${esc(proj.library_dir)}" selected>${esc(proj.library_dir)}（目录已不存在）</option>` : ""}
    </select>
    ${(lib.folders || []).length ? "" : `<div class="proj-hint">资料库现在还是平铺的一层。去<a href="#" class="link" id="pj-to-lib">资料库</a>页建几个文件夹（比如按客户、按项目分），这里就能挑了。</div>`}
    ${copyFrom.length ? `<label>照搬 <span class="cnt">一次带上那个项目挂的连接器、专家、技能</span></label>
    <select id="pj-copy"><option value="">从已有项目照搬选择…</option>${copyFrom.map(p => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join("")}</select>` : ""}
    ${pickRow("connectors", "连接器", mcp.map(m => m.name))}
    ${pickRow("experts", "专家", experts.map(e => e.name))}
    ${pickRow("skills", "技能", skills.map(k => k.name))}
    <div class="foot">
      <span class="hint">切换模版会覆盖当前编辑的指令</span>
      <button class="btn-plain" id="pj-cancel">取消</button>
      <button class="btn-brand" id="pj-ok">确定</button>
    </div>
  </div>`;
  const nameEl = mBody.querySelector("#pj-name"), cntEl = mBody.querySelector("#pj-cnt");
  const syncCnt = () => { cntEl.textContent = nameEl.value.length; };
  nameEl.oninput = syncCnt; syncCnt();
  mBody.querySelector("#pj-tpl").onchange = (e) => {
    const t = PROJ_TEMPLATES[+e.target.value];
    if (t) { mBody.querySelector("#pj-ins").value = t.ins; if (!nameEl.value.trim()) { nameEl.value = t.tt; syncCnt(); } }
  };
  const pkSync = (key) => {
    mBody.querySelectorAll(`.picks[data-key="${key}"] .pk`).forEach(el => el.classList.toggle("on", sel[key].has(el.dataset.v)));
    mBody.querySelector("#pk-n-" + key).textContent = sel[key].size;
  };
  const lastPk = {};
  mBody.querySelectorAll(".picks").forEach(box => box.onclick = (e) => {
    const pk = e.target.closest(".pk");
    if (!pk) return;
    const key = box.dataset.key, v = pk.dataset.v;
    const shown = [...box.querySelectorAll(".pk")].filter(el => !el.hidden);
    const from = shown.indexOf(lastPk[key]), to = shown.indexOf(pk);
    if (e.shiftKey && from >= 0 && to >= 0) {
      // Shift 连选：中间这一段都跟着上一下点成的状态走（上一下是选上就全选上，取消就全取消）
      const on = sel[key].has(lastPk[key].dataset.v);
      shown.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(el => on ? sel[key].add(el.dataset.v) : sel[key].delete(el.dataset.v));
    } else {
      sel[key].has(v) ? sel[key].delete(v) : sel[key].add(v);
    }
    lastPk[key] = pk;
    pkSync(key);
  });
  mBody.querySelectorAll(".pk-bar").forEach(bar => {
    const key = bar.dataset.key, box = mBody.querySelector(`.picks[data-key="${key}"]`);
    const q = bar.querySelector(".pk-q");
    if (q) q.oninput = () => {
      const kw = q.value.trim().toLowerCase();
      box.querySelectorAll(".pk").forEach(el => { el.hidden = !!kw && !el.dataset.v.toLowerCase().includes(kw); });
    };
    bar.onclick = (e) => {
      const a = e.target.closest("[data-pk]");
      if (!a) return;
      e.preventDefault();
      box.querySelectorAll(".pk").forEach(el => {
        if (el.hidden) return;
        a.dataset.pk === "all" ? sel[key].add(el.dataset.v) : sel[key].delete(el.dataset.v);
      });
      pkSync(key);
    };
  });
  const copyEl = mBody.querySelector("#pj-copy");
  if (copyEl) copyEl.onchange = () => {
    const src = copyFrom.find(p => p.name === copyEl.value);
    if (!src) return;
    // 照搬=换成那个项目的选择；这台机器上已经没有的条目不带过来，免得存进去一堆点不掉的名字
    for (const key of ["connectors", "experts", "skills"]) {
      const have = new Set([...mBody.querySelectorAll(`.picks[data-key="${key}"] .pk`)].map(el => el.dataset.v));
      sel[key] = new Set((src[key] || []).filter(v => have.has(v)));
      pkSync(key);
    }
    copyEl.value = "";
  };
  // 桌面版能开系统的文件夹选择框；Web 版没有这个东西，接口回 501，就老老实实让用户敲路径
  const pickEl = mBody.querySelector("#pj-pick");
  if (pickEl) pickEl.onclick = async () => {
    const r = await fetch("/api/pick-folder", { method: "POST" }).then(x => x.json()).catch(() => ({ error: "网络异常" }));
    if (r && r.path) mBody.querySelector("#pj-dir").value = r.path;
    else if (r && r.error) toast(r.error, "circle-x");
  };
  const toLib = mBody.querySelector("#pj-to-lib");
  if (toLib) toLib.onclick = (e) => { e.preventDefault(); mask.classList.remove("show"); openPageView("lib"); };
  mBody.querySelector("#pj-cancel").onclick = () => mask.classList.remove("show");
  mBody.querySelector("#pj-ok").onclick = async () => {
    const name = nameEl.value.trim();
    if (!name) return toast("项目名称不能为空", "circle-x");
    const body = {
      name,
      instructions: mBody.querySelector("#pj-ins").value.trim(),
      dir: projectsOwn ? "" : mBody.querySelector("#pj-dir").value.trim(),
      library_dir: mBody.querySelector("#pj-lib").value,
      connectors: [...sel.connectors], experts: [...sel.experts], skills: [...sel.skills],
    };
    const resp = proj
      ? await fetch("/api/projects/" + encodeURIComponent(proj.name), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      : await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) return toast((data.error || "保存失败"), "circle-x");
    mask.classList.remove("show");
    toast(proj ? "项目已更新" : "项目已创建", "circle-check");
    refreshProjects().then(refreshSettingsCache);
    if (pageKind === "proj") renderProjPage();
  };
}

// ================= 自动化页（定时任务 + 运行记录 + 批量管理 + 模板） =================
const AUTOM_TEMPLATES = [
  { icon: "newspaper", tt: "每日 AI 新闻晨报", cron: "0 9 * * *", task: "搜索过去 24 小时内 AI 行业的重要新闻（新模型、产品、融资、政策），挑 5-8 条真实可查的，生成一份 Markdown 晨报，每条附来源链接。" },
  { icon: "notebook-pen", tt: "每周五工作周报", cron: "0 17 * * 5", task: "读取本周工作目录里新增/修改的成果文件，按「本周进展 / 问题与风险 / 下周计划」三段生成一份周报，进展要具体到产出物。" },
  { icon: "wrench", tt: "每小时网站巡检", cron: "0 * * * *", task: "用 fetch_url 检查以下网址是否能正常打开、响应是否异常（先在这里填上你的网址）：https://example.com 。异常时写清楚状态码和现象。" },
  { icon: "eraser", tt: "每周清理临时文件", cron: "0 10 * * 1", task: "列出工作目录里超过 7 天没动过的 .tmp/.log/中间产物文件，汇总成清单报告（只报告，不要直接删除）。" },
];
const automState = { tab: "tasks", q: "", bulk: false, sel: new Set(), editing: null, runTaskId: "" };
function buildCronFrom(root) {
  const freq = root.querySelector("#sf-freq").value;
  const t = (root.querySelector("#sf-time").value || "09:00").split(":");
  const m = +t[1] || 0, h = +t[0] || 9;
  switch (freq) {
    case "daily": return `${m} ${h} * * *`;
    case "workday": return `${m} ${h} * * 1-5`;
    case "weekly": return `${m} ${h} * * ${root.querySelector("#sf-dow").value}`;
    case "monthly": return `${m} ${h} ${root.querySelector("#sf-dom").value} * *`;
    case "hourly": return `${m} * * * *`;
    case "half-hour": return `*/30 * * * *`;
    case "custom": return root.querySelector("#sf-cron").value.trim();
  }
}
/** 反推：已有 cron 回填到表单（编辑时用；反推不出来就落到自定义档） */
function cronToForm(root, cron) {
  const set = (id, v) => { root.querySelector(id).value = v; };
  const m = (cron || "").match(/^(\d+) (\d+) (\S+) \* (\S+)$/);
  const time = m ? `${m[2].padStart(2, "0")}:${m[1].padStart(2, "0")}` : "09:00";
  if (cron === "*/30 * * * *") set("#sf-freq", "half-hour");
  else if (/^\d+ \* \* \* \*$/.test(cron)) { set("#sf-freq", "hourly"); set("#sf-time", `09:${cron.split(" ")[0].padStart(2, "0")}`); }
  else if (m && m[3] === "*" && m[4] === "*") { set("#sf-freq", "daily"); set("#sf-time", time); }
  else if (m && m[3] === "*" && m[4] === "1-5") { set("#sf-freq", "workday"); set("#sf-time", time); }
  else if (m && m[3] === "*" && /^\d$/.test(m[4])) { set("#sf-freq", "weekly"); set("#sf-dow", m[4]); set("#sf-time", time); }
  else if (m && /^\d+$/.test(m[3]) && m[4] === "*") { set("#sf-freq", "monthly"); set("#sf-dom", m[3]); set("#sf-time", time); }
  else { set("#sf-freq", "custom"); set("#sf-cron", cron || ""); }
  root.querySelector("#sf-freq").onchange();
}
async function renderAutomPage({ reuse = false } = {}) {
  const page = document.getElementById("assist-page");
  if (!page) return;
  const seq = page._automSeq = (page._automSeq || 0) + 1;
  const st = automState;
  if (st.tab === "runs") return renderAutomRuns(page);
  const { list, error } = reuse && page.querySelector("#at-q") && page._automList
    ? { list: page._automList, error: null } : await getList("/api/schedules");
  if (seq !== page._automSeq || !page.isConnected) return;
  // 服务端说了不给（多人服务器上定时任务归平台管理员），就把这句话摆出来。
  // 以前这儿直接 list.filter，403 的那个对象一进来整页就断在半空，白屏。
  if (error) {
    page._automList = null;
    page.innerHTML = `<div class="hub-empty">${ic("clock")} 自动化<br><br>${esc(error)}<br><br><span style="font-size: 13px">定时任务用服务器额度，由平台管理员管理。<br>自己的活直接在对话里说。</span></div>`;
    return;
  }
  page._automList = list;
  const q = st.q.toLowerCase();
  const match = list.filter(t => !q || t.name.toLowerCase().includes(q) || t.task.toLowerCase().includes(q));
  const on = match.filter(t => t.enabled), off = match.filter(t => !t.enabled);
  const statusOf = (t) => t.running ? { key: "run", text: "执行中…" }
    // 只跑一次的响过之后是「已完成」，不是「已暂停」——暂停的言下之意是「还会再跑，等你开」
    : t.at && t.fired_at && !t.enabled ? { key: "ok", text: "已完成" }
    : !t.enabled ? { key: "off", text: "已暂停" }
    : t.last_result ? (/^出错/.test(t.last_result) ? { key: "err", text: "上次失败" } : { key: "ok", text: "上次成功" })
      : { key: "idle", text: "待首跑" };
  const compactResult = (t) => String(t.last_result || "还没有运行结果。").replace(/\s+/g, " ").slice(0, 160);
  const row = (t) => {
    const status = statusOf(t);
    return `
    <div class="at-row${st.bulk ? " bulk" : ""}" data-id="${t.id}">
      ${st.bulk ? `<input type="checkbox" data-sel="${t.id}" ${st.sel.has(t.id) ? "checked" : ""}>` : ""}
      <div class="at-main">
        <div class="at-title"><span class="nm">${esc(t.name)}</span><span class="st ${status.key}">${status.text}</span></div>
        <div class="at-schedule"><span>${ic(t.at ? "timer" : "clock")} ${esc(whenToHuman(t))}</span>${t.at
          ? `<span title="跑完这一次就自动停用，任务本身留在列表里，想再跑一次点「立即执行」">${ic("circle-check")} 跑完自动停</span>`
          : `<span title="${t.catch_up === false ? "设备休眠或服务重启期间错过的时间点将直接跳过" : "设备休眠或服务重启后，最近 24 小时内错过的一次会补跑"}">${ic(t.catch_up === false ? "clock" : "refresh-cw")} ${t.catch_up === false ? "错过不补跑" : "错过补跑"}</span>`}${t.last_run ? `<span>${ic("history")} 上次 ${esc(t.last_run.slice(5, 16).replace("T", " "))}</span>` : ""}</div>
        <div class="at-task" title="${esc(t.task)}">${esc(t.task)}</div>
        <div class="at-result ${status.key === "err" ? "err" : ""}" title="${esc(t.last_result || "")}">${ic(status.key === "err" ? "triangle-alert" : status.key === "ok" ? "circle-check" : "info")} ${esc(compactResult(t))}</div>
      </div>
      <span class="ops">
        <a class="link" data-act="run" href="#">立即执行</a>
        <a class="link" data-act="history" href="#">记录</a>
        ${t.at ? "" : `<a class="link" data-act="catchup" href="#">${t.catch_up === false ? "开启补跑" : "关闭补跑"}</a>`}
        <a class="link" data-act="edit" href="#">编辑</a>
        ${t.at && t.fired_at ? "" : `<a class="link" data-act="toggle" href="#">${t.enabled ? "暂停" : "启用"}</a>`}
        <a class="link danger" data-act="del" href="#">删除</a>
      </span>
    </div>`;
  };
  renderSearchPage(page, `
    <div class="hub-head">
      <div class="hub-tabs">
        <button class="active" data-tab="tasks">${ic("timer")} 定时任务</button>
        <button data-tab="runs">${ic("scroll-text")} 运行记录</button>
      </div>
      <div class="hub-search">${ic("search")}<input id="at-q" placeholder="搜索自动化" value="${esc(st.q)}"></div>
      <button class="btn-plain" id="at-bulk" style="${st.bulk ? "border-color: var(--owb-brand-text);color: var(--owb-brand-text)" : ""}">${ic("list-checks")} 批量管理</button>
      <button class="btn-plain" id="at-tpl">${ic("clipboard-list")} 从模版添加</button>
      <button class="btn-brand" id="at-new">${ic("plus")}添加自动化</button>
    </div>
    <div class="at-overview" aria-label="自动化概览">
      <span><b>${on.length}</b> 正在启用</span><span><b>${off.length}</b> 已暂停</span><span class="${match.some((t) => /^出错/.test(t.last_result || "")) ? "warn" : ""}"><b>${match.filter((t) => /^出错/.test(t.last_result || "")).length}</b> 需要处理</span><span><b>${match.filter((t) => t.catch_up !== false).length}</b> 开启补跑</span>
    </div>
    ${st.bulk ? `<div class="hub-bar" style="margin:0 0 8px">
      <a class="link" id="bk-all" href="#">全选</a>
      <span style="font-size: 13px;color:var(--owb-text-3)">已选 ${st.sel.size} 个</span>
      <a class="link" id="bk-en" href="#">批量启用</a>
      <a class="link" id="bk-dis" href="#">批量暂停</a>
      <a class="link danger" id="bk-del" href="#">批量删除</a>
    </div>` : ""}
    ${on.length ? `<div class="at-group">启用中（${on.length}）</div>` + on.map(row).join("") : ""}
    ${off.length ? `<div class="at-group">已暂停（${off.length}）</div>` + off.map(row).join("") : ""}
    ${!match.length ? `<div class="hub-empty">${q ? "没有匹配的自动化任务" : "还没有自动化任务。点右上角「添加自动化」或「从模版添加」建一个。"}</div>` : ""}`, "#at-q", reuse);
  page.querySelector('[data-tab="runs"]').onclick = () => { st.tab = "runs"; renderAutomPage(); };
  const qEl = page.querySelector("#at-q");
  bindPageSearch(qEl, value => { st.q = value; renderAutomPage({ reuse: true }); });
  page.querySelector("#at-bulk").onclick = () => { st.bulk = !st.bulk; st.sel.clear(); renderAutomPage(); };
  page.querySelector("#at-new").onclick = () => { st.editing = null; openAutomDialog((b) => renderAutomForm(b)); };
  page.querySelector("#at-tpl").onclick = () => openAutomDialog(renderAutomTplPicker);
  page.querySelectorAll("input[data-sel]").forEach(cb => cb.onchange = () => {
    cb.checked ? st.sel.add(cb.dataset.sel) : st.sel.delete(cb.dataset.sel);
    renderAutomPage();
  });
  if (st.bulk) {
    page.querySelector("#bk-all").onclick = (e) => { e.preventDefault(); match.forEach(t => st.sel.add(t.id)); renderAutomPage(); };
    const bulk = async (action, ask) => {
      if (!st.sel.size) return toast("先勾选要操作的任务", "circle-x");
      if (ask && !(await askConfirm(ask))) return;
      const r = await fetch("/api/schedules/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...st.sel], action }) }).then(r => r.json()).catch(() => ({}));
      toast(r.ok ? `已处理 ${r.count} 个` : r.error || "操作失败", r.ok ? "circle-check" : "circle-x");
      st.sel.clear();
      renderAutomPage();
    };
    page.querySelector("#bk-en").onclick = (e) => { e.preventDefault(); bulk("enable"); };
    page.querySelector("#bk-dis").onclick = (e) => { e.preventDefault(); bulk("disable"); };
    page.querySelector("#bk-del").onclick = (e) => { e.preventDefault(); bulk("delete", { title: `删掉选中的 ${st.sel.size} 个自动化任务？`, hint: "它们的运行记录会一并清掉。", ok: "删掉", danger: true }); };
  }
  page.querySelectorAll(".at-row a[data-act]").forEach(a => a.onclick = async (e) => {
    e.preventDefault();
    const id = a.closest(".at-row").dataset.id;
    const t = list.find(x => x.id === id);
    const act = a.dataset.act;
    if (act === "edit") { st.editing = t; openAutomDialog((b) => renderAutomForm(b)); return; }
    if (act === "history") { st.runTaskId = id; st.tab = "runs"; return renderAutomPage(); }
    if (act === "del") { if (!(await askConfirm({ title: `删掉「${t.name}」？`, hint: "这个自动化任务和它的运行记录一起没。", ok: "删掉", danger: true }))) return; await fetch("/api/schedules/" + id, { method: "DELETE" }); }
    else if (act === "toggle") await fetch(`/api/schedules/${id}/toggle`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: !t.enabled }) });
    else if (act === "catchup") {
      const r = await fetch(`/api/schedules/${id}/catchup`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ catch_up: t.catch_up === false }) }).then(r => r.json()).catch(() => ({}));
      toast(r.ok ? (t.catch_up === false ? "已开启错过补跑" : "已关闭错过补跑") : r.error || "补跑设置失败", r.ok ? "circle-check" : "circle-x");
    }
    else if (act === "run") {
      a.textContent = "执行中…";
      const r = await fetch(`/api/schedules/${id}/run`, { method: "POST" }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      toast(!r || !r.ok ? j.error || "执行失败" : "执行完成", !r || !r.ok ? "circle-x" : "circle-check");
      fetch("/api/files").then(r => r.json()).then(renderFiles);
    }
    renderAutomPage();
  });
}
function renderAutomTplPicker(box) {
  box.innerHTML = `<div class="ask-t">从模版添加</div>
    <div class="ask-h">挑一个，下一步还能改名字、时间和要做的事</div>
    <div class="tpl-grid at-dlg-tpls">${AUTOM_TEMPLATES.map((t, i) => `
    <div class="proj-card" data-i="${i}">
      <div class="tt">${ic(t.icon)} ${esc(t.tt)}</div>
      <div class="dd">${esc(whenToHuman(t))} · ${esc(t.task.slice(0, 46))}…</div>
      <div class="ops"><a class="link" href="#">用这个模版${ic("arrow-right")}</a></div>
    </div>`).join("")}</div>
    <div class="ask-ops"><button type="button" class="btn-plain" id="sf-cancel">取消</button></div>`;
  box.querySelector("#sf-cancel").onclick = () => closeAutomDialog(box);
  box.querySelectorAll(".proj-card").forEach(el => el.onclick = (e) => {
    e.preventDefault();
    automState.editing = null;
    renderAutomForm(box, AUTOM_TEMPLATES[+el.dataset.i]);
  });
}
/**
 * 添加 / 从模版添加 / 编辑，都在弹出来的框里做。以前是在列表上方原地撑开一块，
 * 列表一长整页被往下顶，填到一半还得滚回去找；框收掉，列表原样不动。
 * 点框外不收：表单填了一半，手一滑点到外面就全没了。收它走「取消」或 Esc。
 */
function openAutomDialog(fill) {
  if (openAutomDialog._close) openAutomDialog._close();
  const prev = document.activeElement;
  const wrap = document.createElement("div");
  wrap.className = "ask-mask";
  wrap.innerHTML = '<div class="ask-box at-dlg" role="dialog" aria-modal="true"></div>';
  const box = wrap.firstChild;
  const onKey = (e) => {
    if (e.key === "Tab") {
      const items = [...box.querySelectorAll('button, input, select, textarea, a[href]')].filter(el => !el.disabled && el.getClientRects().length);
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    if (e.key !== "Escape" || e.isComposing || e.keyCode === 229) return; // 输入法还在选字时的 Esc 是给输入法的
    e.preventDefault(); e.stopPropagation(); close();
  };
  function close() {
    if (openAutomDialog._close !== close) return;
    openAutomDialog._close = null;
    document.removeEventListener("keydown", onKey, true);
    if (box._taskResize) box._taskResize.disconnect();
    wrap.remove();
    automState.editing = null;
    try { if (prev && prev.isConnected && prev.focus) prev.focus(); } catch {}
  }
  document.addEventListener("keydown", onKey, true);
  openAutomDialog._close = close;
  box._close = close;
  document.body.appendChild(wrap);
  fill(box);
  box.querySelector("input, select, textarea, button, a[href]")?.focus();
  return box;
}
function closeAutomDialog(box) {
  if (box && box._close) box._close();
  else if (box) box.innerHTML = "";
}
function renderAutomForm(box, tpl) {
  const ed = automState.editing;
  box.classList.add("at-editor");
  box.setAttribute("aria-labelledby", "sf-title");
  box.innerHTML = `<div class="at-form">
    <div class="ask-t" id="sf-title">${ed ? "编辑自动化" : "添加自动化"}</div>
    <div class="at-fields">
    <label class="sf-label" for="sf-name">任务名称</label>
    <input id="sf-name" placeholder="任务名（如：每日晨报）" value="${esc((ed || tpl || {}).name || (tpl || {}).tt || "")}">
    <label class="sf-label" for="sf-freq">执行时间</label>
    <div class="form-row">
      <select id="sf-freq" aria-label="执行频率">
        <option value="once">只跑一次</option>
        <option value="daily">每天</option>
        <option value="workday">工作日（周一到周五）</option>
        <option value="weekly">每周某天</option>
        <option value="monthly">每月某日</option>
        <option value="hourly">每小时</option>
        <option value="half-hour">每 30 分钟</option>
        <option value="custom">自定义 cron</option>
      </select>
      <select id="sf-dow" aria-label="星期" style="display:none">
        <option value="1">周一</option><option value="2">周二</option><option value="3">周三</option>
        <option value="4">周四</option><option value="5">周五</option><option value="6">周六</option><option value="0">周日</option>
      </select>
      <select id="sf-dom" aria-label="每月日期" style="display:none">${Array.from({ length: 28 }, (_, i) => `<option value="${i + 1}">${i + 1} 日</option>`).join("")}</select>
      <input id="sf-time" aria-label="执行时刻" type="time" value="09:00">
      <input id="sf-at" aria-label="执行日期和时间" type="datetime-local" style="display:none" value="${localMin(Date.now() + 30 * 60000)}">
    </div>
    <input id="sf-cron" aria-label="cron 表达式" placeholder="cron 表达式：分 时 日 月 周" style="display:none">
    </div>
    <div class="sf-content">
      <label class="sf-label" for="sf-task">任务内容</label>
      <textarea id="sf-task" rows="12" placeholder="要自动执行的任务描述，如：抓取今天的 AI 新闻生成晨报">${esc((ed || tpl || {}).task || "")}</textarea>
    </div>
    <div class="at-footer">
    <label class="sf-catchup"><input id="sf-catchup" type="checkbox" ${(ed || tpl || {}).catch_up !== false ? "checked" : ""}><span class="sf-catchup-copy">错过后补跑最近一次 <small>适合晨报、周报；时效任务可关闭</small></span></label>
    <div class="ask-ops">
      <button class="btn-plain" id="sf-cancel">取消</button>
      <button class="btn-brand" id="sf-add">${ed ? "保存修改" : "添加"}</button>
    </div>
    </div>
  </div>`;
  const taskEl = box.querySelector("#sf-task");
  const fitTask = () => {
    // 按内容长高，上限交给弹窗的 flex 布局；继续输入时只滚正文。
    const top = taskEl.scrollTop;
    taskEl.style.height = "0px";
    taskEl.style.height = Math.max(280, taskEl.scrollHeight + 2) + "px";
    taskEl.scrollTop = top;
  };
  taskEl.addEventListener("input", fitTask);
  const observer = new ResizeObserver(() => {
    if (box._taskWidth !== taskEl.clientWidth) { box._taskWidth = taskEl.clientWidth; fitTask(); }
  });
  observer.observe(taskEl);
  box._taskResize = observer;
  fitTask();
  const freqEl = box.querySelector("#sf-freq");
  freqEl.onchange = () => {
    const v = freqEl.value;
    box.querySelector("#sf-dow").style.display = v === "weekly" ? "" : "none";
    box.querySelector("#sf-dom").style.display = v === "monthly" ? "" : "none";
    box.querySelector("#sf-cron").style.display = v === "custom" ? "" : "none";
    box.querySelector("#sf-time").style.display = ["hourly", "half-hour", "custom", "once"].includes(v) ? "none" : "";
    box.querySelector("#sf-at").style.display = v === "once" ? "" : "none";
    // 只跑一次的没有「下一次」，补跑那一格问的是「错过了还补不补」——这条照样成立（合上盖子去开会，
    // 回来该看见它响过），所以不藏，只把说明换成对得上的那句
    box.querySelector(".sf-catchup small").textContent = v === "once" ? "睡眠 / 重启错过时，24 小时内仍会补上这一次" : "适合晨报、周报；时效任务可关闭";
  };
  cronToForm(box, (ed || tpl || {}).cron || "0 9 * * *");
  // 编辑一条「只跑一次」时，cronToForm 看见空 cron 会落到自定义档；这儿把它掰回 once 档
  const edAt = (ed || tpl || {}).at;
  if (edAt && !isNaN(new Date(edAt))) {
    box.querySelector("#sf-freq").value = "once";
    box.querySelector("#sf-at").value = localMin(new Date(edAt).getTime());
    freqEl.onchange();
  }
  box.querySelector("#sf-cancel").onclick = () => closeAutomDialog(box);
  box.querySelector("#sf-add").onclick = async () => {
    const name = box.querySelector("#sf-name").value.trim();
    const task = box.querySelector("#sf-task").value.trim();
    const once = box.querySelector("#sf-freq").value === "once";
    // at 和 cron 只能给一个：两个都给会各跑各的，而这一页上只画得下一个时间
    const cron = once ? "" : buildCronFrom(box);
    const at = once ? box.querySelector("#sf-at").value.trim() : "";
    if (!task) return toast("请填写任务描述", "circle-x");
    if (!once && !cron) return toast("请完成时间设置", "circle-x");
    if (once && !at) return toast("请选择要跑的那个时刻", "circle-x");
    const body = JSON.stringify({ name, ...(once ? { at } : { cron }), task, catch_up: box.querySelector("#sf-catchup").checked });
    const resp = ed
      ? await fetch("/api/schedules/" + ed.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body })
      : await fetch("/api/schedules", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    if (!resp.ok) return toast(((await resp.json()).error || "保存失败"), "circle-x");
    toast(ed ? "已保存" : "已添加", "circle-check");
    closeAutomDialog(box);
    automState.editing = null;
    renderAutomPage();
  };
}
async function renderAutomRuns(page) {
  const seq = page._automSeq = (page._automSeq || 0) + 1;
  const taskId = automState.runTaskId;
  const { list: runs, error: runsErr } = await getList("/api/schedules/runs?limit=300");
  if (seq !== page._automSeq || !page.isConnected) return;
  if (runsErr) {
    page.innerHTML = `<div class="hub-empty">${ic("scroll-text")} 运行记录<br><br>${esc(runsErr)}</div>`;
    return;
  }
  const taskRuns = taskId ? runs.filter((run) => run.task_id === taskId) : runs;
  const taskName = taskId && (runs.find((run) => run.task_id === taskId) || {}).name;
  const fmtMs = (ms) => ms >= 60000 ? Math.round(ms / 60000) + " 分" : Math.max(1, Math.round(ms / 1000)) + " 秒";
  // 判据里的 **重点** 是写给人看的，交给共享的 escInline（转义完再翻标记），不然界面上会印出一串星号
  const bold = escInline;
  // 一条红的运行记录得能当场回答两件事：为什么红、下一步干什么。
  // 只印一句被截断的正文，等于让人自己去猜——而这正是「面板一片绿/一片红都看不出所以然」的来源。
  const runCell = (r) => {
    const raw = String(r.result || "");
    // 绿的那一条上挂的疑问：判断模型说这轮多半没真办完。它不改判，所以记录还是绿的——
    // 但不能只印在 IM 通知里，运行记录才是事后回头翻的地方。没问成也照说，
    // 不然这条链哪天整个失灵，表现是「再也没有疑问了」，跟一切正常长得一模一样。
    const doubt = r.doubt
      ? `<div class="at-hint">${bold(r.doubt)}</div>`
      : r.doubt_failed
        ? `<div class="at-hint">这一条没问成第二意见：${esc(r.doubt_failed)}</div>`
        : "";
    // 「这一条没推」必须印在这儿。通知没响，运行记录就是唯一能看见它跑过的地方——
    // 不印的话，一道少发通知的闸和「它坏了不跑了」在界面上长得一模一样。
    const skipped = r.push_skipped
      ? `<div class="at-hint">${bold(r.push_skipped)}</div>`
      : r.push_gate_failed
        ? `<div class="at-hint">这一条没问成变没变化（照旧推了）：${esc(r.push_gate_failed)}</div>`
        : "";
    const n = r.notification;
    const channels = { feishu: "飞书", wechat_ilink: "微信", wecom: "企业微信", dingtalk: "钉钉" };
    const notice = n ? `<div class="at-hint">${n.state === "unknown" ? "通知送达未确认" : [
      (n.sent || []).length ? "通知已送达：" + n.sent.map(k => channels[k] || k).join("、") : (n.unconfirmed || []).length ? "通知送达未确认" : "通知未送达",
      ...(n.failed || []).map(f => (channels[f.channel] || f.channel) + "：" + f.error), n.reason || "",
    ].filter(Boolean).map(s => `<span>${esc(s)}</span>`).join("；")}</div>` : "";
    if (!r.label) return esc(raw.slice(0, 90)) + (raw.length > 90 ? "…" : "") + doubt + skipped + notice;
    const i = raw.indexOf("上游原话：");
    const quoted = i >= 0 ? raw.slice(i) : "";
    return `<b>${esc(r.label)}</b>`
      + (r.hint ? `<div class="at-hint">${bold(r.hint)}</div>` : "")
      + (quoted ? `<div class="at-raw">${esc(quoted.slice(0, 200))}${quoted.length > 200 ? "…" : ""}</div>` : "") + notice;
  };
  page.innerHTML = `
    <div class="hub-head">
      <div class="hub-tabs">
        <button data-tab="tasks">${ic("timer")} 定时任务</button>
        <button class="active" data-tab="runs">${ic("scroll-text")} 运行记录</button>
      </div>
      <span style="font-size: 13px;color:var(--owb-text-3);margin-left:auto">${taskId ? `「${esc(taskName || "已删除任务")}」的 ${taskRuns.length} 次执行` : `最近 ${taskRuns.length} 次执行`}，最新在前</span>
      ${taskId ? '<button class="btn-plain" id="at-runs-all">查看全部</button>' : ""}
    </div>
    ${taskRuns.length ? `<table class="at-runs">
      <tr><th>时间</th><th>任务</th><th>触发</th><th>耗时</th><th>结果</th><th>过程</th></tr>
      ${taskRuns.map(r => `<tr>
        <td style="white-space:nowrap">${esc((r.started_at || "").slice(5, 16).replace("T", " "))}</td>
        <td>${esc(r.name)}</td>
        <td>${esc(r.trigger || "")}</td>
        <td style="white-space:nowrap">${r.ended_at ? fmtMs(r.ms) : "进行中…"}</td>
        <td>${ic(r.ok === null ? "hourglass" : r.ok ? "circle-check" : "circle-x")} ${runCell(r)}</td>
        <td style="white-space:nowrap">${r.session_id
          ? `<a href="#" class="at-open" data-sid="${esc(r.session_id)}">${ic("activity")} 看执行过程</a>`
          : '<span class="at-nosid" title="这一次跑在旧版本上，当时还没有留过程记录。之后每次执行都会有。">—</span>'}</td>
      </tr>`).join("")}
    </table>` : '<div class="hub-empty">还没有运行记录。</div>'}`;
  page.querySelector('[data-tab="tasks"]').onclick = () => { automState.tab = "tasks"; automState.runTaskId = ""; renderAutomPage(); };
  page.querySelector("#at-runs-all")?.addEventListener("click", () => { automState.runTaskId = ""; renderAutomRuns(page); });
  // 点进去就是那一趟的完整回放：每一步调了什么工具、返回了什么、最后为什么是这个结论。
  // 走的是跟手动对话同一个 openSession（它自己会把页面从自动化切回对话），没有第二套回放逻辑。
  page.querySelectorAll("a.at-open").forEach((a) => { a.onclick = (e) => { e.preventDefault(); openSession(a.dataset.sid); }; });
}

// ================= 资料库页（左栏导航 + 中间浏览 + 右侧预览） =================
// 四个维度是**正交**的，别混成一个下拉：
//   view  按什么找：文件夹（东西放在哪）/ 按任务（哪次做出来的）/ 笔记。
//         后者是被点名要的：资料库那块要按任务看到产出——人想起一份文件靠的是
//         「上周让它写的那份周报」，不是 out/2026-09/report-final-v3.md。
//   mode  怎么摆：列表 / 图标 / 画廊。照 macOS 访达那套来的
//         找文档用列表（名字最全、还能带上大小时间），找图用图标（看一眼就认出来），
//         一张张过用画廊（大图在上、胶片在下，方向键翻）。
//   group 分不分堆：不分 / 按类型 / 按时间。访达叫「使用组」。
//   kind  只看哪一类：想不起名字，但一定记得它是张图还是个表。
// 四个都记在 localStorage 里：这一页每个人的用法差得很远，每次回默认值等于每次重选一遍。
const libPrefer = (k, ok, dflt) => { try { const v = localStorage.getItem(k); return ok.includes(v) ? v : dflt; } catch { return dflt; } };
const libState = {
  pick: null, q: "", dir: "",
  // 顶上一排页签：rec 推荐（最近打开、修改过的混在一起）/ fav 收藏 / 文件夹 / img 图像 / all 全部。
  // 「文件夹」底下还有一排：dir 目录 / task 按任务 / ws 工作区——三种翻法看的是同一批东西。
  // ws = 「工作区」：把当前项目的工作目录一层层点进去看，每一层、每一个文件都到得了
  view: libPrefer("owb_lib_view", ["rec", "fav", "dir", "task", "ws", "img", "all"], "rec"),
  // 「文件夹」页签上次停在哪一种翻法：点回来还是它
  fold: libPrefer("owb_lib_fold", ["dir", "task", "ws"], "dir"),
  // 来源：lib 我上传的（参考资料）/ ws 做出来的（工作目录里的产出）
  from: libPrefer("owb_lib_from", ["all", "lib", "ws"], "all"),
  // 工作区那一栏当前在哪一层。不记到本地：下次打开时那个文件夹可能已经没了，从根开始最稳
  wsDir: "",
  // 一层文件太多时先铺多少个；「按任务」里未归属那一段先铺多少个。点「再显示」往上加，换层/换视图归位
  wsN: 300, orphanN: 300, allN: 300, favN: 300,
  // 默认网格：先看见长什么样，再看名字
  mode: libPrefer("owb_lib_mode", ["list", "icon", "gallery"], "icon"),
  group: libPrefer("owb_lib_group", ["none", "kind", "time"], "none"),
  kind: "all",
  // 已经不在工作目录里的产出，默认不摆出来。
  // 摆出来的每一行都是一句「这儿有个文件」，点开却说没有——那一趟点击是纯亏的，
  // 而这种行往往成百上千（一次视频任务拆出几百张帧图，分析完自己清掉了）。
  // 不是删掉这件事不记：下面那行小字会说还有多少个、一点就全显示出来。
  gone: libPrefer("owb_lib_gone", ["on", "off"], "off") === "on",
}; // pick: {src:"lib"|"ws"|"notes", name, task?}
let libOutCache = null;              // 最近一次 /api/library/outputs 的结果：预览页要靠它反查「这文件是哪次任务做的」
const libTaskShut = new Set();       // 收起来的任务分组（默认全展开：这一页就是来看文件的）
// ================= 评测页：给模型跑基准，机器判分 =================
let evalArm = false; // 两段式确认：真实计费的操作不许一键就跑
let evalDetailDir = null;
/** 评测页顶部的「用户反馈」：对话里点的 👍👎 就是最准的效果信号，按模型/模式切着看，👎 能点回现场 */
async function renderFeedbackSummary(days = 30) {
  const box = document.getElementById("ev-fb");
  if (!box) return;
  const d = await fetch(`/api/feedback/summary?days=${days}`).then((r) => r.json()).catch(() => null);
  if (!d) { box.textContent = "反馈汇总读取失败"; return; }
  if (!d.total) {
    box.innerHTML = `<div class="ev-fb-empty">近 ${days} 天还没有人点过${ic("thumbs-up")}${ic("thumbs-down")}。每条回复下面都能点。</div>`;
    return;
  }
  const pct = (n, of) => (of ? Math.round((n / of) * 100) + "%" : "—");
  const card = (k, v, s) => `<div class="ev-fb-card"><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ""}</div>`;
  const rows = (list, label) => (list.length ? `<table class="ev-fb-tab"><tr><th>${label}</th><th>${ic("thumbs-up")} </th><th>${ic("thumbs-down")} </th><th>好评率</th></tr>` +
    list.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.up}</td><td>${r.down}</td><td><span class="ev-bar"><i style="width:${Math.round(r.upRate * 100)}%"></i></span>${pct(r.up, r.up + r.down)}</td></tr>`).join("") + `</table>` : "");
  const downs = d.downs.slice(0, 20).map((f) =>
    `<div class="ev-fb-down"><span class="t">${esc(String(f.at || "").slice(5, 16).replace("T", " "))}</span><span class="m" title="${esc(f.provider || "")}">${esc(f.model || "—")}</span>` +
    `<span class="task" title="${esc(f.task || "")}">${esc(f.task || "")}</span><span class="note" title="${esc(f.note || "")}">${f.note ? esc(f.note) : "<i>没写理由</i>"}</span>` +
    (f.session ? `<a href="#" data-sid="${esc(f.session)}">打开对话</a>` : "<span></span>") + `</div>`).join("");
  box.innerHTML =
    `<div class="ev-fb-cards">${card("反馈总数", d.total, `${d.up} ${ic("thumbs-up")} · ${d.down} ${ic("thumbs-down")}`)}${card("好评率", pct(d.up, d.total), ic("thumbs-up") + " ÷ 全部反馈")}` +
    `${card(ic("thumbs-down") + " 写了理由", pct(d.downWithNote, d.down), "写了理由的才进得了复盘")}${card("近 7 天", `${d.last7.up} / ${d.last7.down}`, `${ic("thumbs-up")} / ${ic("thumbs-down")}`)}</div>` +
    rows(d.byModel.filter((r) => r.name !== "（未知）" || d.byModel.length === 1), "按模型") + rows(d.byMode.filter((r) => r.name !== "（未知）"), "按模式") +
    (d.down ? `<div class="ev-sec" style="margin:12px 0 6px">最近的差评<span>${d.down} 条 · 点「打开对话」回到现场</span></div>${downs}` : "");
  box.querySelectorAll("a[data-sid]").forEach((a) => { a.onclick = (e) => { e.preventDefault(); openSession(a.dataset.sid); }; });
}

const EV_FAIL_LABELS = { crash: "崩溃", timeout: "超时", max_steps: "步数用尽", loop_suspect: "疑似死循环", tool_error_storm: "工具连环报错", missing_artifact: "没交产物", wrong_output: "内容不对" };
/**
 * 评委提示词编辑器：判定纪律（系统提示词）+ 每题都问的通用维度。
 * 题目自己的维度在题库里，输出格式写死不给改——改坏了评委那轮钱白花，结果一条都解析不出来。
 */
async function toggleJudgePrompt() {
  const box = document.getElementById("ev-jp");
  if (!box) return;
  if (!box.hidden) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<div class="ev-empty">加载中…</div>`;
  const d = await fetch("/api/eval/judge-prompt").then((r) => r.json()).catch(() => null);
  if (!d || d.error) { box.innerHTML = `<div class="ev-empty">${esc((d && d.error) || "读取失败")}</div>`; return; }
  const dimRow = (q) => `<div class="ev-jp-dim"><input value="${esc(q)}" placeholder="比如：没有硬编码答案，换一组输入也能跑对" maxlength="200"><button class="btn-plain" data-rm title="删掉这条">${ic("x")}</button></div>`;
  box.innerHTML = `
    <div class="ev-jp-head"><b>${ic("scale")}评委提示词</b><span class="ev-lv" id="ev-jp-ver">${d.custom ? "自定义版" : "默认版"} · ${esc(d.hash)}</span><a href="#" class="link" id="ev-jp-close">${ic("x")} 收起</a></div>
    <p class="ev-jp-note">改完下一轮评委就用新的，每轮成绩会记下用的是哪一版。想知道改得好不好：打开一轮成绩，人工逐条标几题，再点「重判」，看评委和人工的一致率是涨了还是跌了。</p>
    <label class="ev-jp-lab">判定纪律<span>评委的系统提示词：怎么取证、怎么下结论</span></label>
    <textarea id="ev-jp-sys" rows="12" maxlength="${d.max}">${esc(d.system)}</textarea>
    <label class="ev-jp-lab">通用维度<span>每道题都会问，最多 ${d.max_common} 条。题目自己的维度在题库里</span></label>
    <div id="ev-jp-dims">${d.common_dims.map(dimRow).join("")}</div>
    <a href="#" class="link" id="ev-jp-add">${ic("plus")} 加一条</a>
    <details class="ev-final"><summary>评委每题还会收到这些材料（格式固定，不能改）</summary><pre>题目（多轮题每一轮都给）
质量维度问题：题目自己的几条 + 上面的通用维度，逐条编号
机器判分：每条硬校验的对错（只当背景）
过程指标：用时、工具调用次数、报错次数、token
过程记录：每一步调了什么工具、参数开头、结果开头（太长掐中间）
最终回复：前 3000 字
产物摘录：前 4 个文件，每个前 1500 字
要求输出：{"dims":[{"i":0,"evidence":"依据","pass":true,"sure":true}, …]}
截断的地方都会标明「后面你看不到」，免得评委把没看到当成没做。</pre></details>
    <div class="ev-jp-ops"><button class="btn-brand" id="ev-jp-save">${ic("save")} 保存</button><button class="btn-plain" id="ev-jp-reset">${ic("rotate-ccw")} 恢复默认</button><span id="ev-jp-msg" class="ev-state"></span></div>`;
  const dimsBox = box.querySelector("#ev-jp-dims");
  const syncAdd = () => { box.querySelector("#ev-jp-add").hidden = dimsBox.children.length >= d.max_common; };
  syncAdd();
  dimsBox.onclick = (e) => { const b = e.target.closest("[data-rm]"); if (b) { b.parentElement.remove(); syncAdd(); } };
  box.querySelector("#ev-jp-add").onclick = (e) => {
    e.preventDefault();
    dimsBox.insertAdjacentHTML("beforeend", dimRow(""));
    dimsBox.lastElementChild.querySelector("input").focus();
    syncAdd();
  };
  box.querySelector("#ev-jp-close").onclick = (e) => { e.preventDefault(); box.hidden = true; };
  const save = async (body, okText) => {
    const r = await fetch("/api/eval/judge-prompt", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => null);
    const msg = box.querySelector("#ev-jp-msg");
    if (!r || r.error) return setMsg(msg, "circle-x", (r && r.error) || "保存失败", "err");
    box.querySelector("#ev-jp-sys").value = r.system;
    dimsBox.innerHTML = r.common_dims.map(dimRow).join("");
    syncAdd();
    box.querySelector("#ev-jp-ver").textContent = `${r.custom ? "自定义版" : "默认版"} · ${r.hash}`;
    setMsg(msg, "circle-check", okText, "ok");
  };
  box.querySelector("#ev-jp-save").onclick = () => save({
    system: box.querySelector("#ev-jp-sys").value,
    common_dims: [...dimsBox.querySelectorAll("input")].map((i) => i.value.trim()).filter(Boolean),
  }, "已保存，下一轮评委用这版");
  box.querySelector("#ev-jp-reset").onclick = () => save({ system: d.default, common_dims: d.default_common_dims }, "已恢复默认");
}
async function renderEvalPage() {
  const page = document.getElementById("assist-page");
  if (!page) return;
  evalArm = false;
  evalDetailDir = null;
  if (!settingsCache) await refreshSettingsCache().catch(() => {});
  const models = (settingsCache && settingsCache.models) || [];
  const cur = (settingsCache && settingsCache.active_model) || "";
  const opts = (sel) => models.map((m) => `<option value="${esc(m.name)}" ${m.name === sel ? "selected" : ""}>${esc(m.name)}</option>`).join("");
  // 「怎么打分」原来是开门第一屏那一整段灰字，谁也读不完。拆成三张卡：一条评分线一张，
  // 每张只说清「凭什么算过」。控件自己归一张卡，别再跟标题挤在一行里换行乱飞。
  page.innerHTML = `<div class="ev">
    <div class="ev-run">
      <label class="ev-f"><span>评测集</span><select id="ev-set"><option value="">内置题库</option></select></label>
      <label class="ev-f"><span>被测模型</span><select id="ev-model">${opts(cur)}</select></label>
      <label class="ev-f"><span>每题次数</span><select id="ev-repeat" title="重复跑才看得出稳定性，费用按次数翻倍">
        <option value="1">1 次 · 最快</option><option value="3">3 次 · 测稳定</option><option value="5">5 次 · 严格</option>
      </select></label>
      <label class="ev-f"><span>AI 评委</span><select id="ev-judge"><option value="">不用（只机器判分）</option>${opts("")}</select></label>
      <button class="btn-brand" id="ev-start">${ic("play")} 开始评测</button>
      <span class="ev-state" id="ev-state"></span>
      <div class="ev-self" id="ev-self" hidden>${ic("triangle-alert")}评委和被测是同一个模型：模型给自己打分普遍偏高，最好换一个当评委</div>
      <div class="ev-run-note">15 道分层任务（L1–L3）黑盒考整个智能体。<b>真实调用模型、真实计费</b>，费用随次数翻倍。命令行：<code>npm run eval -- --repeat 3</code></div>
    </div>
    <div class="ev-lines">
      <div class="ev-line"><b>${ic("terminal")}机器判分</b><p>跑代码、对数字、验结构，<em>只认硬证据</em>；失败自动归因。</p></div>
      <div class="ev-line"><b>${ic("repeat")}稳定性</b><p>同题跑 k 次：<em>pass@1</em> 看对不对，<em>k 次全过</em>看稳不稳。</p></div>
      <div class="ev-line"><b>${ic("scale")}AI 评委</b><p>看过程和产物，逐条<em>只判是或否</em>，拿不准的交人工。<a href="#" id="ev-jp-open" class="link">看 / 改评委提示词</a></p></div>
      <div class="ev-line"><b>${ic("user")}人工评测</b><p>打开一轮成绩，逐题打星、逐条标${ic("check")}${ic("x")}；<em>和评委对账</em>，算出评委靠不靠谱。</p></div>
    </div>
    <div class="ev-jp" id="ev-jp" hidden></div>
    <div id="ev-sets"></div>
    <div>
      <div class="ev-sec">用户反馈<span>近 30 天对话里的 ${ic("thumbs-up")}${ic("thumbs-down")}</span></div>
      <div id="ev-fb">加载中…</div>
    </div>
    <pre class="ev-log" id="ev-log" hidden></pre>
    <div id="ev-detail"></div>
    <div>
      <div class="ev-sec">历史成绩<span>点一行看每题明细 · 打人工分 · 设为基线</span></div>
      <div id="ev-blind-bar"></div>
      <div id="ev-hist">加载中…</div>
    </div>
  </div>`;
  renderFeedbackSummary();
  renderEvalSets();
  // 评委和被测同一个模型：自偏好是 LLM 评委最出名的偏差之一，选的当下就说
  const selfWarn = () => {
    const a = document.getElementById("ev-model").value, b = document.getElementById("ev-judge").value;
    const ma = models.find((m) => m.name === a), mb = models.find((m) => m.name === b);
    document.getElementById("ev-self").hidden = !(b && (a === b || (ma && mb && ma.model && ma.model === mb.model)));
  };
  document.getElementById("ev-model").onchange = selfWarn;
  document.getElementById("ev-judge").onchange = selfWarn;
  document.getElementById("ev-jp-open").onclick = (e) => { e.preventDefault(); toggleJudgePrompt(); };
  document.getElementById("ev-start").onclick = async () => {
    const btn = document.getElementById("ev-start");
    if (!evalArm) {
      evalArm = true;
      btn.innerHTML = ic("triangle-alert") + " 确认开跑？真实计费 · 再点一次";
      btn.classList.add("is-arm");
      setTimeout(() => { if (evalArm && pageKind === "eval") { evalArm = false; btn.innerHTML = ic("play") + " 开始评测"; btn.classList.remove("is-arm"); } }, 6000);
      return;
    }
    evalArm = false; btn.innerHTML = ic("play") + " 开始评测"; btn.classList.remove("is-arm");
    const model = document.getElementById("ev-model").value;
    const judge = document.getElementById("ev-judge").value;
    const repeat = +document.getElementById("ev-repeat").value || 1;
    const body = { model, repeat };
    const evalSet = document.getElementById("ev-set").value;
    if (evalSet) body.set = evalSet;
    if (judge) body.judge = judge;
    const r = await fetch("/api/eval/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => null);
    if (!r || r.error) return toast(((r && r.error) || "启动失败"), "circle-x");
    toast("评测已开跑：" + model + (repeat > 1 ? `（每题 ${repeat} 次）` : "") + (judge ? "（评委 " + judge + "）" : ""));
    updateEvalView();
  };
  updateEvalView();
}
