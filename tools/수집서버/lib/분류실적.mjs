import { 하루, 서울날, iso } from './바탕.mjs';
import 효율 from '../../lib/판단효율.js';
import { 묶음크기 } from './판정.mjs';
import { 대조집계 } from './자료대조.mjs';
import { 분류지문 } from './공개분류.mjs';

const 빈칸 = () => ({
  분류완료:0, 자동:0, Snap:0, Gemini:0, 정밀:0, 대기:0, 코드:0, 기타:0, 통과:0, 제외:0, 불확실:0, 장애:0,
  직접사용:0, 사용예정:0, 판단변경:0, 보류:0, 미선택:0, 분류비율:null,
});

// 자동 판정이 뒤집혔거나 대조에서 어긋난 분야는 이후 표본까지 정밀 판정한다.
export function 검증필요(cards,now){
  return Object.values(cards).some(c=>{
    const t=c.triage;
    if(!t?.run || !(Date.parse(t.at)>=now-14*하루) || t.hash!==분류지문(c))return false;
    return t.match===false || (t.reason==='applied' && c.decision?.status==='안 씀' && !c.decisionConflict && Date.parse(c.decision.decidedAt)>=Date.parse(t.at));
  });
}

function 회차집계(회차,now){
  const rows=[];
  let 미완료=0,누락=0;
  for(const list of 회차.values()){
    const 원본=list.find(x=>x.t.stats)?.t.stats;
    if(!원본){누락++;continue;}
    const m=효율.정리(원본);
    if(!m){누락++;continue;}
    // 별도 대조 시간이 빠진 회차로 시간·금액을 비교하면 절감량이 부풀 수 있다.
    // 추가 비용은 보조 집계에 한 번만 담고 실제 비교에서는 이 회차를 뺀다.
    if(list.some(({c,t})=>c.assist?.hash===t.hash&&c.assist?.stats))m.추가대조회차++;
    const upper=new Map();
    let saved=0;
    for(const {t,자동,c} of list){
      if(t.fieldMatch===true)m.분야일치++;
      if(t.fieldMatch===false)m.분야불일치++;
      if(자동){m.자동++;m.반영++;saved++;}
      else if(t.upper && c.contentSha && c.contentSha===c.judgedSha && ['pass','filtered'].includes(c.screen.status)){
        if(!upper.has(t.upper.id)||t.upper.usedPart)upper.set(t.upper.id,t.upper);
        saved++;
        if(t.reason==='part' && t.fieldMatch===true && t.upper.usedPart===true && c.screen.by===t.upper.by){
          m.부분반영++;
          const at=Date.parse(c.decision?.decidedAt);
          if(!c.decisionConflict && at>=Date.parse(c.screen.at) && at>=Date.parse(t.at) && at<=now){
            if(c.decision.status==='써 봄')m.부분직접사용++;
            if(c.decision.status==='써 볼 것')m.부분사용예정++;
          }
        }
        if(typeof t.match==='boolean'){m.비교++;if(!t.match)m.불일치++;}
      }
      if(t.reason==='uncertain'||t.reason==='conflict')m.보류++;
    }
    m.상위=upper.size;
    let billed=0;
    for(const u of upper.values()){
      const x=u.measure?.billedUsd;
      if(!Number.isFinite(x)||x<0)billed=NaN;
      else billed+=x;
      if(Number.isSafeInteger(u.bytesSaved)&&u.bytesSaved>0)m.상위감소바이트+=u.bytesSaved;
      if(Number.isSafeInteger(u.ms))m.상위ms=Math.max(m.상위ms,u.ms);
      else m.상위누락++;
      // 여러 묶음이 겹치면 가장 오래 걸린 묶음의 시간만 쓴다.
      // 호출 단가와 실제 청구는 독립이다.
      m.원가누락++;
    }
    if(upper.size&&Number.isFinite(billed))m.상위청구USD=billed;
    m.완료=saved===m.대상;
    if(m.완료 && m.자동)m.생략=Math.max(0,Math.ceil(m.대상/묶음크기)-m.상위);
    if(!m.완료)미완료++;
    rows.push(m);
  }
  return {...효율.합산(rows),미완료,누락};
}

export function 사용집계(stores,now,기록들) {
  const 시작=서울날(now-13*하루), 전체=빈칸(), 일별={}, 회차=new Map();
  for (const cards of Object.values(stores)) for (const c of Object.values(cards)) {
    const s=c.screen, t=c.triage;
    if (!s) continue;
    const 일치=t?.hash && t.hash===분류지문(c);
    const 자동=일치 && t.reason==='applied' && ['gemini-decision-2','subq-snap-1.3'].includes(t.model) &&
      ['pass','filtered'].includes(t.verdict) && c.judgedSha===c.contentSha &&
      ((s.by==='L1' && s.status===t.verdict && s.at===t.at) || (s.by==='사람' && c.revivedAt && t.verdict==='filtered'));
    if(일치 && t.run && Date.parse(t.at)<=now && 서울날(Date.parse(t.at))>=시작){
      if(!회차.has(t.run))회차.set(t.run,[]);
      회차.get(t.run).push({c,t,자동});
    }
    const when=Date.parse(자동?t.at:s.at);
    if (!Number.isFinite(when) || when>now || 서울날(when)<시작) continue;
    const day=서울날(when);
    for (const row of [전체,일별[day]??=빈칸()]) {
      if (일치 && t.reason==='uncertain') row.불확실++;
      if (일치 && t.reason==='unavailable') row.장애++;
      if (s.status==='pending') { row.대기++; continue; }
      if (['코드','L0'].includes(s.by)) { row.코드++; continue; }
      if (자동) {
        row.자동++; row.분류완료++; row[t.model==='subq-snap-1.3'?'Snap':'Gemini']++;
        if (t.verdict==='pass') row.통과++; else row.제외++;
        const d=c.decision, at=Date.parse(d?.decidedAt);
        if (!c.decisionConflict && at>=when && at<=now) {
          if (d.status==='써 봄') row.직접사용++;
          if (d.status==='써 볼 것') row.사용예정++;
          if (d.status==='보류') row.보류++;
          if (d.status==='안 씀' && t.verdict==='pass' || ['써 봄','써 볼 것','보류'].includes(d.status) && t.verdict==='filtered') row.판단변경++;
        } else row.미선택++;
      } else if (['GPT','Muse','Grok'].includes(s.by) && ['pass','filtered'].includes(s.status) && c.contentSha && c.judgedSha===c.contentSha) {
        row.정밀++; row.분류완료++;
      } else row.기타++;
    }
  }
  for(const r of [전체,...Object.values(일별)]) if(r.분류완료) r.분류비율=r.자동/r.분류완료;
  return {판:1,시각:iso(now),시작,끝:서울날(now),전체,일별,효율:회차집계(회차,now),보조:대조집계(stores,now,기록들)};
}
