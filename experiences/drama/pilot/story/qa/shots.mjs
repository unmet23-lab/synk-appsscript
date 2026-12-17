// 2화나 3화 화면을 처음부터 끝까지 지나며 화면마다 한 장씩 찍는다. 사진이나 글이 바뀌면 다시 돌려 눈으로 본다. 공개판에는 싣지 않는다.
//   node experiences/drama/pilot/story/qa/shots.mjs [--화 s1e02|s1e03] [--폭 390x844,1440x900] [--언어 ko|en|mn] [--꿈 idol|actor] [--부르는말 언니|누나|선배] [--팀 rivet|noctin] [--장면 1~5] [--출력 <폴더>]
// --장면을 주면 그 장면에서 이어 열어 그 장면만 찍는다.
// 흠(넘침, 잘림, 가림, 깨진 그림, 콘솔 오류)이 있으면 적고 종료 코드 1로 끝난다.
import fs from 'node:fs';
import path from 'node:path';
import { closeBrowser, flaws, openStage, ROOT, walk } from './stage.mjs';

const args = process.argv.slice(2), opt = (name, usual) => { const i = args.indexOf(name); return i < 0 ? usual : args[i + 1]; };
const ep = opt('--화', 's1e02'), TAG = `EP.0${Number(ep.slice(-2))}`;
const lang = opt('--언어', 'ko'), dream = opt('--꿈', 'idol'), call = opt('--부르는말', '누나'), team = opt('--팀', call === '선배' ? 'rivet' : null);
const only = Number(opt('--장면', 0));
const out = path.resolve(opt('--출력', path.join(ROOT, ep === 's1e03' ? 'experiences/drama/qa/3화재생-20261217/화면' : 'experiences/drama/qa/2화재생-20261215/화면/재생')));
// 3화의 답장은 두 갈래다. 먼저 고를 것을 --답장 who|thanks로 준다
const picks = ep === 's1e03' ? [`pick-${opt('--답장', 'who')}`] : [];

// 이 화면의 이름. 같은 이름의 화면은 장면마다 처음 한 장만 찍는다.
const nameOf = (stage, now) => stage.frame.evaluate(({ now, TAG }) => {
  const text = (at) => document.querySelector(at)?.textContent.trim() ?? '';
  const tag = { [TAG]: '0-첫화면', [`${TAG} Today`]: '6-끝화면' }[now.tag] ?? now.tag.slice(-1);
  if (now.dialog) return `${tag}-물음창`;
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
  if (text('#subs .thought')) return `${tag}-속말`;
  if (text('#subs .who')) return `${tag}-대사-${text('#subs .who')}`;
  if (text('#subs .told')) return `${tag}${layer}-지문${TAG === 'EP.02' ? '' : `-${text('#subs .told').slice(0, 12)}`}`;
  if (now.view === 'fridge') return `${tag}-냉장고-쪽지${document.querySelectorAll('.fridge .note').length}${gos.length ? '-고르기' : ''}`;
  if (layer) return `${tag}${layer}${gos.length ? `-${gos[0]}` : ''}`;
  return gos.length ? `${tag}-${gos.slice(0, 2).join('-')}` : now.gos.length ? `${tag}-다음` : null;
}, { now, TAG });

let bad = 0;
for (const size of opt('--폭', '390x844,1440x900').split(',').map((x) => x.split('x').map(Number))) {
  fs.mkdirSync(out, { recursive: true });
  const stage = await (await openStage({ ep, size, lang, sound: 'none', host: ep === 's1e03' ? { dream, scene: only || 1, application: { call, team: team ?? (call === '언니' ? 'rivet' : 'noctin') } } : only ? { dream, scene: only, again: only < 4, ...(only > 2 ? { application: { call, team: team ?? (call === '언니' ? 'rivet' : 'noctin') } } : {}) } : { dream }, scale: size[0] < 700 ? 2 : 1 })).enter();
  const done = new Set(), found = new Set();
  let n = 0;
  await walk(stage, { call, team, picks, limit: 400000, until: (now) => now.gos.includes('road') || (only > 0 && now.tag === `${TAG} Scene ${only + 1}`), each: async (now) => {
    if (only > 0 && now.tag === `${TAG} Scene ${only + 1}`) return 'stop';
    const name = await nameOf(stage, now);
    for (const f of await flaws(stage)) found.add(`${name}: ${f}`);
    if (!name || done.has(name)) return;
    done.add(name);
    await new Promise((res) => { setTimeout(res, 120); });
    n += 1;
    const file = `${size[0]}-${lang}-${dream}-${String(n).padStart(2, '0')}-${name.replace(/[^\p{L}\p{N}-]+/gu, '_')}.jpg`;
    await stage.page.screenshot({ path: path.join(out, file), type: 'jpeg', quality: 82 });
  } });
  // 끝 화면은 저장이 끝난 모습과, 아래쪽(네 가지 높이와 3화 예고)을 더 찍는다.
  const ended = async (name) => { n += 1; await stage.page.screenshot({ path: path.join(out, `${size[0]}-${lang}-${dream}-${String(n).padStart(2, '0')}-6-끝화면-${name}.jpg`), type: 'jpeg', quality: 82 }); };
  if ((await stage.look()).wrap) {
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
