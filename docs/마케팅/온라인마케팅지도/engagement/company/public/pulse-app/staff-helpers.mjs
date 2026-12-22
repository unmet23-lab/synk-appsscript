// PULSE 직원 실무 도우미(2026-12-07): 카톡 1클릭 안내문 · 방향 2안 초안 자동 채우기 · 빠진 것 정리 · 통계 업로드 초안 적용.
// 직원 화면에서만 늦게 불러온다(손님 오프라인 셸 sw.js에 넣지 않는다).
import {PACKAGES,MODEL_LINES,KINDS,paidPriceOf} from './request-data.mjs';
import {CASTING_MODELS} from './casting-catalog.mjs';

export const KAKAO_STAGES=Object.freeze([
  {key:'kmong',label:'크몽 주문 확인',hint:'크몽 주문으로 방을 만든 뒤 초대코드 안내'},
  {key:'received',label:'접수 확인',hint:'의뢰서를 받고 검토하기 전'},
  {key:'direction',label:'방향 제안',hint:'방향 두 안을 보낸 뒤'},
  {key:'progress',label:'진행 소식',hint:'만들거나 고치는 동안'},
  {key:'payment',label:'결제 안내',hint:'1차안 확인 뒤 계좌 안내'},
  {key:'draft',label:'1차안 도착',hint:'1차안을 보낸 뒤'},
  {key:'preview',label:'시안 도착',hint:'시안을 올린 뒤'},
  {key:'final',label:'최종 전달',hint:'완성본 납품 + 판매 추적 안내'},
  {key:'results',label:'월간 성과',hint:'판매 결과 리포트 올린 뒤'},
  {key:'nudge',label:'안부 리마인드',hint:'손님 확인이 3일 넘게 멈췄을 때'},
]);

export const DEFAULT_KAKAO_TEMPLATES=Object.freeze({
  // 크몽 주문 확인(12-18): 크몽 메시지에 붙인다. 링크 대신 사람이 칠 수 있는 초대코드와 https 없는 앱 주소를 쓴다(크몽 메시지가 외부 링크를 거를 수 있다).
  kmong:'안녕하세요 {customer}님, SYNK PULSE입니다. 크몽 주문 확인했어요. workspace.synk.im/pulse-app 첫 화면의 「내 광고 방」에서 초대코드 {code}를 넣으시면 전용 방이 열려요. 제품 사진과 로고, 광고에 담을 이야기를 적어 주시면 바로 시작할게요.',
  received:'안녕하세요 {customer}님, SYNK PULSE입니다. 보내 주신 의뢰서 잘 받았어요. 평일 10시부터 19시 사이에 내용을 살펴보고, 혹시 빠진 것이 있으면 그 칸만 다시 여쭐게요. 아래 전용 링크에서 지금 어디까지 왔는지 편하게 보실 수 있어요.\n{link}',
  direction:'안녕하세요 {customer}님, SYNK PULSE입니다. 보내 주신 의뢰서를 바탕으로 방향 두 안을 준비해 두었어요. 아래 전용 링크에서 편한 쪽을 골라 주시면 바로 글 콘티를 써서 보내 드릴게요.\n{link}',
  progress:'안녕하세요 {customer}님, SYNK PULSE입니다. 현재 {title} 작업을 차분히 이어 가고 있어요. 따로 챙기실 부분은 없으니, 다음 확인하실 내용이 준비되면 다시 말씀드릴게요. 아래 전용 링크에서 지금 어디까지 왔는지도 편하게 보실 수 있어요.\n{link}',
  payment:'안녕하세요 {customer}님, SYNK PULSE입니다. 1차안 확인 감사해요. 방 안에 결제 안내(금액과 계좌)를 적어 두었어요. 입금 시 접수 번호({number})를 함께 적어 주시면 확인 후 바로 제작에 들어갈게요.\n{link}',
  draft:'안녕하세요 {customer}님, SYNK PULSE입니다. {title} 1차안을 올려 두었어요. 보시고 고칠 곳이 있으면 편하게 남겨 주세요.\n{link}',
  preview:'안녕하세요 {customer}님, SYNK PULSE입니다. {title} 시안이 도착했어요. 보시다가 바꿀 곳에 의견을 남겨 주시거나, 괜찮으면 승인 버튼을 눌러 주세요.\n{link}',
  final:'안녕하세요 {customer}님, SYNK PULSE입니다. {title} 최종 완성본을 올려 두었어요. 바로 내려받으실 수 있고, 원하시면 무료 판매 추적 링크도 바로 세팅해 드릴게요.\n{link}',
  results:'안녕하세요 {customer}님, SYNK PULSE입니다. 이번 달 판매 결과 리포트를 방에 올려 두었어요. 링크로 들어와 결제한 손님 숫자를 한눈에 보실 수 있어요.\n{link}',
  nudge:'안녕하세요 {customer}님, SYNK PULSE입니다. 바쁘실 텐데 혹시 {title} 확인하실 시간이 있으실까요? 애매하거나 고민되는 부분이 있으면 톡으로 편하게 말씀해 주세요.\n{link}',
});

