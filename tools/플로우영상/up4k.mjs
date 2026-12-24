// Flow 고른 판 하나를 4K로 업스케일해 받는다(2026-12-09 Claude). 부르는 쪽은 tools/플로우영상.js의 넣기 · 4k 명령이다.
// 라운드 파일이 globalThis.V4 = { 편, round, id, 판, run, key, titles, account, projectUrl, destPath, cost: 50, 막힘기록, 막힘보기?, 원본지문?, finish? }를 정하고 이 파일을 import한다.
// 차례: 라운드 잠금 → 이미 받은 4K(2160×3840 · 9:16)면 브라우저 없이 끝 → 작업 공간 엶
//   → 계정 크레딧 잠금(이 실행만의 토큰, 최대 400초 기다림)을 잡고 끝 크레딧까지 한 구간으로 묶는다(GPT 6.2 Sol GA2 · r2 GA4 — 두 세션 · 굽기 접수가 같은 잔액을 읽고 연달아 내지 않게)
//   → 막힘기록(계정 기록 파일)에서 그 계정이 오늘 구글 4K에 막혔는지 본다. 막혔으면 막힘보기(넣기만 준다)일 때 멈춘다 — 잠금을 기다리는 사이 다른 편이 거절됐을 수 있다
//   → 막힘기록에 4K를 누르러 간다고 적는다(사케누름). 못 적으면 Flow를 열지 않는다
//   → 프로젝트 열기 · 띠 · 열린 창 · 「비정상적인 활동」 확인 → ego 받기 잠금(최대 400초)
//   → 계정 창 크레딧(업스케일 전 · 메일 일치) → 그 판 카드(key 줄 · 제목)로 상세(/edit/<카드 id>) 열기
//   → 「미디어 다운로드」 메뉴에서 4K 업스케일 항목 하나 고르기(값 ≤ 50 또는 이미 업스케일링됨, 「원본」 · 크레딧 추가 · 업그레이드 · 결제 항목 제외)
//   → 값이 있을 때만 바닥(남을 크레딧 ≥ 300)과 접수 잠금(카드 id 기준 · 옛 판 이름 기준)을 본다 — 이미 업스케일링됨(0크레딧)은 바닥 300에서도 다시 받는다(GA10)
//   → 크레딧 잠금이 아직 내 것인지, 원본 720p가 그대로인지 누르기 바로 앞에 다시 보고 딱 한 번 누름 → 받기 사건 또는 다운로드 폴더의 이 판 4K 이름(「<제목>_…_4K.mp4」) 파일(누른 때부터 실제 시계 360초).
//      그사이 4K 요청의 답도 듣는다 — 구글은 거절해도 화면에 말하지 않고 그 답에만 적어, 읽지 않으면 360초를 다 기다린다(12-23)
//      거절돼도 접수 잠금은 풀지 않는다. 값이 드는 누름은 카드마다 한 번뿐이고, 못 받은 카드는 넣기가 우리 서버에서 키운다
//      계정의 4K 줄은 이 파일만, 그 계정의 크레딧 잠금을 쥔 채로만 막힘기록에 적는다. 그래서 잠금을 얻고 본 것이 누를 때까지 그대로다. 누름은 Flow 화면을 보기 전에
//      먼저 적고 결과는 잠금을 놓기 전에 적는다 — 중간에 끊기거나 결과를 끝내 못 적어도 누름이 남아, 화면에서 무엇을 봤든 다음에 잠금을 쥔 넣기가 이어서 누르지 않는다.
//      누르기 전에 화면에서 「비정상적인 활동」을 봐도 막힘으로 적는다. 거꾸로, 눌렀는데 4K 요청이 한 번도 나가지 않은 것을 들어서 알거나(화면이 누름을 먹음) 파일은 왔는데
//      이 PC에서 저장을 못 했으면 구글이 막은 것이 아니라서 막힘으로 적지 않는다 — 12-10~12-22에 360초를 넘긴 스물여섯 번 가운데 곧이어 잔액을 읽은 스물한 번은 모두 크레딧이 빠지지 않았고, 같은 날 다음 누름은 자주 받았다
//   → 임시 파일에 받아 mp4 머리 · ffprobe 해상도(2160×3840 · 9:16)를 본 뒤에만 destPath에 놓음(이미 있는 파일은 덮지 않고, 못 읽었거나 못 놓은 것은 임시 이름 그대로 남김) → 크레딧(업스케일 끝) → 받기 잠금 풂
//   → results.json의 이 run 키에 upscale4k(원본 720p 크기 · 수정 시각 · 카드 id 포함)만 합쳐 적음.
// 누르기 앞에 보는 것(오늘 막힘 · 접수 잠금 · 화면 글 · 원본)을 못 읽으면 괜찮은지 모르는 것이다. 괜찮다고 치고 누르지도, 서버로 넘기지도 않고 멈춘다.
// 구글에서 이 장면의 4K를 얻을 수 없는 것이 확실한 멈춤(오늘 막힘 · 「비정상적인 활동」 · 크레딧 모자람 · 메뉴가 4K를 안 내줌 · 이미 한 번 누른 카드 · 눌렀는데 파일이 안 옴)에만 「오류」 줄에 google을 단다.
// 부르는 쪽은 그때만 서버로 넘긴다. 그 밖(브라우저 · 로그인 · 잠금 · 기록 · 화면이 잠깐 말을 안 들음 · 온 파일을 저장 못 함)은 멈추고 다시 부르게 한다 — 12-10~12-23에 그렇게 멈췄다가 다시 부른 여섯 번은 모두 4K를 받았다.
// 멈춤: 메뉴 못 찾음 · 값 상한 넘음 · 바닥 · 「비정상적인 활동」 · 「크레딧 추가」 띠 · 업스케일 실패 글 · 해상도 검증 실패. 다시 누르지 않고, 720p로 대신하지 않는다.
// 누르지 않는 것: 「AI 크레딧 추가」 · 업그레이드 · 구독 · 요금제 · 결제 · 로그아웃 · 계정 전환 · 워터마크 · 공유(tools/플로우영상/lib.mjs 머리).
const fs = await import("node:fs");
const { spawnSync } = await import("node:child_process");
const { createHash, randomUUID } = await import("node:crypto");
const L = await import(new URL("./lib.mjs", import.meta.url).href);
const matchMod = await import(new URL("./up4k-match.cjs", import.meta.url).href);
const M = matchMod.default || matchMod;

const V4 = globalThis.V4 || {};
const { round: R, id, 판, run, destPath, finish = false } = V4;
// 12-15: results.json에 /chat/new로 적힌 옛 주소도 「전체 미디어」(프로젝트 뿌리)로 연다 — 대화 화면에는 줄 · 다운로드가 없다
const projectUrl = L.projectRootUrl(V4.projectUrl);
const key = String(V4.key || "");
const titles = Array.isArray(V4.titles) ? V4.titles.map((t) => String(t || "").trim()).filter(Boolean) : [];
// 이 판 720p를 받을 때 Flow가 준 파일 이름(「<제목>_<해시>.mp4」). 있으면 다운로드 폴더의 4K를 해시까지 맞춰 고르고, 그때만 원본을 지운다(GA3)
const downloadName = typeof V4.downloadName === "string" && /\.mp4$/i.test(V4.downloadName.trim()) ? V4.downloadName.trim() : null;
// 부르는 쪽이 값을 더 크게 줘도 50크레딧 상한은 넘지 않는다
const maxCost = Math.min(Number.isFinite(Number(V4.cost)) && Number(V4.cost) >= 0 ? Number(V4.cost) : M.MAX_4K_COST, M.MAX_4K_COST);
const tag = `${id}_${판}`;
// 막힘기록의 줄이 어느 메일의 것인지 — 플로우영상.js의 메일해시와 같은 셈
const 메일해시 = createHash("sha256").update(String(L.EMAIL || "").trim().toLowerCase()).digest("hex").slice(0, 16);
const 곁기록 = M.sideLog(V4.막힘기록, L.ACCOUNT);

