// 새로운 발견 실험과 기존 웹 출처의 조사 판정은 서로 다른 기록이다.
import path from 'node:path';
import {register} from './발견실험.mjs';
import {preview} from './발견시연.mjs';
import {sources} from './웹봇읽기.mjs';

const questions={
  lead:'견적을 다시 받기 전, 수정 횟수와 납품 규격 중 무엇부터 결정해야 하나요?',
  promo:'다시 묻는 질문을 줄이려면 어떤 주문 조건부터 확인해야 하나요?',
  partner:'실습을 맡긴다면 참여 인원과 필요한 장면은 무엇인가요?',
  market:'현재 도구를 바꾸면 다시 만들어야 하는 자료는 무엇인가요?'
};
// 실험 장부나 시연에 문제가 있어도 별도 수주 및 공식 채널 보고는 유지한다.
export function prepareDiscovery(day,read,save){
  let d;
  try{
    d=read();
    if(save)makeDemo(d,save);
    return d;
  }catch(e){
    const where=e.discoveryFile||(e.path&&path.basename(e.path))||(d?'시연 생성':'실험 분석');
    const reason=where+' ('+(e.code||e.name)+')';
    const action=d?.pick?'시연 생성을 보류했습니다. 선정 파일을 확인하고 같은 안으로 다시 실행하세요.':'실험 선정 및 집계를 보류했습니다.';
    return {day,error:reason+' '+action,cards:[],missing:[],pick:null,brief:null,outcomes:{counts:null}};
  }
}
export function discoveryLines(d,angles,href='../웹봇/'+d?.day+'/발견시연.html'){
  if(!d)return [];
  if(d.error)return ['## 그록의 발견 실험','',d.error,''];
  const {pick:p,outcomes}=d;
  const lines=['## 그록의 발견 실험','', '당일 실험안 '+d.cards.length+'건을 받았습니다. '+(d.missing.length?'미수신  '+d.missing.join(', '):'네 봇의 실험안을 모두 확인했습니다.')];
  if(p){
    lines.push('', '**'+sources[p.desk].name+' / '+p.form+'**  '+p.id,
      '[내부 시연 열기]('+href+')',
      '시연 뒤 확인할 질문  '+questions[p.desk]);
    if(angles)for(const [k,x] of Object.entries(angles))lines.push('- '+k+'  '+x);
    else lines.push('수요와 전달 방법에 관한 추가 가설은 미확인입니다.');
    lines.push('내부 시연과 고객의 실제 체험을 구분합니다. GPT가 원문과 참여 조건을 확인하고 Gemini가 대외 문안을 작성한 뒤 Claude가 독립 검수합니다. 공개와 접수에는 별도 승인이 필요합니다.');
  }else lines.push('선정하지 않았습니다. '+d.reason);
  for(const c of d.cards)if(c.id!==p?.id)lines.push('- '+sources[c.desk].name+'  '+c.form+'  '+(c.reasons.join(', ')||'다음 검토 후보'));
  lines.push('','### 최근 30일에 선정한 실험의 확인 기록','');
  if(!outcomes.counts)lines.push('공개 기록이 없어 고객 행동은 아직 측정할 수 없습니다.');
  else{
    lines.push(Object.entries(outcomes.counts).map(([k,v])=>k+' '+v+'건').join(', '));
    for(const v of outcomes.reviews)lines.push('- '+v.day+' '+v.form+'  공개 후 48시간  '+v.status+' (체험 '+v.early.체험+'건, 문의 '+v.early.문의+'건)');
    lines.push('증빙이 있는 단계만 표시했습니다. 영업 장부와 더하지 않습니다.');
  }
  return [...lines,''];
}
export function makeDemo(d,save){
  if(!d?.pick)return;
  const text=preview(d);
  register(d);
  save(path.join(d.folder,'발견시연.html'),text);
  save(path.join(d.folder,'발견검토.md'),['# '+d.day+' 내부 검토','',...discoveryLines(d,null,'./발견시연.html'),
    '### 선정 기준','', '발주 전 신호 3점, 기존 방식의 불편 2점, 전달할 이유 1점, 전용 시연 가능 2점입니다. 동점이면 최근 30일에 선정한 실험의 계약과 상담, 문의를 참고합니다.','',
    ...d.cards.map(c=>'- '+c.form+'  '+c.score+'점'+(c.id===d.pick.id?' (선정)':'')),''].join('\n'));
}
