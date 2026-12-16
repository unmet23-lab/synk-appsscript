// 카본 조사 보내기 — ego 페이지 스크립트(2026-11-27). tools/수요스캔/카본조사.js가 globalThis.JOB과 판단 함수(카본인가 · 수준순위 · 가장높은수준 ·
// 카본모드맞나 — tools/아르곤웹.js와 같은 것)를 앞에 붙여 `ego-browser nodejs` 표준 입력으로 돌린다. 부르는 쪽이 공용 차례 a 줄을 쥐고 있다.
//   JOB = { u, account, space, profile, prompt(한 줄), mark(보냄 표시 경로), shots, piece, model(모드 메뉴의 모델 이름 — 빈 글이면 카본), level(사고 수준 이름 — 빈 글이면 가장 높은 단계 · 「기본」이면 건드리지 않음) }
// 12-01: Gemini 모드 메뉴에 「심층 분석 4 Neon」이 새로 생긴 뒤 카본으로 보낸 딥리서치는 오류 답(「오류가 발생한 것 같습니다」)을 남기거나
// 빈 답에 머물렀다. 화면은 보낸 글이 떴다가 빈 새 채팅으로 돌아가 「튕김」으로 보였다. 같은 지시문을 Neon으로 보내자 12초 만에 연구를 시작했다.
// 한 번에 새 대화 하나: 첫 화면 → 계정 확인 → 카본 + 사고 수준 가장 높은 단계 → 「업로드 및 도구」의 딥리서치 → 지시문 → 모드 칸 · 딥리서치 칩 확인 →
// 보냄 표시를 쓰고 실제 클릭 → 대화 주소 · 보낸 글 확인 → 연구 계획의 「연구 시작」을 표식을 달자마자 실제 클릭 → 진행 표시 확인 → 탭을 닫고 끝.
// 선례: ego/argon-dr-trial-20261102/dr_send.mjs(11-02 수요 스캔 딥리서치 시험) · tools/아르곤웹.mjs 「모드 고르기」. 함정: docs/현장노트/gemini_사진.md 「딥리서치」.
// 로봇 확인(sorry) · 한도 · 거절(「저는 언어 모델이고…」) · 동의 창은 누르지 않고 멈춘다. 누른 뒤에는 어떤 실패에도 다시 보내지 않는다(부르는 쪽이 표시로 막는다).
const fs = await import("node:fs/promises");
const J = globalThis.JOB;
if (typeof 카본모드맞나 !== "function") throw new Error("판단 함수가 없다 — tools/수요스캔/카본조사.js로 부른다");
const { u, account, prompt, mark } = J;
const SHOT = J.shots;
await fs.mkdir(SHOT, { recursive: true }).catch(() => {});
const log = (o) => console.log(JSON.stringify({ ...o, t: new Date().toISOString().slice(11, 19) }));
const 서울 = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Seoul" });
let page = null, 누름 = false;
const shot = async (n) => { if (!page) return; try { await Promise.race([page.screenshot({ path: `${SHOT}/${J.piece}_보내기_${n}.png` }), new Promise((_, j) => setTimeout(() => j(new Error("4초 넘음")), 4000))]); } catch (e) { log({ step: "찍기 실패", n, e: String(e).slice(0, 100) }); } };
const fail = async (why, kind = "실패", more = {}) => { await shot("실패"); log({ step: "실패", kind, why, ...more }); const e = new Error(why); e.done = true; throw e; };
const front = () => (page ? page.cdp("Page.bringToFront", {}).catch(() => {}) : null);
// 12-16 밤부터 a · e 줄에 먼저 온 새 화면은 입력창 · 「+」 · 모드 단추 · 질문과 답 요소의 이름이 모두 다르다 — 옛 이름과 새 이름을 함께 찾는다(아르곤웹.mjs와 같은 이름)
const 입력창자리 = 'loc=css:[aria-label="Gemini 프롬프트 입력"], [data-test-id="prompt-input"][contenteditable="true"]';
const 더하기자리 = 'loc=css:button[aria-label="업로드 및 도구"], button[aria-label^="입력 메뉴를 열고"]';
const 모드자리 = 'loc=css:button[aria-label^="모드 선택 도구 열기"], button[aria-label^="선택한 모델"]';
const 시작흔적 = /연구를 진행하는 동안|조사 시작 중|조사하는 중|웹사이트 \d+개|Researching|연구가 완료되면 알려/;
// 「연구 시작」 단추를 화면 가운데로 끌어온 뒤 누른다(12-06 입력창에 가려 눌리지 않던 일). 표식이 없으면 false
const 가운데로누름 = async () => {
  const 있음 = await page.evaluate(() => { const el = document.querySelector('[data-synk="go"]'); if (el) el.scrollIntoView({ block: 'center', inline: 'center' }); return !!el; }).catch(() => false);
  if (!있음) return false;
  await front();
  await page.waitForTimeout(400);
  return page.click('loc=css:[data-synk="go"]', { timeout: 5000, label: "start research" }).then(() => true).catch(() => false);
};
// 마지막 답(model-response) 글
const 마지막답 = () => page.evaluate(() => { const r = [...document.querySelectorAll('model-response, [data-test-id="model-response"]')].pop(); return r ? r.innerText.slice(0, 2000) : ""; }).catch(() => "");
// 누른 뒤 진행 표시가 뜨는지 본다(최대 ~15초). 그 사이 마지막 답이 오류 · 한도 · 거절 꼴이면 「보냄모름」이 아니라 그 상태로 바로 멈춘다
// (12-06 GPT 검수 GA6: 「연구 시작」을 누른 뒤 「서버 용량이 부족합니다」가 떠도 진행 표시가 없다는 보냄모름으로 적혀 조기 중단이 안 걸렸다)
const 시작확인 = async (url) => {
  for (let i = 0; i < 10; i++) { await page.waitForTimeout(1500);
    const 답 = await 마지막답();
    // 진행 문구가 함께 든 답(「일부 사이트에서 오류가 발생했지만 계속 조사하는 중입니다.」)은 오류가 아니라 진행 중이다(2차 교차 검수 GB5)
    const 진행답 = 시작흔적.test(답);
    if (!진행답 && 오류답(답)) await fail(`「연구 시작」 뒤 Gemini 오류 답 — ${오류답(답)}`, "Gemini오류", { url });
    if (한도꼴.test(답)) await fail(`「연구 시작」 뒤 한도 문구: ${답.replace(/\s+/g, " ").slice(0, 120)}`, "한도", { url });
    if (거절꼴.test(답)) await fail("「연구 시작」 뒤 딥리서치 거절(언어 모델 · 도울 수 없음)", "거절", { url });
    // 새 화면(12-17)은 시작하면 마지막 답에 조사 카드(canvas-artifact-card)가 붙는다
    if (await page.evaluate((src) => !!document.querySelector('[data-test-id="canvas-artifact-card"]') || new RegExp(src).test(document.body.innerText), 시작흔적.source).catch(() => false)) return true;
  }
  return false;
};
const 거절꼴 = /저는 언어 모델이고|도와드릴 능력이 없습니다|언어 모델일 뿐이라|I'm a language model|can't help with that/;
const 한도꼴 = /한도는 .*초기화|사용량 한도에 도달|한도에 도달했|limit.*reset/i;
// 딥리서치 첫 답이 오류 한두 문장뿐인 꼴(12-01 「요청하신 작업을 처리하는 중에 오류가 발생했습니다. 다시 시도해 주시겠어요?」 · 「오류가 발생한 것 같습니다. 다른 작업을 도와드릴까요?」 · 「서버 용량이 부족합니다. 나중에 다시 시도해 보세요.」)
const 오류답 = (글) => { const t = String(글 || "").replace(/^답:\s*/, "").replace(/Gemini의 응답/g, "").replace(/\s+/g, " ").trim(); return t.length > 0 && t.length < 160 && /오류가 발생|문제가 발생했습니다|서버 용량이 부족|Something went wrong|An error occurred|at capacity/i.test(t) ? t : ""; };
const 모델 = String(J.model || "카본").trim();
const 모델글 = 모델 === "카본" ? "Carbon|카본" : 모델.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const 모델꼴 = new RegExp(모델글, "i");
const 수준건너뜀 = J.level === "기본";

