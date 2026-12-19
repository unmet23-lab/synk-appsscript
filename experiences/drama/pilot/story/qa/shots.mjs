// 2화부터 5화 화면을 처음부터 끝까지 지나며 화면마다 한 장씩 찍는다. 사진이나 글이 바뀌면 다시 돌려 눈으로 본다. 공개판에는 싣지 않는다.
//   node experiences/drama/pilot/story/qa/shots.mjs [--화 s1e02|s1e03|s1e04|s1e05] [--폭 390x844,1440x900] [--언어 ko|en|mn] [--꿈 idol|actor] [--부르는말 언니|누나|선배] [--팀 rivet|noctin] [--장면 1~8] [--출력 <폴더>]
// --장면을 주면 그 장면에서 이어 열어 그 장면만 찍는다.
// 4화와 5화: 진짜 강의가 없거나 --시험강의를 주면 시험용 강의(sample-lessons.mjs)로 돈다. --새것을 주면 4화와 5화에서 새로 생긴 화면
// (통화, 1:1 문자, 속말, 유리벽 너머, 대본, 해 보는 30초, 고친 대사 고르기, 합격 전화, 시즌 목표, 방, 멤버 색, 저장 막힘)만 찍는다. 파일 이름은 「재생기-」로 시작한다.
// --막힘을 주면 5화의 합격 저장이 한 번 막힌 판(다시 저장하기)을 함께 찍는다.
// --되돌림을 주면 5화를 마칠 때 통로가 방 초대가 없다고 답한 판(그 장면 다시 하기)을 함께 찍는다.
// 흠(넘침, 잘림, 가림, 깨진 그림, 콘솔 오류)이 있으면 적고 종료 코드 1로 끝난다.
import fs from 'node:fs';
import path from 'node:path';
import { closeBrowser, flaws, hasLesson, openStage, ROOT, walk } from './stage.mjs';
import { sampleLesson } from './sample-lessons.mjs';
import { dramaLines, readEpisodes } from '../../../../../tools/build-world-speaking-talk.mjs';

const args = process.argv.slice(2), opt = (name, usual) => { const i = args.indexOf(name); return i < 0 ? usual : args[i + 1]; };
const ep = opt('--화', 's1e02'), TAG = `EP.0${Number(ep.slice(-2))}`;
const lang = opt('--언어', 'ko'), dream = opt('--꿈', 'idol'), call = opt('--부르는말', '누나'), team = opt('--팀', call === '선배' ? 'rivet' : null);
const only = Number(opt('--장면', 0));
const later = ep === 's1e04' || ep === 's1e05', fresh = args.includes('--새것');
const out = path.resolve(opt('--출력', path.join(ROOT, later ? 'experiences/drama/qa/4화5화재생-20261219/화면' : ep === 's1e03' ? 'experiences/drama/qa/3화재생-20261217/화면' : 'experiences/drama/qa/2화재생-20261215/화면/재생')));
// 3화의 답장은 두 갈래다. 먼저 고를 것을 --답장 who|thanks로 준다. 4화와 5화는 강의의 갈래 이름과, 고친 대사(--후보 1~3), 멤버 색(--색 coral|lemon|lime)이다
const picks = ep === 's1e03' ? [`pick-${opt('--답장', 'who')}`] : later ? ['color-ok', `pick-${opt('--후보', '2')}`, `color-${opt('--색', 'coral')}`, 'pick-thanks', 'pick-own', 'pick-rule'] : [];   // 「정하기」는 색을 고르기 전에는 꺼져 있다
let lesson = null;
if (later && (args.includes('--시험강의') || !hasLesson(ep))) {
  const bank = new Map(dramaLines(await readEpisodes()).map((line) => [line.id, line]));
  lesson = sampleLesson(ep, { base: JSON.parse(fs.readFileSync(path.join(ROOT, 'experiences/drama/pilot/world-lesson-s1e03.json'), 'utf8')), bank });
}
const stuck = ep === 's1e05' && args.includes('--막힘');
if (stuck) picks.unshift('save-again');
const back = ep === 's1e05' && args.includes('--되돌림');
if (back) picks.unshift('scene-back');
const NEW = /통화|문자|속말|유리벽|대본|30초|고르기|전화|시즌목표|방|멤버색|저장막힘|되돌림/u;

