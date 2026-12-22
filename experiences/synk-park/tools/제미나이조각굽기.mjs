// 제미나이 조각 굽기 — ego 페이지 스크립트(2026-12-13). 혼자 돌리지 않는다: 제미나이조각굽기.js가 앞에 globalThis.JOB과 판단 함수
// (tools/아르곤웹.js 판단머리 — 카본인가 · 고를수준 · 카본모드맞나 …)를 붙여 `ego-browser nodejs` 표준 입력으로 돌린다(한글 경로는 import가 안 된다).
// 한 번에 조각 한 장: Gemini 웹 이미지 만들기(나노바나나 3, 「카본」 + 가장 높은 사고 수준)에 그림 한 장과 지시문을 새 대화로 보내고,
// 새 탭에서 원본을 받는다. 순서는 현장 노트 gemini_사진 「12-08 나노바나나 3 신형 /image 화면」(12-09)을 따른다.
//   JOB = { id, 파일, 지시문, 비율, 출력(확장자 없이), u, 계정, 공간, 프로필, up: { lock, key } | null, 기록폴더 }
// 끝 줄은 { step: "done", out, bytes, kind } 또는 { step: "fail", kind, why } — kind: sorry · 계정 · 모드 · 비율 · 올리기 · 동의창 · 안보내짐 · 한도 · 오류답 · 그림없음 · 받기 · 예외
const fs = await import("node:fs/promises");
const os = await import("node:os");
const J = globalThis.JOB;
const log = (o) => console.log(JSON.stringify({ t: new Date().toTimeString().slice(0, 8), id: J.id, ...o }));
const 쉬기 = (ms) => new Promise((r) => setTimeout(r, ms));
class 멈춤 extends Error { constructor(kind, why) { super(why); this.kind = kind; } }
const fail = (kind, why) => { throw new 멈춤(kind, why); };
let task = null, page = null, dl = null, 누름 = false, 풀림 = false;

// 올리기 잠금 풀기 — tools/아르곤웹.mjs 「올리기풀기」와 같은 꼴(내 열쇠를 지우고, 폴더는 고유한 이름으로 옮긴 뒤 지운다)
const 올리기풀기 = async () => {
  if (!J.up || 풀림) return;
  풀림 = true;
  for (let i = 0; ; i += 1) {
    try { await fs.unlink(`${J.up.lock}/${J.up.key}.key`); break; } catch (e) {
      if (e.code === "ENOENT" || i >= 3 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) return;
      await 쉬기(100);
    }
  }
  const 무덤 = `${J.up.lock}.풀림-${J.up.key}-${Date.now()}`;
  for (let i = 0; ; i += 1) {
    try { await fs.rename(J.up.lock, 무덤); break; } catch (e) {
      if (e.code === "ENOENT" || i >= 4 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) return;
      await 쉬기(100);
    }
  }
  await fs.rm(무덤, { recursive: true, force: true }).catch(() => {});
};

// 알림 권한 창 막기(12-09) — 공간이 사람 몫으로 넘어가지 않게 Gemini로 가기 전 · 보내기 직전 · 기다리는 동안 되풀이해 건다
let 알림문맥;
const 알림막기 = async (p) => {
  if (!p || typeof p.cdp !== "function") return;
  if (알림문맥 === undefined) {
    알림문맥 = null;
    try { const ti = await task.cdp("Target.getTargetInfo", { targetId: p.targetId }); 알림문맥 = (ti && ti.targetInfo && ti.targetInfo.browserContextId) || null; } catch {}
  }
  await p.cdp("Browser.setPermission", { origin: "https://gemini.google.com", permission: { name: "notifications" }, setting: "denied", ...(알림문맥 ? { browserContextId: 알림문맥 } : {}) }).catch(() => {});
};

const sorry확인 = async (p) => { const u = await p.url().catch(() => ""); if (/google\.com\/sorry/.test(u)) fail("sorry", "google.com/sorry 화면 — 모든 줄을 끄고 유호님께 넘긴다"); };

const 표시 = (p, re, tag, sel = "gem-menu-item, [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], input-companion-item, button") => p.evaluate(({ re, tag, sel }) => {
  document.querySelectorAll(`[data-synk="${tag}"]`).forEach((e) => e.removeAttribute("data-synk"));
  const r = new RegExp(re);
  const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0 && [e.getAttribute("aria-label") || "", e.innerText || "", ...[...e.querySelectorAll("*")].filter((x) => !x.childElementCount).map((x) => x.innerText || "")].some((t) => r.test(t.trim().replace(/\s+/g, " ")))); // 새 화면은 아이콘 이름(image_create)이 글 앞에 붙어 있어 안쪽 글 조각마다도 본다. 숨은 항목은 innerText가 비어 걸리지 않는다
  if (el) el.setAttribute("data-synk", tag);
  return !!el;
}, { re, tag, sel });

