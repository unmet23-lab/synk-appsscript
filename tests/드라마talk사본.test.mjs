// 드라마 말하기 talk 사본(2026-10-31) — tools/build-world-speaking-talk.mjs가 SYNK-talk world-speaking에 싣는 두 생성물.
// 판정 사본이 정본(tools/lib/드라마판정.mjs)과 같은 답을 내는지, 대사 은행이 대본 그대로인지, 옮기지 못하는 꼴에서 멈추는지 본다.
// SYNK_TALK_ROOT를 주면 그 talk 작업본의 사본이 지금 원본에서 만든 것과 바이트까지 같은지도 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {judgeModule,judgeExports,checkJudgeExports,dramaLines,readEpisodes,linesModule,linesHash,previousBank,previousOf,lessonVersions,answerSecOf,TALK_FILES,JUDGE_FILE} from '../tools/build-world-speaking-talk.mjs';
import * as judge from '../tools/lib/드라마판정.mjs';
import {syllables} from '../tools/lib/말하기피드백.mjs';
import {dramaReviewRows,dramaSpecOf,dramaSpecUnit,dramaSpecHash} from '../tools/lib/drama-spec-review-unit.mjs';
import {자리사람} from '../experiences/drama/s1/인물표.mjs';
import {여섯호칭,이름,본보기줄,원문명세,본보기편,어절꼴,칸표경우,문예} from './fixtures/부르는말-본보기.mjs';

// 생성된 CommonJS를 정본 피드백 핵심의 syllables로 불러 본다(talk에서는 world-speaking-feedback.js 사본이 준다).
const load=source=>{
 const module={exports:{}};
 vm.runInNewContext(source,{module,exports:module.exports,require:name=>{assert.equal(name,'./world-speaking-feedback.js');return {syllables};}},{filename:'world-drama-judge.js'});
 return module.exports;
};

test('판정 사본: CommonJS로 옮겨 정본의 이름을 모두 내보내고, 같은 글에 정본과 같은 판정을 낸다', async()=>{
 const source=judgeModule();
 assert.doesNotMatch(source,/^\s*(import|export)\b/m);
 const copy=load(source);
 assert.deepEqual(Object.keys(copy).sort(),Object.keys(judge).sort());
 const lines=dramaLines(await readEpisodes());
 const heard=['아직 낯설지만 조금씩 익숙해지고 있어.','안녕하세요.','네, 선배님! 그런데 혹시 화장실이 어디에 있는지 아세요?','','I am a new student'];
 // vm 안에서 만든 객체는 원형이 달라 JSON으로 견준다.
 const plain=value=>JSON.parse(JSON.stringify(value));
 for(const line of lines)for(const transcript of [line.line,...heard])
  assert.deepEqual(plain(copy.judgeLine(line.spec,{transcript,seconds:6})),plain(judge.judgeLine(line.spec,{transcript,seconds:6})),`${line.id} ${transcript}`);
 assert.deepEqual(plain(copy.nextTake({result:copy.judgeLine(lines[0].spec,{transcript:'',seconds:3}),attempt:0,unheard:3})),plain(judge.nextTake({result:judge.judgeLine(lines[0].spec,{transcript:'',seconds:3}),attempt:0,unheard:3})));
});

test('판정 사본은 옮길 수 없는 꼴에서 멈추고, 한 줄에 여럿인 선언은 띄어 써도 이름을 모두 모은다 — 빌드는 정본 export와 이름이 다르면 멈춘다(GPT 2차 검수 GA1)', async()=>{
 await checkJudgeExports();
 const header="import {syllables} from './말하기피드백.mjs';\n";
 assert.deepEqual(judgeExports(judgeModule(header+'export const FIRST = 1, SECOND = 2;\n')),['FIRST','SECOND']);
 await assert.rejects(checkJudgeExports(judgeModule(fs.readFileSync(JUDGE_FILE,'utf8')+'\nexport const EXTRA=1;\n')),/export가 정본과 다르다/);
 const text=fs.readFileSync(JUDGE_FILE,'utf8');
 assert.throws(()=>judgeModule(`import {x} from './다른.mjs';\n${text}`),/syllables 하나만/);
 assert.throws(()=>judgeModule(`${text}\nexport default 1;\n`),/옮기지 못하는/);
});

