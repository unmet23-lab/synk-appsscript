'use strict';
/*
 * 기획부 「사업계획서」(사업계획서_설계.md). 넣기 → 읽기 → 메모 고치기 → 새 파일로 저장.
 * 파일 읽기와 쓰기는 이 본체가 하고, AI는 tools.turn(도구 없는 차례)으로 칸만 채운다.
 * 저장 자리: features/bizplan/<부서>/list.json(손님이 고른 것), state.json(고름), reads/<시각>-<업무>.json(읽은 결과),
 *   draft.json(계획서가 없을 때 손님이 직접 쓴 일곱 장, 설계 14.2), scores/<시각>-<업무>.json(심사위원 점수, 설계 14.3),
 *   compose/<시각>-<업무>.json(솔리오가 지은 계획서의 판, 설계 14.4 「짓기의 약속」)
 */
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const fsSync=require('./write-guard.cjs').fs;
// 확정(잇기 · 지우기)은 동기로 한다. 시험은 io에 같은 이름의 Sync 함수를 넣어 바꾼다
const syncOf=(io,name)=>io[name+'Sync']||fsSync[name+'Sync'];
const ox=require('./office-ooxml.cjs');
const ck=require('./office-bizplan-check.cjs');
const sc=require('./office-bizplan-score.cjs');
const cp=require('./office-bizplan-compose.cjs');
const rd=require('./office-bizplan-read.cjs');
const docx=require('./office-bizplan-docx.cjs');
const hwpx=require('./office-bizplan-hwpx.cjs');
const {hwpDocument}=require('./office-bizplan-hwp.cjs');
const {pdfDocument}=require('./office-bizplan-pdf.cjs');

const fail=(code,detail)=>Object.assign(new Error(code),{code,...(detail?{detail}:{})});
// 여러 파일을 놓으면 원본 서식을 살려 저장할 수 있는 문서부터 계획서로 고른다.
const PLAN_EXTENSIONS=Object.freeze(['.docx','.hwpx','.hwp','.pdf','.md','.txt']);
const DATA_EXT=new Set(['.txt','.md','.csv','.docx','.xlsx']);
const readOnlyPlan=kind=>kind==='pdf'||kind==='hwp';
const isReadOnly=plan=>readOnlyPlan(plan.kind)||plan.signed===true||plan.doc?.signed===true;
const localFormat=ext=>['.hwpx','.hwp','.pdf'].includes(ext);
const LIMIT={planBytes:10*1024*1024,planChars:200000,dataBytes:5*1024*1024,dataChars:400000,dataFiles:10,criteria:4000,userText:2000,reads:5,scores:5,compose:20,writeChapter:4000};
/* 직접 쓰기의 일곱 장(설계 14.2, 쓰기 시안의 물음과 같은 차례) */
const CHAPTERS=['문제 인식','해결책','고객과 시장','경쟁과 차별점','비즈니스 모델','팀','실행 계획과 자금'];
const DRAFT_TITLE='# 사업계획서 초안';
const chapterHead=k=>`## ${String(k+1).padStart(2,'0')} ${CHAPTERS[k]}`;
// Codex는 생각 깊이를 낮춰 부른다(11-23 실측: 같은 차례가 174초 → 68초, 답의 꼴은 같음). 한 차례 5분, 한 번 읽기 20분
const TURN_MS=300_000,RUN_MS=20*60_000,EFFORT='low';
// 짓기 차례는 답이 길어 따로 8분을 둔다(설계 검토 bizplan-compose-design 9)
const COMPOSE_MS=480_000;
// 모든 쪽에서 근거를 찾은 글이 없으면 판을 남기지 않는다(GPT 검수 GA4)
const EMPTY_TEXT='계획서를 짓지 못했습니다. 근거를 찾은 글이 없었습니다. 다시 만들어 주세요.';
const notesSchema=require('./office-bizplan.schema.json');
const itemsSchemaBase=require('./office-bizplan-items.schema.json');
const sha=buf=>createHash('sha256').update(buf).digest('hex');
const stamp=t=>new Date(t).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');