function josa(word,withBatchim,withoutBatchim,{rieulAsWithout=false}={}){
  const text=String(word||'').trim();
  const last=text.codePointAt(text.length-1)||0;
  if(last>=0xac00&&last<=0xd7a3){
    const jong=(last-0xac00)%28;
    if(jong===0)return text+withoutBatchim;
    if(rieulAsWithout&&jong===8)return text+withoutBatchim;
    return text+withBatchim;
  }
  if(/[0-9]$/.test(text)){
    const d=text.at(-1);
    const has='013678'.includes(d);
    if(rieulAsWithout&&(d==='1'||d==='7'||d==='8'))return text+withoutBatchim;
    return text+(has?withBatchim:withoutBatchim);
  }
  return text+withoutBatchim;
}

export const ADDON_META=Object.freeze({
  'sales-tracking':{name:'무료 판매 추적 세팅',badge:'무료 기본 포함',priceHint:'무료 포함'},
  'detail-boost':{name:'상세페이지 상단 전환 보강',badge:'전환 보강',priceHint:'협의 안내'},
  'influencer-spread':{name:'인플루언서 채널 확산',badge:'채널 확산',priceHint:'채널별 안내'},
  'monthly-hooks':{name:'월간 숏폼 훅 변형과 성과 점검',badge:'월간 관리',priceHint:'월간 협의'},
  'goods-print-kit':{name:'실물 굿즈와 패키지 마스터 키트',badge:'굿즈 인쇄',priceHint:'협의 안내'},
  'cs-sticker-pack':{name:'CS와 SNS 전용 브랜드 스티커 12종 팩',badge:'고객 접점',priceHint:'협의 안내'},
  'ai-compliance-kit':{name:'2026 AI 기본법과 매체 심의 안심 키트',badge:'안심 심의',priceHint:'협의 안내'},
  'global-localization-pack':{name:'영, 일, 중 다국어 현지화 캠페인 팩',badge:'해외 진출',priceHint:'언어별 안내'},
  'brand-rulebook-tuning':{name:'브랜드 모델 운영 룰북과 30일 튜닝 보장',badge:'품질 관리',priceHint:'협의 안내'},
});

export const ADDON_STATUS_LABEL=Object.freeze({
  sent:'요청 도착 · 검토 전',
  reviewing:'검토 중',
  quoted:'견적 · 안내 보냄',
  active:'진행 중',
  done:'완료',
  closed:'닫힘',
});

// 우리가 만들거나 고치는 동안에는 「진행 소식」을 권한다. 아직 보내지 않은 것을 도착했다고 하거나, 고객이 할 일이 없는데 확인을 재촉하지 않는다.
const OUR_TURN=['redirect','prepare','prepare-images','revise','make'];
export function recommendedKakaoStage(state='',{payPhase='',reviewPhase='',prepaid=false}={}){
  // 크몽 선결제로 연 방에서 손님이 아직 의뢰서를 쓰기 전이면 초대코드 안내부터(12-18).
  if(state==='write'&&prepaid)return 'kmong';
  if(state==='check')return 'received';
  if(OUR_TURN.includes(state))return 'progress';
  if(state==='direction')return 'direction';
  if(state==='pay')return ['open','legacy'].includes(payPhase)?'payment':payPhase==='cancelled'?'nudge':'progress';
  if(state==='script'||state==='images')return 'draft';
  // 의견을 고치거나 확인하는 동안, 그리고 승인 뒤 최종본을 만드는 동안에는 다시 봐 달라고 하지 않는다.
  if(state==='review')return ['revising','checking','approved'].includes(reviewPhase)?'progress':'preview';
  if(state==='deliver'||state==='done')return 'final';
  return 'nudge';
}

