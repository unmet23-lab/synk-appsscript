'use strict';
/**
 * Aside REPL(Playwright 비슷한 API, 120초 한도, import/require 없음)에서 돌릴 스크립트를 만드는 순수 함수 셋.
 *
 * 만드는 방식: 실제 함수(아래 *_main)를 Function.prototype.toString()으로 꺼내
 *   `const D = <JSON>; await (<main>)(D);` 모양으로 감싼다. 그래서 이 파일을 require하는 순간 문법 오류가 드러나고,
 *   들어가는 값은 모두 JSON.stringify를 거쳐 따옴표 깨짐이나 끼워 넣기가 없다.
 *
 * Aside 전역: openTab(url) · fs(약속형) · sleep(ms) · console.log. 세션 폴더 밖 파일은 읽지 못하므로
 * 파일은 마커(./<markerName>)를 쓴 뒤 호스트(runAsideScript)가 세션 폴더에 넣어 줄 때까지 기다린다.
 *
 * 블로그 발행 스크립트는 page.evaluate를 한 번도 쓰지 않는다(Vault 차단 회피) — 시험이 소스 글자로 확인한다.
 */

// ───────────────────────── 공용 도우미(스크립트 안에 그대로 들어간다) ─────────────────────────

async function waitStaged(names, { timeoutMs = 40000, sizes = {} } = {}) {
  const until = Date.now() + timeoutMs;
  const left = new Set(names);
  while (left.size && Date.now() < until) {
    for (const n of [...left]) {
      try {
        const st = await fs.stat('./' + n);
        const want = sizes[n];
        if (st.size > 0 && (!want || st.size === want)) left.delete(n);
      } catch (e) { /* 아직 없음 */ }
    }
    if (left.size) await sleep(250);
  }
  if (left.size) throw new Error('STAGE_TIMEOUT: ' + [...left].join(', '));
}

async function findEditorRoot(pg, { timeoutMs = 30000 } = {}) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    let frames = [];
    try { frames = typeof pg.frames === 'function' ? pg.frames() : []; } catch (e) { frames = []; }
    for (const fr of frames) {
      let u = '';
      try { u = fr.url(); } catch (e) { u = ''; }
      if (/PostWriteForm|PostUpdateForm/.test(u)) {
        try { if (await fr.locator('.se-content').count()) return fr; } catch (e) { /* 아직 그리는 중 */ }
      }
    }
    try { if (await pg.locator('.se-content').count()) return pg; } catch (e) { /* 아직 그리는 중 */ }
    await sleep(500);
  }
  throw new Error('EDITOR_NOT_READY');
}

async function clickIfVisible(loc, opts = {}) {
  try {
    if (await loc.count() && await loc.first().isVisible()) {
      await loc.first().click(opts);
      return true;
    }
  } catch (e) { /* 없으면 넘어간다 */ }
  return false;
}

async function closeEditorPopups(root) {
  // 「작성 중인 글이 있습니다」는 이어 쓰지 않고 취소, 도움말 판은 닫기
  await clickIfVisible(root.locator('.se-popup-button-cancel'));
  await clickIfVisible(root.locator('.se-help-panel-close-button'));
}

async function countParts(root) {
  return {
    st: await root.locator('.se-component.se-sectionTitle').count(),
    img: await root.locator('.se-component.se-image').count(),
    og: await root.locator('.se-component.se-oglink').count(),
    oe: await root.locator('.se-component.se-oembed').count(),
    marks: await root.getByText('〔그림').count(),
  };
}

async function waitLogNo(pg, { timeoutMs = 45000 } = {}) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const urls = [];
    try { urls.push(pg.url()); } catch (e) { /* 넘어가는 중 */ }
    try { for (const fr of pg.frames()) urls.push(fr.url()); } catch (e) { /* 넘어가는 중 */ }
    for (const u of urls) {
      const m = /logNo=(\d+)/.exec(u) || /blog\.naver\.com\/[\w-]+\/(\d{9,})/.exec(u);
      if (m) return m[1];
      if (/PostView/.test(u)) {
        const m2 = /(\d{9,})/.exec(u);
        if (m2) return m2[1];
      }
    }
    await sleep(700);
  }
  return '';
}

const HELPERS = [waitStaged, findEditorRoot, clickIfVisible, closeEditorPopups, countParts, waitLogNo];