test('대사 은행: 시즌 1 여덟 편을 차례로 싣고 1화는 학생 줄 9(scene) + 처음 보는 대사 9(unseen — t9는 11-02 시범판 새 상황), 판정 명세는 대본 그대로 · 검수 상태는 대본의 검수지문이 지금 내용과 같은 줄만 passed · 녹음 상한 8~30초', async()=>{
 const episodes=await readEpisodes(),lines=dramaLines(episodes);
 // 12-08: 부르는 말 표가 있는 줄은 원문 줄 대신 칸 여덟을 펼친 항목(줄 id 뒤에 칸 이름)으로 싣는다(아래 본보기 시험). 검수 상태는 원문 줄의 것이다.
 const rows=episodes.flatMap(ep=>dramaReviewRows(ep).flatMap(entry=>(dramaSpecOf(entry).부르는말==null?[entry.row.id]
  :judge.CALL_CELLS.map(cell=>judge.callCellId(entry.row.id,cell))).map(id=>({id,entry,ep}))));
 // 12-05: 2~8화를 이었다(2~8화 줄 수와 꼴은 tests/drama-s1-ep02-08.test.mjs가 본다).
 assert.deepEqual(episodes.map(ep=>ep.id),['s1e01','s1e02','s1e03','s1e04','s1e05','s1e06','s1e07','s1e08']);
 assert.deepEqual([...new Set(lines.map(l=>l.episode))],episodes.map(ep=>ep.id),'회차 차례대로 싣는다');
 const first=lines.filter(l=>l.episode==='s1e01');
 assert.deepEqual([first.filter(l=>l.kind==='scene').length,first.filter(l=>l.kind==='unseen').length],[9,9]);
 assert.deepEqual(lines.map(l=>l.id),rows.map(r=>r.id));
 for(const [i,line] of lines.entries()){
  assert.deepEqual(judge.checkSpec(line.spec),[],line.id);
  const {entry,ep}=rows[i];
  assert.equal(line.review.status,entry.row.검수==='passed'&&entry.row.검수지문===dramaSpecHash(dramaSpecUnit(entry,ep.id))?'passed':'draft',line.id);
  assert.equal(line.answerSec,answerSecOf(line.line));
  assert.ok(line.answerSec>=8&&line.answerSec<=30,line.id);
 }
 assert.equal(answerSecOf('네'),8);assert.equal(answerSecOf('가'.repeat(80)),30);
 assert.match(linesHash(lines),/^[0-9a-f]{16}$/);
 assert.match(linesModule(lines),new RegExp(`LINES_HASH = "${linesHash(lines)}"`));
});

test('검수 관문: 검수:passed와 지금 내용의 검수지문이 함께 있을 때만 passed로 싣고, 지문이 다르거나 없거나 검수 값이 passed가 아니면 draft(지문이 다르면 알린다)', async()=>{
 const [ep]=await readEpisodes();
 const entry=dramaReviewRows(ep).find(e=>e.row.id==='s1e01-t4'),hash=dramaSpecHash(dramaSpecUnit(entry,ep.id));
 const withRow=row=>({...ep,처음보는대사:ep.처음보는대사.map(r=>r.id==='s1e01-t4'?row:r)});
 const statusOf=(row,stale=[])=>dramaLines([withRow(row)],{onStale:id=>stale.push(id)}).find(l=>l.id==='s1e01-t4').review.status;
 const {검수:_a,검수지문:_b,...bare}=entry.row;
 assert.equal(statusOf({...bare,검수:'passed',검수지문:hash}),'passed');
 const stale=[];
 assert.equal(statusOf({...bare,검수:'passed',검수지문:'0'.repeat(16)},stale),'draft','지문이 다르면 draft');
 assert.deepEqual(stale,['s1e01-t4'],'지문이 다르면 알린다');
 assert.equal(statusOf({...bare,검수:'passed'}),'draft','지문이 없으면 draft');
 assert.equal(statusOf({...bare,검수:'pass',검수지문:hash}),'draft','검수 값이 passed가 아니면 draft');
 assert.equal(statusOf({...bare,검수지문:hash}),'draft','검수 값이 없으면 draft');
 // 지문은 명세 · 대사 · 판정 판을 덮는다 — 명세를 고치면 같은 지문으로는 통과가 풀린다.
 const changed={...bare,검수:'passed',검수지문:hash,명세:{...bare.명세,minSyllables:(bare.명세.minSyllables||6)+1}};
 assert.equal(statusOf(changed),'draft','명세를 고치면 통과가 풀린다');
 assert.equal(statusOf({...bare,검수:'passed',검수지문:hash,말:bare.말.replace('복사실','복사실이')}),'draft','대사를 고치면 통과가 풀린다');
 // 처음 보는 대사의 판정 명세에는 free가 붙고, 장면 대사에는 붙지 않는다(drama-judge-4).
 const lines=dramaLines([ep]);
 assert.ok(lines.filter(l=>l.kind==='unseen').every(l=>l.spec.free===true));
 assert.ok(lines.filter(l=>l.kind==='scene').every(l=>!('free' in l.spec)));
});

