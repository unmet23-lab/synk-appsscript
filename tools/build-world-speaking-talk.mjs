#!/usr/bin/env node
// WORLD 「말하기 연습」 문항 은행(experiences/synk-world-app/world-speaking-items.json)의 판 지문을 맞추고, SYNK-talk world-speaking 함수가
// 동봉하는 두 사본을 만든다(설계 experiences/synk-world-app/qa/speaking-pilot-20261021/설계.md §5).
//   node tools/build-world-speaking-talk.mjs --check                    은행의 contentHash가 지금 내용과 맞는지 본다(시험이 같은 일을 한다)
//   node tools/build-world-speaking-talk.mjs --write                    JSON의 contentHash 줄을 지금 내용으로 고친다
//   node tools/build-world-speaking-talk.mjs --talk <talk 폴더>          그 저장소의 lib/world-speaking-feedback.js·world-speaking-items.js와
//                                                                       드라마 두 사본(lib/world-drama-judge.js·world-drama-lines.js)을 다시 쓴다
//   node tools/build-world-speaking-talk.mjs --talk <talk 폴더> --check  네 사본이 지금 원본에서 만든 것과 같은지만 본다
//     … --previous <은행 파일 | none>   대사 은행이 견줄 앞 판을 직접 고른다(없으면 공개 강의가 쥔 판을 찾는다 — 맨 아래 「앞 판」). none은 공개 강의가
//                                       모두 지금 판을 쥐었을 때만 만든다(옛 판을 쥔 강의가 하나라도 있으면 그 화의 판정이 꺼지므로 멈춘다)
// · 피드백 핵심(tools/lib/말하기피드백.mjs — 프롬프트·출력 꼴·보류·점수 말 거름·받아 적기 속도 검사·규칙 주문 칸·값 셈, 네트워크 없음)은
//   이 저장소가 정본이다. talk 함수 동봉은 CommonJS lib만 감싸므로 export만 module.exports로 바꾼 사본을 둔다. 사본은 손으로 고치지 않는다.
// · 문항 사본은 은행의 types·items·roleplays를 그대로 싣는다(검수 상태 포함). 화면은 contentHash를 items_version으로 보내고, 서버는 자기
//   사본의 지문과 견줘 다르면 ITEM_CHANGED(409)로 막는다. 검수를 통과하지 않은 문항은 함수 설정으로 리허설에서만 연다(talk 쪽 규칙).
// · 드라마 말하기(10-31): 장면 판정 tools/lib/드라마판정.mjs가 정본이고, talk에는 import 한 줄(말하기피드백.mjs의 syllables)을 그 사본
//   world-speaking-feedback.js의 require로 바꾼 CommonJS 사본만 둔다. 대사 은행은 대본(experiences/drama/s*/ep*.mjs)의 학생 줄과 처음 보는
//   대사이고 하나라도 자기 칸 명세(checkSpec)를 통과하지 못하면 멈춘다(조용히 빼면 화면과 서버가 다른 줄을 본다). 화면은 LINES_HASH를
//   lines_version으로 보낸다. 칸 명세는 AI 2중 검수를 통과해야 학습 근거로 쓴다(기획 §4-1) — 대본 줄에 검수:'passed'와 그 내용의 검수지문
//   (tools/lib/drama-spec-review-unit.mjs — 검수 도구 tools/topik-review.mjs --드라마가 단다)이 함께 있고 지문이 지금 내용과 같을 때만 passed로,
//   아니면 draft로 실어 함수가 리허설(WORLD_SPEAKING_DRAFT_ITEMS=true)에서만 연다. 검수 뒤 고친 줄은 통과가 풀린다(빌드가 알린다).
// · 부르는 말 표가 있는 줄(12-08, WORLD 그룹 합류 설계 5절 판정기 줄): 원문 줄을 그대로 싣지 않는다. 판정기의 칸 여덟(CALL_CELLS — 문 idol · actor와
//   addr · team 짝 넷)마다 칸 펼치기(expandCallCell)로 펴서 항목 하나씩 싣는다. 상대 이름은 그 칸 팀의 인물표(experiences/drama/s1/인물표.mjs)에서
//   명세의 상대(멤버 자리 키 하나)로 찾는다. 원문 줄 id는 은행에 없어 서버가 그 줄을 판정하지 않는다. 검수 상태는 원문 줄의 것을 따른다.
//   칸 항목 id는 「<줄 id>:<문>.<addr 로마자>.<team>」이다(callCellId — addr는 언니 eonni · 형 hyeong · 선배 seonbae).
//   예: s1e05-r2:idol.eonni.rivet, s1e05-r2:actor.seonbae.noctin. 글자는 학습 기록과 WORLD 화면이 받는 줄 id 글자([a-zA-Z0-9_.:-], 120자까지)만
//   쓰고, 빌더가 어긋나면 멈춘다(talk 함수는 받은 line_id를 은행 항목 id와 글자 그대로 견줄 뿐이다). 항목의 spec.id도 칸 항목 id다.
//   재생 화면은 판정을 보낼 때 학생 칸의 항목 id를 보내고, 학습 기록과 엔진에는 지금처럼 원문 줄 id를 적는다.
// · 앞 판(12-15, 나의 서울 드라마 2화 재생 장의 「열려 있던 1화 창」): LINES_HASH는 은행 전체로 셈해서, 새 회차 줄을 더하기만 해도 글이 그대로인
//   1화 줄까지 번호가 바뀌고 열려 있던 1화 창의 판정이 꺼진다. 그래서 지금 학생에게 나가 있는 은행 하나와 견줘, 글과 판정 명세가 그대로인 줄의
//   이름을 그 은행의 번호와 함께 싣는다(PREVIOUS). 함수는 앞 판 번호로 온 말하기도 그 줄이면 지금 은행으로 판정한다. 앞 판은 하나만 받는다.
//   견주는 은행은 공개 강의들(experiences/drama/pilot의 world-lesson.json이 1화, world-lesson-<화>.json이 그 뒤의 화)이 쥔 linesVersion 가운데 지금 만드는
//   번호가 아닌 것과 번호가 같은 얼린 은행(pilot/releases/*)이다. 그 번호의 은행이 없으면 멈춘다(앞 판 없이 올리면 열려 있던 창이 조용히 꺼진다).
//   강의들이 그런 번호를 둘 이상 나눠 쥐고 있어도 멈춘다(하나를 고르는 순간 다른 화의 창이 꺼진다). 그래서 은행을 또 바꿀 때는 먼저 강의를 모두 지금
//   번호로 맞춘 공개판을 내보낸다. 공개판보다 강의를 먼저 새 번호로 바꿔 두었으면 --previous로 고른다.
// · 더 옛 판(12-20): 1화 강의는 얼린 은행(drama-judge-8)의 번호를 계속 쥔다. 그래서 은행이 두 번 바뀌면 앞 판 하나로는 1화 창의 판정이 꺼진다. 고른 앞 은행이
//   받던 판(그 은행의 PREVIOUS와 OLDER) 가운데 공개 강의가 아직 쥔 번호는 OLDER로 이어 싣는다. 줄은 두 은행 모두에서 그대로인 것만 남는다.
//   공개 강의가 쥔 번호를 지금 판, 앞 판, 더 옛 판 어디에서도 받지 않게 되면 만들지 않고 멈춘다.
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {syllables} from './lib/말하기피드백.mjs';
import {CALL_CELLS,callCellId,checkSpec,DRAMA_JUDGE_VERSION,expandCallCell} from './lib/드라마판정.mjs';
import {dramaReviewRows,dramaReviewStatus,dramaSpecOf} from './lib/drama-spec-review-unit.mjs';
import {멤버자리,자리사람} from '../experiences/drama/s1/인물표.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const BANK_FILE=join(root,'experiences/synk-world-app/world-speaking-items.json');
export const CORE_FILE=join(root,'tools/lib/말하기피드백.mjs');
export const JUDGE_FILE=join(root,'tools/lib/드라마판정.mjs');
// 시즌 1 여덟 편(12-05: 2~8화를 이었다). 꿈 장면 날의 줄은 회차 파일의 은행줄()이 두 판과 고른 후보를 편 것이다(experiences/drama/s1/ep02.mjs).
export const EPISODE_FILES=Object.freeze(['ep01','ep02','ep03','ep04','ep05','ep06','ep07','ep08'].map(ep=>join(root,`experiences/drama/s1/${ep}.mjs`)));
const lf=text=>String(text).replace(/\r\n/g,'\n');
const sorted=value=>Array.isArray(value)?value.map(sorted):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])])):value;
// 판 지문은 서버가 쓰는 세 칸(types·items·roleplays)으로만 셈한다 — 머리말(note·basis)이 바뀌어도 서버 사본을 다시 낼 일이 없다.
export const bankHash=bank=>createHash('sha256').update(JSON.stringify(sorted({types:bank.types,items:bank.items,roleplays:bank.roleplays||[]}))).digest('hex').slice(0,16);
export function readBank(file=BANK_FILE){const text=readFileSync(file,'utf8');return {text,bank:JSON.parse(text)};}

