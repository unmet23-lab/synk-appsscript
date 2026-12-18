// 메타 댓글 자동화 — Business Suite 「메시지에 댓글 달기」 화면 조작(ego nodejs 안에서 import해 쓴다, 12-15).
// 안: { D, name, keyword, message, public_reply, 포트폴리오, 페이지 }
// 끝에 JSON 한 줄을 찍는다: { ok, already, reason, D }
// 양식(12-15 읽음): 이름 input[placeholder="이름을 입력하세요"] · 채널 확인란 둘(Messenger · Instagram, 기본 체크)
//   · 키워드 combobox input[placeholder="최대 10개의 키워드를 입력하세요"](Enter로 칩) · 개인 메시지 contenteditable 첫째
//   · 댓글 답글 contenteditable 둘째(기본 「메시지 보내드렸습니다!」) · 「변경 사항 저장」(채우기 전 aria-disabled=true)
/* global taskSpace */

const 줄이기 = (s) => String(s || '').replace(/​/g, '').replace(/\s+/g, ' ').trim();

/** 키워드 칸(data-ctm="kw")에 칩을 친다. 계정 낱말 줄은 메타가 대소문자를 가려서 낱말의 꼴 여럿(keywords)을, 캠페인 줄(D)은 keyword 하나 그대로를 친다. 친 목록을 돌려준다. */
export async function 키워드칩치기(page, 안) {
  const 키워드들 = Array.isArray(안.keywords) && 안.keywords.length ? 안.keywords : [안.keyword];
  for (const k of 키워드들) {
    await page.click('loc=css:input[data-ctm="kw"]', { label: 'focus keyword box' });
    await page.keyboard.type(k);
    // 제안 목록이 뜨기 전에 Enter를 치면 칩이 안 생긴다(12-15 D0010 「PDF」) — 제안이 뜨기를 잠깐 기다린다
    await page.waitForTimeout(2000);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1500);
  }
  return 키워드들;
}

async function 글쓰기(page, 표, 글) {
  await page.click(`loc=css:[data-ctm="${표}"]`, { label: `focus ${표} box` });
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  const 줄들 = String(글).split('\n');
  for (let i = 0; i < 줄들.length; i++) {
    if (줄들[i]) await page.keyboard.type(줄들[i]);
    if (i < 줄들.length - 1) await page.keyboard.press('Shift+Enter');
  }
  await page.waitForTimeout(600);
  const 지금 = await page.evaluate((t) => document.querySelector(`[data-ctm="${t}"]`)?.innerText || '', 표);
  return 줄이기(지금) === 줄이기(글);
}