test('칸 명세를 통과하지 못하는 대사가 하나라도 있으면 사본을 만들지 않는다(조용히 빼지 않는다)', async()=>{
 const [ep]=await readEpisodes();
 const broken={...ep,처음보는대사:[...ep.처음보는대사,{id:'s1e01-bad',말:'괜찮아요.',명세:{to:'staff',keys:[{word:'없는 말'}]}}]};
 assert.throws(()=>dramaLines([broken]),/s1e01-bad 칸 명세 문제/);
 assert.throws(()=>dramaLines([ep,ep]),/겹친다/);
});

test('8판 사본도 한글 수사, 반대 방향, 절의 순서를 정본과 똑같이 판정한다',()=>{
 const copy=load(judgeModule());
 const spec={line:'아침에는 30명으로 늘었고 저녁에는 10명으로 줄었어요.',keys:[],orderedPairs:[['아침','30명'],['저녁','10명']]};
 for(const [transcript,sure] of [
  ['아침에는 삼십 명으로 늘었고 저녁에는 열 명으로 줄었어요.',true],
  ['아침에는 삼십 명으로 줄었고 저녁에는 열 명으로 늘었어요.',false],
  ['아침에는 열 명으로 늘었고 저녁에는 삼십 명으로 줄었어요.',false],
  ['저녁에는 열 명으로 줄었고 아침에는 삼십 명으로 늘었어요.',false],
 ]){
  const result=copy.judgeLine(spec,{transcript});
  assert.equal(result.sure,sure,transcript);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),judge.judgeLine(spec,{transcript}));
 }
});

// 실제 talk 작업본은 운영에 올린 판에 머문다(2026-12-04 기준 7판). 다음 판을 올리기 전에는 지금 원본과 같을 수 없어, 늘 도는 시험은 빌더가
// 임시 폴더에 쓴 사본을 본다. 올릴 때는 SYNK_TALK_ROOT로 실제 작업본을 주거나 --talk <talk 폴더> --check로 대조한다.
test('빌더가 talk에 쓴 드라마 두 사본은 지금 원본에서 만든 것과 바이트까지 같고, 달라지면 --check가 그 파일을 대고 멈춘다(SYNK_TALK_ROOT를 주면 그 작업본도 견준다)', async t=>{
 const made=fs.mkdtempSync(path.join(os.tmpdir(),'synk-talk-copy-'));
 t.after(()=>fs.rmSync(made,{recursive:true,force:true}));
 fs.mkdirSync(path.join(made,'lib'));
 const builder=fileURLToPath(new URL('../tools/build-world-speaking-talk.mjs',import.meta.url));
 const build=(...args)=>spawnSync(process.execPath,[builder,'--talk',made,...args],{encoding:'utf8',windowsHide:true});
 const wrote=build();
 assert.equal(wrote.status,0,wrote.stderr);
 const lines=dramaLines(await readEpisodes()),want={[TALK_FILES.judge]:judgeModule(),[TALK_FILES.lines]:linesModule(lines,previousOf(lines,previousBank(null,{now:linesHash(lines)}),Object.keys(lessonVersions())))};
 for(const talk of [made,process.env.SYNK_TALK_ROOT].filter(Boolean))for(const [rel,content] of Object.entries(want))
  assert.equal(fs.readFileSync(path.join(talk,rel),'utf8').replace(/\r\n/g,'\n'),content,`${rel} — node tools/build-world-speaking-talk.mjs --talk ${talk}`);
 const same=build('--check');
 assert.equal(same.status,0,same.stderr);
 fs.appendFileSync(path.join(made,TALK_FILES.judge),'\n');
 const stale=build('--check');
 assert.equal(stale.status,1);
 assert.match(stale.stderr,/낡음: lib\/world-drama-judge\.js/);
});

