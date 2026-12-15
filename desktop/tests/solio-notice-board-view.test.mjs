import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepKeyOf,checkedKeysFromResult,kstTodayYmd,isValidYmd,deadlineInfo} from '../renderer/solio-notice-board.mjs';

test('한국 날짜의 마감 3일 전부터 마감 당일과 다음날을 구별한다',()=>{
  const before=Date.parse('2026-12-17T14:59:59.999Z');
  assert.equal(kstTodayYmd(before),'2026-12-17');
  assert.equal(kstTodayYmd(before+1),'2026-12-18');
  assert.equal(deadlineInfo('2026-12-21',kstTodayYmd(before)).days,4);
  assert.equal(deadlineInfo('2026-12-21',kstTodayYmd(before+1)).state,'imminent');
  assert.equal(deadlineInfo('2026-12-21','2026-12-21').days,0);
  assert.equal(deadlineInfo('2026-12-21','2026-12-22').state,'overdue');
  assert.equal(deadlineInfo('','2026-12-22').state,'none');
  assert.equal(isValidYmd('2027-02-29'),false);
  assert.equal(isValidYmd('2028-02-29'),true);
});
test('빈 줄이 있는 공고와 원문에 없는 서류를 보관할 때 줄 번호와 분류를 사용한다',()=>{
  const preparation=[{kind:'source',line:1},{kind:'condition',line:3},{kind:'documents',line:null}];
  assert.deepEqual(preparation.map(prepKeyOf),['source@1','condition@3','documents@0']);
  assert.deepEqual(checkedKeysFromResult({preparation,checked:new Set([1,2])}),['condition@3','documents@0']);
});

import {createMiniWindow} from './fixtures/mini-dom.mjs';
import {mountSolioDesign} from '../renderer/solio-design-view.mjs';
import {emptyCanon} from '../renderer/solio-design-model.mjs';
import {compareNotice} from '../src/solio-notice-compare.cjs';

const settle=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));};
const demo={id:'test',title:'공고 A',text:'업종: 교육\n제출서류: 계획서',sourceId:'PBLN_000000000128381',
  deadline:'2027-03-21',remind:true,checked:[],planVersion:3,updatedAt:1000};