const state = () => page.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const labs = [...document.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || "");
  const mode = labs.find((t) => t.startsWith("모드 선택 도구 열기") || t.startsWith("선택한 모델")) || "";
  const ed = document.querySelector('[aria-label="Gemini 프롬프트 입력"]') || document.querySelector('rich-textarea [contenteditable="true"]') || document.querySelector('[data-test-id="prompt-input"][contenteditable="true"]');
  const len = ed ? ed.innerText.replace(/\s+/g, "").length : -1;
  const sb = document.querySelector('[aria-label="메시지 보내기"]');
  const send = sb ? (sb.disabled || sb.getAttribute("aria-disabled") === "true" ? "off" : "on") : "none";
  // 딥리서치 칩 — 입력창을 품은 상자(모드 단추가 함께 든 가장 가까운 조상) 안에서만 본다(사이드바 대화 제목 · 메뉴 항목을 칩으로 읽지 않게)
  let 상자 = ed;
  for (let i = 0; i < 12 && 상자 && !상자.querySelector('button[aria-label^="모드 선택 도구 열기"], button[aria-label^="선택한 모델"]'); i++) 상자 = 상자.parentElement;
  const 칩글 = 상자 ? [...상자.querySelectorAll("button, [role=button], mat-chip, [class*=chip]")].filter((b) => vis(b) && !(ed && ed.contains(b)))
    .map((b) => `${b.innerText || ""} ${b.getAttribute("aria-label") || ""}`.replace(/\s+/g, " ").trim()).filter(Boolean) : [];
  const dr = 칩글.some((t) => /Deep Research|딥 ?리서치/i.test(t));
  const body = document.body.innerText;
  return { path: location.pathname, len, send, mode, dr, 칩: 칩글.filter((t) => /Research|리서치/i.test(t)).slice(0, 3),
    limit: /한도는 .*초기화|사용량 한도에 도달|한도에 도달했/.test(body), sorry: /sorry/.test(location.href),
    consent: /필요한 권리가 있는지 확인|동영상 제작에 관한 알림/.test(body) && /동의/.test(body) };
});