// ── 부르는 말 표(2026-12-08, WORLD 그룹 합류 설계 docs/WORLD_그룹합류_설계_20261207.md 5절 판정기 줄 · 7절 「부르는 말 판정」) ──
// 대본에 표 있는 줄이 아직 없어도 돌도록 시험 안의 본보기 줄(tests/fixtures/부르는말-본보기.mjs, 계약 3의 꼴)로 본다.
test('대사 은행: 부르는 말 표가 있는 줄은 원문 줄 id 없이 칸 여덟(문 둘과 addr · team 짝 넷)을 펼친 항목으로 싣고, 상대 이름은 그 팀 인물표에서, 검수 상태는 원문 줄의 것을 따른다',()=>{
 // 본보기의 상대 이름이 인물표와 같아야 판정기 시험과 같은 칸을 본다.
 for(const team of ['rivet','noctin'])for(const [자리,name] of Object.entries(이름[team]))assert.equal(자리사람(team,자리).이름,name,`${team} ${자리}`);
 const greet=dramaReviewRows(본보기편()).find(entry=>entry.row.id==='x-call-greet');
 const rows=본보기줄().map(row=>row.id==='x-call-greet'?{...row,검수:'passed',검수지문:dramaSpecHash(dramaSpecUnit(greet,'s1e05'))}
  :row.id==='x-call-visual'?{...row,검수:'passed',검수지문:'0'.repeat(16)}:row);
 const stale=[],lines=dramaLines([본보기편(rows)],{onStale:id=>stale.push(id)});
 assert.deepEqual(stale,['x-call-visual'],'검수 뒤 고친 표 줄은 원문 줄 id로 한 번 알린다');
 assert.equal(lines.length,rows.length*judge.CALL_CELLS.length);
 for(const row of rows){
  assert.equal(lines.some(line=>line.id===row.id),false,`원문 줄 id ${row.id}는 은행에 없다`);
  const raw=원문명세(row.id),items=lines.filter(line=>line.id.startsWith(`${row.id}:`));
  assert.deepEqual(items.map(line=>line.id),judge.CALL_CELLS.map(cell=>judge.callCellId(row.id,cell)));
  for(const [i,cell] of judge.CALL_CELLS.entries()){
   const item=items[i],label=item.id;
   assert.match(item.id,/^[a-zA-Z0-9_.:-]{1,120}$/);
   assert.deepEqual(item.spec,{...judge.expandCallCell(raw,{...cell,name:자리사람(cell.team,raw.상대).이름}),id:item.id},label);
   assert.deepEqual([item.episode,item.kind,item.to,item.line,item.answerSec],['s1e05','scene',raw.to,item.spec.line,answerSecOf(item.spec.line)],label);
   assert.equal(item.review.status,row.id==='x-call-greet'?'passed':'draft',label);
   assert.deepEqual(judge.checkSpec(item.spec),[],label);
  }
 }
 // 5화 리더 첫 답: 아이돌 문은 칸에 따라 언니 · 형 · 선배, 배우 문은 네 칸 모두 선배님으로 시작한다. 막내 답에는 호칭이 없다.
 const lineOf=id=>lines.find(line=>line.id===id);
 assert.deepEqual(judge.CALL_CELLS.map(cell=>lineOf(judge.callCellId('x-call-leader',cell)).line),
  ['언니, 내일 3시에 갈게요.','형, 내일 3시에 갈게요.','선배, 내일 3시에 갈게요.','선배, 내일 3시에 갈게요.',
   '선배님, 내일 3시에 갈게요.','선배님, 내일 3시에 갈게요.','선배님, 내일 3시에 갈게요.','선배님, 내일 3시에 갈게요.']);
 assert.ok(lines.filter(line=>line.id.startsWith('x-call-maknae:')).every(line=>line.line==='그래, 우리 말 놓자.'&&!line.spec.calls.length));
 assert.deepEqual([lineOf('x-call-leader:idol.hyeong.noctin').spec.callName,lineOf('x-call-maknae:actor.eonni.rivet').spec.callName],['태혁','윤슬']);
 // 표가 없는 줄은 섞여 있어도 지금처럼 원문 그대로 싣는다.
 const ep=본보기편();
 const mixed=dramaLines([{...ep,촬영일:[...ep.촬영일,{줄:[{누가:'리더',말:'내일 봐요.'},{누가:'학생',id:'x-plain',말:'교수님, 안녕하세요.',명세:{to:'professor',keys:[{word:'안녕하세요'}]}}]}]}]);
 assert.deepEqual(mixed.at(-1).spec,{id:'x-plain',line:'교수님, 안녕하세요.',to:'professor',keys:[{word:'안녕하세요'}]});
 assert.equal(mixed.at(-1).id,'x-plain');
});

