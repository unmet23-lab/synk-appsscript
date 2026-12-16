// 카본 조사 읽기 — ego 페이지 스크립트(2026-11-27). tools/수요스캔/카본조사.js가 globalThis.JOB과 판단 함수(보고서인가 · 끝남판정 · 글정규화 …)를
// 앞에 붙여 `ego-browser nodejs` 표준 입력으로 돌린다. 부르는 쪽이 공용 차례 a 줄을 쥐고 있다.
//   JOB = { u, account, space, profile, url, id, 제목, 지시문앞, 보낸때, 받을곳, 덩이폴더, shots, piece, 계획기다림 }
// ① 같은 공간에 그 대화 탭이 있으면 다시 열지 않고 화면만 읽는다. 없으면 새 탭으로 대화 주소를 연다(빈 화면이면 한 번 더).
// ② 계획만 뜬 대화(시작 흔적이 없고 눌리는 「연구 시작」 단추)면 실제 클릭으로 누르고 끝 — 이미 시작한 대화의 계획 카드 단추는 누르지 않는다.
// ③ 화면의 큰 글 덩이를 가장 안쪽까지 모아 덩이폴더에 모두 남기고, 끝남판정으로 받음 · 불완전 · 버림 · 도는중을 가른다.
//    보고서 덩이가 안 보이고 도는 중이 아니면 조사 제목 카드를 실제 클릭으로 연 뒤 다시 본다(다시 연 대화는 보고서 패널이 닫혀 있다, 11-02).
// ④ 받음 · 불완전이면 그 덩이를 마크다운(제목 · 표 · 목록 · 링크)으로 받을곳에 쓴다 — 머리 · 파일 이름은 부르는 쪽이 붙인다.
// 선례: ego/argon-dr-trial-20261102/dr_read2.mjs. 로봇 확인(sorry)이면 멈춘다.
const fs = await import("node:fs/promises");
const J = globalThis.JOB;
if (typeof 끝남판정 !== "function") throw new Error("판단 함수가 없다 — tools/수요스캔/카본조사.js로 부른다");
await fs.mkdir(J.shots, { recursive: true }).catch(() => {});
const log = (o) => console.log(JSON.stringify({ ...o, t: new Date().toISOString().slice(11, 19) }));
let page = null, 새탭 = false;
const shot = async (n) => { if (!page) return; try { await Promise.race([page.screenshot({ path: `${J.shots}/${J.piece}_읽기_${n}.png` }), new Promise((_, j) => setTimeout(() => j(new Error("4초 넘음")), 4000))]); } catch (e) { log({ step: "찍기 실패", n, e: String(e).slice(0, 100) }); } };
const fail = async (why, kind = "실패", more = {}) => { await shot("실패"); log({ step: "실패", kind, why, ...more }); const e = new Error(why); e.done = true; throw e; };
const front = () => (page ? page.cdp("Page.bringToFront", {}).catch(() => {}) : null);
// 딥리서치 답이 오류 한두 문장뿐인 꼴(보내기.mjs와 같은 꼴, 12-01 「서버 용량이 부족합니다. 나중에 다시 시도해 보세요.」)
const 오류답 = (글) => { const t = String(글 || "").replace(/^답:\s*/, "").replace(/Gemini의 응답/g, "").replace(/\s+/g, " ").trim(); return t.length > 0 && t.length < 160 && /오류가 발생|문제가 발생했습니다|서버 용량이 부족|Something went wrong|An error occurred|at capacity/i.test(t) ? t : ""; };
// 12-16 밤부터 a · e 줄에 먼저 온 새 화면은 질문과 답 요소의 이름이 다르다 — 옛 이름과 새 이름을 함께 찾는다(아르곤웹.mjs와 같은 이름)
const 마지막답 = () => page.evaluate(() => { const r = [...document.querySelectorAll('model-response, [data-test-id="model-response"]')].pop(); return r ? r.innerText.slice(0, 2000) : ""; }).catch(() => "");
const 시작흔적 = /연구를 진행하는 동안|조사 시작 중|조사하는 중|웹사이트 \d+개|보고서를 조사하는 동안|Researching|조사를 완료|completed your research|연구가 완료되면 알려/;
// 새 화면의 조사 자리(12-17 a · e 줄에서 조사 중 · 끝난 뒤를 떠서 확인): 조사 카드는 마지막 답 안의 canvas-artifact-card다 — 판이 닫혀 있으면 눌리는 단추(「열기」),
// 열려 있으면 눌리지 않는 칸, 조사 중이면 aria-busy="true". 보고서 글은 오른쪽 판 side-panel-deep-research-content 안의 data-inline-copy-host에만 있고,
// 그 밖은 판 제목 · 진행 띠 · 연구 과정 · 출처 목록이다.
// 계획이 아직 안 나왔나 — 옛 화면은 「조사 계획 생성 중」 글, 새 화면은 조사 카드 없이 마지막 답이 「생각하는 중…」(pending)으로 남은 것
const 계획중인가 = () => page.evaluate(() => {
  if ([...document.querySelectorAll("button, [role=button]")].some((b) => /^(연구 시작|조사 시작|Start research)$/.test((b.innerText || "").trim()))) return false;
  const 답 = [...document.querySelectorAll('[data-test-id="model-response"]')].pop();
  const 새생각중 = !!답 && /^(streaming|pending)$/.test(답.getAttribute("data-turn-status") || "") && !document.querySelector('[data-test-id="canvas-artifact-card"]');
  return 새생각중 || /조사 계획 생성 중/.test(document.body.innerText);
});