try {
  // 공간 — 처음 만들 때만 프로필을 넘긴다(이미 있는 이름에 넘기면 ego가 막는다, 현장 노트 11-07)
  const old = (await listTaskSpaces()).find((s) => s.name === J.space);
  if (old && old.profileId && old.profileId !== J.profile) await fail(`공간 「${J.space}」이 ${old.profileId}에 있다(${J.profile} 아님)`, "멈춤");
  const task = old ? await taskSpace(J.space) : await taskSpace(J.space, { profileId: J.profile });
  // 앞 실행이 남긴 빈 새 채팅 탭(대화 번호 없는 /app · 빈 탭)은 닫는다 — 계획을 기다리며 둔 대화 탭(/app/<번호>)은 둔다
  for (const p of await task.pages()) { const pu = await p.url().catch(() => ""); if (/^https:\/\/gemini\.google\.com\/u\/\d+\/app\/?$/.test(pu) || /^chrome:\/\/new-?tab/.test(pu) || pu === "about:blank") await p.close().catch(() => {}); }
  page = await task.newPage();
  log({ step: "시작", space: task.spaceId, page: page.label, len: prompt.length });
  const win = await page.cdp("Browser.getWindowForTarget", {}).catch(() => null);
  if (win && win.bounds && win.bounds.windowState === "minimized") { await page.cdp("Browser.setWindowBounds", { windowId: win.windowId, bounds: { windowState: "normal" } }).catch(() => {}); await page.waitForTimeout(1500); }
  await front();
  // 11-27 21:28 첫 열기가 덜 그려진 껍데기(이름 없는 textarea · 「plus mic」뿐, 단추 0)에서 7분 멈췄다 — 새로 고치자 바로 떴다.
  // 그래서 한 번에 40초만 기다리고 세 번까지 다시 연다(goto 시간 초과는 그대로 넘어가 화면을 본다)
  let s = { mode: "", len: -1 };
  for (let k = 0; k < 3; k++) {
    await page.goto(`https://gemini.google.com/u/${u}/app`).catch((e) => { if (!/navigation committed|timed out|timeout|ERR_ABORTED/i.test(e.message)) throw e; });
    for (let i = 0; i < 20; i++) { await page.waitForTimeout(2000); if (/sorry/.test(await page.url().catch(() => ""))) break; s = await state().catch(() => s); if (s.mode || s.len >= 0) break; }
    if (s.mode || s.len >= 0 || /sorry/.test(await page.url().catch(() => ""))) break;
    log({ step: "다시 엶", k: k + 1, why: "입력창이 40초 안에 안 뜸(덜 그려진 첫 화면)" });
  }
  if (/sorry/.test(await page.url())) await fail("로봇 확인 화면(sorry) — 멈춤, 유호님 손", "sorry");
  if (s.len < 0 && !s.mode) await fail("첫 화면 입력창이 안 뜸");
  if (s.limit) await fail("사용량 한도 문구가 보임", "한도");
  if (s.consent) await fail("동의 창이 떴다 — 누르지 않는다", "멈춤");
  // 「정확한 위치」 창은 위치를 주지 않는 쪽(닫기)으로만(아르곤웹 11-12)
  const 위치창닫기 = async () => {
    const 있음 = await page.evaluate(() => {
      for (const d of document.querySelectorAll('[role=dialog], [role=alertdialog], mat-dialog-container, .cdk-overlay-pane')) {
        const r = d.getBoundingClientRect();
        if (!r.width || !/정확한 위치/.test(d.innerText || "")) continue;
        const b = [...d.querySelectorAll("button")].find((x) => /^(닫기|Close|아니요|나중에)$/.test((x.innerText || x.getAttribute("aria-label") || "").trim()));
        if (b) { b.setAttribute("data-synk", "loc-close"); return true; }
      }
      return false;
    }).catch(() => false);
    if (있음) { await page.click('loc=css:[data-synk="loc-close"]', { timeout: 10000, label: "close location prompt" }).catch(() => {}); await page.waitForTimeout(800); log({ step: "위치창 닫음" }); }
  };
  await 위치창닫기();
  const whoNow = () => page.evaluate(() => [...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).filter((t) => /@/.test(t)).join(" | ")).catch(() => "");
  let who = await whoNow();
  for (let i = 0; i < 5 && !/@/.test(who); i++) { await page.waitForTimeout(2000); who = await whoNow(); }
  log({ step: "계정", u, account, who: who.replace(/\s+/g, " ").slice(0, 100) });
  if (!who.includes(`${account}@`)) await fail(`계정이 ${account}가 아님(/u/${u}): ${who.replace(/\s+/g, " ").slice(0, 100) || "계정 표시 없음"}`, "멈춤");

  // 빈 입력창에서는 모드 단추가 숨는다 — 「.」을 먼저 넣는다(아르곤웹 10-31). 지시문을 넣을 때 지운다
  if (!s.mode && s.len >= 0) {
    await front();
    await page.click(입력창자리, { timeout: 15000, label: "focus prompt box" }).catch(() => {});
    await page.waitForTimeout(400);
    await page.keyboard.insertText(".");
    for (let i = 0; i < 15; i++) { await page.waitForTimeout(2000); s = await state().catch(() => s); if (s.mode) break; }
  }
  const mark_ = (re, tag) => page.evaluate(({ re, tag }) => {
    document.querySelectorAll(`[data-synk="${tag}"]`).forEach((e) => e.removeAttribute("data-synk"));
    const r = new RegExp(re);
    const el = [...document.querySelectorAll("gem-menu-item, [role=menuitem], [role=menuitemradio], input-companion-item, button")]
      .find((e) => r.test((e.innerText || "").trim()) && e.getBoundingClientRect().width > 0);
    if (el) el.setAttribute("data-synk", tag);
    return !!el;
  }, { re, tag });
  const openTools = async () => {
    for (let i = 0; i < 3; i++) {
      s = await state();
      if (s.mode) return;
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(500);
      await front();
      await page.click(더하기자리, { timeout: 15000, label: "open tools panel" }).catch(() => {});
      for (let k = 0; k < 8; k++) { await page.waitForTimeout(1500); s = await state(); if (s.mode) return; }
    }
    s = await state();
    if (!s.mode) await fail("모드 단추가 없음(도구 판을 열어도)");
  };
  const 모드단추누르기 = async () => {
    for (let i = 0; ; i += 1) {
      try { await front(); await page.click(모드자리, { timeout: 15000, label: "open mode menu" }); return; } catch (e) {
        if (i >= 2) throw e;
        await 위치창닫기();
        await page.keyboard.press("Escape").catch(() => {});
        await page.waitForTimeout(3000);
        await openTools();
      }
    }
  };
  // 모델(기본 카본) + 사고 수준(아르곤웹 chooseCarbon과 같은 길 — 단계 이름에 기대지 않고 순위로). 「기본」이면 사고 수준은 그대로 둔다
  let 고른수준 = 수준건너뜀 ? { 글: "기본", 순위: -1 } : null;
  const OK = (m) => {
    const t = String(m || "");
    if (!모델꼴.test(t)) return false;
    if (수준건너뜀) return true;
    const 첫말 = String((고른수준 && 고른수준.글) || "").trim().split(/\s+/)[0];
    return !!첫말 && t.toLowerCase().includes(첫말.toLowerCase());
  };
  const 단계글들 = () => page.evaluate(() => [...document.querySelectorAll("gem-menu-item, [role=menuitem], [role=menuitemradio]")]
    .filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.innerText || "").trim()).filter(Boolean));
  const 단계표시 = (글) => page.evaluate(({ 글 }) => {
    document.querySelectorAll('[data-synk="lvl"]').forEach((e) => e.removeAttribute("data-synk"));
    const el = [...document.querySelectorAll("gem-menu-item, [role=menuitem], [role=menuitemradio]")]
      .find((e) => e.getBoundingClientRect().width > 0 && (e.innerText || "").trim().split(/\r?\n/)[0].trim() === 글);
    if (el) el.setAttribute("data-synk", "lvl");
    return !!el;
  }, { 글 });
  const chooseCarbon = async () => {
    for (let i = 0; i < 3; i++) {
      await openTools();
      if (OK(s.mode)) return;
      await 모드단추누르기();
      await page.waitForTimeout(1300);
      if (!모델꼴.test(s.mode) && (await mark_(`(?:^|\\s)(?:\\d+(?:\\.\\d+)?\\s*)?(?:${모델글})(?:\\s|$)`, "carbon"))) {
        await page.click('loc=css:[data-synk="carbon"]', { timeout: 15000, label: `choose ${모델}` });
        await page.waitForTimeout(1300);
        await openTools();
        if (수준건너뜀) { await page.keyboard.press("Escape").catch(() => {}); await page.waitForTimeout(700); continue; }
        await 모드단추누르기();
        await page.waitForTimeout(1300);
      }
      if (!수준건너뜀 && (await mark_("^사고 수준", "think"))) {
        await page.click('loc=css:[data-synk="think"]', { timeout: 15000, label: "open thinking submenu" });
        await page.waitForTimeout(1300);
        const 글들 = await 단계글들();
        // JOB의 level 칸에 이름이 있으면 그 단계, 비었으면 가장 높은 단계(11-30 PATH 「보통」 시험)
        const 높은 = J.level ? (글들.map((g, 차례) => ({ 글: g.trim().split(/\r?\n/)[0].trim(), 순위: 수준순위(g), 차례 })).find((x) => x.순위 >= 0 && x.글 === J.level) || null) : 가장높은수준(글들);
        log({ step: "levels", 단계: 글들.filter((g) => 수준순위(g) >= 0).map((g) => g.split(/\r?\n/)[0].trim()), 고름: 높은 ? 높은.글 : null });
        if (높은) {
          고른수준 = 높은;
          if (await 단계표시(높은.글)) { await page.click('loc=css:[data-synk="lvl"]', { timeout: 15000, label: "choose top thinking level" }); await page.waitForTimeout(1300); }
        }
      }
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(700);
    }
    await openTools();
  };
  await chooseCarbon();
  if (!OK(s.mode)) await fail(`모드가 ${모델} · ${J.level || "가장 높은 단계"}(${고른수준 ? 고른수준.글 : "단계를 못 읽음"})가 아님: ${s.mode}`);
  log({ step: "모드", mode: s.mode, level: 고른수준.글, rank: 고른수준.순위 });

  // 딥리서치 — 「업로드 및 도구」 메뉴에 바로 있거나 「도구 더보기」 하위 메뉴에 있다(10-26). 메뉴 항목은 가장 안쪽 글 요소를 실제 클릭, 안 되면 문서 쪽 click
  const menuText = () => page.evaluate(() => [...document.querySelectorAll("[role=menu], .cdk-overlay-pane, mat-bottom-sheet-container")]
    .map((m) => (m.innerText || "").trim() || (m.textContent || "").replace(/\s+/g, " ").trim()).join(" / ")).catch(() => "");
  const markInner = (re, tag) => page.evaluate(({ re, tag }) => {
    document.querySelectorAll(`[data-synk="${tag}"]`).forEach((e) => e.removeAttribute("data-synk"));
    const r = new RegExp(re);
    const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
    const 판 = [...document.querySelectorAll("[role=menu], .cdk-overlay-pane, mat-bottom-sheet-container")];
    const cands = 판.flatMap((m) => [...m.querySelectorAll("*")]).filter((e) => vis(e) && r.test((e.innerText || "").trim()));
    const inner = cands.filter((e) => ![...e.children].some((c) => vis(c) && r.test((c.innerText || "").trim())));
    const el = inner[0];
    if (el) el.setAttribute("data-synk", tag);
    return el ? el.tagName + ":" + (el.innerText || "").trim().slice(0, 40) : null;
  }, { re, tag });
  const jsClickMenu = (re) => page.evaluate((re) => {
    const r = new RegExp(re);
    const 글 = (e) => (e.textContent || "").replace(/\s+/g, " ").trim();
    // 메뉴 판 안 모든 요소에서 글이 맞는 가장 안쪽 것(span이어도 된다)을 고르고, 누를 곳은 그 위의 메뉴 항목이다.
    // 11-29 02시 두 번: 「Deep Research」 글은 span에 있는데 span을 후보에서 빼고, 그 span을 품은 단추 · div도 「자식이 맞는다」로 걸러
    // 고를 것이 하나도 없었다(창이 가려져 실제 클릭이 실패하면 이 길뿐이다).
    const 판 = [...document.querySelectorAll(".cdk-overlay-pane, [role=menu], mat-bottom-sheet-container")];
    const items = 판.flatMap((m) => [...m.querySelectorAll("*")]).filter((e) => r.test(글(e)));
    const inner = items.filter((e) => ![...e.children].some((c) => r.test(글(c))));
    const el = inner[0];
    if (!el) return null;
    const target = el.closest("button, [role=menuitem], [role=menuitemcheckbox], [role=option], gem-menu-item, mat-list-item, li") || el;
    target.click();
    return target.tagName + ":" + (target.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40);
  }, re);
  const DR = "^(Deep Research|딥 ?리서치)$";
  let mt = "";
  for (let i = 0; i < 2 && !/Deep Research|딥 ?리서치|도구 더보기/.test(mt); i++) {
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(600);
    await front();
    await page.click(더하기자리, { timeout: 15000, label: "open tools menu" }).catch(() => {});
    for (let k = 0; k < 6 && !/Deep Research|딥 ?리서치|도구 더보기/.test(mt); k++) { await page.waitForTimeout(1000); mt = await menuText(); }
  }
  if (!/Deep Research|딥 ?리서치/.test(mt) && /도구 더보기/.test(mt)) {
    // 11-27: 「도구 더보기」(gem-menu-item, aria-haspopup=menu)는 누르면 강조만 되고 하위 메뉴가 안 열린다 — 마우스를 올려야 열린다
    let more = await markInner("^도구 더보기$", "more");
    if (more) await page.hover('loc=css:[data-synk="more"]', { timeout: 15000, label: "hover more tools" }).catch(() => {});
    for (let k = 0; k < 6 && !/Deep Research|딥 ?리서치/.test(mt); k++) { await page.waitForTimeout(1000); mt = await menuText(); }
    if (!/Deep Research|딥 ?리서치/.test(mt)) {
      if (more) await page.click('loc=css:[data-synk="more"]', { timeout: 15000, label: "open more tools" }).catch(() => {});
      else more = await jsClickMenu("^도구 더보기$");
      for (let k = 0; k < 4 && !/Deep Research|딥 ?리서치/.test(mt); k++) { await page.waitForTimeout(1000); mt = await menuText(); }
    }
  }
  log({ step: "메뉴", mt: mt.replace(/\s+/g, " ").slice(0, 300) });
  if (!/Deep Research|딥 ?리서치/.test(mt)) await fail("메뉴에 딥리서치가 없음");
  let m = await markInner(DR, "dr");
  if (m) await page.click('loc=css:[data-synk="dr"]', { timeout: 15000, label: "choose Deep Research" }).catch(() => { m = null; });
  if (!m) m = await jsClickMenu(DR);
  if (!m) await fail("딥리서치 항목을 못 누름");
  await page.waitForTimeout(2000);
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(600);
  s = await state();
  await shot("도구고름");
  log({ step: "도구고름", m, mode: s.mode, dr: s.dr, 칩: s.칩 });

  // 지시문 — 한 줄(부르는 쪽이 이음). 공백을 뺀 길이끼리 견준다(현장 노트 10-22)
  await front();
  await page.click(입력창자리, { timeout: 15000, label: "focus prompt box" }).catch(async () => {
    await page.click('loc=css:rich-textarea [contenteditable="true"]', { timeout: 15000, label: "focus prompt box" });
  });
  await page.waitForTimeout(500);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(400);
  await page.keyboard.insertText(prompt);
  await page.waitForTimeout(2500);
  s = await state();
  const want = prompt.replace(/\s+/g, "").length;
  if (Math.abs(s.len - want) > 3) await fail(`지시문 길이가 다름 ${s.len}/${want}`);
  for (let i = 0; i < 20 && s.send !== "on"; i++) { await page.waitForTimeout(1500); s = await state(); }
  if (s.send !== "on") await fail("보내기 단추가 안 켜짐");
  // 보내기 직전: 모드 칸에 「카본」과 고른 단계가 함께, 딥리서치 칩이 붙어 있어야 한다. 아니면 보내지 않는다
  if (!OK(s.mode)) await fail(`보내기 직전 모드 칸이 ${모델} · ${고른수준.글}이 아님: ${s.mode}`);
  if (!s.dr) await fail("보내기 직전 딥리서치 칩이 없음");
  if (s.limit) await fail("보내기 직전 한도 문구", "한도");
  const raf = await page.evaluate(() => new Promise((r) => { const t0 = performance.now(); const to = setTimeout(() => r(5000), 5000); requestAnimationFrame(() => { clearTimeout(to); r(Math.round(performance.now() - t0)); }); })).catch(() => -1);
  await shot("보내기전");
  log({ step: "보내기전", mode: s.mode, dr: s.dr, len: s.len, want, raf });

  // 보냄 표시를 쓰고(이 뒤로는 부르는 쪽이 다시 보내지 않는다) 실제 클릭 한 번(문서 쪽 click은 글이 빠진 채 간다)
  const 보낸때 = new Date().toISOString();
  const 표시쓰기 = (url) => fs.writeFile(mark, JSON.stringify({ 보낸때, 대화: url || null, 계정: account, u, 시각: 서울() }, null, 1) + "\n", "utf8").catch(() => {});
  await 표시쓰기(null);
  누름 = true;
  log({ step: "누름", 보낸때 });
  // 누른 뒤 새로 뜬 알림 · 답 글을 모은다. 11-30에는 보낸 글이 떴다가 대화 주소 없이 빈 새 채팅으로 돌아가는 튕김이 하루 아홉 번 났는데
  // 까닭 글이 남지 않았다. 누르기 전에 있던 글은 빼고, 한도 문구가 보이면 「한도」로 멈춘다(누른 뒤라 다시 보내지 않는 것은 같다)
  const 화면글 = () => page.evaluate(() => {
    const t = (sel) => [...document.querySelectorAll(sel)].map((e) => (e.innerText || "").replace(/\s+/g, " ").trim()).filter(Boolean);
    return [...t('simple-snack-bar, mat-snack-bar-container, .mat-mdc-snack-bar-label, [role="alert"], [role="status"]'), ...t('model-response, [data-test-id="model-response"]').map((x) => `답: ${x.slice(0, 200)}`)];
  }).catch(() => []);
  const 앞글 = new Set(await 화면글());
  const 뒤글 = [];
  const 뒤보기 = async () => { for (const x of await 화면글()) if (!앞글.has(x) && !뒤글.includes(x)) { 뒤글.push(x); log({ step: "누른뒤글", 글: x.slice(0, 300) }); } };
  const 뒤한도 = () => 뒤글.some((x) => 한도꼴.test(x));
  const 뒤오류 = () => 뒤글.map(오류답).find(Boolean) || "";
  const 멈출글 = () => 뒤한도() || !!뒤오류();
  await page.evaluate(() => document.querySelector('[aria-label="메시지 보내기"]')?.scrollIntoView({ block: "center" }));
  await front();
  await page.click('loc=css:[aria-label="메시지 보내기"]', { timeout: 15000, label: "send research prompt" });
  let url = await page.url();
  for (let i = 0; i < 40 && !/\/app\/[0-9a-f]+/.test(url) && !멈출글(); i++) { await page.waitForTimeout(1500); await 뒤보기(); url = await page.url(); }
  if (!/\/app\/[0-9a-f]+/.test(url) && !멈출글()) {
    // 주소가 늦게 붙는 때가 있다(10-27 10번) — 보낸 글이 보이면 3분 더
    const q0 = await page.evaluate(() => { const q = [...document.querySelectorAll('user-query, [data-test-id="user-query"]')].pop(); return q ? q.innerText.replace(/\s+/g, "").length : 0; }).catch(() => 0);
    log({ step: "주소기다림", q0, want });
    if (q0 >= want * 0.9) for (let i = 0; i < 120 && !/\/app\/[0-9a-f]+/.test(url) && !멈출글(); i++) { await page.waitForTimeout(1500); await 뒤보기(); url = await page.url(); }
  }
  if (/sorry/.test(url)) await fail("보낸 뒤 로봇 확인(sorry)", "sorry");
  // 오류 답은 연구가 시작되지 않은 것이다 — 「보냄모름」이 아니라 「Gemini오류」(다음 회차가 다시 보내도 겹치지 않는다)
  if (뒤오류()) await fail(`Gemini 오류 답 — ${뒤오류()} — 모델이 ${모델}인데 딥리서치가 이 모델을 받지 않을 수 있다(12-01 카본)`, "Gemini오류", /\/app\/[0-9a-f]+/.test(url) ? { url } : {});
  if (!/\/app\/[0-9a-f]+/.test(url)) {
    const 글 = 뒤글.join(" / ").slice(0, 240);
    if (뒤한도()) await fail(`보낸 뒤 한도 문구 — ${글}`, "한도");
    await fail(`보낸 뒤 대화 주소가 안 생김(튕김) — 다시 보내지 않음${글 ? ` — 누른 뒤 뜬 글: ${글}` : " — 누른 뒤 뜬 글 없음"}`, "보냄모름");
  }
  await 표시쓰기(url);
  let qlen = 0;
  for (let i = 0; i < 10 && qlen < want * 0.9; i++) { await page.waitForTimeout(1500); qlen = await page.evaluate(() => { const q = [...document.querySelectorAll('user-query, [data-test-id="user-query"]')].pop(); return q ? q.innerText.replace(/\s+/g, "").length : 0; }).catch(() => 0); }
  log({ step: "보냄", url, qlen, want });
  if (qlen < want * 0.9) await fail(`보낸 글자가 모자람 ${qlen}/${want} — 다시 보내지 않음`, "보냄모름", { url });

  // 연구 계획 → 「연구 시작」(3분). 거절 · 한도 · sorry면 바로 멈춘다
  const 계획제목 = () => page.evaluate(() => {
    const 새 = document.querySelector('[data-test-id="deep-research-confirmation"] [data-test-id="title"]'); // 새 화면의 계획 카드는 제목 자리에 이름이 있다
    if (새 && (새.innerText || "").trim()) return 새.innerText.trim();
    const b = [...document.querySelectorAll("button, [role=button]")].find((x) => /^(연구 시작|조사 시작|Start research)$/.test((x.innerText || "").trim()));
    let e = b;
    for (let i = 0; i < 12 && e; i++) {
      e = e.parentElement;
      const t = (e && e.innerText || "").trim();
      if (t.length > 60) {
        const ls = t.split(/\n+/).map((x) => x.trim()).filter(Boolean);
        return ls.find((l) => l.length >= 4 && l.length <= 80 && !/^(연구 시작|조사 시작|계획 수정|Start research|Edit plan|.*더보기)$/.test(l) && !/^\d+[.)]?$/.test(l)) || "";
      }
    }
    return "";
  }).catch(() => "");
  let started = null, 제목 = "";
  for (let i = 0; i < 90 && !started; i++) {
    await page.waitForTimeout(2000);
    if (/sorry/.test(await page.url().catch(() => ""))) await fail("로봇 확인(sorry)", "sorry", { url });
    const 답 = await 마지막답();
    if (거절꼴.test(답)) await fail("딥리서치 거절(언어 모델 · 도울 수 없음)", "거절", { url });
    if (한도꼴.test(답)) await fail(`한도 문구: ${답.replace(/\s+/g, " ").slice(0, 120)}`, "한도", { url });
    if (오류답(답)) await fail(`Gemini 오류 답 — ${오류답(답)} — 모델이 ${모델}인데 딥리서치가 이 모델을 받지 않을 수 있다(12-01 카본)`, "Gemini오류", { url });
    started = await page.evaluate(() => {
      document.querySelectorAll('[data-synk="go"]').forEach((e) => e.removeAttribute("data-synk"));
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const el = [...document.querySelectorAll("button, [role=button]")].filter(vis)
        .find((b) => /^(연구 시작|조사 시작|Start research)$/.test((b.innerText || "").trim()) && !b.disabled && b.getAttribute("aria-disabled") !== "true");
      if (el) el.setAttribute("data-synk", "go");
      return el ? (el.innerText || "").trim() : null;
    }).catch(() => null);
    // 표식을 달자마자 실제 클릭 — 사이에 스크린샷 · 다른 조작을 끼우지 않는다(10-26 2번)
    if (started) {
      let ok = await 가운데로누름();
      if (!ok) {
        await page.evaluate(() => { const el = [...document.querySelectorAll("button, [role=button]")].find((b) => /^(연구 시작|조사 시작|Start research)$/.test((b.innerText || "").trim()) && !b.disabled); if (el) el.setAttribute("data-synk", "go"); }).catch(() => {});
        ok = await 가운데로누름();
      }
      if (!ok) await fail("「연구 시작」을 누르지 못함 — 읽기가 그 대화에서 다시 누른다", "계획", { url });
    }
  }
  if (!started) {
    제목 = await 계획제목();
    log({ step: "계획기다림", url, 제목, why: "「연구 시작」 단추가 3분 안에 안 뜸 — 읽기가 그 대화를 열어 누른다(탭은 두고 나간다)" });
  } else {
    let ok = await 시작확인(url);
    if (!ok) {
      // 미시작이 확인됐을 때만 한 번 더 — 단추가 아직 눌리는 채로 남아 있으면 다시 가운데로 끌어와 누른다(무한 재시도 없음)
      const 남은단추 = await page.evaluate(() => {
        document.querySelectorAll('[data-synk="go"]').forEach((e) => e.removeAttribute("data-synk"));
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        const el = [...document.querySelectorAll("button, [role=button]")].filter(vis)
          .find((b) => /^(연구 시작|조사 시작|Start research)$/.test((b.innerText || "").trim()) && !b.disabled && b.getAttribute("aria-disabled") !== "true");
        if (el) el.setAttribute("data-synk", "go");
        return !!el;
      }).catch(() => false);
      log({ step: "연구시작 다시", 남은단추 });
      if (남은단추) await 가운데로누름();
      ok = await 시작확인(url);
    }
    제목 = await 계획제목();
    await shot("시작뒤");
    if (!ok) await fail("「연구 시작」 뒤 진행 표시가 없음 — 다시 보내지 않음", "보냄모름", { url, 제목 });
    log({ step: "연구시작", url: await page.url(), 제목 });
    // 연구는 서버에서 돈다 — 탭을 닫아도 남는다(현장 노트 10-27, 탭 수 한도를 아끼려고 닫는다)
    await page.close().catch(() => {});
  }
} catch (e) {
  if (!e.done) { await shot("오류"); log({ step: "실패", kind: "오류", why: String(e && e.message || e).slice(0, 300) }); }
  if (page && !누름) await page.close().catch(() => {}); // 보내기 전에 끝난 탭은 닫는다(누른 뒤 탭은 대화가 남게 둔다)
}
