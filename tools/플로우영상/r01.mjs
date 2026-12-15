// r01(11-11 Claude): 읽기 · 준비만 — 「생성 시작」은 누르지 않는다.
// ① 작업 공간 → Flow 첫 화면(/u/1) → 계정 창: 메일 · 크레딧 읽기 → 닫기
// ② 보완 프로젝트 하나를 새로 만든다(이미 기록이 있으면 그 주소) ③ 설정 창에서 동영상 · 이미지 모델 목록과 「생성 시 N 크레딧」을 읽는다(고르기만, 내지 않음)
const fs = await import("node:fs");
const { pathToFileURL } = await import("node:url");
const L = await import(new URL("./lib.mjs", import.meta.url).href);
const { CONSENT_BLOCK_RE } = await import(new URL("./consent.mjs", import.meta.url).href);
const R = (globalThis.V4 && globalThis.V4.round) || "r01";
const PJ = (globalThis.V4 && globalThis.V4.proj) || "omni";
const t0 = Date.now();
// 「새 프로젝트」 단추를 하나로 좁혀 표식을 단다(페이지 안에서 도는 함수 — 닫힌 변수 없이)
const findNp = () => {
  if (!document.body) return { n: 0, texts: [] };
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const c = [...document.querySelectorAll("button, a, [role=button]")].filter(vis).filter((e) => /새 프로젝트/.test(e.innerText || ""));
  const inner = c.filter((e) => !c.some((o) => o !== e && e.contains(o)));
  document.querySelectorAll("[data-synk-np]").forEach((e) => e.removeAttribute("data-synk-np"));
  if (inner.length === 1) inner[0].setAttribute("data-synk-np", "1");
  return { n: inner.length, texts: inner.map((e) => (e.innerText || "").replace(/\s+/g, " ").trim().slice(0, 30)) };
};
// 환영 · 온보딩 창 · 쿠키 동의 띠 닫기(최대 3번) — 보이는 대화상자 · 오버레이 · 화면 위아래 끝 고정 띠 안의
//   닫기 · 동의 · 건너뛰기 · 시작하기 단추만 누른다(계정 · 결제 · 로그아웃 쪽 단추는 이 글귀에 걸리지 않는다).
// 12-10: 첫 진입 약관 창의 Agree · I agree · Accept도 받되, 결제 · 크레딧 · 구독 · 삭제 · 로그아웃 · 비정상 활동 글귀가 든 덮개는 건너뛴다(consent.mjs 차단 글귀를 그대로 쓴다).
const OVERLAY_BTN = "^(확인|동의|모두 수락|건너뛰기|닫기|계속|시작하기|동의하고 계속|Got it|Accept all|Accept|Agree|I agree|Close|Continue|Get started|Skip|OK)$";
const OVERLAY_SKIP = CONSENT_BLOCK_RE.source; // consent.mjs 차단 글귀 그대로(삭제 · 제거 · delete · remove · erase 포함 — GPT 6.2 Sol r1 P0-1)
async function closeOverlays(page) {
  let closed = 0;
  for (let i = 0; i < 3; i++) {
    let hit = null;
    try {
      hit = await page.evaluate(({ pat, skip }) => {
        if (!document.body) return null;
        const re = new RegExp(pat, "i");
        const bad = new RegExp(skip, "i");
        const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
        const boxes = [...document.querySelectorAll('[role="dialog"], [aria-modal="true"], [role="alertdialog"]')].filter(vis);
        // 화면 최상위 배너(쿠키 동의 띠 등): 고정 · 끈끈이 자리로 화면 위나 아래 끝에 붙은 것
        for (const e of document.querySelectorAll("body *")) {
          const cs = getComputedStyle(e);
          if (cs.position !== "fixed" && cs.position !== "sticky") continue;
          if (!vis(e)) continue;
          const r = e.getBoundingClientRect();
          if ((r.top <= 2 || r.bottom >= innerHeight - 2) && r.width >= innerWidth * 0.5 && r.height < innerHeight * 0.5) boxes.push(e);
        }
        document.querySelectorAll("[data-synk-ov]").forEach((e) => e.removeAttribute("data-synk-ov"));
        // 12-10 GPT 6.2 Sol r2 P0-1: 덮개 글만 보지 않고 aria-label · aria-labelledby가 가리키는 글, 그리고 덮개를 감싼 모든 조상 대화상자의
        //   글 · aria-label · aria-labelledby까지 합쳐 막을 글귀를 본다(「Delete this project?」가 제목 라벨이나 바깥 창에만 있어도 건너뛴다)
        const DSEL = '[role="dialog"], [aria-modal="true"], [role="alertdialog"]';
        const labelsOf = (e) => {
          const out = [e.getAttribute("aria-label") || ""];
          for (const id of (e.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean)) {
            const t = document.getElementById ? document.getElementById(id) : null;
            if (t) out.push(t.innerText || t.textContent || "");
          }
          return out;
        };
        const guardText = (box) => {
          const parts = [box.innerText || "", ...labelsOf(box)];
          for (let a = box.parentElement ? box.parentElement.closest(DSEL) : null; a; a = a.parentElement ? a.parentElement.closest(DSEL) : null) {
            parts.push(a.innerText || "", ...labelsOf(a));
          }
          return parts.join(" ").replace(/\s+/g, " ");
        };
        for (const box of boxes) {
          if (bad.test(guardText(box))) continue;
          // 12-10 GPT 6.2 Sol r3: 덮개 안에 든 다른 대화상자의 단추는 그 창 몫이라 고르지 않고, 단추 자신의 글 · aria-label에 막을 글귀가 있어도 뺀다
          const btns = [...box.querySelectorAll("button, [role=button], a[role=button]")].filter(vis)
            .filter((b) => { const closestDlg = b.closest(DSEL); return !(closestDlg && closestDlg !== box); })
            .filter((b) => !bad.test(`${labelsOf(b).join(" ")} ${b.innerText || ""}`))
            .filter((b) => re.test((b.innerText || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim()));
          if (btns.length) {
            const b = btns[0];
            b.scrollIntoView({ block: "center" });
            b.click();
            return (b.innerText || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 30);
          }
        }
        return null;
      }, { pat: OVERLAY_BTN, skip: OVERLAY_SKIP });
    } catch { hit = null; }
    if (!hit) break;
    closed += 1;
    L.step(R, "덮개 닫음", { button: hit });
    await page.waitForTimeout(800);
  }
  return closed;
}
async function scrollNp(page) {
  try { await page.evaluate(() => { const el = document.querySelector('[data-synk-np="1"]'); if (el) el.scrollIntoView({ block: "center" }); }); } catch {}
  await page.waitForTimeout(300);
}
const res = L.loadRes();
try {
  const task = await L.openSpace();
  const pages = await task.pages();
  const page = pages.length ? pages[pages.length - 1] : await task.newPage();
  L.step(R, "작업 공간", { spaceId: task.spaceId || task.id, pages: pages.map((p) => p.label) });
  await L.unmin(page, R);
  await L.fixInput(page, R);
  res._projects = res._projects || {};
  let 크레딧은프로젝트에서 = false; // 첫 화면에 계정 창이 없으면 프로젝트를 연 뒤 읽는다(12-03)
  if (!res._projects[PJ]) {
    try { await page.goto(L.FLOW_HOME, { timeout: 60000 }); } catch (e) { L.step(R, "goto 느림", { e: String(e).slice(0, 120) }); }
    try { await page.waitForLoadState(); } catch {}
    let home = null;
    for (let i = 0; i < 25; i++) {
      home = await page.evaluate(() => ({ url: location.href, home: /새 프로젝트/.test(document.body && document.body.innerText || "") }));
      if (home.home) break;
      // 12-15: Flow 첫 화면이 「무엇을 만들까요?」 입력창 + 「빠른 흐름 · 프로젝트 · 아카데미」 탭으로 바뀌어 「새 프로젝트」가 프로젝트 탭 안으로 들어갔다.
      // 글이 「프로젝트」뿐인 탭 하나로 좁혀질 때만 그 탭을 누른다(다른 단추는 누르지 않는다).
      if (i >= 1 && i % 3 === 1) {
        const tab = await page.evaluate(() => {
          const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
          const c = [...document.querySelectorAll("button, [role=tab], a")].filter(vis)
            .filter((e) => /^\s*(grid_view\s*)?프로젝트\s*$/.test(e.innerText || ""));
          if (c.length !== 1) return { n: c.length };
          c[0].click();
          return { n: 1 };
        }).catch(() => ({ n: -1 }));
        if (tab.n === 1) L.step(R, "프로젝트 탭 열기", tab);
      }
      // 12-10: 새 계정 첫 진입 약관 · 환영 창이 첫 화면을 가리면 두 번만 덮개를 닫아 본다
      if (i === 2 || i === 6) await closeOverlays(page);
      await page.waitForTimeout(1500);
    }
    L.step(R, "첫 화면", home);
    if (!home.home) throw new Error("멈춤 — Flow 첫 화면이 아님");
    // 12-03: Flow 첫 화면이 flow.google.com으로 바뀌며 오른쪽 위 「계정 세부정보」 단추가 없어지고 구글 공통 계정 링크(「Google 계정: 이름 (메일)」)만 남았다.
    // 프로젝트 화면에는 그 단추가 그대로라, 첫 화면에서는 계정 링크로 메일만 확인하고 크레딧은 프로젝트를 연 뒤 읽는다(현장 노트 브라우저_게시 「Google Flow」).
    try {
      const c0 = await L.readCredits(page, R, "시작 전 " + PJ, R + "_계정창");
      Object.assign(res, { _creditsStart: c0.credits, _creditsStartAt: c0.at });
      L.saveRes(res);
    } catch (e) {
      if (!/계정 창 단추/.test(String(e))) throw e;
      const who = await page.evaluate((mail) => {
        const links = [...document.querySelectorAll('a[aria-label^="Google 계정"]')].map((a) => a.getAttribute("aria-label") || "");
        return { n: links.length, ok: links.some((s) => s.includes(mail)) };
      }, L.EMAIL);
      L.step(R, "첫 화면 계정 링크", who); // 링크 글에는 계정 주인 이름이 들어 있어 적지 않는다(공개 저장소)
      if (!who.ok) throw new Error("멈춤 — 첫 화면 계정이 " + L.ACCOUNT + "가 아님");
      크레딧은프로젝트에서 = true;
    }
    const np = await page.evaluate(findNp);
    L.step(R, "새 프로젝트 단추", np);
    if (np.n !== 1) throw new Error("멈춤 — 새 프로젝트 단추를 하나로 못 좁힘");
    // 12-09: 새 Flow 계정(unmet25 · 77unmet) 첫 진입엔 환영 · 온보딩 창이나 쿠키 동의 띠가 덮어
    //   「none can receive input」으로 못 눌렀다 — 덮개를 닫고 단추를 가운데로 끌어온 뒤 누른다.
    await closeOverlays(page);
    await scrollNp(page);
    try {
      await page.click('[data-synk-np="1"]', { label: "create new project" });
    } catch (e) {
      if (!/none can receive input|다른 것이 덮음/.test(String(e))) throw e;
      L.step(R, "새 프로젝트 단추 가려짐 — 다시", { e: String(e).slice(0, 160) });
      try { await page.keyboard.press("Escape"); } catch {}
      await page.waitForTimeout(500);
      await closeOverlays(page);
      const again = await page.evaluate(findNp);
      if (again.n !== 1) throw new Error("멈춤 — 새 프로젝트 단추를 하나로 못 좁힘");
      await scrollNp(page);
      try {
        await page.click('[data-synk-np="1"]', { label: "create new project (retry)" });
      } catch (e2) {
        L.step(R, "새 프로젝트 단추 DOM 클릭", { e: String(e2).slice(0, 160) });
        const ok = await page.evaluate(() => { const el = document.querySelector('[data-synk-np="1"]'); if (!el) return false; el.click(); return true; });
        if (!ok) throw new Error("멈춤 — 새 프로젝트 단추를 못 누름");
      }
    }
    let proj = null;
    for (let i = 0; i < 30; i++) {
      await page.waitForTimeout(1000);
      const u = await page.url();
      if (/\/project\/[0-9a-f-]{20,}/.test(u)) { proj = u; break; }
    }
    if (!proj) throw new Error("멈춤 — 프로젝트 주소로 안 넘어감");
    res._projects[PJ] = L.projectRootUrl(proj);   // 12-15 새 화면은 /chat/new로 넘어간다 — 「전체 미디어」 뿌리로 적는다
    L.saveRes(res);
    L.step(R, "새 프로젝트", { project: proj });
    if (proj !== res._projects[PJ]) {   // /chat 화면에는 계정 단추 · 설정이 다르게 놓인다 — 곧바로 「전체 미디어」로 옮긴다
      try { await page.goto(res._projects[PJ], { timeout: 60000 }); } catch (e) { L.step(R, "goto 느림", { e: String(e).slice(0, 100) }); }
    }
  } else {
    try { await page.goto(L.projectRootUrl(res._projects[PJ]), { timeout: 60000 }); } catch (e) { L.step(R, "goto 느림", { e: String(e).slice(0, 100) }); }
  }
  for (let i = 0; i < 20; i++) {
    const ready = await page.evaluate(() => !!document.querySelector("[role=textbox], [contenteditable=true]") && !!document.querySelector('button[aria-label="설정 트리거"]'));
    if (ready) break;
    if (i >= 2 && (await L.agentComposer(page))) break;   // 12-15 새 화면 — 설정 트리거가 없다
    await page.waitForTimeout(1500);
  }
  const opened = await page.url();
  if (opened !== L.projectRootUrl(opened) || !L.sameProjectRoot(opened, res._projects[PJ])) {
    throw new Error("프로젝트의 전체 미디어 화면을 열지 못했습니다.");
  }
  await L.skipTour(page);   // 첫 진입 투어 · 변경 로그 창이 아래 크레딧 읽기를 가리지 않게
  if (크레딧은프로젝트에서) {
    const c0 = await L.readCredits(page, R, "시작 전(프로젝트) " + PJ, R + "_계정창");
    Object.assign(res, { _creditsStart: c0.credits, _creditsStartAt: c0.at });
    L.saveRes(res);
  }
  if (await L.agentComposer(page)) {
    // 12-15 새 화면(Agent settings)에는 「설정 트리거」가 없어 옛 설정 창 모델 목록을 못 읽는다 — 건너뛴다(clip.mjs가 /animate로 바꿔 설정한다)
    L.step(R, "새 화면 — 옛 설정 창 모델 목록 건너뜀");
  } else {
    // 설정 창 읽기
    await L.openSettings(page);
    let info = await L.panelInfo(page);
    L.step(R, "설정 창(처음)", info);
    const listModels = async (tag) => {
      await page.click('loc=css:button[aria-label="모델 제품군 선택"]', { label: "open model list" });
      await page.waitForTimeout(2500);
      const names = await page.evaluate(() => [...document.querySelectorAll("[role=menuitem], [role=option], [role=menuitemradio]")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.innerText || "").split("\n").map((x) => x.trim()).filter(Boolean).join(" / ").slice(0, 120)));
      L.step(R, "모델 목록 " + tag, { names });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(1000);
      return names;
    };
    await L.clickInPanel(page, R, "동영상");
    await L.clickInPanel(page, R, "프레임", false);
    await page.waitForTimeout(1200);
    await L.openSettings(page);
    res._videoModels = await listModels("동영상");
    await L.openSettings(page);
    info = await L.panelInfo(page);
    L.step(R, "설정 창(동영상)", info);
    await L.clickInPanel(page, R, "이미지", false);
    await page.waitForTimeout(1500);
    await L.openSettings(page);
    info = await L.panelInfo(page);
    L.step(R, "설정 창(이미지)", info);
    try { res._imageModels = await listModels("이미지"); } catch (e) { L.step(R, "이미지 모델 목록 못 읽음", { e: String(e).slice(0, 200) }); }
    await L.openSettings(page);
    await L.zoomShot(page, R, R + "_설정_이미지", L.panelRect);
    await L.closeSettings(page);
  }
  L.saveRes(res);
} catch (e) {
  L.step(R, "오류", { e: String(e).slice(0, 400) });
}
L.step(R, "끝", { totalSec: L.sec(t0) });