const 쉼 = (ms) => new Promise((r) => setTimeout(r, ms));
/** 막힘기록에 이 계정의 4K 줄 하나를 더한다 → 적었으면 true. 다른 프로그램이 파일을 쥐고 있으면 다시 해 본다: 처음의 누름은 네 번(0.6초)이면 되고(못 적으면 Flow를 열지 않는다),
 *  「끝」에는 마흔 번(1분)까지 한다. 끝의 줄을 그래도 못 적으면 곁 파일에 둔다 — 앞에 적은 누름만 남으면 멀쩡한 계정도 오늘 막힌 것으로 읽힌다. 곁 파일도 못 쓰면 그렇게 읽히는 것이 맞다(모르면 누르지 않는다).
 *  크레딧 잠금이 내 것이 아니면 적지 않는다 — 그사이 잠금을 얻은 다른 실행이 적은 줄이 맞는데, 늦게 적은 줄이 그것을 뒤집는다 */
async function 사케적기(칸, 토큰, 끝 = false) {
  const 번 = 끝 ? 40 : 4;
  const 줄 = "\n" + JSON.stringify({ 계정: L.ACCOUNT, 메일해시, ...칸, 적은때: Date.now() }) + "\n";
  for (let i = 1; ; i++) {
    let 까닭 = "크레딧 잠금을 잃음";
    if (L.touchCreditLock(L.ACCOUNT, 토큰)) {
      try {
        fs.appendFileSync(V4.막힘기록, 줄, "utf8");
        try { fs.rmSync(곁기록, { force: true }); } catch {} // 치우기일 뿐이다. 남아도 나중에 적은 이 줄을 따른다
        return true;
      } catch (e) { 까닭 = short(e, 120); }
      if (i === 번 && 끝) {
        try { fs.writeFileSync(곁기록, 줄, "utf8"); return true; } catch (e) { 까닭 += " / 곁 파일에도 " + short(e, 120); }
      }
    }
    if (i === 번) { L.step(R, "4K 계정 기록 못 적음 " + tag, { e: 까닭, result: 끝 }); return false; }
    await 쉼(Math.min(2000, 100 * i));
  }
}
/** 이 실행이 오기 전까지 그 계정이 오늘 막혔는가 → { 때, 까닭 } 또는 null. 기록이 아직 없으면 막힌 적도 없다. 못 읽거나 깨진 줄이 있으면 모르는 것이라 던진다(적히는 중인 줄일 수 있어 네 번까지 다시 읽는다) */
async function 앞막힘읽기() {
  const 글 = (p) => { try { return fs.readFileSync(p, "utf8"); } catch (e) { if (e && e.code === "ENOENT") return ""; throw e; } };
  for (let i = 1; ; i++) {
    try {
      return M.blockedToday([글(V4.막힘기록), 글(곁기록)], L.ACCOUNT, 메일해시, { inLock: true });
    } catch (e) {
      if (i === 4) throw new Error("멈춤 — 오늘 구글 4K가 막혔는지 계정 기록에서 못 읽음: " + short(e && e.message ? e.message : e, 120));
      await 쉼(300 * i);
    }
  }
}
/** 다른 프로그램이 잠깐 쥔 파일은 조금씩 더 기다리며 다섯 번까지 해 본다(12-13에 50크레딧이 빠진 4K를 저장하다 EBUSY 한 번에 잃었다) */
async function 여러번(일, 알림) {
  for (let i = 1; ; i++) {
    try { return await 일(); }
    catch (e) {
      if (i === 5 || !/\b(EBUSY|EPERM|EACCES)\b/.test(String(e))) throw e;
      L.step(R, 알림 + " " + tag, { e: short(e, 120) });
      await 쉼(1000 * i);
    }
  }
}

function probeVideo(filePath) {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", filePath], { encoding: "utf8" });
  try {
    const j = JSON.parse(r.stdout || "{}");
    const s = (j.streams || [])[0] || {};
    return { w: Number(s.width), h: Number(s.height), dur: Number((j.format || {}).duration) };
  } catch { return { w: NaN, h: NaN, dur: NaN }; }
}
/** 받은 파일을 읽어 본다 → { mp4: 머리가 mp4인가, w, h, dur }. 못 읽은 것은 4K가 아닌 것과 다르다 — 다른 프로그램이 잠깐 쥐었거나 덜 온 것이라, 조금씩 더 기다리며 다섯 번까지 보고 끝내 못 읽으면 던진다 */
async function 받은것읽기(p) {
  for (let i = 1; ; i++) {
    let 까닭 = "영상 크기를 못 읽음";
    try {
      if (!L.magicOk(p, false)) return { mp4: false };
      const v = probeVideo(p);
      if (v.w > 0 && v.h > 0) return { mp4: true, ...v };
    } catch (e) { 까닭 = short(e, 100); }
    if (i === 5) throw new Error("멈춤 — 4K는 왔지만 이 PC에서 못 읽음(" + p + "에 남김): " + 까닭);
    L.step(R, "4K 다시 읽음 " + tag, { e: 까닭 });
    await 쉼(1000 * i);
  }
}
const fileOk4k = (f) => {
  try { if (!fs.existsSync(f) || !L.magicOk(f, false)) return null; } catch { return null; }
  const pv = probeVideo(f);
  return M.isValid4kDims(pv.w, pv.h) ? pv : null;
};
const short = (s, n = 160) => String(s || "").replace(/\s+/g, " ").slice(0, n);
const 까닭글 = (e) => short(e && e.message ? e.message : e, 200).replace(/^멈춤 — /, "");
const bodyText = (page, excludeMenu = false) => page.evaluate((skipMenu) => {
  let t = document.body ? document.body.innerText || "" : "";
  if (skipMenu && document.body) {
    // 메뉴 항목의 「크레딧 추가」 문구가 본문 경고 띠로 오인되지 않게 열린 메뉴 글은 뺀다(GPT 6.2 Sol r3 GA4)
    const menuTexts = [...document.querySelectorAll("[role=menu], [role=menuitem]")]
      .map((e) => (e.innerText || "").trim()).filter(Boolean);
    for (const mt of menuTexts) t = t.split(mt).join(" ");
  }
  const toasts = [...document.querySelectorAll('[role=alert], [role=status], [aria-live]')].map((e) => e.innerText || "").join("\n");
  return t + "\n" + toasts;
}, excludeMenu);
// 못 읽어도 그만인 자리(누른 뒤 기다리는 동안, 이미 다른 까닭으로 멈추는 때)
const 읽히면 = (page) => bodyText(page).catch(() => "");
// 누르기 앞의 화면 글. 못 읽으면 경고가 떠 있는지 모르는 것이라, 세 번 해 보고 던진다(화면이 넘어가는 순간에는 한두 번 못 읽는다)
const 화면글 = async (page, excludeMenu = false) => {
  for (let i = 1; ; i++) {
    try { return await bodyText(page, excludeMenu); }
    catch (e) { if (i === 3) throw new Error("멈춤 — 화면 글을 못 읽음: " + short(e, 120)); await page.waitForTimeout(700); }
  }
};
// 본문에서 멈출 신호를 찾으면 그 종류에 맞는 멈춤 글로 던진다(「비정상적인 활동」 글은 부르는 쪽의 경고 접기가 읽는다)
const throwIfSignal = (text, kinds, where) => {
  const er = M.hasUpscaleErrorText(text);
  if (!er || !kinds.includes(er.kind)) return;
  if (er.kind === "abnormal") throw new Error("멈춤 — 「비정상적인 활동」(" + where + ")");
  if (er.kind === "creditBand") throw new Error("멈춤 — 「크레딧 추가」 띠(" + where + ")");
  const line = (er.text.match(/[^\n]*(업스케일[^\n]*실패|동영상을 다운로드할 수 없|다운로드에 실패|failed to upscale|upscal(?:e|ing) failed)[^\n]*/i) || [""])[0];
  throw new Error("멈춤 — 업스케일 실패 글(" + where + "): " + short(line, 120));
};
// 다운로드 메뉴가 열린 동안 「비정상적인 활동」 · 「크레딧 추가」가 보이면 메뉴를 닫고 그 경고로 멈춘다 — 경고와 유료 항목이 함께 떠도 고르거나 누르지 않는다(GA10)
const menuGuard = async (page, where = "다운로드 메뉴") => {
  const text = await 화면글(page, true);
  const er = M.hasUpscaleErrorText(text);
  if (!er || !["abnormal", "creditBand"].includes(er.kind)) return;
  try { await page.keyboard.press("Escape"); } catch {}
  throwIfSignal(text, ["abnormal", "creditBand"], where);
};