/* ── 파일 읽기 ── */
function decodeText(buf){
  let t=buf.toString('utf8').replace(/^﻿/,'');
  const bad=(t.match(/�/g)||[]).length;
  if(bad>8&&bad>t.length/200){try{t=new TextDecoder('euc-kr').decode(buf);}catch{}}
  return t;
}
async function readFileLimited(io,file,max){
  const readError=e=>fail(['ENOENT','EISDIR'].includes(e.code)?'PLAN_MISSING':'PLAN_READ');
  const checkedStat=st=>{
    if(!st.isFile())throw fail('PLAN_MISSING');
    if(st.size>max)throw fail('TOO_BIG');
    return {size:st.size,mtimeMs:Math.round(st.mtimeMs)};
  };
  // 앞 판의 읽기 전용 I/O 어댑터도 지원한다. 실제 디스크에서는 같은 핸들로 제한해 읽는다.
  if(typeof io.open!=='function'){
    const stat=checkedStat(await io.stat(file).catch(e=>{throw readError(e);}));
    const buf=await io.readFile(file).catch(e=>{throw readError(e);});
    if(buf.length>max)throw fail('TOO_BIG');
    if(buf.length!==stat.size)throw fail('PLAN_READ');
    return {buf,stat};
  }
  const handle=await io.open(file,fsSync.constants.O_RDONLY|fsSync.constants.O_NONBLOCK).catch(e=>{throw readError(e);});
  try{
    const st=checkedStat(await handle.stat());
    // 같은 핸들에서 한 바이트만 더 확인한다. 읽는 동안 파일이 자라도 할당량은 고정이다.
    const buf=Buffer.allocUnsafe(st.size+1);
    let used=0;
    while(used<buf.length){
      const {bytesRead}=await handle.read(buf,used,buf.length-used,used);
      if(!bytesRead)break;
      used+=bytesRead;
    }
    if(used>max)throw fail('TOO_BIG');
    if(used!==st.size)throw fail('PLAN_READ');
    return {buf:buf.subarray(0,used),stat:st};
  }finally{await handle.close();}
}
function paragraphSource(p){
  return {...(p.role?{role:p.role}:{}),...(p.cell?{cell:p.cell}:{}),
    ...(p.pdfRow?{pdfRow:p.pdfRow}:{}),...(p.pdfRows?{pdfRows:p.pdfRows}:{})};
}
async function readPlan(io,file){
  const ext=path.extname(file).toLowerCase();
  if(!PLAN_EXTENSIONS.includes(ext))throw fail('PLAN_FORMAT');
  const {buf,stat}=await readFileLimited(io,file,LIMIT.planBytes);
  if(localFormat(ext)){
    const kind=ext.slice(1);
    const budget={maxChars:LIMIT.planChars};
    const doc=kind==='hwpx'?hwpx.hwpxDocument(buf,budget):kind==='hwp'?hwpDocument(buf,budget):await pdfDocument(buf,budget);
    const paragraphs=doc.paragraphs.map(p=>({text:p.text,level:p.level??null,toc:!!p.toc,inTable:!!p.inTable,
      empty:!p.text.trim(),...paragraphSource(p)}));
    if(paragraphs.reduce((n,p)=>n+p.text.length,0)>LIMIT.planChars)throw fail('PLAN_TOO_LONG');
    return {kind,doc,paragraphs,guides:doc.guides,warnings:doc.warnings||[],sha256:sha(buf),stat,buf};
  }
  if(ext==='.docx'){
    let doc;
    try{doc=ox.docxDocument(buf);}catch(e){throw fail(e.code==='MACRO'?'PLAN_FORMAT':'PLAN_LOCKED');}
    const paragraphs=doc.paragraphs.map(p=>({text:p.text,level:p.level,toc:!!p.toc,inTable:!!p.inTable,empty:!!p.empty}));
    return {kind:'docx',doc,paragraphs,guides:doc.guides,sha256:sha(buf),stat,buf};
  }
  const raw=decodeText(buf);
  const paragraphs=[];
  let at=0;
  for(const line of raw.split('\n')){
    const body=line.replace(/\r$/,'');
    const m=/^(#{1,6})\s/.exec(body);
    paragraphs.push({text:body,level:ext==='.md'&&m?m[1].length-1:null,toc:false,inTable:false,start:at,end:at+body.length});
    at+=line.length+1;
  }
  return {kind:ext==='.md'?'md':'txt',raw,paragraphs,guides:[],sha256:sha(buf),stat,buf};
}
function outlineOf(plan){
  return plan.paragraphs.filter(p=>!p.toc&&p.text.trim()&&
    (p.level!=null||(!p.inTable&&(!p.role||p.role==='body')&&ck.isHeading(p)))).slice(0,12).map(p=>p.text.trim().slice(0,80));
}
async function readData(io,file){
  const ext=path.extname(file).toLowerCase();
  if(!DATA_EXT.has(ext))throw fail('DATA_FORMAT');
  const {buf}=await readFileLimited(io,file,LIMIT.dataBytes).catch(e=>{throw fail(e.code==='TOO_BIG'?'DATA_TOO_BIG':'DATA_MISSING');});
  let lines;
  try{
    if(ext==='.docx'){const d=ox.docxDocument(buf);lines=[...d.paragraphs.map(p=>p.text),...d.guides];}
    else if(ext==='.xlsx')lines=ox.xlsxLines(buf);
    else lines=decodeText(buf).split(/\r?\n/);
  }catch{throw fail('DATA_LOCKED');}
  lines=lines.map(l=>l.replace(/\s+$/,'')).filter(l=>l.trim());
  const text=lines.join('\n');
  return {name:path.basename(file),lines,text,scale:ck.fileScale(text),sha256:sha(buf)};
}

/* ── 저장소 ── */
const files=(store,member,dept)=>{const d=store.dir(member,'bizplan',dept.id);return {d,list:path.join(d,'list.json'),state:path.join(d,'state.json'),reads:path.join(d,'reads'),draft:path.join(d,'draft.json'),scores:path.join(d,'scores'),compose:path.join(d,'compose'),revise:path.join(d,'revise')};};
/* ── 직접 쓴 초안(설계 14.2) ── */
function emptyDraft(){return {chapters:CHAPTERS.map(()=>''),skipped:[],file:null,at:0};}
function validDraft(v){
  return !!v&&typeof v==='object'&&Array.isArray(v.chapters)&&v.chapters.length===CHAPTERS.length&&v.chapters.every(t=>typeof t==='string')&&
    Array.isArray(v.skipped)&&v.skipped.every(k=>Number.isInteger(k)&&k>=0&&k<CHAPTERS.length)&&(v.file===null||typeof v.file?.path==='string'&&typeof v.file?.sha256==='string');
}
/* 쓰던 초안. 없으면 빈 초안. 읽지 못하거나 깨졌으면 쓰는 동작(strict)에서는 멈춘다 — 빈 초안으로 덮어 잃지 않게(GPT 검수 GA6) */
async function loadDraft(store,f,{strict=false}={}){
  const MISSING={};let v;
  try{v=await store.readJson(f.draft,{missing:MISSING});}
  catch(e){if(strict)throw fail(e.code==='BROKEN'?'BROKEN':'STORAGE');return emptyDraft();}
  if(v===MISSING)return emptyDraft();
  if(!validDraft(v)){if(strict)throw fail('BROKEN');return emptyDraft();}
  return v;
}
/* 손님 줄이 장 제목처럼 읽히지 않게 맨 앞 #만 막는다. 장은 솔리오가 쓴 제목 줄로만 가른다 */
function draftMarkdown(d){
  const out=[DRAFT_TITLE,''];
  d.chapters.forEach((t,k)=>{
    out.push(chapterHead(k),'');
    const body=t.replace(/\r\n?/g,'\n').split('\n').map(l=>/^\s*#/.test(l)?'\\'+l.trimStart():l).join('\n').trim();
    if(body)out.push(body,'');
  });
  return out.join('\n');
}
/* 이 계획서가 솔리오가 만든 초안 그대로인가. 그렇다면 장 제목 줄의 자리를 돌려준다 */
/* 솔리오가 만든 초안의 짜임(맨 앞 표제와 차례대로 선 일곱 장 제목 줄)이면 그 자리를 돌려준다.
   draft.json이 없어도(기록 지우기 뒤) 짜임으로 알아본다(GPT 다시 검수 GA6) */
function draftHeads(paragraphs){
  // 표제는 보지 않는다. 손님이 표제에 회사 이름을 넣어도 일곱 장 제목 줄로 알아본다(GPT 다시 검수 r3 GA6)
  const heads=[];let k=0;
  paragraphs.forEach((p,i)=>{if(k<CHAPTERS.length&&p.level!=null&&p.text.trim()===chapterHead(k)){heads.push({i,k});k++;}});
  if(k!==CHAPTERS.length)return null;
  // 첫 장 앞의 표제(장 제목보다 높은 「#」 줄)는 묶음이 아니다. 01장 앞에 손님이 넣은 「## 기업 개요」는 따로 묶음이다(GPT 다시 검수 r4 GA2)
  const level=paragraphs[heads[0].i].level;
  const titles=paragraphs.map((p,i)=>i).filter(i=>i<heads[0].i&&paragraphs[i].level!=null&&paragraphs[i].level<level);
  return {titles,heads,level};
}
function emptyList(){return {plan:null,data:[],criteria:{mode:'default',text:''}};}
function validList(v){
  return v&&typeof v==='object'&&(v.plan===null||typeof v.plan?.path==='string')&&Array.isArray(v.data)&&v.data.every(x=>typeof x?.path==='string')&&
    v.criteria&&['default','pasted'].includes(v.criteria.mode)&&typeof v.criteria.text==='string'&&(v.settings==null||typeof v.settings==='object');
}
/* 손님 설정(설계 14.7 유호님 답). 기본값은 추천안. others: 다른 회사 심사위원도 부르기(기본 끔). marks: 표시 방식, 세 단계 ○ △ ✕(기본) 또는 네 단계 ✓ ○ △ ✕(설계 14.3).
   use: 지은 계획서의 쓰임, 요약본 네 쪽(기본) 또는 제출본. calc: 셈한 숫자를 큰 숫자에 넣기(기본 끔, 설계 14.4 「짓기의 약속」) */
// paper: 내보내는 Word 파일의 바탕(설계 14.7, 4c). 짓기 열쇠와 입력 열쇠에 넣지 않는다
const SETTINGS={others:false,marks:3,use:'summary',calc:false,paper:'white'};
const SETTING_OK={others:v=>typeof v==='boolean',marks:v=>v===3||v===4,use:v=>v==='summary'||v==='submit',calc:v=>typeof v==='boolean',paper:v=>v==='white'||v==='dark'};
/* 심사 기록의 꼴: ○ △ ✕ 표시와 그 기록이 쓴 채점표(rubric). 이 꼴이 아닌 기록(1~5점 개발판, 채점표를 남기기 전 후보)은 예전 판이다.
   두 꼴 모두 커밋 · 배포한 적 없는 작업본에서만 만들어졌다(GPT 검수 3 · 4회차 GA1, 설계 14.3) */
const SCALE='mark3-rubric';
// 제 이름의 설정만 받는다. __proto__ · toString 같은 물려받은 이름은 버린다(GPT 검수 GA4)
const settingsOf=list=>({...SETTINGS,...Object.fromEntries(Object.entries(list?.settings||{}).filter(([k,v])=>Object.hasOwn(SETTING_OK,k)&&SETTING_OK[k](v)))});
/* 심사 기록: 읽기마다 최근 다섯. 이 읽기의 가장 새 기록을 돌려준다 */
async function latestScores(store,f,io,readId){return (await scoresFor(store,f,io,readId))[0];}
/* 이 읽기의 심사 기록 전부(새것부터, 다섯까지) */
async function scoresHistory(store,f,io,readId){
  let names;
  try{names=(await io.readdir(f.scores)).filter(n=>/^\d{8}T\d{6}Z-[0-9a-f-]{36}\.json$/.test(n)).sort().reverse();}catch(e){if(e.code==='ENOENT')return [];throw e;}
  const out=[];
  for(const n of names){try{const r=await store.readJson(path.join(f.scores,n));if(r&&r.id===n.slice(0,-5)&&r.readId===readId)out.push(r);}catch{}}
  return out;
}
/* 이 읽기의 가장 새 심사와 그 앞 심사 */
async function scoresFor(store,f,io,readId){
  let names;
  const out=[];
  try{names=(await io.readdir(f.scores)).filter(n=>/^\d{8}T\d{6}Z-[0-9a-f-]{36}\.json$/.test(n)).sort();}catch(e){if(e.code==='ENOENT')return [null,null];throw e;}
  for(let i=names.length-1;i>=0;i--){
    try{const r=await store.readJson(path.join(f.scores,names[i]));if(r&&r.id===names[i].slice(0,-5)&&r.readId===readId){out.push(r);if(out.length===2)break;}}catch{}
  }
  return [out[0]||null,out[1]||null];
}
/* 이 읽기의 지은 판(새것부터). 판은 짓기 · 말로 고치기를 함께 스무 개까지 둔다(설계 14.4) */
async function composeHistory(store,f,io,readId){
  let names;
  try{names=(await io.readdir(f.compose)).filter(n=>/^\d{8}T\d{6}Z-[0-9a-f-]{36}\.json$/.test(n)).sort().reverse();}catch(e){if(e.code==='ENOENT')return [];throw e;}
  const out=[];
  for(const n of names){try{const r=await store.readJson(path.join(f.compose,n));if(r&&r.id===n.slice(0,-5)&&r.readId===readId&&Array.isArray(r.pages))out.push(r);}catch{}}
  // 시계가 뒤로 가도 새 판이 앞에 서게 판 번호(seq)로 줄 세운다(GPT 검수 GA5)
  return out.sort((a,b)=>(Number(b.seq)||0)-(Number(a.seq)||0)||(Number(b.at)||0)-(Number(a.at)||0));
}
/* 손님 고름의 지문. 지은 뒤 고침이나 넣은 초안을 바꿨는지 본다(설계 14.4 「짓기의 약속」 화면) */
/* 짓기 판의 지문: 손님 고름(고침 · 넣은 초안), 쓰임, 셈, 고른 자료. 지은 뒤 이것이 바뀌었는지 본다(설계 14.4, 설계 검토 bizplan-compose-design 13) */
const composeKey=(state,readId,list)=>{const set=settingsOf(list);return sha(Buffer.from(JSON.stringify({...(state?.readId===readId?{c:state.choices||{},d:state.drafts||{}}:{c:{},d:{}}),
  use:set.use,calc:set.calc,data:(list?.data||[]).map(x=>x.path)}),'utf8')).slice(0,16);};
/* 판이 기댄 입력의 열쇠: 고름 · 넣은 초안 · 고른 자료 경로. 쓰임과 셈은 넣지 않는다. 말로 고치기는 이 열쇠가 지금과 같을 때만 한다(설계 검토 4b P1-3) */
const inputKey=(state,readId,list)=>sha(Buffer.from(JSON.stringify({...(state?.readId===readId?{c:state.choices||{},d:state.drafts||{}}:{c:{},d:{}}),
  data:(list?.data||[]).map(x=>x.path)}),'utf8')).slice(0,16);
/* 손님이 「그대로 두기」한 어긋남의 자료 근거 글(설계 검토 10, GPT 검수 GA1). 고름은 손님 고름(state.choices, 열쇠 「n번호」)에 있다 */
const keptEvidence=(read,state)=>(read.notes||[]).map((n,i)=>({n,c:state.readId===read.id?state.choices?.['n'+i]:null}))
  .filter(({n,c})=>n.kind==='mismatch'&&c?.kind==='keep'&&n.evidence).map(({n})=>({ev:ck.fold(n.evidence).s}));
/* 판 정리. 방금 쓴 판을 빼고 읽지 못한 판, 다른 읽기의 판(읽기 id 차례, 그 안에서 seq), 지금 읽기에서 지금 판의 계보 밖의 판(seq),
   계보의 판(seq) 순으로 지운다. 그래서 되돌리기가 남은 판 안에서 첫 판까지 거슬러 간다(GPT 검수 GA5 · r2 GA10 · r3 GA5, 설계 검토 4b P2-1) */
async function pruneCompose(store,io,f,readId,rec){
  const names=(await io.readdir(f.compose)).filter(n=>n.endsWith('.json')&&n!==rec.id+'.json');
  if(names.length<=LIMIT.compose-1)return;
  const meta=[],byId=new Map();
  for(const n of names){let r=null;try{r=await store.readJson(path.join(f.compose,n));}catch{}meta.push({n,r});if(r&&typeof r.id==='string')byId.set(r.id,r);}
  const line=new Set();for(let id=rec.parent,k=0;id&&k<200&&!line.has(id);k++){line.add(id);id=byId.get(id)?.parent;}
  const rank=({r})=>!r?-2:r.readId!==readId?-1:line.has(r.id)?1:0;
  meta.sort((a,b)=>rank(a)-rank(b)||(String(a.r?.readId||'')<String(b.r?.readId||'')?-1:String(a.r?.readId||'')>String(b.r?.readId||'')?1:0)
    ||(Number(a.r?.seq)||0)-(Number(b.r?.seq)||0)||(Number(a.r?.at)||0)-(Number(b.r?.at)||0));
  for(const x of meta.slice(0,names.length-(LIMIT.compose-1)))await io.rm(path.join(f.compose,x.n),{force:true});
}
async function loadList(store,f){
  const v=await store.readJson(f.list,{missing:emptyList()});
  if(!validList(v))throw fail('BROKEN');
  return v;
}
async function loadState(store,f){
  try{const v=await store.readJson(f.state,{missing:null});return v&&typeof v==='object'?v:{};}catch{return {};}
}
async function latestRead(store,f,io){
  let names;
  try{names=(await io.readdir(f.reads)).filter(n=>/^\d{8}T\d{6}Z-[0-9a-f-]{36}\.json$/.test(n)).sort();}catch(e){if(e.code==='ENOENT')return null;throw e;}
  for(let i=names.length-1;i>=0;i--){
    try{const r=await store.readJson(path.join(f.reads,names[i]));if(r&&r.id===names[i].slice(0,-5))return r;}catch{}
  }
  return null;
}
const itemsOf=list=>list.criteria.mode==='pasted'?ck.pastedItems(list.criteria.text):ck.DEFAULT_ITEMS;

/* ── 화면에 줄 모습 ── */
async function snapshot({store,member,dept,io}){
  const f=files(store,member,dept);
  let list,broken=false;
  try{list=await loadList(store,f);}catch{list=emptyList();broken=true;}
  const read=await latestRead(store,f,io);
  const state=await loadState(store,f);
  const own=read&&state.readId===read.id;
  // 깨진 초안(BROKEN)만 「기록 지우기」 길을 보인다. 잠시 읽지 못한 것(STORAGE)은 지우게 하지 않는다(GPT 다시 검수 r3 GA2)
  let draft,draftBroken=false,draftUnread=false;
  try{draft=await loadDraft(store,f,{strict:true});}catch(e){draft=emptyDraft();if(e.code==='BROKEN')draftBroken=true;else draftUnread=true;}
  // 읽은 계획서와 목록의 계획서가 다른 파일이어도 바뀐 것이다. 초안을 새 이름으로 다시 만들었거나 다른 계획서를 골랐을 때(Opus 대체 검수 r3 P2)
  let planChanged=!!(read?.plan&&list.plan&&read.plan.path!==list.plan.path);
  // 초안 파일을 손님이 파일에서 고쳤는가. 만들 때 적어 둔 크기 · 시각과 다르면 참. 파일이 정본이다(설계 검토 지적 2)
  let draftEdited=false;
  if(draft.file&&Number.isFinite(draft.file.size)){try{const st=await io.stat(draft.file.path);draftEdited=st.size!==draft.file.size||Math.round(st.mtimeMs)!==draft.file.mtimeMs;}catch{}}
  // 크기 · 시각을 적지 않은 앞 판의 기록은 지문으로 본다(GPT 다시 검수 r4 GA3)
  else if(draft.file){try{const st=await io.stat(draft.file.path);if(st.size<=LIMIT.planBytes)draftEdited=sha(await io.readFile(draft.file.path))!==draft.file.sha256;}catch{}}
  if(read&&list.plan&&read.plan?.path===list.plan.path){
    try{const st=await io.stat(list.plan.path);planChanged=st.size!==read.plan.stat.size||Math.round(st.mtimeMs)!==read.plan.stat.mtimeMs;}catch{planChanged=true;}
  }
  return {
    broken,
    list:{plan:list.plan?{name:path.basename(list.plan.path),outline:Array.isArray(list.plan.outline)?list.plan.outline.filter(x=>typeof x==='string').slice(0,12):[],...(list.plan.warnings?.length?{warnings:list.plan.warnings}:{})}:null,data:list.data.map(x=>({name:path.basename(x.path)})),criteria:list.criteria,items:itemsOf(list),settings:settingsOf(list)},
    read:read?{id:read.id,at:read.at,status:read.status,reason:read.reason||null,provider:read.provider,failedChunks:read.failedChunks||0,totalChunks:read.totalChunks||0,dataName:read.dataName||'',
      // 계획서를 열지 못한 실패 기록은 plan이 없다(코드 검수 P1-1)
      plan:{name:read.plan?.name||'',kind:read.plan?.kind||'',canSaveCopy:!!read.plan&&!isReadOnly(read.plan),warnings:read.plan?.warnings||[],samePlan:!!list.plan&&!!read.plan&&read.plan.path===list.plan.path},dataNames:(read.data||[]).map(d=>d.name),
      paragraphs:read.paragraphs,sections:read.sections,items:read.items,fromDraft:!!read.fromDraft,empty:Array.isArray(read.empty)?read.empty:[],
      notes:read.notes.map((n,i)=>({...n,key:'n'+i,sourceName:n.source?read.data[n.source-1]?.name||'':'',handoff:n.kind==='unsupported'?ck.handoffText(n):'',choice:own?state.choices?.['n'+i]||null:null}))}:null,
    drafts:own?state.drafts||{}:{},
    saved:own&&state.saved?{name:state.saved.name,at:state.saved.at,skipped:state.saved.skipped||0}:null,
    // 내보낸 Word 파일(4c). 화면은 같은 판일 때만 보인다. 경로는 본체에만 둔다
    exported:state.exported?{name:state.exported.name,at:state.exported.at,versionId:state.exported.versionId,skipped:state.exported.skipped||0}:null,
    draft:{chapters:draft.chapters,skipped:draft.skipped,at:draft.at,name:draft.file?path.basename(draft.file.path):null,isPlan:!!draft.file&&!!list.plan&&draft.file.path===list.plan.path,broken:draftBroken,unread:draftUnread,edited:draftEdited},
    planChanged,
    // 이 읽기의 가장 새 심사. 경로는 없다
    scores:read?scoresView(...await scoresFor(store,f,io,read.id).catch(()=>[null,null])):null,
    // 이 읽기의 가장 새 지은 판. 지은 뒤 고름이 바뀌었으면 stale(설계 14.4)
    compose:read?composeView(await composeHistory(store,f,io,read.id).catch(()=>[]),composeKey(state,read.id,list),inputKey(state,read.id,list)):null,
  };
}
function composeView(hist,key,inKey){
  const r=hist[0];
  if(!r)return null;
  // 말로 고치기(4b): 판의 종류, 솔리오의 답, 바뀐 칸, 되돌리기(부모가 지금 읽기에 남아 있음), 손님 말의 때(근거 보기)
  const saidAt=Object.fromEntries((Array.isArray(r.saidLog)?r.saidLog:[]).filter(x=>x&&Number.isInteger(x.seq)).map(x=>[x.seq,Number(x.at)||0]));
  return {id:r.id,kind:['revise','undo'].includes(r.kind)?r.kind:'compose',reply:typeof r.reply==='string'?r.reply:'',changed:Array.isArray(r.changed)?r.changed:[],kept:r.kept||0,
    canUndo:!!r.parent&&hist.some(x=>x.id===r.parent),saidAt,inputStale:!r.inputKey||r.inputKey!==inKey,at:r.at,seq:r.seq,use:r.use==='submit'?'submit':'summary',calc:r.calc===true,intro:typeof r.intro==='string'?r.intro:'',pages:r.pages,cut:r.cut||0,missing:r.missing||0,
    failedPages:r.failedPages||0,dropped:Object.values(r.dropped||{}).reduce((n,v)=>n+(Number.isInteger(v)?v:0),0),stale:r.basedOn!==key,provider:r.provider,
    // 출처 번호(설계 14.8 「출처 모음」): 본체가 한 번 매겨 화면과 Word가 같은 번호를 쓴다
    refs:docx.sourceList(r.pages),
    // 읽기 검수(설계 14.8): 처음 잰 흠 수, 고친 수, 남은 흠, 뺀 숫자 수, 막힌 까닭, 검수 전 판이 남았는지
    reading:r.reading&&typeof r.reading==='object'?{rounds:Number(r.reading.rounds)||0,before:Number(r.reading.before)||0,fixed:Number(r.reading.fixed)||0,
      cut:Number(r.reading.cut)||0,stop:typeof r.reading.stop==='string'?r.reading.stop:null,missed:Number(r.reading.missed)||0,polished:r.kind==='polish',
      left:(Array.isArray(r.reading.left)?r.reading.left:[]).filter(x=>x&&typeof x.text==='string').map(x=>({part:x.part,text:x.text})),
      said:(Array.isArray(r.reading.said)?r.reading.said:[]).filter(x=>x&&typeof x.text==='string').map(x=>({part:x.part,text:x.text}))}:null,
    data:Array.isArray(r.data)?r.data.map(d=>({name:String(d?.name||'')})):[]};
}
function scoresView(r,prev=null){
  // ○ △ ✕ 표시 기록만 보인다. 1~5점 개발판 기록과 채점표가 없는 기록은 보이지 않는다. 다시 심사의 freshRec과 같은 잣대다(설계 14.3 「○ △ ✕ 표시」, 백엔드 5회차 GA1)
  if(!r||!Array.isArray(r.judges)||r.scale!==SCALE||!Array.isArray(r.rubric))return null;
  // 다시 심사면 앞 기록의 기준(새 점수나 이어 받은 기준)을 함께 건넨다. 화면이 나아진 칸을 셈한다.
  // 이번에 점수를 낸 심사위원이 모두 앞 기준을 가질 때만 견준다. 쉬거나 처음 낸 심사위원 때문에 평균이 오르내리지 않는다(설계 14.3)
  let before=null,prevSum=null;
  if(r.kind==='score'&&prev&&Array.isArray(prev.judges)){
    const now=r.judges.filter(j=>j.status==='ok'&&Array.isArray(j.scores));
    const base=now.map(j=>({id:j.id,status:'ok',scores:baselineOf(prev,j.id)}));
    if(now.length&&base.every(b=>b.scores)){
      before=Object.fromEntries(base.map(b=>[b.id,Object.fromEntries(b.scores.map(s=>[s.crit,{score:s.score,strong:!!s.strong}]))]));
      prevSum=sc.summary(base,r.criteria);
    }
  }
  return {at:r.at,kind:r.kind,status:r.status,criteria:r.criteria,rubric:r.rubric,sum:sc.summary(r.judges,r.criteria),prev:before,prevSum,
    judges:r.judges.map(j=>({id:j.id,name:j.name,provider:j.provider,status:j.status,reason:j.reason||null,scores:j.scores||null,line:j.line||'',reacts:j.reacts||[],actualModel:j.actualModel||''}))};
}
/* 심사 항목: 공고 기준을 붙여 넣었으면 그 항목(열 개까지), 아니면 여섯(설계 14.3) */
/* 채점표: 기본 평가 기준이면 시안의 뜻, 붙여 넣은 기준이면 공통 뜻(설계 14.3 「○ △ ✕ 표시」) */
const rubricOf=list=>{const pasted=list?.criteria?.mode==='pasted';return sc.rubricFor(criteriaOf(list),pasted,pasted&&sc.withRead(itemsOf(list)).added);};
/* 평가 기준이 첫 심사 뒤에 바뀌었나: 항목 이름과 채점표(기준 방식)를 함께 본다 */
const criteriaMoved=(rec,list)=>JSON.stringify(rec.criteria)!==JSON.stringify(criteriaOf(list))||JSON.stringify(rec.rubric)!==JSON.stringify(rubricOf(list));
/* 붙여 넣은 기준에도 끝에 「읽기 쉬움」 하나를 더한다(설계 14.8 「심사에 적용」) */
const criteriaOf=list=>list?.criteria?.mode==='pasted'?sc.withRead(itemsOf(list)).criteria:sc.CRITERIA.slice();

/* ── 단추 ── */
const cleanUser=t=>typeof t==='string'?ox.clean(t).trim().slice(0,LIMIT.userText):'';
async function act(ctx){
  const {store,member,dept,action,args,io}=ctx;
  const f=files(store,member,dept);
  const current=ctx.current||(()=>true);
  const saveList=list=>store.writeJson(f.d,'list.json',list,current);
  const saveState=state=>store.writeJson(f.d,'state.json',state,current);
  switch(action){
    case 'pick-plan':
    case 'pick-data':{
      const plan=action==='pick-plan';
      const picked=await ctx.pick?.({multi:!plan,filters:[plan?{name:'사업계획서',extensions:PLAN_EXTENSIONS.map(e=>e.slice(1))}:{name:'회사 자료',extensions:['txt','md','csv','docx','xlsx']}]});
      if(!Array.isArray(picked)||!picked.length)return {ok:false,code:'CANCELLED'};
      return store.line(member,async()=>{
        const list=await loadList(store,f);
        if(plan){
          const file=picked[0],ext=path.extname(file).toLowerCase();
          if(!PLAN_EXTENSIONS.includes(ext))return {ok:false,code:'PLAN_FORMAT'};
          // 고를 때 목차를 미리 읽어 처음 화면의 종이에 보인다. 열리지 않는 파일은 여기서 알린다(11-23 미학 맹검 「빈 흰 상자」)
          let outline=[],warnings=[];
          try{const p=await readPlan(io,file);outline=outlineOf(p);warnings=p.warnings||[];}
          catch(e){if(localFormat(ext)||['PLAN_FORMAT','PLAN_LOCKED'].includes(e.code))return {ok:false,code:e.code||'PLAN_READ'};}
          list.plan={path:file,outline,...(warnings.length?{warnings}:{})};
        }else{
          for(const file of picked){
            if(!DATA_EXT.has(path.extname(file).toLowerCase()))return {ok:false,code:'DATA_FORMAT'};
            if(!list.data.some(x=>x.path===file))list.data.push({path:file});
          }
          if(list.data.length>LIMIT.dataFiles)return {ok:false,code:'DATA_COUNT'};
        }
        await saveList(list);return {ok:true};
      });
    }
    case 'remove-data':
      return store.line(member,async()=>{
        const list=await loadList(store,f),i=Number(args.index);
        if(!Number.isInteger(i)||!list.data[i])return {ok:false,code:'VALUE'};
        list.data.splice(i,1);await saveList(list);return {ok:true};
      });
    case 'criteria':
      return store.line(member,async()=>{
        const list=await loadList(store,f);
        const mode=args.mode==='pasted'?'pasted':'default',text=typeof args.text==='string'?ox.clean(args.text).slice(0,LIMIT.criteria):'';
        if(mode==='pasted'&&!ck.pastedItems(text).length)return {ok:false,code:'CRITERIA'};
        list.criteria={mode,text:mode==='pasted'?text:''};await saveList(list);return {ok:true};
      });
    case 'start':{
      if(!['claude','codex'].includes(args.provider))return {ok:false,code:'VALUE'};
      const list=await loadList(store,f);
      if(!list.plan)return {ok:false,code:'PLAN_MISSING'};
      try{await io.stat(list.plan.path);}catch{return {ok:false,code:'PLAN_MISSING'};}
      return ctx.submitFeature(args.provider,{kind:'read',others:settingsOf(list).others});
    }
    case 'rescore':{
      // 고른 고침을 넣은 판으로 같은 심사위원에게 다시 묻는다. 읽기 차례는 다시 돌지 않는다(설계 14.3)
      if(!['claude','codex'].includes(args.provider))return {ok:false,code:'VALUE'};
      const list=await loadList(store,f);
      const read=await latestRead(store,f,io);
      if(!read||!['ok','partial'].includes(read.status))return {ok:false,code:'NOT_FOUND'};
      // 심사단과 평가 기준은 첫 심사에서 정해진다. 기준이 바뀌었으면 다시 읽어야 한다(설계 검토 D4)
      const last=(await scoresHistory(store,f,io,read.id))[0]||null,ids=panelIds(last);
      // 지문 · 심사단이 없는 예전 꼴 기록에서는 다시 심사하지 않는다(3회차 GA7 · GA8)
      if(last&&!freshRec(last))return {ok:false,code:'RESCORE_OLD'};
      if(last&&criteriaMoved(last,list))return {ok:false,code:'CRITERIA_CHANGED'};
      // 고른 직원의 회사로 다시 심사한다(2회차 GA2). 심사단에 그 회사 심사위원이 없으면 말없이 바꾸지 않고 알린다(설계 검토 D5)
      // 코드는 심사단의 회사를 이른다(PANEL_CLAUDE: Claude 직원으로 다시 심사)
      if(ids&&!sc.JUDGES.some(j=>j.provider===args.provider&&ids.includes(j.id)))return {ok:false,code:args.provider==='claude'?'PANEL_CODEX':'PANEL_CLAUDE'};
      return ctx.submitFeature(args.provider,{kind:'score',others:settingsOf(list).others});
    }
    case 'compose':{
      // 받아들인 고침과 넣은 초안을 넣은 글로 솔리오가 계획서를 짓는다. 고른 직원의 회사로만 보낸다(설계 14.4 「짓기의 약속」)
      if(!['claude','codex'].includes(args.provider))return {ok:false,code:'VALUE'};
      const read=await latestRead(store,f,io);
      if(!read||!['ok','partial'].includes(read.status))return {ok:false,code:'NOT_FOUND'};
      return ctx.submitFeature(args.provider,{kind:'compose',others:false});
    }
    case 'revise':{
      // 말로 고치기(설계 14.4 「말로 고치기의 약속(4b)」). 손님 말과 고칠 판을 요청 파일에 적고 그 업무 id로 맡긴다(설계 검토 4b P2-4)
      if(!['claude','codex'].includes(args.provider)||typeof args.id!=='string'||typeof args.text!=='string')return {ok:false,code:'VALUE'};
      const text=args.text.trim();
      if(!text||text.length>cp.SAID)return {ok:false,code:'VALUE'};
      const read=await latestRead(store,f,io);
      if(!read||!['ok','partial'].includes(read.status))return {ok:false,code:'NOT_FOUND'};
      const cur=(await composeHistory(store,f,io,read.id))[0]||null;
      if(!cur||cur.id!==args.id)return {ok:false,code:'CHANGED'};
      const submit=cur.use==='submit';
      if(submit&&!cur.pages.some(x=>x.part===args.part))return {ok:false,code:'VALUE'};
      const taskId=randomUUID();
      await store.line(member,async()=>{await store.writeJson(f.revise,taskId+'.json',{versionId:cur.id,text,part:submit?args.part:null},current);});
      // 맡기지 못하면(실패나 예외) 손님 말이 든 요청 파일을 지운다(GPT 4b GA5)
      let res;
      try{res=await ctx.submitFeature(args.provider,{kind:'revise',others:false,id:taskId});}
      finally{if(!res?.ok){try{await io.rm(path.join(f.revise,taskId+'.json'),{force:true});}catch{}}}
      return res;
    }
    case 'undo':{
      // 되돌리기: 지금 판의 부모 내용을 새 판으로 남긴다. parent는 부모의 부모라 거듭하면 남은 판 안에서 첫 판까지 간다.
      // 손님 말 기록 · 답 · 바뀐 칸도 함께 옮긴다(설계 검토 4b P2-2). 화면이 본 판(id)이 아직 지금 판일 때만(P2-3)
      if(typeof args.id!=='string')return {ok:false,code:'VALUE'};
      return store.line(member,async()=>{
        const read=await latestRead(store,f,io);
        if(!read||!['ok','partial'].includes(read.status))return {ok:false,code:'NOT_FOUND'};
        const hist=await composeHistory(store,f,io,read.id),cur=hist[0]||null;
        if(!cur||cur.id!==args.id)return {ok:false,code:'CHANGED'};
        const back=hist.find(x=>x.id===cur.parent);
        if(!back)return {ok:false,code:'NOT_FOUND'};
        const at=Date.now(),id=stamp(at)+'-'+randomUUID();
        const record={...back,id,taskId:null,at,kind:'undo',restored:back.id,parent:back.parent||null,seq:(cur.seq||0)+1};
        if(!current())return {ok:false,code:'AUTH_CHANGED'};
        await store.writeJson(f.compose,id+'.json',record,current);
        // 새 판은 이미 섰다. 정리가 못 지운 판은 다음 정리가 지운다(GPT 4b GA9)
        await pruneCompose(store,io,f,read.id,record).catch(()=>{});
        return {ok:true,at,seq:record.seq};
      });
    }
    case 'setting':{
      if(!Object.hasOwn(SETTING_OK,args.name)||!SETTING_OK[args.name](args.value))return {ok:false,code:'VALUE'};
      return store.line(member,async()=>{
        const list=await loadList(store,f);
        list.settings={...settingsOf(list),[args.name]:args.value};
        await saveList(list);return {ok:true};
      });
    }
    case 'choose':
      return store.line(member,async()=>{
        const read=await latestRead(store,f,io);
        const key=String(args.key||''),i=/^n(\d{1,3})$/.exec(key)?.[1];
        const note=read&&i!=null?read.notes[Number(i)]:null;
        if(!note)return {ok:false,code:'NOT_FOUND'};
        const state=await loadState(store,f);
        if(state.readId!==read.id)Object.assign(state,{readId:read.id,choices:{},drafts:{},saved:null});
        state.choices??={};
        if(args.kind==='undo')delete state.choices[key];
        else if(args.kind==='fix'){if(!note.fix||!note.canReplace)return {ok:false,code:'VALUE'};state.choices[key]={kind:'fix'};}
        else if(args.kind==='edit'){const text=cleanUser(args.text);if(!text||!note.canReplace)return {ok:false,code:'VALUE'};state.choices[key]={kind:'edit',text};}
        else if(args.kind==='keep')state.choices[key]={kind:'keep'};
        else return {ok:false,code:'VALUE'};
        state.saved=null;await saveState(state);return {ok:true};
      });
    case 'draft':
      return store.line(member,async()=>{
        const read=await latestRead(store,f,io);
        const item=read?.items.find(x=>x.item===args.item&&x.thin&&x.asks.length);
        if(!item)return {ok:false,code:'NOT_FOUND'};
        if(read.plan&&isReadOnly(read.plan))return {ok:false,code:'PLAN_READ_ONLY'};
        const answers=Array.isArray(args.answers)?args.answers:[];
        if(answers.length!==item.asks.length||answers.some((v,j)=>!Number.isInteger(v)||!item.asks[j].opts[v]))return {ok:false,code:'VALUE'};
        const text=item.asks.map((a,j)=>a.opts[answers[j]].sentence).join(' ');
        const state=await loadState(store,f);
        if(state.readId!==read.id)Object.assign(state,{readId:read.id,choices:{},drafts:{},saved:null});
        state.drafts??={};
        if(args.remove===true)delete state.drafts[item.item];else state.drafts[item.item]={answers,text};
        state.saved=null;await saveState(state);return {ok:true,text};
      });
    case 'save':
      return store.line(member,async()=>{
        const read=await latestRead(store,f,io),state=await loadState(store,f);
        if(!read||read.status==='failed')return {ok:false,code:'NOT_FOUND'};
        // 읽은 뒤 목록의 계획서가 다른 파일로 바뀌었으면 앞 파일의 고친 판을 만들지 않는다
        const now=await loadList(store,f);
        if(now.plan&&now.plan.path!==read.plan?.path)return {ok:false,code:'PLAN_CHANGED'};
        const res=await saveCopy({read,state:state.readId===read.id?state:{},io,fallbackDir:dept.folder,current});
        if(!res.ok)return res;
        await saveState({...state,readId:read.id,saved:{name:res.name,path:res.path,at:Date.now(),skipped:res.skipped}});
        // 경로는 본체에만 둔다. 화면에는 이름과 뺀 수만 보낸다(코드 검수 P3-15)
        return {ok:true,name:res.name,skipped:res.skipped};
      });
    case 'export':{
      // 지은 판을 Word 파일로 짓는다(설계 14.4 「내보내기의 약속(4c)」). AI를 부르지 않는다. 화면이 본 판이 지금 판일 때만
      if(typeof args.id!=='string')return {ok:false,code:'VALUE'};
      return store.line(member,async()=>{
        const read=await latestRead(store,f,io);
        if(!read||!['ok','partial'].includes(read.status))return {ok:false,code:'NOT_FOUND'};
        const cur=(await composeHistory(store,f,io,read.id))[0]||null;
        if(!cur||cur.id!==args.id)return {ok:false,code:'CHANGED'};
        const {paper}=settingsOf(await loadList(store,f).catch(()=>null));
        let built;
        try{built=docx.buildDocx(cur.pages,{use:cur.use,paper});}catch{return {ok:false,code:'SAVE'};}
        if(!built.shown)return {ok:false,code:'EMPTY_PAGES'};
        // 지은 바이트를 다시 풀어 XML이 바르고 문단 글이 지은 글과 차례까지 같은지 본다
        try{
          const again=ox.docxDocument(built.buf);
          if(!ox.wellFormed(again.xml)||JSON.stringify(again.paragraphs.map(p=>p.text))!==JSON.stringify(built.texts))return {ok:false,code:'SAVE'};
        }catch{return {ok:false,code:'SAVE'};}
        const res=await writeBeside(io,read.plan.path,dept.folder,'_솔리오완성_','.docx',built.buf,current);
        if(!res.ok)return res;
        // 파일은 이미 섰다. 기록을 남기지 못해도 저장한 이름은 알린다(「폴더에서 보기」만 못 한다, GPT 4c GA3)
        try{const state=await loadState(store,f);await saveState({...state,exported:{name:res.name,path:res.path,at:Date.now(),versionId:cur.id,skipped:built.skipped}});}catch{}
        return {ok:true,name:res.name,skipped:built.skipped};
      });
    }
    case 'reveal-export':{
      const state=await loadState(store,f);
      if(!state.exported?.path)return {ok:false,code:'NOT_FOUND'};
      return ctx.reveal?ctx.reveal(state.exported.path):{ok:false,code:'NOT_AVAILABLE'};
    }
    case 'reveal':{
      const state=await loadState(store,f);
      if(!state.saved?.path)return {ok:false,code:'NOT_FOUND'};
      return ctx.reveal?ctx.reveal(state.saved.path):{ok:false,code:'NOT_AVAILABLE'};
    }
    case 'handoff':{
      const read=await latestRead(store,f,io);
      const i=/^n(\d{1,3})$/.exec(String(args.key||''))?.[1];
      const note=read&&i!=null?read.notes[Number(i)]:null;
      if(!note||note.kind!=='unsupported')return {ok:false,code:'NOT_FOUND'};
      if(!['claude','codex'].includes(args.provider)||typeof args.departmentId!=='string')return {ok:false,code:'VALUE'};
      const all=await ctx.departments();
      if(!all.some(d=>d.id===args.departmentId))return {ok:false,code:'NOT_FOUND'};
      const extra=cleanUser(args.extra);
      const prompt=ck.handoffText(note)+(extra?'\n\n덧붙이는 말: '+extra:'');
      const res=await ctx.submitTask({provider:args.provider,departmentId:args.departmentId,prompt,mailSearch:false});
      if(res?.ok)await store.line(member,async()=>{
        const state=await loadState(store,f);
        if(state.readId!==read.id)Object.assign(state,{readId:read.id,choices:{},drafts:{},saved:null});
        state.choices??={};state.choices['n'+i]={kind:'handed',taskId:res.id,departmentId:args.departmentId};
        await saveState(state);
      });
      return res;
    }
    case 'write-save':{
      // 쓴 글은 「다음」 · 「건너뛰기」 · 「나중에 쓰기」 때만 온다. 장마다 4천 자. 글이 빠진 요청은 받지 않는다(GA5)
      const k=args.chapter;
      if(!Number.isInteger(k)||k<0||k>=CHAPTERS.length||typeof args.text!=='string')return {ok:false,code:'VALUE'};
      const text=ox.clean(args.text).slice(0,LIMIT.writeChapter);
      return store.line(member,async()=>{
        const d=await loadDraft(store,f,{strict:true});
        d.chapters[k]=text;
        d.skipped=d.skipped.filter(x=>x!==k);
        if(args.skipped===true&&!text.trim())d.skipped.push(k);
        d.at=Date.now();
        await store.writeJson(f.d,'draft.json',d,current);return {ok:true};
      });
    }
    case 'write-done':
      return store.line(member,async()=>{
        const d=await loadDraft(store,f,{strict:true});
        if(!d.chapters.some(t=>t.trim()))return {ok:false,code:'WRITE_EMPTY'};
        const out=Buffer.from(draftMarkdown(d),'utf8'),outSha=sha(out);
        const shaOf=async file=>{try{return sha(await io.readFile(file));}catch{return null;}};
        const list=await loadList(store,f);
        const point=async file=>{list.plan={path:file,outline:CHAPTERS.slice()};await saveList(list);};
        // 솔리오가 만든 앞 초안이 그대로이고 글도 같으면 다시 쓰지 않는다. 다시 쓰면 수정 시각이 바뀌어 고른 것을 저장하려면 다시 읽어야 한다(GA7)
        // 초안 파일이 생긴 뒤에는 파일이 정본이다. 화면 글이 만들 때와 같으면 손님이 파일을 고쳤어도 그 파일을 그대로 계획서로 둔다(설계 검토 지적 2).
        // 목록은 가리킴일 뿐이라 가리킨 뒤 파일을 다시 보지 않는다. 그 뒤 손님이 옮기면 읽기와 저장이 그때 알아본다(설계 14.2 받아들인 한계, r3 GA5)
        if(d.file&&outSha===d.file.sha256){
          const now=await shaOf(d.file.path);
          if(now!==null){
            if(list.plan?.path!==d.file.path)await point(d.file.path);
            return {ok:true,name:path.basename(d.file.path),changed:false,edited:now!==outSha};
          }
        }
        // 손님 폴더의 파일은 덮지도 지우지도 않는다. 글이 바뀌면 늘 새 이름으로 만들고 앞 초안은 그대로 둔다.
        // 갈아 쓰기는 해시를 본 뒤 덮기까지 틈이 남아 손님이 그 사이에 고친 글을 덮을 수 있었다(GPT 다시 검수 GA4, 설계 14.2를 다시 봄)
        const t=new Date(),two=n=>String(n).padStart(2,'0');
        const base='사업계획서_초안_'+t.getFullYear()+two(t.getMonth()+1)+two(t.getDate())+'-'+two(t.getHours())+two(t.getMinutes());
        // 부서 폴더 → 기능 폴더. 부서 폴더에 쓸 수 없으면 기능 폴더에(GA8)
        let done=null;
        for(const dir of [...new Set([dept.folder,f.d].filter(Boolean))]){
          const temp=path.join(dir,'.solio-'+randomUUID()+'.tmp');
          try{
            if(dir===f.d)await io.mkdir(dir,{recursive:true,mode:0o700});
            const handle=await io.open(temp,'wx',0o600);
            try{await handle.writeFile(out);await handle.sync();}finally{await handle.close();}
            // 새 이름으로 잇는다. 같은 이름이 있으면 -2. 계정은 잇는 바로 그 차례에 본다(GA2 · GA5)
            // 늘 새 이름으로 잇는다. 같은 글의 앞 파일을 다시 잇지 않는다 — 기록이 가리키지 않던 파일이 다시 계획서가 되어 어긋났다(GPT 다시 검수 r5 GA1 · GA2)
            done=await linkUnique(io,temp,dir,base,'.md',current);
            break;
          }catch(e){
            if(e.code==='AUTH_CHANGED')return {ok:false,code:'AUTH_CHANGED'};
            if(!['EACCES','EPERM','EROFS','ENOENT','ENOTDIR'].includes(e.code))return {ok:false,code:'SAVE'};
          }
          finally{await io.rm(temp,{force:true}).catch(()=>{});}
        }
        if(!done)return {ok:false,code:'SAVE'};
        const before=d.file;
        try{
          // 만들 때의 크기와 시각을 적어 둔다. 화면이 「파일에서 고쳤는지」를 알아본다(설계 검토 지적 2)
          const st=await io.stat(done.path).catch(()=>null);
          d.file={path:done.path,sha256:outSha,...(st?{size:st.size,mtimeMs:Math.round(st.mtimeMs)}:{})};
          await store.writeJson(f.d,'draft.json',d,current);
          await point(done.path);
        }catch(e){
          // 손님 폴더에서는 아무것도 지우지 않는다. 열린 핸들로 쓴 글까지 지울 수 있는 거두기를 없앴다(GPT 다시 검수 r4 GA4).
          // draft.json을 썼으면 그대로 새 파일을 가리킨다. 다시 끝내면 같은 글이라 그 파일을 목록에 잇는다.
          // draft.json을 못 썼으면 새 파일은 어느 기록도 가리키지 않은 채 남는다. 다시 끝내면 새 이름이 된다(받아들인 한계)
          return {ok:false,code:e.code==='AUTH_CHANGED'?'AUTH_CHANGED':'SAVE'};
        }
        // 앞 초안이 아직 폴더에 있을 때만 「그대로 두었다」고 말한다(r3 GA3)
        const kept=before&&before.path!==done.path&&await io.stat(before.path).then(()=>true,()=>false)?path.basename(before.path):null;
        return {ok:true,name:path.basename(done.path),changed:true,kept};
      });
    case 'clear':
      if(args.confirm!==true)return {ok:false,code:'VALUE'};
      return store.line(member,async()=>{
        // 쓰던 초안(draft.json)도 지운다. 만든 초안 파일과 계획서 · 회사 자료 파일은 그대로 둔다(설계 검토 4)
        // 지우기마다 계정을 본 바로 그 차례에 동기로 지운다. 본 뒤 지우기 전에 다른 일이 끼지 않는다(GPT 다시 검수 GA5)
        const rmNow=(p,o)=>{if(!current())throw fail('AUTH_CHANGED');syncOf(io,'rm')(p,o);};
        try{
          rmNow(f.reads,{recursive:true,force:true});rmNow(f.scores,{recursive:true,force:true});rmNow(f.compose,{recursive:true,force:true});rmNow(f.revise,{recursive:true,force:true});
          rmNow(f.state,{force:true});rmNow(f.draft,{force:true});
          // 깨진 목록은 「기록 지우기」로 지워야 다시 고를 수 있다(코드 검수 P2-7). 멀쩡한 목록은 남긴다
          let broken=false;try{await loadList(store,f);}catch{broken=true;}
          if(broken)rmNow(f.list,{force:true});
        }catch(e){if(e.code==='AUTH_CHANGED')return {ok:false,code:'AUTH_CHANGED'};throw e;}
        return {ok:true};
      });
    default:return {ok:false,code:'VALUE'};
  }
}

/* ── 새 파일로 저장(설계 4.3) ── */
function draftAnchor(read,itemName){
  const item=read.items.find(x=>x.item===itemName);
  if(!item||!item.secs.length)return null;
  const secs=read.sections.filter(s=>item.secs.includes(s.id));
  for(let si=secs.length-1;si>=0;si--){
    const body=[...secs[si].paras].reverse().find(i=>{const p=read.paragraphs[i];return p&&!p.heading&&!p.inTable&&!p.toc&&p.text.trim();});
    if(body!=null)return {after:body,plain:false};
  }
  const head=secs.find(s=>s.head!=null);
  return head?{after:head.head,plain:true}:null;
}
function plannedChanges(read,state,plan){
  const changes=[];let skipped=0;
  for(const [key,choice] of Object.entries(state.choices||{})){
    const note=read.notes[Number(key.slice(1))];
    if(!note||!['fix','edit'].includes(choice.kind))continue;
    const text=choice.kind==='fix'?note.fix:choice.text;
    if(!text||!note.canReplace){skipped++;continue;}
    if(changes.some(c=>c.para===note.para&&c.from<note.to&&note.from<c.to)){skipped++;continue;}
    changes.push({para:note.para,from:note.from,to:note.to,text:ox.clean(text).replace(/[\r\n\u000B]+/g,' ')});
  }
  const inserts=[];
  for(const [item,d] of Object.entries(state.drafts||{})){
    const at=draftAnchor(read,item);
    if(!at||!d?.text||(plan?.kind==='hwpx'&&!hwpx.canInsertAfter(plan.doc.paragraphs[at.after]))){skipped++;continue;}
    inserts.push({...at,text:ox.clean(d.text)});
  }
  return {changes,inserts,skipped};
}
/* 한 문단의 고침 둘 이상은 그 사이 글까지 덮는 한 편집으로 합친다. 한 글 조각 안의 두 고침이 같은 XML 자리를 고쳐 저장 전체가 막히던 것(코드 검수 P1-3).
   합친 자리가 바꿀 수 없는 조각(탭, 필드)을 걸치면 앞의 고침만 넣고 나머지는 뺀 수로 센다 */
function mergeParagraphChanges(changes,textOf,can){
  const out=[];let skipped=0;
  const groups=new Map();
  for(const c of changes){if(!groups.has(c.para))groups.set(c.para,[]);groups.get(c.para).push(c);}
  for(const [para,list] of groups){
    list.sort((x,y)=>x.from-y.from);
    if(list.length===1){out.push(list[0]);continue;}
    const a=list[0].from,b=Math.max(...list.map(c=>c.to));
    if(!can(para,a,b)){out.push(list[0]);skipped+=list.length-1;continue;}
    let seg=textOf(para).slice(a,b);
    for(const c of [...list].sort((x,y)=>y.from-x.from))seg=seg.slice(0,c.from-a)+c.text+seg.slice(c.to-a);
    out.push({para,from:a,to:b,text:seg,merged:list.map(c=>c.text)});
  }
  return {changes:out,skipped};
}
/* 같은 이름이 있으면 -2, -3. 하드 링크가 안 되는 드라이브(exFAT 등)는 있는 이름을 덮지 않는 복사로 대신한다(코드 검수 P3-10) */
/* 새 이름으로 잇는다(덮지 않음). 같은 이름이 있으면 -2, -3. 잇기는 계정(guard)을 본 바로 그 차례에 동기로 한다(GPT 다시 검수 GA5) */
async function linkUnique(io,temp,dir,base,ext,guard=()=>true){
  for(let n=1;n<100;n++){
    const name=base+(n>1?'-'+n:'')+ext,target=path.join(dir,name);
    if(!guard())throw fail('AUTH_CHANGED');
    try{syncOf(io,'link')(temp,target);return {name,path:target};}
    catch(e){
      if(e.code==='EEXIST')continue;
      if(!['EISDIR','ENOTSUP','EXDEV','EPERM','EINVAL','ENOSYS'].includes(e.code))throw e;
      if(!guard())throw fail('AUTH_CHANGED');
      try{syncOf(io,'copyFile')(temp,target,fsSync.constants.COPYFILE_EXCL);return {name,path:target};}
      catch(e2){if(e2.code==='EEXIST')continue;throw e2;}
    }
  }
  throw fail('SAVE');
}
function canEditRange(plan,para,from,to){
  if(plan.kind==='hwpx')return hwpx.canReplace(plan.doc.paragraphs[para],from,to);
  if(plan.kind==='docx')return ox.canReplace(plan.doc.paragraphs[para],from,to);
  return !readOnlyPlan(plan.kind);
}
function editsForPlan(plan,changes){
  if(plan.kind==='hwpx'){
    // 각 범위를 그대로 넘겨 두 고침 사이에 있는 다른 글자 모양을 보존한다.
    const accepted=changes.filter(c=>canEditRange(plan,c.para,c.from,c.to));
    return {changes:accepted,skipped:changes.length-accepted.length};
  }
  return mergeParagraphChanges(changes,i=>plan.paragraphs[i].text,(i,a,b)=>canEditRange(plan,i,a,b));
}
async function saveCopy({read,state,io,fallbackDir,now=Date.now(),current=()=>true}){
  let plan;
  try{plan=await readPlan(io,read.plan.path);}catch(e){return {ok:false,code:e.code||'PLAN_MISSING'};}
  if(plan.sha256!==read.plan.sha256)return {ok:false,code:'PLAN_CHANGED'};
  if(isReadOnly(plan))return {ok:false,code:'PLAN_READ_ONLY'};
  const planned=plannedChanges(read,state,plan);
  const merged=editsForPlan(plan,planned.changes);
  const {changes}=merged,{inserts}=planned,skipped=planned.skipped+merged.skipped;
  if(!changes.length&&!inserts.length)return {ok:false,code:'NOTHING'};
  let out;
  if(plan.kind==='hwpx'){
    // hwpxApply는 변경한 ZIP을 다시 열어 각 문단과 표의 위치까지 대조한다.
    try{out=hwpx.hwpxApply(plan.doc,[...changes,...inserts]);}catch(e){return {ok:false,code:['TOO_BIG','PLAN_TOO_LONG'].includes(e.code)?e.code:'SAVE'};}
    if(out.length>LIMIT.planBytes)return {ok:false,code:'TOO_BIG'};
  }else if(plan.kind==='docx'){
    try{out=ox.docxApply(plan.doc,[...changes,...inserts]);}catch{return {ok:false,code:'SAVE'};}
    let again;
    try{again=ox.docxDocument(out);}catch{return {ok:false,code:'SAVE'};}
    const tables=xml=>(xml.match(/<w:tbl>/g)||[]).length+(xml.match(/<w:tbl\s/g)||[]).length;
    const texts=again.paragraphs.map(p=>p.text).join('\n');
    if(!ox.wellFormed(again.xml)||again.paragraphs.length!==plan.doc.paragraphs.length+inserts.length||tables(again.xml)!==tables(plan.doc.xml)||
      changes.some(c=>(c.merged||[c.text]).some(t=>!texts.includes(t)))||inserts.some(c=>!texts.includes(c.text.split('\n')[0])))return {ok:false,code:'SAVE'};
  }else{
    let raw=plan.raw;
    const edits=[...changes.map(c=>({at:plan.paragraphs[c.para].start+c.from,end:plan.paragraphs[c.para].start+c.to,text:c.text})),
      ...inserts.map(c=>({at:plan.paragraphs[c.after].end,end:plan.paragraphs[c.after].end,text:(plan.kind==='md'?'\n\n':'\n')+c.text}))].sort((a,b)=>b.at-a.at);
    for(const e of edits)raw=raw.slice(0,e.at)+e.text+raw.slice(e.end);
    out=Buffer.from(raw,'utf8');
  }
  const res=await writeBeside(io,read.plan.path,fallbackDir,'_솔리오고침_',path.extname(read.plan.path),out,current,now,plan.kind==='hwpx');
  return res.ok?{...res,skipped}:res;
}
/* 원본 옆에 새 이름으로 쓴다. 임시 이름으로 쓰고 하드 링크로 이름을 붙인다. 원본 폴더에 쓸 수 없거나 없으면 부서 폴더다.
   이름은 <원래 이름><tag><YYYYMMDD-HHmm><ext>이고, 파일 이름의 시각은 이 PC의 시각이다(세계 표준시로 찍혀 아홉 시간 어긋나던 것, 11-23 앱 창 확인) */
async function writeBeside(io,planPath,fallbackDir,tag,ext,out,current=()=>true,now=Date.now(),verifyWritten=false){
  const t=new Date(now),two=n=>String(n).padStart(2,'0');
  const base=path.basename(planPath,path.extname(planPath))+tag+t.getFullYear()+two(t.getMonth()+1)+two(t.getDate())+'-'+two(t.getHours())+two(t.getMinutes());
  for(const dir of [path.dirname(planPath),fallbackDir].filter(Boolean)){
    const temp=path.join(dir,'.solio-'+randomUUID()+'.tmp');
    try{
      const handle=await io.open(temp,'wx',0o600);
      try{await handle.writeFile(out);await handle.sync();}finally{await handle.close();}
      // 디스크에 쓴 사본이 ZIP/XML 검증을 통과한 바이트와 같은 때에만 최종 이름을 붙인다.
      if(verifyWritten&&!(await readFileLimited(io,temp,LIMIT.planBytes)).buf.equals(out))throw fail('SAVE');
      const done=await linkUnique(io,temp,dir,base,ext,current);
      return {ok:true,...done};
    }catch(e){
      // 원본 폴더에서 어떤 까닭으로든 쓰지 못하면(권한, 없는 폴더, 하드 링크와 복사를 못 하는 USB 등) 부서 폴더로 넘어간다(GPT 4c GA2)
      if(e.code==='AUTH_CHANGED')return {ok:false,code:'AUTH_CHANGED'};
    }
    finally{await io.rm(temp,{force:true}).catch(()=>{});}
  }
  return {ok:false,code:'SAVE'};
}

/* ── 읽기(설계 3.2). 영수증 {summary, ref, alert}를 돌려준다 ── */
async function run(spec,hooks,tools){
  if(spec.kind==='score')return rescore(spec,hooks,tools);
  if(spec.kind==='compose')return compose(spec,hooks,tools);
  if(spec.kind==='revise')return revise(spec,hooks,tools);
  const {store,io}=tools;
  const dept={id:spec.departmentId};
  const f=files(store,spec.member,dept);
  const started=Date.now();
  const at=Date.now();
  const id=stamp(at)+'-'+spec.id;
  const base={id,taskId:spec.id,at,provider:spec.provider,plan:null,data:[],paragraphs:[],sections:[],notes:[],items:[],failedChunks:0,totalChunks:0,dropped:{}};
  const write=async record=>{
    if(!await hooks.checkpoint())throw fail('CANCELLED');
    await store.line(spec.member,async()=>{
      await store.writeJson(f.reads,id+'.json',record,()=>true);
      const names=(await io.readdir(f.reads)).filter(n=>n.endsWith('.json')).sort();
      for(const old of names.slice(0,Math.max(0,names.length-LIMIT.reads)))await io.rm(path.join(f.reads,old),{force:true});
    });
  };
  const failed=async(reason,extra={})=>{await write({...base,...extra,status:'failed',reason});return {summary:'이번에는 사업계획서를 읽지 못했습니다.',ref:id,alert:true};};
  const list=await loadList(store,f).catch(()=>null);
  if(!list)return failed('LIST');
  if(!list.plan)return failed('PLAN_MISSING');
  let plan;
  try{plan=await readPlan(io,list.plan.path);}catch(e){return failed(e.code||'PLAN_READ');}
  const paragraphs=plan.paragraphs.map(p=>({text:p.text.slice(0,20000),level:p.level,toc:p.toc,inTable:p.inTable}));
  const total=paragraphs.reduce((n,p)=>n+p.text.length,0);
  const planInfo={path:list.plan.path,name:path.basename(list.plan.path),kind:plan.kind,sha256:plan.sha256,stat:plan.stat,
    ...(plan.doc?.signed?{signed:true}:{}),...(plan.warnings?.length?{warnings:plan.warnings}:{})};
  if(spec.expectedPlanSha256&&spec.expectedPlanSha256!==plan.sha256)return failed('PLAN_CHANGED',{plan:planInfo});
  if(total>LIMIT.planChars)return failed('PLAN_TOO_LONG',{plan:planInfo});
  if(!paragraphs.some(p=>p.text.trim()&&!p.toc))return failed('PLAN_EMPTY',{plan:planInfo});
  const data=[];let chars=0;
  for(const d of list.data.slice(0,LIMIT.dataFiles)){
    // tools.readData: 부르는 쪽이 동의 때 확인한 스냅샷을 주면 그것을 쓴다(솔리오 5차 GA17). 없으면 디스크에서 읽는다
    let x;try{x=await (typeof tools.readData==='function'?tools.readData:readData)(io,d.path);}catch(e){return failed(e.code,{plan:planInfo,dataName:path.basename(d.path)});}
    if(chars+x.text.length>LIMIT.dataChars)return failed('DATA_TOO_LONG',{plan:planInfo});
    chars+=x.text.length;data.push(x);
  }
  const dh=draftHeads(paragraphs);
  const headAt=dh?new Set(dh.heads.map(h=>h.i)):null;
  // 첫 장 앞의 표제는 묶음이 아니다(GA9). 일곱 장 제목 줄과, 첫 장 뒤에 손님이 더한 마크다운 제목 줄(「## 부록」)이 묶음을 가른다(r3 GA1).
  // 손님이 쓴 「1. 온라인 판매」 같은 줄은 마크다운 제목이 아니라 묶음이 되지 않는다. 솔리오는 손님 줄의 맨 앞 #을 \#로 막는다
  const titleAt=new Set(dh?.titles||[]);
  const secParas=dh?paragraphs.map((p,i)=>titleAt.has(i)?{...p,toc:true}:p):paragraphs;
  // 장 제목과 같은 높이 이상(#, ##)만 묶음을 가른다. 「### 세부」 아래 글은 그 장의 묶음이다(설계 검토 지적 4)
  const secs=dh?ck.sections(secParas,(p,i)=>headAt.has(i)||(!titleAt.has(i)&&p.level!=null&&p.level<=dh.level&&!!p.text.trim())):ck.sections(paragraphs);
  // 빈 장: 초안 그대로 읽을 때 본체가 안다(설계 검토 8). 쓰는 중인 draft.json이 아니라 계획서 파일의 내용으로 본다(GA3)
  // 장의 끝: 다음 장 제목, 또는 장 제목과 같은 높이 이상의 제목 줄(손님이 더한 「## 부록」). 「### 세부」 아래 글은 그 장의 글이다
  const chapterEnd=j=>{const h=dh.heads[j];for(let i=h.i+1;i<paragraphs.length;i++){if(headAt.has(i))return i;const p=paragraphs[i];if(p.level!=null&&p.level<=paragraphs[h.i].level)return i;}return paragraphs.length;};
  const empty=dh?dh.heads.map((h,j)=>({h,end:chapterEnd(j)})).filter(({h,end})=>!paragraphs.slice(h.i+1,end).some(p=>p.level==null&&p.text.trim()))
    .map(({h})=>({chapter:h.k,name:CHAPTERS[h.k],sec:secs.find(x=>x.head===h.i)?.id??null})):[];
  const headSet=new Set(secs.map(s=>s.head).filter(v=>v!=null));
  const shown=paragraphs.map((p,i)=>({text:p.text,heading:headSet.has(i),toc:p.toc,inTable:p.inTable,
    ...paragraphSource(plan.paragraphs[i])}));
  const parts=ck.chunks(secs,paragraphs);
  const items=itemsOf(list);
  const allData=new Set();for(const d of data)for(const v of ck.numbers(d.text,{scale:d.scale}).set)allData.add(v);
  // 문단 맨 앞의 차례 표시(장 번호 01~07, 「## 5. 성장 전략」, 「1. 」)는 숫자 근거가 아니다. 모든 계획서에서 뺀다 — 초안 알아보기와 떼어 놓는다(GA4, 설계 검토 지적 1)
  const planNumbers=ck.numbers(paragraphs.map(p=>ck.ordinalFree(p.text,p.level!=null)).join('\n')).set;
  const canReplace=(pi,a,b)=>canEditRange(plan,pi,a,b);
  Object.assign(base,{plan:planInfo,data:data.map(d=>({name:d.name,sha256:d.sha256})),paragraphs:shown,sections:secs,totalChunks:parts.length,fromDraft:!!dh,empty});
  const notes=[],dropped={};
  const addDrops=d=>{for(const [k,v] of Object.entries(d))dropped[k]=(dropped[k]||0)+v;};
  const stop=code=>['LIMIT','LOGIN','CANCELLED','AUTH_CHANGED','NO_CLI','NATIVE'].includes(code);
  // 심사단: 업무 줄의 회사 심사위원과, 손님 설정이 지금 켜져 있으면 곁 회사 심사위원. 보내기 바로 앞에 설정을 다시 본다(GPT 검수 GA1 · 2회차 GA6 · 설계 검토 D1)
  const judges=panel(tools,spec,list),steps=parts.length+1+judges.length;
  let failedChunks=0;
  for(let i=0;i<parts.length;i++){
    if(Date.now()-started>RUN_MS){failedChunks+=parts.length-i;break;}
    const part=parts[i];
    hooks.progress?.({part:i+1,total:steps,title:part.title});
    const text=part.paras.map(pi=>paragraphs[pi].text).join('\n');
    const prompt=ck.chunkPrompt({chunk:part,paragraphs,title:part.title,files:ck.excerpt(text,data),items,guides:plan.guides});
    try{
      const answer=await tools.turn(prompt,notesSchema,{timeoutMs:TURN_MS,effort:EFFORT});
      const r=ck.checkNotes(answer,{chunk:part,paragraphs,files:data,allData,canReplace});
      notes.push(...r.notes);addDrops(r.dropped);
    }catch(e){
      if(stop(e.code)){if(e.code==='CANCELLED')throw e;await failed(e.code);throw e;}
      failedChunks++;
    }
  }
  hooks.progress?.({part:parts.length+1,total:steps,title:'평가 항목'});
  let checked=null,itemsFailed=false;
  try{
    const schema=structuredClone(itemsSchemaBase);
    schema.properties.items.items.properties.item.enum=items;
    const answer=await tools.turn(ck.itemsPrompt({secs,paragraphs,items,guides:plan.guides,draft:!!dh}),schema,{timeoutMs:TURN_MS,effort:EFFORT});
    checked=ck.checkItems(answer,{items,secs,planNumbers,allData,minChars:dh?150:600});addDrops(checked.dropped);
  }catch(e){
    if(stop(e.code)){if(e.code==='CANCELLED')throw e;await failed(e.code);throw e;}
    itemsFailed=true;
  }
  const status=itemsFailed||failedChunks*2>parts.length?'failed':failedChunks?'partial':'ok';
  const record={...base,status,reason:status==='failed'?(itemsFailed?'ITEMS':'CHUNKS'):null,failedChunks,notes,items:checked?.items||[],dropped};
  await write(record);
  if(status==='failed')return {summary:'이번에는 사업계획서를 읽지 못했습니다.',ref:id,alert:true};
  const thin=record.items.filter(x=>x.thin).length,count=notes.length+thin+empty.length;
  // 심사(설계 14.3): 읽은 기록을 먼저 쓴 뒤 앉은 심사위원마다 한 번 묻는다. 심사의 실패는 scores/에만 남는다(설계 검토 1)
  let judged='';
  if(judges.length){
    const {record,written}=await scoreRound({spec,hooks,tools,f,readId:id,paragraphs,secs,planNumbers,criteria:criteriaOf(list),rubric:rubricOf(list),judges,step0:parts.length+1,total:steps,kind:'read'});
    judged=written?scoreLine(record,await marksNow(store,f)):' 기록을 지워 심사는 남기지 않았습니다.';
  }
  return {summary:(count?`사업계획서에서 고칠 곳 ${count}곳을 찾았습니다.`:'사업계획서에서 고칠 곳을 찾지 못했습니다.')+judged,ref:id,alert:count>0};
}
/* 처음 심사단: 이 업무가 부를 수 있는 회사(asked) 가운데, 업무 줄의 회사와 손님 설정이 켜진 곁 회사의 심사위원 */
const panel=(tools,spec,list)=>{const s=settingsOf(list);return sc.seated(tools.asked||tools.providers||[spec.provider]).filter(j=>j.provider===spec.provider||s.others);};
/* 기록의 심사단(설계 14.3). 기록마다 옮긴다 */
const panelIds=rec=>Array.isArray(rec?.panel)?rec.panel:null;
/* 지금 꼴 기록: 심사단 · 지문 열쇠가 있고 근거가 모두 인용 글이다. 지문 꼴 근거가 든 앞 판 기록은 예전 판으로 본다(10회차 GA2) */
const freshRec=rec=>!!rec&&rec.scale===SCALE&&Array.isArray(rec.rubric)&&Array.isArray(rec.panel)&&typeof rec.seen==='string'&&!!rec.seens&&typeof rec.seens==='object'&&
  (rec.judges||[]).every(j=>(j.scores||j.kept?.scores||[]).every(s=>(s.basis??[]).every(q=>typeof q==='string')));
/* 문장 지문(설계 14.3 「심사 기록의 약속」, 설계 검토 D2): 문단은 조각(원래 글, 넣은 초안의 줄)으로, 조각은 문장으로 나눈다. 지문은 sha256 앞 16자 */
const partsOf=paragraphs=>paragraphs.map(p=>Array.isArray(p.parts)&&p.parts.length?p.parts:[p.text]);
const hashOf=t=>sha(Buffer.from(String(t).trim(),'utf8')).slice(0,16);
/* 심사위원에게 건넨 글(planBody, 4만 자를 넘으면 묶음마다 앞부분)의 문장만 본 것으로 둔다(3회차 GA3) */
/* 건넨 문장 단위 {i, k, from, to, h}. 지문은 건넨 글자 그대로다. 3천 자 경계에 걸친 문장은 건넨 앞부분만 센다(5 · 6회차 GA1 · GA4) */
function shownUnits(paragraphs,secs){
  const shown=new Map(sc.planBody(paragraphs,secs).map(r=>[r.n-1,r.text.length]));
  const out=[];
  partsOf(paragraphs).forEach((ps,i)=>{
    if(!shown.has(i))return;
    const lim=shown.get(i);let base=0;
    ps.forEach((t,k)=>{
      for(const x of sc.sentencesOf(t)){
        if(base+x.from>=lim)continue;
        const to=Math.min(x.to,lim-base);
        // 경계에 빈칸만 걸친 문장은 건넨 글이 아니다(7회차 GA3)
        if(!t.slice(x.from,to).trim())continue;
        out.push({i,k,from:x.from,to,h:hashOf(t.slice(x.from,to))});
      }
      base+=t.length+1;
    });
  });
  return out;
}
const seenOf=(paragraphs,secs)=>[...new Set(shownUnits(paragraphs,secs).map(u=>u.h))].sort();
/* 근거는 그 항목이 든 인용 글이다. 지금 계획서(조각마다, 빈칸을 접은 글)에 그 인용이 아직 있으면 남은 근거다.
   건넨 범위 · 빈칸 · 인용 밖 낱말이 바뀌어도 인용 글이 그대로면 남는다(7 · 8 · 9회차 GA1). 글이 아닌 앞 판 근거는 남은 것으로 본다 */
function quoteFinder(paragraphs){
  const hay=partsOf(paragraphs).flat().map(t=>ck.fold(t).s);
  // 숫자 중간에서 끊긴 일치(「이탈률 1」이 「이탈률 19%」 안에)는 같은 글이 아니다(10회차 GA1)
  const inside=(h,n)=>{for(let at=h.indexOf(n);at>=0;at=h.indexOf(n,at+1))if(!ck.cutsNumber(h,at,at+n.length))return true;return false;};
  return q=>{if(typeof q!=='string')return true;const n=ck.fold(q).s;return !n||hay.some(h=>inside(h,n));};
}
/* 지문 모음의 열쇠. 기록은 지문 모음을 seens{열쇠: 모음}에 한 번씩만 둔다 */
const keyOf=list=>sha(Buffer.from(list.join(','),'utf8')).slice(0,16);
/* 심사위원의 기준: 항목마다 {crit, score, key, seen}. seen은 그 점수를 실제로 정한 회차가 본 문장 지문이다.
   그 기록의 새 점수, 또는 이어 받은 기준(kept). 지문을 찾지 못하는 앞 꼴 기록은 기준으로 쓰지 않는다(설계 검토 D7) */
function baselineOf(rec,id){
  const x=rec?.judges?.find(j=>j.id===id);
  if(!x||!rec.seens||typeof rec.seens!=='object')return null;
  const rows=x.status==='ok'&&Array.isArray(x.scores)?x.scores:Array.isArray(x.kept?.scores)?x.kept.scores:null;
  if(!rows)return null;
  const out=rows.map(s=>({crit:s.crit,score:s.score,strong:!!s.strong,key:s.seen,seen:Array.isArray(rec.seens[s.seen])?rec.seens[s.seen]:null,basis:Array.isArray(s.basis)?s.basis:[],
    // 본체의 읽기 상한으로 내린 표시와 그때 심사위원이 준 표시(설계 14.8)
    ...(s.capped===true?{capped:true,raw:s.raw}:{})}));
  return out.every(s=>s.seen)?out:null;
}
/* 쉰 까닭을 한 문장으로(다시 심사에서 아무도 점수를 내지 못했을 때) */
const restLine=rows=>{const r=new Set(rows.map(x=>x.reason));
  if(r.size===1&&r.has('LIMIT'))return '이번 주 사용량을 다 써서 다시 심사하지 못했습니다.';
  if(r.size===1&&r.has('LOGIN'))return '로그인이 풀려 다시 심사하지 못했습니다.';
  if(r.size===1&&r.has('OFF'))return '다른 회사 심사위원 부르기가 꺼져 다시 심사하지 못했습니다.';
  return '이번에는 다시 심사하지 못했습니다.';};
/* 업무 답의 표시 방식은 끝날 때 다시 읽는다. 심사하는 동안 손님이 바꿨으면 바꾼 방식으로 쓴다(GPT 검수 GA3) */
const marksNow=async(store,f)=>settingsOf(await loadList(store,f).catch(()=>null)).marks;
const scoreLine=(rec,marks)=>{const s=sc.summary(rec.judges,rec.criteria);return s?` 심사 결과는 ${sc.tallyText(s.tally,marks)}입니다.`:' 심사는 하지 못했습니다.';};
/* 심사단마다 한 번 묻고 scores/에 남긴다. 한 심사위원의 한도 · 로그인은 그 자리만 비운다(설계 검토 2).
   곁 회사 심사위원은 손님 설정이 켜져 있을 때만, 보내기 바로 앞에 동기로 다시 보고 부른다. 쉰 심사위원은 앞 기준을 kept(점수와 지문만)로 이어 간다.
   확정한 기록은 남는다. 읽기 기록이 지워졌거나, 다시 심사에서 아무도 점수를 내지 못했으면 남기지 않는다(설계 14.3) */
async function scoreRound({spec,hooks,tools,f,readId,paragraphs,secs,planNumbers,criteria,rubric,judges,step0,total,previous=null,basedOn=null,kind,writeEmpty=true}){
  const {store,io}=tools;
  const at=Date.now(),id=stamp(at)+'-'+spec.id,out=[];
  const asked=tools.asked||tools.providers||[spec.provider];
  // 손님 설정을 동기로 읽는다. 읽지 못하거나 깨졌으면 끈 것으로 본다(설계 검토 D1)
  const allow=()=>{try{const v=JSON.parse(syncOf(io,'readFile')(f.list,'utf8'));return validList(v)&&settingsOf(v).others===true;}catch{return false;}};
  // 이번 회차가 본 문장 지문. 점수를 새로 정한 항목은 이 열쇠를, 그대로 둔 항목과 쉰 심사위원은 앞 기준의 열쇠를 단다
  const units=shownUnits(paragraphs,secs),cur=[...new Set(units.map(u=>u.h))].sort(),curKey=keyOf(cur),seens={[curKey]:cur};
  const quoteNow=quoteFinder(paragraphs);
  // 본체가 잰 읽기 흠(설계 14.8 「심사에 적용」). 심사위원에게 사실로 건네고 「읽기 쉬움」의 상한으로 쓴다
  const reading=rd.measurePlan(paragraphs,secs,{now:at});
  for(let i=0;i<judges.length;i++){
    const j=judges[i],base=previous?.get(j.id)||null,prev=base?.scores||null;
    // 항목마다 바뀐 문장(checkScore), 지시문에는 그 합
    const changed=base?crit=>base.changed.get(crit)||null:null,anyChanged=base?new Map([...base.changed.values()].flatMap(m=>[...m])):null;
    const removed=base?crit=>!!base.removed.get(crit):null,gone=base?[...base.removed].filter(([,v])=>v).map(([c])=>c):[];
    hooks.progress?.({part:step0+i+1,total,title:'심사 · '+j.name});
    const row={id:j.id,name:j.name,provider:j.provider,model:j.model,actualModel:'',status:'failed',reason:null,scores:null,line:'',reacts:[]};
    if(base){for(const b of base.scores)seens[b.key]=b.seen;row.kept={scores:base.scores.map(b=>({crit:b.crit,score:b.score,strong:!!b.strong,seen:b.key,basis:b.basis,...(b.capped?{capped:true,raw:b.raw}:{})}))};}
    const other=j.provider!==spec.provider;
    // 이 업무가 열지 않은 회사이거나 손님 설정이 꺼졌으면 부르지 않는다(2회차 GA6 · 설계 검토 D7)
    if(other&&(!asked.includes(j.provider)||!allow())){out.push({...row,status:'off',reason:'OFF'});continue;}
    try{
      const answer=await tools.turn(sc.scorePrompt({judge:j,paragraphs,secs,criteria,rubric,previous:prev,changed:anyChanged,removed:gone,reading}),sc.schemaFor(criteria),
        {provider:j.provider,model:j.model,timeoutMs:TURN_MS,effort:EFFORT,onInit:x=>{row.actualModel=String(x?.model||'').slice(0,80);},...(other?{allow}:{})});
      const r=sc.checkScore(answer,{criteria,paragraphs,secs,planNumbers,previous:prev,changed,removed,reading,rubric});
      if(r){
        const keyFor=s=>s.held?prev.find(b=>b.crit===s.crit)?.key||curKey:curKey;
        // 근거: 이번 인용 글. 보류한 항목은 이번에 다시 정하지 않았으니 앞 근거를 그대로 잇는다(7회차 GA2).
        // 인용 없이 같은 점수를 다시 준 항목은 앞 근거 가운데 지금 글에 남은 것만 잇고, 지운 글로 내린 점수는 근거가 없다(5회차 GA2 · 6회차 GA2 · GA5)
        const basisFor=s=>{
          const b=prev?.find(x=>x.crit===s.crit);
          if(s.loc)return s.quote?[s.quote]:[];
          if(b&&s.held)return b.basis;
          return b&&s.score===b.score?b.basis.filter(q=>quoteNow(q)):[];
        };
        Object.assign(row,{status:'ok',scores:r.scores.map(s=>{const {loc,...rest}=s;return {...rest,seen:keyFor(s),basis:basisFor(s)};}),line:r.line,reacts:r.reacts,dropped:r.dropped});delete row.kept;
      }else row.reason='ANSWER';
    }catch(e){
      if(['CANCELLED','AUTH_CHANGED'].includes(e.code))throw e;
      if(e.code==='OFF'){out.push({...row,status:'off',reason:'OFF'});continue;}
      row.reason=['LIMIT','LOGIN','NO_CLI'].includes(e.code)?e.code:'PROVIDER';
    }
    out.push(row);
  }
  const status=out.every(x=>x.status==='ok')?'ok':out.some(x=>x.status==='ok')?'partial':'failed';
  // 기록에는 쓰인 지문 모음만 둔다
  const used=new Set(out.flatMap(x=>(x.scores||x.kept?.scores||[]).map(s=>s.seen)).concat(curKey));
  const record={id,taskId:spec.id,at,readId,kind,scale:SCALE,criteria,rubric,panel:judges.map(j=>j.id),judges:out,status,basedOn,seen:curKey,seens:Object.fromEntries(Object.entries(seens).filter(([k])=>used.has(k)))};
  if(!writeEmpty&&status==='failed')return {record,written:false,empty:true};
  if(!await hooks.checkpoint())throw fail('CANCELLED');
  const live=()=>!hooks.signal?.aborted;
  let written=false;
  await store.line(spec.member,async()=>{
    // 기록 지우기가 그사이 읽기를 지웠으면 뒤늦은 심사를 남기지 않는다(GPT 검수 GA3). 다른 파일 오류는 업무 실패다(2회차 GA5)
    try{await io.stat(path.join(f.reads,readId+'.json'));}catch(e){if(e.code==='ENOENT')return;throw e;}
    // 확정 바로 앞에 취소를 본다(GPT 검수 GA2). 확정한 기록은 남고, 옛 기록 정리도 끝낸다(설계 14.3, 2회차 GA7)
    try{await store.writeJson(f.scores,id+'.json',record,live);}catch(e){if(!live())throw fail('CANCELLED');throw e;}
    written=true;
    const names=(await io.readdir(f.scores)).filter(n=>n.endsWith('.json')).sort();
    for(const old of names.slice(0,Math.max(0,names.length-LIMIT.scores)))await io.rm(path.join(f.scores,old),{force:true});
  });
  return {record,written};
}
/* 받아들인 고침과 넣은 초안을 넣은 문단(다시 심사 · 짓기가 함께 쓴다). 저장과 같은 합치기를 거친다. docx에서 합칠 수 없는 고침은 저장처럼 뺀다(설계 검토 D6).
   넣은 초안은 저장에서 새 문단이다. 문단 번호는 그대로 두고 줄마다 따로 된 조각(parts)으로 붙여, 앞 글이나 다른 줄과 걸친 인용을 받지 않는다(GPT 검수 GA8 · 2회차 GA12) */
function fixedParagraphs(read,state,plan){
  const planned=state.readId===read.id&&!readOnlyPlan(plan.kind)?plannedChanges(read,state,plan):{changes:[],inserts:[],skipped:0};
  const merged=editsForPlan(plan,planned.changes);
  const texts=read.paragraphs.map(p=>p.text);
  for(const c of merged.changes.slice().sort((x,y)=>y.from-x.from))texts[c.para]=texts[c.para].slice(0,c.from)+c.text+texts[c.para].slice(c.to);
  const parts=texts.map(t=>[t]);
  for(const ins of planned.inserts){if(parts[ins.after])for(const line of String(ins.text).split(/\r?\n/))if(line.trim())parts[ins.after].push(line);}
  const paragraphs=read.paragraphs.map((p,i)=>({text:parts[i].join('\n'),parts:parts[i],level:p.heading?1:null,toc:!!p.toc,inTable:!!p.inTable}));
  return {paragraphs,planned,merged};
}
/* 다시 심사(설계 14.3): 받아들인 고침과 넣은 초안을 문단에 넣어(저장과 같은 plannedChanges) 같은 심사위원에게 묻는다.
   앞 점수와 바뀐 문단을 건네고, 바뀐 문단에서 근거를 찾은 항목만 점수가 바뀐다(설계 검토 7) */
async function rescore(spec,hooks,tools){
  const {store,io}=tools;
  const f=files(store,spec.member,{id:spec.departmentId});
  const no=summary=>({summary,alert:true});
  const read=await latestRead(store,f,io);
  if(!read||!['ok','partial'].includes(read.status))return no('읽은 계획서가 없어 심사하지 못했습니다.');
  const list=await loadList(store,f).catch(()=>null);
  if(!list?.plan||list.plan.path!==read.plan?.path)return no('계획서가 바뀌어 다시 읽은 뒤 심사할 수 있습니다.');
  let plan;
  try{plan=await readPlan(io,read.plan.path);}catch{return no('계획서 파일을 찾지 못했습니다.');}
  if(plan.sha256!==read.plan.sha256)return no('계획서가 바뀌어 다시 읽은 뒤 심사할 수 있습니다.');
  // 심사단과 평가 기준은 첫 심사에서 정해지고 기록마다 옮긴다. 다시 심사에는 새 심사위원을 더하지 않는다(2회차 GA10 · 설계 검토 D4)
  const history=await scoresHistory(store,f,io,read.id);
  const prevRec=history[0]||null,ids=panelIds(prevRec);
  if(prevRec&&!freshRec(prevRec))return no('심사 기록이 예전 판이라 다시 읽은 뒤 심사할 수 있습니다.');
  if(prevRec&&criteriaMoved(prevRec,list))return no('평가 기준이 바뀌어 다시 읽은 뒤 심사할 수 있습니다.');
  const judges=ids?sc.JUDGES.filter(j=>ids.includes(j.id)):panel(tools,spec,list);
  if(!judges.length)return no('심사위원이 앉지 못했습니다.');
  const state=await loadState(store,f);
  const {paragraphs,planned,merged}=fixedParagraphs(read,state,plan);
  const planNumbers=ck.numbers(paragraphs.map(p=>ck.ordinalFree(p.text,p.level!=null)).join('\n')).set;
  // 기준은 가장 새 기록 하나에 있다. 심사위원마다 새 점수나 이어 받은 기준(kept)이다(GPT 검수 GA4 · 2회차 GA8).
  // 바뀐 문장은 그 기준 때 본 문장 지문(seen)에 없는 문장이다(GPT 검수 GA5 · 2회차 GA9 · 설계 검토 D2)
  const criteria=prevRec?.criteria||criteriaOf(list),rubric=prevRec?.rubric||rubricOf(list);
  const nowParts=partsOf(paragraphs);
  // 항목마다 그 점수를 정한 회차의 지문과 견준다. 근거를 잘못 짚어 그대로 둔 항목은 다음 회차에도 바뀐 문장을 짚을 수 있다
  const sentences=nowParts.map(ps=>ps.map(t=>sc.sentencesOf(t).map(x=>({from:x.from,to:x.to,h:hashOf(t.slice(x.from,x.to))}))));
  // 지운 문장: 근거 문장 가운데 지금 글에 없는 것(3회차 GA4). 바뀐 문장은 이번에 건넬 글자 그대로 센다(4 · 5 · 6회차 GA1)
  const units=shownUnits(paragraphs,read.sections),quoteNow=quoteFinder(paragraphs);
  const diffCache=new Map();
  const diffFrom=(key,list)=>{
    if(diffCache.has(key))return diffCache.get(key);
    const seen=new Set(list),m=new Map();
    for(const u of units)if(!seen.has(u.h)){const key2=u.i+':'+u.k;if(!m.has(key2))m.set(key2,[]);m.get(key2).push([u.from,u.to]);}
    diffCache.set(key,m);return m;
  };
  const previous=new Map();
  for(const j of judges){
    const b=baselineOf(prevRec,j.id);
    if(!b)continue;
    // 지운 근거: 그 항목이 인용으로 든 문장(basis)이 지금 글에 없다. 근거와 무관한 글을 지운 것은 그 항목에 들지 않는다(5회차 GA2)
    previous.set(j.id,{scores:b,changed:new Map(b.map(row=>[row.crit,diffFrom(row.key,row.seen)])),removed:new Map(b.map(row=>[row.crit,row.basis.some(q=>!quoteNow(q))]))});
  }
  // 모든 심사위원이 기준을 가졌고 어느 항목에도 그 뒤로 바뀌거나 지운 문장이 없으면 부르지 않는다(설계 검토 D10 · 3회차 GA4)
  if(judges.every(j=>{const p=previous.get(j.id);return p&&[...p.changed.values()].every(m=>m.size===0)&&[...p.removed.values()].every(v=>!v);}))return {summary:'고친 곳이 없어 점수가 그대로입니다.',alert:false};
  const basedOn=sha(Buffer.from(JSON.stringify({changes:merged.changes,inserts:planned.inserts}),'utf8'));
  const {record,written,empty}=await scoreRound({spec,hooks,tools,f,readId:read.id,paragraphs,secs:read.sections,planNumbers,criteria,rubric,judges,step0:0,total:judges.length,previous,basedOn,kind:'score',writeEmpty:false});
  // 아무도 점수를 내지 못하면 기록을 남기지 않아 앞 결과가 그대로 보인다(설계 검토 D3)
  if(empty)return no(restLine(record.judges));
  if(!written)return no('기록을 지워 다시 심사를 남기지 않았습니다.');
  const s=sc.summary(record.judges,record.criteria);
  return {summary:s?`다시 심사했습니다. 지금 ${sc.tallyText(s.tally,await marksNow(store,f))}입니다.`:'이번에는 다시 심사하지 못했습니다.',alert:!s};
}

/* 짓기(설계 14.4 「짓기의 약속」): 받아들인 고침과 넣은 초안을 넣은 글, 지금 고른 회사 자료, 가장 새 심사를 건네 한 번 묻는다.
   확인을 거친 판만 compose/에 남긴다. 답 전체를 버린 회차와 실패는 남기지 않아 앞 판이 그대로 보인다 */
const judgedOf=rec=>{
  if(!freshRec(rec))return null;
  const ok=rec.judges.filter(j=>j.status==='ok'&&Array.isArray(j.scores));
  if(!ok.length)return null;
  const MK={1:'✕',2:'△',3:'○'};
  // 본체의 「읽기 쉬움」 한마디는 짓기에 건네지 않는다. 그 한마디에는 본체가 잰 흠의 숫자가 들 수 있다. 계획서에 없는 숫자라 짓기가 받아 쓰면 그 글이 버려진다.
  // 읽기 흠은 짓기의 읽기 기준과 읽기 검수가 따로 본다. 표시는 건넨다. 공고의 「읽기 쉬움」은 다른 항목처럼 건넨다
  const ownRead=sc.ownRead(rec.criteria,rec.rubric);
  return rec.criteria.map(crit=>({crit,marks:ok.map(j=>MK[j.scores.find(s=>s.crit===crit)?.score]||'').filter(Boolean),
    why:ownRead&&crit===sc.READ?[]:ok.map(j=>j.scores.find(s=>s.crit===crit)).filter(s=>s&&!s.held&&!s.capped&&typeof s.why==='string'&&!s.why.endsWith('까닭을 확인하지 못했습니다.')).map(s=>s.why)}));
};
async function compose(spec,hooks,tools){
  const {store,io}=tools;
  const f=files(store,spec.member,{id:spec.departmentId});
  const no=summary=>({summary,alert:true});
  const read=await latestRead(store,f,io);
  if(!read||!['ok','partial'].includes(read.status))return no('읽은 계획서가 없어 계획서를 짓지 못했습니다.');
  const list=await loadList(store,f).catch(()=>null);
  if(!list?.plan||list.plan.path!==read.plan?.path)return no('계획서가 바뀌어 다시 읽은 뒤 만들 수 있습니다.');
  let plan;
  try{plan=await readPlan(io,read.plan.path);}catch{return no('계획서 파일을 찾지 못했습니다.');}
  if(plan.sha256!==read.plan.sha256)return no('계획서가 바뀌어 다시 읽은 뒤 만들 수 있습니다.');
  const {use,calc}=settingsOf(list);
  const state=await loadState(store,f);
  const {paragraphs}=fixedParagraphs(read,state,plan);
  // 짓기 판의 지문: 고름, 쓰임, 셈, 고른 자료. 이것이 바뀌면 화면이 「다시 만들기」를 권한다(설계 검토 bizplan-compose-design 13)
  const basedOn=composeKey(state,read.id,list),inKey=inputKey(state,read.id,list);
  // 회사 자료는 지금 고른 것이다. 읽지 못한 자료는 빼고 업무 답에 수를 적는다
  const {data,missing,dataIn}=await readChosen(io,list);
  // 손님이 「그대로 두기」한 어긋남의 자료 근거 줄은 짓기에 건네지 않는다. 손님의 고름이 말없이 뒤집히지 않게(설계 검토 10)
  // 고름은 읽기 기록이 아니라 손님 고름(state.choices, 열쇠 「n번호」)에 있다(GPT 검수 GA1)
  const kept=keptEvidence(read,state);
  // 파일이 아니라 근거 글로 가린다. 그 근거 글이 든 줄은 어느 자료에 있든 건네지 않는다(설계 검토 r3, GPT 검수 r3 GA3 · GA9)
  const usable=cp.usableData(data,kept);
  const pick=(text,max)=>{const ex=ck.excerpt(text,usable,max);return usable.map(u=>({...u,lines:ex.find(e=>e.번호===u.n)?.줄||[]}));};
  const judged=judgedOf((await scoresHistory(store,f,io,read.id).catch(()=>[]))[0]||null);
  const ask=async(prompt,schema,part,total,title)=>{
    hooks.progress?.({part,total,title});
    let actual='';
    const answer=await tools.turn(prompt,schema,{provider:spec.provider,timeoutMs:COMPOSE_MS,effort:EFFORT,onInit:x=>{actual=String(x?.model||'').slice(0,80);}});
    return {answer,actual};
  };
  const failText=e=>e.code==='LIMIT'?'이번 주 사용량을 다 써서 계획서를 짓지 못했습니다.':e.code==='LOGIN'?'로그인이 풀려 계획서를 짓지 못했습니다.':'이번에는 계획서를 짓지 못했습니다.';
  let intro='',pages,dropped={},cut=0,actualModel='',failedPages=0;
  // 짓기가 한도 · 로그인 · CLI 없음으로 멈춘 까닭. 멈췄으면 읽기 검수 차례도 부르지 않는다(GPT 검수 v2 GB5)
  let composeStop=null;
  // 읽기 검수(설계 14.8)가 다시 물을 묶음: 고칠 수 있는 쪽, 건넨 문단과 자료, 쪽 꼴
  const groups=[];
  if(use==='submit'){
    // 제출본: 가장 높은 제목 단계의 장마다 한 쪽, 세 쪽씩 차례를 나눠 짓는다. 빠진 쪽만 「짓지 못했습니다」로 둔다(설계 검토 6 · 9)
    const all=cp.submitPages(read.sections,i=>plan.paragraphs[i]?.level,i=>read.paragraphs[i]?.text,i=>(paragraphs[i]?.parts||[]).length>1);
    if(!all.length)return no('계획서에 장이 없어 제출본을 짓지 못했습니다.');
    const want=all.slice(0,cp.LIMIT.pages);cut=all.length-want.length;
    const runs=cp.batches(want,i=>paragraphs[i]?.text.length||0);
    const drop=w=>{dropped[w]=(dropped[w]||0)+1;};
    const got=new Map();let stop=null;
    for(let k=0;k<runs.length&&!stop;k++){
      const run=runs[k],idx=run.pages.flatMap(p=>p.paras);
      // 쪽마다 글은 1만 2천 자까지 건넨다. 넘는 장은 앞부분만 짓고, 확인도 건넨 글만 본다(GPT 검수 GA13 · r2 GA9)
      const {body,shown,want:sentPages}=cp.submitBody(run.pages,paragraphs);
      const files_=pick(idx.map(i=>paragraphs[i]?.text||'').join('\n'),cp.LIMIT.dataChars/2);
      try{
        const {answer,actual}=await ask(cp.composePrompt({body,files:files_,judged,use,calc,pages:run.pages,first:k===0}),cp.schemaFor({use,calc,parts:run.pages.map(p=>p.part)}),k+1,runs.length,'계획서 짓기 · '+run.pages[0].title);
        actualModel=actualModel||actual;
        const r=cp.checkSubmit(answer,{calc,paragraphs:shown,files:files_},sentPages,drop);
        if(k===0)intro=r.intro;
        // 쪽마다 그 쪽의 문단 번호를 판에 적는다. 말로 고치기가 같은 문단을 건넨다(설계 검토 4b P1-3)
        run.pages.forEach((w,i)=>{if(r.pages[i])got.set(w.part,{...r.pages[i],paras:w.paras});});
        const allowed=new Map(sentPages.map(w=>[w.part,new Set(w.paras)]));
        groups.push({parts:new Set(run.pages.map(w=>w.part)),body,shown,files:files_,allowedOf:O=>allowed.get(O.part)||null,schema:{use,calc,parts:run.pages.map(w=>w.part)},always:false});
      }catch(e){
        if(['CANCELLED','AUTH_CHANGED'].includes(e.code))throw e;
        // 한도 · 로그인은 남은 차례도 못 한다. 그 밖의 실패는 그 차례의 쪽만 비운다
        if(['LIMIT','LOGIN','NO_CLI'].includes(e.code))stop=e;
      }
    }
    pages=want.map(w=>got.get(w.part)||{part:w.part,name:w.title,title:w.title,head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],empty:true,failed:true,paras:w.paras});
    failedPages=pages.filter(p=>p.failed).length;
    if(failedPages===pages.length)return no(stop?failText(stop):'계획서를 짓지 못했습니다. 다시 만들어 주세요.');
    // 첫 쪽 요약(설계 14.8): 계획서 전체를 건네 따로 한 차례 짓는다. 쪽 번호는 0이다. 못 지으면 그 쪽만 「짓지 못했습니다」로 둔다.
    // 장 쪽이 모두 비어도 요약 쪽은 계획서 전체로 지을 수 있다. 요약 쪽까지 비었을 때만 판을 남기지 않는다(GPT 검수 v2 GB3)
    let brief=null;
    if(!stop){
      const files_=pick(paragraphs.map(p=>p.text).join('\n'),cp.LIMIT.dataChars),body=sc.planBody(paragraphs,read.sections);
      try{
        const {answer}=await ask(cp.composePrompt({body,files:files_,judged,use,calc,brief:true,first:false}),cp.schemaFor({use,calc,parts:[0],brief:true}),runs.length+1,runs.length+1,'계획서 짓기 · '+cp.BRIEF_NAME);
        brief=cp.checkBrief(answer,{calc,paragraphs,files:files_},drop);
        if(brief)groups.push({parts:new Set([0]),body,shown:paragraphs,files:files_,allowedOf:()=>null,schema:{use,calc,parts:[0],brief:true},always:false});
      }catch(e){
        if(['CANCELLED','AUTH_CHANGED'].includes(e.code))throw e;
        if(['LIMIT','LOGIN','NO_CLI'].includes(e.code))stop=e;
      }
    }
    pages=[brief||{part:0,name:cp.BRIEF_NAME,title:cp.BRIEF_NAME,head:'',lead:'',body:[],nums:[],tables:[],gaps:[],end:'',why:[],cites:[],empty:true,failed:true,brief:true},...pages];
    failedPages=pages.filter(p=>p.failed).length;
    // 요약 쪽 차례가 한도 · 로그인 · CLI 문제로 멈췄으면 근거를 찾기 전에 멈춘 것이다. 그 까닭으로 끝낸다(GPT 다시 검수 v2r GA13)
    if(pages.every(p=>p.empty))return no(stop?failText(stop):EMPTY_TEXT);
    composeStop=stop;
  }else{
    const files_=pick(paragraphs.map(p=>p.text).join('\n'),cp.LIMIT.dataChars);
    let answer;
    try{({answer,actual:actualModel}=await ask(cp.composePrompt({body:sc.planBody(paragraphs,read.sections),files:files_,judged,use,calc}),cp.schemaFor({use,calc}),1,1,'계획서 짓기'));}
    catch(e){if(['CANCELLED','AUTH_CHANGED'].includes(e.code))throw e;return no(failText(e));}
    const r=cp.checkSummary(answer,{calc,paragraphs,files:files_});
    if(!r)return no('계획서를 짓지 못했습니다. 다시 만들어 주세요.');
    ({intro,pages,dropped}=r);
    if(pages.every(p=>p.empty))return no(EMPTY_TEXT);
    groups.push({parts:new Set(cp.PARTS.map(x=>x.part)),body:sc.planBody(paragraphs,read.sections),shown:paragraphs,files:files_,allowedOf:()=>null,schema:{use,calc},always:true});
  }
  // 읽기 검수(설계 14.8): 지은 판을 본체가 재고, 걸린 쪽만 검수 차례가 고친 뒤 다시 잰다. 남은 흠은 판에 적어 화면이 알린다.
  // 요약본은 첫 검수 차례를 늘 돌리고 잰 흠이 남으면 한 번 더, 제출본은 잰 흠이 있는 묶음만 한 번. 검수가 막혀도 지은 판은 남긴다
  const measureOpts=measureOptsOf(use,paragraphs);
  const firstFlaws=rd.measure(pages,measureOpts),rawPages=pages;
  // 짓기가 멈춘 까닭(한도 · 로그인 · CLI 없음)은 검수도 막는다. 검수 차례를 부르지 않고 그 까닭을 적는다(GPT 검수 v2 GB5)
  let flaws=firstFlaws,rounds=0,qaStop=composeStop?composeStop.code:null,cutNums=0,missed=0;
  // 못 고쳤다고 한 흠은 그 쪽을 마지막으로 본 검수 차례의 답만 남긴다. 둘째 차례가 고쳤으면 첫 차례의 답은 지운다(GPT 검수 r2 GA20)
  const saidOf=new Map();
  // 얹은 검수 답을 차례대로 간직한다: {answer, ctx(applyRound에 준 것 그대로), group}. 뜻 확인이 걸린 쪽을 빼고 다시 얹는다(설계 「뜻 확인 차례」 6)
  const applied=[];
  const maxRounds=use==='submit'?1:rd.LIMITS.rounds;
  for(let round=1;round<=maxRounds&&!qaStop;round++){
    const todo=groups.filter(g=>round===1&&g.always||flaws.some(x=>g.parts.has(x.part)));
    if(!todo.length)break;
    let answered=false;
    for(const g of todo){
      const mine=flaws.filter(x=>g.parts.has(x.part));
      // 앞 묶음의 고침으로 이 묶음의 흠이 이미 없어졌으면 차례를 부르지 않는다. 고칠 쪽이 없는 요청이 사용량을 쓰거나 답 못 받음으로 남지 않게 한다(GPT 다시 검수 v2r GA12)
      if(!mine.length&&!(round===1&&g.always))continue;
      // 둘째 차례부터는 잰 흠이 남은 쪽만 고칠 수 있다(설계 검토 7)
      // 제출본은 잰 흠이 있는 쪽만 고칠 수 있다. 흠 없는 쪽은 같은 묶음이어도 보이지 않고 답도 받지 않는다. 요약본의 첫 차례만 모든 쪽을 본다
      // (GPT 검수 v2 다시 보낸 B GB2: 세 쪽 묶음에서 한 쪽만 걸려도 세 쪽이 모두 수정 대상이었다)
      const parts=round===1&&g.always?g.parts:new Set(mine.map(x=>x.part)),now=pages.filter(x=>parts.has(x.part));
      try{
        // 검수의 답 꼴은 앞 판의 긴 본문 문단(400자까지)을 글자 그대로 돌려줄 수 있다(GPT 검수 v2 GA13)
        const {answer}=await ask(rd.qaPrompt({flaws:mine,pages:now,body:g.body,files:g.files,use,calc,self:true}),
          rd.qaSchema(cp.schemaFor({...g.schema,...(g.always?{}:{parts:g.schema.parts.filter(x=>parts.has(x))}),legacy:true}).properties.pages.items,now.length),round,maxRounds,'읽기 검수');
        // 답이 없거나 꼴이 틀리면 그 묶음은 검수하지 못한 것이다. 검수하고 고칠 곳이 없었던 것과 갈라 적는다(GPT 검수 GA17)
        if(!answer||!Array.isArray(answer.pages)){missed++;continue;}
        answered=true;
        // 답 얹기는 {pages, flaws, reverted(쪽째 되돌린 수), held(칸만 되돌린 수), cut}를 돌려준다. 판에는 검수가 뺀 숫자(cut)만 적는다
        const ctx={submit:use==='submit',calc,paragraphs:g.shown,files:g.files,parts,allowedOf:g.allowedOf};
        const r=rd.applyRound(pages,answer,ctx,measureOpts);
        pages=r.pages;flaws=r.flaws;cutNums+=r.cut;
        applied.push({answer,ctx,group:g});
        const left=rd.cleanLeft(answer?.left,parts);
        for(const part of parts)saidOf.set(part,left.filter(x=>x.part===part));
      }catch(e){
        if(['CANCELLED','AUTH_CHANGED'].includes(e.code))throw e;
        // 한도 · 로그인은 남은 검수도 못 한다. 시간 초과나 답 오류는 그 묶음만 건너뛴다. 어느 쪽이든 지은 판은 남긴다
        if(['LIMIT','LOGIN','NO_CLI'].includes(e.code)){qaStop=e.code;break;}
        missed++;
      }
    }
    if(answered)rounds++;
  }
  // 뜻 확인 차례(설계 14.8 「뜻 확인 차례」 · 「뜻 확인 둘째」): 읽기 검수가 글을 바꾼 칸만 모델이 한 번 더 읽는다. 답은 칸마다 same이나 stronger뿐이고 막는 쪽으로만 쓴다.
  // stronger인 칸(걸린 칸)은 그 칸만 검수 전 글로 덮고 그 쪽을 한 번 다시 묻는다. 답을 못 받은 칸이나 엇갈린 판정이 있는 쪽은 쪽째 검수 전 판으로 되돌린다.
  // 되돌리는 길은 다시 얹기다. 간직한 검수 답에서 쪽째 되돌릴 쪽(drop)을 빼고, 걸린 칸(cells)은 그 회차의 앞 판 값으로 덮은 채 검수 전 판에 첫 회차부터 다시 얹는다.
  // 덮은 뒤에도 applyRound의 칸 규칙과 쪽 지킴이가 그대로 돌아 쪽 사이로 옮긴 숫자의 규칙을 다시 지킨다
  const replay=(drop,cells)=>{
    let P=rawPages,F=firstFlaws,cut=0;
    for(const {answer,ctx} of applied){
      const kept=answer.pages.filter(A=>!(A&&typeof A==='object'&&drop.has(A.part)));
      const here=new Set(kept.filter(A=>A&&typeof A==='object').map(A=>A.part));
      const r=rd.applyRound(P,{...answer,pages:kept},ctx,measureOpts,cells.filter(c=>here.has(c.part)));
      P=r.pages;F=r.flaws;cut+=r.cut;
    }
    return {pages:P,flaws:F,cut};
  };
  let meaning=null;
  const changed=rd.changedUnits(rawPages,pages);
  if(changed.length){
    // same을 받은 쪽은 그때의 쪽 글 전체(모든 칸과 빈자리)와 그 쪽의 인용을 적어 둔다(rd.pageSeal). 다시 얹은 뒤 쪽 글이 한 글자라도 다르면 확인하지 못한 고침이다.
    // 칸의 글로 적으면 같은 쪽의 다른 칸이 검수 전 글로 돌아가 조건이 사라져도 지난다(GPT 다시 검수 v2r GA2).
    // 글이 같아도 인용이 다르면 다른 쪽으로 본다. same은 그때의 인용을 근거로 받은 판정이다(GPT 다시 검수 둘째 v2r2 GA9).
    // 걸린 칸이 있는 쪽(걸린 쪽)은 첫 물음에서 봉인을 받지 않는다. 다시 묻기가 모두 same일 때 봉인을 새로 적는다
    const hold=new Set(),same=new Map(),cells=new Map(),qaPages=pages;
    let asked=0,reasked=0,first=0;
    const noOf=new Map(rawPages.map((p,no)=>[p.part,no]));
    const live=()=>[...cells.values()].filter(c=>!hold.has(c.part));
    // 묻는 칸을 읽기 검수의 묶음마다 나눈다. 건네는 글이 1만 2천 자를 넘으면 쪽 단위로 나눠 차례를 더 쓴다(설계 8, 설계 검토 8)
    const planOf=list=>{
      const plan=[];
      for(const g of groups){
        const mine=list.filter(c=>g.parts.has(c.part));
        if(!mine.length)continue;
        const ctx={paragraphs:g.shown,files:g.files,allowedOf:g.allowedOf};
        for(const asks of rd.meaningBatches(mine,a=>JSON.stringify(rd.meaningData({asks:a,raw:rawPages,now:pages,ctx})).length))plan.push({asks,ctx});
      }
      return plan;
    };
    // 묶음마다 한 차례다. 진행 표시의 차례 번호는 base에 이어 매긴다(설계 「뜻 확인 둘째」 설계 검토 8). 돌려주는 것은 물은 칸 수다.
    // 첫 물음은 시간 초과나 답 오류면 같은 차례를 한 번 다시 묻는다. 한도 · 로그인 · CLI 없음은 남은 차례를 묻지 않는다(설계 7, 설계 검토 3).
    // 다시 묻기(tries 1)는 다시 부르지 않는다. 판정 없는 답을 받은 쪽은 쪽째 되돌린다. 다시 부른 답의 same으로 고침이 실리던 길을 막는다(GPT 검수 bizplan-meaning-cell-20261201 GA1).
    // 확인하지 못한 고침은 싣지 않는다. 막힌 차례와 아직 묻지 않은 차례의 쪽, 답을 못 받은 차례의 쪽은 쪽째 되돌린다. 받은 답은 took(물은 칸, 답)에 넘긴다
    const askPlan=async(plan,base,took,tries=2)=>{
      let n=0;
      for(let k=0;k<plan.length;k++){
        const {asks,ctx}=plan[k];
        let back=null;
        if(!qaStop)n+=asks.length;
        for(let t=0;t<tries&&!back&&!qaStop;t++){
          try{back=rd.meaningVerdict((await ask(rd.meaningPrompt({asks,raw:rawPages,now:pages,ctx}),rd.meaningSchema(asks),base+k+1,base+plan.length,'읽기 검수')).answer,asks);}
          catch(e){
            if(['CANCELLED','AUTH_CHANGED'].includes(e.code))throw e;
            if(['LIMIT','LOGIN','NO_CLI'].includes(e.code))qaStop=e.code;
          }
        }
        if(qaStop){for(const x of plan.slice(k))for(const a of x.asks)hold.add(a.part);break;}
        if(!back){missed++;for(const a of asks)hold.add(a.part);continue;}
        took(asks,back);
      }
      return n;
    };
    // 굳히기(모델 없이, 되풀이). 다시 얹은 판에서 아래 쪽을 쪽째 되돌린다. 더 되돌릴 쪽이 없을 때까지 되풀이하고, 되풀이마다 되돌릴 쪽이 늘어 쪽 수만큼이면 모든 쪽이 돌아간다.
    // - 봉인: same을 받은 쪽인데 쪽 글이나 인용이 그때와 다르다. 봉인 없이 검수 전 글과 달라진 쪽이다(v2r GA2 · v2r2 GA9).
    //   걸린 쪽을 이 규칙에서 빼는 것은 다시 묻기 전까지만이다. 다시 묻기 뒤(after)에는 봉인과 같은 쪽만 남는다(설계 「뜻 확인 둘째」 설계 검토 1).
    // - 쪽 사이로 옮긴 숫자: 어떤 숫자 열쇠의 개수가 제 검수 전 쪽보다 늘었고, 그 열쇠가 되돌린 글에 있다. 되돌린 글은 쪽째 되돌린 쪽의 검수 전 글과 다른 쪽의 걸린 칸의 검수 전 글이다.
    //   쪽 A의 숫자를 쪽 B로 옮긴 고침에서 A만 되돌리면 그 숫자가 A에도 B에도 남는다. 옮긴 숫자는 한 덩이로 되돌린다(v2r GA1).
    //   있고 없음이 아니라 개수로 본다. B에 원래 같은 숫자가 하나 있었어도 하나가 더 늘었으면 옮겨 온 것이다(v2r2 GA8).
    // - 걸린 쪽의 걸린 칸이 다시 얹은 뒤에도 검수 전 글과 다르다(설계 검토 5).
    // - 걸린 쪽 안에서 옮긴 숫자(설계 검토 2): 걸린 칸의 검수 전 글에 있는 열쇠의 개수가 검수 전 쪽과 뜻 확인 전 쪽의 개수보다 많다(겹침).
    //   걸린 칸의 고친 글에 있는 열쇠의 개수가 두 쪽의 개수보다 적다(사라짐). 걸린 칸과 상관없는 숫자 빼기와 더하기는 걸지 않는다
    const settle=after=>{
      for(let pass=0;hold.size||cells.size;pass++){
        const r=pass>rawPages.length?{pages:rawPages,flaws:firstFlaws,cut:0}:replay(hold,live());
        pages=r.pages;flaws=r.flaws;cutNums=r.cut;
        const unitsOf=new Map();for(const c of live()){if(!unitsOf.has(c.part))unitsOf.set(c.part,[]);unitsOf.get(c.part).push(c.unit);}
        const loose=new Set(rd.changedUnits(rawPages,pages).map(c=>c.part));
        const backKeys=new Set();for(const part of hold)for(const k of rd.pageNumKeys(rawPages[noOf.get(part)]))backKeys.add(k);
        const cellKeys=[...unitsOf].map(([part,units])=>({part,keys:new Set(units.flatMap(u=>rd.unitNumKeys(rawPages[noOf.get(part)],u)))}));
        const backOf=(k,part)=>backKeys.has(k)||cellKeys.some(x=>x.part!==part&&x.keys.has(k));
        const more=new Set();
        pages.forEach((p,no)=>{
          if(p===rawPages[no]||hold.has(p.part))return;
          const raw=rawPages[no],units=unitsOf.get(p.part)||null;
          if(same.has(p.part)?same.get(p.part)!==rd.pageSeal(p):loose.has(p.part)&&(after||!units)){more.add(p.part);return;}
          const own=rd.pageNumCounts(raw),now=rd.pageNumCounts(p);
          for(const [k,n] of now)if(n>(own.get(k)||0)&&backOf(k,p.part)){more.add(p.part);return;}
          if(!units)return;
          if(units.some(u=>rd.unitCanon(raw,u)!==rd.unitCanon(p,u))){more.add(p.part);return;}
          const fixed=qaPages[no],mid=rd.pageNumCounts(fixed),at=(m,k)=>m.get(k)||0;
          for(const k of new Set(units.flatMap(u=>rd.unitNumKeys(raw,u))))if(at(now,k)>Math.max(at(own,k),at(mid,k))){more.add(p.part);return;}
          for(const k of new Set(units.flatMap(u=>rd.unitNumKeys(fixed,u))))if(at(now,k)<Math.min(at(own,k),at(mid,k))){more.add(p.part);return;}
        });
        if(!more.size)break;
        for(const part of more)hold.add(part);
      }
    };
    // 읽기 검수가 도중에 막힌 판은 뜻 확인을 부르지 않고 달라진 쪽을 모두 되돌린다(설계 7, 설계 검토 11)
    if(qaStop)for(const c of changed)hold.add(c.part);
    else{
      // 첫 물음: stronger인 칸은 걸린 칸이다. 답을 못 받은 칸이나 엇갈린 판정이 있는 쪽은 쪽째 되돌린다. 걸린 칸이 없고 모두 same인 쪽은 봉인한다
      const plan=planOf(changed);first=plan.length;
      asked=await askPlan(plan,0,(asks,back)=>{
        for(const a of asks){
          if(back.pages.has(a.part))hold.add(a.part);
          else if(back.cells.has(rd.cellKey(a)))cells.set(rd.cellKey(a),{part:a.part,unit:a.unit});
        }
        for(const a of asks)if(!hold.has(a.part)&&!live().some(c=>c.part===a.part))same.set(a.part,rd.pageSeal(pages[a.no]));
      });
    }
    settle(false);
    // 다시 묻기(한 번): 걸린 칸이 있고 쪽째 되돌리지 않은 쪽에서 아직 검수 전 글과 다른 칸을 모두 묻는다. 걸린 칸은 검수 전 글로 돌아가 있어 묻지 않는다.
    // 다른 칸으로 옮겨 둔 조건이 걸린 칸을 덮어 쓴 뒤 그 쪽 어디에도 남지 않았으면 그 칸이 stronger가 된다.
    // stronger이거나 답을 못 받은 칸이 있는 쪽, 엇갈린 판정이 있는 쪽은 쪽째 되돌린다. 모두 same이면 그 쪽의 봉인을 새로 적는다. 그 뒤에 달라진 쪽은 더 묻지 않고 쪽째 되돌린다
    const again=rd.changedUnits(rawPages,pages).filter(c=>live().some(x=>x.part===c.part));
    if(again.length){
      reasked=await askPlan(planOf(again),first,(asks,back)=>{
        for(const a of asks)if(back.pages.has(a.part)||back.cells.has(rd.cellKey(a)))hold.add(a.part);
        for(const a of asks)if(!hold.has(a.part))same.set(a.part,rd.pageSeal(pages[a.no]));
      },1);
      settle(true);
    }
    const kept=live();
    meaning={asked,held:hold.size,cells:kept.length,reasked};
    // 뜻 확인이 되돌린 쪽은 검수 전 글이다. 그 쪽의 검수 답이 남긴 못 고친 흠(left)은 지운다(v2r GA10).
    // 걸린 칸만 덮어 검수 전 글과 같아진 쪽도 지운다. 고친 글이 남은 걸린 쪽의 흠은 둔다(설계 「뜻 확인 둘째」 설계 검토 7)
    for(const part of hold)saidOf.delete(part);
    const still=new Set(rd.changedUnits(rawPages,pages).map(c=>c.part));
    for(const c of kept)if(!still.has(c.part))saidOf.delete(c.part);
  }
  const leftSaid=pages.flatMap(p=>saidOf.get(p.part)||[]);
  const reading=rd.report({before:firstFlaws,flaws,rounds,said:leftSaid,cut:cutNums,stop:qaStop,missed,now:measureOpts.now,meaning});
  // 검수가 쪽을 바꿨으면 검수 전 판도 남긴다. 되돌리기 한 번으로 줄이기 전 판을 볼 수 있다(설계 검토 7)
  const polished=pages.some((p,i)=>p!==rawPages[i]&&JSON.stringify(p)!==JSON.stringify(rawPages[i]));
  failedPages=pages.filter(p=>p.failed).length;
  if(!await hooks.checkpoint())throw fail('CANCELLED');
  const at=Date.now(),id=stamp(at)+'-'+spec.id;
  const live=()=>!hooks.signal?.aborted;
  let written=false;
  await store.line(spec.member,async()=>{
    // 기록 지우기가 그사이 읽기를 지웠으면 남기지 않는다(심사와 같다). 쓴 뒤의 취소는 되돌리지 않는다
    try{await io.stat(path.join(f.reads,read.id+'.json'));}catch(e){if(e.code==='ENOENT')return;throw e;}
    const latest=(await composeHistory(store,f,io,read.id))[0]||null,seq0=(latest?.seq||0)+1;
    // 같은 읽기에서 다시 지으면 지금 판을 부모로 둔다. 되돌리기 한 번으로 고친 판이 돌아오고, 손님 말 기록도 이어진다(설계 검토 4b P1-6)
    const base={taskId:spec.id,at,readId:read.id,basedOn,inputKey:inKey,use,calc,provider:spec.provider,model:actualModel,
      data:data.map(d=>({name:d.name,sha256:d.sha256})),dataIn,intro,dropped,cut,missing,
      // 다시 지은 판은 손님 말 인용이 없다. 가장 새 스무 개만 옮긴다(GPT 4b r2 GA3)
      saidLog:keepSaid(Array.isArray(latest?.saidLog)?latest.saidLog:[],pages)};
    const parent=latest?.id||null;
    let record;
    if(polished){
      // 검수 전 판(숫자 확인만 거친 판과 그때 잰 흠)과 고친 판(그 다음 판)을 함께 쓴다. 취소하면 둘 다 남기지 않는다(다시 본 설계 「검수 전 판 쓰기」, GPT 검수 GA1)
      const id0=stamp(at)+'-'+randomUUID();
      const raw={...base,id:id0,kind:'compose',seq:seq0,parent,pages:rawPages,failedPages:rawPages.filter(p=>p.failed).length,reading:rd.report({flaws:firstFlaws,now:measureOpts.now})};
      record={...base,id,kind:'polish',seq:seq0+1,parent:id0,pages,failedPages,reading};
      try{await writePair(io,f.compose,[{name:id0+'.json',value:raw},{name:id+'.json',value:record}],live);}
      catch(e){if(!live())throw fail('CANCELLED');throw e;}
    }else{
      record={...base,id,kind:'compose',seq:seq0,parent,pages,failedPages,reading};
      try{await store.writeJson(f.compose,id+'.json',record,live);}
      catch(e){if(!live())throw fail('CANCELLED');throw e;}
    }
    written=true;
    await pruneCompose(store,io,f,read.id,record).catch(()=>{});
  });
  if(!written)return no('기록을 지워 지은 계획서를 남기지 않았습니다.');
  const blank=pages.filter(p=>p.empty&&!p.failed).length;
  // 「1쪽」은 첫 쪽으로 읽힌다. 화면과 같은 쪽 번호(01 · 02)로 적는다(Opus 대체 화면 검수 F2)
  const nos=f=>pages.map((p,i)=>f(p)?String(i+1).padStart(2,'0'):'').filter(Boolean).join(' · ');
  const tail=(failedPages?` ${nos(p=>p.failed)}쪽은 짓지 못했습니다.`:'')+(blank?` ${nos(p=>p.empty&&!p.failed)}쪽은 근거를 찾은 글이 없어 비었습니다.`:'')+(missing?` 회사 자료 ${missing}개는 읽지 못해 빼고 지었습니다.`:'');
  // 읽기 검수가 잰 흠과 고친 수. 남은 흠은 화면이 쪽마다 알린다
  // 답을 받지 못한 묶음이 있으면 검수가 끝난 것처럼 말하지 않는다. 막혀서 그만둔 때는 위 글이 말한다(GPT 검수 v2 GB6)
  const unanswered=!!reading.missed&&!reading.stop;
  const read_=(reading.stop?' 읽기 검수는 끝까지 하지 못했습니다.':reading.before?` 읽기 검수에서 흠 ${reading.before}곳 가운데 ${reading.fixed}곳을 고쳤습니다.`:'')
    +(unanswered?' 읽기 검수 답을 받지 못한 곳이 있습니다.':'');
  return {summary:(use==='submit'?`제출본을 요약과 ${pages.length-1}쪽으로 만들었습니다.`:'계획서를 요약과 네 쪽으로 만들었습니다.')+tail+read_,ref:id,alert:!!(failedPages||blank||missing||unanswered)};
}
/* 판 두 개를 함께 쓴다(다시 본 설계 「검수 전 판 쓰기」, 설계 검토 17). 임시 파일 둘을 먼저 쓰고(office-features.cjs의 writeJson과 같은 꼴: wx · 0o600 · sync)
   취소와 계정 바뀜(live)을 한 번 본다. 그다음 이름 바꾸기 둘을 기다림 없이 잇달아 한다. 사이에 취소도 계정 바뀜도 끼어들지 못한다.
   첫 판(검수 전 판)을 먼저 잇는다. 둘째 이름 바꾸기가 디스크 오류로 실패하면 첫 판을 지우고 다시 던진다. 임시 파일은 끝에 늘 지운다.
   둘째 이름 바꾸기와 첫 판 지우기가 함께 실패하면 검수 전 판이 남는다. 그 판은 숫자 확인을 넘었고 제 흠을 적은 판이다(설계의 「한계로 남는 것」) */
async function writePair(io,folder,list,live){
  await io.mkdir(folder,{recursive:true,mode:0o700});
  const temps=[];
  try{
    for(const {name,value} of list){
      const temp=path.join(folder,'.'+name+'.'+randomUUID()+'.tmp');
      const handle=await io.open(temp,'wx',0o600);
      temps.push(temp);
      try{await handle.writeFile(JSON.stringify(value),'utf8');await handle.sync();}finally{await handle.close();}
    }
    if(!live())throw fail('CANCELLED');
    const rename=syncOf(io,'rename');
    rename(temps[0],path.join(folder,list[0].name));
    try{rename(temps[1],path.join(folder,list[1].name));}
    catch(e){await io.rm(path.join(folder,list[0].name),{force:true}).catch(()=>{});throw e;}
  }finally{for(const t of temps)await io.rm(t,{force:true}).catch(()=>{});}
}
/* 판을 잴 때의 설정. 제출본 쪽은 원래 장의 글자 수와 견준다(설계 14.8 「분량」) */
const measureOptsOf=(use,paragraphs,now=Date.now())=>({use,now,charsOf:p=>Array.isArray(p?.paras)?p.paras.reduce((n,i)=>n+(paragraphs[i]?.text.length||0),0):0});

/* 말로 고치기(설계 14.4 「말로 고치기의 약속(4b)」, 설계 검토 bizplan-revise-design-20261129).
   손님 말과 고칠 판은 act가 revise/<업무 id>.json에 적는다. 끝나면 어느 쪽이든 그 파일을 지운다(설계 검토 4b P2-4) */
const CHANGED_TEXT='그사이 판이 바뀌었습니다. 지금 판에서 다시 말씀해 주세요.';
const REMAKE_TEXT='지은 뒤 고친 곳이나 회사 자료가 바뀌어 먼저 다시 만들어야 고칠 수 있어요.';
const INPUT_TEXT={plan:'계획서가 바뀌어 다시 읽은 뒤 고칠 수 있습니다.',planMissing:'계획서 파일을 찾지 못했습니다.',input:REMAKE_TEXT};
/* 지금의 입력(고른 계획서 · 고름 · 넣은 초안 · 자료 경로와 지문)이 판이 기댄 입력과 같은지. 시작할 때와 쓰기 바로 앞에서 본다(설계 검토 4b P1-3, GPT 4b GA1).
   짓기 때 읽지 못한 자료는 판에 수(missing)로 남는다. 같은 자료가 여전히 없으면 같은 입력이다(GA6) */
async function sameInput(store,f,io,read,cur){
  const list=await loadList(store,f).catch(()=>null);
  if(!list?.plan||list.plan.path!==read.plan?.path)return {ok:false,why:'plan'};
  let plan;
  try{plan=await readPlan(io,read.plan.path);}catch{return {ok:false,why:'planMissing'};}
  if(plan.sha256!==read.plan.sha256)return {ok:false,why:'plan'};
  const state=await loadState(store,f);
  if(!cur.inputKey||cur.inputKey!==inputKey(state,read.id,list))return {ok:false,why:'input'};
  // 고른 자료는 경로마다 그 지문(못 읽었으면 없음)으로 견준다. 수와 차례만으로는 옮긴 파일을 가리지 못한다(GPT 4b r2 GA1 · GA6)
  const {data,dataIn}=await readChosen(io,list);
  if(!Array.isArray(cur.dataIn)||JSON.stringify(dataIn)!==JSON.stringify(cur.dataIn))return {ok:false,why:'input'};
  return {ok:true,list,plan,state,data};
}
/* 고른 자료를 읽는다. dataIn은 경로마다 읽은 지문이고, 읽지 못한 경로는 null이다 */
async function readChosen(io,list){
  const data=[],dataIn=[];let missing=0;
  for(const d of (list?.data||[]).slice(0,LIMIT.dataFiles)){
    try{const x=await readData(io,d.path);data.push(x);dataIn.push([d.path,x.sha256]);}catch{missing++;dataIn.push([d.path,null]);}
  }
  return {data,missing,dataIn};
}
/* 손님 말 기록은 가장 새 스무 개와, 판이 아직 인용하는 말이다. 이어 온 칸의 근거가 기록 밖으로 밀려 다시 확인에서 떨어지지 않게 한다(GPT 4b GA3) */
function keepSaid(log,pages){
  const cited=new Set(pages.flatMap(pg=>(pg.cites||[]).filter(c=>c.kind==='said').map(c=>c.n)));
  return log.filter((x,i)=>i>=log.length-20||cited.has(x.seq));
}
async function revise(spec,hooks,tools){
  const {store,io}=tools;
  const f=files(store,spec.member,{id:spec.departmentId});
  const no=summary=>({summary,alert:true});
  const reqPath=path.join(f.revise,spec.id+'.json');
  try{
    let req=null;try{req=await store.readJson(reqPath);}catch{}
    if(!req||typeof req.text!=='string'||!req.text.trim()||typeof req.versionId!=='string')return no('고칠 말을 찾지 못했습니다. 다시 써 주세요.');
    const said=req.text.trim().slice(0,cp.SAID);
    const read=await latestRead(store,f,io);
    if(!read||!['ok','partial'].includes(read.status))return no('읽은 계획서가 없어 고치지 못했습니다.');
    const cur=(await composeHistory(store,f,io,read.id))[0]||null;
    if(!cur||cur.id!==req.versionId)return no(CHANGED_TEXT);
    // 판이 기댄 입력(고름 · 넣은 초안 · 자료 경로와 자료 지문)이 지금과 같을 때만 고친다(설계 검토 4b P1-3)
    const inp=await sameInput(store,f,io,read,cur);
    if(!inp.ok)return no(INPUT_TEXT[inp.why]||REMAKE_TEXT);
    const {plan,state,data}=inp;
    const submit=cur.use==='submit',calc=cur.calc===true;
    const {paragraphs}=fixedParagraphs(read,state,plan);
    const usable=cp.usableData(data,keptEvidence(read,state));
    let shown=paragraphs,body,parts,allowedOf=()=>null,part=null;
    if(submit){
      // 제출본은 고른 한 쪽만. 판에 적힌 그 쪽의 문단을 짓기와 같은 상한으로 건넨다
      const pg=cur.pages.find(x=>x.part===req.part);
      if(!pg||!(pg.brief===true||Array.isArray(pg.paras)))return no('고칠 쪽을 찾지 못했습니다.');
      part=pg.part;parts=new Set([pg.part]);
      // 요약 쪽은 계획서 전체를 건넨다(설계 14.8)
      if(pg.brief===true)body=sc.planBody(paragraphs,read.sections);
      else{
        const sb=cp.submitBody([{part:pg.part,title:pg.title,paras:pg.paras}],paragraphs);
        body=sb.body;shown=sb.shown;
        const allowed=new Set(sb.want[0].paras);allowedOf=O=>O.part===pg.part?allowed:null;
      }
    }else{body=sc.planBody(paragraphs,read.sections);parts=new Set(cp.PARTS.map(x=>x.part));}
    const planText=(submit?body.map(x=>x.text):paragraphs.map(x=>x.text)).join('\n');
    const files_=cp.reviseFiles(usable,cur.pages,said,planText,submit?cp.LIMIT.dataChars/2:cp.LIMIT.dataChars);
    const saidLog=(Array.isArray(cur.saidLog)?cur.saidLog:[]).filter(x=>x&&Number.isInteger(x.seq)&&typeof x.text==='string');
    hooks.progress?.({part:1,total:1,title:'계획서 고치기'});
    let answer,actualModel='';
    try{answer=await tools.turn(cp.revisePrompt({said,saidLog,pages:cur.pages,body,files:files_,use:cur.use,calc,part}),cp.reviseSchema({use:cur.use,calc,part}),
      {provider:spec.provider,timeoutMs:COMPOSE_MS,effort:EFFORT,onInit:x=>{actualModel=String(x?.model||'').slice(0,80);}});}
    catch(e){
      if(['CANCELLED','AUTH_CHANGED'].includes(e.code))throw e;
      return no(e.code==='LIMIT'?'이번 주 사용량을 다 써서 계획서를 고치지 못했습니다.':e.code==='LOGIN'?'로그인이 풀려 계획서를 고치지 못했습니다.':'이번에는 계획서를 고치지 못했습니다.');
    }
    const r=cp.checkRevise(answer,{prev:cur.pages,submit,calc,paragraphs:shown,files:files_,said:new Map([[0,said],...saidLog.map(x=>[x.seq,x.text])]),parts,allowedOf});
    const replyRaw=typeof answer?.reply==='string'?answer.reply.trim().slice(0,cp.REPLY):'';
    const keptText=n=>`고친 곳 가운데 ${n}곳은 근거를 찾지 못해 앞 판 그대로 두었어요.`;
    // 바뀐 칸이 없으면 판을 남기지 않는다. 숫자 확인을 넘은 솔리오의 답은 업무 답에 붙여 화면에 보인다(설계 검토 4b P3-3)
    if(!r.changed.length)return no(r.kept?keptText(r.kept):'고칠 곳을 찾지 못해 앞 판 그대로 두었어요.'+(replyRaw&&cp.replyOk(replyRaw,cur.pages,cur.pages)?' 솔리오: '+replyRaw:''));
    const units=r.changed.filter(c=>!/\.\d+$/.test(c.field)).length;
    // 답 글의 숫자는 새 판이나 앞 판의 글 안에만. 못 넘거나 앞 판대로 둔 칸이 있으면 본체가 쓴 글로 바꾼다(설계 검토 6, 4b P1-4)
    const reply=r.kept?keptText(r.kept):replyRaw&&cp.replyOk(replyRaw,r.pages,cur.pages)?replyRaw:`말씀대로 ${units}곳을 고쳤어요. 고친 칸에 「고침」을 달았어요.`;
    if(!await hooks.checkpoint())throw fail('CANCELLED');
    const at=Date.now(),id=stamp(at)+'-'+spec.id;
    const live=()=>!hooks.signal?.aborted;
    let result=null;
    await store.line(spec.member,async()=>{
      try{await io.stat(path.join(f.reads,read.id+'.json'));}catch(e){if(e.code==='ENOENT'){result='gone';return;}throw e;}
      // 쓰기 바로 앞에서 지금 판이 아직 고칠 때의 판인지 다시 본다. 그사이 되돌리기나 다른 판이 섰으면 남기지 않는다(설계 검토 4b P2-3)
      // 그사이 계획서를 새로 읽었으면 이 읽기의 판은 지금 판이 아니다(GPT 4b r2 GA5)
      const nowRead=await latestRead(store,f,io);
      if(!nowRead||nowRead.id!==read.id){result='input';return;}
      const latest=(await composeHistory(store,f,io,read.id))[0]||null;
      if(!latest||latest.id!==cur.id){result='changed';return;}
      // AI를 기다리는 사이 고름이나 자료가 바뀌었으면 남기지 않는다(GPT 4b GA1)
      const again=await sameInput(store,f,io,read,cur);
      if(!again.ok){result=again.why;return;}
      const seq=(latest.seq||0)+1;
      // 이번 말의 인용(n=0)은 새 판 번호로 적는다(설계 검토 4b P3-2)
      const pages=r.pages.map(pg=>({...pg,cites:(pg.cites||[]).map(c=>c.kind==='said'&&c.n===0?{...c,n:seq}:c)}));
      const record={id,taskId:spec.id,at,readId:read.id,kind:'revise',basedOn:cur.basedOn,inputKey:cur.inputKey,use:cur.use,calc,seq,parent:cur.id,
        provider:spec.provider,model:actualModel,data:cur.data,dataIn:cur.dataIn,intro:cur.intro||'',pages,dropped:cur.dropped||{},cut:cur.cut||0,missing:cur.missing||0,
        failedPages:pages.filter(x=>x.failed).length,said,saidLog:keepSaid([...saidLog,{seq,at,text:said}],pages),reply,changed:r.changed,kept:r.kept,
        // 말로 고친 판은 차례 없이 다시 재서 남은 흠만 적는다(설계 14.8 「기록」)
        reading:rd.report({flaws:rd.measure(pages,measureOptsOf(cur.use,paragraphs,at)),now:at})};
      try{await store.writeJson(f.compose,id+'.json',record,live);}catch(e){if(!live())throw fail('CANCELLED');throw e;}
      result='ok';
      await pruneCompose(store,io,f,read.id,record).catch(()=>{});
    });
    if(result==='gone')return no('기록을 지워 고친 계획서를 남기지 않았습니다.');
    if(INPUT_TEXT[result])return no(INPUT_TEXT[result]);
    if(result!=='ok')return no(CHANGED_TEXT);
    return {summary:'계획서를 고쳤습니다.'+(r.kept?` ${r.kept}곳은 근거를 찾지 못해 앞 판 그대로 두었습니다.`:''),ref:id,alert:r.kept>0};
  }finally{
    try{await io.rm(reqPath,{force:true});}catch{}
  }
}

module.exports={id:'bizplan',name:'사업계획서',
  attach:dept=>/기획/.test(String(dept?.name||'')),
  snapshot,act,run,PLAN_EXTENSIONS,isReadOnly,localFormat,outlineOf,
  // 시험용
  readPlan,readData,saveCopy,plannedChanges,mergeParagraphChanges,draftAnchor,draftMarkdown,CHAPTERS,LIMIT,seenOf,quoteFinder,keepSaid,judgedOf};