// 이 화면의 이름. 같은 이름의 화면은 장면마다 처음 한 장만 찍는다.
const nameOf = (stage, now) => stage.frame.evaluate(({ now, TAG }) => {
  const text = (at) => document.querySelector(at)?.textContent.trim() ?? '';
  const tag = { [TAG]: '0-첫화면', [`${TAG} Today`]: '9-끝화면' }[now.tag] ?? now.tag.slice(-1);
  if (now.dialog) return `${tag}-물음창`;
  // 4화와 5화에서 새로 생긴 화면
  if (now.gos.includes('save-again') && document.querySelector('#panel [role="alert"]')) return `${tag}-저장막힘`;
  if (now.gos.includes('scene-back')) return `${tag}-되돌림`;
  if (document.querySelector('.member-color')) return `${tag}-멤버색${document.querySelector('.member-color.done') ? '-정함' : document.querySelector('[data-go="color-ok"]:not(:disabled)') ? '-고름' : ''}`;
  if (document.querySelector('#panel .pick.lines')) return `${tag}-고친대사고르기`;
  if (text('#subs .goal')) return `${tag}-시즌목표`;
  if (text('#subs .thought')) return `${tag}-속말`;
  if (/Take$/u.test(document.querySelector('#slate:not([hidden]) .k')?.textContent ?? '')) return `${tag}-30초`;
  const glass = document.querySelector('.glass');
  const phone = glass?.classList.contains('call') ? '-통화' : glass?.classList.contains('room') ? `-방-${text('.glass.room .count')}명${document.querySelector('.say.mine') ? '-답' : ''}` : document.querySelector('.glass.chat .say.theirs') && !document.querySelector('.glass.chat .say .name') ? '-문자' : '';   // 1:1 문자는 보낸 사람 이름을 달지 않는다
  if (phone && (now.orb || document.querySelector('#panel .turn'))) return `${tag}${phone}-내차례${now.orb ? '' : '-답'}`;
  if (document.querySelector('#subs[data-call]') && text('#subs .who')) return `${tag}${phone}-전화-${text('#subs .who')}`;
  if (document.querySelector('#subs[data-far]') && text('#subs .who')) return `${tag}-유리벽-${text('#subs .who')}`;
  if (phone) return `${tag}${phone}`;
  if (document.querySelector('.paper.script')) return `${tag}-대본${document.querySelector('.sline.struck') ? '-그은줄' : ''}${document.querySelector('.sline.revised') ? '-고친줄' : ''}${document.querySelector('.margin') ? '-여백' : ''}`;
  if (now.apply) return `${tag}-지원서-${now.apply.state}${now.apply.can.includes('내기') ? '-고름' : ''}`;
  if (now.wrap) return now.gos.includes('road') ? null : `${tag}-${now.gos.join('-')}`;   // 저장이 끝난 모습은 맨 뒤에 찍는다
  if (text('#slate .t') && document.querySelector('#slate').classList.contains('on') && now.tag !== TAG) return `${tag}-표지`;
  const layer = now.view && now.view !== 'form' ? `-${now.view}${now.view === 'phone' ? `-${text('.room b')}${document.querySelector('.unread') ? '-안읽음' : ''}` : ''}` : '';
  const gos = now.gos.filter((x) => !['next', 'replay'].includes(x));
  // 다시 하기와 새 대사: 1화와 같은 판이라 이름을 따로 붙인다
  if (document.querySelector('#panel .transfer')) return `${tag}-새대사${gos.includes('mine') ? '-답' : ''}`;
  if (gos.includes('again-start')) return `${tag}-한번더`;
  if (gos.includes('mine-2')) return `${tag}-한번더-답`;
  if (now.view === 'form') return `${tag}-고향칸`;
  if (now.orb) return `${tag}-내차례${gos.includes('interp') ? '-뜻가림' : ''}${/^Speaking/u.test(now.orb) ? '-녹음' : ''}`;
  if (document.querySelector('#panel .turn.self')) return `${tag}-일부러틀린말`;
  if (document.querySelector('#panel .turn')) return document.querySelector('#panel .cardline') ? `${tag}-내차례-답` : null;   // 너무 짧은 녹음처럼 느린 PC에서만 나오는 판은 찍지 않는다
  if (text('#subs .who')) return `${tag}-대사-${text('#subs .who')}`;
  if (text('#subs .told')) return `${tag}${layer}-지문${TAG === 'EP.02' ? '' : `-${text('#subs .told').slice(0, 12)}`}`;
  if (now.view === 'fridge') return `${tag}-냉장고-쪽지${document.querySelectorAll('.fridge .note').length}${gos.length ? '-고르기' : ''}`;
  if (layer) return `${tag}${layer}${gos.length ? `-${gos[0]}` : ''}`;
  return gos.length ? `${tag}-${gos.slice(0, 2).join('-')}` : now.gos.length ? `${tag}-다음` : null;
}, { now, TAG });