const 모드글 = () => page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || "").find((t) => t.startsWith("모드 선택 도구 열기") || t.startsWith("선택한 모델")) || ""); // 뒤의 것은 새 화면(12-16부터 e 줄)의 이름이다. 아르곤웹.mjs와 같은 판단
const 위치창닫기 = async () => {
  const 있음 = await page.evaluate(() => {
    for (const d of document.querySelectorAll('[role=dialog], [role=alertdialog], mat-dialog-container, .cdk-overlay-pane')) {
      const r = d.getBoundingClientRect();
      if (!r.width || !r.height || !/정확한 위치/.test(d.innerText || "")) continue;
      const b = [...d.querySelectorAll("button")].find((x) => /^(닫기|Close|아니요|나중에)$/.test((x.innerText || x.getAttribute("aria-label") || "").trim()));
      if (b) { b.setAttribute("data-synk", "loc-close"); return true; }
    }
    return false;
  }).catch(() => false);
  if (있음) { await page.click('loc=css:[data-synk="loc-close"]', { timeout: 8000, label: "close location notice" }).catch(() => {}); await 쉬기(800); }
};
const 도구판열기 = async () => {
  await page.keyboard.press("Escape").catch(() => {});
  await 쉬기(500);
  await page.click('loc=css:button[aria-label="업로드 및 도구"], button[aria-label^="입력 메뉴를 열고"]', { timeout: 15000, label: "open upload and tools" }).catch(() => {});
  await 쉬기(1200);
};

// 「카본」 + 사고 수준의 가장 높은 단계(아르곤웹.mjs chooseCarbon과 같은 판단 함수)
let 고른수준 = null;
const 카본맞나 = async () => 카본모드맞나(await 모드글(), 고른수준 && 고른수준.글);
const 카본고르기 = async () => {
  for (let i = 0; i < 3; i++) {
    if (await 카본맞나()) return;
    if (!(await 모드글())) { await 도구판열기(); await page.keyboard.press("Escape").catch(() => {}); await 쉬기(500); }
    try { await page.click('loc=css:button[aria-label^="모드 선택 도구 열기"], button[aria-label^="선택한 모델"]', { timeout: 15000, label: "open mode menu" }); } catch (e) { await 위치창닫기(); continue; }
    await 쉬기(1300);
    if (!카본인가(await 모드글()) && (await 표시(page, "(?:^|\\s)(?:\\d+(?:\\.\\d+)?\\s*)?(?:Carbon|카본)(?:\\s|$)", "carbon"))) {
      await page.click('loc=css:[data-synk="carbon"]', { timeout: 15000, label: "choose Carbon" });
      await 쉬기(1300);
      await page.click('loc=css:button[aria-label^="모드 선택 도구 열기"], button[aria-label^="선택한 모델"]', { timeout: 15000, label: "open mode menu" }).catch(() => {});
      await 쉬기(1300);
    }
    if (await 표시(page, "^사고 수준", "think")) {
      await page.click('loc=css:[data-synk="think"]', { timeout: 15000, label: "open thinking submenu" });
      await 쉬기(1300);
      const 글들 = await page.evaluate(() => [...document.querySelectorAll("gem-menu-item, [role=menuitem], [role=menuitemradio]")]
        .filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.innerText || "").trim()).filter(Boolean));
      const 고를 = 고를수준(글들);
      if (고를) {
        고른수준 = 고를;
        const 있음 = await page.evaluate(({ 글 }) => {
          const el = [...document.querySelectorAll("gem-menu-item, [role=menuitem], [role=menuitemradio]")]
            .find((e) => e.getBoundingClientRect().width > 0 && (e.innerText || "").trim().split(/\r?\n/)[0].trim() === 글);
          if (el) el.setAttribute("data-synk", "lvl");
          return !!el;
        }, { 글: 고를.글 });
        if (있음) { await page.click('loc=css:[data-synk="lvl"]', { timeout: 15000, label: "choose top thinking level" }); await 쉬기(1300); }
      }
    }
    await page.keyboard.press("Escape").catch(() => {});
    await 쉬기(700);
  }
};

