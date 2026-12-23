'use strict';
// 1기 전용. 원문과 주소는 실행 중에만 읽고 외부 발송은 같은 수신처와 내용의 건별 승인 뒤에만 한다.
const A = require('./core.js');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const copy = require('./notices.json');
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const kst = ms => new Date(ms + 32400000).toISOString().slice(0,10);
const day = s => '2027-' + s;
const names = ['강사 양성 1기','사장님 무료 3회반','사장님 무료 1회반'];
const email = r => String(r.email || '').trim().toLowerCase();
const marker = /^\[(강사1기|사장님[13]회) 사전 신청\]$/;
function extract(i, now) {
  const lines = String(i.message || '').replaceAll('\r','').split('\n');
  if (!marker.test(lines[0]) || i.classification?.isTest !== false || i.classification.category !== 'shift-lecture' ||
      /SYNK 기능 점검|실제 문의 아님|실제 신청 아님|실제 지원 아님|수신 시험/.test(i.message) ||
      !['new','replied'].includes(i.status) || !i.responseId || !/^[a-z0-9_-]{1,220}$/i.test(i.id || "") || !Number.isSafeInteger(i.revision) ||
      !/^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(email(i)) || i.type !== 'SHIFT · 학교·기업·기관 AI 강의' ||
      i.consent !== '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.' ||
      lines.at(-1) !== '제외확인 실명 연락처 고객자료 비밀값 미기재 확인') return;
  let r;
  try { r = A.parse(lines.slice(0,4).join('\n')); } catch { return; }
  const cutoff = A.closeAt(r.kind);
  const at = Date.parse(i.submittedAt);
  if (!lines.at(-2)?.startsWith(r.kind==='강사1기'?'과정조건확인 ':'참여조건확인 ') || !(at>=Date.parse('2026-12-15T00:00+09:00') && at<=now) || at>=cutoff) return;
  return {r, ref:digest([i.responseId,email(i),i.message,i.submittedAt]).slice(0,20)};
}
function schedule(r, feb) {
  if (r.state!=='확정') return [];
  if (r.kind==='사장님1회') return [r.date];
  if (r.kind==='사장님3회') return [day('01-19'),day('01-26'),r.date];
  if (r.kind!=='강사1기'||!['09','10'].includes(feb)||r[feb==='09'?'f9':'f10']!=='가능') return [];
  return ['01-12','01-19','01-26','02-02','02-'+feb,'02-16','02-23','03-02','03-09','03-16','03-23','03-30'].map(day);
}
function prepare({items, rows, controls, sent, history, now}) {
  const cards=[], pending=[], tomorrow=kst(now+86400000), today=kst(now);
  // 아래 날짜들은 1월 개강을 기준으로 정한 것이다. 개강일이 정해지기 전에는 날짜로 막지 않는다.
  const dated=A.cohort.dated;
  if (dated && today>'2027-03-30') return {cards,pending};
  const matches=items.filter(i=>i.status!=="closed" && marker.test(String(i.message).split(/\r?\n/)[0]) && !i.classification?.isTest);
  const profiles=controls.people;
  if (!Array.isArray(profiles) || !profiles.every(p=>p && /^[A-Z]\d{3}$/.test(p.id) && /^[a-f0-9]{20}$/.test(p.ref)) ||
      ['id','ref'].some(k=>new Set(profiles.map(p=>p[k])).size!==profiles.length))
    throw Error('신청 번호와 접수 식별자를 한 사람씩 연결해 주세요.');
  for(const i of matches) {
    const info=extract(i,now);
    const label=String(i.submittedAt||'').replace(/[^0-9TZ:.-]/g,'').slice(0,24)+' '+digest(i.responseId || i.id || null).slice(0,10);
    if(!info){pending.push(label+' 원본 확인');continue;}
    if(matches.some(o=>o!==i && (email(o)===email(i)||o.responseId===i.responseId))) {pending.push(label+' 중복 확인');continue;}
    const {r,ref}=info;
    const ctl=profiles.find(p=>p.ref===ref);
    if(!ctl){pending.push('문의 '+i.id+' 연결값 '+ref+' '+r.kind+' '+new Date(i.submittedAt).toISOString()+' 수신처 확인 필요');continue;}
    const row=rows.find(x=>x.id===ctl.id);
    if (items.some(x=>email(x)===email(i) && (x.classification?.category==='privacy'||x.classification?.reviewNeeded)) || !row || ctl.inquiry!==i.id || ctl.active!==true || row.state==='취소' || row.kind!==r.kind ||
        (r.dates.length>0 && (r.kind==='강사1기' && (r.f9!==row.f9 || r.f10!==row.f10) || row.date && !r.dates.includes(row.date))) || row.shop!==r.shop || row.wait!==r.wait ||
        i.draftEdited && i.replyDraft!==i.classification?.draft && !sent.has(i.id)) {pending.push(ctl.id+' 철회 여부, 수업 상태와 원본 대조 필요');continue;}
    const dates=schedule(row,controls.feb);
    const result=ctl.result;
    const prev=sent.get(i.id);
    const prior=history.filter(x=>x.ref===ref);
    const last=prior.at(-1);
    if(Boolean(prev)!==Boolean(last) || last?.status==='unknown' || (prev?.at||null)!==(last?.at||null) || i.status!==(prev?'replied':'new') ||
       prev && (prev.subject!==last.subject||digest(i.replyDraft)!==last.bodyHash)){
      pending.push(ctl.id+' 기존 회신과 발송 이력 대조 필요');continue;
    }
    let type, datesShown=[];
    if(row.state==='접수' && !result && (!dated || today<='2027-01-05')) type='접수';
    if(row.state==='접수' && result==='미선발' && (!dated || today<='2027-01-12')) type='미선발';
    if(row.state==='대기' && result==='대기' && r.wait && (!r.dates.length || r.dates.some(d=>d>today))) type='대기';
    if(row.state==='확정' && row.verified && row.accepted && result==='확정' && controls.open===true && ['09','10'].includes(controls.feb) && dates.length &&
       !rows.some(x=>x.kind==='사장님3회' && x.state==='확정' && ['2027-02-09','2027-02-10'].includes(x.date) && x.date!==day('02-'+controls.feb))){
      const confirmed=prior.find(x=>x.type==='확정');
      if(!confirmed && dates[0]>today){type='확정';datesShown=dates;}
      if(confirmed && confirmed.schedule===digest(dates) && dates.includes(tomorrow) && ctl.accessSent===true){type='전날';datesShown=[tomorrow];}
    }
    const confirmedRecord=prior.find(x=>x.type==='확정');
    if(confirmedRecord && confirmedRecord.schedule!==digest(dates)){pending.push(ctl.id+' 일정 변경 확인');continue;}
    if(!type && result==='확정' && (!dates.length || !controls.open || !confirmedRecord || dates.includes(tomorrow)&&!ctl.accessSent)){
      pending.push(ctl.id+' 개강 결정, 확정 안내, 회차 또는 접속 안내 확인 필요');
    }
    if(!type || prior.some(x=>x.type==='미선발'||x.type==='확정'&&type!=='전날'||x.type==='대기'&&type==='접수'))continue;
    const key=digest([i.responseId,type,type==='전날'?tomorrow:'']);
    if(history.some(x=>x.key===key)) continue;
    const subject='[SYNK SHIFT] '+names[A.kinds.indexOf(r.kind)]+' '+(type==='전날'?tomorrow+' 수업 안내':type+' 안내');
    const body=[subject.slice('[SYNK SHIFT] '.length),datesShown.length?'한국 시간 오후 2시부터 5시까지\n'+datesShown.join(', '):'',copy[type],'변경이나 취소가 필요하면 hello@synk.im으로 알려 주세요.'].filter(Boolean).join('\n\n');
    const targets=items.filter(x=>email(x)===email(i));
    if(targets.some(x=>x!==i && x.status!=='closed' && !x.classification?.isTest)) {pending.push(ctl.id+' 다른 문의 확인 필요');continue;}
    const request={revision:i.revision,subject,body,confirmSend:true,
      expectSent:Object.fromEntries(targets.map(x=>[x.id,sent.get(x.id)?.at??null])),
      expectRevisions:Object.fromEntries(targets.map(x=>[x.id,x.revision]))};
    const token=digest([today,ref,i.id,row,ctl,request,key]).slice(0,20);
    cards.push({id:ctl.id,ref,type,key,token,subject,body,request,inquiry:i.id,schedule:digest(dates)});
  }
  return {cards,pending};
}
async function deliver(card,folder,ws) {
  const record={key:card.key,ref:card.ref,type:card.type,status:'unknown',schedule:card.schedule,subject:card.subject,bodyHash:digest(card.body)};
  const file=path.join(folder,card.key+'.json');
  fs.writeFileSync(file,JSON.stringify(record),{flag:'wx',mode:0o600});
  const res=await ws.post('/api/website-inquiries/'+encodeURIComponent(card.inquiry)+'/send-reply',card.request);
  const at=typeof res?.sentAt==='number'?res.sentAt:Date.parse(res?.sentAt);
  if(!res?.ok||res.relayOff!==false||res.statusSyncPending||!(at>0)) throw Error('발송 미확인');
  fs.writeFileSync(file+'.new',JSON.stringify({...record,status:'sent',at}),{flag:'wx',mode:0o600});
  fs.renameSync(file+'.new',file);
}
module.exports={prepare,extract,schedule,deliver};