// 큰 글 덩이 — 자식 하나가 글의 90% 넘게 품으면 그 자식으로 내려간다. 보고서가 들 만한 요소(이름)도 따로 모은다(10-27 9번). 덩이마다 data-synk-blk 번호
const survey = () => page.evaluate(() => {
  document.querySelectorAll("[data-synk-blk]").forEach((e) => e.removeAttribute("data-synk-blk"));
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const out = [];
  const seen = new Set();
  const add = (e, 본문 = false) => {
    const t = e.innerText || "";
    const key = t.length + ":" + t.slice(0, 120);
    if (seen.has(key)) return;
    seen.add(key);
    e.setAttribute("data-synk-blk", String(out.length));
    out.push({ i: out.length, tag: e.tagName.toLowerCase(), cls: String(e.className || "").slice(0, 80), n: t.length,
      tables: e.querySelectorAll("table").length, heads: e.querySelectorAll("h1,h2,h3").length,
      newwin: (t.match(/새 창에서 열기/g) || []).length, head: t.slice(0, 120).replace(/\s+/g, " "), ...(본문 ? { 본문 } : {}), text: t });
  };
  const walk = (e, depth) => {
    const n = (e.innerText || "").length;
    if (n < 2500 || depth > 40) return;
    const kids = [...e.children].filter(vis);
    const big = kids.find((k) => (k.innerText || "").length > n * 0.9);
    if (big) return walk(big, depth + 1);
    add(e);
    for (const k of kids) if ((k.innerText || "").length >= 2500 && (k.innerText || "").length <= n * 0.9) walk(k, depth + 1);
  };
  // 새 화면은 보고서 본문 자리가 따로 있다 — 판 전체를 잡으면 연구 과정과 출처 목록이 보고서에 섞이니, 그 자리가 있으면 그것만 덩이로 본다
  const 새본문 = [...document.querySelectorAll('[data-testid="side-panel-deep-research-content"] [data-inline-copy-host]')].filter(vis).sort((a, b) => (b.innerText || "").length - (a.innerText || "").length)[0];
  if (새본문) add(새본문, true);
  else {
    walk(document.body, 0);
    for (const e of document.querySelectorAll("[class*=markdown], [class*=immersive], [class*=report], [class*=document], message-content, response-container")) {
      if (vis(e) && (e.innerText || "").length >= 2500) add(e);
    }
  }
  const labs = [...document.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || "");
  const 멈춤 = labs.some((t) => /대답 생성 중지|생성 중지|Stop/.test(t) && !/옵션 더보기$/.test(t));
  const tail = document.body.innerText.slice(-3000);
  const body = document.body.innerText;
  const 진행 = /조사 시작 중|조사하는 중|연구 중\.\.\.|Researching|정리하고 있습니다|보고서를 (작성하|작성|만들)고 있/.test(tail);
  // 시작중만: 「조사 시작 중」 · 「조사 계획 생성 중」뿐이고 조사가 실제로 나아간 흔적이 없을 때만 참이다. 사이트를 모았거나(웹사이트 N개)
  // 실제 조사 진행 문구(조사하는 중... · 연구 중... · Researching · 분석하고 정리하고 있습니다 · 보고서를 작성(하)고/만들고 있습니다)가 보이면
  // 거짓이라 20분 버림에 걸리지 않는다(2차 교차 검수 GB1).
  const 시작중만 = /조사 시작 중|조사 계획 생성 중/.test(body) && !/웹사이트 \d+개|사이트 \d+개|Researching websites|조사를 완료|completed your research|조사하는 중\.\.\.|연구 중\.\.\.|Researching|심층 분석하고 정리하고 있습니다|분석하고 정리하고 있습니다|보고서를 (작성하|작성|만들)고 있습니다/.test(body);
  // 마지막 답이 오류 한두 문장뿐이면 그 글(12-01 「오류가 발생한 것 같습니다. 다른 작업을 도와드릴까요?」 — 연구가 시작되지 않은 대화 · 「서버 용량이 부족합니다. 나중에 다시 시도해 보세요.」)
  const 끝답 = ([...document.querySelectorAll('model-response, [data-test-id="model-response"]')].pop() || {}).innerText || "";
  const 오류글 = 끝답.replace(/Gemini의 응답/g, "").replace(/\s+/g, " ").trim();
  const 오류 = 오류글.length > 0 && 오류글.length < 160 && /오류가 발생|문제가 발생했습니다|서버 용량이 부족|Something went wrong|An error occurred|at capacity/i.test(오류글) ? 오류글 : "";
  // 새 화면은 조사하는 동안 멈춤 단추가 안 보인다 — 마지막 답의 상태(pending) · 카드의 aria-busy · 판의 진행 띠가 그 일을 한다. 카드도 없이 pending이면 계획 생성 중이다
  const 끝답칸 = [...document.querySelectorAll('[data-test-id="model-response"]')].pop();
  const 답중 = !!끝답칸 && /^(streaming|pending)$/.test(끝답칸.getAttribute("data-turn-status") || "");
  const 조사중 = 답중 || !!document.querySelector('[data-test-id="canvas-artifact-card"][aria-busy="true"], [data-testid="deep-research-in-progress-banner"]');
  const 계획중 = 답중 && !document.querySelector('[data-test-id="canvas-artifact-card"]');
  // 새 화면에서는 이 표시만 본다 — 끝난 뒤에도 판 아래 연구 과정에 「… 정리하고 있습니다」 같은 진행 문구가 그대로 남아 글로는 가를 수 없다
  if (끝답칸) return { 덩이들: out, 멈춤: 멈춤 || 조사중, 진행: 조사중, 시작중만: 계획중, 오류 };
  return { 덩이들: out, 멈춤, 진행, 시작중만, 오류 };
});