test('부르는 말: talk 은행의 칸 항목을 판정 사본에 넣으면 두 표와 문을 적은 예에 판정기에 칸 펼치기로 넣은 것과 같은 답을 내고, 펼치지 않은 표 명세는 사본도 판정하지 않고 던진다',()=>{
 const copy=load(judgeModule()),plain=value=>JSON.parse(JSON.stringify(value));
 const lines=dramaLines([본보기편()]),item=id=>lines.find(line=>line.id===id);
 // 문을 적은 예: 서버가 line_id로 찾는 은행 항목으로 사본을 돌린 답 = 판정기에 칸 펼치기로 넣은 답 = 예의 기대.
 for(const [id,door,addr,team,said,want] of 문예){
  const cellId=judge.callCellId(id,{door,addr,team}),bank=item(cellId),raw=원문명세(id),label=`${cellId}: ${said}`;
  assert.ok(bank,cellId);
  const direct={...judge.expandCallCell(raw,{door,addr,team,name:이름[team][raw.상대]}),id:cellId};
  const fromCopy=plain(copy.judgeLine(bank.spec,{transcript:said,seconds:6}));
  assert.deepEqual(fromCopy,plain(judge.judgeLine(direct,{transcript:said,seconds:6})),label);
  assert.equal(fromCopy.verdict==='pass'?'pass':fromCopy.note?.kind,want,label);
 }
 // 첫 표(어절 꼴)와 둘째 표(칸)도 사본이 정본과 같은 답을 낸다.
 for(const h of 여섯호칭)for(const [said,counted] of 어절꼴(h)){
  const spec={calls:[h],wrongCalls:[],callName:'카린'},fromCopy=plain(copy.callCheck(spec,said));
  assert.deepEqual(fromCopy,judge.callCheck(spec,said),`${h}: ${said}`);
  assert.deepEqual(fromCopy.heard,counted?[h]:[],`${h}: ${said}`);
 }
 for(const [h,column,,calls,wrongCalls,said,want,compare] of 칸표경우()){
  const spec={id:'x-call-table',line:calls.length?`${calls[0]}, 내일 3시에 갈게요.`:'내일 3시에 갈게요.',to:'senior',keys:[{word:'내일'},{word:'갈게요'}],
   calls,wrongCalls,callName:'카린',names:['카린']};
  for(const transcript of [said,compare].filter(text=>text!==undefined))
   assert.deepEqual(plain(copy.judgeLine(spec,{transcript})),plain(judge.judgeLine(spec,{transcript})),`${h} ${column}: ${transcript}`);
  const result=copy.judgeLine(spec,{transcript:said});
  assert.equal(result.verdict==='pass'?'pass':result.note?.kind,want,`${h} ${column}: ${said}`);
 }
 // 두 표를 은행 항목 그대로에도 돌린다: 항목마다 여섯 호칭이 그 칸의 받는 말 · 받지 않는 말 · 어느 쪽도 아님 가운데 어디인지에 따라 둘째 표의 답을 내고,
 // 첫 표의 어절 꼴로 부른 답도 사본과 판정기가 같다(대본 줄은 칸 펼치기로 판정기에 바로 넣은 명세와 견준다).
 for(const bank of lines){
  const id=bank.id.slice(0,bank.id.indexOf(':')),raw=원문명세(id),cell=judge.CALL_CELLS.find(c=>judge.callCellId(id,c)===bank.id);
  const direct={...judge.expandCallCell(raw,{...cell,name:이름[cell.team][raw.상대]}),id:bank.id};
  const {calls,wrongCalls,callName}=bank.spec,rest=calls.length?bank.line.slice(calls[0].length+2):bank.line;
  for(const h of 여섯호칭){
   const column=calls.includes(h)?'받는 말':wrongCalls.includes(h)?'받지 않는 말':'어느 쪽도 아님',label=`${bank.id} ${h} ${column}`;
   for(const transcript of [`${h}, ${rest}`,rest,...(calls.length?[`${calls[0]}, ${h}, ${rest}`]:[])])
    assert.deepEqual(plain(copy.judgeLine(bank.spec,{transcript,seconds:6})),plain(judge.judgeLine(direct,{transcript,seconds:6})),`${label}: ${transcript}`);
   const noteOf=transcript=>copy.callCheck(bank.spec,transcript).note?.kind??null;
   assert.equal(noteOf(`${h}, ${rest}`),{'받는 말':null,'받지 않는 말':'call-wrong','어느 쪽도 아님':'call-unheard'}[column],label);
   if(calls.length)assert.equal(noteOf(`${calls[0]}, ${h}, ${rest}`),column==='받지 않는 말'?'call-wrong':null,`${label} — 받는 말과 함께`);
   assert.equal(noteOf(rest),calls.length?'call-unheard':null,`${bank.id} 호칭 없이`);
   for(const [form,counted] of 어절꼴(h,callName)){
    const fromCopy=plain(copy.callCheck(bank.spec,form));
    assert.deepEqual(fromCopy,judge.callCheck(direct,form),`${label}: ${form}`);
    assert.equal(fromCopy.heard.includes(h),counted&&column!=='어느 쪽도 아님',`${label}: ${form}`);
   }
  }
 }
 // 사본의 칸 펼치기도 정본과 같은 명세를 낸다.
 for(const row of 본보기줄())for(const cell of judge.CALL_CELLS){
  const raw=원문명세(row.id),name=이름[cell.team][raw.상대];
  assert.deepEqual(plain(copy.expandCallCell(raw,{...cell,name})),plain(judge.expandCallCell(raw,{...cell,name})),`${row.id} ${cell.door} ${cell.team} ${cell.addr}`);
 }
 // 펼치지 않은 표 명세는 사본도 판정하지 않고 던진다(vm 안의 TypeError라 이름과 글로 본다).
 for(const row of 본보기줄())for(const transcript of ['언니, 내일 3시에 갈게요.',''])
  assert.throws(()=>copy.judgeLine(원문명세(row.id),{transcript}),error=>error.name==='TypeError'&&/부르는말 표가 있는 명세는 칸 펼치기/.test(error.message),row.id);
});