let bad = 0;
for (const size of opt('--폭', '390x844,1440x900').split(',').map((x) => x.split('x').map(Number))) {
  fs.mkdirSync(out, { recursive: true });
  const stage = await (await openStage({ ep, lesson, size, lang, sound: 'none', host: ep !== 's1e02' ? { dream, scene: only || 1, ...(ep === 's1e05' && only > 5 ? { door: dream } : {}), ...(stuck ? { answers: { pass: ['저장못함', 'ok'] } } : {}), ...(back ? { answers: { finish: [{ reason: '초대없음' }, 'account'] } } : {}), application: { call, team: team ?? (call === '언니' ? 'rivet' : 'noctin'), addr: { 언니: '언니', 누나: '형', 선배: '선배' }[call] ?? call } } : only ? { dream, scene: only, again: only < 4, ...(only > 2 ? { application: { call, team: team ?? (call === '언니' ? 'rivet' : 'noctin') } } : {}) } : { dream }, scale: size[0] < 700 ? 2 : 1 })).enter();
  const done = new Set(), found = new Set();
  let n = 0;
  await walk(stage, { call, team, picks, limit: 400000, until: (now) => (now.gos.includes('road') && !now.gos.includes('scene-back') && !now.gos.includes('save-again')) || (only > 0 && now.tag === `${TAG} Scene ${only + 1}`), each: async (now) => {
    if (only > 0 && now.tag === `${TAG} Scene ${only + 1}`) return 'stop';
    const name = await nameOf(stage, now);
    for (const f of await flaws(stage)) found.add(`${name}: ${f}`);
    if (!name || done.has(name) || (fresh && !NEW.test(name))) return;
    done.add(name);
    await new Promise((res) => { setTimeout(res, 120); });
    n += 1;
    const file = `${later ? `재생기-${ep}-` : ''}${size[0]}-${lang}-${dream}-${String(n).padStart(2, '0')}-${name.replace(/[^\p{L}\p{N}-]+/gu, '_')}.jpg`;
    await stage.page.screenshot({ path: path.join(out, file), type: 'jpeg', quality: 82 });
  } });
  // 끝 화면은 저장이 끝난 모습과, 아래쪽(네 가지 높이와 3화 예고)을 더 찍는다.
  const ended = async (name) => { n += 1; await stage.page.screenshot({ path: path.join(out, `${later ? `재생기-${ep}-` : ''}${size[0]}-${lang}-${dream}-${String(n).padStart(2, '0')}-${later ? 9 : 6}-끝화면-${name}.jpg`), type: 'jpeg', quality: 82 }); };
  if ((await stage.look()).wrap && !fresh) {
    await ended('저장함');
    await stage.frame.evaluate(() => { const el = document.querySelector('#panel'); el.scrollTop = el.scrollHeight; });
    await ended('아래');
  }
  for (const f of [...found, ...stage.errors, ...stage.missing.map((x) => `없는 파일 ${x}`)]) { bad += 1; console.log(`흠 ${size.join('x')} ${f}`); }
  console.log(`${size.join('x')} ${lang} ${dream}: ${n}장`);
  await stage.close();
}
await closeBrowser();
process.exitCode = bad ? 1 : 0;