// 덩이 하나를 마크다운으로 — 제목 · 문단 · 표 · 목록 · 링크만(출처 칩 · 단추 · 아이콘은 뺀다)
const 마크다운 = (i) => page.evaluate((i) => {
  const root = document.querySelector(`[data-synk-blk="${i}"]`);
  if (!root) return { md: "", 링크: [] };
  const 링크 = new Set();
  const 뺌 = /^(button|mat-icon|svg|sup|source-footnote|sources-carousel|sources-carousel-inline|script|style)$/;
  // 새 화면은 글이 아닌 것(인용 단추 · 목록 번호 · 표 칸막이)에 「복사에서 뺀다」는 표시를 붙여 둔다
  const 뺄것 = (n) => 뺌.test(n.tagName.toLowerCase()) || n.getAttribute("data-hide-from-message-actions") !== null;
  // 목록뺌 = 목록 한 줄의 글만 뽑을 때. 안쪽 목록은 아래 block이 들여쓰기로 따로 옮긴다
  const inline = (n, 목록뺌 = false) => {
    if (n.nodeType === 3) return n.textContent;
    if (n.nodeType !== 1) return "";
    const tag = n.tagName.toLowerCase();
    if (뺄것(n) || (목록뺌 && /^(ul|ol)$/.test(tag))) return "";
    if (tag === "br") return " ";
    const 속 = () => [...n.childNodes].map((c) => inline(c, 목록뺌)).join("");
    if (tag === "a") {
      const t = 속().replace(/\s+/g, " ").trim();
      const h = n.href || "";
      if (/^https?:/.test(h) && !/gemini\.google|accounts\.google|support\.google|policies\.google/.test(h)) { 링크.add(h); return `[${t || h}](${h})`; }
      return t;
    }
    if (tag === "b" || tag === "strong") { const t = 속().trim(); return t ? `**${t}**` : ""; }
    if (tag === "code") return "`" + n.textContent + "`";
    return 속() + (tag === "p" ? " " : ""); // 표 칸 하나에 문단이 둘이면 붙어 버린다
  };
  const cell = (c) => inline(c).replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
  const out = [];
  const block = (n, depth) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { const t = c.textContent.replace(/\s+/g, " ").trim(); if (t) out.push(t); continue; }
      if (c.nodeType !== 1) continue;
      const tag = c.tagName.toLowerCase();
      if (뺄것(c)) continue;
      const st = getComputedStyle(c);
      if (st.display === "none" || st.visibility === "hidden") continue;
      if (/^h[1-6]$/.test(tag)) out.push("", "#".repeat(Number(tag[1])) + " " + inline(c).replace(/\s+/g, " ").trim(), "");
      else if (tag === "p") { const t = inline(c).replace(/\s+/g, " ").trim(); if (t) out.push(t, ""); }
      else if (tag === "table") {
        const rows = [...c.querySelectorAll("tr")].map((r) => [...r.querySelectorAll("th,td")].map(cell)).filter((r) => r.length);
        if (rows.length) {
          const w = Math.max(...rows.map((r) => r.length));
          const pad = (r) => [...r, ...Array(w - r.length).fill("")];
          out.push("", "| " + pad(rows[0]).join(" | ") + " |", "|" + Array(w).fill("---").join("|") + "|", ...rows.slice(1).map((r) => "| " + pad(r).join(" | ") + " |"), "");
        }
      } else if (tag === "ul" || tag === "ol") {
        let k = 0;
        for (const li of c.children) {
          if (li.tagName.toLowerCase() !== "li") continue;
          k += 1;
          const t = [...li.childNodes].map((x) => inline(x, true)).join("").replace(/\s+/g, " ").trim();
          out.push("  ".repeat(depth) + (tag === "ol" ? `${k}. ` : "- ") + t);
          for (const x of li.querySelectorAll("ul, ol")) if (x.parentElement.closest("li") === li) block({ childNodes: [x] }, depth + 1);
        }
        out.push("");
      } else if (tag === "pre") out.push("```", c.innerText, "```", "");
      else if (tag === "hr") out.push("", "---", "");
      else block(c, depth);
    }
  };
  block(root, 0);
  const md = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  // 마크다운으로 옮기다 글이 절반 넘게 빠지면 innerText 그대로(모양이 다른 판)
  return { md: md.length >= (root.innerText || "").length * 0.5 ? md : (root.innerText || ""), 링크: [...링크] };
}, i);

