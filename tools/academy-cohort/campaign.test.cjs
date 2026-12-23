'use strict';
const test=require('node:test'), ok=require('node:assert/strict');
const {attendance,venues,report}=require('./campaign.cjs');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {dated,undated}=require('../../experiences/academy-cohort/dated.cjs');
dated();
const at=s=>Date.parse(s+'+09:00');
const place=(id,focus='강사',state='미접촉',paid=false,day=16)=>({id,focus,name:id+' 채널',state,paid,day});
const cases=[place('T01'),place('T02','강사','문의 중'),place('T03','강사','거절'),place('T04','강사','미접촉',true),
    place('T05','강사','게시'),place('T06','강사','보류'),place('T07','강사','허용'),place('T08','강사','종료'),
    place('T09','강사','미접촉',false,17),place('O01','3회반'),place('O02','1회반')];
const summary=['강사1기','사장님3회','사장님1회'].map(kind=>({kind,registered:0,count:1,target:6,gap:5}));
const see=(date,s=summary)=>venues(cases,s,at('2026-12-'+date)).join('\n');
test('오늘의 새 창구와 세 반의 목표를 구분한다',()=>{
  const s=see('16T10:00');
  ok.match(s,/T01 채널/);ok.doesNotMatch(s,/T0[2-9] 채널/);
  ok.match(s,/O01 채널/);ok.match(s,/O02 채널/);ok.match(s,/문의 중 1곳/);
  ok.match(see('17T10:00'),/T09 채널/);
  ok.doesNotMatch(see('17T10:00',summary.map(r=>({...r,gap:0}))),/채널/);
  ok.doesNotMatch(see('17T10:00',summary.map(r=>({...r,registered:12}))),/채널/);
});
test('한국 시각 18시 두 마감을 나눠 반영한다',()=>{
  ok.match(see('27T17:59'),/강사1기.*마감 48시간 이내/);
  ok.doesNotMatch(see('27T18:00'),/T01 채널/);
  ok.match(see('30T17:59'),/사장님1회.*마감 48시간 이내/);
  ok.doesNotMatch(see('30T18:00'),/채널/);
});
function batch(changes={},rec={}){
  return {merged:[{kind:'사장님1회',state:'확정',id:'A001',accepted:true,verified:true,date:'2027-03-09',...changes}],
  active:new Map([['A001',{enabled:true,pre:true,at:at('2026-12-16T10:00'),item:{status:'new'},...rec}]])};
}
const show=(b,date,feb='')=>attendance(b,feb,at(date+'T10:00')).join('\n');
test('취소와 대기, 미확인, 비활성, 다른 모집, 대체일 미정은 준비 항목에서 제외한다',()=>{
  for(const b of [batch({state:'취소'}),batch({state:'대기'}),batch({accepted:false}),batch({verified:false}),
    batch({},{pre:false}),batch({},{enabled:false}),batch({kind:'맞춤 출강'})])ok.doesNotMatch(show(b,'2027-03-08'),/A001/);
  const b=batch({kind:'사장님3회',date:'2027-02-10'});
  ok.doesNotMatch(show(b,'2027-02-09','09'),/A001/);ok.doesNotMatch(show(b,'2027-02-09'),/A001/);
  ok.match(show(b,'2027-02-09','10'),/A001/);
});
test('접수 24시간 경과, 이틀 전, 전날, 당일 확인만 하며 원본은 바꾸지 않는다',()=>{
  const b=batch(),before=structuredClone(b);
  ok.match(show(b,'2027-03-07'),/이틀 전/);ok.match(show(b,'2027-03-08'),/미회신만으로 취소하지/);
  ok.match(show(b,'2027-03-09'),/실제 출석/);ok.doesNotMatch(show(b,'2027-03-10'),/A001/);
  ok.deepEqual(b,before);
  ok.match(show(batch({state:'접수'}),'2026-12-17'),/24시간/);
  ok.doesNotMatch(show(batch({state:'접수'},{item:{status:'closed'}}),'2026-12-17'),/24시간/);
});
test('대장이 잘못되어도 접수 보고를 막지 않는다',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'shift-campaign-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const now=at('2026-12-17T10:00');
  ok.equal(report(root,batch(),summary,'',now),'');
  fs.mkdirSync(path.join(root,'1기_실제모집_20261216'));
  const result=report(root,batch({state:'접수'}),summary,'',now);
  ok.match(result,/모집처 추천 미확인/);ok.match(result,/24시간/);

  let calls=0;
  const fail=()=>{throw Object.assign(new Error('PRIVATE_PATH'),{code:'ETIMEDOUT'});};
  const recovered=report(root,batch(),summary,'',now,()=>++calls===1?fail():cases);
  ok.equal(calls,2);ok.match(recovered,/다시 읽어/);ok.match(recovered,/T01 채널/);
  calls=0;
  const unavailable=report(root,batch({state:'접수'}),summary,'',now,()=>{calls++;fail();});
  ok.equal(calls,2);ok.match(unavailable,/시간 초과/);ok.match(unavailable,/24시간/);
  ok.doesNotMatch(unavailable,/검토 후보|PRIVATE_PATH/);
  for(const [props,label] of [
    [{code:'ENOENT',syscall:'spawnSync python'},'Python 실행 경로'],
    [{code:'ENOENT',syscall:'open'},'대장 또는 창구 목록 경로'],
    [{code:'EACCES'},'파일 접근 상태'],[{code:'EBUSY'},'파일 접근 상태'],
    [{status:1},'대장 읽기 프로그램과 엑셀 파일'],[{},'대장과 창구 목록의 형식 및 내용']
  ]){
    const text=report(root,batch(),summary,'',now,()=>{throw Object.assign(new Error('PRIVATE_PATH'),props);});
    ok.ok(text.includes(label));ok.doesNotMatch(text,/검토 후보|PRIVATE_PATH/);
  }
});