// inviteCode: 화면이 기억하는 초대코드(12-18). {code}가 든 문구는 코드를 모르면 ''를 돌려준다 — 빈칸이나 「{code}」 그대로 손님에게 복사되지 않게(설계 검토 CA3).
export function renderKakaoMessage(stageKey,project,{templates=null,inviteUrl='',inviteCode=''}={}){
  const key=Object.hasOwn(DEFAULT_KAKAO_TEMPLATES,stageKey)?stageKey:'nudge';
  const raw=(templates&&typeof templates[key]==='string'&&templates[key].trim())?templates[key]:DEFAULT_KAKAO_TEMPLATES[key];
  const r=project?.studio?.request||{};
  const customer=String(r.answers?.contactName||project?.customerName||r.answers?.company||'고객').trim()||'고객';
  const title=String(project?.title||'프로젝트').trim()||'프로젝트';
  const number=String(r.number||'').trim();
  const link=String(inviteUrl||'').trim(),code=String(inviteCode||'').trim();
  if(raw.includes('{code}')&&!code)return '';
  // 번호 · 링크가 없을 때의 말 바꿈과 칸 채우기를 틀 위에서 한 번에 한다. 바꾼 결과는 다시 읽지 않아, 손님 이름이나 프로젝트 이름에 든 {code} · {link} 같은 글도,
  // 빈 링크를 지운 자리에서 이어진 글도 초대코드나 링크로 바뀌지 않는다(12-19 검수 GA2 · 1219b GA1 — 틀에 없는 열쇠가 문구에 실리지 않는다).
  const values={customer,title,code,number,link};
  return raw.replace(/(접수\s*번호\s*)(?:\(\{number\}\)|\{number\}([을를]?))|아래 전용 링크에서|(\n?)\{link\}|\{(customer|title|code|number)\}/g,(slot,lead,josa,gap,key)=>{
    if(lead!==undefined)return number?slot.replace('{number}',()=>number):josa===undefined?'접수 번호':'접수 번호를';
    if(gap!==undefined)return link?gap+link:'';
    if(key)return key==='number'&&!number?'접수 번호':values[key];
    return link?slot:'받으신 전용 링크에서';
  }).trim();
}

export function autoDraftAskItems(checks=[]){
  const missing=(Array.isArray(checks)?checks:[]).filter(item=>item&&!item.ok);
  const lines=[];
  for(const item of missing){
    const label=String(item.label||'').trim();
    const note=String(item.note||'').trim();
    if(!label)continue;
    if(/없어요$/.test(label)){
      const itemName=label.replace(/[이가]? ?없어요$/,'').trim();
      if(itemName)lines.push(`${itemName} — ${note||'장면 구성에 꼭 필요해서 미리 받아 두고 싶어요.'}`);
    }else if(label.includes('사실 확인')){
      lines.push(`${label} — ${note||'화면에 그대로 들어갈 문구라 확정 여부를 확인해 주세요.'}`);
    }else if(label.includes('피할 말')){
      lines.push(`피할 표현 정리 — ${note?`「${note}」 표현을 다른 말로 바꿀까요?`:'화면 문구에 피할 말이 들어 있어 표현을 맞추고 싶어요.'}`);
    }
  }
  return lines.slice(0,6).join('\n');
}