// 프로젝트 화면에서 그 판 카드에 data-synk-open-edit 표식을 단다(못 찾으면 n: 0, 여럿이면 err)
const markOpenEdit = (page) => page.evaluate(({ key, titles }) => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  const notBox = (n) => !n.closest("[role=textbox], [contenteditable=true]");
  document.querySelectorAll("[data-synk-open-edit]").forEach((e) => e.removeAttribute("data-synk-open-edit"));
  const batches = document.querySelectorAll("div.batch-container").length;
  const big = (e) => { const r = e.getBoundingClientRect(); return r.width >= 80 && r.height >= 80; };
  const notAction = (e) => !e.closest('button[aria-label*="삭제"], button[aria-label*="다운로드"], [aria-label*="삭제"], [aria-label*="다운로드"]');
  const mark = (el, mode, extra = {}) => { el.setAttribute("data-synk-open-edit", "1"); el.scrollIntoView({ block: "center", inline: "center" }); return { ok: true, n: 1, mode, batches, ...extra }; };
  if (batches > 0) {
    if (!key) return { n: 0, mode: "classic", batches, err: "key 없음" };
    const leaves = [...document.querySelectorAll("div.prompt-text")].filter((n) => (n.textContent || "").includes(key) && notBox(n));
    const rows = [...new Set(leaves.map((n) => n.closest("div.batch-container")).filter(Boolean))];
    if (rows.length > 1) return { n: rows.length, mode: "classic", batches, err: "key 줄이 " + rows.length + "개" };
    if (!rows.length) return { n: 0, mode: "classic", batches };
    const row = rows[0];
    const media = [...row.querySelectorAll("img, video")].filter((e) => big(e) && notAction(e));
    let pick = null;
    if (titles.length === 1) {
      const fts = [...row.querySelectorAll(".footer-title")];
      if (fts.length > 1 || media.length > 1) {
        const hit = fts.filter((e) => (e.textContent || "").trim() === titles[0]);
        if (hit.length !== 1) return { n: hit.length, mode: "classic", batches, err: "제목 " + titles[0] + " 카드가 " + hit.length + "개" };
        let a = hit[0], inCard = [];
        for (let i = 0; i < 8 && a && a !== row; i++, a = a.parentElement) {
          inCard = media.filter((m) => a.contains(m));
          if (inCard.length) break;
        }
        if (inCard.length !== 1) return { n: inCard.length, mode: "classic", batches, err: "제목 카드 안 미디어 " + inCard.length + "개" };
        pick = inCard[0];
      }
    }
    if (!pick) {
      if (media.length !== 1) return { n: media.length, mode: "classic", batches, err: media.length ? "줄 안 미디어가 " + media.length + "개" : null };
      pick = media[0];
    }
    return mark(pick, "classic");
  }
  // 새 그리드 화면(줄 없음): 제목이 하나일 때만, 그 제목 카드가 딱 하나면 누른다
  if (titles.length !== 1) return { n: 0, mode: "grid", batches, err: "줄 화면이 아니고 제목이 하나가 아님(" + titles.length + ")" };
  const t = titles[0];
  const byLabel = [...document.querySelectorAll("button[aria-label]")].filter((b) => b.getAttribute("aria-label") === t);
  const byText = [...document.querySelectorAll("body *")].filter((e) => e.children.length === 0 && (e.textContent || "").trim() === t)
    .map((e) => e.closest("button, [role=button], a") || e);
  const cands = [...new Set([...byLabel, ...byText])].filter((e) => vis(e) && notBox(e));
  const outer = cands.filter((e) => !cands.some((o) => o !== e && o.contains(e)));
  if (outer.length !== 1) return { n: outer.length, mode: "grid", batches, err: outer.length > 1 ? "제목 카드가 " + outer.length + "개" : null };
  return mark(outer[0], "grid");
}, { key, titles });

// 표식을 단 카드가 실제로 눌리는 자리인지 — 화면이 덜 떴거나 커서가 카드에 남아 있으면 다른 층이 덮어 누름이 막힌다(12-23 두 번)
const cardCovered = (page) => page.evaluate(() => {
  const e = document.querySelector('[data-synk-open-edit="1"]');
  if (!e) return { ok: false, gone: true };
  const r = e.getBoundingClientRect();
  const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return t && (t === e || e.contains(t)) ? { ok: true } : { ok: false, by: t ? t.tagName + "." + String(t.getAttribute("class") || "").slice(0, 60) : null };
}).catch(() => ({ ok: false }));
// 커서를 구석으로 비키고 덮은 층이 걷힐 때까지 기다린다. 끝내 안 걷히면 그대로 돌아가 누름이 제 오류로 멈추게 둔다
async function waitCardClear(page, ms = 40000) {
  const 때 = Date.now();
  let 본 = null, 맞음 = 0;
  try { await page.mouse.move(4, 4); } catch {}
  while (Date.now() - 때 < ms) {
    const c = await cardCovered(page);
    맞음 = c.ok ? 맞음 + 1 : 0;
    if (맞음 >= (본 ? 2 : 1)) break;
    if (!c.ok) { 본 = 본 || c; if (c.gone) await markOpenEdit(page); }
    await page.waitForTimeout(700);
  }
  if (본) L.step(R, "4K 카드 덮임 " + tag, { ms: Date.now() - 때, was: 본, ok: 맞음 > 0 });
}

// 피드를 아래로 한 화면 내린다(가장 큰 스크롤 칸과 창 둘 다)
const scrollFeed = (page) => page.evaluate(() => {
  const els = [...document.querySelectorAll("body *")].filter((e) => {
    const s = getComputedStyle(e);
    return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 50;
  }).sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth);
  if (els[0]) els[0].scrollBy(0, els[0].clientHeight * 0.8);
  window.scrollBy(0, innerHeight * 0.8);
});