test('합성 장부에서 열 위치와 상태를 읽고 수식이나 다른 기관으로 바뀌면 멈춘다',t=>{
  const {execFileSync}=require('node:child_process');
  const reader=require('./campaign.cjs').read;
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'shift-xlsx-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const folder=path.join(root,'1기_실제모집_20261216');fs.mkdirSync(folder);
  const names=Array.from({length:80},(_,i)=>place((i<30?'T':'O')+String(i+1).padStart(2,'0'),i<30?'강사':'1회반'));
  const fn=path.join(folder,'창구목록.json');
  fs.writeFileSync(fn,JSON.stringify(names));
  const xml=String.raw`
import json,sys,pathlib,zipfile
p=pathlib.Path(sys.argv[1])
ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
data=json.loads((p/'창구목록.json').read_text('utf8'))
with zipfile.ZipFile(p/'모집대장.xlsx','w') as z:
 z.writestr('xl/workbook.xml',f'<workbook xmlns="{ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="모집처" r:id="r1"/></sheets></workbook>')
 z.writestr('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="r1" Target="worksheets/sheet3.xml"/></Relationships>')
 z.writestr('xl/sharedStrings.xml',f'<sst xmlns="{ns}"><si><t>거절</t></si></sst>')
 rows=''
 for i,x in enumerate(data,6):
  if i==6 and sys.argv[2]=='missing':continue
  form='<f>1+2</f>' if i==6 and sys.argv[2]=='formula' else ''
  rows+=f'<row r="{i}"><c r="B{i}"><v>{x["id"]}</v></c><c r="C{i}"><v>{x["focus"]}</v></c><c r="D{i}" t="inlineStr"><is><t>{x["name"]}</t></is></c><c r="E{i}" t="s">{form}<v>0</v></c></row>'
 z.writestr('xl/worksheets/sheet3.xml',f'<worksheet xmlns="{ns}"><sheetData>{rows}</sheetData></worksheet>')
`;
  const fixture=mode=>execFileSync('python',['-I','-c',xml,folder,mode],{windowsHide:true});
  fixture('ok');
  ok.equal(reader(folder).length,80);
  ok.equal(reader(folder)[0].state,'거절');
  ok.match(report(root,batch(),[],'',at('2026-12-16T12:00')),/신청 집계/);
  fs.writeFileSync(fn,JSON.stringify(names.map((x,i)=>i?x:{...x,name:'다른 기관'})));
  ok.throws(()=>reader(folder));
  fs.writeFileSync(fn,JSON.stringify(names));
  fixture('formula');ok.throws(()=>reader(folder));
  fixture('missing');ok.throws(()=>reader(folder));
});

test('모집 점검은 과정마다 게시 근거와 신청 부족 정도를 따로 본다',()=>{
  const list=venues(cases,summary,at('2026-12-20T10:00')).join('\n');
  ok.match(list,/중간 점검.*실무 강사 모임.*공개수업은 일시와 진행자가 확정/);
  ok.match(list,/대장에 게시 기록이 없습니다.*1인 창조기업 지원센터/);
  ok.match(list,/업종별 지부와 지역 상인회.*공고 하나/);
  ok.match(venues(cases.filter(p=>p.state!=='게시'),summary,at('2026-12-20T10:00')).join('\n'),/허용된 곳의 게시 범위와 링크 조건/);
  ok.match(see('20T10:00',summary.map(r=>({...r,count:0,gap:6}))),/휴대폰 제출 안내/);
  ok.match(see('24T10:00',summary.map(r=>({...r,count:3,gap:3}))),/마감 전 점검.*추가 노출 전에/);
  ok.doesNotMatch(see('19T10:00'),/공개수업/);
  ok.doesNotMatch(see('20T10:00',summary.map(r=>({...r,gap:0}))),/중간 점검/);
});
test('각 마감 48시간 경계에서 문구를 바꾸고 마감 후에는 추가 제안을 중지한다',()=>{
  const heads=t=>(see(t).match(/마감 48시간 이내/g)||[]).length;
  ok.equal(heads('25T17:59'),0);ok.equal(heads('25T18:00'),1);
  ok.match(see('25T17:59'),/T01 채널/);
  ok.doesNotMatch(see('25T18:00'),/T01 채널|새 후보와 첫 문장|공개수업/);
  ok.match(see('25T18:00'),/O02 채널/);
  ok.doesNotMatch(see('28T18:00'),/검토 후보|안내문에서/);
  ok.equal(heads('27T18:00'),0);ok.equal(heads('28T18:00'),2);
  ok.equal(heads('30T18:00'),0);ok.doesNotMatch(see('30T18:00'),/안내문에서|검토 후보|공개수업/);
});
test('날짜를 비운 동안에는 모집처를 추천하지 않고 대장도 열지 않는다',t=>{
  undated(t);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'shift-undated-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'1기_실제모집_20261216'));
  let calls=0;
  const text=report(root,batch({state:'접수'}),summary,'',at('2026-12-24T10:00'),()=>{calls++;return cases;});
  ok.equal(calls,0);ok.match(text,/모든 모집 연락을 보류/);ok.match(text,/24시간/);
  ok.doesNotMatch(text,/채널|검토 후보|마감/);
});