/** 피드백 핵심(ESM)을 CommonJS로 — 맨 앞의 `export const|function`만 벗기고 이름을 module.exports에 모은다. import·다른 export 꼴은 멈춘다. */
export function coreModule(source=readFileSync(CORE_FILE,'utf8')){
 const text=lf(source);
 if(/^\s*import\s/m.test(text))throw new Error('말하기피드백.mjs가 import를 쓴다 — 서버 사본은 다른 파일을 싣지 않는다(동봉 표에 따로 더해야 한다)');
 const names=[];
 const body=text.replace(/^export (const|function|async function) ([A-Za-z_$][\w$]*)/gm,(_,kind,name)=>{names.push(name);return `${kind} ${name}`;});
 if(/^\s*export\b/m.test(body))throw new Error('말하기피드백.mjs에 옮기지 못하는 export 꼴이 있다(export { … }·export default 등)');
 if(!names.length)throw new Error('말하기피드백.mjs에서 export를 찾지 못했다');
 const hash=createHash('sha256').update(text).digest('hex').slice(0,16);
 return `'use strict';\n// 생성물 — SYNK-appsscript tools/build-world-speaking-talk.mjs가 tools/lib/말하기피드백.mjs(ESM, 원본 지문 ${hash})를 CommonJS로 옮겼다. 손으로 고치지 않는다.\n${body.replace(/\n*$/,'\n')}\nmodule.exports = { ${names.join(', ')} };\n`;
}
/** 서버 문항 사본 — 은행의 세 칸 그대로, 지문은 bankHash. */
export function itemsModule(bank){
 return `'use strict';\n// 생성물 — SYNK-appsscript tools/build-world-speaking-talk.mjs가 experiences/synk-world-app/world-speaking-items.json에서 만든다. 손으로 고치지 않는다.\n// 화면이 보낸 items_version이 BANK_HASH와 다르면 함수는 ITEM_CHANGED(409)로 막는다(화면과 서버가 다른 문항을 보는 중).\n// review.status가 'passed'가 아닌 문항·역할극은 검수 전 초안이다 — 함수는 WORLD_SPEAKING_DRAFT_ITEMS=true(리허설)일 때만 연다.\nconst BANK_VERSION = ${JSON.stringify(bank.version)};\nconst BANK_HASH = ${JSON.stringify(bankHash(bank))};\nconst TYPES = Object.freeze(${JSON.stringify(bank.types)});\nconst ITEMS = Object.freeze(${JSON.stringify(bank.items)});\nconst ROLEPLAYS = Object.freeze(${JSON.stringify(bank.roleplays||[])});\nmodule.exports = { BANK_VERSION, BANK_HASH, TYPES, ITEMS, ROLEPLAYS };\n`;
}
/** 드라마 판정(ESM)을 CommonJS로 — import는 말하기피드백.mjs의 syllables 하나만 받는다. 한 줄에 이름이 여럿인 단순 값 선언(HIT·MISS)도 모은다. */
export function judgeModule(source=readFileSync(JUDGE_FILE,'utf8')){
 const text=lf(source);
 const imports=[...text.matchAll(/^import\s*\{([^}]*)\}\s*from\s*'([^']+)';[ \t]*$/gm)];
 if(imports.length!==1||imports[0][2]!=='./말하기피드백.mjs'||imports[0][1].split(',').map(s=>s.trim()).filter(Boolean).join(',')!=='syllables')
  throw new Error('드라마판정.mjs의 import는 말하기피드백.mjs의 syllables 하나만 옮긴다(talk 사본은 world-speaking-feedback.js를 require한다)');
 const names=[];
 const body=text.replace(imports[0][0],"const { syllables } = require('./world-speaking-feedback.js');")
  .replace(/^export const ((?:\s*[A-Za-z_$][\w$]*\s*=[^,;()[\]{}'"`\n]*,)+\s*[A-Za-z_$][\w$]*\s*=[^,;()[\]{}'"`\n]*);[ \t]*$/gm,(_,list)=>{for(const m of list.matchAll(/(?:^|,)\s*([A-Za-z_$][\w$]*)\s*=/g))names.push(m[1]);return `const ${list};`;})
  .replace(/^export (const|function|async function) ([A-Za-z_$][\w$]*)/gm,(_,kind,name)=>{names.push(name);return `${kind} ${name}`;});
 if(/^\s*(export|import)\b/m.test(body))throw new Error('드라마판정.mjs에 옮기지 못하는 import·export 꼴이 있다');
 const hash=createHash('sha256').update(text).digest('hex').slice(0,16);
 return `'use strict';\n// 생성물 — SYNK-appsscript tools/build-world-speaking-talk.mjs가 tools/lib/드라마판정.mjs(ESM, 원본 지문 ${hash})를 CommonJS로 옮겼다. 손으로 고치지 않는다.\n${body.replace(/\n*$/,'\n')}\nmodule.exports = { ${names.join(', ')} };\n`;
}
/** 사본이 내보내는 이름(module.exports 줄). */
export const judgeExports=generated=>(String(generated).match(/^module\.exports = \{ ([^}]*) \};$/m)?.[1]||'').split(',').map(s=>s.trim()).filter(Boolean);
/** 사본이 정본의 export 이름을 하나도 빠뜨리거나 더하지 않았는지 — 변환이 못 알아본 선언 꼴(GPT 2차 검수 GA1)은 여기서 멈춘다. */
export async function checkJudgeExports(generated=judgeModule()){
 const want=Object.keys(await import(pathToFileURL(JUDGE_FILE).href)).sort(),got=[...judgeExports(generated)].sort();
 if(JSON.stringify(want)!==JSON.stringify(got))throw new Error(`드라마 판정 사본의 export가 정본과 다르다 — 정본 ${want.join(',')} · 사본 ${got.join(',')}`);
 return got;
}
/** 녹음 상한 초(대사마다) — 학습자가 1초에 2음절쯤 말한다고 보고 시작 머뭇거림 4초를 더한다. 8~30초. 함수는 여기에 5초를 더 받는다. */
export const answerSecOf=line=>Math.min(30,Math.max(8,Math.ceil(syllables(line)/2)+4));
export async function readEpisodes(files=EPISODE_FILES){const out=[];for(const file of files)out.push((await import(pathToFileURL(file).href)).default);return out;}
// 칸 항목 id가 쓰는 글자(학습 기록 · WORLD 화면의 줄 id 글자와 같다).
const CELL_ID=/^[a-zA-Z0-9_.:-]{1,120}$/;
/**
 * 대사 은행 — 학생 줄(scene, 장면 대사 · 연습)과 처음 보는 대사(unseen). 판정 명세는 대본 그대로 {id, line, ...명세}이고 처음 보는 대사는 free
 * (dramaSpecOf — 빠진 말 노트를 주지 않는다). review.status는 검수지문이 지금 내용과 같을 때만 passed다.
 * 부르는 말 표가 있는 줄은 원문 대신 칸 여덟을 펼친 항목(id는 callCellId, 대사와 명세는 그 칸의 것)으로 싣는다(머리말).
 * onStale(id): 검수:'passed'인데 지문이 다른 줄(검수 뒤 고침) — draft로 싣는다. 표가 있는 줄은 원문 줄 id로 한 번 알린다.
 */
export function dramaLines(episodes,{onStale=()=>{}}={}){
 const lines=[],seen=new Set();
 const claim=id=>{if(seen.has(id))throw new Error(`대사 id가 겹친다: ${id}`);seen.add(id);};
 for(const episode of episodes)for(const entry of dramaReviewRows(episode)){
  const {row,kind}=entry,spec=dramaSpecOf(entry);
  const problems=checkSpec(spec);
  if(problems.length)throw new Error(`대사 ${row.id} 칸 명세 문제 — ${problems.join(' · ')}`);
  claim(row.id);
  const review=dramaReviewStatus(entry,episode.id);
  if(review.stale)onStale(row.id);
  if(spec.부르는말==null){
   lines.push({id:row.id,episode:episode.id,kind,to:spec.to,line:row.말,spec,answerSec:answerSecOf(row.말),review:{status:review.status}});
   continue;
  }
  if(typeof spec.상대!=='string'||!멤버자리.includes(spec.상대))
   throw new Error(`대사 ${row.id}: 부르는 말 표는 상대가 멤버 자리 키 하나(${멤버자리.join(', ')})인 줄에만 둔다 — 상대 ${JSON.stringify(spec.상대??null)}`);
  for(const cell of CALL_CELLS){
   const id=callCellId(row.id,cell);
   if(!CELL_ID.test(id))throw new Error(`칸 항목 id가 줄 id 글자([a-zA-Z0-9_.:-], 120자까지)를 벗어난다: ${id}`);
   claim(id);
   const cellSpec={...expandCallCell(spec,{...cell,name:자리사람(cell.team,spec.상대).이름}),id};
   const cellProblems=checkSpec(cellSpec);
   if(cellProblems.length)throw new Error(`대사 ${id} 칸 명세 문제 — ${cellProblems.join(' · ')}`);
   lines.push({id,episode:episode.id,kind,to:cellSpec.to,line:cellSpec.line,spec:cellSpec,answerSec:answerSecOf(cellSpec.line),review:{status:review.status}});
  }
 }
 return lines;
}
export const linesHash=lines=>createHash('sha256').update(JSON.stringify(sorted(lines))).digest('hex').slice(0,16);
export const LESSONS_DIR=join(root,'experiences/drama/pilot');
export const RELEASES_DIR=join(root,'experiences/drama/pilot/releases');
/** 공개 강의들(world-lesson.json은 1화, world-lesson-<화>.json은 그 뒤의 화)이 쥔 대사 판 번호 — {번호: [강의 파일…]}. */
export function lessonVersions(dir=LESSONS_DIR){
 const held={};
 for(const name of readdirSync(dir).filter(file=>/^world-lesson(-s\d+e\d+)?\.json$/.test(file)).sort())(held[JSON.parse(readFileSync(join(dir,name),'utf8')).linesVersion]??=[]).push(name);
 return held;
}
/**
 * 견줄 앞 은행 — 지금 학생에게 나가 있는 판. choice는 은행 파일 경로이거나 'none'(앞 판 없이)이고, 없으면 공개 강의가 쥔 번호의 얼린 은행을 찾는다.
 * now는 지금 만드는 은행의 번호다. 그 번호를 쥔 강의가 있으면 그 은행의 얼린 사본이 받던 앞 판을 그대로 이어 준다(얼린 사본이 없으면 멈춰 묻는다).
 * 강의들이 지금 판 말고 두 판을 나눠 쥐고 있으면 어느 쪽이 지금 서버의 은행인지 여기서 알 수 없으므로, 조용히 고르지 않고 멈춘다.
 */
export function previousBank(choice=null,{lessons=LESSONS_DIR,releases=RELEASES_DIR,now=null}={}){
 if(choice==='none')return null;
 const require=createRequire(import.meta.url);
 if(choice)return require(resolve(choice));
 const frozen=version=>{for(const name of readdirSync(releases).sort()){const file=join(releases,name,'world-drama-lines.cjs');if(existsSync(file)&&require(file).LINES_HASH===version)return require(file);}return null;};
 const held=lessonVersions(lessons),older=Object.keys(held).filter(version=>version!==now);
 // 지금 판을 이미 올려 얼려 두었으면(같은 은행을 다시 만들 때) 그 사본이 받던 앞 판들을 그대로 잇는다. 1화 강의가 쥔 더 옛 판을 앞 은행으로 고르면 그 사이 판이 빠진다
 const same=held[now]?frozen(now):null;if(same)return same;
 // 강의가 벌써 지금 판을 쥐었는데 얼린 사본이 없으면, 남은 옛 번호(1화)가 지금 서버의 판인지 알 수 없다. 조용히 고르면 그 사이 판의 화가 판정을 잃는다
 if(held[now]&&older.length)throw new Error(`강의가 지금 만드는 대사 판 ${now}(${held[now].join(', ')})을 이미 쥐고 있는데 그 얼린 은행이 experiences/drama/pilot/releases에 없다 — 지금 서버에 올라 있는 은행 파일을 --previous <파일>로 주세요`);
 if(older.length>1)throw new Error(`공개 강의들이 쥔 대사 판이 하나가 아니다(${older.map(version=>`${version}: ${held[version].join(', ')}`).join(' · ')}) — 어느 것이 지금 서버의 은행인지 고를 수 없다. 지금 서버에 올라 있는 은행 파일을 --previous <파일>로 주세요(그 은행이 받던 판 가운데 강의가 쥔 것은 더 옛 판으로 이어진다)`);
 const version=older[0]??now;
 const bank=frozen(version);if(bank)return bank;
 throw new Error(`공개 강의가 쥔 대사 판 ${version}의 얼린 은행이 experiences/drama/pilot/releases에 없다 — 지금 학생에게 나가 있는 은행 파일을 --previous <파일>로 주세요`);
}
/**
 * 앞 판에서 글과 판정 명세가 그대로인 줄 — {version, ids}. 앞 은행이 없거나 그대로인 줄이 하나도 없으면 null이다.
 * 검수 상태와 녹음 상한은 견주지 않는다(열림과 상한은 늘 지금 은행의 것을 쓴다). 번호가 지금과 같은 은행이면(공개한 뒤 같은 은행을 다시 만들 때)
 * 그 은행이 받던 앞 판을 그대로 잇는다.
 * held는 공개 강의가 쥔 번호들이다. 앞 은행이 받던 판 가운데 이 번호의 것만 older로 잇는다(주지 않으면 앞 판 하나뿐이다).
 */
export function previousOf(lines,bank,held=[]){
 if(!bank)return null;
 if(!Array.isArray(bank.LINES)||linesHash(bank.LINES)!==bank.LINES_HASH)throw new Error(`앞 은행의 번호가 그 줄들에서 셈한 값과 다르다(손댄 사본): ${bank.LINES_HASH}`);
 if(bank.LINES_HASH===linesHash(lines))return bank.PREVIOUS?withOlder(bank.PREVIOUS,(bank.OLDER||[]).filter(old=>held.includes(old.version))):null;
 const content=line=>JSON.stringify(sorted([line.line,line.spec])),now=new Map(lines.map(line=>[line.id,content(line)]));
 const ids=bank.LINES.filter(line=>now.get(line.id)===content(line)).map(line=>line.id);
 if(!ids.length)return null;
 // 대본을 되돌려 지금 판이 앞 은행의 옛 판과 같아지면 그 번호는 잇지 않는다(지금 은행이 모든 줄로 받는다)
 const still=new Set(ids),current=linesHash(lines),older=[...(bank.OLDER||[]),...(bank.PREVIOUS?[bank.PREVIOUS]:[])].filter(old=>held.includes(old.version)&&old.version!==current)
  .map(old=>({version:old.version,ids:old.ids.filter(id=>still.has(id))})).filter(old=>old.ids.length);
 return withOlder({version:bank.LINES_HASH,ids},older);
}
/** 더 옛 판이 있을 때만 older 칸을 둔다(오래된 것부터). */
const withOlder=(previous,older)=>({version:previous.version,ids:previous.ids,...(older.length?{older}:{})});
/** 공개 강의가 쥔 번호 가운데 이 은행이 받지 않는 것 — 비어 있지 않으면 올리는 순간 그 화의 판정이 꺼진다. */
export const droppedVersions=(now,previous,held)=>held.filter(version=>version!==now&&version!==previous?.version&&!previous?.older?.some(old=>old.version===version));
/** 서버 대사 은행 사본 — 지문은 linesHash, 판정 판은 드라마판정.mjs의 DRAMA_JUDGE_VERSION, 함께 받는 앞 판은 previousOf가 낸 것. */
export function linesModule(lines,previous=null){
 return `'use strict';\n// 생성물 — SYNK-appsscript tools/build-world-speaking-talk.mjs가 드라마 대본(experiences/drama/s*/ep*.mjs)의 학생 줄과 처음 보는 대사에서 만든다. 손으로 고치지 않는다.\n// 화면이 보낸 lines_version이 LINES_HASH면 모든 줄을, PREVIOUS.version(앞 판)이면 PREVIOUS.ids의 줄(글과 판정 명세가 앞 판 그대로)만 받아 이 은행으로\n// 판정한다. 더 옛 판(OLDER, 오래된 것부터)도 공개 강의가 아직 쥐고 있는 동안 같은 방식으로 받는다. 나머지는 함수가 ITEM_CHANGED(409)로 막는다. 앞 판이 없으면 PREVIOUS는 null이다. review.status가 'passed'가 아닌 대사는 칸 명세 AI 2중 검수 전이다\n// — 함수는 WORLD_SPEAKING_DRAFT_ITEMS=true(리허설)일 때만 연다. kind: scene(장면 대사 — 연습) · unseen(처음 보는 대사 — 도움 없이 말해 봄을 볼 수 있는 줄).\nconst JUDGE_VERSION = ${JSON.stringify(DRAMA_JUDGE_VERSION)};\nconst LINES_HASH = ${JSON.stringify(linesHash(lines))};\nconst PREVIOUS = ${previous?`Object.freeze(${JSON.stringify({version:previous.version,ids:previous.ids})})`:'null'};\nconst OLDER = Object.freeze(${JSON.stringify(previous?.older??[])});\nconst LINES = Object.freeze(${JSON.stringify(lines)});\nmodule.exports = { JUDGE_VERSION, LINES_HASH, PREVIOUS, OLDER, LINES };\n`;
}
export const TALK_FILES=Object.freeze({core:'lib/world-speaking-feedback.js',items:'lib/world-speaking-items.js',judge:'lib/world-drama-judge.js',lines:'lib/world-drama-lines.js'});

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),{text,bank}=readBank(),hash=bankHash(bank);
 if(args.includes('--write')){
  const next=/"contentHash": "[0-9a-f]*"/.test(text)?text.replace(/"contentHash": "[0-9a-f]*"/,`"contentHash": "${hash}"`):text.replace(/("status": "[^"]*",)/,`$1\n  "contentHash": "${hash}",`);
  if(next===text&&!/"contentHash": "/.test(text))throw new Error('contentHash를 넣을 자리("status" 줄)를 찾지 못했다');
  writeFileSync(BANK_FILE,next);console.log(`contentHash ${hash}`);
 }
 const current=JSON.parse(readFileSync(BANK_FILE,'utf8')).contentHash;
 if(current!==hash){console.error(`contentHash가 낡았어요: 파일 ${current} · 내용 ${hash}. --write로 고친 뒤 --talk로 서버 사본도 다시 만드세요.`);process.exit(1);}
 const talk=args.indexOf('--talk');
 if(talk>=0){
  const dir=args[talk+1];if(!dir||dir.startsWith('--'))throw new Error('--talk 다음에 SYNK-talk 폴더를 주세요');
  const judgeCopy=judgeModule();
  await checkJudgeExports(judgeCopy);
  const lines=dramaLines(await readEpisodes(),{onStale:id=>console.error(`알림: 대사 ${id}는 검수 뒤 내용이 바뀌어 통과가 풀렸다(draft로 싣는다) — node tools/topik-review.mjs 준비 <이름> --드라마 ${id}로 다시 검수`)});
  const choice=args.indexOf('--previous');
  if(choice>=0&&(!args[choice+1]||args[choice+1].startsWith('--')))throw new Error('--previous 다음에 앞 은행 파일이나 none을 주세요');
  const before=previousBank(choice>=0?args[choice+1]:null,{now:linesHash(lines)}),held=Object.keys(lessonVersions()),previous=previousOf(lines,before,held);
  const out={[TALK_FILES.core]:coreModule(),[TALK_FILES.items]:itemsModule(bank),[TALK_FILES.judge]:judgeCopy,[TALK_FILES.lines]:linesModule(lines,previous)};
  console.log(`드라마 대사 ${lines.length} · 통과 ${lines.filter(l=>l.review.status==='passed').length} · LINES_HASH ${linesHash(lines)}`);
  console.log(previous?`함께 받는 앞 판 ${previous.version} · 그대로인 줄 ${previous.ids.length}`:'함께 받는 앞 판 없음 — 앞 판을 쥔 창은 말하기 판정이 꺼진다');
  for(const old of previous?.older||[])console.log(`함께 받는 더 옛 판 ${old.version} · 그대로인 줄 ${old.ids.length}`);
  const lost=droppedVersions(linesHash(lines),previous,held);
  if(lost.length)throw new Error(`공개 강의가 쥔 대사 판 ${lost.join(', ')}을 이 은행이 받지 않는다 — 올리는 순간 그 화의 판정이 꺼진다. 그 판을 받던 은행을 --previous로 주세요`);
  const dropped=before&&before.LINES_HASH!==linesHash(lines)?before.LINES.filter(line=>!previous?.ids.includes(line.id)).map(line=>line.id):[];
  if(dropped.length)console.error(`알림: 앞 판 ${before.LINES_HASH}에서 글이나 판정 명세가 바뀌었거나 없어진 줄 ${dropped.join(', ')} — 앞 판을 쥔 창이 이 줄을 말하면 ITEM_CHANGED가 난다`);
  let stale=0;
  for(const [rel,content] of Object.entries(out)){
   const file=join(resolve(dir),rel);
   if(args.includes('--check')){let now='';try{now=lf(readFileSync(file,'utf8'));}catch{}if(now!==content){stale++;console.error(`낡음: ${rel}`);}else console.log(`같음: ${rel}`);}
   else{writeFileSync(file,content);console.log(`wrote ${file}`);}
  }
  if(stale)process.exit(1);
 }else console.log(`contentHash ${hash} 맞음`);
}