// 흐름 칸은 줄바꿈이 곧 다음 줄이다. 손님은 특징을 한 줄에 하나씩 적으니 한 줄로 잇고, 길면 다 들어가는 줄까지만, 첫 줄부터 길면 낱말 앞에서 끊는다.
// whole: 손님이 적은 말과 사실은 문장 중간에서 끊지 않는다 — 「표백제 사용 금지」의 「금지」가 떨어지면 뜻이 뒤집힌다. 첫 줄부터 길면 다 들어가는 한글 문장까지만 쓰고, 없으면 빈 글이다(부르는 쪽이 인용 없이 쓴다). 「No. 2」나 「나. 국내산」의 점은 문장 끝이 아니다.
function inOneLine(value,max,{whole=false}={}){
  const parts=String(value??'').split(/[\r\n]+/).map(part=>part.trim().replace(/[\s,.。]+$/,'')).filter(Boolean);
  let out='';
  for(const part of parts){const next=out?`${out}, ${part}`:part;if(next.length>max)break;out=next;}
  if(out||!parts.length)return out;
  if(whole){const end=[...parts[0].matchAll(/(?<=[가-힣]{2})[.!?。](?=\s)/g)].map(match=>match.index).filter(index=>index<max).at(-1);return end?parts[0].slice(0,end+1).replace(/[.。]+$/,''):'';}
  const cut=parts[0].slice(0,max),space=cut.lastIndexOf(' ');
  return (space>0&&parts[0][max]!==' '?cut.slice(0,space):cut).replace(/[\s,.]+$/,'');
}
export function autoDraftDirection(project){
  const r=project?.studio?.request||{};
  const a=r.answers||{};
  const note=(r.notes||[]).at(-1)||null;
  const pkg=PACKAGES.find(item=>item.id===a.package)||null;
  const kindInfo=KINDS.find(item=>item.id===a.kind);
  const product=inOneLine(a.name||a.product||project?.title||'제품',60)||'제품';
  const oneThing=inOneLine(a.oneThing||a.screenText,80,{whole:true});
  const proof=inOneLine(a.facts||a.proof,70,{whole:true});
  // 손님이 적은 말은 낫표로 감싼다 — 문장이 「다르다를」처럼 조사와 엉키지 않게.
  const spoken=oneThing.replace(/[^\p{L}\p{N}]+$/u,''),said=oneThing?`「${oneThing}」${josa(spoken,'이라는','라는').slice(spoken.length)} 말`:`${product}의 가장 확실한 매력`;
  const bold=a.bold||'twist';
  const isPhoto=pkg?.id==='photo';
  // 구성이 아직 정해지지 않은 의뢰도 15초로 나눈다 — 서버는 흐름 줄의 때를 「0:00」 꼴로만 받는다.
  const sec=isPhoto?0:pkg?.id==='s60'||pkg?.id==='corp'?60:pkg?.id==='s30'?30:15;
  const mid=sec?Math.max(3,Math.round(sec*0.35)):0;
  const end=sec?Math.max(mid+3,sec-3):0;
  const ts=s=>`0:${String(Math.min(59,Math.max(0,s))).padStart(2,'0')}`;
  const at1=isPhoto?'컷 1':'0:00';
  const at2=isPhoto?'컷 2':ts(mid);
  const at3=isPhoto?'컷 3':ts(end);

  const sortedModels=[...CASTING_MODELS].sort((x,y)=>Number(MODEL_LINES[y.id]?.fits?.includes(a.kind)||0)-Number(MODEL_LINES[x.id]?.fits?.includes(a.kind)||0));
  const modelId=a.models?.[0]||r.modelProposal?.modelId||sortedModels[0]?.id||'';
  const firstLine=note?.lines?.[0]||`${product}, 한 번 보면 바로 고르게 되는 이유`;
  const secondLine=note?.lines?.[1]||(bold==='safe'?`${said}을 군더더기 없이 바로 보여 줘요`:`기대했던 장면에서 한 번 비틀어 ${product}만 남기는 훅 구성`);

  const opt1={
    name:bold==='wild'?'한 방에 각인되는 반전 훅':'첫 3초 집중 · 정석 매력',
    sentence:inOneLine(firstLine,150),
    flow:[
      {at:at1,text:`${product}의 가장 인상적인 순간을 클로즈업으로 바로 열어 시선을 붙잡아요`},
      {at:at2,text:`${said}을 눈으로 확인하게 보여 주고, ${proof?`「${proof}」 같은 사실로`:'실제로 쓰는 장면으로'} 믿음을 더해요`},
      {at:at3,text:`핵심 문구와 구매 행동 유도로 깔끔하게 마무리해요`},
    ],
    why:`${kindInfo?.label||'해당 업종'} 고객이 가장 빠르게 이해하고 반응하는 구조로, 의뢰하신 핵심 강점을 놓치지 않아요.`,
    recommended:true,
  };

  const opt2={
    name:bold==='safe'?'생활 속 공감 스토리':'시선 강탈 · 의외의 한 컷',
    sentence:inOneLine(secondLine,150),
    flow:[
      {at:at1,text:bold==='safe'?`일상에서 누구나 겪는 작은 불편을 2초 안에 공감되게 꺼내요`:`평범한 광고처럼 시작하다가 2초 만에 예상을 깨는 장면으로 시선을 멈춰요`},
      {at:at2,text:`${josa(product,'이','가')} 등장하며 분위기가 단번에 바뀌고 ${said}이 또렷하게 남아요`},
      {at:at3,text:`여운이 남는 한 줄과 제품 컷으로 다시 보고 싶게 닫아요`},
    ],
    why:bold==='safe'?'친근한 생활 맥락에 녹여 저장과 공유가 자연스럽게 일어나게 설계했어요.':'피드 스크롤을 멈추게 하는 첫 3초 변주를 넣어 기억에 오래 남기도록 설계했어요.',
    recommended:false,
  };

  // 정가를 넣지 않는다: 할인이나 무료 주문에서 그대로 나간다. 확인한 결제 금액만 채운다(12-20).
  const price=paidPriceOf(r);
  const revisions=pkg&&Number.isSafeInteger(pkg.revisions)?pkg.revisions:'';
  return {
    lead:`${product}의 핵심 강점은 그대로 두고, 첫 3초 시선을 잡는 방식만 두 가지로 나눠 제안해 드려요.`,
    options:[opt1,opt2],
    modelId,
    price,
    revisions,
    priceBlank:!price,
  };
}

