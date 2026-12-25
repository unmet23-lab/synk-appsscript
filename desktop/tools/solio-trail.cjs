'use strict';
/* 솔리오가 남긴 기록을 읽는다. 어느 기능의 어느 걸음이 왜 멈췄고 코드 어디인지, 많이 난 차례로 보인다. 읽기만 한다
   node desktop/tools/solio-trail.cjs                 이 PC의 앱
   node desktop/tools/solio-trail.cjs <폴더>          손님께 받은 SolioTrail 폴더나 그것이 든 폴더
   node desktop/tools/solio-trail.cjs --기능 site-watch  한 기능만, 일어난 차례로 */
const fs = require('node:fs'), path = require('node:path');
const {trailTable} = require('../src/standard/solio-trail.cjs');

/* 폴더 아래의 SolioTrail 폴더들. 앱의 자료 폴더는 실행 갈래마다 하나씩 있다 */
function trailsUnder(root, depth = 0) {
  if (path.basename(root) === 'SolioTrail') return [root];
  let names = []; try { names = fs.readdirSync(root, {withFileTypes: true}); } catch { return []; }
  if (names.some(n => n.isFile() && /^\d{4}-\d\d\.jsonl$/.test(n.name))) return [root];
  return depth > 2 ? [] : names.filter(n => n.isDirectory()).flatMap(n => trailsUnder(path.join(root, n.name), depth + 1));
}
const linesOf = dir => fs.readdirSync(dir).filter(n => /^\d{4}-\d\d\.jsonl$/.test(n)).sort().flatMap(n => fs.readFileSync(path.join(dir, n), 'utf8').split('\n').flatMap(s => { try { return s ? [JSON.parse(s)] : []; } catch { return []; } }));
const when = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${p(d.getHours())}:${p(d.getMinutes())}`; };

function report(lines, id = null) {
  if (id) return lines.filter(l => l.id === id).map(l => `${when(l.at)}  ${l.step} ${l.ok ? '됨' : '멈춤'} ${[l.why, l.raw, l.file, l.part && `${l.part}건`, l.times && `${l.times}번 더`, l.odd && '카드에 없던 까닭'].filter(Boolean).join(' ')}`);
  return trailTable(lines).map(r => `${String(r.times).padStart(5)}번  ${r.id} ${r.step} ${r.why}${r.raw ? ' ' + r.raw : ''}${r.file ? ' ' + r.file : ''}${r.odd ? ' (카드에 없던 까닭)' : ''}, 마지막 ${when(r.last)}, 앱 ${r.app}`);
}
module.exports = {trailsUnder, linesOf, report};

if (require.main === module) {
  const args = process.argv.slice(2), at = args.indexOf('--기능'), id = at < 0 ? null : args.splice(at, 2)[1] ?? null;
  const dirs = trailsUnder(args[0] ?? path.join(process.env.APPDATA ?? path.join(require('node:os').homedir(), 'Library', 'Application Support'), 'SYNK Desktop'));
  if (!dirs.length) console.log('기록이 없습니다. 아직 한 번도 멈춘 적이 없거나, 표준이 들어가기 전의 앱입니다.');
  for (const dir of dirs) { const out = report(linesOf(dir), id); console.log([dir, ...(out.length ? out : ['멈춘 일이 없습니다.'])].join('\n')); }
}
