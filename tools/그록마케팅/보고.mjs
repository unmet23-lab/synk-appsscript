import {products,desks} from './역할.mjs';

// 즉시 실행하는 링크나 이미지가 섞이지 않도록 모델 문장은 일반 텍스트로만 내보낸다.
const text=s=>String(s??'').replace(/[<>*#_\[\]`!|\\]/g,' ').replace(/\s+/g,' ').trim();
const line=c=>'['+text(c.org)+'](<'+c.url.replace(/[<>]/g,'')+'>)';

export function render(r) {
  const {day,checked,top,drafts,cards,inputs,notes,brief,stats,results}=r;
  const found=role=>cards.filter(x=>x.role===role&&x.status==='근거 일치');
  const n=role=>found(role).length;
  const lines=['# SYNK 홍보 기회  '+day,'',
    '내부 검토용입니다. 등록이나 지원은 아직 하지 않았습니다. 출처와 실제 지원 조건을 확인한 뒤 별도로 결정합니다.','',
    '가장 먼저 볼 곳은 '+(top.length?line(top[0])+'입니다. '+text(top[0].next):'아직 없습니다. 오늘 확인한 출처와 보류 이유를 아래에 남겼습니다.'),'',
    '## 오늘 확인한 내용','',
    '| 항목 | 오늘 | 하루 목표 |','|---|---:|---:|',
    '| 잠재 고객 조사 URL | '+checked+' | 30 |','| 제안 후보 | '+top.length+' | 5 |',
    '| 맞춤 초안 | '+drafts.length+' | 3 |','| 무료 홍보 | '+n('침투자')+' | 3 |',
    '| 제휴 | '+n('협상가')+' | 2 |','| 경쟁 제품 조사 | '+n('정보원')+' | 1 |','',
    '조사 URL은 같은 주소를 한 번만 셌습니다. 공개 모집은 지원 기회이며 수주나 고객 확보로 집계하지 않습니다.',''];
  if(notes.length)lines.push('확인할 점은 '+notes.map(text).join(', ')+'입니다.','');
  if(top.length)lines.push('## 먼저 검토할 제안','');
  for(const c of top) {
    const d=drafts.find(x=>x.id===c.id);
    lines.push('### '+line(c)+'  /  '+c.product,'',text(c.reason),'',text(c.next),'',
      '접수 방식은 '+text(c.channel), '', '[참고할 SYNK 자료]('+products[c.product][1]+')  |  '+text(c.origin)+'  |  '+c.id,'');
    if(d)lines.push('**'+text(d.subject)+'**','',...d.body.split(/\r?\n/).filter(s=>s.trim()).map(s=>'> '+text(s)),'');
  }
  for (const role of Object.keys(desks)) {
    const others=found(role).filter(x=>!top.some(t=>t.id===x.id));
    if(!others.length)continue;
    lines.push('## '+({사냥꾼:'추가 조사',정보원:'경쟁 제품의 불편',협상가:'제휴 기회',침투자:'무료 홍보 기회'})[role],'');
    for(const c of others)lines.push('### '+line(c)+'  /  '+c.product,'',text(c.signal),'',text(c.idea),'',text(c.channel)+'  |  '+text(c.origin)+'  |  '+c.id,'');
  }
  lines.push('## 다음 조사','',text(brief)||'참모 의견을 아직 받지 못했습니다.','',
    '기존 원장에 기록된 최근 14일 활동은 아래와 같습니다. 이 조사로 생긴 실적과 구분합니다.','');
  if(stats)for(const [brand,s] of Object.entries(stats))lines.push('- '+brand+' 첫 연락 '+s.첫연락+'곳, 회신 '+s.회신+'곳');
  else lines.push('기존 원장 수치는 미확인입니다.');
  lines.push('','이 조사에서 따로 확인한 결과만 집계합니다.','');
  if(!Object.keys(results).length)lines.push('아직 접수, 회신, 상담, 계약에 관한 확인 기록이 없습니다.');
  for(const [k,s] of Object.entries(results))lines.push('- '+text(k)+'  '+Object.entries(s).map(([name,num])=>name+' '+num+'곳').join(', '));
  lines.push('','## 조사 기록','',...Object.entries(inputs).map(([k,v])=>'- '+text(k)+' '+text(v)),'');
  for(const c of cards.filter(x=>x.status!=='근거 일치'))lines.push('- '+text(c.org)+'  '+text(c.status)+'로 보류');
  return lines.join('\n')+'\n';
}
