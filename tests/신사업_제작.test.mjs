import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cases,proof,examples,logbook} from '../tools/신사업/실습자료.mjs';
import {prepare,sample} from '../tools/신사업/제작.mjs';
import {practice} from '../tools/신사업/첫시험.mjs';
test('선택한 이름의 모든 음절과 자모, 같은 후보의 서로 다른 종성 보존',()=>{
  const cards=examples.slice(0,10).map(pair=>proof(...pair));
  for(const [i,c] of cards.entries()){
    if(i<8)assert.equal(c.letters.length,i+1);
    assert.equal(c.letters.map(x=>x.syllable).join(''),c.selected);
    assert.ok(c.letters.every(x=>[2,3].includes(x.parts.length)));
  }
  assert.deepEqual(cards[8].letters[1].parts,['ㄹ','ㅏ','ㄴ']);
  assert.deepEqual(cards[9].letters[1].parts,['ㄹ','ㅏ','ㅇ']);
  for(const pair of examples.slice(10)) assert.throws(()=>proof(...pair));
  for(const x of ['ㄴ','나랑\n','나랑'.normalize('NFD'),'가'.repeat(9)]) assert.throws(()=>proof('Наран',x));
});
test('지점과 선택한 과정 순서대로 구성. 고객 표기 미확정, 납품 지시, 중복 과정, 명단은 거절',()=>{
  const x=prepare({training:{branch:'LAB-02',modules:['logbook','bus']}});
  assert.deepEqual(x.tasks.map(t=>t.id),['logbook','bus']);
  assert.equal(x.cards,undefined);
  for(const request of [{...sample,send:true},{cards:[]},{cards:[{...sample.cards[0],confirmed:false}]},
   {training:{...sample.training,branch:'../private'}},{training:{...sample.training,modules:['bus','bus']}},
   {training:{...sample.training,modules:['unknown']}},{training:{...sample.training,staff:[]}}])assert.throws(()=>prepare(request));
});
test('앞선 체크아웃 자료 보존, 인계의 미완료 업무만 선별, 근거 변동 차단',()=>{
  const x=cases();
  assert.deepEqual(x.slice(0,2),practice());
  assert.equal(x[2].answer,'heating');
  assert.match(x[2].example,/1208/);
  const job=JSON.parse(readFileSync(new URL('../experiences/path-vr/workday/jobs/hotel-front/job.json',import.meta.url)));
  const step=job.scenes.find(s=>s.id==='shift-end').steps.find(s=>s.id==='logbook');
  step.options[2].then[0].text='changed';
  assert.throws(()=>cases(job));
  step.tool.rows[3][1]+=' 끝';
  assert.throws(()=>logbook(job));
});

import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {processQueue} from '../tools/신사업/확정시안.mjs';
import {digest} from '../tools/신사업/실습자료.mjs';

test('명시적으로 확인한 사내 시안만 한 번. 변경, 미확정, 처리 중 회수와 훼손은 분리',()=>{
 const root=mkdtempSync(join(tmpdir(),'proof-')),dir=join(root,'확정자료');
 mkdirSync(dir);
 const file=join(dir,'1'.repeat(32)+'.json');
 const save=(request,confirmed=true)=>writeFileSync(file,JSON.stringify({reviewOnly:true,confirmed,request}));
 const make=req=>digest(prepare(req)),read=(_,seal)=>({source:seal});
 const run=()=>processQueue(root,make,read);
 save({cards:sample.cards},false);assert.equal(run().check,1);
 save({cards:sample.cards});
 const r=run();assert.equal(r.created.length,1);assert.doesNotMatch(JSON.stringify(r),/아누진|Анужин|seal/);
 assert.equal(run().existing,1);assert.equal(run().created.length,0);
 assert.equal(processQueue(root,make,()=>{throw Error('changed')}).check,1);
 save({training:sample.training});
 const cut=processQueue(root,req=>{save({cards:sample.cards},false);return make(req)},read);
 assert.equal(cut.check,1);assert.equal(cut.created.length,0);
 save({training:sample.training});assert.equal(run().created[0].videoNeedsReview,true);
 save({...sample});assert.equal(run().check,1);
});