// 보이는 「미디어 다운로드」 단추 하나를 눌러 메뉴를 열고 보이는 항목 글을 돌려준다
async function openDlMenu(page) {
  await L.wake(page);
  const n = await page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
    document.querySelectorAll("[data-synk-dlmenu]").forEach((e) => e.removeAttribute("data-synk-dlmenu"));
    const bs = [...document.querySelectorAll('button[aria-label="미디어 다운로드"]')].filter(vis);
    if (bs.length === 1) bs[0].setAttribute("data-synk-dlmenu", "1");
    return bs.length;
  });
  if (n !== 1) {
    // 「비정상적인 활동」 · 띠가 단추를 가렸으면 그 경고로 멈춘다(일반 실패에 묻히지 않게 — GA8)
    throwIfSignal(await 읽히면(page), ["abnormal", "creditBand"], "메뉴 열기");
    throw new Error("멈춤 — 「미디어 다운로드」 단추가 " + n + "개");
  }
  await page.click('[data-synk-dlmenu="1"]', { label: "open media download menu" });
  const 항목들 = () => page.evaluate(() => [...document.querySelectorAll("[role=menuitem]")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.innerText || "").replace(/\s+/g, " ").trim()));
  let menu = [];
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(500);
    menu = await 항목들();
    await menuGuard(page);
    if (menu.length) {
      // Angular Material 메뉴 패널 등장 애니메이션이 끝난 뒤 다시 읽어 돌려준다 — 덜 뜬 메뉴를 「4K가 없음」으로 읽지 않게
      await page.waitForTimeout(500);
      await menuGuard(page);
      const 다시 = await 항목들();
      if (다시.length) menu = 다시;
      break;
    }
  }
  return menu;
}
// 메뉴의 index번째 보이는 항목 글이 고른 글과 같을 때만 표식
const markMenuItem = (page, index, text) => page.evaluate(({ index, text }) => {
  document.querySelectorAll("[data-synk-up4k]").forEach((e) => e.removeAttribute("data-synk-up4k"));
  const items = [...document.querySelectorAll("[role=menuitem]")].filter((e) => e.getBoundingClientRect().width > 0);
  const el = items[index];
  const got = el ? (el.innerText || "").replace(/\s+/g, " ").trim() : null;
  if (!el || got !== text) return { ok: false, got, n: items.length };
  el.setAttribute("data-synk-up4k", "1");
  return { ok: true };
}, { index, text });

// 이 카드를 값 내고 누른 적이 있는가 → 그것을 말해 주는 접수 잠금 이름들. 접수 잠금은 카드 id 하나로 걸고(edit_<카드 id>_4k.submit.lock) 한 번 걸면 풀지 않는다.
// 그 잠금이 생기기 전의 판은 판 이름 잠금(<run>_<판>_4k.submit.lock)만 남겼으니, 같은 카드를 가리킬 수 있는 판의 것도 함께 본다(GPT 6.2 Sol r2 GA5):
// 이 run 자신, 같은 key(비어 있지 않음), 같은 카드 id(upscale4k.editUuid), 같은 계정(기록 없으면 같은 것으로 봄) · 같은 첫 제목.
// 판 이름 잠금에 다른 카드 id가 적혀 있으면 뺀다 — 거절된 a판이 같은 굽기의 b판이나, 같은 이름으로 다시 구운 판까지 막지 않게. 카드가 안 적힌 옛 잠금은 뺄 근거가 없어 막는다.
// 폴더 · 장부 · 잠금을 못 읽으면 눌렀는지 모르는 것이라 던진다
const 정규식글 = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function 접수잠금들(editId) {
  const names = fs.readdirSync(L.FLOW);
  const res = JSON.parse(fs.readFileSync(L.RESF, "utf8").replace(/^\uFEFF/, ""));
  const t0 = titles[0] || "";
  const runs = new Set([run]);
  for (const [k, v] of Object.entries(res || {})) {
    if (k.startsWith("_") || !v || typeof v !== "object") continue;
    // 다른 계정 · 다른 프로젝트의 같은 key 기록은 별개 카드이므로 형제 잠금에 섞지 않는다(GPT 6.2 Sol r3 GA2)
    const sameAcct = (!v.account || v.account === L.ACCOUNT) && (!v.projectUrl || L.sameProjectRoot(v.projectUrl, projectUrl));
    const sameKey = !!key && sameAcct && v.key === key;
    const sameCard = !!editId && !!v.upscale4k && v.upscale4k.editUuid === editId;
    const sameTitle = !!t0 && sameAcct && Array.isArray(v.titles) && v.titles[0] === t0;
    if (sameKey || sameCard || sameTitle) runs.add(k);
  }
  const hits = names.filter((n) => n === `edit_${editId}_4k.submit.lock`);
  for (const r of runs) {
    const re = new RegExp("^" + 정규식글(r) + "_[a-z]_4k\\.submit\\.lock$");
    for (const n of names) {
      if (!re.test(n)) continue;
      const 카드 = fs.readFileSync(L.FLOW + n, "utf8").trim();
      if (/^[A-Za-z0-9_-]{8,}$/.test(카드) && 카드 !== editId) continue;
      hits.push(n);
    }
  }
  return [...new Set(hits)];
}
/** 판 이름 잠금에 카드 id를 적어 둔다 — 받기가 실패해도 부르는 쪽이 「이미 업스케일한 판」(무료 다시 받기)으로 알아보게(GA10). 두 번 누르기를 막는 것은 카드 id 잠금이라, 못 적어도 그만이다.
 *  카드가 안 적힌 빈 잠금이 남으면 같은 굽기의 다른 카드까지 막으니, 다 적은 파일에 이름을 붙인다. 이미 있으면 그대로 둔다.
 *  적는 파일은 늘 새 이름이다 — 앞 실행이 못 지운 것은 앞 표식과 한 파일이라, 같은 이름에 다시 적으면 앞 표식의 카드가 바뀐다 */
function 판이름잠금(editId) {
  const 임 = `${L.FLOW}${run}_${판}_4k.${randomUUID()}.tmp`;
  try { fs.writeFileSync(임, editId, { flag: "wx" }); fs.linkSync(임, `${L.FLOW}${run}_${판}_4k.submit.lock`); }
  catch (e) { if (!e || e.code !== "EEXIST") L.step(R, "4K 판 이름 잠금 못 적음 " + tag, { e: short(e, 120) }); }
  try { fs.unlinkSync(임); } catch {}
}