export async function 걸기(안) {
  const 끝 = (o) => console.log(JSON.stringify({ D: 안.D, ...o }));
  // 예약 회차가 시간 한도로 끊기면 finish 전에 공간이 남는다 — 남은 공간은 profileId 없이 다시 잡는다(profileId는 새로 만들 때만 받는다)
  let task;
  try { task = await taskSpace('메타 댓글 자동화', { profileId: 'Profile 7' }); } catch (e) {
    if (!/already exists/.test(String(e && e.message))) throw e;
    task = await taskSpace('메타 댓글 자동화');
  }
  const page = task.page('p1');
  const 목록 = `https://business.facebook.com/latest/inbox/automated_responses?business_id=${안.포트폴리오}&asset_id=${안.페이지}`;
  // 목록은 머리(「내 자동화」)가 먼저 뜨고 줄이 늦게 찬다 — 머리가 뜬 뒤 두 번 연달아 같은 글이 읽힐 때까지 기다린다(중복 생성 막기)
  const 목록읽기 = async () => {
    await page.goto(목록, { timeout: 60000 });
    let 앞 = '';
    for (let i = 0; i < 15; i++) {
      await page.waitForTimeout(3000);
      const 지금 = String(await page.evaluate(() => document.body.innerText));
      if (/내 자동화/.test(지금) && 지금 === 앞) return 지금;
      앞 = 지금;
    }
    return 앞;
  };
  try {
    const 처음 = await 목록읽기();
    if (!/내 자동화/.test(처음)) return 끝({ ok: false, reason: '자동화 목록 화면이 열리지 않았다(로그인 · 연결 확인)' });
    if (처음.includes(안.name)) return 끝({ ok: true, already: true });

    await page.goto(`${목록}&automation_template=comment_to_inbox_v2`, { timeout: 60000 });
    // 양식은 늦게 뜰 때가 있다(12-15 D0010: 9초 뒤 글칸 0개) — 글칸 둘과 키워드 칸이 보일 때까지 최대 45초 기다린다
    for (let i = 0; i < 15; i++) {
      await page.waitForTimeout(3000);
      const 됨 = await page.evaluate(() => [...document.querySelectorAll('[role="textbox"][contenteditable="true"]')].filter((e) => e.getBoundingClientRect().width > 0).length >= 2
        && !!document.querySelector('input[placeholder="최대 10개의 키워드를 입력하세요"]'));
      if (됨) break;
    }
    const 칸 = await page.evaluate(() => {
      const t = [...document.querySelectorAll('[role="textbox"][contenteditable="true"]')].filter((e) => e.getBoundingClientRect().width > 0);
      if (t[0]) t[0].setAttribute('data-ctm', 'msg');
      if (t[1]) t[1].setAttribute('data-ctm', 'reply');
      // 키워드 칸은 첫 칩이 생기면 안내 글(placeholder)이 사라진다 — 둘째 칩부터는 표식으로 찾는다
      document.querySelector('input[placeholder="최대 10개의 키워드를 입력하세요"]')?.setAttribute('data-ctm', 'kw');
      const 채널 = [...document.querySelectorAll('input[type="checkbox"]')].filter((e) => e.getAttribute('role') !== 'switch');
      return { 글칸: t.length, 채널: 채널.map((e) => e.checked), 이름: Boolean(document.querySelector('input[placeholder="이름을 입력하세요"]')), 키워드: Boolean(document.querySelector('input[placeholder="최대 10개의 키워드를 입력하세요"]')) };
    });
    if (칸.글칸 < 2 || !칸.이름 || !칸.키워드) return 끝({ ok: false, reason: `양식이 예상과 다르다 ${JSON.stringify(칸)}` });
    if (!칸.채널.length || 칸.채널.some((c) => !c)) return 끝({ ok: false, reason: `채널 확인란이 예상과 다르다 ${JSON.stringify(칸.채널)}` });

    // 키워드를 Enter로 칩으로 만든다. 칩이 생기면 칸의 안내 글이 사라지고, 이름 칸이 비어 있으면 메타가 키워드로 채운다(12-15 확인) — 이름은 그 뒤에 넣는다
    const 키워드들 = await 키워드칩치기(page, 안);
    const 칩 = await page.evaluate((ks) => {
      const box = document.querySelector('input[data-ctm="kw"]');
      let p = box; for (let i = 0; i < 6 && p; i++) p = p.parentElement;
      const 글 = p ? p.innerText.replace(/​/g, '').split(/\s+/).filter(Boolean) : [];
      // 지문에 든 꼴만 칩이어야 한다 — 빠진 칩도, 원고에 없는 칩도 멈춘다(12-18 아스트라 GA1)
      return { 남은글: box ? box.value : null, 빠진칩: ks.filter((k) => !글.includes(k)), 남는칩: 글.filter((k) => !ks.includes(k)) };
    }, 키워드들);
    if (칩.빠진칩.length || 칩.남는칩.length || 칩.남은글 !== '') return 끝({ ok: false, reason: `키워드 칩이 원고와 다르다 ${JSON.stringify(칩)}` });
    await page.fill('loc=css:input[placeholder="이름을 입력하세요"]', 안.name);
    await page.waitForTimeout(500);
    const 이름 = await page.evaluate(() => document.querySelector('input[placeholder="이름을 입력하세요"]')?.value);
    if (이름 !== 안.name) return 끝({ ok: false, reason: `이름 칸이 원고와 다르다(${String(이름).slice(0, 40)})` });

    if (!(await 글쓰기(page, 'msg', 안.message))) return 끝({ ok: false, reason: '개인 메시지 칸의 글이 원고와 다르다' });
    if (!(await 글쓰기(page, 'reply', 안.public_reply))) return 끝({ ok: false, reason: '댓글 답글 칸의 글이 원고와 다르다' });

    const 저장됨 = await page.evaluate(() => [...document.querySelectorAll('[role="button"], button')].find((b) => /^변경 사항 저장$/.test((b.innerText || '').trim()))?.getAttribute('aria-disabled'));
    if (저장됨 === 'true') return 끝({ ok: false, reason: '「변경 사항 저장」이 아직 눌리지 않는다(빠진 칸)' });
    // 화면 시험(저장안함) — 다 채운 양식을 「취소」로 닫고 아무것도 만들지 않는다
    if (안.저장안함) {
      if (안.찍기) await page.screenshot({ path: 안.찍기 }).catch(() => {});
      await page.click('text="취소"', { label: 'cancel test automation form' }).catch(() => {});
      return 끝({ ok: true, dry: true });
    }
    await page.click('text="변경 사항 저장"', { label: 'save comment to message automation' });
    await page.waitForTimeout(8000);
    const 저장뒤 = String(await page.evaluate(() => [...document.querySelectorAll('[role="alert"], [role="dialog"]')].map((d) => d.innerText).join(' | '))).replace(/\s+/g, ' ');
    if (안.찍기) await page.screenshot({ path: 안.찍기 }).catch(() => {});

    const 뒤 = await 목록읽기();
    if (!뒤.includes(안.name)) return 끝({ ok: false, reason: `저장 뒤 자동화 목록에 이름이 보이지 않는다${저장뒤 ? ` — ${저장뒤.slice(0, 120)}` : ''}` });
    return 끝({ ok: true });
  } catch (e) {
    return 끝({ ok: false, reason: String(e && e.message || e).slice(0, 200) });
  } finally {
    await task.finish({ keep: [] }).catch(() => {});
  }
}