async function setup(t,opt={}){
  const {window,document:doc}=createMiniWindow();
  const host=doc.createElement('section');
  doc.body.append(host);
  const canon=emptyCanon();
  canon.version=3;
  canon.identity.industry='교육';
  const sessionStamp='a'.repeat(32), stamp={ok:true,expectedVersion:3,sessionStamp};
  const state={member:'a'.repeat(32),removed:[],item:{...demo,...opt.item},revision:1,puts:[]};
  const canonApi={
    snapshot:async()=>({...stamp,accountKey:state.member,sessionStamp:state.member,canon}),
    onChanged(handler){state.changed=handler;return ()=>{};},
    compareNotice:async req=>({...stamp,...compareNotice({industry:'교육',products:''},req.text)}),
    noticeBoard:async req=>{
      assert.equal(req.sessionStamp,state.member);
      if(state.member!==sessionStamp)return {...stamp,sessionStamp:state.member,today:kstTodayYmd(),items:[],revision:0,candidates:[]};
      assert.equal(req.expectedVersion,3);
      const today=kstTodayYmd();
      if(req.op==='recommend'&&opt.noSource)return {ok:false,code:'SOURCE'};
      if(req.op==='recommend')return {...stamp,today,fetchedAt:Date.now(),candidates:opt.empty?[]:[{...demo,matched:['교육'],agency:'기관',period:demo.deadline}]};
      if(req.op==='list'&&opt.fail)return {ok:false,code:'CORRUPT'};
      let savedId;
      if(req.op==='remove'){
        state.removed.push(req.id);
        state.item=null;
        state.revision++;
      }
      if(req.op==='put'){
        state.puts.push(req);
        if(opt.slow)await new Promise(r=>{state.finish=r;});
        if(req.revision!==state.revision)return {ok:false,code:'BOARD_CONFLICT'};
        savedId=req.item.id||'second';
        state.item={...req.item,id:savedId,planVersion:3,updatedAt:1000+state.revision++};
      }
      return {...stamp,today,savedId,items:structuredClone(state.item?[state.item]:[]),revision:state.revision};
    },
  };
  const view=mountSolioDesign(host,{doc,canonApi,designApi:null});
  t.after(()=>view.dispose());
  view.show('design-canon');
  await settle();
  const q=sel=>host.querySelector(sel);
  const click=async action=>{
    const el=q('[data-board-action="'+action+'"]')||q('[data-notice-action="'+action+'"]');
    assert.ok(el?.focusable(),action);
    el.focus();
    el.click();
    await settle();
  };
  const type=async(sel,text)=>{
    const el=q(sel);
    assert.ok(el&&!el.disabled,sel);
    el.value=text;
    el.dispatchEvent(new window.Event('input',{bubbles:true}));
    await settle();
  };
  const check=async()=>{
    const cb=q('[data-notice="checkbox"]');
    assert.ok(cb&&!cb.disabled);
    cb.checked=!cb.checked;
    cb.dispatchEvent(new window.Event('change',{bubbles:true}));
    await settle();
  };
  const refresh=async()=>{
    doc.dispatchEvent(new window.Event('visibilitychange'));
    await settle();
  };
  await click('toggle');
  return {doc,q,state,click,type,check,refresh};
}
test('보관한 목록을 열고 체크하면 현재 진도를 자동으로 저장한다',async t=>{
  const x=await setup(t);
  await x.click('open-item');
  await x.check();
  assert.deepEqual(x.state.item.checked,['condition@1']);
  assert.equal(x.state.puts.length,1);
});
test('다른 공고로 바꾸면 이전 공고의 출처와 마감 알림을 가져오지 않는다',async t=>{
  const x=await setup(t,{item:{sourceId:''}});
  await x.click('pick-candidate');
  await x.type('[data-notice="input"]','다른 공고 B\n업종: 교육');
  await x.click('compare');
  assert.notEqual(x.q('#sdz-nboard-title').value,demo.title);
  assert.notEqual(x.q('#sdz-nboard-deadline').value,demo.deadline);
  await x.type('#sdz-nboard-title','다른 공고 B');
  await x.click('save-item');
  assert.equal(x.state.item.sourceId,'');
});
test('정본이 바뀐 공고는 체크만 해도 재검토가 끝난 것으로 기록하지 않는다',async t=>{
  const x=await setup(t,{item:{planVersion:2}});
  await x.click('open-item');
  await x.check();
  assert.equal(x.state.puts.length,0);
  await x.click('save-item');
  assert.equal(x.state.item.planVersion,3);
});
test('마감일을 고쳐 입력하는 동안 알림 선택을 잃지 않는다',async t=>{
  const x=await setup(t);
  await x.click('open-item');
  await x.type('#sdz-nboard-deadline','2027-03-2');
  await x.type('#sdz-nboard-deadline','2027-03-22');
  assert.equal(x.q('#sdz-nboard-remind').checked,true);
});
test('같은 추천을 다시 골라도 작성 중인 제목을 덮지 않는다',async t=>{
  const x=await setup(t,{item:{sourceId:''}});
  await x.click('pick-candidate');
  assert.equal(x.q('#sdz-nboard-title').value,demo.title);
  await x.type('#sdz-nboard-title','수정한 제목');
  await x.click('pick-candidate');
  assert.equal(x.q('#sdz-nboard-title').value,'수정한 제목');
});
test('보관 목록 오류가 있어도 임시 공고의 체크는 동작한다',async t=>{
  const x=await setup(t,{fail:true});
  await x.type('[data-notice="input"]',demo.text);
  await x.click('compare');
  await x.check();
  assert.equal(x.q('[data-notice="checkbox"]').checked,true);
  assert.equal(x.state.puts.length,0);
});
test('다른 창이 수정한 공고를 오래된 창의 체크로 덮어쓰지 않는다',async t=>{
  const x=await setup(t);
  await x.click('open-item');
  x.state.item={...demo,title:'다른 창에서 수정',updatedAt:1002};
  x.state.revision++;
  await x.refresh();
  await x.check();
  assert.equal(x.state.item.title,'다른 창에서 수정');
});

