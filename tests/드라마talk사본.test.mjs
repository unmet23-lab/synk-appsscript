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
import {judgeModule,judgeExports,checkJudgeExports,dramaLines,readEpisodes,linesModule,linesHash,answerSecOf,TALK_FILES,JUDGE_FILE} from '../tools/build-world-speaking-talk.mjs';
import * as judge from '../tools/lib/드라마판정.mjs';
import {syllables} from '../tools/lib/말하기피드백.mjs';
import {dramaReviewRows,dramaSpecUnit,dramaSpecHash} from '../tools/lib/drama-spec-review-unit.mjs';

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
 const rows=episodes.flatMap(ep=>dramaReviewRows(ep).map(entry=>({entry,ep})));
 // 12-05: 2~8화를 이었다(2~8화 줄 수와 꼴은 tests/drama-s1-ep02-08.test.mjs가 본다).
 assert.deepEqual(episodes.map(ep=>ep.id),['s1e01','s1e02','s1e03','s1e04','s1e05','s1e06','s1e07','s1e08']);
 assert.deepEqual([...new Set(lines.map(l=>l.episode))],episodes.map(ep=>ep.id),'회차 차례대로 싣는다');
 const first=lines.filter(l=>l.episode==='s1e01');
 assert.deepEqual([first.filter(l=>l.kind==='scene').length,first.filter(l=>l.kind==='unseen').length],[9,9]);
 assert.equal(lines.length,rows.length);
 for(const [i,line] of lines.entries()){
  assert.deepEqual(judge.checkSpec(line.spec),[],line.id);
  const {entry,ep}=rows[i];
  assert.equal(entry.row.id,line.id);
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
 const want={[TALK_FILES.judge]:judgeModule(),[TALK_FILES.lines]:linesModule(dramaLines(await readEpisodes()))};
 for(const talk of [made,process.env.SYNK_TALK_ROOT].filter(Boolean))for(const [rel,content] of Object.entries(want))
  assert.equal(fs.readFileSync(path.join(talk,rel),'utf8').replace(/\r\n/g,'\n'),content,`${rel} — node tools/build-world-speaking-talk.mjs --talk ${talk}`);
 const same=build('--check');
 assert.equal(same.status,0,same.stderr);
 fs.appendFileSync(path.join(made,TALK_FILES.judge),'\n');
 const stale=build('--check');
 assert.equal(stale.status,1);
 assert.match(stale.stderr,/낡음: lib\/world-drama-judge\.js/);
});