if (!R || !L.takeLock(R)) {
  L.step(R, "중복 — 그만둠");
} else {
  const t0 = Date.now();
  let stop = null, task = null, tmpPath = null, 심장 = null;
  let 구글쪽 = false; // 멈춘 까닭이 구글 쪽 사정이 확실한가(머리 설명의 google)
  const 구글탓 = (글) => { 구글쪽 = true; return new Error("멈춤 — " + 글); };
  // ego 받기 잠금 토큰 — 이 실행만의 것이라 다른 받기의 finally가 지우지 않고, 나도 남의 잠금을 지우지 않는다(GA2 · GA4)
  const ownerToken = `flow4k-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    if (!id || !판 || !run || !projectUrl || !destPath || !V4.막힘기록) throw new Error("멈춤 — V4에 id · 판 · run · projectUrl · destPath · 막힘기록이 다 있지 않음");
    if (!key && titles.length !== 1) throw new Error("멈춤 — 굽기 기록에 카드를 찾을 key도 하나뿐인 제목도 없음");
    const have = fs.existsSync(destPath) ? fileOk4k(destPath) : null;
    if (have) {
      L.step(R, "4K 이미 있음 " + tag, { dest: destPath, width: have.w, height: have.h });
    } else {
      if (fs.existsSync(destPath)) throw new Error("멈춤 — 이미 있는 " + destPath + "가 4K 9:16이 아님(덮지 않음)");
      // 이 4K가 어느 720p 판에서 나왔는지 남긴다 — 같은 이름으로 새로 구운 판이 옛 4K를 쓰지 않게 부르는 쪽이 대조한다(GA7)
      const src720Path = L.OUT + id + "_" + 판 + ".mp4";
      const 지문 = () => createHash("sha256").update(fs.readFileSync(src720Path)).digest("hex").slice(0, 16); // tools/고화질손질.py의 지문과 같은 셈
      const 잰것 = fs.statSync(src720Path);
      const 원본 = { size: 잰것.size, mtimeMs: 잰것.mtimeMs, 지문: 지문() };
      // 부르는 쪽이 손질할 수 있는지 살펴본 그 원본이어야 한다 — 그사이 다른 파일이 놓였으면 값만 치르고 못 쓸 수 있다
      if (V4.원본지문 && V4.원본지문 !== 원본.지문) throw new Error("멈춤 — 원본 720p가 살펴본 뒤에 바뀜 — 다시 부르면 새 원본을 본다");
      task = await L.openSpace();
      L.step(R, "작업 공간 엶", { space: task.spaceId });
      const pages = await task.pages();
      const page = pages.length ? pages[pages.length - 1] : await task.newPage();
      await L.unmin(page, R);
      await L.fixInput(page, R);
      const gotoProject = async () => {
        try { await page.goto(projectUrl, { timeout: 60000 }); } catch (e) { L.step(R, "goto 느림 — 이어감", { e: short(e, 120) }); }
        try { await page.waitForLoadState(); } catch {}
        for (let i = 0; i < 20; i++) {
          // 12-09: 상단 구글 공통 링크 <a role="button" aria-label="Google 계정: …"><img></a>는 Flow UI보다 먼저 떠 1초 만에 준비로 오탐했다 —
          //   링크(A · href)는 빼고, 카드(그림 · 영상 단추)는 「계정 세부정보」 아바타가 함께 떴을 때만 준비로 본다.
          //   본문(batch-container · 입력칸 · 설정 트리거)만 먼저 떠도 준비 — 아바타 하이드레이션은 openAccount가 최대 15초 기다린다.
          const ready = await page.evaluate(() => {
            if (!document.body) return false;
            const body = !!document.querySelector("div.batch-container")
              || !!document.querySelector("[role=textbox], [contenteditable=true]")
              || !!document.querySelector('button[aria-label="설정 트리거"]');
            if (body) return true;
            const avatar = !!document.querySelector('[aria-label="계정 세부정보"]');
            const card = [...document.querySelectorAll("[role=button]")]
              .filter((b) => b.tagName !== "A" && !b.getAttribute("href"))
              .some((b) => b.querySelector("img, video"));
            return avatar && card;
          }).catch(() => false);
          if (ready) break;
          await page.waitForTimeout(1500);
        }
      };
      // ── 직렬 구간(GA2 · r2 GA4): 프로젝트를 여는 것부터 끝 크레딧까지 계정 크레딧 잠금으로 묶고, 화면이 열리면 받기 잠금도 잡는다.
      // 잡는 순서는 늘 크레딧 잠금 → 받기 잠금(굽기 clip.mjs는 크레딧 잠금을 푼 뒤에만 받기 잠금을 잡으니 서로 물고 기다리지 않는다).
      // 구간 안에서 30초마다 두 잠금 시각을 새로 한다. 계정 기록의 4K 줄은 모두 이 구간 안에서만 적는다
      if (!(await L.takeCreditLock(page, R, L.ACCOUNT, ownerToken, 400))) throw new Error("멈춤 — 크레딧 잠금을 400초 안에 못 잡음(같은 계정의 굽기 · 4K가 값을 내는 중)");
      let cb = null, cz = null, got = null, 받은원본 = null, picked = null, editUrl = null, editId = null, dlHeld = false;
      let 앞막힘 = null; // 이 실행이 오기 전까지의 막힘
      let 적음 = false, 누름 = false, 받음 = false; // 누름을 적었는가 · 눌렀는가 · 받은 4K를 확인해 제자리에 놓았는가
      let 안나감 = false; // 눌렀지만 4K 요청이 한 번도 나가지 않은 것을 들어서 아는가
      let 내줌 = null; // 구글이 파일을 내줬는가 — "옴"(왔지만 아직 못 살핌) · "확인"(4K가 맞음)
      let 막힌까닭 = null; // 멈춘 까닭, 또는 받은 뒤에 뜬 경고
      let 열림 = false; // 이번에 Flow를 열었는가 — 그 앞의 화면은 지난 실행이 남긴 것이다
      try {
        // 받기 잠금을 오래 기다리는 동안에도 크레딧 잠금이 180초 만료되지 않게 즉시 하트비트를 켠다(GPT 6.2 Sol r3 GA8)
        심장 = setInterval(() => { L.touchCreditLock(L.ACCOUNT, ownerToken); if (dlHeld) L.touchDlLock(ownerToken); }, 30000);
        if (심장 && typeof 심장.unref === "function") 심장.unref();
        // 잠금을 기다리는 사이 다른 편이 같은 계정에서 거절됐으면(앞 실행은 잠금을 놓기 전에 적는다) 넣기는 값이 없는 다시 받기라도 하지 않는다.
        // 까닭 글은 싣지 않는다 — 「비정상…」이라는 말이 들어 있으면 부르는 쪽이 새 경고로 읽는다
        앞막힘 = await 앞막힘읽기();
        if (V4.막힘보기 && 앞막힘) throw 구글탓("잠금을 기다리는 사이 " + L.ACCOUNT + "의 구글 4K가 오늘 막힘 — 누르지 않음");
        // 앞서 끊긴 실행이 그사이 이 판을 받아 놓았으면 또 받지 않는다(부르는 쪽이 받음 폴더와 장부를 다시 본다)
        if (fs.existsSync(destPath)) throw new Error("멈춤 — 잠금을 기다리는 사이 이 판의 4K가 생김 — 새로 받지 않음");
        // 화면을 보기 전에 누름부터 적는다. 여기서부터는 어떻게 끝나든 결과를 못 남기면 이 줄이 남는다
        if (!(await 사케적기({ 사케누름: Date.now() }, ownerToken))) throw new Error("멈춤 — 계정 기록을 못 적어 Flow를 열지 않음");
        적음 = true;
        // 「비정상적인 활동」은 화면을 새로 읽거나 다른 화면으로 가면 사라질 수 있어 화면을 바꾸기 앞마다 본다. 다른 까닭으로 멈출 때는 아래 catch가 한 번 더 본다
        const 경고보기 = async (where, kinds = ["abnormal"]) => throwIfSignal(await 화면글(page), kinds, where);
        await gotoProject();
        열림 = true;
        await 경고보기("프로젝트");
        await L.closePicker(page);
        let f = await L.flags(page);
        if (f.dialogs) {
          L.step(R, "열린 창 — 새로 읽음", { dialogs: f.dialogs });
          await 경고보기("프로젝트");
          await gotoProject();
          await 경고보기("프로젝트");
          f = await L.flags(page);
        }
        L.step(R, "프로젝트", { ...f, space: task.spaceId, page: page.label, account: L.ACCOUNT });
        if (f.creditBand) throw new Error("멈춤 — 「크레딧 추가」 띠");
        if (f.dialogs) throw new Error("멈춤 — 열린 창이 있음");
        if (!(await L.takeDlLock(page, R, tag, ownerToken, 400))) throw new Error("멈춤 — 받기 잠금을 400초 안에 못 잡음(다른 Flow 받기 · 4K가 도는 중)");
        dlHeld = true;
        await 경고보기("받기 잠금을 기다린 뒤");
        cb = await L.readCredits(page, R, "업스케일 전 " + tag);
        // 바닥은 여기서 보지 않는다 — 이미 업스케일링됨(0크레딧) 다시 받기는 바닥 300에서도 되고, 값이 있는 항목만 메뉴를 본 뒤 바닥을 본다(GA10)

        // 그 판 카드 → 상세(/edit/<카드 id>)
        let mk = { n: 0 };
        for (let i = 0; i <= 10; i++) {
          mk = await markOpenEdit(page);
          if (mk.ok || mk.err) break;
          if (i < 10) { await scrollFeed(page); await page.waitForTimeout(1500); }
        }
        L.step(R, "4K 카드 " + tag, mk);
        if (!mk.ok) {
          throwIfSignal(await 읽히면(page), ["abnormal", "creditBand"], "카드 찾기");
          await L.shot(page, R, `4k_${tag}_카드못찾음`);
          throw new Error("멈춤 — 상세를 열 카드를 하나로 못 좁힘(" + (mk.err || "0개") + ")");
        }
        await page.waitForTimeout(800);
        await waitCardClear(page);
        await 경고보기("카드 열기", ["abnormal", "creditBand"]);
        await page.click('[data-synk-open-edit="1"]', { label: "open " + tag + " detail" });
        for (let i = 0; i < 20; i++) {
          await page.waitForTimeout(1000);
          const st = await page.evaluate(() => ({
            url: location.href,
            dl: [...document.querySelectorAll('button[aria-label="미디어 다운로드"]')].some((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; }),
          })).catch(() => ({ url: "", dl: false }));
          if (/\/edit\//.test(st.url) && st.dl) { editUrl = st.url; break; }
          // 2초마다 「비정상적인 활동」 · 띠를 본다 — 20초 시간 넘김으로 묻히지 않게(GA8)
          if (i % 2 === 1) throwIfSignal(await 읽히면(page), ["abnormal", "creditBand"], "상세 대기");
        }
        if (!editUrl) {
          throwIfSignal(await 읽히면(page), ["abnormal", "creditBand"], "상세 대기");
          await L.shot(page, R, `4k_${tag}_상세안열림`);
          throw new Error("멈춤 — 20초 안에 상세(/edit/)와 「미디어 다운로드」가 안 보임");
        }
        await 경고보기("상세", ["abnormal", "creditBand"]);
        // 단추는 1초 안에 보여도 Flow 미디어 자산 메타데이터(as29s/nzlxg) 하이드레이션은 2~2.5초 뒤 끝난다.
        // 그 전에 4K를 누르면 클릭이 무과금으로 버려져 360초 시간 넘김이 된다(2026-12-11 실측)
        await page.waitForTimeout(2500);
        await 경고보기("상세 안정화", ["abnormal", "creditBand"]);
        // 접수 잠금은 Flow 카드(/edit/<카드 id>) 기준 — 같은 카드를 다른 판 이름(S1_a · S1_b)으로 다시 내는 중복 과금을 막는다(GA3).
        // 주소의 첫 uuid는 프로젝트 id라 쓰지 않는다(그러면 한 프로젝트의 모든 카드가 한 잠금을 나눠 씀)
        editId = M.editIdFromUrl(editUrl);
        if (!editId) throw new Error("멈춤 — 상세 주소에서 카드 id를 못 읽음(같은 카드를 앞서 눌렀는지 알 수 없음)");

        // 다운로드 메뉴에서 4K 항목 하나
        let menu = await openDlMenu(page);
        L.step(R, "4K 메뉴 " + tag, { menu, editUrl, editId });
        // 메뉴가 열린 바로 뒤 — 항목을 고르기 전에 경고부터 본다(GA10)
        await menuGuard(page);
        picked = M.pick4kMenuItem(menu, maxCost);
        if (!picked.ok) {
          await page.keyboard.press("Escape");
          await 경고보기("메뉴", ["abnormal", "creditBand"]);
          await L.shot(page, R, `4k_${tag}_메뉴`);
          throw menu.length ? 구글탓(picked.reason) : new Error("멈춤 — 다운로드 메뉴가 안 열림"); // 열린 메뉴에 누를 수 있는 4K가 없으면 다시 불러도 없다
        }
        if (picked.cost > 0 && (cb.credits < picked.cost || cb.credits - picked.cost < L.FLOOR)) {
          await page.keyboard.press("Escape");
          throw 구글탓(`Flow 크레딧 바닥(${L.ACCOUNT}): 남은 ${cb.credits} − 4K ${picked.cost} < ${L.FLOOR}`);
        }
        // 중복 과금 막기: 값이 있는 업스케일은 한 카드에서 한 번만 누른다(카드 id 잠금 · 같은 카드를 가리킬 수 있는 판의 옛 잠금 — GA5)
        if (picked.cost > 0) {
          let 눌렀던 = [];
          try { 눌렀던 = await 여러번(() => 접수잠금들(editId), "4K 접수 잠금 다시 읽음"); }
          catch (e) {
            await page.keyboard.press("Escape");
            throw new Error("멈춤 — 이 카드를 앞서 눌렀는지 접수 잠금에서 못 읽음: " + short(e, 120));
          }
          if (눌렀던.length) {
            await page.keyboard.press("Escape");
            throw 구글탓("이미 4K 업스케일을 한 번 누름(중복 과금 방지) — " + L.FLOW + 눌렀던.join(", ") + "을 보고 판단");
          }
        }
        L.touchCreditLock(L.ACCOUNT, ownerToken); L.touchDlLock(ownerToken);
        let m = await markMenuItem(page, picked.index, picked.text);
        if (!m.ok) {
          // 메뉴가 그사이 닫혔으면 한 번만 다시 열어 같은 글의 항목을 찾는다
          await page.keyboard.press("Escape");
          await page.waitForTimeout(600);
          menu = await openDlMenu(page);
          const again = M.pick4kMenuItem(menu, maxCost);
          L.step(R, "4K 메뉴 다시 " + tag, { menu, was: m });
          if (!again.ok || again.text !== picked.text) { await page.keyboard.press("Escape"); throw new Error("멈춤 — 다시 연 메뉴의 4K 항목이 처음과 다름"); }
          picked = again;
          m = await markMenuItem(page, picked.index, picked.text);
          if (!m.ok) { await page.keyboard.press("Escape"); throw new Error("멈춤 — 4K 항목 표식 실패"); }
        }
        // 4K 요청의 답을 들을 준비를 한다. 앞서 쌓인 사건은 비워 이번 누름의 답만 본다. 켜지 못하면 예전처럼 받기만 기다린다
        let 듣기 = typeof page.events === "function";
        if (듣기) {
          try { await page.cdp("Network.enable", {}); await page.events(); }
          catch (e) { 듣기 = false; L.step(R, "4K 요청 답을 못 들음 " + tag, { e: short(e, 120) }); }
        }
        // 누르기 바로 전에 한 번 더 — 표식을 다는 사이 뜬 경고 토스트도 누름보다 앞선다(GA10)
        await menuGuard(page);
        const 그만 = async (글) => { try { await page.keyboard.press("Escape"); } catch {} throw new Error("멈춤 — " + 글); };
        const 받은전 = new Set(L.downloadsMp4().map((x) => x.name));
        // 크레딧 잠금을 잃었으면 앞에서 본 막힘과 잔액이 이제 틀릴 수 있다. 부르는 쪽은 20분에 이 실행을 끊으니, 누른 뒤의 일(답 360초 · 마지막 듣기 · 기록)을 마칠 수 없게 늦었어도 누르지 않는다.
        // 다 맞으면 여기서 누를 때까지 기다리는 곳이 없다
        if (!L.touchCreditLock(L.ACCOUNT, ownerToken) || Date.now() - t0 > 12 * 60000) await 그만("크레딧 잠금을 잃었거나 너무 늦어 4K를 누르지 않음");
        if (지문() !== 원본.지문) await 그만("원본 720p가 그사이 바뀌어 4K를 누르지 않음");
        // 접수 잠금은 표식까지 확인한 클릭 직전에만 걸어, 클릭 전 실패가 재시도를 막지 않게 한다
        if (picked.cost > 0) {
          if (!L.takeLock(`edit_${editId}_4k.submit`)) await 그만("4K 접수 잠금이 이미 있거나 못 걺(중복 과금 방지)");
          판이름잠금(editId);
        }
        const dlp = page.waitForEvent("download", { timeout: 360000 });
        dlp.catch(() => {});
        const 누른때 = Date.now();
        L.step(R, "4K 누름 " + tag, { text: picked.text, cost: picked.cost, alreadyUpscaled: picked.alreadyUpscaled, editId });
        누름 = 구글쪽 = true; // 이 카드는 값을 내고 다시 누르지 않으니, 파일이 안 오면 구글에서는 더 얻을 길이 없다
        // 딱 한 번 — 실패해도 다시 누르지 않는다
        try { await page.click('[data-synk-up4k="1"]', { label: "choose 4K upscale " + tag }); }
        catch (e) { L.step(R, "누름 오류 — 다시 누르지 않음 " + tag, { e: short(e, 200) }); }

        let doneFlag = false;
        // 360초는 실제 시계로 센다 — 기다림 · 크기 재확인이 쌓여 720초로 늘지 않게(GA12)
        const deadline = 누른때 + 360000;
        const 남은 = () => Math.min(2000, Math.max(0, deadline - Date.now()));
        const 미완 = (name) => fs.existsSync(L.DOWNLOADS + name + ".crdownload") || fs.existsSync(L.DOWNLOADS + name + ".tmp")
          || fs.existsSync(L.DOWNLOADS + name.replace(/\.mp4$/i, "") + ".crdownload");
        const 폴더판 = async () => {
          let lastTouch = Date.now(), lastSig = Date.now();
          while (!doneFlag && Date.now() < deadline) {
            await page.waitForTimeout(남은());
            if (doneFlag) return null;
            if (Date.now() - lastTouch >= 30000) { L.touchCreditLock(L.ACCOUNT, ownerToken); L.touchDlLock(ownerToken); await L.unmin(page, R); lastTouch = Date.now(); }
            if (Date.now() - lastSig >= 6000) {
              lastSig = Date.now();
              const er = M.hasUpscaleErrorText(await 읽히면(page));
              if (er) return { 오류: er };
            }
            // 이 판의 4K 이름인 새 파일만 본다 — 관계없는 mp4는 고르지도 지우지도 않는다(GA1).
            // 720p 받은 이름(downloadName)이 있으면 「_4K」 앞이 그 이름과 해시까지 같은 파일만(GA3), 없으면 「_4K」 표식 + 제목
            const 새 = L.downloadsMp4().filter((x) => !받은전.has(x.name) && x.mtime >= 누른때 - 2000 && M.matchesExpected4kDownloadName(x.name, titles, downloadName));
            if (새.length > 1) return { 여럿: 새.map((x) => x.name) };
            if (새.length === 1 && !미완(새[0].name)) {
              const a = 새[0].size;
              const w = 남은();
              if (w <= 0) break;
              await page.waitForTimeout(w);
              if (doneFlag) return null;
              const b = (L.downloadsMp4().find((x) => x.name === 새[0].name) || {}).size;
              if (a > 200000 && a === b && !미완(새[0].name)) return { 폴더: 새[0] };
            }
          }
          return null;
        };
        let 들음 = false, 나감 = false; // 누른 뒤 사건을 하나라도 들었는가(귀가 열려 있었는가) · 4K 요청이 나갔는가
        const 요청 = new Set();
        let 거절 = null, 모름 = false;
        /** 그사이 쌓인 사건을 비우며 4K 요청과 그 답을 듣는다. 듣지 못하게 됐으면 거짓이고, 그 뒤로는 듣지 않는다 */
        const 사건듣기 = async () => {
          let 사건들;
          try { 사건들 = await page.events(); } catch { return (듣기 = false); }
          for (const e of 사건들 || []) {
            const p = (e && e.params) || {};
            들음 = true;
            if (e.method === "Network.requestWillBeSent" && M.isUpscaleRequestUrl(p.request && p.request.url)) { 요청.add(p.requestId); 나감 = true; }
            if (e.method === "Network.loadingFailed" && 요청.delete(p.requestId)) 모름 = true;
            if (e.method !== "Network.loadingFinished" || !요청.delete(p.requestId)) continue;
            let 답 = "";
            try {
              const b = await page.cdp("Network.getResponseBody", { requestId: p.requestId });
              답 = b.base64Encoded ? Buffer.from(b.body || "", "base64").toString("utf8") : String(b.body || "");
            } catch (x) { 모름 = true; L.step(R, "4K 요청 답 못 읽음 " + tag, { e: short(x, 120) }); continue; }
            const 읽음 = M.upscaleRefusal(답);
            L.step(R, "4K 요청 답 " + tag, { sec: L.sec(누른때), refused: 읽음 ? 읽음.code : null });
            if (!읽음) 모름 = true;
            else if (!거절 || 읽음.kind === "abnormal") 거절 = 읽음;
          }
          return true;
        };
        // 거절일 때만 값이 있다 — 받아들였거나 답을 못 읽었으면 받기 · 폴더 감시가 마감까지 맡는다.
        // 답을 기다리는 요청이 남았거나 거절이 아닌 답이 하나라도 있으면 거절로 보지 않는다
        const 듣는일 = (async () => {
          while (듣기 && !doneFlag && Date.now() < deadline) {
            if (!(await 사건듣기())) break;
            if (거절 && !모름 && !요청.size) return { 오류: 거절, 자리: "구글이 4K 요청을 거절함" };
            await page.waitForTimeout(Math.min(1000, 남은()));
          }
          return null;
        })();
        // 받기 사건이 실패로 끝나도(시간 넘김 등) 폴더 감시는 마감까지 돈다
        got = await Promise.race([dlp.then((d) => ({ d })).catch(() => new Promise(() => {})), 폴더판(), 듣는일.then((r) => r || new Promise(() => {}))]);
        doneFlag = true;
        // 파일이 왔으면 그 뒤에 이 PC에서 저장을 못 해도 구글 탓이 아니다. 다시 부르면 Flow가 「업스케일링됨」으로 값 없이 다시 내준다
        if (got && (got.d || got.폴더)) { 내줌 = "옴"; 구글쪽 = false; }
        else {
          // 파일 없이 끝났으면 4K 요청이 나가기는 했는지 마지막 사건까지 비워 보고 정한다. 일찍 끝났으면 누른 지 30초까지는 더 듣는다 — 늦게 나가는 요청을 안 나간 것으로 치지 않게.
          // 듣다 끊겼거나 45초 안에 다 못 들으면 모르는 것이라 안 나갔다고 하지 않는다
          let 시계;
          const 다들음 = await Promise.race([
            (async () => {
              await 듣는일;
              while (듣기 && !나감 && Date.now() - 누른때 < 30000) { if (await 사건듣기()) await page.waitForTimeout(1000); }
              return 듣기 && 사건듣기();
            })().catch(() => false),
            new Promise((r) => { 시계 = setTimeout(() => r(false), 45000); }),
          ]);
          clearTimeout(시계);
          안나감 = 다들음 && 들음 && !나감;
        }
        if (got && got.오류) {
          await L.shot(page, R, `4k_${tag}_오류`);
          throwIfSignal(got.오류.text, ["abnormal", "creditBand", "upscaleError"], got.자리 || "업스케일 대기");
        }
        if (got && got.여럿) throw new Error("멈춤 — 다운로드 폴더에 이 판 4K 이름의 새 mp4가 여럿 — 어느 것인지 모름: " + got.여럿.join(", "));
        if (!got || (!got.d && !got.폴더)) {
          L.step(R, "4K 기다림 끝 " + tag, { waitedSec: L.sec(누른때), requestSent: 나감 ? true : 안나감 ? false : null });
          await L.shot(page, R, `4k_${tag}_시간넘김`);
          throw new Error("멈춤 — 360초 안에 4K 파일을 못 받음(" + (안나감 ? "화면이 4K 요청을 보내지 않음, " : "") + "다시 누르지 않음)");
        }

        const 온4k = destPath + "." + ownerToken + ".tmp.mp4"; // 이 실행만의 이름 — 앞 실행이 남긴 4K를 덮지 않게
        tmpPath = 온4k; // 받다 만 것만 끝에서 지운다
        if (got.d) await 여러번(() => got.d.saveAs(온4k), "4K 저장 다시");
        else { 받은원본 = got.폴더.path; await 여러번(() => fs.copyFileSync(받은원본, 온4k), "4K 저장 다시"); }
        tmpPath = null;
        const pv = await 받은것읽기(온4k); // 못 읽고 던지면 파일은 온 것(「옴」)이라 막힘으로 적지도, 서버로 넘기지도 않는다
        if (!pv.mp4 || !M.isValid4kDims(pv.w, pv.h)) {
          내줌 = null; 구글쪽 = true; // 4K가 아니면 구글이 이 4K를 내줬는지 모르는 것이다
          if (got.d) { const bad = L.FLOW + "zip/_섞임_4k_" + tag + "_" + Date.now() + ".mp4"; fs.renameSync(온4k, bad); L.step(R, "4K 섞임 보존", { bad, width: pv.w, height: pv.h }); }
          else fs.unlinkSync(온4k);
          throw new Error(pv.mp4 ? "멈춤 — 받은 파일이 4K 9:16이 아님(" + pv.w + "x" + pv.h + ")" : "멈춤 — 받은 파일 머리가 mp4가 아님 — 다른 받기와 섞였을 수 있음");
        }
        // 확인한 4K는 이름을 하나 더 붙이는 식으로 놓아 그사이 생긴 파일을 덮지 않고, 끝내 못 놓으면 임시 이름 그대로 남긴다
        내줌 = "확인";
        try { await 여러번(() => fs.linkSync(온4k, destPath), "4K 저장 다시"); }
        catch (e) { throw new Error("멈춤 — 4K는 받았지만 제 이름으로 못 놓음(" + 온4k + "에 남김): " + short(e, 100)); }
        try { fs.unlinkSync(온4k); } catch {}
        받음 = true;
        // 다운로드 폴더 원본은 해시까지 맞춘 파일(downloadName 대조)일 때만 지운다 — 제목만 맞은 파일은 남의 것일 수 있어 그대로 둔다(GA3)
        if (받은원본 && downloadName) { try { fs.unlinkSync(받은원본); } catch {} }
        else if (받은원본) L.step(R, "다운로드 폴더 원본 남김(해시 대조 없음) " + tag, { name: got.폴더.name });
        got.pv = pv;

        // 프로젝트로 돌아가 끝 크레딧(받기 잠금 안 — 다음 세션이 내 값을 뺀 잔액을 읽게). 받은 뒤에 경고가 떴어도 받은 4K는 쓴다.
        // 다만 오늘은 이 계정을 더 누르지 않게 막힘으로 적는다. 경고는 화면을 떠나면 사라질 수 있어 떠나기 전에도 본다
        L.touchCreditLock(L.ACCOUNT, ownerToken); L.touchDlLock(ownerToken);
        try {
          throwIfSignal(await 화면글(page), ["abnormal"], "받은 뒤");
          try { await page.goto(projectUrl, { timeout: 60000 }); } catch (e) { L.step(R, "goto 느림 — 이어감", { e: short(e, 120) }); }
          await page.waitForTimeout(3000);
          throwIfSignal(await 화면글(page), ["abnormal"], "받은 뒤");
          cz = await L.readCredits(page, R, "업스케일 끝 " + tag);
        } catch (e) {
          L.step(R, "4K 끝 크레딧 못 읽음 " + tag, { e: short(e, 200) });
          if (/비정상적인 활동/.test(String(e))) 막힌까닭 = 까닭글(e);
        }
      } catch (첫오류) {
        // 다른 까닭으로 멈췄어도 화면에 경고가 떠 있으면 그것이 까닭이다 — 놓치면 다음 실행이 또 누른다
        let e = 첫오류;
        if (열림 && !/비정상적인 활동/.test(String(e))) {
          try { throwIfSignal(await 읽히면(page), ["abnormal"], "멈출 때"); }
          catch (x) { L.step(R, "4K 멈춘 자리 " + tag, { e: short(e, 300) }); e = x; }
        }
        막힌까닭 = 까닭글(e) || "까닭을 모름";
        throw e;
      } finally {
        if (심장) { clearInterval(심장); 심장 = null; }
        // 두 잠금을 놓기 전에 적는다: ① 화면의 경고나, 눌렀는데 구글이 내줬는지 모르는 것은 막힘 ② 값을 치른 4K가 왔으면 받음(제자리에 못 놓았어도 구글은 내줬다)
        // ③ 적어 두고 못 눌렀거나, 요청이 안 나갔거나, 온 파일을 저장하지 못했거나, 무료로 다시 받은 것은 구글이 새 4K를 내주는지 말해 주지 않으니 적기 앞의 모습으로 되돌린다
        if (누름) L.step(R, "4K 결과 " + tag, { got: 받음, paid: picked.cost > 0 });
        if (막힌까닭 && ((누름 && !안나감 && !내줌) || /비정상적인 활동/.test(막힌까닭))) await 사케적기({ 사케막힘: Date.now(), 사케까닭: 막힌까닭 }, ownerToken, true);
        else if (내줌 === "확인" && picked.cost > 0) await 사케적기({ 사케받음: Date.now() }, ownerToken, true);
        else if (적음) await 사케적기(앞막힘 ? { 사케막힘: 앞막힘.때, 사케까닭: 앞막힘.까닭 } : { 사케안누름: Date.now() }, ownerToken, true);
        L.dropDlLock(ownerToken);
        L.dropCreditLock(L.ACCOUNT, ownerToken);
      }

      const size = fs.statSync(destPath).size;
      const upscale4k = {
        take: 판, dest: destPath, width: got.pv.w, height: got.pv.h, durationSec: Number.isFinite(got.pv.dur) ? got.pv.dur : null, size,
        account: L.ACCOUNT, editUrl, editUuid: editId, menuItem: picked.text, costQuoted: picked.cost,
        sourceSize: 원본.size, sourceMtimeMs: 원본.mtimeMs,
        creditsBefore: cb.credits, creditsAfter: cz ? cz.credits : null, upscaledAt: L.kstNow(), elapsedSec: L.sec(t0),
      };
      // 장부를 통째로 덮지 않고 이 run 키에 upscale4k만 합친다(GA6). 기록이 실패하면 삼키지 않고 멈춤으로 던진다(GPT 6.2 Sol r2 GA2) —
      // 장부에 없는 4K는 다음 실행이 「무료 다시 받기」 · 옛 4K 판별에 쓰지 못하므로 성공으로 치지 않는다(받은 4K 파일은 지우지 않고 둔다)
      try { L.saveResKey(run, (cur) => ({ ...(cur && typeof cur === "object" ? cur : {}), upscale4k })); }
      catch (e) { throw new Error("멈춤 — 4K는 받았지만 results.json에 기록 못 함(" + destPath + "는 남김): " + short(e && e.message ? e.message : e, 200)); }
      L.step(R, "4K 받음 " + tag, { dest: destPath, width: got.pv.w, height: got.pv.h, size, costQuoted: picked.cost, creditsAfter: cz ? cz.credits : null });
      if (finish) { await task.finish({ keep: [] }); L.step(R, "작업 공간 닫음"); }
    }
  } catch (e) {
    stop = short(e, 300);
    // 「비정상적인 활동」과 「크레딧 추가」 띠는 여러 자리에서 보여(계정 창을 읽는 lib.mjs까지) 글로 알아본다
    L.step(R, "오류", { e: short(e, 400), ...(구글쪽 || /「(비정상적인 활동|크레딧 추가)」/.test(String(e)) ? { google: true } : {}) });
  } finally {
    if (심장) { clearInterval(심장); 심장 = null; }
    if (tmpPath) { try { fs.unlinkSync(tmpPath); } catch {} }
  }
  L.step(R, "끝", { totalSec: L.sec(t0), id, 판, stop });
}
