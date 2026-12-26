// 휴대폰에서 PULSE 손님 방을 손가락으로 걷는 순서. 손(아이폰, 안드로이드, 이 PC)은 hand가 맡고 여기서는 무엇을 누르고 무엇을 볼지만 정한다
import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
export function makeBrain({ out, base }) {
  mkdirSync(out, { recursive: true }); let last = null, want = new Map(), cmds = [], key = ''; const lines = [], t0 = Date.now(), bad = new Set(); let press = null, clicked = 0, cut = 0;
  const say = (text) => { const line = `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} ${text}`; lines.push(line); console.log(line); appendFileSync(join(out, 'log.txt'), line + '\n'); };
  const take = (state) => {
    if (last && state.wall < last.wall) return { want: [...want.keys()], cmd: [] }; last = { ...state, got: Date.now() };
    for (const e of state.errs || []) if (!bad.has(e)) { bad.add(e); say('쪽 오류 ' + e); }
    for (const t of state.taps || []) { const [, n, x, y] = t.split(' '); if (n === 'pointerdown') press = { x: +x, y: +y, got: Date.now() }; if (n === 'click') clicked = Date.now(); if (n === 'pointercancel') cut = Date.now(); } if (state.hitY !== undefined) press = { x: state.hitX, y: state.hitY, got: Date.now() };
    const { wall, up, seq, at, taps, video, ...rest } = state, now = JSON.stringify([rest, (video || []).map(({ t, r, ...v }) => v)]); if (now !== key || taps?.length) { key = now; appendFileSync(join(out, 'page.log'), JSON.stringify({ at: ((Date.now() - t0) / 1000).toFixed(1), 늦음: Date.now() - wall, ...rest, video, spots: at, taps }) + '\n'); }
    return { want: [...want.keys()], cmd: cmds.splice(0) };
  };
  const rest = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (ok, ms = 20000) => { const end = Date.now() + ms; for (;;) { let v; try { v = last && ok(last); } catch { v = false; } if (v) return v; if (Date.now() > end) return false; await rest(120); } };
  const fresh = async (ms = 20000) => { const from = Date.now(); return until((s) => s.got > from + 60 && s.wall > from - 400, ms); };
  const spot = async (sel, ms = 20000, { still = true, off = false } = {}) => { want.set(sel, 1); let prev = null, same = 0; const hit = await until((s) => { const p = s.at?.[sel]; if (!p || (p.off && !off)) { prev = null; same = 0; return false; } if (s.seq === prev?.seq) return false; same = prev && Math.abs(prev.x - p.x) < 2 && Math.abs(prev.y - p.y) < 2 ? same + 1 : 0; prev = { ...p, seq: s.seq }; return (!still || same >= 1) && p; }, ms); return hit || null; };
  return { net: { cut: false }, code: () => '', say, take, rest, until, fresh, spot, lines, state: () => last, down: () => press, click: () => clicked, cut: () => cut, push: (c) => cmds.push(c), want: (...l) => l.forEach((s) => want.set(s, 1)), drop: () => { want = new Map(); }, base,
    judge: (what, ok, more = '') => { say(`${ok ? '통과' : '실패'} ${what}${more ? ' · ' + more : ''}`); return !!ok; },
    finish: () => { const pass = lines.filter((l) => / 통과 /.test(l)).length, fail = lines.filter((l) => / 실패 /.test(l)).length; say(`끝 통과 ${pass} 실패 ${fail}`); writeFileSync(join(out, 'result.json'), JSON.stringify({ pass, fail, bad: [...bad], lines }, null, 1)); return fail; } };
}
const film = (s) => s?.video?.find((v) => v.on && v.w && v.d) || s?.video?.find((v) => v.on), brief = (v) => v ? `${v.p ? '멈춤' : '도는 중'} ${v.m ? '소리 없음' : '소리 켬'} ${v.t}/${v.d}초 ${v.w}x${v.h}${v.full ? ' 전체 화면으로 빠짐' : ''}${v.bad ? ' 오류 ' + v.bad : ''}` : '영상 없음';
const fits = (s) => `창 ${s.size.join('x')} 보이는 창 ${s.vv.slice(0, 2).join('x')} 쪽 ${s.page.join(' ')}`;
export async function walk(b, hand, rooms) {
  const { say, rest, until, fresh, spot, state, push, judge } = b, only = (process.env.FLOWS || '첫화면,짚기,확정,선물,제작').split(',');
  const touch = (x, y) => hand.tap(x, y - (state().vv?.[2] || 0)), film0 = async (name) => (hand.rec ? hand.rec(name) : async () => {});
  const tap = async (sel, name = sel, ms = 20000, sec = 0) => { const p = await spot(sel, ms); if (!p) { say(`실패 누를 자리가 없음 ${name} (${sel})`); await hand.shot('miss-' + name.replace(/\W+/g, '-').slice(0, 20)); return null; } if (!p.hit) say(`실패 ${name}이 다른 것에 덮임 · ${p.by} · ${JSON.stringify(p)}`); const from = Date.now(); if (sec && hand.press) await hand.press(p.x, p.y - (state().vv?.[2] || 0), sec); else await touch(p.x, p.y); say(`누름 ${name} 「${p.text}」 ${p.x},${p.y}${sec ? ` ${sec}초 동안` : ''}`);
    // 손길이 도중에 끊겼으면(눌림이 오지 않고 pointercancel만 왔으면) 손님처럼 한 번 더 누르고, 그랬다는 것을 적는다
    await until(() => b.click() > from || b.cut() > from, 2500); if (b.cut() > from && !(await until(() => b.click() > from, 1500))) { const again = await spot(sel, 4000); say(`손길이 끊겨 한 번 더 누름 ${name}`); if (again) await touch(again.x, again.y); } return p; };
  const go = async (path) => { b.drop(); await hand.go(path); const ok = await until((s) => s.ready && s.up < 60000 && s.got > Date.now() - 1500 && (path.includes('/__go/') ? /\/pulse-app\//.test(s.url) : true), 60000); await rest(1200); return ok; };
  const footer = async (sel, name) => { const p = await spot(sel), s = state(); return judge(`${name}가 화면 안에 다 보인다`, p && p.t >= 0 && p.t + p.h <= s.size[1] + 1 && p.l >= -1 && p.l + p.w <= s.size[0] + 1, p ? `「${p.text}」 ${p.t}~${p.t + p.h} / ${fits(s)}` : '자리 없음'); };
  // 자판이 올라온 뒤 그 자리가 자판 위에 다 보이는가
  const above = async (name, sel) => { b.want(sel); await fresh(); await fresh(); const s = state(), p = s.at[sel], low = s.vv[2] + s.vv[1]; return judge(`자판 위로 ${name}이 보인다`, p && p.t + p.h <= low + 2 && p.t >= s.vv[2] - 2, p ? `${p.t}~${p.t + p.h} 보이는 창 ${s.vv[2]}~${low} (창 ${s.size[1]})` : '자리 없음'); };
  if (only.includes('첫화면')) {
    say('— 첫 화면'); await go('/__go/new'); await hand.shot('a1-home'); let s = state(); judge('첫 화면이 열린다', s?.ready && /sx-home|is-book/.test(s.html + ' ') || s?.ready, `${s?.title} · ${fits(s)} · 안전한 주소 ${s.secure} 공유 ${s.share}`); judge('옆으로 넘치지 않는다', s.page[0] <= s.size[0] + 1, String(s.page[0])); say('영상 ' + (s.video.map(brief).join(' / ') || '없음'));
    for (let i = 1; i <= 3; i++) { await hand.drag(s.size[0] / 2, s.size[1] * .8, s.size[0] / 2, s.size[1] * .2); await rest(1300); await hand.shot('a2-home-' + i); }
    await fresh(); say('밀어 내린 뒤 영상 ' + (state().video.map(brief).join(' / ') || '없음'));
  }
  if (only.includes('짚기')) {
    say('— 영상이 온 방: 보고 고칠 곳 짚기'); let stop = await film0('r1-room'); await go('/__go/0'); await rest(3500); await hand.shot('b1-room'); let s = state(); judge('방이 선다', /도착/.test(s.title), `${s.title} · ${fits(s)} · ${s.gate}`); judge('방이 밀리지 않고 한 화면이다', s.page[1] <= s.page[2] + 2, s.page.join(' ')); await footer('[data-gate-open]', '영상 보기 단추');
    await tap('[data-gate-open]', '영상 보기'); judge('영상이 커지며 상영이 열린다', await until((s) => s.show === 'play' || s.show === 'wait', 25000), state().show); await until((s) => film(s)?.t > 1, 20000); await rest(1500); await fresh(); s = state(); await hand.shot('b2-show'); judge('영상이 앱 안에서 돈다', film(s) && !film(s).p && !film(s).full && film(s).t > .5, brief(film(s))); judge('소리가 켜진 채 돈다', film(s) && !film(s).m, brief(film(s))); say('소리 안내 ' + (s.say || '없음') + ' ' + (s.why || '')); await stop();
    const seat = [s.size[0] * .5, s.size[1] * .42]; await touch(...seat); await rest(1500); await fresh(); judge('화면을 누르면 멈춘다', film(state())?.p === 1, brief(film(state()))); await hand.shot('b3-pause'); await touch(...seat); await rest(1500); await fresh(); judge('다시 누르면 이어진다', film(state())?.p === 0, brief(film(state())));
    if (await tap('.sx-show-aside', '이 장면 고치기')) {
      await rest(1500); const area = await spot('[data-show-seat]'); await hand.shot('b4-mark'); if (area) { await touch(area.l + area.w * .6, area.t + area.h * .45); say('그림을 짚음'); } await rest(1200); await hand.shot('b5-pointed'); judge('짚으면 어디인지 묻는다', await spot('[data-mark-part]', 12000));
      await tap('[data-mark-part]', '무엇을'); await rest(900); await tap('[data-mark-how]', '어떻게'); await rest(1600); await hand.shot('b6-marked');
      // 직접 적기: 자판이 올라와도 적는 칸과 보내는 단추가 가려지지 않는다
      if (area) { await touch(area.l + area.w * .3, area.t + area.h * .3); await rest(1200); }
      if (await tap('[data-mark-do=write]', '직접 적기', 8000)) { await rest(2200); await hand.shot('b7-keyboard'); await fresh(); s = state(); say(`자판이 올라온 뒤 ${fits(s)} 초점 ${s.focus} 상영 ${s.show}`); await hand.type('a little brighter here'); await rest(1500); await hand.shot('b8-typed'); b.want('[data-mark-form] textarea, [data-mark-form] input', '[data-mark-form] button[type=submit], [data-mark-form] [data-mark-send]'); await fresh(); await fresh(); s = state(); for (const [n, sel] of [['적는 칸', '[data-mark-form] textarea, [data-mark-form] input'], ['남기기 단추', '[data-mark-form] button[type=submit], [data-mark-form] [data-mark-send]']]) { const p = s.at[sel], low = s.vv[2] + s.vv[1]; judge(`자판 위로 ${n}이 보인다`, p && p.t + p.h <= low + 2 && p.t >= s.vv[2] - 2, p ? `${p.t}~${p.t + p.h} 보이는 아래 끝 ${low}` : '자리 없음'); }
        await tap('[data-mark-form] button[type=submit], [data-mark-form] [data-mark-send]', '남기기', 8000); await rest(1800); await hand.shot('b9-left'); }
      if (await tap('[data-mark-send]', '보내기로', 12000)) { await rest(1500); await hand.shot('b10-send'); await tap('[data-mark-go]', '보내기'); judge('보낸 뒤 방이 고치는 중으로 바뀐다', await until((s) => !s.show && !/도착/.test(s.title) && s.title, 25000), state().title); await rest(1500); await hand.shot('b11-after'); }
    }
  }
  if (only.includes('확정')) {
    say('— 영상이 온 방: 밀어서 확정'); let stop = await film0('r2-door'); await go('/__go/1'); await rest(3500); const hold = await spot('[data-gate-hand]', 9000, { off: true }); if (hold) { await hand.drag(hold.x, hold.y, Math.max(12, hold.x - state().size[0] * .55), hold.y); say(`문 손잡이를 끎 ${hold.x},${hold.y}`); await rest(2500); await hand.shot('c1-door'); }
    if (!(await until((s) => s.show, 6000))) { say('손잡이로는 안 열려 단추로 연다'); await tap('[data-gate-open]', '영상 보기'); } else judge('문을 손으로 당기면 상영이 열린다', true);
    judge('상영이 열린다', await until((s) => film(s)?.t > .5, 25000), brief(film(state()))); await rest(1500); await hand.shot('c2-show'); await stop(); push({ seek: 1.2 }); judge('다 보면 어떠셨는지 묻는다', await spot('.sx-go[data-show-answer=approve]', 25000)); await rest(900); await hand.shot('c3-ask');
    // 다른 앱에 다녀와도 그대로다
    await hand.away(6); await rest(2500); await fresh(); await hand.shot('c4-back'); judge('다른 앱에 다녀와도 물음이 그대로다', !!(await spot('.sx-go[data-show-answer=approve]', 9000)), state().show);
    await tap('.sx-go[data-show-answer=approve]', '이대로 좋아요'); await rest(1600); await hand.shot('c5-slide'); const knob = await spot('[data-decide-knob]'), track = await spot('[data-decide-track]');
    if (knob && track) { await hand.drag(knob.x, knob.y, track.l + track.w * .45, knob.y); await rest(1300); await fresh(); judge('반만 밀면 확정되지 않는다', !!(await spot('[data-decide-knob]', 5000)) && !/마쳤/.test(state().title), state().title); const again = await spot('[data-decide-knob]'); await hand.shot('c6-half'); stop = await film0('r3-slide'); await hand.drag(again.x, again.y, track.l + track.w - 4, again.y, { slow: true }); say('끝까지 밂'); judge('밀면 확정된다', await until((s) => !s.show && /확정|만들|마쳤|완성/.test(s.title), 25000), `${state().title} · ${state().show} · ${state().why}`); await rest(2500); await hand.shot('c7-approved'); await stop(); }
  }
  // 천천히 누르는 손: 닿아 있는 시간을 늘려 가며 눌림이 오는지 본다. 빈 쪽의 단추와 견줘 앱 탓인지 브라우저 탓인지 가른다
  if (only.includes('길게')) {
    const hold = async (sel, name, sec) => { const p = await spot(sel, 15000); if (!p) return say(`실패 누를 자리가 없음 ${name}`); const from = Date.now(); await hand.press(p.x, p.y - (state().vv?.[2] || 0), sec); await until(() => b.click() > from || b.cut() > from, 2500); await rest(700); const ok = b.click() > from; say(`${ok ? '통과' : '실패'} ${name} ${sec}초 누름${b.cut() > from ? ' · 손길이 끊김' : ''}`); return ok; };
    say('— 길게 누르기: 빈 쪽'); b.drop(); await hand.go('/__press'); await until((s) => s.url === '/__press' && s.got > Date.now() - 1500, 60000); await rest(1500);
    for (const [sel, name] of [['#a', '밋밋한 단추'], ['#b', '우리 단추 꼴'], ['#c', '누르면 줄어드는 단추']]) for (const sec of [.15, .3, .6]) await hold(sel, name, sec);
    say('— 길게 누르기: 방'); await go('/__go/3'); await rest(2500); for (const sec of [.25, .05, .15, .4, .7]) await hold('.sx-head-title', '방의 단추', sec);
    await go('/__go/3'); await rest(2500); for (const sec of [.2, .5]) await hold('.sx-head-title', '다시 연 방의 첫 누름', sec);
  }
  if (only.includes('선물')) {
    say('— 완성본을 받는 날'); await go('/__go/2'); await rest(3500); await hand.shot('d1-room'); let s = state(); say(`${s.title} · ${fits(s)}`); await footer('[data-gate-keep]', '저장 단추'); await tap('[data-gate-keep]', '저장', 20000, .25); await rest(6000); await hand.shot('d2-saving'); if (hand.keep) say('저장 결과 ' + await hand.keep()); await rest(2500); await fresh(); await hand.shot('d3-saved'); say(`저장 뒤 ${state().title} · ${state().notice}`);
    const open = await spot('[data-gate-open]', 25000); if (judge('저장하면 선물 문이 선다', !!open, open?.text)) { await rest(1200); await hand.shot('d4-gift-door'); const stop = await film0('r4-gift'); const g = await spot('[data-gate-hand]', 6000, { off: true }); if (g) { await hand.drag(g.x, g.y, Math.max(12, g.x - state().size[0] * .55), g.y); say('선물 문을 끎'); await rest(4500); } if (await spot('[data-gate-open]', 2500)) { say('손잡이로는 안 열려 단추로 연다'); await tap('[data-gate-open]', '선물 열기'); await rest(5200); } else judge('선물 문도 손으로 열린다', true);
      await hand.shot('d5-open'); await fresh(); say('조각 ' + state().pieces + ' · ' + state().video.map(brief).join(' / ')); s = state(); let sheet = 0; for (let i = 1; i <= 12; i++) { await hand.drag(s.size[0] * .78, s.size[1] * .5, s.size[0] * .22, s.size[1] * .5); await rest(2200); await fresh(); const now = state().lead + ' ' + state().cut; say(`옆으로 민 뒤 ${i} · ${now} · ${state().pieces} · ${state().video.map(brief).join(' / ')}`); await hand.shot('d6-piece-' + i);
        // 캐릭터 시트는 한 장이 통째로 보여야 한다: 문 안에서 한 번, 눌러서 크게 한 번, 크게 본 채 다음 장으로 한 번
        if (!sheet && /is-page/.test(state().pieces)) { sheet = 1; judge('캐릭터 시트가 선물 문에 선다', true, now); await touch(s.size[0] * .5, s.size[1] * .5); await rest(2800); await fresh(); judge('시트를 누르면 크게 열린다', !!state().show, state().show); await hand.shot('d6-sheet-big'); await hand.drag(s.size[0] * .78, s.size[1] * .4, s.size[0] * .22, s.size[1] * .4); await rest(2200); await hand.shot('d6-sheet-next'); if (await spot('[data-show-close]', 5000)) { await tap('[data-show-close]', '시트 닫기', 6000); await rest(1800); } await hand.shot('d6-sheet-after'); } }
      if (!sheet) judge('캐릭터 시트가 선물 문에 선다', false, '넘겨 봐도 없음'); await stop();
      await touch(s.size[0] * .5, s.size[1] * .5); await rest(2600); await fresh(); say(`문 안을 누름 · 상영 ${state().show} · ${state().video.map(brief).join(' / ')}`); await hand.shot('d7-look'); if (state().show) { await tap('[data-show-close]', '닫기', 6000); await rest(1500); }
      if (await tap('[data-action="confirm-delivery"]', '잘 받았어요')) { await rest(1500); await hand.shot('d8-confirm'); await tap('#app-dialog button[type=submit]', '네, 잘 받았어요'); await rest(2500); await hand.shot('d9-review'); judge('받았다고 하면 후기를 여쭌다', /어떠/.test(state().dialog), state().dialog); const text = '#app-dialog textarea[name=helpfulPoint]'; if (await tap(text, '후기 적는 칸', 8000)) { await rest(2200); await hand.shot('d9b-review-keys'); await above('후기 적는 칸', text); await hand.type('the glass sounded cold'); await rest(1500); await hand.shot('d9c-review-typed'); await above('후기 적는 칸', text); say(`자판이 올라온 후기 ${fits(state())}`); const send = await spot('#app-dialog button[type=submit]', 6000); say('후기 보내기 단추 ' + JSON.stringify(send)); } await tap('#app-dialog [data-action="close-dialog"]', '후기 닫기', 8000); await rest(1500); await hand.shot('d10-done'); say('끝난 방 ' + state().title); } }
  }
  if (only.includes('수령')) { say('— 이름이 긴 파일 다섯 개를 받는 창'); await go('/__go/4'); await rest(3000); await hand.shot('g1-room'); await tap('[data-room-go="review"]', '모든 파일 보기'); await rest(2600); await hand.shot('g1b-files'); push({ into: '[data-action="confirm-delivery"]' }); await rest(1300); await hand.shot('g1c-files-end'); if (await tap('[data-action="confirm-delivery"]', '잘 받았어요')) { await rest(1800); await hand.shot('g2-receipt'); await footer('#app-dialog button[type=submit]', '네, 잘 받았어요 단추'); await footer('#app-dialog .button-row [data-action="close-dialog"]', '다시 살펴보기 단추'); await tap('#app-dialog .button-row [data-action="close-dialog"]', '다시 살펴보기', 6000); await rest(1200); judge('다시 살펴보기를 누르면 닫힌다', !state().dialog, state().dialog); } }
  if (only.includes('막힘')) {
    say('— 신호가 끊긴 채 다시 열기'); await go('/__go/3'); await rest(2500); const name = state().title; b.net.cut = true; b.drop(); await hand.go('/__go/3'); const held = await spot('.loading.is-held [data-action=retry]', 60000); await rest(800); await hand.shot('h1-held'); judge('끊긴 채 열면 첫 화면 대신 하늘에서 기다린다', !!held && !/is-book/.test(state().html), `${state().title} · ${held?.text || '단추 없음'}`); await footer('.loading.is-held [data-action=retry]', '다시 불러오기 단추'); await footer('.loading.is-held [data-action=room-home]', '처음으로 단추');
    const from = Date.now(); b.net.cut = false; judge('신호가 돌아오면 누르지 않아도 방이 열린다', await until((s) => s.ready && s.title === name, 70000), `${((Date.now() - from) / 1000).toFixed(1)}초 · ${state().title}`); await rest(1500); await hand.shot('h2-back');
    b.net.cut = true; b.drop(); await hand.go('/__go/3'); await spot('.loading.is-held [data-action=retry]', 60000); push({ reload: 1 }); await rest(3000); const again = await spot('.loading.is-held [data-action=retry]', 60000); judge('기다리다 새로 고쳐도 하늘에서 기다린다', !!again, state().title); b.net.cut = false; await tap('.loading.is-held [data-action=retry]', '다시 불러오기'); judge('다시 불러오기를 누르면 방이 열린다', await until((s) => s.ready && s.title === name, 25000), state().title); await rest(1200); await hand.shot('h3-tapped');
  }
  // 사파리의 진짜 「뒤로」 단추. 쪽 안에서 부르는 history.back()은 아이폰이 기록을 건너뛰는 규칙을 타지 않아 견줄 수 없다
  const PLACES = ['.sent', '[data-stopread]', '[data-name]', '[data-ask]', '[data-send]', '#door-url'], place = () => { const s = state(); if (!/^\/pulse-app\//.test(s.url)) return '앱 밖'; const on = PLACES.find((p) => s.at?.[p]); return { '.sent': '접수증', '[data-stopread]': '읽는 중', '[data-name]': '이름 적기', '[data-ask]': '주소 묻기', '[data-send]': '초안', '#door-url': '첫 화면' }[on] || (/sx-room|has-room/.test(s.html) && s.title ? '방' : '모름'); };
  const back = async (name) => { push({ blur: 1 }); await rest(1300); const got = hand.backKey ? await hand.backKey() : await hand.pick(['뒤로', 'Back', 'BackButton'], 8); if (!got?.picked) { say('실패 뒤로 단추를 못 찾음'); if (hand.tree) await hand.tree(); return '못 누름'; } await rest(2600); b.want(...PLACES); await fresh(); await fresh(); await hand.shot(name); const at = place(); say(`뒤로 → ${at} ${state().notice}`); return at; };
  // 메일 칸에서 코드를 받아 방을 여는 걸음. 메일의 단추로 온 때와 첫 화면의 「내 광고 방」을 누른 때가 함께 쓴다
  const mail = '[data-entry-mail] input[name=email]', code = '[data-entry-mail] input[name=code]', send = '[data-entry-mail] button[type=submit]';
  const byCode = async (n) => { await hand.type('sky@pulse-synthetic.test'); await rest(1200); await above('메일 칸', mail); await above('코드 받기 단추', send); await hand.shot(n + '3-typed'); await tap(send, '코드 받기'); const box = await spot(code, 20000); judge('코드 칸이 나온다', !!box); await until(() => b.code(), 15000); await rest(1500); await hand.shot(n + '4-code'); say(`코드 칸의 초점 ${state().focus} ${fits(state())}`); if (!/INPUT/.test(state().focus)) await tap(code, '코드 칸'); await rest(1200); await above('코드 칸', code); await hand.type(b.code()); await rest(1200); await above('열기 단추', send); await hand.shot(n + '5-code-typed'); await tap(send, '열기');
    const pick = await spot('[data-action="mail-pick"]', 20000); if (pick) { await rest(800); await hand.shot(n + '6-pick'); await tap('[data-action="mail-pick"]', '고른 의뢰'); } judge('메일 코드로 방이 열린다', await until((s) => s.ready && /sx-room|has-room/.test(s.html) && s.title, 30000), state().title); await rest(2000); await hand.shot(n + '7-room'); };
  if (only.includes('메일')) {
    say('— 메일의 단추로 여는 길'); await go('/__go/new'); push({ clear: 1 }); await rest(900); await go('/pulse-app/?open=mail'); await rest(1500); await hand.shot('i1-mail');
    if (await tap(mail, '메일 칸')) { await rest(2200); await hand.shot('i2-keys'); await above('메일 칸', mail); await byCode('i'); }
  }
  if (only.includes('방열기')) {
    say('— 첫 화면의 「내 광고 방」을 눌러 여는 길'); await go('/__go/new'); push({ clear: 1 }); await rest(900); await go('/pulse-app/'); await rest(1500);
    if (await tap('[data-entry="open"]', '내 광고 방')) { await rest(2600); await hand.shot('j1-door'); await fresh(); say(`누른 뒤의 초점 ${state().focus} ${fits(state())}`); await above('메일 칸', mail); await above('코드 받기 단추', send); await byCode('j'); }
  }
  if (only.includes('의뢰서')) {
    say('— 의뢰서를 처음부터 보내기까지'); await go('/__go/new'); push({ clear: 1 }); await rest(900); await go('/pulse-app/'); await rest(1500);
    if (await tap('#door-url', '주소 칸')) { await rest(2400); await hand.shot('k1-url'); await above('주소 칸', '#door-url'); await above('초안 보기 단추', '[data-entry-start] button[type=submit]'); push({ blur: 1 }); await rest(1600); }
    if (await tap('[data-entry="start-nourl"]', '주소가 없나요')) {
      await spot('#pq-pn', 20000); await rest(2400); await hand.shot('k2-name'); await fresh(); say(`이름 칸의 초점 ${state().focus} ${fits(state())}`); if (!/INPUT/.test(state().focus)) { await tap('#pq-pn', '제품 이름 칸'); await rest(2000); } await above('제품 이름 칸', '#pq-pn'); await hand.type('Ondo candle'); await rest(900); push({ blur: 1 }); await rest(1600);
      push({ into: 'form[data-name] button[type=submit]' }); await rest(1200); if (await tap('form[data-name] button[type=submit]', '초안 만들기')) {
        judge('초안이 선다', !!(await spot('[data-send]', 60000)), state().title); await rest(3000); await hand.shot('k3-draft');
        if (await tap('[data-send]', '보내기')) {
          await rest(2600); await hand.shot('k4-sheet'); await fresh(); judge('보내는 창이 열릴 때 자판이 덮지 않는다', state().vv[1] > state().size[1] - 120, `${state().focus} · ${fits(state())}`);
          push({ into: '#pq-nm' }); await rest(1000); if (await tap('#pq-nm', '성함 칸')) { await rest(2200); await hand.shot('k5-name-keys'); await above('성함 칸', '#pq-nm'); await hand.type('Kim Haneul'); await rest(900); }
          if (await tap('#pq-ct', '연락받을 곳')) { await rest(2200); await hand.shot('k6-contact-keys'); await above('연락받을 곳', '#pq-ct'); await hand.type('sky2@pulse-synthetic.test'); await rest(900); await hand.shot('k6b-contact-typed'); }
          push({ blur: 1 }); await rest(1600); push({ into: '.sh-send' }); await rest(900); await tap('.sh-send', '동의 전에 보내기'); await rest(2000); await hand.shot('k7-miss'); await fresh(); say(`빠진 칸으로 ${state().focus} ${fits(state())}`);
          push({ into: '#pq-rt' }); await rest(1000); await tap('#pq-rt', '권리 확인'); await tap('#pq-ok', '내용 사용 동의'); push({ into: '.sh-send' }); await rest(1000); await tap('.sh-send', '보내기');
          const sent = await spot('[data-room]', 40000); judge('의뢰서가 보내진다', !!sent, `${state().title} · ${sent?.text || ''}`); await rest(1500); await hand.shot('k8-sent'); if (sent && only.includes('뒤로')) {
            // 접수증을 한참 읽고, 연결이 끊긴 채 뒤로를 두 번 누른다. 접수증이 열려 있는 동안에는 앱에 머물고, 이어지면 방이 열린다
            await rest(12500); b.net.cut = true; judge('끊긴 채 뒤로 한 번: 접수증이 그대로 있다', (await back('k8b-back1')) === '접수증'); judge('끊긴 채 뒤로 두 번: 앱을 떠나지 않는다', (await back('k8c-back2')) === '접수증'); b.net.cut = false; await back('k8d-back3'); judge('이어진 뒤의 뒤로는 방을 연다', await until((s) => s.ready && /sx-room|has-room/.test(s.html) && s.title, 30000), state().title);
          } else if (sent && await tap('[data-room]', '방으로 가기')) { judge('보낸 뒤 내 방이 열린다', await until((s) => s.ready && /sx-room|has-room/.test(s.html) && s.title, 30000), state().title); await rest(2000); await hand.shot('k9-room'); }
        } } }
  }
  if (only.includes('뒤로')) {
    say('— 링크로 들어와 한참 적다가 사파리의 뒤로'); await go('/__go/new'); push({ clear: 1 }); await rest(900); b.drop(); await hand.go('/__link'); await rest(2500);
    if (await tap('#in', '광고 링크')) { await until((s) => s.ready && /^\/pulse-app\//.test(s.url), 60000); await rest(2500);
      if (await tap('[data-entry="start-nourl"]', '주소가 없나요')) { await spot('#pq-pn', 20000); await rest(2400); await hand.type('Ondo'); await rest(12500); // 손이 닿은 지 10초가 지나면 아이폰은 그 뒤에 넣은 기록을 손님이 넣지 않은 것으로 본다
        judge('뒤로 한 번: 주소를 묻는 화면', (await back('o1-back1')) === '주소 묻기'); judge('뒤로 두 번: 첫 화면', (await back('o2-back2')) === '첫 화면'); judge('뒤로 세 번: 앞서 보던 쪽', (await back('o3-back3')) === '앱 밖'); } }
  }
  if (only.includes('말')) {
    say('— 나눈 말에서 적어 보내기'); const box = 'form[data-form="support"] textarea[name="text"]', out = 'form[data-form="support"] button[type=submit]'; await go('/__go/3'); await rest(2500);
    if (await tap('[data-room-do="journal"]', '나눈 말')) { await rest(1800); await hand.shot('l1-journal'); if (await tap(box, '적는 칸')) { await rest(2200); await hand.shot('l2-keys'); await above('적는 칸', box); await hand.type('hello from the phone'); await rest(900); await above('보내기 단추', out); await hand.shot('l3-typed'); await tap(out, '보내기'); await rest(2800); await hand.shot('l4-sent'); await fresh(); say(`보낸 뒤 ${state().notice} ${fits(state())}`); } }
  }
  if (only.includes('방향')) {
    say('— 두 방향이 모두 아닐 때 적기'); const box = '[data-form="direction-neither"] textarea', out = '[data-form="direction-neither"] button[type=submit]'; await go('/__go/5'); await rest(2500); await hand.shot('m1-ways');
    if (await tap('[data-dp-do="neither"]', '둘 다 아니에요')) { await rest(2400); await hand.shot('m2-neither'); await fresh(); say(`누른 뒤의 초점 ${state().focus} ${fits(state())}`); /* 판이 열리면 초점은 제목에 있다(정한 동작). 손님처럼 칸을 누른 뒤에 적는다 */ await tap(box, '적는 칸'); await rest(2200); await hand.shot('m2b-keys'); await above('적는 칸', box); await hand.type('something warmer'); await rest(900); await above('보내기 단추', out); await hand.shot('m3-typed'); }
  }
  // 판과 창을 열었을 때 사파리의 아래 줄이 그 아래 끝의 색을 따르는가(그림으로 본다)
  if (only.includes('아래줄')) {
    say('— 판과 창을 열었을 때 아래 줄의 색'); await go('/__go/3'); await rest(2500); await hand.shot('p1-room');
    for (const [act, name, shot] of [['journal', '나눈 말', 'p2-journal'], ['brief', '의뢰서', 'p4-brief']]) if (await tap(`.app-header [data-room-do="${act}"]`, name)) { await rest(2200); await hand.shot(shot); await tap(act === 'brief' ? '.sx-brief [data-brief-do="close"]' : '[data-journal] .sx-j-close', name + ' 닫기'); await rest(2000); await hand.shot(shot + '-closed'); }
    if (await tap('.app-header [data-room-do="more"]', '더 보기')) { await rest(1200); if (await tap('#room-more [data-action="install"]', '앱 설치')) { await rest(2200); await hand.shot('p6-dialog'); await tap('#app-dialog [data-action="close-dialog"]', '창 닫기'); await rest(2000); await hand.shot('p6-dialog-closed'); } }
  }
  if (only.includes('글콘티')) {
    say('— 글 콘티에서 고칠 곳 적기'); await go('/__go/6'); await rest(2500); await hand.shot('n1-words'); const fix = '.sx-cut [data-draft-do="fix"]', box = '[data-comment-input]';
    await tap('[data-room-go="draft"]', '글 콘티 보기'); await rest(2600); await hand.shot('n1b-draft'); push({ into: fix }); await rest(900);
    if (await tap(fix, '고칠 곳')) { await rest(2400); await hand.shot('n2-fix'); await fresh(); say(`누른 뒤의 초점 ${state().focus} ${fits(state())}`); await above('적는 칸', box); await hand.type('a softer line'); await rest(900); await hand.shot('n3-typed'); }
  }
  if (only.includes('제작')) { say('— 만드는 중'); await go('/__go/3'); await rest(3500); await hand.shot('e1-making'); await fresh(); const s = state(); judge('만드는 방이 선다', !!s.title, `${s.title} · ${fits(s)} · ${s.pieces} · ${s.video.map(brief).join(' / ')}`); await rest(6000); await hand.shot('e2-making'); await hand.drag(s.size[0] * .78, s.size[1] * .5, s.size[0] * .22, s.size[1] * .5); await rest(2000); await fresh(); say(`옆으로 민 뒤 ${state().cut || state().pieces} · ${state().video.map(brief).join(' / ')}`); await hand.shot('e3-next'); }
  if (hand.turn && only.includes('선물')) { say('— 눕히기'); await hand.turn('left'); await hand.refit('/__go/1'); await rest(3500); await fresh(); await hand.shot('f1-land'); say('눕힌 방 ' + fits(state())); await hand.turn('up'); await hand.refit('/__go/1'); await rest(2500); await fresh(); await hand.shot('f2-up'); say('세운 방 ' + fits(state())); }
}