test('부르는 말 표는 검수 지문에 든다: 표의 한 칸, 규칙판, 상대만 바꿔도 그 줄의 지문이 바뀐다',()=>{
 const hashOf=edit=>{
  const row=edit(structuredClone(본보기줄().find(r=>r.id==='x-call-leader')));
  const ep={id:'s1e05',촬영일:[{줄:[{누가:'리더',말:'{이름}, 왔어?'},row]}],처음보는대사:[]};
  return dramaSpecHash(dramaSpecUnit(dramaReviewRows(ep)[0],ep.id));
 };
 const base=hashOf(row=>row);
 assert.equal(hashOf(row=>row),base);
 assert.notEqual(hashOf(row=>{row.명세.부르는말.아이돌.rivet.언니.wrongCalls.pop();return row;}),base,'한 칸');
 assert.notEqual(hashOf(row=>{row.명세.부르는말.배우.noctin.선배.calls=['선배'];return row;}),base,'다른 칸');
 assert.notEqual(hashOf(row=>{row.명세.부르는말.규칙판='call-rules-2';return row;}),base,'규칙판');
 assert.notEqual(hashOf(row=>{row.명세.상대='비주얼';return row;}),base,'상대');
});

test('부르는 말 표가 있는 줄의 상대가 멤버 자리 키 하나가 아니거나, 표가 checkSpec을 통과하지 못하거나, 칸 항목 id가 줄 id 글자를 벗어나면 은행을 만들지 않는다',()=>{
 const 편=edit=>본보기편(본보기줄().map(row=>row.id==='x-call-leader'?edit(structuredClone(row)):row));
 assert.throws(()=>dramaLines([편(row=>{row.명세.상대='정실장';return row;})]),/대사 x-call-leader: 부르는 말 표는 상대가 멤버 자리 키 하나/);
 assert.throws(()=>dramaLines([편(row=>{row.명세.부르는말.규칙판='call-rules-0';return row;})]),/대사 x-call-leader 칸 명세 문제 — .*규칙판\(call-rules-0\)/);
 assert.throws(()=>dramaLines([편(row=>{row.말='언니, 내일 3시에 갈게요.';return row;})]),/대사 x-call-leader 칸 명세 문제 — .*호칭 자리/);
 assert.throws(()=>dramaLines([편(row=>{row.id='한글-줄';return row;})]),/칸 항목 id가 줄 id 글자/);
 assert.throws(()=>dramaLines([본보기편(),본보기편()]),/겹친다/);
});