test('다른 창의 마감일과 알림이 복원된 뒤 제목만 저장해도 남는다',async t=>{
  const x=await setup(t);
  await x.click('open-item');
  x.state.item={...demo,deadline:'2027-03-27',remind:false,updatedAt:1011};
  x.state.revision++;
  await x.refresh();
  await x.type('#sdz-nboard-title','제목만 변경');
  await x.click('save-item');
  assert.equal(x.state.item.title,'제목만 변경');
  assert.equal(x.state.item.remind,false);
  assert.equal(x.state.item.deadline,'2027-03-27');
});
test('이어 쓰기 확인 중 다른 창에서 체크한 내용도 보존한다',async t=>{
  const x=await setup(t);
  await x.type('[data-notice="input"]','작성 중인 별도 공고');
  await x.click('open-item');
  x.state.item={...demo,checked:['documents@2'],updatedAt:1022};
  x.state.revision++;
  await x.refresh();
  await x.click('confirm-overwrite');
  await x.check();
  assert.ok(x.state.item.checked.includes('documents@2'));
});

test('다른 공고를 고르면 덮어쓰기 안내와 취소가 보이고 취소 뒤 원래 위치로 돌아간다',async t=>{
  for(const action of ['open-item','pick-candidate']){
    const x=await setup(t,{item:{sourceId:''}});
    const message=x.q('[data-board="overwrite-confirm"]');
    let visible=false;
    message.scrollIntoView=()=>{visible=!message.hidden;};
    await x.type('[data-notice="input"]','작업 중인 공고');
    await x.click(action);
    assert.equal(visible,true);
    assert.equal(x.doc.activeElement.getAttribute('data-board-action'),'cancel-overwrite');
    await x.click('cancel-overwrite');
    assert.equal(message.hidden,true);
    assert.equal(x.q('[data-notice="input"]').value,'작업 중인 공고');
    assert.equal(x.doc.activeElement.getAttribute('data-board-action'),action);
  }
});
test('보관한 추천 공고를 다시 선택하면 저장된 제목과 진도에 이어 쓴다',async t=>{
  const x=await setup(t,{item:{title:'나의 공고',checked:['condition@1']}});
  await x.click('pick-candidate');
  assert.equal(x.q('#sdz-nboard-title').value,'나의 공고');
  assert.equal(x.q('[data-notice="checkbox"]').checked,true);
  await x.check();
  assert.equal(x.state.puts[0].item.id,demo.id);
  assert.deepEqual(x.state.item.checked,[]);
});
test('공식 원문을 보고 돌아오면 같은 공고의 원문 단추에 초점이 남는다',async t=>{
  const x=await setup(t);
  const key=x.q('[data-board-action="open-source"]').getAttribute('data-k');
  await x.click('open-source');
  assert.ok(key);
  assert.equal(x.doc.activeElement.getAttribute('data-k'),key);
});
test('보관 삭제를 취소하면 남고 최종 확인한 공고만 지운다',async t=>{
  const x=await setup(t);
  await x.click('ask-remove');
  await x.click('cancel-remove');
  assert.deepEqual(x.state.removed,[]);
  await x.click('ask-remove');
  await x.click('confirm-remove');
  assert.deepEqual(x.state.removed,[demo.id]);
  assert.equal(x.q('[data-board-action="open-item"]'),null);
});
test('추천이 없을 때와 기업마당 접속 실패를 구별한다',async t=>{
  const none=await setup(t,{empty:true}), offline=await setup(t,{noSource:true});
  assert.ok(none.q('[data-board="rec-empty"]'));
  assert.ok(offline.q('[data-board="rec-source-error"]'));
  assert.equal(offline.q('[data-board="rec-empty"]'),null);
});
test('다른 회원으로 전환하면 이전 회원의 뒤늦은 저장 결과가 보이지 않는다',async t=>{
  const x=await setup(t,{slow:true});
  await x.click('open-item');
  await x.check();
  assert.equal(x.state.puts.length,1);
  x.state.member='b'.repeat(32);
  x.state.changed();
  await settle();
  x.state.finish();
  await settle();
  assert.ok(!x.doc.body.textContent.includes(demo.title));
  assert.notEqual(x.q('[data-notice="input"]')?.value,demo.text);
});
test('추천 목록에서 신청 기간 끝에 있는 마감일은 한 번만 쓴다',async t=>{
  const x=await setup(t);
  assert.equal(x.q('[data-board="cand-meta"]').textContent.split(demo.deadline).length-1,1);
});
