import {sources} from './웹봇읽기.mjs';

const safe=s=>String(s).replace(/[<>]/g,'').replace(/([\\\[\]*_#|!~])/g,'\\$1').replaceAll(String.fromCharCode(96),'’');
const link=c=>'[원문 열기](<'+c.url+'>)';
export function report({day,run,received,cards,top,drafts,issues,invalid,checks={}}) {
  const email=drafts.filter(d=>d.route==='email'),forms=drafts.filter(d=>d.route==='form');
  const lines=['# '+day+' 홍보팀 '+(run==='pilot'?'연동 시험':'검토 보고서'),'',
    '보고서 '+Object.keys(received).length+'개 수신, 인용 일치 '+cards.filter(c=>c.status==='근거 일치').length+'건, 이메일 초안 '+email.length+'건, 신청서용 문안 '+forms.length+'건입니다.',
    '','전부 내부 검토용입니다. 인용이 일치해도 지원 자격과 수신 동의가 확인된 것은 아닙니다. 발송하거나 접수한 건은 없습니다.',''];
  if(issues.length)lines.push('**다시 확인할 부분**  '+issues.join(', '),'');
  for(const [section,rows] of [['콜드메일 초안',email],['신청서용 문안',forms]]){
    lines.push('## '+section,'');
    if(!rows.length)lines.push('이번에 준비한 문안이 없습니다.','');
    for(const d of rows){
      const c=top.find(x=>x.id===d.id);
      lines.push('### '+safe(c.org)+'  '+link(c),'',
        '원문에서 확인한 문구는 “'+safe(c.evidence)+'”입니다.','',
        '**검토할 조건**  '+safe(c.next),'',
        '**'+(d.route==='email'?'메일 제목':'제안 주제')+'**  '+safe(d.subject),'',
        ...d.body.trim().split(/\r?\n/).map(l=>'> '+safe(l)),'');
    }
  }
  lines.push('## 봇별 근거 확인','');
  for(const [desk,{name}] of Object.entries(sources)){
    lines.push('### '+name,'');
    if(received[desk]===undefined)lines.push('보고서를 받지 못했습니다.','');
    else if(!received[desk])lines.push('오늘 새로 보고한 항목이 없습니다.','');
    if(invalid[desk])lines.push('형식이나 출처 조건을 충족하지 않은 '+invalid[desk]+'건을 제외했습니다.','');
    for(const [reason,n] of Object.entries(checks[desk]?.reasons||{}))lines.push('- '+reason+' '+n+'건');
    if(checks[desk]?.corrected)lines.push('- 날짜와 주소 표기를 정리해 다시 확인한 후보 '+checks[desk].corrected+'건');
    for(const c of cards.filter(x=>x.desk===desk)){
      const ok=c.status==='근거 일치';
      const status=!ok?'보류 ('+c.status+')':c.plan?'장부 대조로 보류 '+c.plan.level+' '+c.plan.name+(c.plan.line?' '+c.plan.line+'행 '+c.plan.status:''):c.watch?'인용 일치, 조사용':
        drafts.some(d=>d.id===c.id)?'인용 일치, 초안 작성':top.some(t=>t.id===c.id)?'인용 일치, 검토 후보': '인용 일치, 중복 또는 적합성 검토로 제외';
      lines.push('- **'+safe(c.org)+'**  '+status+'  '+link(c)+(c.deadline?'  보고된 마감일 '+c.deadline:''));
      if(c.attachment&&ok)lines.push('  - 나라장터 공고의 발주처와 인용을 대조했습니다. '+(c.dateMentioned?'문서에 보고된 날짜가 있습니다. ':'마감일 대조가 필요합니다. ')+
        (c.bid?'전자입찰 조건, ':'')+(c.deskReview?'방문 또는 우편 제출 조건, ':'')+'참가 자격과 정확한 접수 시각을 먼저 확인하세요. 첨부 주소는 접수처로 사용하지 않습니다.');
      if(c.retried)lines.push('  - 원문을 다시 조회했습니다.');
      if(ok)lines.push('  - 원문에서 “'+safe(c.evidence)+'” 문구를 확인했습니다.','  - **검토 아이디어**  '+safe(c.idea));
    }
    lines.push('');
  }
  return lines.join('\n')+'\n';
}