// ───────────────────────── ① 짝꿍 블로그 공개 발행 ─────────────────────────

async function blogPublishMain(D) {
  const t0 = Date.now();
  await fs.writeFile('./' + D.markerName, String(Date.now()));
  await waitStaged(D.imageFiles.map((f) => f.dstName));
  console.log('STAGED: ' + D.imageFiles.length);

  const pg = await openTab('about:blank');
  await pg.goto('https://blog.naver.com/' + D.blogId + '?Redirect=Write', { waitUntil: 'domcontentloaded' });
  const root = await findEditorRoot(pg);
  await closeEditorPopups(root);

  // 제목
  await root.locator('.se-documentTitle .se-text-paragraph').first().click();
  await pg.keyboard.insertText(D.title);

  // 본문 첫 칸
  await root.locator('.se-component.se-text .se-text-paragraph').first().click();
  const imageBySlot = {};
  for (const f of D.imageFiles) imageBySlot[f.slotIndex] = f.dstName;

  const setFormat = async (kind) => {
    await root.locator('button[data-name="text-format"]').first().click({ force: true });
    const btn = kind === 'sectionTitle'
      ? root.locator('button[class*="sectionTitle-button"]').first()
      : root.locator('button[class*="text-format-text-button"], button[class*="-text-button"]:not([class*="sectionTitle"])').first();
    await btn.click({ force: true });
  };
  const toEnd = async () => {
    await root.locator('.se-component.se-text .se-text-paragraph, .se-component.se-sectionTitle .se-text-paragraph').last().click();
    await pg.keyboard.press('End');
  };

  let headingMode = false;
  let first = true;
  for (const b of D.blocks) {
    if (b.type === 'image') {
      const name = imageBySlot[b.slotIndex];
      if (!name) throw new Error('IMAGE_SLOT_MISSING: ' + b.slotIndex);
      const before = await root.locator('.se-component.se-image').count();
      const chooser = pg.waitForEvent('filechooser', { timeout: 15000 }).catch(() => null);
      await root.locator('button[data-name="image"]').first().click({ force: true });
      const fc = await chooser;
      if (fc) await fc.setFiles('./' + name);
      else await root.locator('input[type="file"]').last().setInputFiles('./' + name);
      const until = Date.now() + 30000;
      while ((await root.locator('.se-component.se-image').count()) <= before) {
        if (Date.now() > until) throw new Error('IMAGE_UPLOAD_TIMEOUT: ' + name);
        await sleep(400);
      }
      await toEnd();
      first = false;
      continue;
    }
    if (!first) {
      await toEnd();
      await pg.keyboard.press('Enter');
    }
    first = false;
    if (b.type === 'heading') {
      await setFormat('sectionTitle');
      headingMode = true;
    } else if (headingMode) {
      await setFormat('text');
      headingMode = false;
    }
    await pg.keyboard.insertText(b.text);
  }

  const parts = await countParts(root);
  const wantSt = D.blocks.filter((b) => b.type === 'heading').length;
  const wantImg = D.imageFiles.length;
  console.log('PRE_PUBLISH: ' + JSON.stringify({ ...parts, wantSt, wantImg }));
  if (parts.st < wantSt || parts.img < wantImg || parts.marks !== 0) throw new Error('STRUCTURE_MISMATCH');

  // 발행 층: 카테고리 · 태그 · 전체공개 → 발행
  await root.locator('button[class*="publish_btn"]').first().click();
  if (D.category) {
    await clickIfVisible(root.locator('button[class*="selectbox_button"]'));
    const opt = root.locator('[class*="option_list"] label, [class*="option_list"] span, [class*="option_list"] button').filter({ hasText: D.category });
    if (!(await clickIfVisible(opt))) throw new Error('CATEGORY_NOT_FOUND: ' + D.category);
  }
  if (D.tags && D.tags.length) {
    const tagInput = root.locator('#tag-input, input[class*="tag_input"]').first();
    await tagInput.click();
    for (const t of D.tags) {
      await pg.keyboard.insertText(String(t).replace(/^#/, ''));
      await pg.keyboard.press('Enter');
    }
  }
  await clickIfVisible(root.locator('label[for="open_public"]'));
  const confirm = root.locator('button[data-testid="seOnePublishBtn"], button[class*="confirm_btn"]').first();
  await confirm.click();

  const logNo = await waitLogNo(pg);
  if (!logNo) throw new Error('PUBLISH_NOT_CONFIRMED');
  console.log('PUBLISHED_LOG_NO: ' + logNo);
  console.log('ELAPSED_MS: ' + (Date.now() - t0));
  await closeTab(pg).catch(() => {});
}

// ───────────────────────── ② PC 클립 스튜디오 19:00 공개 예약 ─────────────────────────

async function clipScheduleMain(D) {
  const t0 = Date.now();
  await fs.writeFile('./' + D.markerName, String(Date.now()));
  const sizes = {};
  if (D.mp4Size) sizes[D.mp4Name] = D.mp4Size;
  await waitStaged([D.mp4Name], { timeoutMs: 60000, sizes });
  console.log('STAGED: ' + D.mp4Name);

  const pg = await openTab('https://clipcreators.naver.com/web/upload');
  await pg.locator('input[type="file"]').first().setInputFiles('./' + D.mp4Name);

  // 드래프트 번호
  let draftId = '';
  for (let i = 0; i < 120 && !draftId; i++) {
    const m = /draft\/(\d+)/.exec(pg.url());
    if (m) draftId = m[1];
    else await sleep(500);
  }
  if (!draftId) throw new Error('DRAFT_NOT_CREATED');
  console.log('DRAFT_ID: ' + draftId);

  // 인코딩 끝날 때까지
  const encUntil = Date.now() + 60000;
  while (Date.now() < encUntil) {
    const busy = await pg.getByText(/인코딩 중|업로드 중|처리 중|변환 중/).count();
    if (!busy) break;
    await sleep(1500);
  }

  // 설명 (#content-description 실측 우선)
  const ta = pg.locator('#content-description, textarea').first();
  await ta.scrollIntoViewIfNeeded().catch(() => {});
  await ta.click();
  await pg.keyboard.press('Control+a');
  await pg.keyboard.press('Backspace');
  await pg.keyboard.insertText(D.description);

  // AI 활용 설정 켜기 (실측 aria-label 우선)
  const aiBtn = pg.locator('button[aria-label="AI 활용 설정"]').first();
  if (await aiBtn.count()) {
    await aiBtn.scrollIntoViewIfNeeded().catch(() => {});
    if ((await aiBtn.getAttribute('aria-checked')) !== 'true') await aiBtn.click();
  } else {
    const aiRow = pg.locator('li, label, div').filter({ hasText: 'AI 활용 설정' }).last();
    const aiSwitch = aiRow.locator('[role="switch"], input[type="checkbox"], button[aria-pressed]').first();
    if ((await aiSwitch.getAttribute('aria-checked')) !== 'true') await aiSwitch.click({ force: true });
  }

  // 1·2차 카테고리 (ClipDetailForm 실측 선택자 우선)
  const catBtns = pg.locator('button.ClipDetailForm_dropdown__7H_Jp');
  const pickOpt = async (t) => {
    await pg.evaluate((txt) => {
      const b = [...document.querySelectorAll('button.ClipDetailForm_dropdownOption__KunGJ')].find((x) => x.getBoundingClientRect().height > 0 && x.innerText.trim() === txt);
      if (b) b.click();
    }, t);
  };
  await catBtns.nth(0).scrollIntoViewIfNeeded().catch(() => {});
  await catBtns.nth(0).click();
  await pickOpt(D.clipCat1);
  await catBtns.nth(1).click();
  await pickOpt(D.clipCat2);

  // 블로그 콘텐츠 링크 연결 (실측 선택자)
  const blogBtn = pg.locator('button.ClipDetailForm_tagBtn__6yUvA').filter({ hasText: /^블로그$/ }).first();
  await blogBtn.scrollIntoViewIfNeeded().catch(() => {});
  await blogBtn.click();
  let cards = [];
  for (let w = 0; w < 15; w++) {
    cards = await pg.evaluate(() => [...document.querySelectorAll('button.ContentLinkPopup_cardTitleBtn__pTdPf')].map((b, i) => ({ i, t: b.innerText.trim() }))).catch(() => []);
    if (cards.length > 0) break;
    await sleep(500);
  }
  const bIdx = cards.findIndex((x) => x.t.includes(D.blogTitleNeedle));
  if (bIdx < 0) throw new Error('BLOG_LINK_NOT_FOUND: ' + JSON.stringify(cards.slice(0, 5)));
  await pg.evaluate((i) => { document.querySelectorAll('button.ContentLinkPopup_selectBtn__9PMwz')[i]?.click(); }, bIdx);
  await sleep(800);

  // 공개 예약 체크박스 + 날짜 · 시각 (실측 선택자)
  await pg.evaluate(() => { const c = document.querySelectorAll('input.ClipDetailForm_checkbox__awmac')[0]; if (c && !c.checked) c.click(); });
  await sleep(600);
  const dateBtn = pg.locator('button.ClipDetailForm_datePickerDateBtn__UtmjO').first();
  await dateBtn.scrollIntoViewIfNeeded().catch(() => {});
  await dateBtn.click();
  await sleep(600);
  let dayRect = null;
  for (let mTry = 0; mTry < 3; mTry++) {
    dayRect = await pg.evaluate((lbl) => {
      const d = document.querySelector('button.rdp-day_button[aria-label*="' + lbl + '"]');
      if (!d) return null;
      const r = d.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }, D.dateLabel);
    if (dayRect) break;
    await clickIfVisible(pg.locator('button.rdp-button_next, button[aria-label*="다음"]'));
    await sleep(400);
  }
  if (!dayRect) throw new Error('DATE_NOT_FOUND: ' + D.dateLabel);
  await pg.mouse.click(dayRect.x, dayRect.y);
  await sleep(500);
  await pg.evaluate(() => {
    const btns = [...document.querySelectorAll('button.ScheduleCalendar_button__uWJSV, [class*=ScheduleCalendar] button')].filter((b) => b.getBoundingClientRect().width > 0 && /^(저장|확인|적용)$/.test(b.innerText.trim()));
    if (btns.length) btns[btns.length - 1].click();
  });
  await sleep(500);

  const setPicker = async (label, val) => {
    const cur = await pg.evaluate((l) => document.querySelector('button.ClipDetailForm_scrollPickerBtn__B5jVr[aria-label="' + l + '"]')?.innerText.trim() || '', label);
    if (cur !== val) {
      const b = pg.locator('button.ClipDetailForm_scrollPickerBtn__B5jVr[aria-label="' + label + '"]').first();
      await b.scrollIntoViewIfNeeded().catch(() => {});
      await b.click();
      await sleep(500);
      await pg.evaluate((v) => {
        const el = [...document.querySelectorAll('li.ClipDetailForm_scrollPickerItem__120mj')].find((e) => e.innerText.trim() === v);
        if (el) el.click();
      }, val);
      await sleep(400);
    }
  };
  await setPicker('시간', D.hour);
  await setPicker('분', D.min);

  // 제출 전 검증 (실측 기준)
  const pre = await pg.evaluate((needle) => ({
    descLen: (document.querySelector('#content-description')?.value || '').length,
    cats: [...document.querySelectorAll('button.ClipDetailForm_dropdown__7H_Jp')].map((b) => b.innerText.trim()),
    aiOn: document.querySelector('button[aria-label="AI 활용 설정"]')?.getAttribute('aria-checked') === 'true',
    adOn: document.querySelector('button[aria-label="광고・협찬 설정"]')?.getAttribute('aria-checked') === 'true',
    schedChecked: !!document.querySelectorAll('input.ClipDetailForm_checkbox__awmac')[0]?.checked,
    dateText: document.querySelector('button.ClipDetailForm_datePickerDateBtn__UtmjO')?.innerText.trim() || '',
    hourText: document.querySelector('button.ClipDetailForm_scrollPickerBtn__B5jVr[aria-label="시간"]')?.innerText.trim() || '',
    minText: document.querySelector('button.ClipDetailForm_scrollPickerBtn__B5jVr[aria-label="분"]')?.innerText.trim() || '',
    hasAttachedBlog: (document.body.innerText || '').includes(needle),
    submitDis: document.querySelector('button.ClipDetailForm_submitBtn__8PUrw')?.disabled ?? null,
  }), D.blogTitleNeedle);
  console.log('PRE_SCHEDULE: ' + JSON.stringify({ draftId, ...pre }));
  if (pre.descLen < 50 || !pre.aiOn || pre.adOn || !pre.hasAttachedBlog || !pre.schedChecked || pre.dateText !== D.dateText || pre.hourText !== D.hour || pre.minText !== D.min || pre.submitDis) {
    throw new Error('PRE_SCHEDULE_FAILED: ' + JSON.stringify(pre));
  }

  const subBtn = pg.locator('button.ClipDetailForm_submitBtn__8PUrw').first();
  await subBtn.scrollIntoViewIfNeeded().catch(() => {});
  await subBtn.click();
  for (let w = 0; w < 12; w++) {
    if (/\/web\/contents/.test(await pg.evaluate(() => location.href).catch(() => ''))) break;
    await sleep(600);
  }
  await pg.goto('https://clipcreators.naver.com/web/contents', { waitUntil: 'domcontentloaded' }).catch(() => {});
  let seen = false;
  for (let i = 0; i < 20 && !seen; i++) {
    const bodyTxt = await pg.evaluate(() => (document.body.innerText || '')).catch(() => '');
    seen = bodyTxt.includes(D.dateText) && /공개 예정|공개 예약/.test(bodyTxt);
    if (!seen) await sleep(800);
  }
  if (!seen) throw new Error('SCHEDULE_NOT_LISTED');
  console.log('SCHEDULED_OK: ' + JSON.stringify({ draftId, date: D.dateText, time: D.hour + ':' + D.min }));
  console.log('ELAPSED_MS: ' + (Date.now() - t0));
  await closeTab(pg).catch(() => {});
}

// ───────────────────────── ③ 공개된 클립 공유 주소 → 블로그 상단 카드 ─────────────────────────

async function shareAndEmbedMain(D) {
  const t0 = Date.now();
  const known = new Set(D.knownShareUrls || []);
  const shareRe = /https:\/\/naver\.me\/[A-Za-z0-9]+/;

  // 1단계: 채널 그리드(.clip_impression_grid_content 실측) 맨 앞부터 클릭해 장부에 없는 새 naver.me 주소를 꺼낸다.
  const pg = await openTab('about:blank');
  const channelUrl = 'https://clip.naver.com/' + D.clipHandle;
  await pg.goto(channelUrl, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
  await sleep(4000);
  const gridCount = await pg.evaluate(() => document.querySelectorAll('.clip_impression_grid_content').length).catch(() => 0);
  console.log('GRID: ' + gridCount);

  let shareUrl = '';
  let firstNew = '';
  const limit = Math.min(gridCount, D.maxScan || 6);
  for (let idx = 0; idx < limit; idx++) {
    if (idx > 0) {
      await pg.goto(channelUrl, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
      await sleep(3500);
    }
    const clicked = await pg.evaluate((i) => {
      const items = [...document.querySelectorAll('.clip_impression_grid_content')];
      const item = items[i];
      if (!item) return false;
      const target = item.querySelector('a, button, img') || item;
      target.click();
      return true;
    }, idx).catch(() => false);
    if (!clicked) continue;
    await sleep(4000);

    const titleHit = D.titleNeedle ? await pg.evaluate((n) => (document.body?.innerText || '').includes(n), D.titleNeedle).catch(() => false) : false;
    await pg.evaluate(() => {
      window.__copiedUrl = '';
      try { if (navigator.clipboard) navigator.clipboard.writeText = async (t) => { window.__copiedUrl = String(t || ''); }; } catch {}
      const b = [...document.querySelectorAll('button, a')].find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && /^공유$/.test((e.innerText || '').trim());
      });
      if (b) b.click();
    }).catch(() => {});
    await sleep(2500);

    const found = await pg.evaluate(() => {
      const txt = (document.body?.innerText || '').replace(/\s+/g, ' ');
      const inp = document.querySelector('input[value*="naver.me"]')?.value || '';
      const raw = inp || window.__copiedUrl || txt;
      const m = raw.match(/https?:\/\/naver\.me\/[A-Za-z0-9]+/);
      return m ? m[0].replace(/^http:/, 'https:') : '';
    }).catch(() => '');
    console.log('CANDIDATE: ' + JSON.stringify({ idx, found, known: known.has(found), titleHit }));
    if (!found || known.has(found)) continue;
    if (!firstNew) firstNew = found;
    if (!D.titleNeedle || titleHit) { shareUrl = found; break; }
  }
  await closeTab(pg).catch(() => {});
  if (!shareUrl && firstNew) {
    shareUrl = firstNew;
    console.log('TITLE_MATCH: false');
  }
  if (!shareUrl) throw new Error('NO_NEW_SHARE_URL');
  console.log('SHARE_URL: ' + shareUrl);

  // 2단계: 수정 화면에서 도입부 끝 문장 뒤에 링크 카드를 붙인다(실측 about:blank 버퍼 paste 방식).
  const ed = await openTab('about:blank');
  ed.on('dialog', (d) => { d.dismiss().catch(() => {}); });
  await ed.goto('https://blog.naver.com/PostUpdateForm.naver?blogId=' + D.blogId + '&logNo=' + D.logNo, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  await sleep(5000);
  const root = await findEditorRoot(ed);
  await closeEditorPopups(root);
  const before = await countParts(root);
  console.log('BEFORE: ' + JSON.stringify(before));

  const off = await ed.evaluate(() => {
    const f = [...document.querySelectorAll('iframe')].find((x) => /Post(Write|Update)Form/i.test(x.src || ''));
    if (!f) return [0, 0];
    const r = f.getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.top)];
  }).catch(() => [0, 0]);

  let introIdx = await root.evaluate((end) => {
    const ps = [...document.querySelectorAll('.se-text-paragraph')];
    if (end) {
      const hit = ps.findIndex((el) => el.innerText.trim().endsWith(end));
      if (hit >= 0) return hit;
    }
    return ps.length > 1 ? 1 : 0;
  }, D.introEnd || '');
  await root.evaluate((i) => { const el = document.querySelectorAll('.se-text-paragraph')[i]; el && el.scrollIntoView({ block: 'center' }); }, introIdx);
  await sleep(400);
  const lines = await root.evaluate((i) => {
    const el = document.querySelectorAll('.se-text-paragraph')[i];
    const r0 = document.createRange();
    r0.selectNodeContents(el);
    return [...r0.getClientRects()].map((r) => [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]);
  }, introIdx);
  if (lines.length) {
    const last = lines[lines.length - 1];
    await ed.mouse.click(off[0] + last[2] - 2, off[1] + Math.round((last[1] + last[3]) / 2));
  }
  await sleep(800);
  await ed.keyboard.press('End');
  await sleep(600);
  await ed.keyboard.press('Enter');
  await sleep(1200);

  const buf = ed.frames().find((f) => f.url() === 'about:blank' && f !== ed.mainFrame()) || root;
  await buf.evaluate((u) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', u);
    const t = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
    t.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, shareUrl);
  await sleep(1800);
  await ed.keyboard.press('Enter');

  const cardUntil = Date.now() + 20000;
  let parts = await countParts(root);
  while (parts.og + parts.oe <= before.og + before.oe && Date.now() < cardUntil) {
    await sleep(600);
    parts = await countParts(root);
  }
  if (parts.og + parts.oe <= before.og + before.oe) throw new Error('CARD_NOT_CREATED');

  // 카드 옆에 남은 날 주소 글자 정리(카드가 지워지면 Control+z로 되돌린다)
  const rawIdx = await root.evaluate((u) => [...document.querySelectorAll('.se-text-paragraph')].findIndex((el) => el.innerText.includes(u.replace(/^https?:\/\//, ''))), shareUrl);
  if (rawIdx >= 0) {
    const wantE = parts.og + parts.oe;
    const l2 = await root.evaluate((i) => {
      const el = document.querySelectorAll('.se-text-paragraph')[i];
      const r0 = document.createRange();
      r0.selectNodeContents(el);
      return [...r0.getClientRects()].map((r) => [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]);
    }, rawIdx);
    if (l2.length) {
      const last2 = l2[l2.length - 1];
      await ed.mouse.click(off[0] + last2[2] - 2, off[1] + Math.round((last2[1] + last2[3]) / 2));
      await sleep(700);
      await ed.keyboard.press('End');
      await sleep(500);
      for (let k = 0; k < 40; k++) {
        const txt = await root.evaluate((i) => (document.querySelectorAll('.se-text-paragraph')[i] || {}).innerText || '', rawIdx);
        if (txt.trim() === '') break;
        await ed.keyboard.press('Backspace');
        await sleep(160);
        const stChk = await countParts(root);
        if (stChk.og + stChk.oe < wantE) {
          await ed.keyboard.press('Control+z');
          await sleep(800);
          break;
        }
      }
    }
  }

  parts = await countParts(root);
  const rawLeft = await root.locator('.se-component.se-text .se-text-paragraph').filter({ hasText: shareUrl }).count();
  console.log('PRE_UPDATE: ' + JSON.stringify({ ...parts, rawLeft }));
  if (parts.st < D.minSectionTitles || parts.img < D.minImages || parts.og + parts.oe < 1 || parts.marks !== 0) {
    throw new Error('STRUCTURE_MISMATCH');
  }

  await root.locator('button[class*="publish_btn"]').first().click();
  await root.locator('button[data-testid="seOnePublishBtn"], button[class*="confirm_btn"]').first().click();
  const logNo = await waitLogNo(ed);
  if (!logNo) throw new Error('UPDATE_NOT_CONFIRMED');
  console.log('EMBEDDED_OK: ' + shareUrl);
  console.log('ELAPSED_MS: ' + (Date.now() - t0));
  await closeTab(ed).catch(() => {});
}

// ───────────────────────── 조립 ─────────────────────────

function wrap(main, data, helpers = HELPERS) {
  return [
    '// SYNK 네이버 클립 자동화 — tools/네이버클립/lib/스크립트생성.js가 만든 1회용 스크립트',
    `const D = ${JSON.stringify(data)};`,
    ...helpers.map((f) => f.toString()),
    `await (${main.toString()})(D);`,
    '',
  ].join('\n');
}

function must(cond, msg) { if (!cond) throw new Error(msg); }

function buildBlogPublishScript({ blogId, title, blocks, imageFiles = [], category = '', tags = [], markerName }) {
  must(blogId && title && Array.isArray(blocks) && markerName, 'buildBlogPublishScript: blogId · title · blocks · markerName이 필요합니다');
  const slots = blocks.filter((b) => b.type === 'image').map((b) => b.slotIndex);
  for (const s of slots) must(imageFiles.some((f) => f.slotIndex === s), `buildBlogPublishScript: 〔그림${s}〕 파일이 없습니다`);
  const data = { blogId, title, blocks, imageFiles: imageFiles.map(({ slotIndex, dstName }) => ({ slotIndex, dstName })), category, tags, markerName };
  return wrap(blogPublishMain, data);
}

function buildClipScheduleScript({ mp4Name, mp4Size = 0, markerName, description, blogTitleNeedle, clipCat1, clipCat2, dateLabel, dateText, hour = '19', min = '00' }) {
  must(mp4Name && markerName && description && blogTitleNeedle && clipCat1 && clipCat2 && dateLabel && dateText,
    'buildClipScheduleScript: 필수 값이 비었습니다');
  const data = { mp4Name, mp4Size, markerName, description, blogTitleNeedle, clipCat1, clipCat2, dateLabel, dateText, hour, min };
  return wrap(clipScheduleMain, data);
}

function buildShareAndEmbedScript({ clipHandle, knownShareUrls = [], blogId, logNo, introEnd = '', minSectionTitles = 1, minImages = 0, titleNeedle = '', maxScan = 6 }) {
  must(clipHandle && blogId && logNo, 'buildShareAndEmbedScript: clipHandle · blogId · logNo가 필요합니다');
  const data = {
    clipHandle,
    knownShareUrls: [...new Set(knownShareUrls.filter(Boolean))],
    blogId,
    logNo: String(logNo),
    introEnd,
    minSectionTitles,
    minImages,
    titleNeedle,
    maxScan,
  };
  return wrap(shareAndEmbedMain, data);
}

/** 스크립트 출력에서 표식 줄 값을 꺼낸다. */
function readMarker(stdout, key) {
  const re = new RegExp(`^${key}:\\s*(.+)$`, 'm');
  const m = re.exec(String(stdout || ''));
  return m ? m[1].trim() : '';
}

module.exports = {
  buildBlogPublishScript,
  buildClipScheduleScript,
  buildShareAndEmbedScript,
  readMarker,
};
