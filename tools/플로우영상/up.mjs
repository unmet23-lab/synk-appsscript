// 그림 파일을 보완 프로젝트에 올린다(11-11 Claude). V4 = { round, files: ["<절대 경로>.jpg", …] } — 한 번에 다섯 장씩. 「생성 시작」은 누르지 않는다.
const fs = await import("node:fs");
const { pathToFileURL } = await import("node:url");
const L = await import(new URL("./lib.mjs", import.meta.url).href);
const { round: R, files, proj: PJ } = globalThis.V4;
const t0 = Date.now();
if (!L.takeLock(R)) {
  L.step(R, "중복 — 그만둠");
} else {
  try {
    for (const f of files) if (!fs.existsSync(f)) throw new Error("파일 없음 " + f);
    const res = L.loadRes();
    const task = await L.openSpace();
    const pages = await task.pages();
    const page = pages.length ? pages[pages.length - 1] : await task.newPage();
    await L.unmin(page, R);
    await L.fixInput(page, R);
    try { await page.goto(L.projectRootUrl(res._projects[PJ]), { timeout: 60000 }); } catch (e) { L.step(R, "goto 느림", { e: String(e).slice(0, 100) }); }
    for (let i = 0; i < 20; i++) {
      const ready = await page.evaluate(() => !!document.querySelector("[role=textbox], [contenteditable=true]") && !!document.querySelector('button[aria-label="설정 트리거"]'));
      if (ready) break;
      if (i >= 2 && (await L.agentComposer(page))) { await L.skipTour(page); break; }   // 12-15 새 화면 — 아래 openChooser가 「미디어 업로드」로 올린다
      // 12-10: 새 계정은 쿠키 띠 · Flow 에이전트 패널이 「설정 트리거」를 가린다 — 두 번만 치운다
      if (i === 2 || i === 6) await L.ensureClassicComposer(page);
      await page.waitForTimeout(1500);
    }
    await L.closePicker(page);
    // 12-10: 새 계정(unmet29 등)은 첫 올리기 때 「이 이미지를 사용할 권리」 1회 동의 창을 띄운다(유호님 상시 확정 「동의 앞으로 니가 눌러」).
    //   동의는 이 실행에서 한 번만, 동의 직후 Flow가 고른 파일을 비워 올리기가 시작되지 않으면 같은 다섯 장을 딱 한 번만 다시 올린다. 그 밖의 창은 멈춘다.
    let consentAccepted = false, retriedAfterConsent = false;
    // 예전 화면의 「미디어 추가」 단추를 하나로 좁혀 표식을 단다
    const markPlus = () => page.evaluate(() => {
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const bs = [...document.querySelectorAll("button")].filter(vis);
      document.querySelectorAll("[data-synk-plus]").forEach((e) => e.removeAttribute("data-synk-plus"));
      const hit = bs.filter((b) => /미디어.*추가|추가.*미디어/.test(b.getAttribute("aria-label") || ""));
      if (hit.length === 1) hit[0].setAttribute("data-synk-plus", "1");
      return { n: hit.length };
    });
    const openChooser = async () => {
      await L.skipTour(page);   // 12-16: 변경 로그 안내 창(「새로운 소식 … 시작하기」)이 화면을 연 뒤 늦게 떠 「소재 추가」를 가렸다
      const agent = await L.agentComposer(page);
      const plus = agent ? { n: 0 } : await markPlus();
      // 늦게 뜬 새 화면은 위 ensureClassicComposer가 /animate로 바꿔 두기도 한다 — 예전 「미디어 추가」 단추가 없고 /animate면 새 화면 길로 올린다
      if (agent || (plus.n !== 1 && (await L.directMode(page)))) {
        // 12-15 새 화면: 입력칸 왼쪽 「프롬프트 상자에 소재 추가」 → 소재 창 왼쪽 아래 「미디어 업로드」
        const markUpload = () => page.evaluate(() => {
          document.querySelectorAll("[data-synk-up]").forEach((e) => e.removeAttribute("data-synk-up"));
          const b = [...document.querySelectorAll("button")].filter((x) => x.getBoundingClientRect().width > 0 && /미디어 업로드$/.test((x.innerText || "").replace(/\s+/g, " ").trim()));
          if (b.length === 1) b[0].setAttribute("data-synk-up", "1");
          return b.length;
        });
        if ((await markUpload()) !== 1) {
          await page.click('css=button[aria-label="프롬프트 상자에 소재 추가"]', { label: "open asset picker" });
          await page.waitForTimeout(2500);
        }
        if ((await markUpload()) !== 1) throw new Error("멈춤 — 새 화면 「미디어 업로드」를 하나로 못 좁힘");
        const chooserN = page.waitForFileChooser({ timeout: 15000 });
        chooserN.catch(() => {});
        await page.click('[data-synk-up="1"]', { label: "upload media" });
        return await chooserN;
      }
      if (plus.n !== 1) throw new Error("멈춤 — 미디어 추가 단추를 하나로 못 좁힘");
      await page.click('[data-synk-plus="1"]', { label: "open add media menu" });
      await page.waitForTimeout(1800);
      const menu = await page.evaluate(() => [...document.querySelectorAll("[role=menuitem]")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.innerText || "").replace(/\s+/g, " ").trim()));
      if (menu.filter((m) => /업로드/.test(m)).length !== 1) { await page.keyboard.press("Escape"); throw new Error("멈춤 — 메뉴 「업로드」를 하나로 못 좁힘 " + JSON.stringify(menu)); }
      const chooserP = page.waitForFileChooser({ timeout: 15000 });
      chooserP.catch(() => {});
      await page.click('css=[role=menuitem]:has-text("업로드")', { label: "choose upload" });
      return await chooserP;
    };
    // 파일 고르기 창 대신 동의 창이 먼저 뜨면 동의 한 번 뒤 「+ → 업로드 → 파일 넣기」를 한 번만 다시 한다. 돌려주는 값은 이번에 동의했는지
    const putFiles = async (part) => {
      let chooser = null, agreed = false;
      try {
        chooser = await openChooser();
      } catch (e) {
        if (consentAccepted || /^Error: 멈춤/.test(String(e))) throw e;
        const ac = await L.acceptImageRightsConsent(page, R);
        if (ac.acted !== true) {
          if (ac.reason !== "no-dialog") L.step(R, "고르기 창 대신 다른 창", { reason: ac.reason, dialogs: ac.dialogs });
          throw e;
        }
        consentAccepted = true;
        agreed = true;
        chooser = await openChooser();
      }
      // 12-10 GPT 6.2 Sol P1-3: 기준 행은 동의 · 고르기가 끝난 파일 넣기 직전에 새로 잰다 — 그 사이 다른 까닭으로 는 행을 이번 묶음 진행으로 오판하지 않는다
      const rowsBefore = await rowCount();
      await chooser.setFiles(part);
      L.step(R, "파일 넣음", { files: part.map((f) => f.split("/").pop()) });
      return { agreed, rowsBefore };
    };
    // 돌려주는 baseRows는 이번 묶음 진행을 잴 기준 행 수다 — 올리는 중에 동의를 누르면 그 직후 행 수로 바뀐다
    // 12-10 GPT 6.2 Sol r3: rowOnlyProgress = 고르기 전에 이미 동의했거나 동의 뒤 다시 올리는 호출 — 이전 묶음 %가 남아 있어도 새 행이 늘어야만 진행으로 친다
    const watchUpload = async (rowsBefore, { rowOnlyProgress = false } = {}) => {
      // 12-10 GPT 6.2 Sol r2 P1-4: 동의를 누르면 폴링 한도를 최소 10회 늘려, 마지막 폴링에서 눌러도 닫힌 뒤의 화면을 새로 읽고 끝낸다
      let quiet = 0, last = null, sawProgress = false, agreed = false, baseRows = rowsBefore, limit = 30;
      for (let polls = 0; polls < limit; polls++) {
        await page.waitForTimeout(4000);
        last = await page.evaluate(() => {
          const pl = [...document.querySelectorAll("div.batch-container *")].filter((e) => e.children.length === 0 && /^[0-9 ]{1,4}%$/.test((e.textContent || "").trim()));
          // 12-10 unmet29 실측: 새 계정 기본 「그리드 보기」는 batch-container 대신 /asb/ 그림 타일로 보인다 — 목록 행이 없으면 타일 수를 행으로 친다
          const batches = document.querySelectorAll("div.batch-container").length;
          const tiles = [...document.querySelectorAll('img[src*="/asb/"]')].filter((i) => { const r = i.getBoundingClientRect(); return r.width > 40 && r.height > 40; }).length;
          return { pct: pl.length, rows: batches > 0 ? batches : tiles, tiles, dialogs: [...document.querySelectorAll('[role="dialog"], [aria-modal="true"], [role="alertdialog"]')].filter((d) => { const r = d.getBoundingClientRect(); const cs = getComputedStyle(d); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; }).map((d) => (d.innerText || "").replace(/\s+/g, " ").slice(0, 200)) };
        });
        // 12-10 GPT 6.2 Sol r2 P1-3: 동의 뒤에는 이전 묶음에 남은 % 숫자로 진행을 치지 않는다 — 새 묶음 행이 실제로 늘어야 진행이다(%는 끝 기다림 quiet에만 쓴다)
        if ((agreed || rowOnlyProgress) ? last.rows > baseRows : (last.pct > 0 || last.rows > baseRows)) sawProgress = true;
        if (last.dialogs.length > 0) {
          if (!consentAccepted) {
            const ac = await L.acceptImageRightsConsent(page, R);
            if (ac.acted === true) {
              consentAccepted = true;
              agreed = true;
              // 12-10 GPT 6.2 Sol r1 P1-3: 동의 전에 보인 이전 묶음의 % · 행 수는 이번 묶음 진행이 아니다 — 동의 직후부터 다시 잰다.
              //   기준 행은 동의 직후 행 수로 하되, 동의 창이 닫히며 Flow가 곧바로 이어 올린 행은 진행으로 쳐야 하므로 누르기 직전 행 수보다 크게 잡지 않는다
              sawProgress = false;
              quiet = 0;
              baseRows = Math.min(last.rows, await rowCount());
              limit = Math.max(limit, polls + 10);
              await page.waitForTimeout(2000);
              continue;
            }
            L.step(R, "올리는 중 창 — 동의 창 아님", { reason: ac.reason, dialogs: ac.dialogs });
          }
          break;
        }
        // 동의 직후 · rowOnlyProgress에서 아직 새 행이 없으면 남은 % 대신 「행이 늘지 않음」을 무응답으로 세고, 최소 4회(약 18초) 기다린 뒤 다시 올릴지 정한다
        const needQuiet = (agreed || rowOnlyProgress) && !sawProgress ? 4 : 3;
        const idle = (agreed || rowOnlyProgress) && !sawProgress ? true : last.pct === 0;
        if (polls >= 2 && idle) quiet++; else quiet = 0;
        if (quiet >= needQuiet) break;
      }
      return { last, sawProgress, agreed, baseRows };
    };
    // 목록 보기 = div.batch-container 수, 그리드 보기(batch-container 0개) = 보이는 /asb/ 그림 타일 수
    const rowCount = () => page.evaluate(() => {
      const batches = document.querySelectorAll("div.batch-container").length;
      const tiles = [...document.querySelectorAll('img[src*="/asb/"]')].filter((i) => { const r = i.getBoundingClientRect(); return r.width > 40 && r.height > 40; }).length;
      return batches > 0 ? batches : tiles;
    });
    for (let g = 0; g < files.length; g += 5) {
      const part = files.slice(g, g + 5);
      let { agreed, rowsBefore } = await putFiles(part);
      let w = await watchUpload(rowsBefore, { rowOnlyProgress: agreed === true });
      agreed = agreed || w.agreed;
      L.step(R, "올리기 끝", { part: part.length, ...w.last });
      if (w.last.dialogs.length > 0) throw new Error("멈춤 — 올리는 중 창이 뜸");
      if (agreed && !w.sawProgress && w.last.rows <= w.baseRows) {
        // 동의 창이 닫히며 직전 파일 고르기를 비운 경우 — 같은 묶음을 딱 한 번만 다시 올린다
        if (retriedAfterConsent) throw new Error("멈춤 — 동의 뒤 다시 올려도 올라가지 않음");
        retriedAfterConsent = true;
        L.step(R, "동의 뒤 다시 올리기", { part: part.length, rowsBefore, baseRows: w.baseRows, rowsAfter: w.last.rows });
        const { rowsBefore: retryBase } = await putFiles(part);
        w = await watchUpload(retryBase, { rowOnlyProgress: true });
        L.step(R, "올리기 끝", { part: part.length, retry: true, ...w.last });
        if (w.last.dialogs.length > 0) throw new Error("멈춤 — 올리는 중 창이 뜸");
        if (!w.sawProgress && w.last.rows <= w.baseRows) throw new Error("멈춤 — 동의 뒤 다시 올려도 올라가지 않음");
      }
    }
  } catch (e) {
    L.step(R, "오류", { e: String(e).slice(0, 400) });
  }
  L.step(R, "끝", { totalSec: L.sec(t0) });
}