const 비율글 = () => page.evaluate(() => {
  document.querySelectorAll('[data-synk="ar"]').forEach((e) => e.removeAttribute("data-synk"));
  const b = [...document.querySelectorAll("button")].find((x) => /가로세로 비율/.test((x.getAttribute("aria-label") || "") + " " + (x.innerText || "")) && x.getBoundingClientRect().width > 0);
  if (!b) return "";
  b.setAttribute("data-synk", "ar");
  return ((b.getAttribute("aria-label") || "") + " " + (b.innerText || "")).trim().replace(/\s+/g, " ");
});
// 새 화면은 주소가 그대로이고 비율 단추도 입력 칸을 눌러야 나온다. 켜졌다는 표시는 「이미지 만들기 선택 해제」 단추뿐이고, 한 번 더 고르면 꺼진다
const 그림켜짐 = () => page.evaluate(() => [...document.querySelectorAll('button[aria-label^="이미지 만들기 선택 해제"]')].some((e) => e.getBoundingClientRect().width > 0));
const 비율맞나 = (글) => new RegExp(`(?:^|[\\s,])${J.비율.replace(":", "\\:")}(?:\\s|$)`).test(글);

const 칩 = () => page.evaluate(() => {
  const 칩들 = [...document.querySelectorAll('uploader-file-preview, ul[aria-label="첨부된 파일"] > *')];
  const 그림 = 칩들.filter((c) => c.querySelector('gem-media-attachment, img[src^="blob:"], img[src^="data:"], img[src^="https:"]') || [...c.querySelectorAll("button")].some((b) => /\.(?:jpe?g|png|webp)/i.test(b.getAttribute("aria-label") || ""))).length;
  const 도는중 = 칩들.some((c) => c.querySelector('mat-progress-spinner, mat-spinner, [role=progressbar], .loading, [class*="spinner"]'));
  const 화면 = document.body.innerText;
  return { 그림, 도는중, 동의: /필요한 권리가 있는지 확인|권리가 있는지 확인/.test(화면), 실패: /업로드에 실패|실패한 파일/.test(화면) };
});