export function isSameFilmIdentity(pDraft,film){
  if(pDraft?.filmTitle&&film?.title&&String(pDraft.filmTitle).trim().normalize('NFC')!==String(film.title).trim().normalize('NFC'))return false;
  if(Object.hasOwn(pDraft||{},'filmPostedAt')){
    const draftPosted=typeof pDraft.filmPostedAt==='string'&&pDraft.filmPostedAt.trim()?pDraft.filmPostedAt.trim():null;
    const curPosted=typeof film?.postedAt==='string'&&film.postedAt.trim()?film.postedAt.trim():null;
    if(draftPosted!==curPosted)return false;
  }
  return true;
}

export function applySalesUploadToDraft(draft,upload,film){
  if(!draft||!upload?.parsedDraft)return null;
  const filmSrc=String(film?.source||'').trim().toLowerCase();
  const rawParsed=upload.parsedDraft;
  const byFilm=rawParsed.byFilm&&typeof rawParsed.byFilm==='object'?rawParsed.byFilm:null;
  let parsed=null;
  if(filmSrc&&byFilm&&Object.hasOwn(byFilm,filmSrc)){
    parsed=byFilm[filmSrc];
    if(!isSameFilmIdentity(parsed,film))return null;
  }else if(rawParsed.matchedFilm){
    // 파일에 영상 구분값(nt_source)이 있어 특정 영상으로 확인된 경우, 다른 영상의 표에는 절대 채우지 않는다.
    if(!filmSrc||String(rawParsed.filmSource||'').toLowerCase()!==filmSrc)return null;
    if(!isSameFilmIdentity(rawParsed,film))return null;
    parsed=rawParsed;
  }else{
    // 영상 등록 전에 올라온 CSV에 다른 영상이나 혼합 채널(mixedSources)이 섞여 있으면 차단하고(GA6),
    // 명시된 단일 소스가 현재 영상의 film.source와 1:1 일치할 때만 허용한다(GA10).
    if(rawParsed.mixedSources===true)return null;
    const explicitSources=Array.isArray(rawParsed.explicitSources)
      ?rawParsed.explicitSources.map(s=>String(s||'').trim().toLowerCase()).filter(Boolean)
      :[...new Set((Array.isArray(rawParsed.rows)?rawParsed.rows:[]).map(r=>String(r?.source||'').trim().toLowerCase()).filter(s=>s&&!/^(전체|합계|총계|소계|total|summary)$/i.test(s)))];
    const hasExplicit=rawParsed.hasExplicitSource===true||explicitSources.length>0;
    if(filmSrc&&hasExplicit){
      if(explicitSources.length!==1||explicitSources[0]!==filmSrc)return null;
    }
    parsed=rawParsed;
  }
  if(!parsed?.ok)return null;
  const places=Array.isArray(film?.places)?film.places:[];
  const channels=Array.isArray(parsed.channels)?parsed.channels:[];
  // GA1/GA3/GA6/GA9/GA10:
  // 1) 지난 회차 표(draft.names) 각 행을 현재 영상 places와 1:1 대조(1차 이름 일치 → 2차 표시명만 바뀐 경우 CSV 채널 매체 기준 유일 미배정 자리 연결).
  // 2) 대응 자리를 확정할 수 없는 행이 남아 있으면(삭제된 자리의 과거 매출을 0으로 덮어쓰는 위험, GA6) 즉시 중단한다.
  // 3) byMed 폴백은 다른 행/자리의 이름이 명시된 채널을 가로채지 않는다(릴스(fb)·유튜브(ig) 교차 오배정 차단, GA9).
  const placeMap=new Map();
  for(const p of places){
    const key=String(p?.name||'').trim();
    if(!key)continue;
    if(placeMap.has(key))return null;
    placeMap.set(key,p);
  }
  const seenDraftNames=new Set();
  const claimedPlaces=new Set();
  const rowSpecs=[];
  for(const name of draft.names){
    const cleanName=String(name||'').trim();
    if(cleanName){
      if(seenDraftNames.has(cleanName))return null;
      seenDraftNames.add(cleanName);
    }
    const direct=cleanName&&placeMap.has(cleanName)?placeMap.get(cleanName):null;
    if(direct)claimedPlaces.add(direct);
    rowSpecs.push({cleanName,place:direct,med:direct?String(direct.medium||'').trim().toLowerCase():''});
  }
  if(places.length>0){
    for(const spec of rowSpecs){
      if(spec.place)continue;
      if(!spec.cleanName)return null;
      const namedMeds=[...new Set(channels.filter(c=>String(c.name||'').trim()===spec.cleanName).map(c=>String(c.medium||'').trim().toLowerCase()).filter(Boolean))];
      if(namedMeds.length===1){
        const cands=places.filter(p=>!claimedPlaces.has(p)&&String(p?.medium||'').trim().toLowerCase()===namedMeds[0]);
        if(cands.length===1){
          spec.place=cands[0];
          spec.med=namedMeds[0];
          claimedPlaces.add(cands[0]);
          continue;
        }
      }
      return null;
    }
  }
  const allKnownNames=new Set([...seenDraftNames,...placeMap.keys()]);
  const usedIdx=new Set();
  const pickChannel=({med,cleanName})=>{
    if(cleanName&&med){
      const exact=channels.findIndex((c,idx)=>!usedIdx.has(idx)&&String(c.name||'').trim()===cleanName&&String(c.medium||'').trim().toLowerCase()===med);
      if(exact>=0){usedIdx.add(exact);return channels[exact];}
    }
    if(cleanName){
      const byName=channels.findIndex((c,idx)=>{
        if(usedIdx.has(idx)||String(c.name||'').trim()!==cleanName)return false;
        const cMed=String(c.medium||'').trim().toLowerCase();
        if(med&&cMed&&cMed!==med)return false;
        return true;
      });
      if(byName>=0){usedIdx.add(byName);return channels[byName];}
    }
    if(med&&rowSpecs.filter(r=>r.med===med).length===1){
      const byMed=channels.findIndex((c,idx)=>{
        if(usedIdx.has(idx)||String(c.medium||'').trim().toLowerCase()!==med)return false;
        const cName=String(c.name||'').trim();
        if(cName&&cName!==cleanName&&allKnownNames.has(cName))return false;
        return true;
      });
      if(byMed>=0){usedIdx.add(byMed);return channels[byMed];}
    }
    return null;
  };
  let matchedAny=false;
  const nextRows=rowSpecs.map(spec=>{
    const hit=pickChannel(spec);
    if(!hit)return ['0','0','0'];
    matchedAny=true;
    return [String(hit.buyers??0),String(hit.items??0),String(hit.amount??0)];
  });
  if(!matchedAny)return null;
  // GA8: CSV에 들어 있는 0보다 큰 매체 실적이 선택한 영상의 표에 배정되지 못하고 버려지거나 합계가 어긋나면 자동 채우기를 멈춘다.
  const droppedRevenue=channels.some((c,idx)=>!usedIdx.has(idx)&&((Number(c.buyers)||0)>0||(Number(c.items)||0)>0||(Number(c.amount)||0)>0));
  if(droppedRevenue)return null;
  const totalBuyers=parsed.total?.buyers??0;
  const totalItems=nextRows.reduce((s,r)=>s+Number(r[1]||0),0);
  const totalAmount=nextRows.reduce((s,r)=>s+Number(r[2]||0),0);
  if(totalItems!==(parsed.total?.items??0)||totalAmount!==(parsed.total?.amount??0))return null;
  const maxRowBuyers=Math.max(0,...nextRows.map(r=>Number(r[0]||0)));
  const sumRowBuyers=nextRows.reduce((s,r)=>s+Number(r[0]||0),0);
  const safeBuyers=Math.max(maxRowBuyers,Math.min(sumRowBuyers,Number(totalBuyers)||0));
  return {
    ...draft,
    total:[String(safeBuyers),String(totalItems),String(totalAmount)],
    rows:nextRows,
  };
}