try {
  const old = (await listTaskSpaces()).find((s) => s.name === J.space);
  if (old && old.profileId && old.profileId !== J.profile) await fail(`공간 「${J.space}」이 ${old.profileId}에 있다(${J.profile} 아님)`, "멈춤");
  const task = old ? await taskSpace(J.space) : await taskSpace(J.space, { profileId: J.profile });
  // ① 그 대화가 열린 탭이 있으면 그대로(계획만 뜬 채 둔 보내기 탭 — 새로 고치지 않는다)
  for (const p of await task.pages()) { const pu = await p.url().catch(() => ""); if (pu.includes(`/app/${J.id}`)) { page = p; break; } }
  // 11-27 시험: 보낸 탭이 「조사 계획 생성 중」에 50분 머물렀다 — 그 탭은 화면이 멈췄을 수 있다. 보낸 지 10분이 지났는데 그 탭이 아직 계획
  // 생성 중이면 옛 탭은 건드리지 않고(옮기거나 새로 고치지 않음) 새 탭으로 대화를 따로 열어 서버 쪽 상태를 본다
  let 옛탭 = null;
  if (page && J.보낸때 && Date.now() - J.보낸때 > 10 * 60_000) {
    const 멈춘계획 = await 계획중인가().catch(() => false);
    if (멈춘계획) { 옛탭 = page; page = null; log({ step: "옛 탭 계획 생성 중 — 새 탭으로 따로 엶" }); }
  }
  if (!page) {
    page = await task.newPage();
    새탭 = true;
    await front();
    for (let k = 0; k < 3; k++) { // 덜 그려진 첫 화면 · 빈 대화면 다시 연다(11-27 보내기 첫 시험)
      await page.goto(J.url).catch((e) => { if (!/navigation committed|timed out/.test(e.message)) throw e; });
      let 뜸 = false;
      for (let i = 0; i < 20 && !뜸; i++) {
        await page.waitForTimeout(1500);
        if (/sorry/.test(await page.url().catch(() => ""))) break;
        뜸 = await page.evaluate(() => document.querySelectorAll('user-query, [data-test-id="user-query"], model-response, [data-test-id="model-response"]').length > 0).catch(() => false);
      }
      if (뜸 || /sorry/.test(await page.url().catch(() => ""))) break;
    }
  }
  log({ step: "열림", url: await page.url(), 새탭, label: page.label });
  if (/sorry/.test(await page.url())) await fail("로봇 확인 화면(sorry) — 멈춤, 유호님 손", "sorry");
  const 뜸 = await page.evaluate(() => document.querySelectorAll('user-query, [data-test-id="user-query"], model-response, [data-test-id="model-response"]').length > 0).catch(() => false);
  if (!뜸) await fail("대화가 안 뜸(빈 화면 · 새 채팅) — 다음에 다시 읽는다", "빈화면");
  const who = await page.evaluate(() => [...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).filter((t) => /@/.test(t)).join(" | ")).catch(() => "");
  if (J.account && who && !who.includes(`${J.account}@`)) await fail(`계정이 ${J.account}가 아님: ${who.replace(/\s+/g, " ").slice(0, 100)}`, "멈춤");
  await page.waitForTimeout(6000); // 대화 기록 · 보고서 카드가 늦게 찬다
  if (옛탭) {
    const 새것도멈춤 = await 계획중인가().catch(() => true);
    log({ step: "새 탭 상태", 계획생성중: 새것도멈춤 });
    if (!새것도멈춤) await 옛탭.close().catch(() => {}); // 서버에서는 계획이 나왔다 — 멈춘 옛 탭은 닫는다
  }

  // ② 계획만 뜬 대화 — 시작 흔적이 없고 눌리는 단추일 때만 누른다(이미 시작한 대화의 카드 단추는 기록으로 남아 있다, 10-27 10번)
  const go = await page.evaluate((시작) => {
    document.querySelectorAll('[data-synk="go"]').forEach((e) => e.removeAttribute("data-synk"));
    if (document.querySelector('[data-test-id="canvas-artifact-card"]') || new RegExp(시작).test(document.body.innerText)) return null;
    const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
    const el = [...document.querySelectorAll("button, [role=button]")].filter(vis).find((b) => /^(연구 시작|조사 시작|Start research)$/.test((b.innerText || "").trim()) && !b.disabled && b.getAttribute("aria-disabled") !== "true");
    if (el) el.setAttribute("data-synk", "go");
    return el ? (el.innerText || "").trim() : null;
  }, 시작흔적.source).catch(() => null);
  if (go) {
    // 단추를 화면 가운데로 끌어온 뒤 누른다(12-06 입력창에 가려 눌리지 않던 일)
    const 가운데로누름 = async () => {
      const 있음 = await page.evaluate(() => { const el = document.querySelector('[data-synk="go"]'); if (el) el.scrollIntoView({ block: 'center', inline: 'center' }); return !!el; }).catch(() => false);
      if (!있음) return false;
      await front();
      await page.waitForTimeout(400);
      return page.click('loc=css:[data-synk="go"]', { timeout: 8000, label: "start research (read)" }).then(() => true).catch(() => false);
    };
    // 진행 표시가 뜨는지 최대 ~15초 본다. 그 사이 마지막 답이 오류 꼴(「서버 용량이 부족합니다」)이면 일반 실패가 아니라
    // 판정 Gemini오류로 끝낸다 — 카본조사.js가 보낸목록에 Gemini오류로 적고 막힘(끝 코드 3)으로 넘긴다(12-06 GPT 검수 GA6).
    const 시작확인 = async () => {
      for (let i = 0; i < 10; i++) { await page.waitForTimeout(1500);
        // 진행 문구가 함께 든 답(「일부 사이트에서 오류가 발생했지만 계속 조사하는 중입니다.」)은 오류가 아니라 진행 중이다(2차 교차 검수 GB5)
        const 답 = await 마지막답();
        const 오류 = 시작흔적.test(답) ? "" : 오류답(답);
        if (오류) {
          await shot("오류답");
          log({ step: "판정", 상태: "Gemini오류", 까닭: `「연구 시작」 뒤 Gemini 오류 답: ${오류}`, 제목: J.제목 || null });
          if (새탭) await page.close().catch(() => {});
          const e = new Error(오류); e.done = true; throw e;
        }
        if (await page.evaluate((시작) => !!document.querySelector('[data-test-id="canvas-artifact-card"]') || new RegExp(시작).test(document.body.innerText), 시작흔적.source).catch(() => false)) return true;
      }
      return false;
    };
    const ok = await 가운데로누름();
    if (!ok) await fail("계획만 뜬 대화의 「연구 시작」을 못 누름", "실패");
    let 됨 = await 시작확인();
    if (!됨) {
      // 미시작이 확인됐을 때만 한 번 더(무한 재시도 없음)
      const 남은단추 = await page.evaluate(() => {
        document.querySelectorAll('[data-synk="go"]').forEach((e) => e.removeAttribute("data-synk"));
        const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
        const el = [...document.querySelectorAll("button, [role=button]")].filter(vis).find((b) => /^(연구 시작|조사 시작|Start research)$/.test((b.innerText || "").trim()) && !b.disabled && b.getAttribute("aria-disabled") !== "true");
        if (el) el.setAttribute("data-synk", "go");
        return !!el;
      }).catch(() => false);
      log({ step: "연구시작 다시", 남은단추 });
      if (남은단추) await 가운데로누름();
      됨 = await 시작확인();
    }
    await shot("연구시작");
    if (!됨) {
      if (새탭) await page.close().catch(() => {});
      await fail("「연구 시작」을 두 번 눌러도 진행 표시가 없음 — 다음 회차에 다시 본다", "실패");
    }
    log({ step: "연구시작", url: await page.url(), 진행표시: 됨, 제목: J.제목 || "" });
    if (새탭) await page.close().catch(() => {});
  } else {
    // ③ 덩이 → 판정. 보고서가 안 보이고 멈춤 단추가 없으면 조사 제목 카드를 연다
    let S = await survey();
    let 판 = 끝남판정(S, J.보낸때, Date.now(), J.지시문앞);
    const 덩이요약 = (S) => S.덩이들.map(({ text, ...r }) => r);
    log({ step: "덩이", 멈춤: S.멈춤, 진행: S.진행, 시작중만: S.시작중만, 상태: 판.상태, blocks: 덩이요약(S) });
    // 보고서 카드 제목 — 보낼 때 못 읽었으면(계획이 늦게 뜬 대화) 「웹사이트 N개」 줄이 붙은 카드의 첫 줄에서(11-27 「AI 초보용 최신 활용법과 신기능」)
    const 카드제목 = await page.evaluate(() => {
      // 새 화면은 제목 자리에 이름이 있다. 아래 옛 방식을 새 화면에 쓰면 그림 글자(progress_activity)가 제목으로 잡힌다(12-17)
      const 새 = [...document.querySelectorAll('[data-test-id="canvas-artifact-title"]')].pop() || document.querySelector('[data-test-id="deep-research-confirmation"] [data-test-id="title"]');
      if (새) return (새.innerText || "").trim();
      const els = [...document.querySelectorAll("button, [role=button], a, div")].filter((e) => { const t = (e.innerText || "").trim(); return t.length < 200 && /\n\s*웹사이트 \d+개/.test(t); });
      const e = els.sort((a, b) => a.innerText.length - b.innerText.length)[0];
      return e ? e.innerText.trim().split(/\n/)[0].trim() : "";
    }).catch(() => "");
    if (판.상태 !== "받음" && !S.멈춤) {
      const 제목 = String(J.제목 || 카드제목 || "").trim();
      const opened = await page.evaluate((제목) => {
        document.querySelectorAll('[data-synk="open"]').forEach((e) => e.removeAttribute("data-synk"));
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        const 새카드 = [...document.querySelectorAll('button[data-test-id="canvas-artifact-card"]')].filter(vis).pop();
        if (새카드) { 새카드.setAttribute("data-synk", "open"); 새카드.scrollIntoView({ block: "center" }); return (새카드.getAttribute("aria-label") || "").slice(0, 80); }
        const 머리 = 제목.slice(0, 12);
        const cands = [...document.querySelectorAll("button, [role=button], a, [class*=card], [class*=chip], immersive-entry-chip, deep-research-entry-chip-content")].filter(vis)
          .filter((x) => { const s = (x.innerText || x.getAttribute("aria-label") || "").trim(); return (머리 && s.startsWith(머리) && s.length < 300) || /^(보고서 열기|열기|Open|보고서)$/.test(s); })
          .filter((x) => !x.closest("nav, side-navigation-v2, bard-sidenav, mat-sidenav, [role=navigation]"));
        const b = cands.find((x) => !x.querySelector("[data-synk-blk]")) || cands[0];
        if (b) { b.setAttribute("data-synk", "open"); return (b.innerText || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").slice(0, 80); }
        return null;
      }, 제목).catch(() => null);
      if (opened) {
        await front();
        await page.click('loc=css:[data-synk="open"]', { timeout: 15000, label: "open research report" }).catch(() => {});
        await page.waitForTimeout(6000);
        // 새 화면은 판이 먼저 열리고 본문이 늦게 찬다 — 조사 중(진행 띠)이 아니면 본문 길이가 두 번 이어 같아질 때까지 18초 안에서 더 본다(덜 찬 글을 보고서로 받지 않게)
        const 본문길이 = () => page.evaluate(() => {
          const 판 = document.querySelector('[data-testid="side-panel-deep-research-content"]');
          if (!판 || 판.querySelector('[data-testid="deep-research-in-progress-banner"]')) return -1;
          const 본문 = 판.querySelector("[data-inline-copy-host]");
          return 본문 ? (본문.innerText || "").length : 0;
        }).catch(() => -1);
        for (let i = 0, 앞 = await 본문길이(); i < 12 && 앞 !== -1; i++) { await page.waitForTimeout(1500); const 지금 = await 본문길이(); if (지금 > 0 && 지금 === 앞) break; 앞 = 지금; }
        S = await survey();
        판 = 끝남판정(S, J.보낸때, Date.now(), J.지시문앞);
        log({ step: "카드 엶", opened, 멈춤: S.멈춤, 진행: S.진행, 상태: 판.상태, blocks: 덩이요약(S) });
      } else log({ step: "카드 없음", 제목 });
    }
    // 덩이를 모두 따로 남긴다(사람이 무엇이 보고서인지 다시 볼 수 있게)
    await fs.mkdir(J.덩이폴더, { recursive: true }).catch(() => {});
    for (const b of S.덩이들) await fs.writeFile(`${J.덩이폴더}/${String(b.i).padStart(2, "0")}_${b.tag}_${b.n}.txt`, b.text, "utf8").catch(() => {});
    await shot("읽기");
    let 글자 = 0, 표 = 0, 링크들 = [];
    if (판.보고서 && (판.상태 === "받음" || 판.상태 === "불완전")) {
      const { md, 링크 } = await 마크다운(판.보고서.i);
      await fs.writeFile(J.받을곳, md, "utf8");
      글자 = md.length;
      표 = 판.보고서.tables;
      링크들 = 링크;
    }
    log({ step: "판정", 상태: 판.상태, 까닭: 판.까닭 || null, 제목: J.제목 || 카드제목 || null, 글자, 표, 제목수: 판.보고서 ? 판.보고서.heads : 0, 링크수: 링크들.length, 링크들: 링크들.slice(0, 200) });
    // 다 받았거나 버린 대화면 내가 연 탭을 닫는다. 도는 중인 탭도 닫는다(연구는 서버에서 돈다) — 계획 생성 중에 남겨 둔 보내기 탭은 건드리지 않는다
    if (새탭) await page.close().catch(() => {});
    else if (판.상태 === "받음" || 판.상태 === "버림") await page.close().catch(() => {});
  }
} catch (e) {
  if (!e.done) { await shot("오류"); log({ step: "실패", kind: "오류", why: String(e && e.message || e).slice(0, 300) }); }
}