try {
  // ── 공간과 탭 ──
  const 목록 = await listTaskSpaces();
  const 있던 = (목록 || []).find((s) => s && s.name === J.공간) || null;
  if (있던 && 있던.ownership && 있던.ownership !== "agent") fail("권한창", `공간 「${J.공간}」이 사람 몫(${있던.ownership}) — 창은 누르지 않는다`);
  task = 있던 ? await taskSpace(J.공간) : await taskSpace(J.공간, { profileId: J.프로필 });
  page = 있던 ? await task.newPage() : task.page("p1");
  await 알림막기(page);
  let 대화 = J.대화 || "";
  if (!대화) {
  try { await page.goto(`https://gemini.google.com/u/${J.u}/app`, { timeout: 45000 }); } catch (e) { log({ step: "goto", why: String(e.message || e).slice(0, 120) }); }
  for (let i = 0; i < 20; i++) {
    await 쉬기(1500);
    await sorry확인(page);
    if (await page.evaluate(() => !!document.querySelector('[aria-label="Gemini 프롬프트 입력"], [data-test-id="prompt-input"][contenteditable="true"]')).catch(() => false)) break;
  }
  await 위치창닫기();
  // 차례가 준 계정과 화면의 계정 표시가 같은지(메일은 기록에 남기지 않는다)
  const 계정맞음 = await page.evaluate((계정) => [...document.querySelectorAll("a, button")].some((e) => /Google 계정/.test(e.getAttribute("aria-label") || "") && (e.getAttribute("aria-label") || "").toLowerCase().includes(String(계정).toLowerCase())), J.계정);
  if (!계정맞음) fail("계정", `화면의 Google 계정 표시에 차례가 준 계정(${J.계정})이 없다`);

  // ── 모드 → 이미지 만들기 ──
  await 카본고르기();
  if (!(await 카본맞나())) fail("모드", `모드가 카본 · 가장 높은 사고 수준이 아님: ${await 모드글()}`);
  log({ step: "mode", mode: await 모드글(), level: 고른수준.글 });
  let 이미지화면 = false;
  for (let i = 0; i < 3 && !이미지화면; i++) {
    await 도구판열기();
    if (await 표시(page, "^이미지 (?:만들기|생성하기)$", "mkimg")) { // 뒤의 것은 새 화면 이름
      await page.click('loc=css:[data-synk="mkimg"]', { timeout: 15000, label: "choose create image" }).catch(() => {});
      for (let k = 0; k < 10; k++) { await 쉬기(1000); if (/\/image(?:s)?(?:\/|$|\?)/.test(await page.url()) || (await 비율글()) || (await 그림켜짐())) { 이미지화면 = true; break; } }
    }
  }
  if (!이미지화면) {
    await 도구판열기();
    const 보이는것 = await page.evaluate(() => [...new Set([...document.querySelectorAll('[role=menu] *, gem-menu-item, [role=menuitem], [role=menuitemradio], .cdk-overlay-pane button')].filter((e) => e.getBoundingClientRect().width > 0 && !e.closest("nav, bard-sidenav, side-navigation-v2, mat-sidenav")).map((e) => (e.getAttribute("aria-label") || (e.childElementCount === 0 ? e.innerText : "") || "").trim().replace(/\s+/g, " ").slice(0, 40)).filter(Boolean))].slice(0, 40)).catch(() => []);
    fail("모드", `「이미지 만들기」로 넘어가지 못함. 보이는 것: ${보이는것.join(" | ")}`);
  }
  await page.click('loc=css:[aria-label="Gemini 프롬프트 입력"], [data-test-id="prompt-input"][contenteditable="true"]', { timeout: 15000, label: "focus prompt box" }).catch(() => {});
  await 쉬기(1200);
  if (!(await 카본맞나())) { await 카본고르기(); }
  if (!(await 카본맞나())) fail("모드", `이미지 화면에서 모드가 카본 · 가장 높은 사고 수준이 아님: ${await 모드글()}`);

  // ── 비율 ──
  // 12-13 r6: 이미지 화면이 늦게 그려지면 비율 단추가 몇 초 늦게 뜬다(입력 칸과 카본 높음은 보이는데 비율 단추만 없음) — 더 기다린다
  for (let i = 0; i < 8 && !비율맞나(await 비율글()); i++) {
    if (!(await 비율글())) { await page.click('loc=css:[aria-label="Gemini 프롬프트 입력"], [data-test-id="prompt-input"][contenteditable="true"]', { timeout: 15000, label: "focus prompt box" }).catch(() => {}); await 쉬기(i < 3 ? 1000 : 2500); continue; }
    await page.click('loc=css:[data-synk="ar"]', { timeout: 15000, label: "open aspect ratio menu" }).catch(() => {});
    await 쉬기(1000);
    if (await 표시(page, `^(?:.*\\s)?${J.비율.replace(":", "\\:")}$`, "arv", "gem-menu-item, [role=menuitem], [role=menuitemradio], [role=option]")) {
      await page.click('loc=css:[data-synk="arv"]', { timeout: 15000, label: `choose ratio ${J.비율}` }).catch(() => {});
      await 쉬기(900);
    } else await page.keyboard.press("Escape").catch(() => {});
  }
  const 비율 = await 비율글();
  if (!비율맞나(비율)) fail("비율", `비율이 ${J.비율}이 아님: ${비율}`);
  log({ step: "ratio", 비율 });

  // ── 입력 칸 비우기 → 그림 올리기 ──
  await page.click('loc=css:[aria-label="Gemini 프롬프트 입력"], [data-test-id="prompt-input"][contenteditable="true"]', { timeout: 15000, label: "focus prompt box" });
  await page.keyboard.press("ControlOrMeta+a").catch(() => {});
  await page.keyboard.press("Backspace").catch(() => {});
  let 메뉴 = false;
  for (let i = 0; i < 3 && !메뉴; i++) {
    await 도구판열기();
    메뉴 = await 표시(page, "^(?:파일|파일 업로드)$", "upl", "[role=menu] [role=menuitem], [role=menu] gem-menu-item, gem-menu-item, [role=menuitem], [role=menu] button")
      || await 표시(page, "^파일 업로드\\.", "upl", "[role=menu] [role=menuitem], [role=menu] gem-menu-item, gem-menu-item, [role=menuitem], [role=menu] button"); // 뒤의 것은 새 화면. 이름 뒤에 설명이 붙는다
  }
  if (!메뉴) fail("올리기", "「파일」 · 「파일 업로드」 메뉴 항목을 못 찾음");
  const 고르개P = page.waitForFileChooser({ timeout: 15000 });
  고르개P.catch(() => {}); // 누르기가 먼저 실패해도 까닭을 적고 끝나게 한다. 받는 곳은 아래 await 하나다
  await page.click('loc=css:[data-synk="upl"]', { timeout: 15000, label: "choose file upload" });
  const 고르개 = await 고르개P;
  await 고르개.setFiles([J.파일]);
  let c = { 그림: 0 };
  for (let i = 0; i < 40; i++) {
    await 쉬기(1500);
    c = await 칩();
    if (c.동의) fail("동의창", "권리 확인 동의 창 — 누르지 않고 멈춘다");
    if (c.실패) fail("올리기", "업로드에 실패");
    if (c.그림 >= 1 && !c.도는중) break;
  }
  if (c.그림 < 1) fail("올리기", "첨부 칩이 안 생김");
  await 쉬기(20000); // 빙글 표시가 사라진 뒤에도 덜 올라간 채 보내면 사진만 빠진다(12-04)
  c = await 칩();
  if (c.그림 < 1 || c.도는중) fail("올리기", `보내기 전 첨부 상태가 이상함: ${JSON.stringify(c)}`);
  log({ step: "uploaded", 칩: c.그림 });

  // ── 지시문 → 보내기 ──
  await page.click('loc=css:[aria-label="Gemini 프롬프트 입력"], [data-test-id="prompt-input"][contenteditable="true"]', { timeout: 15000, label: "focus prompt box" });
  await 쉬기(400);
  await page.keyboard.insertText(J.지시문);
  await 쉬기(2800);
  const 길이 = await page.evaluate(() => (document.querySelector('[aria-label="Gemini 프롬프트 입력"], [data-test-id="prompt-input"][contenteditable="true"]')?.innerText || "").replace(/\s+/g, "").length);
  const 바람 = J.지시문.replace(/\s+/g, "").length;
  if (Math.abs(길이 - 바람) > 5) fail("올리기", `지시문 길이가 다름 ${길이}/${바람}`);
  if (!(await 카본맞나())) fail("모드", `보내기 직전 모드가 바뀜: ${await 모드글()}`);
  if (!비율맞나(await 비율글())) fail("비율", "보내기 직전 비율이 바뀜");
  if ((await 칩()).그림 < 1) fail("올리기", "보내기 직전 첨부가 사라짐");
  await 알림막기(page);
  await page.evaluate(() => document.querySelector('[aria-label="메시지 보내기"]')?.scrollIntoView({ block: "center" }));
  await 쉬기(400);
  await 올리기풀기();
  await page.click('loc=css:[aria-label="메시지 보내기"]', { timeout: 15000, label: "send prompt" });
  누름 = true;
  log({ step: "sent", 길이 });

  // ── 대화 주소와 그림 ──
  for (let i = 0; i < 20; i++) {
    await 쉬기(1500);
    await sorry확인(page);
    const u = await page.url();
    if (/\/(?:app|image|images)\/[0-9a-f]{8,}/.test(u)) { 대화 = u; break; }
  }
  if (!대화) {
    const 질문 = await page.evaluate(() => document.querySelectorAll('user-query, [data-test-id="user-query"]').length).catch(() => 0);
    if (!질문) fail("안보내짐", `대화 주소와 보낸 글이 안 생김: ${await page.url()}`);
    대화 = await page.url();
  }
  log({ step: "conv", 대화 });
  await fs.writeFile(`${J.출력}.conv.txt`, 대화, "utf8").catch(() => {});
  let 답 = null;
  for (let i = 0; i < 160; i++) {
    await 쉬기(3000);
    if (i % 10 === 0) { await 알림막기(page); await sorry확인(page); }
    답 = await page.evaluate(() => {
      const r = [...document.querySelectorAll('model-response, [data-test-id="model-response"]')].pop();
      const 중지 = [...document.querySelectorAll("button")].some((b) => /대답 생성 중지|생성 중지/.test(b.getAttribute("aria-label") || "") && !/옵션 더보기$/.test(b.getAttribute("aria-label") || ""));
      if (!r) return { 중지 };
      const img = [...r.querySelectorAll("img")].find((im) => im.naturalWidth >= 500);
      return { 중지, w: img ? img.naturalWidth : 0, h: img ? img.naturalHeight : 0, 글: (r.innerText || "").trim().slice(0, 300) };
    }).catch(() => null);
    if (답 && 답.w) break;
    if (답 && !답.중지 && 답.글 && i > 6) {
      if (/한도|사용량/.test(답.글)) fail("한도", 답.글.slice(0, 160));
      if (/생성할 수 없|만들 수 없|도와드릴 수가 없|오류가 발생|다시 시도|unavailable/i.test(답.글)) fail("오류답", 답.글.slice(0, 160));
    }
  }
  if (!답 || !답.w) fail("그림없음", `그림이 안 나옴: ${JSON.stringify(답).slice(0, 200)}`);
  log({ step: "image", w: 답.w, h: 답.h });
  } // 굽기 끝(받기만이면 건너뜀)

  // ── 원본 받기 ──
  // 12-13 실측: 나노바나나 3 화면은 그림 위 「옵션 더보기」 메뉴의 「다운로드」로 받고, 파일은 Windows 다운로드 폴더에 Gemini_Generated_Image_*로 떨어진다
  // (12-11 synkbrief 안경테 회차와 같은 길). 새 탭은 쓰지 않는다 — 그림을 만든 탭을 앞으로 올려 그 자리에서 받는다. 받기만이면 이 탭에서 대화를 연다
  dl = page;
  await dl.cdp("Page.bringToFront").catch(() => {});
  if (J.대화) {
    for (let i = 0; i < 3; i++) {
      await dl.goto(대화, { timeout: 45000 }).catch(() => {});
      await 쉬기(5000);
      await sorry확인(dl);
      if (await dl.evaluate(() => [...document.querySelectorAll('model-response img, [data-test-id="model-response"] img')].filter((im) => im.naturalWidth > 300).length).catch(() => 0)) break;
    }
  }
  const 임시 = `${J.출력}.받는중`;
  // 빈 벽이 넓은 그림은 원본 webp도 100KB가 안 된다. 크기 대신 파일이 끝까지 왔는지를 본다
  // (12-22 책상 사진: 95,952바이트가 온전한 1152x864 원본인데 같은 파일을 5분 동안 되받다 실패로 적었다)
  const 온전함 = async (p) => {
    const b = await fs.readFile(p).catch(() => null);
    if (!b || b.length < 20000) return false;
    if (b.toString("latin1", 0, 4) === "RIFF") return b.length >= b.readUInt32LE(4) + 8;
    if (b[0] === 0xff && b[1] === 0xd8) return b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;
    return b[0] === 0x89 && b[1] === 0x50 && b.toString("latin1", b.length - 8, b.length - 4) === "IEND";
  };
  const 내려받기폴더 = `${os.homedir().replace(/\\/g, "/")}/Downloads`;
  const 받기전목록 = new Set(await fs.readdir(내려받기폴더).catch(() => []));
  const 새내려받기 = async () => {
    for (const n of await fs.readdir(내려받기폴더).catch(() => [])) {
      if (받기전목록.has(n) || !/^Gemini_Generated_Image_.*\.(png|jpe?g|webp)$/i.test(n)) continue;
      const st = await fs.stat(`${내려받기폴더}/${n}`).catch(() => null);
      if (st && st.size > 100000) return { n, sz: st.size };
    }
    return null;
  };
  let 받음 = null;
  for (let 번 = 0; 번 < 4 && !받음; 번++) {
    const 자리 = await dl.evaluate(() => {
      const r = [...document.querySelectorAll('model-response, [data-test-id="model-response"]')].pop();
      const img = r && [...r.querySelectorAll("img")].filter((im) => im.naturalWidth > 300).pop();
      if (!img) return null;
      img.scrollIntoView({ block: "center" });
      const b = img.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    });
    if (!자리) { await 쉬기(3000); continue; }
    await 쉬기(800);
    await dl.mouse.move(자리.x, 자리.y, { label: "hover generated image" });
    await 쉬기(1500);
    // 다운로드 사건 기다리기를 걸지 않는다 — 걸면 ego가 브라우저의 내려받기를 가로채 다운로드 폴더에 아무것도 안 떨어졌다(12-13 실측).
    // 12-11 synkbrief 안경테 회차처럼 그냥 누르고 다운로드 폴더를 본다
    // ① 마지막 답 안에 이름이 「다운로드」인 단추가 있으면 그것 ② 없으면 그림 위(그림 영역 안)의 「옵션 더보기」 → 메뉴의 「다운로드」
    const 바로 = await dl.evaluate(() => {
      document.querySelectorAll('[data-synk="dl"]').forEach((e) => e.removeAttribute("data-synk"));
      const r = [...document.querySelectorAll('model-response, [data-test-id="model-response"]')].pop();
      const b = r && [...r.querySelectorAll("button")].find((x) => x.getBoundingClientRect().width > 0 && /다운로드|download/i.test(x.getAttribute("aria-label") || ""));
      if (b) b.setAttribute("data-synk", "dl");
      return b ? b.getAttribute("aria-label") : "";
    });
    let 메뉴글 = [];
    if (바로) await dl.click('loc=css:[data-synk="dl"]', { timeout: 15000, label: "download image" }).catch(() => {});
    else {
      const 옵션 = await dl.evaluate(() => {
        document.querySelectorAll('[data-synk="imgmore"]').forEach((e) => e.removeAttribute("data-synk"));
        const r = [...document.querySelectorAll('model-response, [data-test-id="model-response"]')].pop();
        const img = r && [...r.querySelectorAll("img")].filter((im) => im.naturalWidth > 300).pop();
        if (!img) return false;
        const ib = img.getBoundingClientRect();
        const b = [...r.querySelectorAll("button")].find((x) => {
          const xb = x.getBoundingClientRect();
          return xb.width > 0 && /옵션 더보기|more options/i.test(x.getAttribute("aria-label") || "") && xb.x >= ib.x - 4 && xb.right <= ib.right + 4 && xb.y >= ib.y - 4 && xb.bottom <= ib.bottom + 4;
        });
        if (b) b.setAttribute("data-synk", "imgmore");
        return !!b;
      });
      if (옵션) {
        await dl.click('loc=css:[data-synk="imgmore"]', { timeout: 15000, label: "open image options" }).catch(() => {});
        await 쉬기(1200);
        메뉴글 = await dl.evaluate(() => [...document.querySelectorAll('[role=menu] [role=menuitem], [role=menu] button, gem-menu-item, .cdk-overlay-pane button')]
          .filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${e.getAttribute("aria-label") || ""}|${(e.innerText || "").trim().replace(/\s+/g, " ").slice(0, 30)}`).slice(0, 12)).catch(() => []);
        if (await 표시(dl, "다운로드|download", "dl2", "[role=menu] [role=menuitem], [role=menu] button, gem-menu-item, .cdk-overlay-pane button")) {
          await dl.click('loc=css:[data-synk="dl2"]', { timeout: 15000, label: "choose download" }).catch(() => {});
        }
      }
    }
    for (let k = 0; k < 30 && !받음; k++) {
      await 쉬기(2000);
      const 떨어짐 = await 새내려받기();
      if (떨어짐) {
        // 다 쓰일 때까지 — 크기가 두 번 같으면
        let 앞 = -1;
        for (let w = 0; w < 10; w++) { const st = await fs.stat(`${내려받기폴더}/${떨어짐.n}`).catch(() => null); if (st && st.size === 앞) break; 앞 = st ? st.size : -1; await 쉬기(800); }
        await fs.copyFile(`${내려받기폴더}/${떨어짐.n}`, 임시);
        받음 = `Downloads ${떨어짐.n}`;
        break;
      }
      // 11-25 길(현장 노트 gemini_사진 「/images로 구운 원본은 받기 사건이 안 오고」): 받기 단추는 원본 요청(lh3 …/rd-gg-dl/…)만 보내고
      // ego 판에서는 브라우저 내려받기로 이어지지 않을 때가 있다 — 자원 기록에서 가장 큰 그 항목을 쿠키와 함께 받는다
      const 주소들 = await dl.evaluate(() => performance.getEntriesByType("resource").map((e) => ({ n: e.name, sz: e.transferSize || e.encodedBodySize || 0 }))
        .filter((e) => /googleusercontent\.com\/rd-gg-dl\//.test(e.n)).sort((a, b) => b.sz - a.sz)).catch(() => []);
      if (주소들.length && (주소들[0].sz > 100000 || k >= 3)) {
        const r = await dl.fetch(주소들[0].n, { credentials: "include", saveAs: 임시 }).catch((e) => ({ ok: false, e: String(e) }));
        const st = r && r.ok ? await fs.stat(임시).catch(() => null) : null;
        if (st && (st.size > 100000 || await 온전함(임시))) { 받음 = `rd-gg-dl ${st.size}`; break; }
        log({ step: "dl-fetch", ok: !!(r && r.ok), sz: 주소들[0].sz, 파일: st ? st.size : 0, why: String((r && (r.e || r.status)) || "").slice(0, 120) });
      }
    }
    if (!받음) {
      // 12-15 PATH 대학 사진 회차: 「다운로드」를 눌러도 다운로드 폴더에 아무것도 안 떨어지고 rd-gg-dl 요청도 없었는데,
      // 그림은 원본 크기(2720x1530) blob으로 화면에 떠 있었다. 그 그림을 그 자리에서 읽는다(blob 그대로, 안 되면 캔버스에 그려 PNG로).
      // 1500px보다 작은 미리보기는 받지 않는다
      const 통 = await dl.evaluate(async () => {
        const r = [...document.querySelectorAll('model-response, [data-test-id="model-response"]')].pop();
        const im = r && [...r.querySelectorAll("img")].filter((i) => i.naturalWidth > 300).pop();
        if (!im || im.naturalWidth < 1500) return { why: `그림이 작다 ${im ? im.naturalWidth : 0}` };
        let 길 = "blob", b = null;
        try { b = await (await fetch(im.src)).blob(); } catch (e) { b = null; }
        if (!b || b.size < 100000) {
          길 = "canvas";
          const c = document.createElement("canvas");
          c.width = im.naturalWidth; c.height = im.naturalHeight;
          c.getContext("2d").drawImage(im, 0, 0);
          b = await new Promise((res) => c.toBlob(res, "image/png"));
        }
        if (!b) return { why: "읽지 못함" };
        const u8 = new Uint8Array(await b.arrayBuffer());
        let s = "";
        for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return { b64: btoa(s), 길, w: im.naturalWidth, h: im.naturalHeight };
      }).catch((e) => ({ why: String((e && e.message) || e) }));
      if (통 && 통.b64) {
        const { Buffer: 버퍼 } = await import("node:buffer");
        const buf = 버퍼.from(통.b64, "base64");
        if (buf.length > 100000) { await fs.writeFile(임시, buf); 받음 = `화면 그림(${통.길}) ${통.w}x${통.h} ${buf.length}`; }
      }
      if (!받음) log({ step: "dl-screen", why: String((통 && 통.why) || "").slice(0, 120) });
    }
    if (!받음) {
      const 그림주소 = await dl.evaluate(() => { const r = [...document.querySelectorAll('model-response, [data-test-id="model-response"]')].pop(); const im = r && [...r.querySelectorAll("img")].filter((i) => i.naturalWidth > 300).pop(); return im ? `${im.src.slice(0, 60)} ${im.naturalWidth}x${im.naturalHeight}` : ""; }).catch(() => "");
      log({ step: "dl-img", 그림주소 });
      const 단추들 = await dl.evaluate(() => [...document.querySelectorAll('model-response button, [data-test-id="model-response"] button')].filter((b) => b.getBoundingClientRect().width > 0)
        .map((b) => `${b.getAttribute("aria-label") || ""}|${(b.innerText || "").trim().slice(0, 20)}`).slice(0, 14)).catch(() => []);
      log({ step: "dl-retry", 번, 바로, 메뉴글, 단추들 });
      await dl.keyboard.press("Escape").catch(() => {});
    }
  }
  if (!받음) fail("받기", "원본 받기 실패");
  const 머리 = (await fs.readFile(임시)).subarray(0, 32);
  const 꼴 = 머리.subarray(0, 4).toString("hex") === "89504e47" ? "png" : 머리.subarray(0, 3).toString("hex") === "ffd8ff" ? "jpg" : 머리.subarray(8, 12).toString() === "WEBP" ? "webp" : "";
  if (!꼴) fail("받기", `받은 파일이 그림이 아님(머리 ${머리.subarray(0, 8).toString("hex")})`);
  const 끝 = `${J.출력}.${꼴}`;
  await fs.rename(임시, 끝);
  const 크기 = (await fs.stat(끝)).size;
  const 판 = 꼴 === "png" ? { w: 머리.readUInt32BE(16), h: 머리.readUInt32BE(20) } : {};
  log({ step: "done", out: 끝, bytes: 크기, kind: 받음, ...판 });
} catch (e) {
  const kind = e instanceof 멈춤 ? e.kind : "예외";
  if (J.기록폴더 && (dl || page)) await (dl || page).screenshot({ path: `${J.기록폴더}/${J.id}_실패_${Date.now()}.png` }).catch(() => {});
  log({ step: "fail", kind, why: String(e.message || e).slice(0, 300), 누름 });
} finally {
  if (!누름) await 올리기풀기();
  if (dl && dl !== page) await dl.close().catch(() => {});
  if (page) await page.close().catch(() => {});
  if (task) await task.finish({ keep: [] }).catch(() => {});
}
