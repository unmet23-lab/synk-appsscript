// 내부 견적만 만든다. 받는 이, 고객 본문, 승인과 발송은 기존 문의 답장이 관리한다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { 답할행인가, 권리행인가, 견적상품, 손님글, 권리줄인가 } from './핵심.mjs';

export const 견적폴더 = path.join(os.homedir(), 'Documents', 'SYNK-보관함', '사업개발', '신사업_20261214', '견적검토');
const 서식 = fileURLToPath(new URL('../신사업/견적서.py', import.meta.url));
const 숫자 = n => n.toLocaleString('ko-KR');
const 원 = n => 숫자(n) + '원';
const 확인 = '직접 확인';
const 비움 = '미기재';
const 테스트 = /@(?:[^@]*\.)?(?:example\.(?:org|com|net)|test|example|invalid|localhost|synk\.im)$/i;

// 자유 입력은 그대로 옮기지 않는다. 표준 칸이 모호하면 원문을 확인하도록 남긴다.
function 칸(lines, re) {
  const picked = lines.map(x => re.exec(x)).filter(Boolean);
  return picked.length > 1 ? null : (picked[0]?.[1] ?? '').trim();
}
function 예산(s) {
  if (!s) return s === null ? 확인 : 비움;
  const k = s.toUpperCase().replace(/\s+/g,'');
  const 만 = /^([1-9]\d{0,2})만(?:([1-9])천)?원$/.exec(k);
  if (만) return 원(Number(만[1])*10000 + Number(만[2]||0)*1000);
  const m = /^(KRW|₩|USD|MNT|₮|EUR|€|GBP|£|JPY)?([1-9]\d{0,6}|[1-9]\d{0,2}(?:,\d{3}){1,2})(원|KRW|USD|MNT|EUR|GBP|JPY|달러|투그릭|엔|유로|₮|ТӨГ|ТӨГРӨГ)?$/.exec(k);
  if (!m || !!m[1] === !!m[3]) return 확인;
  const unit = m[1] || m[3], v = Number(m[2].replaceAll(',',''));
  if (v > 9999999) return 확인;
  if (['원','KRW','₩'].includes(unit)) return 원(v);
  return 숫자(v) + ' ' + ({'₮':'MNT','ТӨГ':'MNT','ТӨГРӨГ':'MNT','투그릭':'MNT','€':'EUR','£':'GBP','엔':'JPY','유로':'EUR'}[unit] || unit);
}
function 시기(s) {
  if (!s) return s === null ? 확인 : 비움;
  if (/^(?:오늘|내일|이번 ?주|다음 ?주|이번 ?달|다음 ?달|이번 ?분기|다음 ?분기|[1-9]\d? ?(?:일|주|개월) ?(?:후|내)|즉시|금주|[1-9]월|1[012]월|20\d\d년 ?(?:[1-9]|1[012])월|asap|today|tomorrow|(?:this|next) (?:week|month|quarter)|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?: 20\d\d)?)$/i.test(s)) return s;
  const day = s.replace(/^(\d{4})[./](\d\d)[./](\d\d)$/, '$1-$2-$3');
  return /^20\d\d-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day) ? day : 확인;
}
function 인수(s, max, unit) {
  if (s === null) return null;
  if (s === '') return 0;
  const value = s.replace(unit,'').trim();
  return /^[1-9]\d{0,2}$/.test(value) && Number(value) <= max ? Number(value) : null;
}
export function 견적대상(group) {
  if (group.test || [...group.rows, ...(group.history || [])].some(권리행인가)) return [];
  const items = [];
  for (const r of group.rows) {
    const email = String(r.email || '').trim();
    if (!답할행인가(r) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || 테스트.test(email) ||
        ![true,'위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.'].includes(r.consent) ||
        r.salesPurpose?.suspected || ['privacy','other'].includes(r.salesPurpose?.decision)) continue;
    const kind = 견적상품(r);
    if (!kind) continue;
    const lines = 손님글(r.message).trim().split('\n').map(x=>x.trim());
    if (lines.slice(1).some(message=>견적상품({message})) || lines.some(l=>/\[SYNK 기능 점검|실제 문의 아님|^\[TEST\]/i.test(l))) continue;
    const budget = 예산(칸(lines,/^(?:예산\s*\(통화 포함\)|budget\s*\(with currency\))\s*[:：](.*)$/i));
    const when = 시기(칸(lines,/^(?:희망 구매 시기|purchase timing)\s*[:：](.*)$/i));
    const qty = kind === 'name' ? 인수(칸(lines,/^(?:수량|이름 수|quantity|names count)\s*[:：](.*)$/i), 50, /(?:명|건|개|세트|sets?|names?)$/i) : 0;
    const people = kind === 'hotel' ? 인수(칸(lines,/^(?:교육 인원|인원|participants|attendees)\s*[:：](.*)$/i), 200, /(?:명|people)$/i) : 0;
    const minutes = kind === 'hotel' ? 인수(칸(lines,/^(?:교육 시간|실습 시간|duration|training duration)\s*[:：](.*)$/i), 240, /(?:분|min(?:utes?)?)$/i) : 0;
    items.push({ kind, budget, when, qty, people, minutes });
  }
  return items;
}

// 모델에는 상품 설명과 응대 기준만 보낸다. 내부 단가와 계산값은 모델 호출이 끝난 뒤에만 읽는다.
export function 견적안내(items) {
  if (!items.length) return '';
  const kinds = new Set(items.map(i=>i.kind));
  return [
    // 몽골어 이름 카드의 견적 칸은 이름을 묻지 않고 「한글 표기는 답장 메일로 확인한다」고 약속하는데, 답장에 그 말이 없었다(12-26)
    kinds.has('name') && '한글 이름 선물은 맞춤 이름 포스터와 따라 쓰기 연습지로 된 두 쪽 PDF다. 필요한 수량만 확인하고 이름, 사진 등은 지금 요구하지 않는다. 이름은 지금 보내지 않아도 되고, 한글로 어떻게 적을지는 만들기 전에 이 메일로 함께 확인한다고 한 문장으로 알린다. 몽골어 제목은 「Үнийн санал: хангыль нэрийн бэлэг」처럼 쓴다. 「бэлгийн」은 「성적인」이라는 말과 글자가 같아 제목에 쓰지 않는다.',
    kinds.has('hotel') && '호텔 프런트 교육은 미니바 오청구 정정과 공항버스 안내 실습이다. 인원, 수업 언어, 온라인 또는 현장 여부, 원하는 교육 일시 중 견적에 꼭 필요한 것만 확인한다.',
    '견적 요청은 무료이고 서비스는 유료다. 요청만으로 주문이나 결제가 되지 않는다. 이미 알려 준 내용은 다시 묻지 말고, 희망 구매 시기가 빠졌으면 그 시기를 묻는다. 문의의 예산을 판매가로 보지 않는다. 예산이나 가격 숫자, 내부 견적, 단가, 확정 일정, 첨부나 결제 안내는 답장에 쓰지 않는다. 승인 후 견적 명세가 답장 뒤에 자동으로 붙는다. 견적을 나중에 보내겠다는 말이나 가격, 예산, 통화는 제목과 답장에 넣지 않는다. 신청서의 기본 문구보다 고객이 직접 쓴 말에 맞춘다.',
    '답장 아래에는 견적 PDF와 견적을 수락하는 링크가 저절로 붙는다. 파는 물건은 「주문하시면 받는 것」이라고 밝혀 견적 PDF를 그 물건으로 알지 않게 한다. 손님에게 물을 것이 있으면 아래 링크로 수락하기 전에 먼저 이 메일에 답장해 달라고 적어 무엇부터 할지 하나로 보이게 한다. 링크 이야기는 이 한 문장만 적고 첨부와 결제는 설명하지 않는다.',
    // 홈페이지가 채워 주는 글에는 개수 칸이 없어, 몇 개를 만들지 묻는 답장 아래에 이름 하나의 값이 까닭 없이 붙었다(12-25)
    items.some(i=>i.kind==='name'&&!i.qty) && '이름 선물의 개수를 확인하지 못해 답장 바로 아래에 붙는 견적은 이름 하나를 기준으로 한다. 그 견적이 이름 하나를 기준으로 한 것이고, 더 필요하면 개수를 알려 달라고, 그 수에 맞춰 견적을 다시 드린다고 답장에서 알린다. 이 한 문장은 견적을 나중에 보내겠다는 말로 보지 않는다.',
  ].filter(Boolean).join(' ');
}

export function 산정(item, hourlyKRW) {
  const gift = item.kind === 'name', hourly = hourlyKRW?.[item.kind];
  if (!Number.isSafeInteger(hourly) || hourly < 1000 || hourly > 1000000) throw Error('RATE');
  const q = item.qty || 1, m = item.minutes || 60;
  const steps = gift ? [['표기 확인',5*q],['포스터와 연습지 제작',10*q],['검수와 PDF 출력',5*q]]
    : [['교육 준비와 사례 구성',90],['프런트 응대 실습',m],['피드백 정리',30]];
  const minutes = steps.reduce((a,x)=>a+x[1],0);
  const amount = Math.ceil(minutes * hourly / 60000) * 1000;
  const scope = gift ? '이름 ' + q + '건' + (item.qty ? '' : ' 가정') + ', 건당 PDF 두 쪽'
    : '온라인 1회 가정, ' + m + '분' + (item.minutes ? '' : ' 기준') + ', ' +
      (item.people && item.people <= 10 ? item.people + '명' : '최대 10명 기준');
  const detail = gift ? '한글 이름 포스터와 따라 쓰기 연습지' : '미니바 청구 정정과 공항버스 안내';
  const limits = gift ? '인쇄, 배송과 추가 디자인은 별도 확인' : '출장, 통역, 추가 회차는 별도 확인';
  const flags = [];
  if (gift && !item.qty) flags.push('수량 확인');
  if (!gift && !item.people) flags.push('인원 확인');
  if (!gift && item.people > 10) flags.push('요청 ' + item.people + '명은 기준 초과, 재산정');
  if (!gift && !item.minutes) flags.push('시간 확인');
  if ([item.qty,item.people,item.minutes].includes(null)) flags.push('기본 범위만 계산, 재산정');
  if ([비움, 확인].includes(item.budget)) flags.push('예산과 통화 확인');
  if ([비움, 확인].includes(item.when)) flags.push('시기 확인');
  return {kind:item.kind,title:gift?'한글 이름 선물':'호텔 프런트 교육',scope,detail,limits,steps,minutes,hourly,amount,
    flags,budget:item.budget,when:item.when};
}

// 이 PC가 바쁘면 그리는 데 1분 가까이 걸린다(12-25 실측 46초). 부르는 쪽이 남은 시간에 맞춰 제한을 준다.
function PDF만들기(doc, 제한ms = 35000) {
  // fontTools가 SUIT를 인스턴스화할 때 현재 시각을 쓰면 같은 PDF의 바이트가 달라진다.
  const run = spawnSync('python',['-X','utf8','-B',서식],{
    input:JSON.stringify(doc),windowsHide:true,timeout:제한ms,maxBuffer:12000000,
    env:{...process.env, SOURCE_DATE_EPOCH:'1767225600', PYTHONHASHSEED:'0'},
  });
  if (run.status !== 0 || !run.stdout?.subarray(0,5).equals(Buffer.from('%PDF-')) || !run.stdout.subarray(-30).includes('%%EOF')) throw Error('PDF');
  return run.stdout;
}

// 검토 파일은 승인이나 발송을 일으키지 않는 내부 사본이다. 같은 입력은 같은 파일, 수정되면 별도 판이다.
export function 견적준비(items, signature, now, { folder = 견적폴더, render = PDF만들기, sample = false, 제한ms } = {}) {
  if (!items.length) return null;
  try {
    const date = new Date(now + 9*3600000).toISOString().slice(0,10);
    const config = JSON.parse(fs.readFileSync(path.join(folder,'산정기준.json'),'utf8').replace(/^\uFEFF/,''));
    if (config.version !== 1) throw Error('RATE');
    const quotes = items.map(item=>산정(item,config.hourlyKRW));
    const id = (sample?'DEMO-':'Q-')+createHash('sha256').update(JSON.stringify(['estimate-v2',signature,date,quotes])).digest('hex').slice(0,12).toUpperCase();
    const doc = { id,date,quotes,sample };
    const first = quotes[0];
    const line = first.title+' '+원(first.amount)+' ('+first.minutes+'분)';
    let pdf = null;
    try { pdf = render(doc, 제한ms); } catch { /* 파일 실패 시에도 승인함에서 기본 견적을 확인한다. */ }
    return {id, pdf, doc, line, folder};
  } catch { return {error:'산정기준.json의 시간당 단가를 확인해 주세요.'}; }
}

export function 견적보관(q) {
  if (!q.pdf) return false;
  const output = path.join(q.folder, q.id+'.pdf');
  try {
    fs.writeFileSync(output,q.pdf,{flag:'wx',mode:0o600});
    return true;
  } catch (e) {
    try { return e.code === 'EEXIST' && fs.readFileSync(output).equals(q.pdf); } catch { return false; }
  }
}

export const 권리경고 = draft => draft?.check?.some(권리줄인가);
export function 견적붙이기(draft, q, saved = false) {
  if (!q || 권리경고(draft)) return draft;
  let note;
  if (q.error) note='검토용 견적 보류. '+q.error;
  else {
    const [first,second] = q.doc.quotes;
    const count = q.doc.quotes.length;
    const more = count > 2 ? ' 외 '+(count-2)+'건' : '';
    const line2 = second ? ', '+second.title+' '+원(second.amount)+' ('+second.minutes+'분)'+more : '';
    const details = second ? '각 문의를 따로 산정했습니다. '+(saved?'파일에서 조건을 확인하세요.':'전체 범위는 원문을 확인하세요.')
      : first.scope+'. 고객 예산 '+first.budget+', 구매 시기 '+first.when+'. '+first.flags.join(', ');
    note = '내부 추천액 '+q.line+line2+'. '+(saved?'견적검토 폴더의 '+q.id+'.pdf':'PDF 저장 실패')+
      '\n'+details.trim()+'\n승인 금액으로 만든 고객용 PDF와 답장을 함께 보냅니다.';
  }
  if (note.length > 240) note = note.slice(0,180)+'…\n최종 승인 금액으로 견적서와 답장을 보냅니다.';
  const check = draft.check || [];
  // 기존 경고 네 줄을 보존한다. 본문과 제목은 절대로 바꾸지 않는다.
  if (check.length < 4) return {...draft,check:[note,...check]};
  return {...draft,context:(note+'\n'+(draft.context||'')).slice(0,700)};
}
