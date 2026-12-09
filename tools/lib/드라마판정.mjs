// 드라마 말하기 — 대사 한 줄의 판정(2026-10-29 시범 준비). 받아 적은 글과 그 대사의 칸 명세만 보고, 네트워크·파일은 쓰지 않는다.
// 부르는 쪽: 나중에 드라마 장면 화면(`experiences/drama/`)과 SYNK-talk의 드라마 동작(같은 파일을 동봉해 옮긴다).
// 설계: docs/드라마말하기_기획.md §3-4(틀렸을 때) · §4-1(무엇을 재나) · §4-2(노트 고르기)
// · 확신이 없으면 노트를 주지 않는다. 고를 게 없거나 애매하면 노트 없이 통과(「컷, 좋아요」)이고, 그 통과는 sure:false로 남겨 혼자 해냄으로 세지 않게 한다.
// · 노트는 확신이 높은 것부터 하나만: 끝맺음·높임 → 길이 → 빠진 말. 말 빠르기는 공개판부터라 여기서 보지 않는다.
// · 빠진 말은 자모 단위 닮음으로 본다. 2음절 이하 낱말은 빠졌다고 단정하지 않고, 이름은 소리가 달라도 고르지 않는다.
// · 점수·등급·감정 판정을 만들지 않는다. 받아 적은 글만으로 발음 오류를 단정하지 않는다. 노트 문구는 제품 글 표에 두고 여기는 종류만 돌려준다.
import {syllables} from './말하기피드백.mjs';

export const DRAMA_JUDGE_VERSION='drama-judge-8';
// 받아 적은 말이 핵심 말과 HIT만큼 닮으면 말한 것, MISS보다 덜 닮으면 빠진 것으로 본다. 그 사이는 애매라 노트를 주지 않는다(시범값).
export const HIT=0.8,MISS=0.5;
// 통째로 이만큼 닮으면 모범 대사나 허용 변형을 그대로 말한 것으로 본다.
const WHOLE=0.9;
// 사람은 한국어를 1초에 9음절보다 빨리 말하지 못한다 — 말하기 연습의 지어냄 거름망(말하기피드백.mjs)과 같은 선.
const MAX_SYLLABLES_PER_SECOND=9;
// 실제로 말한 시간에 비해 받아 적은 음절이 이보다 적으면 받아 적기가 말을 놓친 것일 수 있다 — 길이 노트를 주지 않는다(시범값).
const MIN_SYLLABLES_PER_SPEECH_SECOND=1.5;
export const ENDINGS=Object.freeze(['formal','polite','plain']);
const literal=value=>String(value??'').normalize('NFC').replace(/[\s\p{P}]/gu,'');
const text=(value,max=400)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,max):'';

const CHO='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
// ㅔ→ㅐ · ㅖ→ㅒ · ㅚ·ㅞ→ㅙ: 받아 적기가 자주 바꿔 쓰는 소리라 같게 본다.
const JUNG=['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅐ','ㅕ','ㅒ','ㅗ','ㅘ','ㅙ','ㅙ','ㅛ','ㅜ','ㅝ','ㅙ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
const JONG=['','ㄱ','ㄲ','ㄱㅅ','ㄴ','ㄴㅈ','ㄴㅎ','ㄷ','ㄹ','ㄹㄱ','ㄹㅁ','ㄹㅂ','ㄹㅅ','ㄹㅌ','ㄹㅍ','ㄹㅎ','ㅁ','ㅂ','ㅂㅅ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];

/** 소리 대조용 자모 줄. 받침과 첫소리를 같은 글자로 두고 소리 없는 첫 ㅇ은 빼서 「있어서」와 「이써서」가 같게 나온다. 한글·숫자·로마자 밖은 버린다. */
export function jamo(value){
 let out='';
 for(const ch of String(value??'')){
  const c=ch.codePointAt(0)-0xAC00;
  if(c>=0&&c<=11171){const cho=CHO[Math.floor(c/588)];out+=(cho==='ㅇ'?'':cho)+JUNG[Math.floor(c%588/28)]+JONG[c%28];}
  else if(/[0-9a-z]/i.test(ch))out+=ch.toLowerCase();
 }
 return out;
}
function distance(a,b){
 const row=Array.from({length:b.length+1},(_,j)=>j);
 for(let i=1;i<=a.length;i++){
  let prev=row[0];row[0]=i;
  for(let j=1;j<=b.length;j++){const keep=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=keep;}
 }
 return row[b.length];
}
const near=(a,b)=>a===b?1:1-distance(a,b)/Math.max(a.length,b.length);
// 짧은 쪽을 긴 쪽 길이로 맞추는 데만 필요한 편집 수가 한도를 넘으면 행렬을 만들 필요가 없다.
function similarEnough(a,b,threshold){
 if(a===b)return true;
 const length=Math.max(a.length,b.length);
 return 1-Math.abs(a.length-b.length)/length>=threshold&&near(a,b)>=threshold;
}
// 31자모 이하는 Myers의 비트 벡터로 편집 거리의 한 열을 정수 하나에 담는다.
// 첫 행의 거리는 어느 시작 위치에서나 0이다. 따라서 전역 거리 알고리즘의 하위 비트 1을 넣지 않는다.
function shortSubstringDistance(pattern,heard){
 const masks=new Map();
 for(let i=0;i<pattern.length;i++){
  const letter=pattern[i];
  masks.set(letter,(masks.get(letter)||0)|(1<<i));
 }
 const last=1<<(pattern.length-1);
 let positive=~0,negative=0,distance=pattern.length,best=distance;
 for(let i=0;i<heard.length;i++){
  const same=masks.get(heard[i])||0;
  const vertical=same|negative;
  const horizontal=(((same&positive)+positive)^positive)|same;
  const up=negative|~(horizontal|positive),down=positive&horizontal;
  if(up&last)distance++;
  if(down&last)distance--;
  best=Math.min(best,distance);
  positive=(down<<1)|~(vertical|(up<<1));
  negative=(up<<1)&vertical;
 }
 return best;
}

/** 두 말의 자모 닮음(0~1). */
export function similarity(a,b){return near(jamo(a),jamo(b));}
/**
 * 받아 적은 글 안에서 낱말과 가장 닮은 자리의 닮음(0~1) — 낱말은 통째로, 받아 적은 글은 어느 자리에서 시작하고 끝나도 된다(앞뒤의 다른 말·조사·띄어쓰기를 따지지 않음).
 * 닮음 = 1 − (그 자리까지 고친 수 / 낱말의 자모 수).
 */
export function findIn(word,heard){
 return findJamo(jamo(word),jamo(heard));
}
function findJamo(w,t){
 if(t.includes(w))return 1;
 if(w.length<=31)return 1-shortSubstringDistance(w,t)/w.length;
 // 앞줄의 대각선 한 칸을 따로 보관하면 같은 배열에서 다음 줄을 채울 수 있다.
 const row=new Array(t.length+1).fill(0);
 for(let i=1;i<=w.length;i++){
  let diagonal=row[0];
  row[0]=i;
  for(let j=1;j<=t.length;j++){
   const above=row[j];
   row[j]=Math.min(above+1,row[j-1]+1,diagonal+(w[i-1]===t[j-1]?0:1));
   diagonal=above;
  }
 }
 return Math.max(0,1-row.reduce((best,value)=>Math.min(best,value),w.length)/w.length);
}
const chunks=phrase=>String(phrase).split(/\s+/).filter(Boolean);

// 끝맺음은 합쇼체 → 해요체 → 반말 순으로 본다 — 「합니다」의 「다」, 「합니까」의 「까」를 반말로 읽지 않게 높임부터.
const FORMAL=/(니다|십시오|시오)$/,POLITE=/(요|죠)$/,PLAIN=/(다|어|아|여|해|야|지|니|냐|자|래|줘|봐|라|게|걸|까|구나|군|네)$/;
// 받아 적기에 문장 부호가 없어도, 어른에게 쓰면 틀리는 반말 덩어리는 어디서든 본다 — 홀로 선 낱말일 때만(「잘 몰라서」·「안녕하세요」·띄어 쓴 「안녕 하세요」는 아니다).
// 「어·응」은 머뭇거리는 소리와 헷갈려 넣지 않는다.
const PLAIN_CHUNK=/(^|[\s,.!?~…])(안녕|고마워|감사해|미안해|미안|죄송해|반가워|괜찮아|알았어|몰라|뭐야)(?=$|[\s,.!?~…])(?!\s*(요|하|히))/;
// 문장 끝에 부르는 말이 오면(「안녕하세요, 교수님」) 그 앞 낱말의 끝을 본다. 이름은 이름만이거나 「씨·님」이 붙었을 때만 부르는 말이다
// — 「바야르야」·「바야르예요」의 「야·예요」는 끝맺음이라 남긴다.
const CALLS=/^(교수님|선생님|선배님|선배|사장님|팀장님|과장님|부장님|대표님|매니저님|씨|님)$/;
const isCall=(w,names)=>CALLS.test(w)||names.some(n=>n&&(w===n||w===n+'씨'||w===n+'님'));
/**
 * 낱말 하나의 끝맺음. 합쇼체·해요체는 꼴이 뚜렷해 sure:true다. 반말 꼴은 「한국어·나라·의자」 같은 이름씨 끝과 겹쳐 sure:false로만 낸다
 * — 확신은 대사의 끝말에서 「요」만 뺀 꼴이거나 반말 덩어리일 때 판정 쪽에서 준다.
 */
export function endingOf(word){
 const w=String(word??'').replace(/[^가-힣]/g,'');
 if(!w)return {form:'unclear',sure:false};
 if(FORMAL.test(w)||(w.endsWith('니까')&&jongOf(w.at(-3)??'')===17))return {form:'formal',sure:true};
 if(POLITE.test(w)||w==='네'||w==='예')return {form:'polite',sure:true};
 if(PLAIN.test(w))return {form:'plain',sure:false};
 return {form:'unclear',sure:false};
}
const lastWord=(sentence,names)=>{
 const words=sentence.split(/[\s,]+/).filter(w=>/[가-힣]/.test(w));
 while(words.length>1&&isCall(words[words.length-1].replace(/[^가-힣]/g,''),names))words.pop();
 return words[words.length-1]||'';
};
/** 대사가 허락하는 끝맺음 — 명세에 없으면 모범 대사의 끝에서 정한다(높임 대사는 해요체·합쇼체, 반말 대사는 반말·해요체). */
export function allowedEndings(spec){
 if(Array.isArray(spec?.ending)&&spec.ending.length)return spec.ending.filter(e=>ENDINGS.includes(e));
 const own=endingOf(lastWord(text(spec?.line),spec?.names||[])).form;
 return own==='plain'?['plain','polite']:['polite','formal'];
}
/**
 * 「요」만 빼면 반말이 되는 꼴 — 모범 대사 · 허용 변형의 문장마다 끝말과, 핵심 말(word · alts)의 끝 어절 가운데 해요체(-요 · -죠)인 것에서 「요 · 죠」를 뺀 말.
 * 대사 끝말만 보면 「…아세요」로 끝나는 줄에서 자연스러운 반말 「…어디 있어?」를 못 잡는다 — 허용 표현 「어디에 있어요」의 「있어」로 잡는다
 * (drama-judge-5, 10-31: 7번 줄 「선배, 도서관 어디 있어?」가 노트 없이 통과 — 그림 시안 세션 · Fable 제안, 대사 끝말 규칙을 넓힌 같은 꼴).
 */
function droppedForms(spec,names){
 const out=new Set();
 const add=word=>{const w=String(word??'').replace(/[^가-힣]/g,'');if(POLITE.test(w)){const d=w.replace(/(요|죠)$/,'');if(d)out.add(d);}};
 for(const line of [spec?.line,...(spec?.variants||[])])for(const sentence of text(line).split(/[.?!…~\n]+/).filter(s=>/[가-힣]/.test(s)))add(lastWord(sentence,names));
 for(const key of spec?.keys||[])for(const phrase of [key.word,...(key.alts||[])])add(chunks(phrase).pop());
 return [...out];
}
// 꼴만으로 반말이 확실한 끝말(11-17 합성 테이크에서 놓친 반말) — 이름씨 끝과 겹치지 않는 꼴만 둔다.
// ① 「알아 · 돼」로 끝남 ② 물음말 + (이)야(「어디야 · 뭐야 · 누구야」) ③ 받침 ㅆ · ㅄ 뒤 「어 · 아」(있어 · 없어 · 했어 · 알겠어).
const PLAIN_SURE_END=/(알아|돼|^(어디|뭐|무엇|누구|언제|얼마)이?야)$/;
const JONG_SS=20,JONG_BS=18;
const jongOf=ch=>{const c=ch.codePointAt(0)-0xAC00;return c>=0&&c<=11171?c%28:-1;};
function plainSure(w){
 if(PLAIN_SURE_END.test(w))return true;
 const s=[...w];
 return s.length>=2&&/[어아]/.test(s[s.length-1])&&[JONG_SS,JONG_BS].includes(jongOf(s[s.length-2]));
}
// 대사 자체가 남의 말을 옮기는 줄(8화 「왜 “밥 먹었어?” 하고 물어요? · 왜 밥을 먹었냐고 물을까요?」)에서는 위 꼴로 잡지 않는다 — 옮긴 반말이 맞는 말이다.
const QUOTING_LINE=/["“”‘’「」『』]|(?:[냐자다]고|라고|하고|이렇게)\s*(?:묻|물|말|얘기|이야기|인사|여쭤|여쭈|질문)/;
// 남의 말을 옮긴 것일 수 있는 반말 — 반말 끝 바로 뒤에 따옴표가 닫히거나 「라고 · 하고 · 하면서」가 붙거나 「이런 말 · 그런 질문」이 오거나,
// 세 어절 안에 말하기 줄기(묻 · 물어 · 물었 · 물으 · 물을 · 여쭈 · 여쭤 · 말하 · 말했 · 말씀 · 얘기 · 이야기 · 인사 · 대답 · 질문)나
// 남의 말을 받는 「그러다 · 이러다 · 하다」의 꼴(-더 · -던 · -셨 · -시 · -는 · -길, 그랬 · 이랬 · 했, 하니 · 하고 · 해서 · 해요 · 한대 · 라고)이나
// 글로 전한 말(문자 · 카톡 · 메시지 · 메일 · 쪽지)이 보일 때다
// (「“어디야?”라고 물어봤어요 · 밥 먹었어 하고 물어요 · 알아? 물어보니까 · 알아? 하더라고요 · 밥 먹었어 물어봐도 될까요?」).
// 이때는 그 반말로 노트를 주지 않고 말 전체를 확실한 통과로도 세지 않는다(보류) — 맞는 말에 주는 노트가 놓친 반말보다 나쁘고, 가르지 못하면 확실하지도 않다.
// 표지는 넓히기만 한다(12-05 Fable 설계 검토 · GPT 4회차 GB1 · 5회차 GA1). 활용형을 하나씩 늘어놓던 목록은 회차마다 빠진 꼴(「물어보니까」)이 나와 줄기로 묶었고,
// 옛 목록의 「하더라 · 하시더」도 「하다」의 꼴로 넣었다(「그래 · 해 · 그러니」는 「그래서 · 해서 · 그러니까」처럼 이어 주는 말과 겹쳐 넣지 않는다).
// 그래서 다음 문장의 부탁(「네 알겠어. 좀 물어봐도 돼요?」)도 보류다. 말하기 줄기가 없는 「이렇게 더우니까」는 앞의 반말을 그대로 잡는다.
const QUOTE_HEAD=/^\s*["'”’」』]|^[^가-힣]*(?:이?라(?:고|는|며|면서)|하(?:고|며|면서|는))(?![가-힣])|^[^가-힣]*(?:이런|그런)\s*(?:말|질문|인사|얘기|이야기)/;
const SPEECH_STEM=/^(?:묻|물어|물었|물으|물을|물은|여쭈|여쭤|여쭙|여쭸|말하|말해|말했|말씀|얘기|이야기|인사|대답|질문|라고|(?:그러|이러|하)(?:더|던|셨|시|는|길)|그랬|이랬|했|하니|하고|해서|해요|한대|문자|카톡|메시지|메일|쪽지)/;
const hangulWords=rest=>String(rest??'').split(/\s+/).map(x=>x.replace(/[^가-힣]/g,'')).filter(Boolean);
const quotedAfter=rest=>QUOTE_HEAD.test(rest)||hangulWords(rest).slice(0,3).some(x=>SPEECH_STEM.test(x));
// 이어지는 말. 띄어 받아 적은 「요」는 문장 부호를 건너서도 앞말에 붙는다(「네 알겠어 요 감사합니다 · 네, 알겠어. 요.」).
// 「가지고 · 갖고 · 가지구 · 갖구」(뒤에 「요 · 는 · 서」가 붙은 꼴까지)는 같은 문장 안에서 바로 뒤에 올 때만 이어 주는 말이다
// (「늦었어 가지고 · 잃었어 가지고요」, Fable 설계 검토 나). 마침표 뒤의 「가지고 있는 지도」는 새 문장이다(GPT 4회차 GB2).
const DETACHED_YO=/^[^가-힣]*요(?![가-힣])/;
const JOINS_SAME=/^[\s,]*(?:가지|갖)[고구](?:요|는|서)?(?![가-힣])/;
const continues=rest=>DETACHED_YO.test(rest)||JOINS_SAME.test(rest);
// 반말 덩어리 「괜찮아 · 몰라」 뒤에 같은 문장 안에서 띄어 받아 적힌 보조 움직씨(「괜찮아 보여요 · 괜찮아 졌어요」)도 이어지는 말이다(Fable 설계 검토 다).
const AUX_NEXT=/^[\s,]*(?:보(?:여|이|였|일|인)|졌|져|지(?:고|다|네|는|니|면|겠|기|더|잖|요))/;
// 반말 꼴 바로 뒤 세 어절 안에서(「아니 · 어 · 음 · 저기 · 그러니까 · 혹시」 같은 군말과 「죄송해요 · 미안합니다」는 건너뛴다) 같은 줄기로 다시 말하면 고쳐 말한 것이다
// (「헤맸어 헤맸어요 · 알겠어, 알겠습니다 · 잃었어 아니 길을 잃었어요」, 12-05 Fable 설계 검토 가) — 옮긴 말처럼 보류한다.
// 높임말로 고칠 때 줄기가 바뀌는 꼴도 같은 줄기로 본다 — ㄹ이 빠지는 「알아 → 아세요 · 아십니까 · 압니다」, ㅂ이 살아나는 「고마워 → 고맙습니다」,
// 「돼 → 되나요 · 됩니까」(12-05, GPT 5회차 뒤 「아세요」의 반말 「알아」 규칙에 맞춰 넓힘).
const RESTART_SKIP=/^(?:아니|아니요|아니오|어|음|으음|아|앗|저|저기|저기요|그러니까|그니까|혹시|죄송|죄송해요|죄송합니다|미안|미안해요|미안합니다)$/;
const syllableFinal=ch=>{const c=ch.codePointAt(0)-0xAC00;return c<0||c>11171?-1:c%28;};
const withFinal=(ch,to)=>{const c=ch.codePointAt(0)-0xAC00;return c<0||c>11171?ch:String.fromCharCode(0xAC00+c-c%28+to);};
function restated(at,rest){
 const w=String(at??'').replace(/[^가-힣]/g,''),stem=[...w].slice(0,-1).join('');
 if(!w)return false;
 const k=stem||w,head=k.slice(0,-1),last=k.slice(-1),forms=[k];
 if(syllableFinal(last)===8)forms.push(...['세','시','십','셔','셨'].map(s=>head+withFinal(last,0)+s),head+withFinal(last,17)); // ㄹ 받침(8) → 뗌 · ㅂ 받침(17)
 if(/[워와]$/.test(w)&&syllableFinal(last)===0)forms.push(head+withFinal(last,17));
 if(w==='돼')forms.push('되','됩','될','됐');
 return hangulWords(rest).filter(x=>!RESTART_SKIP.test(x)).slice(0,3).some(x=>forms.some(f=>x.startsWith(f)));
}
// 낱말 뒤에 붙은 문장 부호(닫는 따옴표)부터 이어지는 말까지.
const after=(word,rest)=>word.replace(/^[\s\S]*[가-힣]/,'')+' '+rest;
// 문장 부호 없이 받아 적힌 말의 가운데 반말(「네 알겠어 감사합니다」): 때를 나타내는 ㅆ(았 · 었 · 했 · 겠) 뒤 「어 · 아」는 이어 주는 꼴이 없어 문장 끝이다.
// 「있어」는 「있어 보여요」처럼 이어 주는 꼴이 있어 넣지 않는다.
function midPlains(heard){
 const words=heard.split(/\s+/),out=[];
 for(let i=0;i<words.length-1;i++){
  const word=words[i],s=word.replace(/[^가-힣]/g,'');
  if(s.length<2||/[.?!…~]$/.test(word)||!/[어아]$/.test(s)||jongOf(s.at(-2))!==JONG_SS||s.at(-2)==='있')continue;
  const rest=after(word,words.slice(i+1).join(' '));
  if(!continues(rest))out.push({at:s,rest});
 }
 return out;
}
function endingCheck(spec,heard){
 const names=spec.names||[],allowed=allowedEndings(spec),plainForms=droppedForms(spec,names);
 const lineQuotes=[spec.line,...(spec.variants||[])].some(line=>QUOTING_LINE.test(text(line)));
 // 높임말이 맞는 줄에서 노트를 줄 때만 쓴다 — 반말이 맞는 줄의 확실한 통과는 늘리지 않는다.
 const byShape=!allowed.includes('plain')&&!lineQuotes;
 // 높임말이 맞는 줄에서 반말로 확실한 꼴이 옮긴 말 자리에 있거나 바로 고쳐 말한 것이면 확실하지 않은 꼴로 내린다(규칙마다 같게, 보류).
 const hold=(form,rest)=>!allowed.includes('plain')&&form.sure&&form.form==='plain'&&(quotedAfter(rest)||restated(form.at,rest))?{...form,sure:false,held:true}:form;
 const sentences=heard.split(/[.?!…~\n]+/).map(s=>s.trim()).filter(s=>/[가-힣]/.test(s));
 const lineEnd=lastWord(text(spec.line).split(/[.?!…~\n]+/).filter(s=>/[가-힣]/.test(s)).pop()||'',names).replace(/[^가-힣]/g,'');
 const lineForm=endingOf(lineEnd).form,dropped=lineEnd.replace(/(요|죠)$/,'');
 const references=[spec.line,...(spec.variants||[])].map(line=>text(line));
 const referenceWords=new Set(references.flatMap(line=>line.match(/[가-힣]+/g)||[]));
 const phrases=(spec.keys||[]).flatMap(key=>[key.word,...(key.alts||[])]);
 const keyWords=new Set(phrases.flatMap(phrase=>hangulWords(phrase)));
 // 제안(-자), 확인(-지?), 약속(-ㄹ게)을 그대로 말한 변형만 보강한다. 짧은 서술형 변형의 기존 보류는 유지한다.
 const plainVariant=allowed.includes('plain')&&references.some(line=>literal(line)===literal(heard));
 const forms=sentences.map((s,i)=>{
  let word=lastWord(s,names);
  // 뒤로 옮긴 부사(「안 먹었어요 아직」)의 앞 서술어가 높임을 결정한다. 홀로 답한 「아직」은 그대로 본다.
  if(word==='아직'&&referenceWords.has(word)){
   const before=hangulWords(s).at(-2);
   if(before&&['polite','formal'].includes(endingOf(before).form)&&before!=='네'&&before!=='예')word=before;
  }
  const own=endingOf(word),w=word.replace(/[^가-힣]/g,''),rest=after(word,sentences.slice(i+1).join(' '));
  if(i===sentences.length-1&&plainVariant&&own.form==='plain'&&/(자|지|게)$/.test(w))return {...own,sure:true,at:word};
  // 받아쓰기의 마침표로 갈라진 이음말. 명세가 「있어서요」만 허락한 자리는 계속 요 탈락을 잡는다.
  if(i<sentences.length-1&&((/서$/.test(w)&&(keyWords.has(w)||!plainForms.includes(w)&&/[아어여봐]서$/.test(w)))||
    (/만$/.test(w)&&keyWords.has(w)&&referenceWords.has(w))))return {form:'unclear',sure:false,at:word};
  if(!allowed.includes('plain')&&i===sentences.length-1&&!own.sure&&w.endsWith('니까')&&keyWords.has(w))
   return hold({form:'plain',sure:true,at:word},rest);
  // 모범 대사의 끝말을 끝 음절까지 그대로 말했으면 그 대사의 끝맺음으로 확신한다(반말 대사 「내일 봐」의 「봐」).
  if(!own.sure&&lineEnd&&w.slice(-1)===lineEnd.slice(-1)&&similarEnough(jamo(w),jamo(lineEnd),HIT))return {form:lineForm,sure:lineForm!=='unclear',at:word};
  // 대사의 끝말에서 「요」만 뺀 꼴(「있어요」 → 「있어」, 「궁금해서요」 → 「궁금해서」)이면 반말로 확신한다 — 가장 흔한 실수다.
  // 반말 꼴 목록에 없는 끝(「-서」·「-이에」)도 잡도록 꼴은 묻지 않고, 이미 높임으로 확실한 말만 뺀다.
  if(!own.sure&&dropped!==lineEnd&&dropped.length&&similarEnough(jamo(w),jamo(dropped),HIT))return hold({form:'plain',sure:true,at:word},rest);
  // 허용 변형 · 다른 문장 · 허용 표현의 끝말에서 「요」만 뺀 꼴도 같다(「어디에 있어요」 → 「있어」).
  if(!own.sure&&w&&plainForms.some(d=>similarEnough(jamo(w),jamo(d),HIT)))return hold({form:'plain',sure:true,at:word},rest);
  // 문장 끝 낱말의 뒤는 늘 문장 부호 너머라, 떨어져 받아 적힌 「요」만 이어지는 말로 본다(GPT 4회차 GB2).
  if(!own.sure&&byShape&&plainSure(w)&&!DETACHED_YO.test(rest))return hold({form:'plain',sure:true,at:word},rest);
  return {...own,at:word};
 });
 // 반말 덩어리는 뒤에 이어지는 말(「몰라 가지고 · 괜찮아 보여요」)이 오지 않는 첫 낱말을 본다(12-05 Fable 설계 검토 다).
 const chunkRest=m=>heard.slice(m.index+m[0].length);
 const chunk=[...heard.matchAll(new RegExp(PLAIN_CHUNK.source,'g'))].find(m=>!continues(chunkRest(m))&&!AUX_NEXT.test(chunkRest(m)));
 // 문장부호가 없는 중간 서술어도 대본에 있는 같은 서술어로 확인한다. 명사 끝의 요(필요)나 부름말(민수야)은 제외한다.
 const mixed=[];
 if(!lineQuotes){
  for(const match of heard.matchAll(/(?:^|\s)([가-힣]+)(?=\s+[가-힣])/g)){
   const w=match[1],rest=heard.slice(match.index+match[0].length);
   if(!allowed.includes('polite')&&w.endsWith('요')&&referenceWords.has(w.slice(0,-1))&&/(?:어|아|워|해|지|네|게|자|야|래|줘|봐)요$/.test(w)){
    if(!quotedAfter(rest))mixed.push({form:'polite',sure:true,at:w});
   }else if(byShape&&w.endsWith('야')){
    // 받침 있는 명사의 반말은 「유학생이야」다. 「이」까지 뗀 어간(유학생)으로도 「유학생입니다 · 유학생이에요」를 찾는다.
    // 받침 없는 「이야기야」는 한 글자만 뗀 「이야기」로 기존처럼 찾는다.
    const noun=w.slice(0,-1),stem=w.endsWith('이야')?w.slice(0,-2):'';
    const forms=[noun+'입니다',noun+'예요',noun+'이에요',...(stem?[stem+'입니다',stem+'이에요']:[])];
    if(forms.some(form=>referenceWords.has(form)))mixed.push(hold({form:'plain',sure:true,at:w},rest));
   }
  }
 }
 const inside=[
  ...mixed,
  ...(chunk?[hold({form:'plain',sure:true,at:chunk[2]},chunkRest(chunk))]:[]),
  ...(byShape?midPlains(heard).map(m=>hold({form:'plain',sure:true,at:m.at},m.rest)):[])
 ];
 const all=[...forms,...inside],sure=all.filter(f=>f.sure);
 const off=sure.find(f=>!allowed.includes(f.form));
 if(off)return {state:'off',want:allowed.includes('polite')?'polite':allowed[0],got:off.form,at:off.at};
 const last=forms[forms.length-1];
 // 옮긴 말이거나 고쳐 말한 반말이 남으면 확실한 통과로 세지 않는다. 대사 자체가 남의 말을 옮기는 줄에서는 옮긴 반말이 맞는 말이라,
 // 대사 · 허용 변형에 그 낱말 그대로 있는 반말(「왜 “밥 먹었어?” 하고 물어요?」의 「먹었어」)만 보류에서 뺀다.
 // 말하는 사람의 끝맺음(「밥 먹었냐고 물을까? 이렇게 여쭤봐도 돼요?」의 「물을까」)은 그대로 보류다(GPT 4회차 GB3).
 const lineWords=new Set([spec.line,...(spec.variants||[])].flatMap(line=>hangulWords(text(line))));
 const held=all.some(f=>f.held&&!(lineQuotes&&lineWords.has(String(f.at??'').replace(/[^가-힣]/g,''))));
 return {state:!held&&last&&last.sure&&allowed.includes(last.form)?'ok':'unclear',want:null,got:last?.form||'unclear',at:last?.at||''};
}
/** 대사의 최소 길이(음절) — 명세에 없으면 모범 대사의 절반(적어도 2). */
export function minSyllablesOf(spec){
 const own=syllables(spec?.line);
 return Number.isInteger(spec?.minSyllables)&&spec.minSyllables>0?spec.minSyllables:Math.max(2,Math.ceil(own/2));
}
// 숫자는 자모 한 글자라 「14퍼센트」 ↔ 「24퍼센트」 · 「300명」 ↔ 「200명」이 0.8을 넘어 같은 말로 잡혔다(drama-judge-7, 11-03 U14).
// 수사만 바꾼다. 단위와 뒤에 붙은 조사는 남겨 「삼십 명에서」와 「삼십 명으로」를 구별한다.
const sinoDigits='영일이삼사오육칠팔구';
const smallUnits={십:10,백:100,천:1000};
// 십진 소수에 자리 단위를 붙일 때 1.13만이 11299.999…로 굳는 일을 피한다.
const scaleBy=(value,unit)=>Number.isInteger(value)?value*unit:Number(value+'e'+Math.log10(unit));
function sinoNumber(word){
 if(word==='영'||word==='공')return 0;
 let total=0,group=0,digit=null,lastSmall=10000,lastLarge=Infinity;
 // 한글과 아라비아 숫자 모두 같은 자리 규칙으로 앞에서부터 누적한다.
 for(const token of word.match(/\d+(?:\.\d+)?|./gu)||[]){
  const n=/^\d/.test(token)?Number(token):sinoDigits.indexOf(token);
  if(n>=0){
   if(digit!==null)return null;
   digit=n;
  }else if(smallUnits[token]){
   const unit=smallUnits[token];
   if(unit>=lastSmall)return null;
   group+=scaleBy(digit??1,unit);
   lastSmall=unit;
   digit=null;
  }else if(token==='만'||token==='억'){
   const unit=token==='만'?10000:100000000;
   if(unit>=lastLarge)return null;
   const coefficient=lastSmall===10000?(digit??1):group+(digit??0);
   total+=scaleBy(coefficient,unit);
   group=0;digit=null;lastSmall=10000;lastLarge=unit;
  }else return null;
 }
 return total+group+(digit??0);
}
const nativeOnes={한:1,하나:1,두:2,둘:2,세:3,셋:3,네:4,넷:4,다섯:5,여섯:6,일곱:7,여덟:8,아홉:9};
const nativeTens={열:10,스물:20,스무:20,서른:30,마흔:40,쉰:50,예순:60,일흔:70,여든:80,아흔:90};
function koreanNumber(word){
 if(nativeOnes[word])return nativeOnes[word];
 for(const [stem,tens] of Object.entries(nativeTens)){
  if(word===stem)return tens;
  if(stem!=='스무'&&word.startsWith(stem)&&nativeOnes[word.slice(stem.length)])return tens+nativeOnes[word.slice(stem.length)];
 }
 return sinoNumber(word);
}
// 단위 다음은 어절 경계, 조사 또는 서술격이어야 한다. 「열 명단」「두 배추」의 앞쪽만 세지 않는다.
const counters='퍼\\s?센트|시간|개월|사람|가지|프로|차례|명|배|개|시|분|초|원|회|번|위|년|월|일|주|권|장|잔|대|팀|곳|마리|살|점|쪽|봉지|그릇|%';
const particle='(?:에서|이서|에게|한테|부터|까지|으로|이나|나|밖에|처럼|보다|마다|씩|쯤|당|만|뿐|께|로|과|와|하고|이랑|랑|에|엔|은|는|을|를|의|도|이|가)';
// 현재·과거 서술격에 공통으로 붙는 어미와 어간에 따라 달라지는 꼴을 나눈다.
// ‘명인데요’, ‘명이었는데요’, ‘아메리카노였고’의 끝까지 한 번에 읽는다.
const commonEnding='다|고|지만|지|죠|네|거든|더니|더라도|거나|다면|다는|다고';
const presentCopula='이?(?:'+commonEnding+'|라서|라고|라는|라면|니까|니|면|야|며|므로)|이어서|여서|인(?:데|가)?';
const pastCopula='(?:이었|였)(?:'+commonEnding+'|는데|어|어서|으면|으니(?:까)?|으며|으므로|던|습니다|습니까)';
const copula='(?:(?:'+presentCopula+'|'+pastCopula+')요?|입니다|입니까|이에요|예요|요)';
const nominalTail='들?'+particle+'{0,3}'+copula+'?';
const nounSuffix=nominalTail+'(?![\\p{L}\\p{N}])';
// 순서쌍의 ‘3개’는 ‘3개짜리로’의 값이고, ‘커피’는 ‘커피잔’의 값이 아니다.
const nounEnd='(?=(?:(?<=\\d(?:'+counters+'))짜리)?'+nounSuffix+')';
const nativeWords=Object.keys(nativeOnes).join('|');
// 「십만 삼천」「백 십」처럼 자리 단위 뒤에서 띄어 읽을 수도 있다.
const sinoLetters='[영공일이삼사오육칠팔구십백천만억]';
const sinoWords='(?:'+sinoLetters+'*[십백천만억]\\s+)*'+sinoLetters+'+';
const numeral='(?:'+Object.keys(nativeTens).join('|')+')(?:\\s*(?:'+nativeWords+'))?|'+nativeWords+'|'+sinoWords;
// ‘세 개짜리를’의 접미사는 수량 다음에 남겨 둔다. 일반 명사의 경계(nounEnd)와 구별한다.
const counterEnd='(?=(?:짜리)?'+nounSuffix+')';
const countedNumber=new RegExp('(?<![\\p{L}\\p{N}])('+numeral+')(\\s*)('+counters+')'+counterEnd,'gu');
const arabicNumber='\\d+(?:\\.\\d+)?';
const place='[십백천만억]';
const coefficient='(?:'+arabicNumber+'|[영공일이삼사오육칠팔구])';
const mixedNumber='(?:(?:'+coefficient+'\\s*)?'+place+'\\s*)+'+coefficient+'?';
const scaledDigits=new RegExp('(?<![\\p{L}\\p{N}.])('+mixedNumber+')\\s*('+counters+')'+counterEnd,'gu');
const spacedCounter=new RegExp('(\\d)\\s+('+counters+')'+counterEnd,'gu');
const halfHour=new RegExp('(\\d+)(시간|시)\\s*반'+nounEnd,'gu');
// 붙여 쓴 일반 명사와 지시어 ‘이’, ‘하다’의 관형형 ‘한’을 수량의 증거로 쓰지 않는다.
// ‘천 장·만 점·세 대’처럼 단위를 띄어 쓴 수량과 ‘삼 명·일 분’은 그대로 읽는다.
const lexicalCompounds=new Set(['한번','한일','공원','세대','세일','세월','만일','만점','천장']);
const demonstrativeUnits=new Set(['사람','분','일','시간','점','쪽','곳','번','잔','팀','봉지','그릇','차례']);
// ‘네 차례예요’는 차례의 주인을, ‘총 네 차례예요’는 횟수를 말한다.
const turnPredicate=new RegExp('^(?:'+copula+'|(?:가|는|에|에는|에도)?\\s*(?:왔|돌아왔|돌아옵|됐|되었)[가-힣]*)(?=[\\s.!?…，,]|$)|^[\\s.!?…，,]*$', 'u');
const countedTurns=/(?:^|\s)(?:총|모두|도합|합계|딱|정확히|무려|횟수[는가])\s*$/u;
// 기간 안에 일어나는 사건이 주어인 ‘이번 달 회의는 네 차례’도 횟수다.
const relativePeriod='(?:(?:이번|지난|다음|매|한)\\s*(?:달|주|학기|분기|해)|올해|작년|내년|매월|매주|매년)';
// 달력에 직접 적은 기간은 발화에 나온 값만 쓴다. 현재 날짜를 이용한 추측은 하지 않는다.
const namedMonth='(?:1[012]|0?[1-9]|십[일이]?|유|시|[일이삼사오육칠팔구])\\s*월';
const namedYear='(?:\\d{4}|[일이삼사오육칠팔구]?천[일이삼사오육칠팔구십백]*)\\s*년';
const numberedPeriod='(?:(?:제\\s*)?[1-4일이삼사]\\s*(?:분기|학기))';
const calendarPeriod='(?:'+relativePeriod+'|(?:'+namedYear+'\\s*)?'+namedMonth+'|'+namedYear+'|'+numberedPeriod+')';
const eventFrequency=new RegExp('(?:^|\\s)('+calendarPeriod+')(?:에는|에도|에|의)?\\s+(?:[가-힣]+\\s+)*[가-힣]+[은는이가]\\s*$','u');
const activityTotal=new RegExp('(?:^|[\\s.!…])('+calendarPeriod+'|같은\\s*(?:달|주|학기|분기|해))(?:에는|에도|에|의)?\\s+(?:전체|모든)\\s+([가-힣]+?)[은는이가을를]\\s+(?:(?:총|딱|단)\\s+)?(한|두|세|네|\\d+)\\s*(?:번|차례|회)(?:만?\\s+(?:합니다|해요|한다|있습니다|있어요)|\\s*뿐(?:입니다|이에요|이다))(?=[.!…]|$)','gu');
const mentionedPeriod=new RegExp('(?<![가-힣\\d])'+calendarPeriod+'(?=은|는|이|가|에|의|도|부터|까지|입니다|예요|인|[\\s.!?,…，]|$)','gu');
const periodAlias={올해:'이번해',작년:'지난해',내년:'다음해',매월:'매달',매년:'매해'};
function periodKey(text){
 // 띄어 쓴 '이 학기'는 가리키는 말이다. 명시한 번호 '2학기' 또는 '제2학기'와 구분한다.
 const demonstrative=/^이\s+(학기|분기)$/u.exec(text);
 if(demonstrative)return '이번'+demonstrative[1];
 const compact=text.replace(/\s+/gu,'').replace(/^제(?=[1-4일이삼사])/u,'');
 if(periodAlias[compact])return periodAlias[compact];
 return compact.replace(/([\d일이삼사오육칠팔구십백천유시]+)(년|월|분기|학기)/gu,(_,word,unit)=>{
  const n=word==='유'?6:word==='시'?10:koreanNumber(word);
  return (n??word)+(unit==='월'?'달':unit==='년'?'해':unit);
 });
}
const periodKind=key=>key.match(/(?:학기|분기|주|달|해)$/u)?.[0];
const periodCopula=new RegExp('^(?:'+copula+'|였던|이었던|이니)(?=[\\s.!?,…，]|$)','u');
// 정정한 등식에서는 철회한 기간을 먼저 지운다. 비교·일정 변경·부정문은 등식으로 만들지 않는다.
const deniedPeriod=new RegExp('(?<![가-힣\\d])(?:'+calendarPeriod+')(?:이|가|은|는|을|를)?\\s*(?:아니라|아니고|아닌|말고|대신(?:에)?)\\s*[,，]?\\s*(?='+calendarPeriod+')','gu');
function refersToPeriod(name,period,earlier){
 const target=periodKey(period),unit=periodKind(target);
 const same=name.startsWith('같은');
 if(same&&periodKey(name).slice(2)!==unit)return false;
 if(!same&&periodKey(name)===target)return true;
 // ‘한 달 동안’은 길이이고 ‘매달’은 반복 주기다. 한 시점을 다시 가리키지 않는다.
 const context=earlier.replace(deniedPeriod,'');
 const mentions=[...context.matchAll(mentionedPeriod)].filter(m=>{
  const key=periodKey(m[0]);
  return periodKind(key)===unit&&!/^(?:한|매)/u.test(key);
 });
 const names=new Map();
 // 「이번 달은 5월이고」처럼 두 표현을 같은 기간으로 명시했을 때만 연결한다.
 for(let i=1;i<mentions.length;i++){
  const prev=mentions[i-1],now=mentions[i];
  const between=context.slice(prev.index+prev[0].length,now.index).trim();
  const tail=context.slice(now.index+now[0].length);
  if(!(/^(?:은|는|이|가)$/u.test(between)&&periodCopula.test(tail)||between==='인'))continue;
  const a=periodKey(prev[0]),b=periodKey(now[0]);
  const explicitA=/^\d/u.test(a),explicitB=/^\d/u.test(b);
  if(explicitA!==explicitB)names.set(explicitA?b:a,explicitA?a:b);
 }
 const reference=same?(mentions.length?periodKey(mentions.at(-1)[0]):target):periodKey(name);
 return (names.get(reference)??reference)===(names.get(target)??target);
}
const turnHolder=/(?:^|\s)(?:[가-힣]*(?:순서|차례|당번|담당)|너|나|저|당신|우리|저희)[은는이가]\s*$/u;
const turnInSequence=/(?:^|\s)(?:첫(?:째|\s*번째)?|(?:두|세|네|\d+)\s*번째|마지막)\s+(?:[가-힣]+\s+)*[가-힣]+[은는이가]\s*$/u;
// 발화에서 문장 경계는 서술격 어미로 찾는다. STT는 마침표를 자주 생략한다.
const afterTurn=new RegExp('^'+copula+'[\\s.,!?…，]*','u');
const callForward=/^(?:[가-힣]+\s+)*(?:(?:나오|나서)(?:십시오|세요)|나와\s*주(?:십시오|세요))(?=[\s.!?…，,]|$)/u;
const requestActivity=/(?:^|\s)([가-힣]+?)(?:을|를)?\s*(?:해\s*주(?:세요|십시오)|하(?:세요|십시오))(?=[\s.!?…，,]|$)/u;
const assignedToListener=/^(?:(?:네|니)가|당신[이은]|여러분[이은])\s+(?:[가-힣]+\s+)*?([가-힣]+?)(?:을|를)?\s*하(?:시)?(?:면\s+(?:됩니다|돼요|된다)|(기로)\s+(?:했습니다|했어요|했다|하셨습니다))(?=[\s.!?…，,]|$)/u;
const scheduledEvent=/(?:^|\s)(?:[가-힣]*(?:회의|행사)|(?:잡힌|정해진|예정된|편성된|열리는|열릴)\s+[가-힣]+)[은는이가]\s*$/u;
const describesFrequency=prefix=>countedTurns.test(prefix)||(eventFrequency.test(prefix)&&!turnHolder.test(prefix));
// 서로 다른 네 요일에 한 번씩 한다는 일정은 네 차례의 구체적인 근거다.
const weeklySlots=/^((?:(?:[월화수목금토일]요일)(?:에는|에도|에|과|와|하고)?[\s,，]*)+)\s*(?:한|1)\s*(?:번|회|차례)씩\s+(?:해야|합니다|하기로|진행하|실시하)/u;
function turnReading(before,after){
 if(countedTurns.test(before))return 'count';
 const period=eventFrequency.exec(before)?.[1];
 if(!period||turnHolder.test(before))return 'owner';
 const next=after.replace(afterTurn,'').split(/[.!?…]/u,1)[0].replace(/[,，]+/gu,' ').trim();
 const topic=before.match(/([가-힣]+?)[은는이가]\s*$/u)?.[1];
 const scheduled=scheduledEvent.test(before);
 const days=weeklySlots.exec(next);
 if(days&&new Set(days[1].match(/[월화수목금토일]요일/gu)).size===4)return 'count';
 const sequence=turnInSequence.test(before);
 const assigned=assignedToListener.exec(next);
 if(topic&&assigned?.[1]===topic&&(!assigned[2]||sequence||/(?:^|\s)(?:먼저|첫\s*번째로)\s/u.test(next))){
  if(!scheduled||sequence)return 'owner';
  // 발표를 맡을 사람과 같은 기간의 전체 발표 횟수를 함께 확인한다. 다른 활동이나 다른 달의 수는 이 차례를 정하지 않는다.
  const totals=[...after.matchAll(activityTotal)].filter(m=>m[2]===topic&&
   refersToPeriod(m[1],period,after.slice(0,m.index)));
  if(totals.length&&totals.every(m=>koreanNumber(m[3])===1))return 'owner';
 }
 // 구체적으로 잡힌 여러 점검을 모두 하라는 지시는 첫 순번을 한 사람에게 주는 말과 다르다.
 if((!scheduled||sequence)&&(callForward.test(next)||topic&&requestActivity.exec(next)?.[1]===topic))return 'owner';
 if(scheduled||/(?:^|\s)일정(?:을|은|표)/u.test(next))return 'count';
 return 'open';
}
const possibleTurn=/(?<![가-힣])네\s*차례/gu;
function openTurn(line,mark){
 if(!line.includes('차례'))return line;
 return line.replace(possibleTurn,(word,at)=>{
  const after=line.slice(at+word.length);
  return turnPredicate.test(after)&&turnReading(line.slice(0,at),after)==='open'?mark:word;
 });
}
const meetingSuffix=new RegExp('^의'+particle+'{1,3}(?![가-힣])','u');
const againOnce=/(?<![가-힣])((?:또\s*)?다시)\s+한\s+번(?=만?요?(?![가-힣]))/g;
const repeatDecision=/(?<![가-힣])한\s+(?:번|차례)(?=(?:만(?:\s+더)?|\s+더)\s+(?:[가-힣]+(?:적으로|히|하게)\s+)*(?:확정|결정|정)(?:하|합|했|할|한다))/gu;
function writtenQuantity(expression,unit){
 // ‘만 20살·만 3년’의 만은 만 단위가 아니라 채운 나이·기간의 관형사다.
 const full=/^(?:살|세|년|개월|주|일|시간)$/.test(unit)&&expression.match(/^만\s+(\d+|[일이삼사오육칠팔구십]+)$/);
 const number=koreanNumber((full?full[1]:expression).replace(/\s+/g,''));
 return Number.isSafeInteger(number)?(full?'만 ':'')+number+unit:null;
}
function numberText(value){
 return String(value??'').normalize('NFC')
 .replace(againOnce,'$1 한번')
 .replace(repeatDecision,'한번')
 .replace(/(?<![가-힣])이\s+분(?=\s+동안(?:에는|은|만|에|도)?(?![가-힣]))/g,'2분')
 .replace(/(?<![\d,])\d{1,3}(?:,\d{3})+(?![\d,])/g,number=>number.replaceAll(',',''))
 .replace(scaledDigits,(raw,expression,unit)=>{
  if(!/\d/.test(expression))return raw; // 붙여 쓴 한글 동음 명사는 아래 countedNumber에서 가른다.
  return writtenQuantity(expression,unit)??raw;
 })
 .replace(countedNumber,(raw,word,space,unit,offset,line)=>{
  // ‘일시·이명’은 동음 명사다. 비율 단위는 붙여 쓴 ‘오퍼센트’도 뚜렷하다.
  const isPercent=/^(?:퍼\s?센트|프로|%)$/.test(unit);
  if(!space&&(lexicalCompounds.has(raw)||word.length===1&&sinoDigits.includes(word)&&!isPercent))return raw;
  // ‘행사를 한대요’와 달리 ‘택시 한대가·한대만’의 조사는 수량 뒤에 붙는다.
  if(raw==='한대'&&/^요?(?![가-힣])/.test(line.slice(offset+raw.length)))return raw;
  // '이 회의에서'는 이 모임에서라는 뜻이다. '두 회의 수업'처럼 횟수를 꾸미는 '의'와 구분한다.
  if(word==='이'&&unit==='회'&&meetingSuffix.test(line.slice(offset+raw.length)))return raw;
  if(word==='네'&&unit==='차례'&&turnPredicate.test(line.slice(offset+raw.length))){
   const before=line.slice(0,offset);
   if(turnReading(before,line.slice(offset+raw.length))!=='count')return raw;
  }
  if(word==='이'&&demonstrativeUnits.has(unit)||word==='한'&&unit==='일')return raw;
  return writtenQuantity(word,unit)??raw;
 }).replace(spacedCounter,'$1$2').replace(/(\d+)차례/gu,'$1번')
  .replace(/(\d+)회/gu,(word,count,at,line)=>turnPredicate.test(line.slice(at+word.length))&&describesFrequency(line.slice(0,at))?count+'번':word)
  .replace(halfHour,(_,hours,unit)=>hours+unit+'30분')
  .replace(/(\d+(?:시간|시))\s+(\d+분)/g,'$1$2')
  .replace(/(\d)\s*(퍼\s?센트|%|프로)/g,'$1퍼센트')
  .replace(/(?<![가-힣])절반(?:\s*\(\s*50퍼센트\s*\))?/g,'50퍼센트');
}
const explicitCounter=new RegExp('(?<![\\d.])\\d+(?:\\.\\d+)?(번|대)'+counterEnd,'gu');
// ‘20대 학생’은 연령대이고 ‘차량 20대’는 사물의 수량이다. 연령대만으로 ‘공연을 한대’를 1대로 해석하지 않는다.
const ageDescription=new RegExp('^(?:[\\s,，]*(초반|중반|후반)|[\\s,，]+(학생|청년|성인|남성|여성|남녀|직장인|사람|연령|나이)'+nounSuffix+')','u');
const vehicleParticle=new RegExp('(?<=[가-힣])'+particle+'{1,3}$','u');
const parallelCases=[/[을를]$/u,/[은는]$/u,/[이가]$/u];
const peopleCount=new RegExp('^\\s*'+arabicNumber+'(?:명|사람|분)'+counterEnd,'u');
function ageRole(tail,before,knownOwners){
 const age=tail.match(ageDescription);
 if(!age)return null;
 const human=age[2];
 const rest=tail.slice(age[0].length),comma=/^\s*[,，]/u.test(tail);
 // ‘학생 수송에’처럼 뒤의 목적을 꾸미는 명사구도 쉼표 앞의 차량에서 나이를 가져오지 않는다.
 if(human&&(peopleCount.test(rest)||comma&&/^\s+[가-힣]+(?:으로|로|에|을|를)(?=\s|$)/u.test(rest))){
  const head=before.match(/(?:^|[\s,，])([가-힣]+)\s*$/u)?.[1];
  const owner=head?.replace(vehicleParticle,'');
  // ‘버스를 20대, 학생을 30명’에서 학생은 뒤의 인원수와 결합한다.
  // ‘학교에서 20대 학생을 30명’의 장소나 ‘20대와 30대 학생’의 나열은 앞 대수의 주인이 아니다.
  const parallel=head&&(parallelCases.some(p=>p.test(head)&&p.test(age[0]))||
   comma&&(head===owner||/[을를은는이가]$/u.test(head)));
  if(owner&&owner!==human&&(parallel||knownOwners?.has(owner)))return null;
 }
 return age[1]||human;
}
const authoredOnce=/(?<![가-힣])(?:(?:딱|단|정확히|오직)\s+한\s*(?:번|차례)(?:만)?|한\s+(?:번|차례)만)(?![가-힣])/u;
// 서두에서 말하기 행위를 다시 소개하는 조건절은 본문의 출구 번호·나이·횟수와 별개다.
const restatingLead='^\\s*(?:(?:다시\\s*)?(?:한|1)\\s*번만?\\s+더|다시\\s*(?:한|1)\\s*번만?)\\s+';
const restating=new RegExp(restatingLead+'(?:말씀드리면|말하자면|설명드리면|설명하자면)(?=[\\s,，])','u');
const restatingCondition=new RegExp(restatingLead+'말하면(?=[\\s,，]|$)','u');
const speechCondition=/(?<![가-힣\d])(?:한|두|세|네|\d+)\s*(?:번|차례|회)만?(?:\s+더)?\s+말하면(?=[\s,，]|$)/u;
const explicitSpeechCount=line=>speechCondition.test(line)&&!restatingCondition.test(line);
const bareVehicle=/(?<![가-힣\d])한대(?=[\s,.!?…，]|$)/gu;
const quantityWithUnit=new RegExp('(?<![\\d.])'+arabicNumber+'('+counters+')'+counterEnd,'gu');
const vehicleClause=/[.!?…]|[가-힣]+(?:했고|했으며|했지만|하며|하고서)\s+/u;
const roleWords=s=>(s.match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>!slotSuffix.test(w)).map(w=>w.replace(vehicleParticle,''));
// 시각·지점·승강장의 위치 표지는 독립 수량을 하나 더 세어도 같은 행을 가리킨다.
const rowLocation=/(?<![\p{L}\p{N}])(?:([\p{L}\p{N}]+?)(?:에(?:서)?(?:는|도|만)?|마다|별로)|(\d+(?:시(?:\d+분)?|번))(?=\s+\p{L}))(?![\p{L}\p{N}])/gu;
function vehicleMentions(line,listen,knownOwners){
 const text=numberText(line);
 const quantities=[...text.matchAll(quantityWithUnit)].map((m,i)=>({at:m.index,word:m[0],unit:m[1],i}));
 const amounts=quantities.filter(item=>item.unit==='대');
 const frames=[...text.matchAll(rowLocation)].map(m=>{
  const qualifier=text.slice(0,m.index).match(/(?:^|\s)(\d+[가-힣]*|오전|오후|아침|저녁|새벽|밤|낮)\s+$/u)?.[1];
  const label=m[1]??m[2];
  return {end:m.index+m[0].length,words:qualifier?[qualifier,label]:[label]};
 });
 // ‘20대와 30대 학생’은 뒤의 사람 명사를 함께 꾸민다. 연령대 목록을 차량 대수의 자리로 쓰지 않는다.
 for(let i=amounts.length-1;i>=0;i--){
  const item=amounts[i],end=item.at+item.word.length,next=amounts[i+1];
  item.age=/^\d+0대$/u.test(item.word)&&(ageRole(text.slice(end),text.slice(0,item.at),knownOwners)||
   next?.age&&/^\s*(?:와|과|하고|및|또는|[,，])\s*$/u.test(text.slice(end,next.at)));
 }
 // 대수가 확실한 두 자리 사이의 ‘한대’는 아직 수량이 아니다. 행 이름과 확실한 대수의 연결을 끊지 않는다.
 function mention(at,word,bare,previous,next){
  const end=at+word.length;
  let before=text.slice(previous,at).split(vehicleClause).at(-1);
  const following=text.slice(end,next).split(vehicleClause)[0];
  const rightPhrase=following.split(/[,，]/u)[0];
  const leftPhrase=before.split(/[,，]/u).at(-1);
  const roleAfter=/^(?:은|는|이|가|의)(?=\s)/u.test(following)||!roleWords(leftPhrase).length&&/(?:^|\s)[가-힣]+(?:으로|로|에서|에)(?=\s|$)/u.test(rightPhrase);
  // ‘두 대는 아침 셔틀버스로, 세 대는 저녁 셔틀버스로’에서는 뒤에 붙은 대상이 각 수의 역할이다.
  if(roleAfter)before=leftPhrase;
  const left=roleWords(before),right=roleAfter||!left.length?roleWords(rightPhrase):[];
  const words=new Set([...left,...right]);
  const frame=frames.findLast(f=>f.end<=at);
  if(frame&&!vehicleClause.test(text.slice(frame.end,at))&&!amounts.some(v=>!v.age&&v.at>=frame.end&&v.at<at)){
   for(const label of frame.words)words.add(label);
  }
  return {at,amount:bare===undefined?word:'1대',bare,nearest:left.at(-1),words,person:ageRole(text.slice(end),text.slice(0,at),knownOwners)};
 }
 const endOf=i=>i<0?0:quantities[i].at+quantities[i].word.length;
 const heard=amounts.flatMap(({at,word,age,i})=>age?[]:[mention(at,word,undefined,endOf(i-1),quantities[i+1]?.at)]);
 if(listen){
  let i=0,number=0;
  for(const m of text.matchAll(bareVehicle)){
   while(i<quantities.length&&quantities[i].at<m.index)i++;
   heard.push(mention(m.index,m[0],number++,endOf(i-1),quantities[i]?.at));
  }
 }
 return heard.sort((a,b)=>a.at-b.at);
}
// 같은 숫자가 두 번 나오는 모범에서는 앞서 말한 수를 다른 자리에 또 쓸 수 없다.
// 다른 자리의 이름이 들리면 어절 순서를 바꿔도 그 이름끼리 연결하고, 겹치는 이름은 약한 근거로 쓴다.
function repeatedVehicleEvidence(models,transcript){
 if(!models.every(s=>typeof s==='string'&&s.indexOf('대')!==s.lastIndexOf('대')))return null;
 const options=models.map(l=>vehicleMentions(l,false));
 if(options.some(slots=>slots.length<2))return null;
 const owners=new Set(options.flatMap(slots=>slots.map(slot=>slot.nearest).filter(Boolean)));
 const heard=vehicleMentions(transcript,true,owners);
 let best;
 for(const slots of options){
  const frequency=new Map();
  for(const slot of slots)for(const word of slot.words)frequency.set(word,(frequency.get(word)||0)+1);
  const candidates=[];
  for(const [i,slot] of slots.entries())for(const [j,actual] of heard.entries()){
   const person=slot.person&&slot.person===actual.person;
   let score=person?1:0;
   let named=false,ownsName=false;
   for(const term of actual.words){
    if(frequency.get(term)===1){named=true;if(slot.words.has(term))ownsName=true;}
    if(slot.words.has(term))score+=1/frequency.get(term);
   }
   if(named&&!ownsName)continue;
   if(actual.bare!==undefined&&!person&&!slot.words.has(actual.nearest)&&slot.words.size)continue;
   candidates.push({i,j,score,ownsName,explicit:actual.bare===undefined,equal:actual.amount===slot.amount});
  }
  candidates.sort((a,b)=>Number(b.explicit)-Number(a.explicit)||b.score-a.score||Number(b.equal)-Number(a.equal)||Math.abs(a.i-a.j)-Math.abs(b.i-b.j));
  const matched=new Set(),used=new Set(),bare=new Set(),unlabelledValues=new Set();
  let wrong=false;
  for(const {i,j,ownsName} of candidates){
   if(matched.has(i)||used.has(j))continue;
   matched.add(i);used.add(j);
   if(heard[j].bare!==undefined)bare.add(heard[j].bare);
   if(!ownsName&&[...slots[i].words].some(word=>frequency.get(word)===1))unlabelledValues.add(slots[i].amount);
   if(slots[i].amount!==heard[j].amount)wrong=true;
  }
  // 서로 다른 두 값을 가를 행 이름이 전부 빠졌다면, 정답과 같은 수를 골라 붙인 것만으로 확신할 수 없다.
  const missing=matched.size<slots.length||unlabelledValues.size>1,rank=wrong?2:missing?1:0;
  if(!best||rank<best.rank)best={wrong,missing,bare,rank};
  if(!rank)break;
 }
 return best;
}
// 「가야 하나요 · 어떻게 하나요 · 어디서 하나요 · 공부를 하나요」의 「하나요」는 「하다」에 물음 끝 「-나요」가 붙은 꼴이지 수 「하나」가 아니다 — 어디서도 수로 읽지 않고(predicateAmount), 빼지도 않는다(핵심 말 맞추기에 남긴다).
const ASKING_HANAYO='(?!(?<=(?:야|어떻게|언제|왜|뭐|뭘|어디서|어디에서|[을를])\\s+)하나요(?![\\p{L}\\p{N}]))';
// 질문 · 부탁을 꺼내는 말(「한 가지만 여쭤볼게요 · 하나 물어봐도 돼요 · 한 가지 부탁이 있어요 · 한 번만 알려 주세요 · 한 번만 더 말씀해 주세요」)의 「한 가지 · 하나 · 한 번」은 수가 아니다.
// 대사 · 허용 변형 · 핵심 말에 「한 번 · 한 가지 · 하나」가 없으면 대사가 다른 수를 말해도 뺀다(12-05 GPT 3회차 GA5: 5화 「한 가지만 여쭤볼게요. 저녁 일곱 시 공연 표 맞죠?」).
// 일의 횟수를 말하는 「수업에 한 번만 빠졌습니다 · 한 번 물어봤어요」는 빼지 않고 수로 견준다(GA4) — 노트는 없고 확실한 통과에서만 빠진다.
const ASKING_ONE=/(?<![가-힣])(?:(?:한\s*가지|하나)만?(?:\s*더)?\s*(?=여쭤|여쭈|여쭙|물어|묻|질문|부탁)|한\s+번만?(?:\s*더)?\s*(?=(?:여쭤|여쭈|물어)(?:봐도|볼게|볼까|봐야|보고\s*싶|보겠|보려)|여쭙겠|(?:[가-힣]+\s+)?[가-힣]+?\s*주(?:세요|시겠|실래|실\s*수|십시오|시면)))/gu;
// 수를 말하지 않는 줄에서는 띄어 받아 적은 물음 끝 「과제를 어디에 제출 하나요?」를 앞말에 붙여 「제출하나요」로 읽는다 — 수 「하나」로 세지 않고,
// 핵심 말 맞추기에는 그대로 남긴다(GPT 3회차 GA7). 「정답은 하나요」처럼 조사 뒤에 오면 붙이지 않고 수로 둔다.
const SPACED_HANAYO=new RegExp('(?<=[가-힣])(?<![은는이가도])\\s+(?='+ASKING_HANAYO+'하나요(?![\\p{L}\\p{N}]))','gu');
const ONE_WORD=new RegExp('(?<![가-힣])(?:한\\s*(?:번|가지|차례)|'+ASKING_HANAYO+'하나)','u');
// 대사가 1을 말하면(「한 번 물어봤어요 · 버튼을 다시 1번 눌러 주세요」) 들은 말의 머리말도 빼지 않고 견준다.
const saysOne=spec=>specTerms(spec).some(term=>ONE_WORD.test(term)||/(?<![\d.])1(?![\d.])/.test(numberText(term)));
const specTerms=spec=>[spec.line,...(spec.variants||[]),...(spec.keys||[]).flatMap(key=>[key.word,...(key.alts||[])]),...(Array.isArray(spec.orderedPairs)?spec.orderedPairs.flat(2):[])].map(term=>String(term??''));
const saysNumber=spec=>specTerms(spec).some(term=>/\d/.test(numberText(term))||ONE_WORD.test(term)||term.search(predicateAmount)!==-1);
function withoutIdleOne(spec,transcript){
 const withoutPreface=transcript.replace(ASKING_ONE,'');
 const cut=withoutPreface!==transcript&&!saysOne(spec)?withoutPreface:transcript;
 const joined=cut.replace(SPACED_HANAYO,'');
 return joined!==cut&&!saysNumber(spec)?joined:cut;
}
function numberReader(spec,transcript=''){
 let units,onlyOnce,ageFollowers,counts;
 const models=[spec.line,...(spec.variants||[])];
 const vehicles=transcript&&repeatedVehicleEvidence(models,transcript);
 const hasOpen=line=>typeof line==='string'&&line.includes('차례')&&openTurn(line,'')!==line;
 // 같은 발화에 명시적으로 허용한 대체 모범이 있다면 모호한 다른 모범이 그 답을 무효화하지 않는다.
 const ambiguousTurn=hasOpen(transcript)||models.every(hasOpen);
 const spelledFour=ambiguousTurn&&[...models,transcript].some(line=>/(?<![\d가-힣])(?:4\s*(?:회|차례|번)|네\s*번)(?!째)/u.test(line));
 // 한 답 안에서 같은 모범과 핵심 말이 여러 검사에 쓰인다. 다음 학생의 답과는 공유하지 않는다.
 const readings=new Map();
 function interpret(source){
  if(spelledFour)source=openTurn(source,'4차례');
  const condition=source.match(restatingCondition)?.[0];
  // 모범과 전사 중 실제 발화 횟수 조건이 있으면 보존한다. 공통 재진술의 1번은 출구 번호로 쓸 수 없다.
  const preface=source.match(restating)?.[0]||(condition&&!models.some(explicitSpeechCount)&&!explicitSpeechCount(transcript)?condition:'');
  if(!preface&&!/한\s*(?:번|차례)|한대/.test(source))return numberText(source);
  // 모범·키·순서쌍에서 단위가 분명할 때만 붙여 쓴 받아쓰기를 수량으로 읽는다.
  if(!units){
   const terms=(spec.keys||[]).flatMap(key=>[key.word,...(key.alts||[])]);
   const pairs=Array.isArray(spec.orderedPairs)?spec.orderedPairs.flat(2):[];
   units=new Set();
   ageFollowers=new Map();
   counts=new Set();
   for(const term of [...models,...terms,...pairs]){
    if(authoredOnce.test(term)||speechCondition.test(term))units.add('번');
    // 모범까지 ‘한대’로 붙어 있으면 같은 문장의 명시적 ‘한 대/1대’ 표기도 수량 독해를 뒷받침한다.
    if(typeof term==='string'&&term.includes('한대')&&/(?:한\s+대|1\s*대)/u.test(transcript)&&
     term.replace(/한대/gu,'1대')===transcript.replace(/(?:한\s+대|1\s*대)/gu,'1대'))counts.add('1대');
    const text=numberText(term);
    for(const match of text.matchAll(explicitCounter)){
     const age=/^\d+0대$/u.test(match[0])&&ageRole(text.slice(match.index+match[0].length),text.slice(0,match.index));
     if(age){
      // ‘20대 학생들에게’를 ‘한대 학생들에게’로 바꾸면 대수와 연령대 어느 쪽으로도 값이 맞지 않는다.
      if(!ageFollowers.has(age))ageFollowers.set(age,new Set());
      ageFollowers.get(age).add(match[0]+' '+age);
      continue;
     }
     if(match[1]==='대')counts.add(match[0]);else units.add(match[1]);
    }
   }
   onlyOnce=models.every(line=>/(?<![가-힣\d])(?:한|1)\s*(?:번|차례)만/.test(line));
  }
  let interpreted=source.slice(preface.length);
  if(units.has('번')){
   // ‘한 번만’이 조건이면 ‘다시 한번 해 보세요’의 관용 부사가 횟수 증거가 될 수 없다.
   interpreted=interpreted.replace(/(?<![가-힣])한\s*(?:번|차례)(만?)(?=요?(?![가-힣]))/g,
    (word,only)=>onlyOnce&&!only&&word==='한번'?word:'1번'+only);
  }
  // 모범에 대수가 없으면 차량명 뒤에서도 ‘셔틀버스 한대 그래서’라는 인용이 가능하다.
  if(vehicles&&source===transcript&&interpreted.includes('한대')){
   let index=0;
   interpreted=interpreted.replace(bareVehicle,word=>vehicles.bare.has(index++)?'1대':word);
  }else if(interpreted.includes('한대')&&(counts.size||ageFollowers.size)){
   // 이미 ‘20대 학생이’라고 했다면 뒤의 ‘공연을 한대 학생이…’는 같은 수의 다른 표기가 아니다.
   const filled=new Set(),spoken=numberText(interpreted);
   for(const match of spoken.matchAll(explicitCounter)){
    if(match[1]!=='대')continue;
    const age=/^\d+0대$/u.test(match[0])&&ageRole(spoken.slice(match.index+match[0].length),spoken.slice(0,match.index));
    filled.add(age?match[0]+' '+age:match[0]);
   }
   const needsCount=[...counts].some(count=>!filled.has(count));
   interpreted=interpreted.replace(/(?<![가-힣])한대(?=\s+[가-힣])/g,(word,at,line)=>{
    const follower=ageRole(line.slice(at+word.length),line.slice(0,at));
    const possible=ageFollowers.get(follower);
    return needsCount||possible&&[...possible].some(age=>!filled.has(age))?'1대':word;
   });
  }
  return numberText(preface.replace(/(?:한|1)\s*번/u,'한번')+interpreted);
 }
 const reader=value=>{
  const source=String(value??'');
  let result=readings.get(source);
  if(result===undefined){
   result=interpret(source);
   readings.set(source,result);
  }
  return result;
 };
 reader.ambiguousTurn=ambiguousTurn;
 reader.vehicles=vehicles;
 return reader;
}
const digitsOf=value=>String(value??'').match(/\d+(?:\.\d+)?/g)||[];
// 같은 답을 여러 핵심 말과 대조할 때 전사의 자모와 숫자는 한 번만 읽는다.
function phraseMatcher(heard,read){
 const letters=jamo(heard),digits=new Set(digitsOf(heard)),scores=new Map();
 const score=word=>{
  if(!scores.has(word))scores.set(word,findJamo(jamo(word),letters));
  return scores.get(word);
 };
 const said=word=>{
  const normalized=read(word);
  return digitsOf(normalized).every(d=>digits.has(d))&&score(normalized)>=HIT;
 };
 return {said,score};
}
const said=(word,heard,read)=>phraseMatcher(heard,read).said(word);
// 숫자는 「숫자+붙은 꼬리」 덩이로 견준다(Fable 설계 검토 A′, experiences/drama/review/설계검토_숫자판정_20261103.md). 숫자의 역할은 바로 붙은 꼬리가 든다 —
// 「30명에서 · 110명으로 · 110명이나 · 80명」. 퍼센트 꼴 셋은 하나로, 숫자와 꼬리 사이 띄움은 붙이고, 격조사 · 서술 끝만 뗀다(뜻을 바꾸는 꼬리 에서 · 으로 · 이나 · 부터 · 까지 · 쯤은 남긴다).
// 그래서 변형에 숫자를 넣을 때는 역할 조사가 붙은 꼴을 우선한다 — 맨 숫자(「110명이에요」) 변형 하나가 그 숫자의 틀린 자리(「110명 더 많아요」)를 모두 연다.
// 모음으로 끝나는 단위(시 · 위 · 퍼센트) 뒤의 서술격 끝(라서 · 니까 · 고 · 면)과 겹조사(에는 · 에도)도 뗀다(아르곤 drama-judge-7d).
// 번호·단위·조사 뒤의 서술격을 떼되 ‘12시까지’의 ‘까지’는 숫자의 역할로 남긴다.
const STRIP=new RegExp('(?<=\\d|'+counters+'|층|호|세|'+particle+')'+copula+'$|(?:에는|에도|이|가|은|는|을|를|의|도|한테|에게|께|에)$');
const slotSuffix=new RegExp('^(?:짜리)?'+nominalTail+'$');
const countedTurnPredicate=new RegExp('\\d+번(?='+copula+'(?=[\\s.!?…，,]|$))','u');
const ownedTurnPredicate=new RegExp('(?:^|\\s)(?:네|니|너의|내|나의|제|저의|당신(?:의)?)\\s+차례(?='+copula+'(?=[\\s.!?…，,]|$))','u');
// 같은 단위를 쓰더라도 '오전 학생'과 '오후 학생'은 서로 다른 수량의 대상이다.
// 숫자 앞뒤의 구에서 모범의 대상을 식별할 수 있을 때만 그 대상의 수를 대조한다.
// 점수·가격·인원처럼 대상에 붙는 단위다. 연령대·차량, 순번과 횟수는 각각 문맥 판정이 있다.
const objectCounters=new Set(['명','사람','개','잔','권','장','팀','곳','마리','봉지','그릇','가지','원','점','쪽','시간','분','초','퍼센트','배']);
const labelParticle=/(?:에서는|에서도|에게는|한테는|에는|에도|에선|에서|으로는|으로|에게|한테|은|는|을|를|이|가|에|엔|도|로)$/u;
const countClause=/[,.!?…，]|[가-힣]+(?:했고|했으며|했지만|하고서|였고|왔고|었고|았고)(?=\s|$)/u;
const modelOwnerTail='으로|로|에서|에|입니다|입니까|이에요|예요|이다|이고|이며|이지만|이었(?:습니다|어요|다)|였(?:습니다|어요|다)';
const namedAfterCount=new RegExp('^(?:은|는|이|가)\\s+(?<owner>[\\p{L}\\p{N}]+?(?:\\s+[\\p{L}\\p{N}]+?)*?)(?:'+modelOwnerTail+')(?=[\\s.,，!?…]|$)','u');
const countListEnd=/^(?:에서|부터|까지|보다|당|짜리|만큼)|^\s+(?:더|덜|늘|줄|많|적|증가|감소|차이)/u;
// '커피와 차를 각각 두 잔, 세 잔'은 명사 목록과 바로 뒤의 수량 목록을 같은 위치끼리 짝짓는다.
const ownerListSeparator=/(?<=[\p{L}\p{N}])(?:이랑|하고|와|과|랑)\s+|\s*[,，]\s*|\s+및\s+/u;
const amountListSeparator=/^(?:씩)?(?:\s*[,，]\s*|(?:과|와|하고|이랑|랑)\s+|\s+및\s+|\s+)$/u;
// 하나의 숫자가 문법상 병렬 품목 전부에 적용되는지 확인한다. '두 잔, 세 잔'은 기존의 위치별 짝이다.
const recipientListEnd=/(?:에게|한테|께|마다|별로)(?:는|만|도)?$/u;
// '형이랑'을 '형+이랑'과 '형이+랑' 두 가지로 읽으면 단어마다 계산이 두 배가 된다. '랑' 앞의 '이'는 앞 글자에 포함되므로 '랑'만 본다.
// 낱말 중간에서는 시작하지 않는다.
const sharedList=/(?<![\p{L}\p{N}])([\p{L}\p{N}]+(?:(?:와|과|랑|하고)\s+[\p{L}\p{N}]+|\s+및\s+[\p{L}\p{N}]+)+)\s+(?:각각|각)\s*$/u;
function sharedAmounts(line,hits){
 const shared=new Map();
 if(!line.includes('각'))return shared;
 for(const [i,hit] of hits.entries()){
  if(!itemCounters.has(hit[1]))continue;
  const next=hits[i+1],end=hit.index+hit[0].length;
  if(next&&amountListSeparator.test(line.slice(end,next.index)))continue;
  const previous=hits[i-1],from=previous?previous.index+previous[0].length:0;
  const list=sharedList.exec(line.slice(from,hit.index))?.[1];
  if(list)shared.set(hit.index,list.split(ownerListSeparator).map(word=>word.replace(/(?<=[\p{L}\p{N}])[을를은는]$/u,'')));
 }
 return shared;
}
// '커피와 차는 각각 두 잔씩'에서 씩은 각 품목에 같은 수가 적용된다는 뜻이다.
// 수령인 목록인 '민수와 지수에게 각각'과 별도로 명시한 '한 명당'은 배분 근거로 남긴다.
function itemReadings(line){
 let items=line,allocated=line,group=false;
 if(!line.includes('각'))return {items,allocated,group};
 const hits=[...line.matchAll(quantityWithUnit)],shared=sharedAmounts(line,hits);
 for(const hit of hits.reverse()){
  const end=hit.index+hit[0].length,names=shared.get(hit.index);
  if(!names||recipientListEnd.test(names.at(-1)))continue;
  const before=line.slice(0,hit.index),start=sharedList.exec(before).index;
  const prefix=before.slice(0,start).split(countClause).at(-1).split(speechBoundary).at(-1).trimEnd();
  const recipient=[...(prefix+' ').matchAll(recipientDative)].at(-1);
  const lead=recipient&&prefix.slice(0,recipient.index).trimEnd();
  const individual=recipient&&(/(?:^|\s)(?:각|각각의|매)$/u.test(lead)||/^(?:개개인|각자)$/u.test(recipient[1]));
  const each=line.startsWith('씩',end);
  if(individual){
   // 각 학생에게 준다고 밝혔으면 공통 수량에 '씩'을 다시 붙이지 않아도 학생 한 명의 몫이다.
   if(!each){items=items.slice(0,end)+'씩'+items.slice(end);allocated=allocated.slice(0,end)+'씩'+allocated.slice(end);}
  }else if(each){
   items=items.slice(0,end)+items.slice(end+1);
   const counted=prefix.match(/(?:^|\s)(\d+)\s*(?:명|분|사람|팀|학급|반|조)(?:에게|한테|께)(?:는|만|도)?(?=\s|$)/u);
   const determiner=lead?.split(/\s+/u).at(-1);
   // '학생 세 명에게', '세 학생에게', '학생들에게'는 여럿의 몫과 전체 몫을 구별해야 한다.
   if(counted?Number(counted[1])>1:recipient&&(/들(?:에게|한테|께)/u.test(recipient[0])||collectiveRecipient.test(recipient[1])||/^(?:여러|모든)$/u.test(determiner)||koreanNumber(determiner)>1))group=true;
   if(!recipient&&!counted)allocated=allocated.slice(0,end)+allocated.slice(end+1);
  }
 }
 return {items,allocated,group};
}
function respectiveOwners(line,hits){
 const owners=new Map();
 if(!line.includes('각각'))return owners;
 for(const [i,hit] of hits.entries()){
  const before=line.slice(i?hits[i-1].index+hits[i-1][0].length:0,hit.index);
  const phrase=before.split(/[.!?…]/u).at(-1).trimEnd();
  if(!/\s각각$/u.test(phrase))continue;
  const names=phrase.slice(0,-2).trim().split(ownerListSeparator).map(name=>name.trim());
  if(names.length<2||names.some(name=>!name)||i+names.length>hits.length)continue;
  const counts=hits.slice(i,i+names.length);
  if(!counts.slice(1).every((next,j)=>amountListSeparator.test(line.slice(counts[j].index+counts[j][0].length,next.index))))continue;
  for(const [j,name] of names.entries())owners.set(counts[j].index,name);
 }
 return owners;
}
// '오전에는 20명, 오후에는 30명이 목표입니다'에서는 문장 끝 술어가 나열 전체를 설명한다.
// 반대로 '두 잔은 커피입니다. 세 잔은 차입니다'는 두 수의 대상을 각각 밝힌다.
const joinedCountRow=/^(?:씩)?(?:만|은|는|이|가|을|를|도)?(?:\s*[,，]\s*|(?:와|과|하고|및)\s+|\s+(?=[\p{L}\p{N}]+(?:에는|에서는|엔|은|는)\s))[^,.!?…，]*$/u;
// 배분 표지는 수량의 분모를 지정한다. '각 학급은 각자'에서는 '학급'이 분모로 남는다.
const allocationHead=/(?<![\p{L}\p{N}.])(?:(?<count>\d+(?:\.\d+)?)\s*(?<unit>명|사람|인|팀|학급|반|조)당|(?<member>[\p{L}]+?)마다|(?<each>각자|각각)(?:에게|한테)?)(?=[\s,，]|$)/gu;
function receiverWord(line,at,count,settings){
 // '참가자는 모두 각자'에서 모두·다는 수령인을 가리키는 명사가 아니다.
 const prefix=line.slice(0,at).split(speechBoundary).at(-1).trimEnd();
 // 방식 부사구가 길어도 앞에서 직접 밝힌 '참가자는'이 각자의 수령인이다.
 const topic=!count&&prefix.match(/^(.*[가-힣][은는])\s+[^,.!?…，]+\s없이$/u)?.[1];
 const before=topic||prefix.replace(/(?:^|\s)(?:(?:모두|전부|다|함께|같이|[가-힣]+(?:\s*없이|하게|히))(?:\s+|$))+$/u,'').trimEnd()
  ||(/(?:^|\s)(?:모두|전부|다|예외\s*없이)(?:\s|$)/u.test(prefix)?'모두':'');
 const last=before.match(/(?:^|\s)([\p{L}]+)$/u)?.[1];
 // '어린이 한 명당'에서 수식 명사의 '이'는 주격 조사가 아니다.
 const name=last?.replace(count?/(?:들)?(?:에게는|한테는|에게|한테|께|은|는)$|들$/u:/(?:들)?(?:에게는|한테는|께서는|에게|한테|께서|께|은|는|이|가)$|들$/u,'');
 return last?qualifiedRecipient(name,before.slice(0,-last.length).trimEnd(),settings):name;
}
const distributedNext=/^(?:씩)?(?:을|를|은|는|이|가|도)?\s*(?:[,，]|(?:와|과|하고|이랑|랑|및)\s+)\s*/u;
// 동반을 나타내는 부사 함께에는 여격 조사가 붙어 있지 않다.
const recipientDative=/(?:^|\s)(?!함께(?:는|도|만)?(?=\s))([\p{L}]+?)(?:들)?(?:에게|한테|께)(?:는|도|만)?(?=\s)/gu;
const collectiveRecipient=/^(?:개개인|모두|전원|여러분)$/u;
// '수강생마다', '학생에게', '회원 한 명당'처럼 실제로 수령인을 밝힌 명사는 다른 구절에서도 집단 이름이 될 수 있다.
// 받는 사람 앞뒤에서 같은 시간·방식어가 이동했는지, 같은 품목에 연결된 두 구절에서 확인한다.
const countSetting=/^(?:([^,.!?，…\d]+?)\s+)?([가-힣]+)\s+(?=\d)/u;
function distributionManner(phrase){
 const words=phrase.split(/\s+/u),last=words.pop();
 // 수령인·품목이 같은 두 구절에서 이동을 대조할 시간/장소 표현이다. '입구 앞에서 온'은 여기에 해당하지 않는다.
 if(words.length&&/^[가-힣]+(?:에서|에)(?:는|도|만)?$/u.test(last))return true;
 if(words.length&&words.every(w=>timeAdjunct.test(w)||recipientContext.test(w)||w==='지난'||w==='매')&&/^(?:년|달|월|주|학기|분기|요일|날|오전|오후|새벽|아침|점심|저녁|밤)(?:에|마다|부터|까지|에는)?$/u.test(last))return true;
 return (words.length===0||words.every(w=>timeAdjunct.test(w)||recipientContext.test(w)||/^(?:아주|좀|더|조금|훨씬|[가-힣]+보다)$/u.test(w)))
  &&(last.match(eventAdverb)?.[0]===last||/^(?:일찍|빨리|늦게|천천히|곧|자주|벌써|이미|얼른|한꺼번에|따로|고루|골고루)$/u.test(last)||/(?:히|하게|도록|대로|으로|마다|에서|에)$/u.test(last));
}
function recipientEvidence(lines){
 const roles=new Set(),collectives=new Map(),settings=new Map(),postposed=new Map(),preposed=[],collectiveContexts=new Set(),namedContexts=new Set();
 for(const line of new Set(lines)){
  for(const hit of line.matchAll(recipientDative)){
   let name=hit[1].replace(/들$/u,''),before=line.slice(0,hit.index).split(countClause).at(-1).trim();
   if(collectiveRecipient.test(name)){
    const member=before.match(/(?:^|\s)([가-힣]+)$/u)?.[1];
    if(member){
     const previous=collectives.get(member);
     if(previous&&previous!==line)roles.add(member);
     collectives.set(member,line);
     if(!distributionManner(before)&&!allocationAdjunct(before)&&!issuerSubject(member)){
      name=member;
      before=before.slice(0,-member.length).trimEnd();
     }
    }
   }else roles.add(name);
   const counted=countSetting.exec(line.slice(hit.index+hit[0].length).trimStart());
   if(!counted)continue;
   const [,setting,item]=counted,key=name+' '+item;
   if(setting){
    if(!distributionManner(setting)&&!allocationAdjunct(setting))continue;
    if(!postposed.has(key))postposed.set(key,new Set());
    postposed.get(key).add(setting);
   }else if(before){
    const context=item+' '+before;
    if(distributionManner(before))(collectiveRecipient.test(name)?collectiveContexts:namedContexts).add(context);
    preposed.push({name,key,before,context});
   }
  }
  for(const head of line.matchAll(allocationHead)){
   const name=head.groups.member||receiverWord(line,head.index,head.groups.count);
   if(name&&!collectiveRecipient.test(name))roles.add(name.split(' ').at(-1));
  }
 }
 for(const {name,key,before,context} of preposed){
  const phrases=postposed.get(key)||[];
  // 같은 품목 앞의 같은 시점·방식을 밝히고 '학생'만 '모두'로 바꾼 답도 양쪽의 문맥을 쓴다.
  if(collectiveContexts.has(context)&&namedContexts.has(context)){
   if(!settings.has(name))settings.set(name,new Set());
   settings.get(name).add(before);
  }
  for(const phrase of phrases){
   if(before!==phrase&&!before.endsWith(' '+phrase))continue;
   if(!settings.has(name))settings.set(name,new Set());
   settings.get(name).add(phrase);
  }
 }
 return {roles,settings};
}
function lastDative(phrase,{roles,settings}){
 const dative=[...phrase.matchAll(recipientDative)].at(-1);
 if(!dative)return undefined;
 const at=dative.index,end=at+dative[0].length,word=dative[1],exclusive=dative[0].endsWith('만');
 const before=phrase.slice(0,at).split(countClause).at(-1).trim();
 if(collectiveRecipient.test(word)){
  const member=before.match(/(?:^|\s)([가-힣]+)$/u)?.[1]||'';
  const noun=member.replace(/(?:들)?(?:은|는)$|들$/u,'');
  const prefix=before.slice(0,before.length-member.length).trim();
  const named=noun&&qualifiedRecipient(noun,prefix,settings);
  const context=!member||issuerSubject(member)||settings.get(word)?.has(before)||allocationAdjunct(before)||recipientContext.test(member)||timeAdjunct.test(member)||/(?:없이|대로|순으로|하게|히|에게|한테)$/u.test(member);
  const role=!context&&!!named&&(roles.has(noun)||personalRole.test(noun)||groupUnits.has(noun));
  // 전체 집단 앞의 말이 시간이나 장소라면 배분의 기준은 '모두'다. 실제 역할인지 알 수 없으면 보류한다.
  return {name:role?named:word==='개개인'?'사람':word==='여러분'?'여러분':'모두',unit:word==='개개인'||!role?'명':undefined,unresolved:!role&&!context,exclusive,at,end};
 }
 return {name:qualifiedRecipient(word,before,settings),exclusive,at,end};
}
// 매·격의 반복 단위나 달력상의 날·때는 사람 명사를 꾸며 집단을 좁히는 관형절이 아니다.
const timeAdjunct=/^(?:(?:매|격)(?:일|번|회|주|월|년|달|시간)|(?:평|당|익|휴)일|(?:주|연|월)말|주중|오[전후]|[월화수목금토일]요일)(?:마다|에|은|는|도)?$/u;
function issuerSubject(token){
 if(/^(?:저는|제가|나는|내가|저희(?:들)?(?:는|가)|우리(?:들)?(?:는|가))$/u.test(token))return true;
 const nominal=token?.match(/^([가-힣]+?)(?:은|는|이|가)$/u)?.[1];
 return Boolean(nominal&&(personalRole.test(nominal)||/^(?:담당자|운영진|교사|주최자)$/u.test(nominal)));
}
function qualifiedRecipient(word,before,settings){
 const words=(before?.split(countClause).at(-1).trim()||'').split(/\s+/u);
 while(words.length&&(recipientConnector.test(words[0])||sameRecipientLead.test(words[0])))words.shift();
 const [first,...rest]=words;
 // '제가 학생에게'의 주어와 '제가 뽑은 학생에게'의 관형절 주어를 구분한다.
 if(issuerSubject(first)&&(!rest.length||allocationAdjunct(rest.join(' '))||settings?.get(word)?.has(rest.join(' '))))return word;
 const phrase=words.join(' ');
 if(!phrase)return word;
 if(word==='분'&&words.length===1){
  const role=phrase.match(/^(.+?)(?:하신|하는|한)$/u);
  if(role&&personalRole.test(role[1]+'자'))return role[1]+'자';
 }
 // 시간·장소·확인된 방식어만 따로 읽는다. 뒤에 다른 말이 남으면 '아침에 온 학생'처럼 구 전체를 보존한다.
 if(allocationAdjunct(phrase)||settings?.get(word)?.has(phrase))return word;
 return phrase+' '+word;
}
const recipientConnector=/^(?:그리고|그리하여|또(?:한)?|아울러|게다가|더불어|그러면|이어서|및)$/u;
// 독립적인 시간·방식 표현의 전체 형태를 확인한다. '아침에 온'처럼 수신인의 관형절이 남으면 보존한다.
function allocationAdjunct(phrase){
 if(/^(?:매\s+(?:시간|학기|수업|기간|주|달|해)|[가-힣]+\s+(?:전|후|중|직후|이후|직전|이전))(?:마다|에는|에도|에|은|는|도)?$/u.test(phrase))return true;
 return phrase.split(/\s+/u).every(word=>timeAdjunct.test(word)||recipientContext.test(word)||/^(?:골고루|고루|함께|따로)$/u.test(word));
}
// 시간·장소를 밝힌 주제어는 바로 뒤 수령인 명사구에 넣지 않는다.
const recipientContext=/^(?:(?:오늘|내일|어제|지금|평소|이번|다음|여기|거기|저기)(?:부터|까지|에는|에도|에|은|는|도)?|.+(?:에서는|에선|에서|에는|에도|부터|까지))$/u;
// 반복해서 지칭하거나 전체를 뜻하는 말만으로는 지급 범위가 달라지지 않는다.
const sameRecipientLead=/^(?:(?:바로|다시|그|해당|같은|동일한|모든|각)\s*)+$/u;
const allocationMarker=/당|마다|각자|각각|씩|(?:^|\s)각\s/u;
const allocatedList=/^\s*(?:(?:(?:나누어|나눠)\s*)?(?:드리(?:는|던)|드[린릴]|주(?:는|던)|[준줄])|나누(?:는|던)|나[눈눌]|(?:지급|배부|제공)(?:하는|되는|한|된|할|될))\s+(?:물품|물건|품목|준비물)(?:은|는|이|가|으로는|로는)(?:\s|$)/u;
const distributionSubject=/(?:^|\s)[\p{L}\p{N}]+(?:은|는|이|가)(?=\s|$)/u;
const givingPredicate=/^(?:씩|(?:[을를])?\s+(?:(?:각각|함께|따로|나누어|나눠)\s+)*(?:드리|드립|드려|주겠|줍|줄|줬|줘|제공|지급|배부|배분|나눠|나누|준비|배정))/u;
const distributionTotal=/(?:^|[\s,，])(?:총|(?:총액|합계|전체)(?:[은는이가]|의|로)?|(?:(?:모두|전부)\s+)?(?:합쳐(?:서)?|합해(?:서)?|합하여))(?=\s|$)/u;
// 남은 품목의 재고를 서술하는 절은 앞선 개인당 지급과 별개이다. '남은 컵을 두 개씩 줍니다'는 지급이다.
const inventorySubject=/(?:^|\s)(?:남은|남아\s*있는|남겨\s*둔|여분의|잔여|(?:재고|잔량|여분)(?:[은는이가]|의)?)(?=\s|$)/u;
const needsCountEvidence=line=>allocationMarker.test(line)||/(?:뿐|밖에)/u.test(line)&&inventorySubject.test(line);

const stockDayMark=/(?:^|\s)(어제|그제|오늘|지금|현재)(?:의|은|는|도)?\s*$/u;
const stockChange=/^\s*(?:남아\s+)?[가-힣]*?(?:지만|는데|고|으며|[.,!?…，])[,，]?\s*(?:(?:하지만|그런데)\s+)?(?:지금|현재|이제|오늘)(?:은|는|도|에도)?\s+([^,.!?…，]+)/u;
const stockHead=/^(?:(?:그|해당|남은)\s+)*(?<field>재고|잔량|수량|숫자|수)(?:은|는|이|가|을|를|도|만)?(?=\s|$)\s*/u;
const stockTotal=/^(?:(?:모두|전부|전량|다)\s*)+/u;
const usedStock=/^(?:썼|써\s*버렸|사용했|(?:소진|폐기)(?:했|됐|되었))(?:습니다|어요|다|죠|네요)(?=\s|$)/u;
const emptyStock=/^(?:(?:하나도|1[가-힣]+도|전혀)\s*(?:없(?:습니다|었(?:습니다|어요|다)|어요|다)|(?:남아\s*있|남)지\s*않(?:습니다|았(?:습니다|어요|다)|아요|다))|남은\s*(?:건|게|것이)\s*없(?:습니다|었(?:습니다|어요|다)|어요|다))(?=\s|$)/u;
// 수가 같다는 진술만 이전 수를 다른 날짜로 잇는다. 같은 물건을 확인·점검했다는 행위에는 수치가 없다.
const keptStock=/^(?:(?:(?<day>어제|그제)와|이전과|그때와|전과)\s+)?(?:그대로(?:입니다|예요|다)|(?:그대로\s+)?유지(?:합니다|했습니다|해요|했어요)|같(?:습니다|아요|다)|변함(?:이)?\s*없(?:습니다|어요|다))(?=\s|$)/u;
// 기록의 본용언과 결과를 보존하는 보조 용언(-어 두다, -어 놓다)을 따로 읽는다.
// 수량을 옮겨 적는 연결 구성은 한 기록 행위다. 앞의 미정·부정·다른 값은 그 구성에 포함되지 않는다.
const stockAuxiliary=/\s*(?:(?:두었|뒀|놓았|놨)(?:습니다|어요|다|죠|네요)?|둡니다|둬요|놓습니다|놓아요)/u;
const stockHadaEnding=new RegExp('^(?:합니다|했습니다|해요|했어요|했|하였습니다|하였어요|했다|한다|(?:해|하여)'+stockAuxiliary.source+')$','u');
const stockPenEnding=new RegExp('^(?:었(?:습니다|어요|다|죠|네요)?|습니다|어요|는다|어'+stockAuxiliary.source+')$','u');
const stockWriteForm=new RegExp('^(?:썼(?:습니다|어요|다|죠|네요)?|씁니다|써요|써'+stockAuxiliary.source+')$','u');
function stockObservation(phrase,field,onPaper){
 const verb=/^(?:(?<copy>옮겨|베껴|받아)\s*)?(?<stem>확인|점검|기록|기재|기입|적|썼|써|씁)(?<ending>[가-힣\s]*)$/u.exec(phrase);
 if(!verb)return false;
 const {stem,ending,copy}=verb.groups;
 if(stem==='적')return Boolean(field)&&stockPenEnding.test(ending);
 if(/^(?:썼|써|씁)$/u.test(stem))return Boolean(field)&&(onPaper||field==='수'||field==='숫자')&&stockWriteForm.test(stem+ending);
 return (!copy||/^(?:기록|기재|기입)$/u.test(stem))&&stockHadaEnding.test(ending);
}
const stockWritingPlace=/(?:^|\s)[가-힣]*(?:장부|대장|기록지|기록표|문서|보고서|메모장)에(?:다(?:가)?|는|도)?(?=\s|$)/u;
const laterStockTime=/(?:지만|는데|고|으며)[,，]?\s*(?:(?:하지만|그런데)\s+)?(?:지금|현재|이제|오늘)(?:은|는|도|에도)?(?=\s)/u;
const separateStockTopic=/^(?:(?:그|남은|다른)\s+)*[가-힣]+(?:의|에게|에서|을|를|은|는|이|가)\s+/u;
// 시점 뒤의 말이 같은 품목의 수량을 새로 밝히는지, 소진·유지하는지, 아직 모르는지를 구별한다.
function stockUpdate(text,name,unit,prior,days,continuation){
 let item=new RegExp('^(?:(?:그|남은)\\s+)?'+name+'(?:의|은|는|이|가|을|를|도|만)?(?=\\s|$)\\s*','u').exec(text);
 if(!item){
  // '정확한 종이컵 수'의 수량은 바로 앞의 종이컵에 속한다. 다른 품목의 수는 별도 화제로 둔다.
  const named=new RegExp('(?:^|\\s)'+name+'(?:의)?\\s+','u').exec(text);
  if(named&&stockHead.test(text.slice(named.index+named[0].length)))item=named;
 }
 let rest=item?text.slice(item.index+item[0].length):text;
 const head=stockHead.exec(rest);
 if(head)rest=rest.slice(head[0].length);
 // 날짜 없는 다음 문장은 방금 확인한 품목이나 그 수량을 직접 가리킬 때만 잇는다.
 if(continuation&&!item&&!head&&!new RegExp('^(?:몇\\s*'+unit+'|얼마(?:나)?\\s+남)','u').test(rest))return null;
 const value=rest.match(/^(?:(?:어제와|이전과|전과)\s+)?(?:(?:같은|똑같은|동일한)\s+)?(\d+(?:\.\d+)?)([가-힣]+)/u);
 if(value&&value[2].startsWith(unit)&&inventoryPredicate.test(rest.slice(value[0].indexOf(value[1])+value[1].length+unit.length))){
  return {quantity:Number(value[1]),offset:text.length-rest.length+value[0].indexOf(value[1]),width:value[1].length+unit.length};
 }
 const place=stockWritingPlace.exec(text);
 const onPaper=place&&(!item||place.index>=item.index||!text.slice(place.index+place[0].length,item.index).trim());
 const predicateText=onPaper?rest.replace(stockWritingPlace,' ').trim():rest;
 const total=stockTotal.exec(predicateText),action=total?predicateText.slice(total[0].length):predicateText;
 // '그대로 기록했다'의 방식 부사와 '모른다고 기록했다'의 인용절을 구별한다.
 const observation=predicateText.replace(stockObservationModifier,'');
 // 수를 기록·점검하는 행위에는 현재 수량이 들어 있지 않다. '종이컵을 다 썼다'와 '그 수를 다 썼다'도 구별한다.
 // 수량을 목적어로 말하거나 전달한 행위는 새 값을 확정하지 않는다. 수령인 여격은 목적어 앞뒤에 올 수 있다.
 if(head&&/[을를]\s*$/u.test(head[0])){
  const recipient=observation.matchAll(recipientDative).next().value;
  const predicate=recipient?.index===0?observation.slice(recipient[0].length).trimStart().replace(stockObservationModifier,''):observation;
  if(reportingVerb.test(predicate)&&/^[가-힣]+(?:\s+(?:[주줘줬][가-힣]*|드[가-힣]+))?(?:습니다|니다|어요|다|죠|네요)$/u.test(predicate))return {observed:true};
 }
 // 물자 재고·잔량을 다 썼다면 소진이다. 숫자를 쓰거나 장부에 재고를 썼다면 기록이다.
 if(stockObservation(observation,head?.groups.field,onPaper))return {observed:true};
 if((total||action.startsWith('소진'))&&usedStock.test(action)||emptyStock.test(rest))return {quantity:0};
 // '그대로'의 기준은 바로 앞 재고 상태다. 수를 모른다고 한 뒤에는 날짜를 다시 밝혀야 그날 값을 참조한다.
 const kept=keptStock.exec(action);
 if(kept)return {quantity:kept.groups.day?days.get(kept.groups.day):prior};
 // 다른 품목·화제는 이 재고를 바꾸지 않는다. 현재 같은 재고를 언급했는데 수가 확정되지 않으면 보류한다.
 if(item||head||/^(?:몇\s|얼마|아직|모르|확인|파악)/u.test(rest))return {quantity:undefined};
 return separateStockTopic.test(rest)?null:{observed:true};
}
function stockFacts(line){
 const facts=new Map(),handled=new Set();
 if(!inventorySubject.test(line))return facts;
 for(const hit of line.matchAll(quantityWithUnit)){
  if(handled.has(hit.index))continue;
  const before=line.slice(0,hit.index).split(countClause).at(-1).trim(),subject=inventorySubject.exec(before);
  if(!subject)continue;
  const name=before.slice(subject.index+subject[0].length).trim().match(/^([가-힣]+?)(?:은|는|이|가|도|만)?$/u)?.[1];
  const end=hit.index+hit[0].length,tail=line.slice(end);
  if(!name||!inventoryPredicate.test(tail)&&!restrictedStock.test(tail)&&!/^(?:뿐)?(?:이었|였|이)(?:지만|고|며|으며|는데)/u.test(tail))continue;
  const key=name+' '+hit[1],entry=facts.get(key)||{days:new Map(),spans:[]};
  const marker=stockDayMark.exec(before.slice(0,subject.index))?.[1];
  const day=marker==='지금'||marker==='현재'?'오늘':marker;
  let quantity=Number.parseFloat(hit[0]);
  entry.days.set(day,quantity);entry.spans.push([hit.index,end]);
  const limit=restrictedStock.exec(tail);let at=end+(limit?.[0].length||0);
  let active=false;
  while(at<line.length){
   const after=line.slice(at),timed=stockChange.exec(after);
   const change=timed||(active&&/^[.!?…]\s*(?:(?:그런데|하지만)\s+)?([^,.!?…，]+)/u.exec(after));
   if(!change)break;
   const statement=change[1],next=laterStockTime.exec(statement);
   const end=next?.index??statement.length;
   const update=stockUpdate(statement.slice(0,end).trim(),name,hit[1],quantity,entry.days,!timed);
   if(!update)break;
   if(update.width){
    const start=at+change[0].lastIndexOf(change[1])+update.offset;
    entry.spans.push([start,start+update.width]);handled.add(start);
   }
   at+=change[0].length-(statement.length-end);active=true;
   if(update.observed){
    // 같은 날 이미 밝힌 수량은 유지하지만, 어제의 수를 오늘 확인된 값으로 복사하지 않는다.
    if(day&&day!=='오늘'&&!entry.days.has('오늘'))quantity=undefined;
    continue;
   }
   quantity=update.quantity;entry.days.set('오늘',quantity);
  }
  entry.latest=quantity;facts.set(key,entry);
 }
 return facts;
}
function stockState(model,answer){
 let state=countMatch;
 for(const [day,quantity] of model.days){
  let actual=answer.latest;
  if(day!==undefined)actual=answer.days.has(day)?answer.days.get(day):answer.days.get(undefined);
  else if(model.days.size>1){
   const initial=[...answer.days.keys()].find(d=>d!=='오늘');
   actual=answer.days.get(initial);
  }
  if(quantity===undefined||actual===undefined)state=countIncomplete;
  else if(quantity!==actual)return countConflict;
 }
 return state;
}
// 이미 품목·단위·시점별로 비교한 숫자만 일반 수량 검사에서 뺀다. 음료 수 등 다른 수량은 그대로 대조한다.
function withoutStock(line,spans){
 for(const [start,end] of spans.sort((a,b)=>b[0]-a[0]))line=line.slice(0,start)+' '+line.slice(end);
 return line;
}
// 밖에와 호응하는 잔량 술어의 부정만 흡수한다. '남아 있다'의 상태 보조 용언도 같은 재고를 가리킨다.
const restrictedStock=/^밖에(?:는)?\s*(?:없(?=습|었|어|다|네|죠|지요|고|음)|(?:안\s+남|남(?:아\s*있)?(?:지(?:는|도)?|진)\s*않)(?=았|습|아|다|네|죠|지요|고|음))/u;
const inventoryPredicate=new RegExp('^(?:[은는이가]|만|도|뿐)?\\s*(?:'+copula+'(?=[\\s.,!?…，]|$)|있|남(?:았|아|습|는|게|을)|[.,!?…，]|$)','u');
const itemCounters=new Set(['개','잔','권','장','마리','봉지','그릇','가지']);
const groupUnits=new Set(['팀','학급','반','조','테이블','책상','좌석','객실','교실']);
const generalPerson=/^(?:모두|여러분|사람|분|저|나|우리|저희)$/u;
const personalRole=/^(?:참가자|참석자|신청자|학생|회원|직원|고객|손님|선생|교수|성인|어린이|봉사자|방문객)(?:분|님)?$/u;
function distributionRecipient(raw,count='1',unit){
 const name=raw?.replace(/들$/u,'');
 const human=generalPerson.test(name)||personalRole.test(name)||/^[가-힣]{2,}생(?:분|님)?$/u.test(name);
 const basis=unit||(human?'명':groupUnits.has(name)?name:undefined);
 return {name,count,unit:/^(?:명|사람|인)$/u.test(basis)?'명':basis};
}
// 품목의 수·단위와 누구의 몫인지 따로 기록한다. 전체 금액이나 접수 시간에는 배분 근거가 없다.
function allocationEvidence(line,aliases,evidence){
 const quantities=new Map(),parts=[],denominators=new Set();
 if(!needsCountEvidence(line))return {quantities,parts,denominators};
 const hits=[...line.matchAll(quantityWithUnit)];
 const heads=[...line.matchAll(allocationHead)].filter(head=>{
  if(head.groups.each!=='각각')return true;
  const prefix=line.slice(0,head.index).split(speechBoundary).at(-1).trim();
  return !ownerListSeparator.test(prefix)&&!/[을를]$/u.test(prefix);
 });
 for(const [i,head] of heads.entries()){
  const start=head.index+head[0].length,limit=heads[i+1]?.index??line.length;
  const clause=line.slice(start,limit).split(speechBoundary,1)[0],{count,unit,member}=head.groups;
  const groupMember=member==='개개인';
  const name=groupMember?receiverWord(line,head.index,true,evidence.settings):member?qualifiedRecipient(member,line.slice(0,head.index).trimEnd(),evidence.settings):receiverWord(line,head.index,count,evidence.settings);
  const recipient=distributionRecipient(name,count,groupMember?'명':unit);
  const itemList=allocatedList.test(clause);
  let end=0,previousUnit,previousTopic=false;
  for(const hit of clause.matchAll(quantityWithUnit)){
   const gap=clause.slice(end,hit.index),after=clause.slice(hit.index+hit[0].length);
   if(!objectCounters.has(hit[1])||after.startsWith('당')||distributionTotal.test(gap))break;
   const join=end&&distributedNext.exec(gap);
   const nextRecipient=join&&lastDative(gap.slice(join[0].length),evidence);
   if(end&&!join)break;
   if(nextRecipient&&recipientName(nextRecipient.name)!==recipientName(recipient.name))break;
   const topic=distributionSubject.test(join?gap.slice(join[0].length):gap);
   if(end&&(!itemList||topic)&&inventorySubject.test(gap)&&(inventoryPredicate.test(after)||restrictedStock.test(after)))break;
   const parallel=previousTopic&&previousUnit===hit[1];
   let needsItem=false;
   if(end&&topic&&!parallel&&!givingPredicate.test(after)&&!(previousUnit===hit[1]&&/^(?:[을를])?\s+받/u.test(after))){
    if(!itemCounters.has(hit[1]))break;
    // '쿠폰은 세 장'은 품목일 수도 있다. 반대쪽 발화에서 같은 품목이 대응될 때만 배분 근거로 쓴다.
    needsItem=true;
   }
   if(!end&&count){
    denominators.add(head.index);
    parts.push({at:head.index,end:start});
   }
   quantities.set(start+hit.index,{recipient,needsItem});
   previousUnit=hit[1];previousTopic=topic;end=hit.index+hit[0].length;
  }
 }
 for(const hit of hits){
  const end=hit.index+hit[0].length;
  const explicitEach=line.startsWith('씩',end);
  if(!quantities.has(hit.index)&&objectCounters.has(hit[1])&&(explicitEach||/(?:^|\s)각\s*$/u.test(line.slice(0,hit.index)))){
   const prefix=line.slice(0,hit.index).split(speechBoundary).at(-1);
   const dative=lastDative(prefix,evidence);
   // 수령인 없이 '사과와 배를 각 한 개'라고 하면 각은 두 품목을 가리킨다.
   if(!explicitEach&&(!dative||ownerListSeparator.test(prefix.slice(dative.end))))continue;
   const topic=prefix.match(/^\s*(?:각\s+)?([\p{L}]+?)(?:들)?(?:은|는|이|가)\s+[\p{L}]/u);
   const place=[...prefix.matchAll(/(?:^|\s)각\s+([\p{L}]+?)에(?:는|도)?(?=\s)/gu)].at(-1);
   const target=place&&(!dative||place.index>dative.at)?{name:place[1],unit:place[1]}:dative;
   quantities.set(hit.index,{recipient:distributionRecipient(target?.name||topic?.[1],undefined,target?.unit),unresolved:target?.unresolved,exclusive:target?.exclusive});
  }
  // 재고 '세 개뿐입니다'에서 뿐은 남은 수를 한정하고 수량 자체는 그대로다.
  const stockOnly=(line.startsWith('뿐',end)&&inventoryPredicate.test(line.slice(end))||restrictedStock.test(line.slice(end)))
   &&inventorySubject.test(line.slice(0,hit.index).split(countClause).at(-1));
  if(quantities.has(hit.index)||stockOnly)parts.push({at:hit.index,end,amount:hit[0]});
 }
 if(aliases.size)for(const {recipient} of quantities.values()){
  const name=aliases.get(recipient.name);
  if(!name)continue;
  if(!recipient.unit||recipient.unit===recipient.name)recipient.unit=groupUnits.has(name)?name:undefined;
  recipient.name=name;
 }
 return {quantities,denominators,parts:parts.sort((a,b)=>a.at-b.at)};
}
function allocationChunks(line,view){
 if(!view?.parts.length)return chunksOf(line);
 const chunks=[];
 let at=0;
 for(const part of view.parts){
  chunks.push(...chunksOf(line.slice(at,part.at)));
  if(part.amount)chunks.push(part.amount);
  at=part.end;
 }
 chunks.push(...chunksOf(line.slice(at)));
 return chunks;
}
// 수치 또는 분모가 명시적으로 어긋날 때와 지시한 대상만으로 결론을 내릴 수 없을 때를 구별한다.
const countMatch=0,countIncomplete=1,countUnclear=2,countConflict=3;
const recipientName=name=>name?.replace(/(?:분|님)$/u,'');
function compareRecipient(expected,heard,identified,roles,heardRoles){
 if(!expected||!heard)return expected||heard?countConflict:countMatch;
 const a=expected.recipient,b=heard.recipient;
 if(a.count!==b.count)return countConflict;
 if(expected.unresolved||heard.unresolved)return countUnclear;
 if(a.unit&&b.unit&&a.unit!==b.unit)return countConflict;
 const onlyPart=(part,all)=>part&&all&&recipientName(part).endsWith(' '+recipientName(all));
 if(heard.exclusive&&onlyPart(b.name,a.name)||expected.exclusive&&onlyPart(a.name,b.name))return countConflict;
 if(a.name!==b.name&&(roles.size>1&&b.name==='모두'||heardRoles.size>1&&a.name==='모두'))return countConflict;
 if(a.name&&b.name&&a.name!==b.name){
  if(recipientName(a.name)!==recipientName(b.name)){
   // 한 집단의 몫은 '여러분께'나 '저는 … 받습니다'로 말할 수 있다. 역할이 둘이면 어느 쪽인지 확인한다.
   if(groupUnits.has(a.name)||groupUnits.has(b.name))return a.unit&&b.unit?countConflict:countUnclear;
   // '마다'만으로는 사람이 분모인지 알 수 없다. 일반 사람말은 개인 배분 근거가 있을 때 일치한다.
   if(a.unit!=='명'||b.unit!=='명'||roles.size>1||!generalPerson.test(a.name)&&!generalPerson.test(b.name)){
    return roles.has(a.name)&&roles.has(b.name)?countConflict:countUnclear;
   }
  }
 }
 return (expected.needsItem||heard.needsItem)&&!identified?countUnclear:countMatch;
}
function objectCounts(line,aliases,view){
 const hits=[...line.matchAll(quantityWithUnit)];
 const listed=respectiveOwners(line,hits),shared=sharedAmounts(line,hits);
 return hits.flatMap((hit,i)=>{
  const [amount,unit]=hit;
  if(!objectCounters.has(unit)||view?.denominators.has(hit.index))return [];
  const start=hit.index,end=start+amount.length;
  const after=line.slice(end,hits[i+1]?.index);
  // 한 사람당 주는 수('두 잔씩')와 전체 수('두 잔')를 구분한다. 증감의 크기는 별개다.
  const perPerson=after.startsWith('씩');
  const tail=perPerson?after.slice(1):after;
  if(countListEnd.test(tail))return [];
  const prior=hits[i-1];
  const between=line.slice(prior?prior.index+prior[0].length:0,start);
  let before=between.split(speechBoundary).at(-1).split(countClause).at(-1);
  // '공책과 교재를 총 두 권씩'의 두 권은 각 품목의 수가 아니라 한 사람이 받는 두 품목의 합계다.
  const total=perPerson&&distributionTotal.exec(before.trimEnd());
  const combined=total&&!before.slice(total.index+total[0].length).trim()&&sharedList.exec(before.slice(0,total.index)+' 각각');
  const summedItems=combined&&!recipientListEnd.test(combined[1]);
  if(summedItems)before=before.slice(0,total.index)+' 총';
  // 두 잔은 커피로 정했고 / 두 잔은 커피예요. 두 경우 모두 조사나 서술격 앞 명사구가 대상이다.
  const sharedPredicate=prior&&/^[이가]\s/u.test(tail)&&joinedCountRow.test(between)&&before.trim();
  const following=sharedPredicate?undefined:namedAfterCount.exec(tail)?.groups.owner;
  // '오전에 학생 두 명이 발표자다'의 시간대·학생과 발표자라는 속성은 같은 수의 근거다.
  // 각각의 두 목록을 이미 짝지었다면 그 위치에서 밝힌 대상만 쓴다.
  const sources=listed.has(start)?[listed.get(start)]:[before,following].filter(Boolean);
  const heads=new Set();
  const groups=sources.map(source=>{
   const labels=new Set();
   const named=source.trim().replace(/(?:^|\s)(?:각|각각|총)$/u,'').trimEnd().replace(/\s+(?:재고|잔량|여분)[은는이가]?$/u,'');
   const head=named.match(/[\p{L}\p{N}]+$/u)?.[0];
   if(head&&!slotSuffix.test(head)&&!/(?:에서|에|에는|에서는)$/u.test(head)){
    for(const word of [head,head.replace(labelParticle,'')])heads.add(aliases.get(word)||word);
   }
   if(source===before&&prior&&/^(?:시|분|번)$/u.test(prior[1])&&between===before)labels.add(prior[0]);
   for(const word of source.match(/[\p{L}\p{N}]+/gu)||[]){
    if(slotSuffix.test(word))continue;
    for(const form of [word,word.replace(labelParticle,'')]){
     if(form)labels.add(aliases.get(form)||form);
    }
   }
   return [...labels];
  });
  // ‘3명이 발표합니다’의 주어역은 ‘발표자 3명’과 같다. 목적어나 서술어가 다른 문장은 별도다.
  const acting=/^(?:이|가|은|는)\s+([가-힣]{2,}?)(?:합니다|했습니다|해요|했어요|한다|했다|하겠|하시|할\s)/u.exec(tail);
  if((unit==='명'||unit==='사람')&&acting&&!sharedPredicate){
   const role=acting[1]+'자';
   groups.push([role]);heads.add(role);
  }
  const allocation=view?.quantities.get(start);
  const recipient=allocation?.recipient.name;
  if(recipient){
   for(let j=0;j<groups.length;j++)groups[j]=groups[j].filter(word=>word.replace(labelParticle,'')!==recipient);
   groups.push([recipient]);
  }
  if(unit==='원'&&/(?:총액|총비용|전체\s*비용)/u.test(before)){groups.push(['총액']);heads.add('총액');}
  const fact={amount:(summedItems?'총':'')+amount+(perPerson&&!allocation?'씩':''),groups,heads,allocation,action:tail.match(/^(?:[은는이가을를])?\s+([가-힣]+)/u)?.[1]};
  if(!shared.has(start))return [fact];
  return shared.get(start).map(name=>{
   const owner=aliases.get(name)||name;
   return {...fact,groups:recipient?[[owner],[recipient]]:[[owner]],heads:new Set([owner])};
  });
 });
}
function countAliases(spec){
 const aliases=new Map();
 for(const key of spec.keys||[])for(const alt of key.alts||[]){
  if(/^[가-힣]+$/u.test(key.word)&&/^[가-힣]+$/u.test(alt))aliases.set(alt,key.word);
 }
 return aliases;
}
function objectCountMismatch(spec,models,line,views,verifyOwners=false,aliases=countAliases(spec)){
 // 명시된 수량 쌍은 모집 대상과 그중 참석 인원, 학기별 수량까지 구별하는 짝 판정기가 검산했다.
 const scoredRows=(spec.orderedPairs||[]).map(([owner,value])=>({names:choices(owner),values:choices(value).map(numberText)}));
 const inTable=item=>scoredRows.some(row=>row.values.includes(item.amount)&&item.groups.some(labels=>row.names.some(name=>labels.includes(name))));
 const heard=objectCounts(line,aliases,views?.get(line));
 const heardRoles=views?new Set(heard.map(item=>item.allocation?.recipient.name).filter(Boolean)):null;
 if(!heard.length)return countMatch;
 let bestCoverage=0,result=verifyOwners?countIncomplete:countMatch;
 for(const model of models){
  const expected=objectCounts(model,aliases,views?.get(model)).filter(item=>!inTable(item));
  if(!verifyOwners&&expected.length<2&&!expected.some(item=>item.allocation)&&!heard.some(item=>item.allocation))continue;
  const ownersByWord=new Map();
  const roles=views?new Set(expected.map(item=>item.allocation?.recipient.name).filter(Boolean)):null;
  for(const item of expected){
   // 공통말 '학생'은 두 행 모두와 일치하므로 오전·오후를 가르는 근거가 되지 않는다.
   for(const word of new Set(item.groups.flat()))ownersByWord.set(word,ownersByWord.has(word)?null:item);
  }
  let coverage=0,state=countMatch;
  const filled=new Set();
  for(const actual of heard){
   const owners=new Set();
   for(const labels of actual.groups){
    const matches=new Set(labels.map(word=>ownersByWord.get(word)).filter(Boolean));
    if(matches.size>1&&actual.allocation){
     // '오늘은 학생에게'가 다른 행에도 걸려도 고유한 품목이 있으면 그 지급 수량을 확인한다.
     const byItem=[...matches].filter(item=>item.allocation&&[...actual.heads].some(head=>item.heads.has(head)));
     if(byItem.length===1)owners.add(byItem[0]);
    }else if(matches.size===1)owners.add(matches.values().next().value);
   }
   const identified=owners.size>0;
   if(!identified&&actual.allocation&&expected.length===1)owners.add(expected[0]);
   if(!owners.size){
    const unlabelled=verifyOwners&&!actual.groups.flat().length&&actual.action;
    const same=expected.filter(item=>item.amount===actual.amount&&(actual.allocation||item.allocation||unlabelled&&item.action===actual.action));
    if(unlabelled&&same.length===1&&same[0].action===actual.action)filled.add(same[0]);
    if(same.length===1)owners.add(same[0]);
   }
   if(!owners.size)continue;
   if(identified)for(const owner of owners){
    // 같은 수령인이나 '오늘'이 겹쳐도 서로 다른 품목을 같은 것으로 보지 않는다.
    if(!owner.heads.size||!actual.heads.size||[...actual.heads].some(head=>owner.heads.has(head)))filled.add(owner);
   }
   // 공통 직무는 어느 행인지를 정하지 않는다. 서로 다른 대상이 앞뒤에서 특정되면 두 근거를 모두 확인한다.
   coverage++;
   for(const owner of owners){
    const match=owner.amount===actual.amount?compareRecipient(owner.allocation,actual.allocation,identified,roles,heardRoles):countConflict;
    state=Math.max(state,match);
   }
  }
  if(verifyOwners&&state===countMatch&&expected.some(item=>!filled.has(item)&&item.groups.some(labels=>labels.length)))state=countIncomplete;
  // 두 대상을 모두 밝힌 답에 대해 한 대상만 우연히 겹치는 다른 허용 문장은 근거가 될 수 없다.
  if(coverage>bestCoverage){bestCoverage=coverage;result=state;}
  else if(coverage===bestCoverage)result=Math.min(result,state);
 }
 return result;
}
const listedCounterParticle=new RegExp('(?<=\\d(?:'+counters+')(?:씩)?)(?:와|과|하고|이랑|랑)$','u');
const chunksOf=value=>(numberText(value).replace(/(\d)\s+(?=[가-힣])/g,'$1').match(/\d+(?:\.\d+)?[가-힣]*/g)||[]).map(chunk=>chunk.replace(STRIP,'').replace(listedCounterParticle,''));
/** 들은 말의 숫자 덩이(들린 허용 표현의 덩이는 뺌)가 모범 · 허용 변형에 없으면 어긋난다 — 노트 없이 통과하되 확실한 통과로 세지 않는다.
 *  들린 허용 표현의 덩이는 맞춘 것이고, 숫자 없는 꼴로 들렸으면(「300명」 대신 「삼백 명」) 그 칸 대표 말의 덩이도 맞춘 것이다.
 *  들린 칸의 덩이는 모범 · 변형 쪽에서도 뺀다(「밤」이 들렸다고 같은 칸 「8시」를 다른 자리 「8명」의 근거로 쓰지 않는다). */

// 물음 끝 「가야 하나요」는 수가 아니다(ASKING_HANAYO, 12-05).
const predicateAmount=new RegExp('(?<![\\p{L}\\p{N}])'+ASKING_HANAYO+'(하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉)('+copula+')(?![\\p{L}\\p{N}])','gu');
function positiveChunks(line,view){
 const value=allocationChunks(line,view);
 if(line.includes('각')){
  const hits=[...line.matchAll(quantityWithUnit)],shared=sharedAmounts(line,hits);
  for(const hit of hits){
   const owners=shared.get(hit.index);
   if(owners)for(let i=1;i<owners.length;i++)value.push(hit[0]);
  }
 }
 for(const m of line.matchAll(predicateAmount))value.push(String(nativeOnes[m[1]]));
 return value;
}
const countedCopula=new RegExp('^'+copula+'(?=[\\s,.!?…，]|$)','u');
const countablePredicate=new Set(['명','사람','개','마리','팀','곳','권','장','봉지','그릇','잔','가지']);
// '참가자는 둘입니다'의 주어와 '참가자는 2명입니다'의 주어를 직접 대조한다.
// 시각·기간·비율의 단위는 생략된 사람/물건 수로 확정할 수 없다.
function predicateFacts(line,aliases){
 const facts=[];
 function record(at,length,value,unit){
  const before=line.slice(0,at).split(speechBoundary).at(-1).split(/[,，]/u).at(-1).trim();
  const subject=before.match(/(?:^|\s)([\p{L}\p{N}]+?)(?:은|는|이|가)$/u);
  const place=subject&&before.slice(0,subject.index).match(/(?:^|\s)([\p{L}\p{N}]+?)(?:에서는|에는|에서|에)(?:\s|$)/u)?.[1];
  const name=subject&&[place,aliases.get(subject[1])||subject[1]].filter(Boolean).join(' ');
  facts.push({at,length,value,unit,name});
 }
 for(const m of line.matchAll(predicateAmount))record(m.index,m[1].length,String(nativeOnes[m[1]]));
 for(const m of line.matchAll(quantityWithUnit)){
  if(countedCopula.test(line.slice(m.index+m[0].length)))record(m.index,m[0].length,m[0].slice(0,-m[1].length),m[1]);
 }
 return facts;
}
function resolvePredicateUnits(line,facts,other){
 let state=countMatch;
 // 원문의 수치는 그대로 두고, 숫자 비교용 문장에서만 생략한 단위를 상대 문장의 같은 주어에 붙인다.
 for(const fact of facts.filter(item=>!item.unit).reverse()){
  const exact=fact.name?other.filter(item=>item.name===fact.name):[];
  const possible=exact.length?exact:other.filter(item=>item.value===fact.value);
  if(!possible.length)continue;
  const match=possible.find(item=>item.value===fact.value);
  if(exact.length&&!match)return {line,state:countConflict};
  const peer=match||possible[0];
  if(!exact.length||peer.unit&&!countablePredicate.has(peer.unit))state=countIncomplete;
  if(peer.unit)line=line.slice(0,fact.at)+fact.value+peer.unit+line.slice(fact.at+fact.length);
 }
 return {line,state};
}
// 같은 품목에 대해 '각각 세 권이 아니라 두 권'이라고 하면 앞 수를 철회한다.
// '총 두 권'은 수뿐 아니라 그 수가 적용되는 대상도 바꾼다.
const replacingCount=/^(?:씩)?[은는이가]?\s*(?:아니라|아니고|아닌|말고|대신(?:에)?)\s*[,，]?\s*/u;
function replacedItemCounts(line){
 const hits=[...line.matchAll(quantityWithUnit)],shared=sharedAmounts(line,hits);
 for(let i=hits.length-2;i>=0;i--){
  const hit=hits[i],next=hits[i+1],names=shared.get(hit.index);
  if(!names||recipientListEnd.test(names.at(-1)))continue;
  const end=hit.index+hit[0].length,between=line.slice(end,next.index),link=replacingCount.exec(between);
  if(!link)continue;
  const bridge=between.slice(link[0].length).trim();
  if(speechBoundary.test(bridge))continue;
  const list=sharedList.exec(line.slice(0,hit.index));
  const total=distributionTotal.exec(bridge)?.[0]===bridge&&bridge!=='';
  // 새 품목을 열거하면 그 이름을 쓴다. 품목이 생략된 새 수는 앞의 '각각'을 이어받는다.
  const keep=total||/^(?:각|각각)$/u.test(bridge)?list.index+list[1].length+1:bridge?list.index:hit.index;
  line=line.slice(0,keep)+(bridge?bridge+' ':'')+line.slice(next.index);
 }
 return line;
}
function numberComparison(spec,heard,models,read,pairMissing){
 if(spec.orderedPairs?.length||![heard,...models].some(line=>inventorySubject.test(line)&&/어제|그제|오늘|현재|지금|이제/u.test(line)))return ordinaryNumbers(spec,heard,models,read,pairMissing);
 if(models.includes(heard))return countMatch;
 const actual=stockFacts(heard);
 if(!actual.size)return ordinaryNumbers(spec,heard,models,read,pairMissing);
 let best=countConflict;
 for(const model of models){
  const sourceSpans=[],answerSpans=[];let state=countMatch;
  for(const [item,expected] of stockFacts(model)){
   const answer=actual.get(item);
   if(!answer)continue;
   state=Math.max(state,stockState(expected,answer));
   sourceSpans.push(...expected.spans);answerSpans.push(...answer.spans);
  }
  if(state===countConflict)continue;
  const other=ordinaryNumbers(spec,withoutStock(heard,answerSpans),[withoutStock(model,sourceSpans)],read,pairMissing);
  best=Math.min(best,Math.max(state,other));
  if(best===countMatch)break;
 }
 return best;
}
function ordinaryNumbers(spec,heard,models,read,pairMissing){
 if(!spec.orderedPairs?.length){
  const corrected=line=>line.includes('각')&&/아니[라고]|아닌|말고|대신/u.test(line);
  if(corrected(heard))heard=replacedItemCounts(heard);
  if(models.some(corrected))models=models.map(line=>corrected(line)?replacedItemCounts(line):line);
 }
 if(spec.orderedPairs?.length||![heard,...models].some(line=>line.includes('각')&&/각각|각\s/u.test(line)))return compareNumberReadings(spec,heard,models,read,pairMissing);
 const answer=itemReadings(heard),targets=models.map(itemReadings);
 if(answer.items===heard&&targets.every((m,i)=>m.items===models[i])&&answer.allocated===heard&&targets.every((m,i)=>m.allocated===models[i]))return compareNumberReadings(spec,heard,models,read,pairMissing);
 let best=countConflict;
 for(const target of targets){
  const items=compareNumberReadings(spec,answer.items,[target.items],read,pairMissing);
  let result=items;
  if(answer.items!==answer.allocated||target.items!==target.allocated){
   const allocated=compareNumberReadings(spec,answer.allocated,[target.allocated],read,pairMissing);
   // 여러 명에게 각각 두 개씩인 경우 품목별 수와 한 사람의 몫이 모두 가능하다.
   // 한쪽만 '씩'을 생략하여 두 해석의 판정이 갈리면 독립 성공을 보류한다.
   result=(answer.group||target.group)&&items===countMatch&&allocated!==countMatch?countUnclear:Math.min(items,allocated);
  }
  best=Math.min(best,result);
  if(best===countMatch)break;
 }
 return best;
}
function compareNumberReadings(spec,heard,models,read,pairMissing){
 if(spec.orderedPairs?.length||![heard,...models].some(line=>line.search(predicateAmount)!==-1))return compareNumberChunks(spec,heard,models,read,pairMissing);
 if(models.includes(heard))return countMatch;
 const aliases=countAliases(spec),said=predicateFacts(heard,aliases);
 let best=countConflict;
 for(const model of models){
  const expected=predicateFacts(model,aliases);
  const answer=resolvePredicateUnits(heard,said,expected),target=resolvePredicateUnits(model,expected,said);
  const paired=Math.max(answer.state,target.state);
  if(paired===countConflict)continue;
  const checked=compareNumberChunks(spec,answer.line,[target.line],read,pairMissing);
  best=Math.min(best,Math.max(paired,checked));
  if(best===countMatch)break;
 }
 return best;
}
function compareNumberChunks(spec,heard,models,read,pairMissing){
 if(ownedTurnPredicate.test(heard)&&!countedTurnPredicate.test(heard)&&models.every(line=>countedTurnPredicate.test(line)&&!ownedTurnPredicate.test(line)))return countConflict;
 if(models.includes(heard))return countMatch;
 const lines=[heard,...models];
 const aliases=countAliases(spec);
 const evidence=lines.some(needsCountEvidence)?recipientEvidence(lines):null;
 const views=evidence?new Map(lines.map(line=>[line,allocationEvidence(line,aliases,evidence)])):null;

 const table=Boolean(spec.orderedPairs?.length);
 const heardChunks=table?allocationChunks(heard,views?.get(heard)):positiveChunks(heard,views?.get(heard));
 const chunksFor=m=>table?allocationChunks(m,views?.get(m)):positiveChunks(m,views?.get(m));
 const rows=models.map(m=>({m,chunks:chunksFor(m)}));
 if(!heardChunks.length&&(table||rows.some(row=>!row.chunks.length)))return countMatch;
 const match=phraseMatcher(heard,read);
 const heardSlots=(spec.keys||[]).map(key=>({key,words:[key.word,...(key.alts||[])]})).map(slot=>({...slot,heard:slot.words.filter(match.said)})).filter(slot=>slot.heard.length);
 const spoken=new Set(heardSlots.flatMap(({key,heard:words})=>[...words,...(words.some(word=>!digitsOf(read(word)).length)?[key.word]:[])].flatMap(word=>chunksOf(read(word)))));
 // 들린 칸과는 앞부분으로 견준다 — 허용 표현 「8시부터 10시」가 들렸으면 받아 적은 「10시까지」도 그 칸의 덩이다.
 const inSlot=(chunk,set)=>set.has(chunk)||[...set].some(head=>chunk.startsWith(head)&&slotSuffix.test(chunk.slice(head.length)));
 const rest=heardChunks.filter(chunk=>!inSlot(chunk,spoken));

 const slotChunks=new Set(heardSlots.flatMap(slot=>slot.words.flatMap(word=>chunksOf(read(word)))));
 const withoutSlots=chunks=>chunks.filter(chunk=>!inSlot(chunk,slotChunks));
 if(table){
  const objects=pairMissing?countMatch:objectCountMismatch(spec,models,heard,views,false,aliases);
  const covered=new Set(rows.flatMap(row=>withoutSlots(row.chunks)));
  return rest.some(chunk=>!covered.has(chunk))?countConflict:objects;
 }
 // 한 모범의 각 수량을 한 번씩만 대조한다. 승인 변형끼리 값을 합쳐 답을 만들 수 없다.
 if(models.length>1&&objectCountMismatch(spec,models,heard,views,false,aliases)===countConflict)return countConflict;
 // 같은 수가 두 대상에 나오면 한 번 들린 허용 키는 한 자리만 채운다.
 const afterKeys=(chunks,heardSide)=>{
  let left=chunks.slice();
  for(const slot of heardSlots){
   const forms=heardSide?slot.heard:slot.words;
   const groups=forms.map(word=>chunksOf(read(word))).filter(values=>values.length).sort((a,b)=>b.length-a.length);
   for(const group of groups){
    const next=left.slice();
    let matched=true;
    for(const head of group){
     const at=next.findIndex(chunk=>chunk===head||chunk.startsWith(head)&&slotSuffix.test(chunk.slice(head.length)));
     if(at===-1){matched=false;break;}
     next.splice(at,1);
    }
    if(matched){left=next;break;}
   }
  }
  return left;
 };
 const spokenValues=afterKeys(heardChunks,true);
 let best=countConflict;
 for(const {m,chunks} of rows){
  const remaining=afterKeys(chunks,false);
  const covered=new Set(remaining);
  if(spokenValues.some(chunk=>!covered.has(chunk)))continue;
  const checkOwners=remaining.length>0||spokenValues.length>0;
  const objects=objectCountMismatch(spec,[m],heard,views,checkOwners,aliases);
  if(objects===countConflict)continue;
  for(const chunk of spokenValues){
   const at=remaining.indexOf(chunk);
   if(at!==-1)remaining.splice(at,1);
  }
  const state=Math.max(remaining.length?countIncomplete:countMatch,objects);
  if(state===countMatch)return state;
  best=Math.min(best,state);
 }
 // 적힌 변형들이 각각 보증한 사실이라도 어느 한 변형도 모두 설명하지 못하면 확신만 보류한다.
 if(best===countConflict&&models.length>1){
  const allowed=new Set(rows.flatMap(row=>withoutSlots(row.chunks)));
  if(rest.every(chunk=>allowed.has(chunk)))return countIncomplete;
 }
 return best;
}
// 인칭을 명시한 짧은 어구는 자모로만 맞추지 않는다. 나머지 어구에는 기존 발음 대조를 쓴다.
function speakerKey(phrase,clauses,objects,read){
 const tokens=chunks(phrase.replace(/[,!?….]/g,' '));
 if(tokens.length===1&&['니가','네가'].includes(tokens[0])){
  return clauses.some(words=>words.some((w,i)=>['니가','네가','너가'].includes(w)||(['네','니'].includes(w)&&words[i+1]==='가')));
 }
 const at=tokens.findIndex(w=>w==='내'||w==='나의');
 if(at>=0&&tokens[at+1]){
  const head=tokens[at+1],noun=head.length>1?head.replace(/[을를은는]$/,''):head;
  return clauses.some(words=>words.some((word,i)=>{
   if(i<at)return false;
   for(const owner of ['내','나의','제','저의']){
    const joined=word!==owner;
    if(joined&&!word.startsWith(owner+noun))continue;
    const owned=joined?word.slice(owner.length):words[i+1];
    if(!owned?.startsWith(noun)||!slotSuffix.test(owned.slice(noun.length)))continue;
    // 소유자·명사가 확인된 자리에서만 나머지 어구를 대조한다. 조사와 받아쓰기의 띄어쓰기는 달라도 된다.
    const rest=words.slice(i+(joined?1:2),i+tokens.length-at-(joined?1:0));
    const span=[...words.slice(i-at,i),tokens[at],tokens[at+1],...rest];
    if(said(phrase,span.join(' '),read))return true;
   }
   return false;
  }));
 }
 if(!['내가','제가'].includes(tokens[0])||tokens.length<2||!/(?:게|게요)$/.test(tokens.at(-1)))return undefined;
 const promise=tokens.slice(1).join('');
 return clauses.some(words=>words.some((word,i)=>{
  if(!word.startsWith('내가')&&!word.startsWith('제가'))return false;
  const joinedVerb=word.slice(2);
  // 약속의 주어와 동사 사이에는 목적어나 강조 부사가 올 수 있다. 조사와 띄어쓰기를 옮겨도 -ㄹ래와 -ㄹ게는 구별한다.
  let start=i+1;
  if(!joinedVerb){
   for(;start<words.length&&start<=i+3;start++){
    const modifier=words[start];
    if(promise.startsWith(modifier))break;
    if(!objects.has(modifier.replace(/[은는을를]$/,''))&&!/^(?:꼭|바로|직접|먼저|다|또|그냥|오늘)$/.test(modifier))break;
   }
  }
  let heardPromise=joinedVerb;
  for(let k=start;k<words.length&&heardPromise.length<promise.length;k++)heardPromise+=words[k];
  return heardPromise===promise||heardPromise===promise+'요';
 }));
}

function pastWeekend(heard,spec){
 // 「주말에 경복궁에 갔어요」에서 때와 과거 사건이 한 절이어야 한다. 다른 때나 서술어가 끼면 추측하지 않는다.
 const phrases=spec.keys.flatMap(key=>[key.word,...(key.alts||[])]);
 const modelWords=new Set([...phrases,...[spec.line,...(spec.variants||[])].flatMap(line=>line.match(/[가-힣]+/g)||[])]);
 return heard.split(/[.!?…]/).some(clause=>{
  const words=chunks(clause);
  if(!/^주말(?:에|에는|엔),?$/.test(words[0]))return false;
  const verb=words.at(-1),past=verb.match(/^([가-힣]+)(?:어요|습니다)$/);
  if(!past||jongOf(past[1].at(-1))!==JONG_SS)return false;
  const event=words.slice(1).join(' ');
  return phrases.some(phrase=>{
   if(!phrase.endsWith(verb)||!(' '+event).endsWith(' '+phrase))return false;
   const modifiers=words.slice(1,words.length-chunks(phrase).length);
   return modifiers.every(w=>modelWords.has(w)||modelWords.has(w.replace(/(?:에서|에|을|를)$/,'')));
  });
 });
}
function keyCheck(spec,heard,read){
 const missing=[],unsure=[],names=spec.names||[],keys=spec.keys||[];
 const objects=new Set(keys.flatMap(key=>[key.word,...(key.alts||[])]));
 const clauses=heard.split(/[.?!…]/).map(clause=>clause.match(/[가-힣a-zA-Z0-9]+/g)||[]);
 const match=phraseMatcher(heard,read);
 for(const key of keys){
  const words=[key.word,...(key.alts||[])].filter(Boolean);
  if(!words.length||names.some(n=>n&&words.some(w=>w.includes(n))))continue;
  if(words.some(w=>speakerKey(w,clauses,objects,read)??match.said(w)))continue;
  if(key.word==='지난 주말'&&spec.free&&pastWeekend(heard,spec))continue;
  // 없다고 보는 것: 한 어절이면 덜 닮았을 때. 여러 어절이면 세 음절 이상 어절 하나가 없거나 어절이 모두 없을 때 — 「있어요」 같은 끝말이 닮아
  // 「질문이 있어요」가 남아 보이는 일을 막고, 「제출 기한」에서 짧은 「제출」만 빠진 것은 단정하지 않는다.
  const absent=w=>{
   const parts=chunks(w),miss=c=>match.score(c)<MISS;
   return parts.length<2?miss(w):parts.some(c=>syllables(c)>=3&&miss(c))||parts.every(miss);
  };
  // 짧은 낱말은 받아 적기가 자주 빠뜨리고 바꿔 쓴다 — 빠졌다고 단정하지 않는다.
  // 학습자가 스스로 만드는 말(spec.free — 처음 보는 대사)은 핵심 말이 없어도 다른 말로 했을 수 있어 빠졌다고 단정하지 않는다(기획 §3-5 「명세 밖 표현 →
  // 판정 보류」 — drama-judge-4, 10-31 칸 명세 검수 두 회차가 맞는 바꿔 말하기에 빠진 말 노트를 짚었다). 확실한 통과는 핵심 말이 모두 들렸을 때만이다.
  if(syllables(key.word)>=3&&words.every(absent)&&!spec.free)missing.push(key.word);else unsure.push(key.word);
 }
 return {missing,unsure};
}
// 부정 표지. 자모로는 모범 대사에 「안」을 끼운 말도 0.9를 넘어(「많아요」 ↔ 「안 많아요」) 뜻이 뒤집힌 말이 확실한 통과가 된다(drama-judge-6, 11-03 U14 측정 C).
// 「안녕 · 안내 · 안전 · 아니요」는 부정이 아니다 — 「안」은 홀로 선 낱말과 흔한 붙여 쓰기만 본다.
const NEGATIONS=Object.freeze([
 ['안',/(^|[\s,.!?~…])안(\s|돼|되|해|가|와|먹|많|좋)/],
 ['못',/(^|[\s,.!?~…])못(\s|[가-힣])/],
 ['지 않',/[지진](는|도|만)?\s*않/],  // -지 않- · -지는 않- · -진 않- · -지도 않- (GPT GA1)
 ['지 못',/[지진](는|도|만)?\s*못/],
 // 홀로 선 금지(「마세요 · 맙시다」)와 「-지」 뒤의 금지(반말 「가지 마」, 「하지 말라고 · 하지 마시고」)를 센다.
 // 「마시-」는 동사 「마시다」(커피 마시고)와 겹치므로 「-지」 뒤에서만 센다. 「마지막 · 마음 · 가지마다 · 하지만 · 말씀」과 명사 「말」(누군지 말 안 할게요)은 금지가 아니다.
 ['지 말',/(?:^|[\s,.!?…])(?:마세요|마십시오|마요|마라|말자|맙시다)(?![가-힣])|[가-힣]지\s*(?:마(?:세요|십시오|요|라)(?:고|요)?(?![가-힣])|마시(?:고|면|지|는|죠|길)요?(?![가-힣])|맙시다(?![가-힣])|마(?![가-힣])|말(?:까|자|아|고|기|았|래|죠|라))/],
 ['없',/없(어|습|는|다|으|었|네|죠|음)/],
 ['아니',/아니(에|예|었)|아닙니|아닌/],
]);
function negationsIn(value){
 let line=String(value??'');
 // '세 개밖에 없습니다'는 재고가 세 개라는 서술이다. 같은 답의 다른 부정은 그대로 확인한다.
 if(line.includes('밖에')){
  line=numberText(line);
  for(const hit of [...line.matchAll(quantityWithUnit)].reverse()){
   const end=hit.index+hit[0].length,limit=restrictedStock.exec(line.slice(end));
   if(limit&&inventorySubject.test(line.slice(0,hit.index).split(countClause).at(-1))){
    line=line.slice(0,end)+line.slice(end+limit[0].length);
   }
  }
 }
 return NEGATIONS.filter(([,re])=>re.test(line)).map(([name])=>name);
}
// ‘네가 늦으면 내가 시작할게’의 두 주어는 각자의 서술어에 붙는다.
// 시간·부사만 건너뛰고 새 명사나 다른 동작이 나오면 그 조건의 주어를 추측하지 않는다.
function statedCondition(words,at){
 const who=/^(?:내가|제가|나는|저는|난|나)$/.test(words[at])?'화자':
  /^(?:네가|니가|너가|너는|넌|너)$/.test(words[at])?'청자':null;
 if(!who)return null;
 // 도착 시각 조건은 '나 늦으면'처럼 조사 없이도 주어가 드러난다. '내가 너 보면'의 너는 목적어일 수 있다.
 for(let i=at+1;i<Math.min(words.length,at+8);i++){
  const word=words[i];
  if(/^(?:조금|좀|많이|또|혹시|먼저|다시|오늘|내일|안|못|늦게|[0-9]+(?:시|분)(?:까지)?|[0-9]+|시|분까지)$/.test(word))continue;
  const before=words[i-1];
  if(/^(?:늦으면|늦는다면|늦어도)$/.test(word)||before==='늦게'&&/^(?:오면|온다면|와도)$/.test(word))return ['조건 주어 늦',who];
  if(/^(?:오면|온다면|와도)$/.test(word)&&['안','못'].includes(before))return ['조건 주어 '+before+' 오',who];
  break;
 }
 return null;
}

// 둘을 함께 밝혀 옮긴 질문만 대조한다. ‘엄마가 밥 먹었냐고’ 하나로는 엄마가 물었는지 먹었는지 알 수 없다.
// 주격과 여격의 순서는 자유지만, 다른 절에 있는 사람이나 호칭은 한 쌍으로 묶지 않는다.
function reportedPair(words){
 const report=words.findIndex(w=>/^(?:물어(?:봐|보|본|볼|봅|봤)|물어(?:요)?$|물었|물으|묻)/.test(w));
 if(report<0)return null;
 const quote=words.slice(0,report).findLastIndex(w=>/(?:냐고|는지)$/.test(w));
 if(quote<0)return null;
 const participant=word=>{
  const part=/^([가-힣]+?)(께서는|께서|에게는|한테는|한테|에게|께|이|가|은|는)$/.exec(word);
  if(!part)return null;
  const name=part[1],recipient=/^(?:에게|한테|께(?!서))/.test(part[2]);
  const person=['나','저'].includes(name)||part[2]==='가'&&['내','제'].includes(name)?'화자':
   name==='너'||part[2]==='가'&&['네','니'].includes(name)?'청자':name;
  return {name:person,recipient};
 };
 const pairAt=i=>{
  if(i<0)return null;
  const a=participant(words[i]),b=participant(words[i+1]);
  if(!a||!b||a.recipient===b.recipient||a.name===b.name)return null;
  return ['옮긴 질문 '+[a.name,b.name].sort().join(' '),a.recipient?b.name:a.name];
 };
 // 인용 뒤에 밝힌 두 사람은 '물어봐'에 붙는다. 인용 안의 주어·상대와 자리를 바꾸지 않는다.
 if(report-quote===3)return pairAt(report-2);
 if(report-quote!==1)return null;
 let pair=null;
 for(let i=Math.max(0,quote-6);i<quote;i++){
  if(/(?:고|면|서|는데|지만|다가|니)$/.test(words[i])&&!participant(words[i]))pair=null;
  if(i+1===quote)break;
  const next=pairAt(i);
  if(!next)continue;
  if(pair)return null; // 인용 앞에서 두 쌍이 겹치면 질문자를 특정할 수 없다.
  pair=next;
 }
 return pair;
}

// 같은 명사나 서술어에 붙은 뜻만 대조한다. 예를 들어 「이쪽은 출구, 저쪽 문」에서는 '문'의 방향을 본다.
// 명세가 실제로 허용한 쪽은 유지하고, 발음만으로 구분할 수 없는 다른 쪽은 노트 없이 보류한다.
function localReadings(line){
 const facts=[];
 for(const clause of line.split(/[,.!?…]/)){
  const words=clause.match(/[가-힣]+/g)||[];
  if(/(?:냐고|는지)/.test(clause)){
   const roles=reportedPair(words);
   if(roles)facts.push(roles);
  }
  if(/(?:늦|오면|온다면|와도)/.test(clause)){
   const timedWords=clause.match(/[가-힣0-9]+/g)||[];
   for(let i=0;i<timedWords.length;i++){
    const condition=statedCondition(timedWords,i);
    if(condition)facts.push(condition);
   }
  }
  for(let i=0;i<words.length;i++){
   const w=words[i],next=words[i+1]||'';
   const noun=next.replace(/(?:으로|에게|한테|께|로|을|를|이|가|은|는|에)$/,'');
   if(/^[이그저]쪽$/.test(w)&&noun)facts.push(['방향 '+noun,w]);
   if(['더','덜'].includes(w)&&next)facts.push(['정도 '+next,w]);
   if(/(?:한|할)$/.test(w)&&noun)facts.push(['관형 '+w.slice(0,-1)+' '+noun,w.at(-1)]);
   if(['준','주신'].includes(w)&&noun.endsWith('님'))facts.push(['주다 '+noun,w]);
   if(w==='어떻게'&&/^(?:아|하)(?:셨|세|십|신)/.test(next))facts.push(['어떻게 '+next.slice(1),next[0]]);
   const desire=/^(.+)(?:기(?:는|가)?|고)$/.exec(w);
   if(desire&&((w.endsWith('고')&&/^싶(?:어|다|습|었|은|네|지)/.test(next))||
     (!w.endsWith('고')&&/^싫(?:어|다|습|었|은|네|지)/.test(next))))facts.push(['바람 '+desire[1],next[0]]);
   const resolve=w.match(/^(.+)(하겠|했)(?:습니다|어요)$/);
   if(resolve)facts.push(['다짐 '+resolve[1],resolve[2]]);
   const meal=w.match(/^(아침|점심|저녁)(?:을|은|도)?$/);
   if(meal&&/^(?:식사하|식사를?$|진지|드셨|먹었)/.test(next))facts.push(['끼니 '+next,meal[1]]);
   // 같은 통화의 약속에서 '걸어 두다'와 '끊다'. 과거 통화를 끊고 새 통화를 걸겠다는 서술은 다른 약속이다.
   if(/^통화(?:를|는)?$/.test(w)){
    if(next==='걸어'&&/^(?:둘게|둘게요)$/.test(words[i+2]))facts.push(['통화 약속','연결']);
    if(/^(?:끊을게|끊을게요)$/.test(next))facts.push(['통화 약속','종료']);
   }
  }
 }
 return facts;
}
function changedReading(spec,heard){
 const references=[spec.line,...(spec.variants||[])].map(line=>String(line??''));
 const facts=localReadings(heard);
 if(facts.length){
  const expected=new Map();
  const add=([slot,value])=>{
   if(!expected.has(slot))expected.set(slot,new Set());
   expected.get(slot).add(value);
  };
  const keyFacts=(spec.keys||[]).flatMap(key=>[key.word,...(key.alts||[])].flatMap(localReadings));
  for(const fact of keyFacts)add(fact);
  for(const ref of references)for(const fact of localReadings(ref)){
   // 표 설명의 「모집합니다」는 인원을 묻는다. 허용 변형 한 줄의 「모집하겠습니다」를 필수 다짐으로 해석하지 않는다.
   if(fact[0].startsWith('다짐 '))continue;
   if(spec.free&&fact[0].startsWith('끼니 ')&&!(spec.keys||[]).some(key=>[key.word,...(key.alts||[])].includes(fact[1])))continue;
   add(fact);
  }
  // 다른 절의 과거형(「주소는 확인했습니다」)은 같은 다짐을 따로 말했을 때만 봐준다. 다짐은 「-하겠습니다」뿐 아니라
  // 그 다짐을 기대값에 올린 핵심 말의 다른 허용 표현(「확인할게요」)으로도 말할 수 있다.
  const promised=slot=>facts.some(([other,form])=>other===slot&&expected.get(slot).has(form))||
   (spec.keys||[]).some(key=>{
    const words=[key.word,...(key.alts||[])].map(w=>String(w??''));
    if(!words.some(w=>localReadings(w).some(([other])=>other===slot)))return false;
    return words.some(w=>literal(w).length>=2&&
     localReadings(w).every(([other,form])=>!expected.has(other)||expected.get(other).has(form))&&
     jamo(literal(heard)).includes(jamo(literal(w))));
   });
  if(facts.some(([slot,value])=>expected.has(slot)&&!expected.get(slot).has(value)&&
    !(slot.startsWith('다짐 ')&&promised(slot))))return true;
 }
 // -ㄹ게요는 보통 약속이다. 같은 끝말을 명세에서도 물음으로 썼는지 확인한다.
 if(!/[?？]$/.test(heard))return false;
 const ending=heard.match(/[가-힣]+/g)?.at(-1);
 if(!ending?.endsWith('게요')||jongOf(ending.at(-3)??'')!==8)return false;
 const sameEnding=references.filter(line=>(line.match(/[가-힣]+/g)||[]).at(-1)===ending);
 return sameEnding.length>0&&!sameEnding.some(line=>/[?？]$/.test(line.trim()));
}
/**
 * 들은 말과 모범의 부정이 어긋나는가. 들은 말의 부정이 모범 · 허용 변형에도, 들은 말 안에서 찾은 허용 표현에도 없거나, 모범과 허용 변형이 모두 부정인데 들은 말에 부정이 없으면 어긋난다.
 * 허용 표현의 부정은 그 표현을 실제로 말했을 때만 받는다 — 「선생님이 아니었으면」을 허용했다고 「덕분이 아니에요」의 「아니」까지 받지 않는다(11-03 아르곤 drama-ep01-r14).
 * 어긋나면 노트 없이 통과하되 혼자 해냄으로 세지 않는다 — 다른 말로 맞게 했을 수도 있어 틀렸다고 단정하지 않는다(확신이 없으면 노트를 주지 않는다).
 */
function negationOff(spec,heard){
 const said=negationsIn(heard);
 const models=[spec.line,...(spec.variants||[])];
 // ‘걱정 마세요’의 붙여쓰기와 ‘걱정하지 마세요’는 같은 금지다. 다른 명사의 ‘마’까지 부정으로 만들지 않는다.
 if(/[마맙말]/.test(heard)){
  const prohibition=line=>literal(line).replace(/하지(?=[마맙말])/g,'');
  if(models.some(line=>prohibition(line)===prohibition(heard)))return false;
 }
 // 「밥 말고 만두」에서 거절한 대상은 밥뿐이다. 명세에 나온 목적어를 거절했을 때만 뒤집힌 뜻으로 본다.
 if(heard.includes('말고')){
  const rejected=line=>Array.from(line.matchAll(/(?:^|[^가-힣])([가-힣]+)\s*말고(?:요)?(?![가-힣])/g),m=>m[1].replace(/[을를은는]$/,''));
  const permitted=new Set(models.flatMap(rejected));
  for(const object of rejected(heard)){
   if(!permitted.has(object)&&models.some(line=>(line.match(/[가-힣]+/g)||[]).some(w=>w.replace(/[을를은는]$/,'')===object)))return true;
  }
 }
 if(!said.length)return models.every(model=>negationsIn(model).length);
 const allowed=new Set(models.flatMap(negationsIn));
 if(said.every(name=>allowed.has(name)))return false;
 for(const key of spec.keys||[])for(const word of [key.word,...(key.alts||[])]){
  const marks=negationsIn(word);
  if(marks.some(name=>!allowed.has(name))&&findIn(word,heard)>=HIT)for(const name of marks)allowed.add(name);
 }
 return said.some(name=>!allowed.has(name));
}
// 자모가 닮은 활용형을 뜻까지 같다고 보지 않는다. 어절 전체를 읽어 「닫다」와 「깨닫다」,
// 「작은」과 「작년」을 가르고, 「열 명」의 열은 수사 정규화 뒤에 대조한다.
const predicateTail='(?:다|요|니다|습니다|습니까|니까|니까요|니다만|는|은|을|게|게요|게도|지|진|지는|지도|고|고요|고자|으며|며|으?면서|으?므로|으면|면|어서|아서|서|어|아|어요|아요|세요|으세요|었다|았다|었다고|았다고|다고|다고요|더니|더라고요|던|지만|더라도|도록|기|기를|기로|네요|군요|나|는데|는데요|은데|죠|지요|거나|다가|자|라|라서|음)';
// 이미 활용이 끝난 관형형에는 어미를 한 번 더 붙이지 않는다(연+어 → 연어).
const predicate=(stems,complete=stems)=>new RegExp('^(?:(?:'+stems+')'+predicateTail+'|(?:'+complete+'))$');
const change='(?:지|진|질|집|져|졌)?'; // 높아지다, 낮아졌어요, 커집니다
const timeWord=stem=>new RegExp('^'+stem+'(?:밥|때|시간|식사)?'+particle+'{0,3}'+copula+'?$');
const opposites=[
 [predicate('늘|늘었|늘어|늘어난|늘어나|늘어났|늘어납|늘어날|늘어남|느는|늘어난다|는다|늡|늘린|늘리|늘렸|늘립|늘릴|증가(?:했|합|한|할|하|해|했었)?'),predicate('줄|줄었|줄어|줄어든|줄어들|줄어들었|줄어듭|줄어드는|줄어든다|주는|준다|줍|줄인|줄이|줄였|줄입|줄일|감소(?:했|합|한|할|하|해|했었)?')],
 [predicate('많|많이|많았|많아|많아지|많아진|많아졌|많아집'),predicate('적|적었|적어|적어지|적어진|적어졌|적어집')],
 [timeWord('아침'),timeWord('저녁')],
 [predicate('오르|올라|올랐|오른|오른다|오릅|오를|오름'),predicate('내리|내려|내렸|내린|내린다|내립|내릴|내림')],
 [predicate('크|컸|큰|큰다|큽|클|큼|커'+change),predicate('작|작았|작을|작아'+change)],
 [predicate('높|높았|높아'+change,'높이|높아|높아져|높아진|높아질'),predicate('낮|낮았|낮아'+change,'낮아|낮아져|낮아진|낮아질')],
 [predicate('빠르|빨랐|빠른|빠릅|빠를|빨라'+change),predicate('느리|느렸|느린|느립|느릴|느려'+change)],
 [predicate('들어가|들어갔|들어간|들어갈|들어갑|들어간다'),predicate('나오|나와|나왔|나온|나올|나옵|나온다')],
 [predicate('켜|켰|켠|켤|켭|켠다'),predicate('끄|꺼|껐|끈|끌|끕|끈다')],
 [predicate('열|열었|열어|열리|열려|열렸|열립|열린다|연다|엽','열어|여는|연|열린|열린다|열려|연다'),predicate('닫|닫았|닫아|닫힌|닫힌다|닫히|닫혀|닫혔|닫힙|닫는다')],
];
// 「열을 재다」「줄이 길다」「가 본 적이 있다」의 조사는 활용 어미가 아니다.
const ambiguousStems=new Set(['늘','줄','적','열','열을','열은','줄이','줄을','줄은','줄게','줄게요','연을','연은','끈을','끈은']);
const countSubject=/^(?:수|양|값|[가-힣]*(?:인원|인구|개수|건수|횟수|인원수|수량|규모|매출|예산|비용|시간|금액|비율|가격|속도|빈도))(?:[이가은는도]|만)$/;
const degreeAdverb=/^(?:점점|점차|차츰|계속|조금씩|꾸준히|크게|많이|매년|갈수록|더)$/;
function hasCountSubject(tokens,index){
 const verbIndex=index;
 while(index>0&&degreeAdverb.test(tokens[index-1]))index--;
 if(index===0)return false;
 const subject=tokens[index-1];
 if(countSubject.test(subject))return true;
 // 「팁은 손님이 계속 줍니다」의 팁은 건네는 물건이다. 사람 수가 줄었다는 말이 아니다.
 if(index===verbIndex||!/^(?:손님|신청자|방문객|회원|참가자|이용자|고객)(?:들)?[이가은는도]$/.test(subject))return false;
 // 단골 같은 꾸밈말이 사이에 있어도 '팁은'은 같은 절의 화제다. '이번 주는' 등 시간 화제는 제외한다.
 for(let i=index-2;i>=0;i--){
  const word=tokens[i];
  if(!/^[가-힣]+$/.test(word)||/(?:지만|는데|으며|고)$/.test(word))break;
  if(!/[을를은는]$/.test(word))continue;
  if(/(?:에는|에서는|부터는|까지는)$/.test(word)||/^(?:주|달|해|날|학기|오늘|어제|내일|요즘|올해|이번|지난주|다음주|아침|저녁)[은는]$/.test(word))continue;
  if(!opposites.some(axis=>axis.some(re=>re.test(word))))return false;
 }
 return true;
}
const amountComplement=new RegExp('^편'+copula+'$');
const negationAdverb=/^(?:전혀|결코|절대|그리|그다지|별로|거의|도무지)$/u;
// 모든 반의어 표면형을 한 번에 확인한다. 각 정규식에 이미 어절의 시작과 끝 경계가 있다.
const oppositeForm=new RegExp(opposites.flat().map(pattern=>pattern.source).join('|'));
function polarityTerms(value){
 // 비교 기준과 기록 동사를 제외한다. 「보여 주는」「선생님이 준다」의 주다는
 // 감소와 같은 꼴이므로, 「회원 수가 준다」처럼 수량 주어가 있을 때만 감소로 본다.
 const words=value.replace(/(?<![가-힣])(아침|저녁)에\s*비(?:하면|해서?|하여)(?=\s)/g,'$1보다')
  // ‘신청서에 적었습니다’는 목적어가 생략된 기록 동사다. ‘신청서에 적은 인원이 필요하다’의 관형형은 두 뜻이 가능하다.
  .replace(writingPhrases,(_,destination)=>destination+' 기록')
  .replace(/([가-힣]+[을를])\s+((?:[가-힣]+에(?:도|는|다(?:가)?)?\s+)?)적(?:어|었|고|는|기|지|으)[가-힣]*/g,'$1 $2');
 const tokens=words.match(/[가-힣0-9]+|[^가-힣0-9\s]+/g)||[];
 const terms=[];
 let subject='',setting='',comparedTime='';
 for(const [i,word] of tokens.entries()){
  if(!/^[가-힣0-9]+$/.test(word)){
   if(word!==','){subject='';setting='';comparedTime='';}
   continue;
  }
  const timeBase=word.match(/^(아침|저녁)보다(?:는|도)?$/);
  if(timeBase){comparedTime=timeBase[1];continue;}
  // 「아침에는 손님이 많고 저녁에는 적어요」는 한 주어를 공유한다.
  // 뒤 절에서 때나 장소만 바꾸면, 앞 절의 주어가 그대로 이어진다.
  const placeOrTime=word.match(/^(.+?)(?:에서는|에는|에선|엔|에서|에)$/)||word.match(/^(아침|저녁)은$/);
  const topic=word.match(/^(.+?)(?:이|가|은|는|도)$/);
  const contrast=oppositeForm.test(word);
  if(placeOrTime)setting=placeOrTime[1];
  else if(topic&&!contrast)subject=topic[1];
  if(ambiguousStems.has(word))continue;
  const next=tokens[i+1]||'';
  if(/^(?:씨|님)(?:이|가|은|는|을|를|과|와|께서)?$/.test(next))continue;
  if(/^적[은을]$/.test(word)&&/^(?:있|없|기억|떠올|잊)/.test(next))continue;
  if(/^(?:주는|준다|줍)/.test(word)&&!hasCountSubject(tokens,i))continue;
  let aux=i+1;
  while(negationAdverb.test(tokens[aux]))aux++;
  const negated=/^(?:안|못)$/.test(tokens[i-1])||(/(?:지|진)(?:는|도|만)?$/.test(word)&&/^(?:않|못)/.test(tokens[aux]));
  // 관형형은 뒤의 명사를 꾸민다. 「들어간 커피 나왔습니다」에서 나왔다는 본래의 서술이다.
  const final=(word.charCodeAt(word.length-1)-0xac00)%28;
  const describesAmount=amountComplement.test(next)||(next==='편'&&/^같/.test(tokens[i+2]));
  const modifies=/^[가-힣]/.test(next)&&(final===4||final===8)&&!/(?:지만|면|진)$/.test(word)&&!describesAmount?next:'';
  // 「적었던 지난주와 달리」의 적었던은 이번 주가 아니라 비교 기준인 지난주를 꾸민다.
  const contrastBase=modifies&&tokens[i+2]==='달리'&&/[과와]$/.test(next)?next.slice(0,-1):'';
  // 모든 어절로 주어와 시점은 갱신하되, 방향을 비교할 수 있는 말만 다음 단계에 보낸다.
  if(contrast)terms.push({word,negated,modifies,subject:placeOrTime?'':subject,setting,comparedTime,contrastBase,before:tokens[i-1]||''});
  if(/(?:지만|는데|으며|고)$/.test(word))comparedTime='';
 }
 return terms;
}
function sameHead(a,b){
 if(a===b)return true;
 if(!a||!b)return false;
 const nounTail=/(?:이에요|예요|입니다|이었다|였다|[이가은는을를도])$/;
 const x=a.replace(nounTail,''),y=b.replace(nounTail,'');
 return Boolean(x&&y&&(x===b||y===a||x===y));
}
function addsContext(term,wanted,reference,heard,same){
 // 모범의 술어가 그대로 있어야 수식어 또는 다른 주어의 서술을 부연으로 인정한다.
 const retained=heard.find(t=>!t.negated&&t.word===wanted.word&&sameHead(t.modifies,wanted.modifies));
 if(!retained)return false;
 if(term.modifies)return !reference.some(t=>same(t)&&sameHead(t.modifies,term.modifies));
 if(wanted.modifies&&sameHead(retained.modifies,term.before))return true;
 return Boolean(wanted.subject&&retained.subject===wanted.subject&&term.subject&&term.subject!==wanted.subject);
}
function comparisonTimeClaims(terms){
 return terms.filter(t=>t.comparedTime);
}
function coversTimes(required,actual){
 return required.every(a=>actual.some(b=>a.comparedTime===b.comparedTime&&(!a.subject||!b.subject||a.subject===b.subject)));
}
function polarityMismatch(expected,heard,alternatives=[]){
 const words=polarityTerms(heard),model=polarityTerms(expected);
 const variants=alternatives.map(polarityTerms),fallback=variants.flat();
 const required=comparisonTimeClaims(model),observed=comparisonTimeClaims(words);
 if(required.length&&!coversTimes(observed,required)){
  // 각 주어가 원래의 기준을 유지할 때에만 허용 변형에 나온 추가 비교를 받는다.
  if(!coversTimes(required,observed)||!variants.some(v=>coversTimes(observed,comparisonTimeClaims(v))))
   return {word:required[0].comparedTime+'보다',negated:false};
 }
 const base=comparisonFocus(comparisonTokens(expected));
 let denied=null;
 for(const pair of opposites){
  // 모범에서 밝힌 방향을 우선한다. 「줄지 않고 늘었다」의 줄지는 감소를 허용하는 말이 아니다.
  const related=t=>pair.some(re=>re.test(t.word));
  const reference=model.some(related)?model:fallback;
  const licensedBase=base&&comparisonAxes.includes(pair)&&fallback.some(t=>t.contrastBase===base&&related(t));
  const heardSide=(t,i)=>pair[licensedBase&&t.contrastBase===base?1-i:i].test(t.word);
  for(const side of [0,1]){
   const same=t=>pair[side].test(t.word),opposite=t=>pair[1-side].test(t.word)&&!t.negated;
   const wanted=reference.find(t=>same(t)&&!t.negated);
   const negative=reference.find(t=>same(t)&&t.negated);
   if(!wanted){
    if(negative&&words.some(t=>heardSide(t,side)&&!t.negated))denied={word:negative.word,negated:true};
    continue;
   }
   for(const term of words){
    if(term.negated||!heardSide(term,1-side))continue;
    // 명시한 같은 주어를 먼저 확인한다. 지출의 증가가 수입의 감소를 대신하지 않는다.
    const scoped=term.subject?reference.filter(t=>t.subject===term.subject&&related(t)):[];
    const candidates=scoped.length?scoped:reference;
    const situated=term.setting?candidates.filter(t=>t.setting===term.setting&&related(t)):[];
    const claims=situated.length?situated:candidates;
    const target=claims.find(t=>same(t)&&!t.negated);
    if(target&&!claims.some(opposite)&&!addsContext(term,target,reference,words,same))
     return {word:target.word,negated:false};
   }
   if(!negative&&words.some(t=>heardSide(t,side)&&t.negated))denied={word:wanted.word,negated:true};
  }
 }
 return denied;
}
const contraryWord=(expected,heard,alternatives)=>polarityMismatch(expected,heard,alternatives)?.word;

// 같은 내용을 시점을 바꿔 설명할 수 있다. 허용 변형에 두 비교 대상이 서로 바뀌고
// 나머지 내용이 같으며 서술의 방향도 뒤집혔을 때만 그 변형을 판정의 근거로 쓴다.
const comparisonAxes=[opposites[1],opposites[4],opposites[5],opposites[6]]; // 수량, 크기, 높이, 속도
function comparisonTokens(line){
 return (line.match(/[\p{L}\p{N}%]+/gu)||[]).filter(w=>!/^(?:좀|조금|훨씬|더|다소|아주|꽤|상당히|무척|한결)$/.test(w));
}
function comparisonFocus(words){
 const bases=words.filter(w=>/^.+보다(?:는|도)?$/.test(w));
 return bases.length===1?bases[0].replace(/보다(?:는|도)?$/,''):'';
}
function comparisonBody(words,base,other){
 const target=words.find(w=>w.startsWith(other)&&/^(?:은|는|이|가|에|엔|에는|에서|에서는)$/.test(w.slice(other.length)));
 if(!target)return null;
 return words.slice(0,-1).filter(w=>w!==target&&!w.startsWith(base+'보다')).join(' ');
}
function reversedComparison(model,variants,transcript){
 if(!model.includes('보다')||!transcript.includes('보다'))return null;
 const original=comparisonTokens(model),heard=comparisonTokens(transcript);
 const base=comparisonFocus(original),other=comparisonFocus(heard);
 if(!base||!other||base===other)return null;
 const body=comparisonBody(original,base,other);
 if(body===null||comparisonBody(heard,other,base)!==body)return null;
 for(const line of variants){
  const words=comparisonTokens(line);
  if(comparisonFocus(words)!==other||comparisonBody(words,other,base)!==body)continue;
  const reversed=comparisonAxes.some(axis=>axis.some((re,i)=>re.test(original.at(-1))&&axis[1-i].test(words.at(-1))));
  if(reversed)return {line,matched:words.join(' ')===heard.join(' ')};
 }
 return null;
}

// 순서쌍 하나는 [기준, 값]이다. 같은 뜻의 표기는 각 자리에 문자열 배열로 적을 수 있다.
// 명시한 기준이 시작하는 절 안에서만 값을 찾는다. 같은 숫자의 뒷자리(10명/110명)는 일치하지 않는다.
const choices=value=>Array.isArray(value)?value:[value];
const validTerm=term=>choices(term).length>0&&choices(term).every(w=>typeof w==='string'&&/[\p{L}\p{N}]/u.test(w));
const validPairs=pairs=>Array.isArray(pairs)&&pairs.every(p=>Array.isArray(p)&&p.length===2&&p.every(validTerm));
const columnName=other=>typeof other==='string'?other:other?.name;
const columnTerms=list=>Array.isArray(list)&&list.length>0&&list.every(term=>typeof term==='string'&&validTerm(term));
const validRecruiterNames=names=>Array.isArray(names)&&names.length>0&&names.every(name=>typeof name==='string'&&/^[가-힣]+$/u.test(name.normalize('NFC')));
const documentNames=column=>column?.answerDocument&&[column.answerDocument,...(column.answerDocumentAliases||[])];
const validPairColumn=(column,pairs)=>Array.isArray(pairs)&&pairs.length>0&&
 typeof column?.target==='string'&&validTerm(column.target)&&Array.isArray(column.others)&&column.others.length>0&&
 (column.answerDocument===undefined||typeof column.answerDocument==='string'&&validTerm(column.answerDocument))&&
 (column.answerDocumentAliases===undefined||Boolean(column.answerDocument)&&columnTerms(column.answerDocumentAliases))&&
 (column.recruiterNames===undefined||validRecruiterNames(column.recruiterNames))&&
 (column.subjects===undefined||columnTerms(column.subjects))&&
 (column.subjectEvents===undefined||column.subjects!==undefined&&columnTerms(column.subjectEvents))&&
 column.others.every(other=>typeof columnName(other)==='string'&&validTerm(columnName(other))&&columnName(other)!==column.target&&
  (typeof other==='string'||(Array.isArray(other.values)&&other.values.length===pairs.length&&
   other.values.every(value=>typeof value==='string'&&simpleQuantity.test(numberText(value))))));
const columnError='pairColumn은 순서쌍, 대상 열(target), 비교 열(others)이 필요하며, 지표 표현(subjects)과 이를 꾸미는 행사명(subjectEvents)은 문자열 목록, 답을 작성할 문서명(answerDocument)은 문자열, 같은 문서의 다른 이름(answerDocumentAliases)은 문자열 목록, 모집 배역 이름(recruiterNames)은 한글 이름 목록으로 적어야 함';
// 같은 명세의 기준·값은 모범과 받아쓰기에서 같은 정규식을 쓴다. 캐시에는 짧은 명세 문구만 둔다.
const termPatterns=new Map();
function termPattern(phrase){
 const cached=termPatterns.get(phrase);
 if(cached)return cached;
 const pattern=numberText(phrase).trim().split(/\s+/).map(part=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s*');
 const match=new RegExp('(?<![\\p{L}\\p{N}])(?<!\\d\\.)'+pattern+'(?!\\.\\d)'+nounEnd,'gu');
 if(phrase.length<=100){
  if(termPatterns.size>=128)termPatterns.delete(termPatterns.keys().next().value);
  termPatterns.set(phrase,match);
 }
 return match;
}
function termHits(term,line){
 const hits=[];
 for(const phrase of choices(term)){
  for(const m of line.matchAll(termPattern(phrase)))hits.push({at:m.index,end:m.index+m[0].length});
 }
 return hits.sort((a,b)=>a.at-b.at||b.end-a.end);
}
// 「커피 말고」「커피 대신」처럼 답에서 제외한 값은 맞힌 값으로 세지 않는다.
function pairValues(term,clause,comparison,label,columnAllows,start){
 const values=[];
 for(const hit of termHits(term,clause)){
  if(columnAllows&&!columnAllows(start+hit.at))continue;
  const before=clause.slice(0,hit.at);
  if(choices(label).some(word=>isTimeName.test(word))){
   // '낮은 가격의 시식권으로 점심에는 40명'처럼 수량 바로 앞에 다시 붙인 시점을 우선한다.
   const time=valueTime(before,label);
   if(time&&!choices(label).includes(time))continue;
  }
  const after=clause.slice(hit.end);
  if(/^(?:[을를은는이가도]?\s*(?:말고|아니라|아닌|아니고|대신)|보다)/.test(after))continue;
  // 20명 중 10명이 왔다면 20명은 전체, 10명은 실제 참석 인원이다.
  const population=/^(?:의\s*)?\s*(?:중(?:에서|에)?(?=\s|$)|가운데)/.test(after);
  const predicate=after.replace(/^(?:이나|[이가은는도만씩])?\s*(?:(?:정도|가량|쯤|만큼)[이가은는도]?\s*)?/, '');
  const change=comparison&&/^(?:더\s+|늘|줄|증가|감소|많|적|올[랐라]|내[렸려])/.test(predicate);
  const subset=/\d+(?:명|개|팀|건)?\s*(?:중(?:에서|에)?|가운데)\s/.test(before);
  values.push(population?'population':change?'difference':subset?'subset':'amount');
 }
 return values;
}
// 수의 소수점·천 단위 쉼표는 절을 끝내지 않는다. 연결어미 뒤 새 화제가 나오면
// 앞 절의 서술어까지 보존한다. 그래야 「늘었고 낮에는 줄었다」의 증감을 따로 볼 수 있다.
const clauseBreak=/(?<!\d)[.,]|[.,](?!\d)|[;!?…\n]|\s+(?=(?:반면에?|하지만|그리고|그런데)(?:\s|$))|(?<=지만|는데|으면서)\s+/u;
// 자료의 다음 시점이 새 화제로 나오면 절이 끝난다. 「문을 열었고 가게에」의 장소나
// 「광고 예산에는」의 명사는 새 시점이 아니다. 명세에 적힌 다른 기준은 anchors에서 이미 나눈다.
const timeName='(?:아침|저녁|낮|밤|새벽|점심|정오|자정|오전|오후|평일|주말|[월화수목금토일]요일|오늘|내일|어제|올해|작년|내년|이번\\s*(?:주|달|학기)|지난\\s*(?:주|달|학기))';
const isTimeName=new RegExp('^'+timeName+'$','u');
// '아침 손님'의 인원과 '이번 학기'는 표의 행과 열로 함께 쓰일 수 있다.
const timeOfDay=/^(?:아침|저녁|낮|밤|새벽|점심|정오|자정|오전|오후)$/u;
const surveyPeriod=/^(?:올해|작년|내년|(?:이번|지난)\s*(?:주|달|학기))$/u;
function separatePeriods(label,time){
 return choices(label).every(name=>(timeOfDay.test(name)&&surveyPeriod.test(time))||
  (surveyPeriod.test(name)&&timeOfDay.test(time)));
}
const timeEnding='(?:\\s*(?:시간대?|기간|때))?(?:에(?:서)?(?:는|만|도)?|은|는|엔)(?=\\s|$)';
const timeTopic=new RegExp('(?<=[가-힣][고며])(?<!다고|라고|말고)\\s+(?=(?!낮은\\s)'+timeName+timeEnding+')','gu');
const statedTime=new RegExp('(?:^|\\s)(?!낮은\\s)('+timeName+')'+timeEnding,'gu');
// '점심에만 선착순 40명'은 점심 모집이다. '점심에 쓸 수 있는 시식권을 원하는 손님을
// 40명'에서 점심은 시식권의 조건이다. 사람이나 물건을 꾸미는 관형절은 측정 시점에서 제외한다.
const modifiesNoun=/(?:^|\s)(?:[가-힣]*(?:하는|되는|하던|했던|가능한|받은|받을|쓰는|오는|가는|방문한|신청한)|[가-힣]+\s*수\s+(?:있|없)는)\s+(?:[가-힣]+\s+){0,2}[가-힣]+(?:을|를|이|가|에게|께)(?:\s+(?:총|모두|약|각각))?\s*$/u;
function qualifiesNoun(time,following){
 // ‘점심에만 모집을 시작해 … 신청한 학생을’에는 학생을 꾸미는 말 앞에 따로 모집 사실이 있다.
 return !/[은는엔]$/.test(time)&&!connectedPredicate.test(following)&&modifiesNoun.test(following);
}
function valueTime(before,label){
 let time=null;
 for(const match of before.matchAll(statedTime)){
  if(separatePeriods(label,match[1]))continue;
  if(!qualifiesNoun(match[0],before.slice(match.index+match[0].length)))time=match[1];
 }
 return time;
}
// ‘낮은’ 뒤의 인원이 아침에 속하려면 모범 또는 허용 표현의 같은 짝에
// ‘낮은 연령대가 40명’처럼 같은 수식 대상과 값이 있어야 한다. 직업·사람 이름 목록에 의존하지 않는다.
const daytimeCount=/(?<=[가-힣][고며])(?<!다고|라고)\s+(?=낮은\s+(?:\d|(?<prefix>(?:[가-힣]+\s+){0,2}?)(?<subject>[가-힣]+)[이가은는]\s+(?<modifiers>(?:[가-힣]+\s+)*?)(?<count>\d+(?:\.\d+)?명)))/gu;
// '가격이 적용돼 40명이 신청했다'에서 가격의 서술은 '적용돼'에서 끝난다.
// '지원자가 신청 당시 총 40명'처럼 연결 서술어가 없으면 뒤의 인원은 같은 주어의 값이다.
const connectedPredicate=/(?:아서|어서|여서|라서|해서|돼서|므로|으니|으니까|기에|덕분에|때문에|되어|돼|해|되니|됐고|되었고|면서)\s/;
const scalarNoun=/(?:가격|물가|비용|요금|금액|학비|식비|참가비|등록금|임금|기온|온도|비율|수준|할인율)$/;
function untilDaytime(clause,referenceParts){
 for(const hit of clause.matchAll(daytimeCount)){
  const {prefix,subject,modifiers,count}=hit.groups;
  if(!subject)return clause.slice(0,hit.index);
  const first=prefix.trim().split(/\s+/)[0];
  if((first.endsWith('의')&&scalarNoun.test(first.slice(0,-1)))||
   (scalarNoun.test(subject)&&connectedPredicate.test(modifiers)))continue;
  if(referenceParts&&!referenceParts.some(part=>[...part.matchAll(daytimeCount)].some(ref=>
   ref.groups.subject===subject&&ref.groups.count===count)))return clause.slice(0,hit.index);
 }
 return clause;
}
// 확실한 서술어 뒤의 '대전에는', '오후 3시에는' 등은 새 화제를 연다.
// '광고 예산에는'의 명사와 '가게에'처럼 화제로 올리지 않은 장소는 그대로 둔다.
const placeTopic=/(?<=(?:[았었였했됐왔갔]|많|적|높|낮|늘|줄)[고며])\s+(?=(?:오전\s*|오후\s*)?[가-힣\d]+(?:에는|에서는|엔)\s)/gu;
function untilNextTopic(tail,value,label){
 const clause=tail.split(clauseBreak,1)[0];
 const boundaries=[...clause.matchAll(timeTopic),...clause.matchAll(placeTopic)].sort((a,b)=>a.index-b.index);
 for(const boundary of boundaries){
  const rest=clause.slice(boundary.index);
  const time=rest.matchAll(statedTime).next().value;
  if(time?.index===0){
   if(separatePeriods(label,time[1]))continue;
   const hit=termHits(value,rest)[0];
   if(hit&&qualifiesNoun(time[0],rest.slice(time[0].length,hit.at)))continue;
  }
  return clause.slice(0,boundary.index);
 }
 return clause;
}
const compareEnding=/(?:해서?|하여|하면)(?:는|도)?/u;
const comparedTo='에\\s*비'+compareEnding.source;
const comparisonTail=new RegExp('^\\s*(?:보다|대비(?=\\s|$)|'+comparedTo+'|[과와](?:는|도)?\\s*(?:비교|달리|다르게))','u');
const pairLabel=([label,value])=>choices(label)[0]+' … '+choices(value)[0];
// 열을 말하지 않으면 질문에서 정한 열이다. '지난 학기에 비해'는 비교의 출발점이고,
// '지난 학기에는'은 뒤에 나오는 수량의 열이다. 문장이 끝나거나 새 열을 말하면 범위가 바뀐다.
function columnScope(column,line,otherNames=[],transitions=[]){
 if(!column)return null;
 // '지난 학기 신청서를 활용해서'는 자료의 시점이다. 뒤에 '그 학기'를 말해야 모집 수의 열도 바뀐다.
 const labels=(names,source)=>termHits(names,line)
  .filter(hit=>!comparisonTail.test(line.slice(hit.end)))
  .map(hit=>({at:hit.at,source,qualifiesDocument:datedProcedure.test(line.slice(hit.end))}));
 const named=[...column.others,...otherNames].flatMap(source=>labels(columnName(source),source));
 if(!named.length)return null;
 named.push(...labels(currentNames(column.target),column.target));
 for(const transition of transitions)named.push({at:transition.at-1,source:column.target});
 const mentions=named.filter(m=>!m.qualifiesDocument);
 // '같은 학기 저녁은'에서 '같은'은 문장 앞에 명시한 열을 다시 가리킨다.
 const period=column.target.match(/^이번\s+(.+)$/)?.[1];
 if(period&&(line.includes('같은')||line.includes('그'))){
  named.sort((a,b)=>a.at-b.at);
  for(const hit of labels(['같은 '+period,'그 '+period],column.target)){
   if(hit.qualifiesDocument)continue;
   const last=named.findLast(m=>m.at<hit.at);
   if(last)mentions.push({at:hit.at,source:last.source});
  }
 }
 if(!mentions.length)return null;
 for(const boundary of line.matchAll(/(?<!\d)\.|\.(?!\d)|[!?…\n]/gu))mentions.push({at:boundary.index,source:column.target});
 mentions.sort((a,b)=>b.at-a.at);
 const sourceAt=at=>mentions.find(m=>m.at<at)?.source??column.target;
 return {sourceAt,allows:at=>sourceAt(at)===column.target};
}
function rowAnchors(pairs,line){
 const mentions=pairs.flatMap(([label],index)=>termHits(label,line).map(hit=>({...hit,index})))
  .sort((a,b)=>a.at-b.at||b.end-a.end);
 // 같은 기준의 두 허용 표현이 겹치면 긴 것 하나만 사용한다.
 const anchors=[];
 for(const mention of mentions){
  if(!anchors.length||anchors.at(-1).end<=mention.at)anchors.push(mention);
 }
 return anchors;
}
function pairParts(pairs,line,references,column){
 const columnAllows=columnScope(column,line)?.allows,anchors=rowAnchors(pairs,line);
 const parts=[],relative=[],roles=[];
 for(const [i,anchor] of anchors.entries()){
  const pair=pairs[anchor.index],value=pair[1];
  const tail=line.slice(anchor.end,anchors[i+1]?.at??line.length);
  const firstClause=untilNextTopic(tail,value,pair[0]);
  const clause=untilDaytime(firstClause,references?.map(ref=>ref.parts[anchor.index]));
  const comparison=comparisonTail.test(tail);
  const values=pairValues(value,clause,comparison,pair[0],columnAllows,anchor.end);
  const allowed=choices(value).map(numberText);
  for(const [,other] of pairs){
   const rival=choices(other).filter(w=>!allowed.includes(numberText(w)));
   if(!rival.length)continue;
   const competing=pairValues(rival,clause,comparison,pair[0],columnAllows,anchor.end);
   if(competing.some(role=>values.length?values.includes(role):role!=='population'))return {missing:pairLabel(pair)};
  }
  // 「아침과 저녁을 비교하면」처럼 값 없이 기준만 먼저 말한 부분은 뛰어넘는다.
  if(!values.length)continue;
  if(anchor.index>parts.length)return {missing:pairLabel(pairs[parts.length])};
  const statement=line.slice(anchor.at,anchor.end)+clause;
  if(anchor.index===parts.length){
   parts.push(statement);
   relative.push(comparison);
   roles.push(values);
  }else{
   if(relative[anchor.index]!==comparison||!values.some(role=>roles[anchor.index].includes(role)))return {missing:pairLabel(pair)};
   parts[anchor.index]+=' '+statement;
  }
 }
 return parts.length===pairs.length?{parts,relative,roles}:{missing:pairLabel(pairs[parts.length])};
}
const quantityStatementEnd=new RegExp('^(?:'+copula+')?(?=[.,!?]|$)');
// ‘버튼 1번을’은 선택할 번호이고, ‘버튼을 다시 1번 눌러’는 횟수다.
// 두 사실을 모두 말하거나 조사가 모호할 때는 이 구분만으로 오답을 단정하지 않는다.
function buttonRole(part){
 const identifier=/^버튼\s+1번을(?=\s|$)/.test(part);
 const count=/(?:^버튼을\s+|(?:^|\s)다시\s+)1번(?:만|씩)?\s+(?:눌|누르|누릅)/.test(part);
 return identifier===count?null:identifier?'identifier':'count';
}
function pairProblem(pairs,heard,models,column){
 if(column!==undefined&&!validPairColumn(column,pairs))throw new TypeError(columnError);
 if(pairs===undefined||Array.isArray(pairs)&&!pairs.length)return null;
 if(!validPairs(pairs))throw new TypeError('orderedPairs는 [기준, 값]으로 이루어진 배열이어야 함');
 const references=models.map(line=>pairParts(pairs,line,undefined,column)).filter(m=>m.parts);
 const match=pairParts(pairs,heard,references,column);
 if(match.missing)return match.missing;
 for(const [i,part] of match.parts.entries()){
  if(choices(pairs[i][0]).includes('버튼')&&choices(pairs[i][1]).some(term=>numberText(term)==='1번')){
   const role=buttonRole(part);
   const oppositeRole=role==='count'?'identifier':'count';
   if(role&&references.length&&references.every(ref=>buttonRole(ref.parts[i])===oppositeRole))return pairLabel(pairs[i]);
  }
  // '예약자는 20명입니다'는 예약 총원을 말한다. '예약자는 20명이 왔습니다'는 참석 수다.
  const statesTotal=termHits(pairs[i][1],part).some(hit=>quantityStatementEnd.test(part.slice(hit.end).trim()));
  const sameRole=references.filter(ref=>ref.relative[i]===match.relative[i]&&match.roles[i].some(role=>
   ref.roles[i].includes(role)||(role==='subset'&&ref.roles[i].includes('amount'))||
   (role==='amount'&&(ref.roles[i].includes('subset')||(statesTotal&&ref.roles[i].includes('population'))))));
  if(!sameRole.length)return pairLabel(pairs[i]);
  const word=contraryWord(sameRole[0].parts[i],part,sameRole.slice(1).map(m=>m.parts[i]));
  if(word)return word;
 }
 return null;
}
// 두 수량을 이미 답한 뒤 한 문장으로 그 차이를 설명한 경우다. 기준·대상·단위가
// 확정되면 차이를 계산한다. 이 문장의 '적다'가 본문 속 다른 주어의 '많다'를 뒤집지 않는다.
const simpleQuantity=new RegExp('^(\\d+(?:\\.\\d+)?)('+counters+')$');
const measuredQuantity='\\d+(?:\\.\\d+)?(?:'+counters+')';
const pastCountSubject='(?:이(?:었)?던|였던)\\s+(?:[가-힣]+\\s+)?(?:인원|수량|규모|수)[이가은는]';
const sourceToTarget=new RegExp('^(?<topic>에는|엔|에|은|는)?\\s*(?<source>'+measuredQuantity+')'+
 '(?<link>에서|이었지만|였지만|이었는데|였는데|(?<pastSubject>'+pastCountSubject+'))\\s*(?<current>이번에는|이번엔|올해는)?\\s*'+
 '(?<direction>늘어난|줄어든)?\\s*(?<total>'+measuredQuantity+')'+nounEnd,'u');
const deltaToTarget=new RegExp('^\\s*(?:대비|보다|에\\s*비(?:해|하여))\\s*(?<delta>'+measuredQuantity+')'+
 '(?:이|가)?\\s*(?:더\\s*)?(?<direction>늘어난|줄어든)\\s*(?<total>'+measuredQuantity+')'+nounEnd,'u');
const destinationChange=/^(?:(?:으)?로|[이가]\s*되(?:게|도록))\s*(늘|증가|줄|감소)(?:(어난|어든|어|려|해|한|(?:었|했)(?:습니다|어요|다))(?=[\s.,!?]|$))?/;
const changeAfterNumber=/^(?:[이가]\s*(?:(?:[가-힣]+(?:로|히|게)|더|만큼|씩)\s+)*|\s*(?:(?:더|만큼|씩)\s*)?)(?:늘|줄|증가|감소)/;
const columnObject=new RegExp('^(?:에는|엔|에|은|는)?\\s*(?:(?<total>총|모두)\\s*)?'+
 '(?:(?<amount>'+measuredQuantity+')|(?<reference>그\\s*(?:인원|수량|수)))(?:만[을를]?|[을를]|(?<resultCase>(?:으)?로)|(?=[\\s,，]|$))\\s*(?:그대로\\s*)?(?<verb>[가-힣]+)?','u');
const nominalCount=new RegExp('^(?:에는|엔|은|는|의)?\\s*(?:(?:최종\\s*)?(?:모집\\s*)?인원(?:수)?[은는이가]\\s*)?(?<amount>'+measuredQuantity+')(?:입니다|이에요|예요|이다)(?=[\\s.!?,，]|$)','u');
const currentChange=new RegExp('^(?:에는|엔|에|은|는)?\\s*(?<delta>'+measuredQuantity+')(?:[을를])?\\s*(?:더\\s+)?(?<verb>늘려|줄여|증가시켜|감소시켜)\\s+','u');
const objectActions=new RegExp(measuredQuantity+'[을를]\\s+([가-힣]+(?:\\s+[가-힣]+){0,2})','gu');
function actionStem(verb){
 return verb?.match(/^([가-힣]+?)(?:합|하|했|해|할|한|함)[가-힣]*$/)?.[1]||
  verb?.match(/^([가-힣]+?)(?:겠|았|었)?(?:습니다|습니까|어요|아요|는다|다|는|고요?|지|기로|을(?:게요)?|지만|는데)$/)?.[1];
}
function modelActions(models){
 // 모범에서 수량을 목적어로 취하는 동사만 뽑아 원고와 받아쓰기에 같은 기준을 쓴다.
 return new Set(models.flatMap(model=>[...model.matchAll(objectActions)]
  .map(hit=>hit[1].split(/\s+/).map(actionStem).find(Boolean)).filter(Boolean)));
}
// 목적 표현은 이 칸의 모범·허용 대사에서 의도 동사로 쓰인 핵심 말과 그 별칭이다.
function modelGoals(spec,models){
 return (spec.keys||[]).filter(key=>models.some(model=>model.includes(key.word+'하고자')||model.includes(key.word+'하려고')))
  .flatMap(key=>[key.word,...(key.alts||[])]);
}
function columnAction(actions,amount,verb){
 const stem=actionStem(verb);
 return actions.has(stem)||amount?.endsWith('명')&&actions.has('모집')&&['뽑','선발','받','확정','결정','정'].includes(stem);
}
// '모집할지도' 같은 미완결 술어는 실제 정정의 근거가 아니다. 선택한 모집 동사의 활용을 확인한다.
const statedEnding=/^(?:합니다|했습니다|하였습니다|하겠습니다|해요|했어요|하겠어요|한다|했다|하겠다|습니다|았습니다|었습니다|겠습니다|아요|어요|았어요|었어요|겠어요|는다|다|았다|었다|겠다|(?:할|을)게요|(?:하)?지만|(?:하)?는데)$/u;
const linkedEnding=/^(?:하고|하며|했으며|하였으며|고|으며|았으며|었으며|하고요|고요|(?:하)?지만|(?:하)?는데)$/u;
// 같은 모집 동사라도 '할 것이다'는 서술이고 '할 것 같다'는 추측이다. 결정 동사도 평서로 끝나야 한다.
const declaredFuture=/^\s*(?:(?:예정|계획|것)(?:입니다|이에요|이다|이고|이며)|겁니다|거예요|거다|거고요?)(?=[\s.!?,，…]|$)/u;
const declaredDecision=/^\s*(?<when>(?:[가-힣\d]+\s+)*?)(?:정|결정|확정)?(?:(?:했|하였|됐|되었)(?:습니다|어요|다|고요?|으며)|합니다|한다|하고|하며|하겠(?:습니다|어요|다)|할\s+(?:예정|계획)(?:입니다|이에요|이다))(?=[\s.!?,，…]|$)/u;
const declaredResult=/^\s*(?:됐|되었)(?:습니다|어요|다|고요?|으며)(?=[\s.!?,，…]|$)/u;
const guessBefore=/(?:^|[\s,，])(?:아마(?:도)?|어쩌면)(?=[\s,，]|$)/u;
// 인용·추정의 내용절 또는 수요가 변했다는 서술이 있어야 '아마'를 그 절에 귀속한다.
// 장소·시기·수단에 붙은 '…기에/…해서'만으로 뒤 모집 수의 추측을 해제하지 않는다.
const endOfReason=/(?:[가-힣]+\s+(?:(?:것(?:으로)?|거라고|것이라고)\s+(?:같(?:아(?:서)?|기에|으니(?:까)?)|보(?:이(?:기에|므로|니까)|여(?:서)?)|(?:생각|예상|판단)(?:해(?:서)?|돼서|되(?:고|며|기에|므로)|되어(?:서)?))|듯(?:해(?:서)?|\s+보여(?:서)?)|테니(?:까)?)|(?:많|적|늘|줄|높|낮)(?:[아어](?:서)?|으니(?:까)?|기에|으므로))(?=[\s,，]|$)/u;
// 국립국어원 한국어 학습용 어휘 목록의 기초 부사(strata/topik-i.words.json)와 일반 정도 표현.
// '행사장 크기'의 행사장은 명사이고 '예상보다 크기'의 예상보다는 비교 부사어다.
// 학습 어휘에서 -로 자체로 등재된 부사와 정도 부사의 -로형. '통로'처럼 통째로 명사인 말과 구별한다.
const sizeAdverbs=new Set('바로 서로 똑바로 그대로 스스로 제대로 주로 별로 새로 따로 정말로 절대로 함부로 실제로 대체로 의외로 참으로 진짜로'.split(' '));
const degreeWords=new Set('더 덜 좀 조금 약간 매우 꽤 제법 몹시 훨씬 비교적 상당히 다소 무척 정말 아주 너무 가장 더욱 더더욱 점점 점차 유독 도통 한층 한결 워낙 유달리 거의 크게 조금씩 너무나 엄청 한참 그만큼 그다지 제일 다소간 참 단연 진짜'.split(' '));
const guessAfter=new RegExp(String.raw`^[ \t,，]*(?:[.…]+\s*)?(?:아마(?:도)?|어쩌면)(?:요|\s+(그렇습니다|그럴\s+수(?:도)?\s+있(?:겠?(?:습니다|어요|다)|다고\s+(?:(?:생각|예상|추측|추정|짐작|판단)[가-힣]+|봅니다|봐요|본다|보[가-힣]+|여(?:깁니다|겨요|긴다|기[가-힣]+))|을\s+(?:듯(?:합|하|해|했|싶)[가-힣]+|것\s+같[가-힣]+(?:\s+(?:하|합|해)[가-힣]*)?))|그럴\s+(?:가능성|여지|개연성)(?:이|은|도)?\s+(?:(?:${[...degreeWords].join('|')}|[가-힣]+(?:적으로|하게|히|스레)|(?:어느|일정|상당|그|이|저|얼마)\s*정도)(?:는|도|나|쯤)?\s+)*(?:있|남|높|큽|크)[가-힣]+|그럴지(?:도)?\s*모(?:릅니다|르겠습니다|르겠어요|른다)|그럴\s+(?:겁니다|것입니다|거예요|것이에요)|그[런럴]\s*것\s*같[가-힣]+(?:\s+(?:하|합|해)[가-힣]*)?))?[ \t]*([.!?…]|$)`,'u');
const nextRowLead=/^[\s,，]*(?:(?<subject>(?:(?:실제|전체)\s+)?(?:[가-힣]+\s+){0,2}[가-힣]+(?:\s+(?:인원|수)){0,2})[이가]\s+(?:(?<period>(?:[가-힣]+\s+){0,2}[가-힣]+)보다\s+)?(?:(?:더|훨씬|비교적)\s+)?(?:(?<direction>많|적)은|[가-힣]+(?:은|는|던|한))\s*)?$/u;
// ‘희망 인원’은 행사명을 붙여도 같은 지표다. 특정 행사의 참석 인원은 이미 온 사람을 센다.
const participantCount=/^(?:전체|실제)?(?:(?:시식(?:회)?(?:의)?|모집)?(?:신청|지원|희망|모집)(?:자|인원)?|(?:시식(?:회)?(?:의)?|모집)?(?:학생|수강생|사람|인원)|수요)(?:수)?$|^(?:모집)?(?:참가|참여|참석)(?:자|인원)?$/u;
// 연결절 뒤에서 다시 가리킨 대상이 바로 앞의 모집 수 또는 결정이어야 해당 행의 상태를 바꾼다.
const countReference=/^(?:그|이|해당)\s*(?:모집\s*)?(수치|인원|숫자|수|결정|계획)(?:은|는|이|가|을|를)?(?=[\s,.!?，…]|$)\s*/u;
const repeatedCount=new RegExp('(?:^|[\\s,，])'+countReference.source.slice(1),'gu');
const comparedColumn=/^(?<period>[가-힣]+(?:\s+[가-힣]+)*)보다(?:는|도)?\s*(?:더\s*)?(?<direction>많|적)(?:습니다|다|아요|어요)(?=[\s.,!?，…]|$)/u;
const omittedDecision=/^(?:(?:모집\s*)?(?:결정|계획)(?:은|는|이|가|을|를)\s+)?/u;
// 시간 표현만 건너뛴다. '지난주 금요일 밤에'와 달리 '지난주 운영진 회의는'에는 새 대상이 있다.
const periodEnding=/(?:마지막\s*날|말일|하순|말)/u;
const timePosition=new RegExp('(?:'+periodEnding.source+'|이전|이후|직전|직후|초순|중순|초|중|안|내|때)','u');
const timeParticle=/(?:(?:쯤|무렵|경|께)?(?:에서|에|엔|으?론|으?로|부터|까지)?)(?:은|는|도|만|야)?/u;
const endOfPeriod=new RegExp('^\\s*'+periodEnding.source+timeParticle.source+'(?=$|\\s)','u');
const datedWord=/(?:(?:지난(?:번)?|저번|이번|직전|다음)\s*(?:주말|주|달|해|학기)|오늘|어제|그저께|그제|엊그제|내일(?:모레)?|모레|이따(?:가)?|[월화수목금토일]요일|오전|오후|새벽|밤|저녁|낮|아침|\d{1,2}\s*시(?:\s*(?:반|\d{1,2}\s*분))?|(?:하루|이틀|사흘|나흘|닷새|\d+\s*일)\s*전)/u;
const meetingPlaceOrTime=/(?:(?![가-힣]+[은는이가을를]\s)[가-힣]+\s+){0,2}(?:회의|모임|상담)(?:에서(?:는|도)?|\s+때(?:에(?:는|도)?|는|도)?)/u;
const meetingAt=new RegExp('(?:(?:지난(?:번)?|저번|이번|직전|(?:다다음|다음)(?:\\s*번)?)(?:에)?\\s+(?:(?:있을|열릴|예정된|있었던|열린)\\s+)?)?'+meetingPlaceOrTime.source,'u');
const previousMeetingAt=new RegExp('(?:^|\\s)(?:지난(?:번)?|저번|직전)\\s+'+meetingPlaceOrTime.source,'u');
// '이번 주 안'은 하나의 시간구다. 날짜 없는 '안 정했습니다'의 안은 부정 부사다.
const datedPosition=new RegExp(datedWord.source+timeParticle.source+'\\s*'+timePosition.source+timeParticle.source,'u');
const datePart=new RegExp(datedPosition.source+'|'+datedWord.source+timeParticle.source+'|'+meetingAt.source,'u');
const dateInModifiers=new RegExp('(?:^|\\s)(?:'+datePart.source+')(?=\\s)','gu');
const commentPrefix=new RegExp('^[\\s,，]*(?:(?:'+datePart.source+'|(?:지금|이제|현재|이미|방금|결국|계속|이\\s*자리에서|(?:여기|이곳)(?:에)?서)(?:은|는|도)?)\\s+)*','u');
const agentPhrase=/^(?:(?![가-힣]+(?:[은는이가을를]|에서|에)\s)[가-힣]+\s+){0,2}[가-힣]+[이가]\s+/u;
// 주격 명사구 뒤 첫 처분 동사의 태를 본다. 뒤 사건의 능동 동사가 앞 피동 동사의 주어를 지울 수 없다.
const dispositionVoice=/(?:확정|결정|취소|철회|보류|유보|정)(?:(?<active>하|할|합|했)|되|됐|된|될|됩)|(?<transitive>(?:결정|확정)을\s*내리)|(?:결정|확정)이\s*(?:나|내려지)/u;
const relativeTimeClause=/(?:^|\s)[가-힣]+[이가을를]\s+(?:(?![가-힣]+[은는을를]\s)[가-힣]+\s+)*?[가-힣]+(?:는|은|던|한|할|될|릴)\s+(?=다음|이번|날|때|후|뒤|시간|예정|회의|주|달)/u;
// 미정 술어가 평서로 끝나거나 상태를 꾸미는 경우만 센다. '미정인 장소'에서 장소의 상태를 모집에 옮기지 않는다.
const stateEnding=/(?:입니다|이에요|예요|이다|이?라(?:서)?|여서|이므로|이기\s+때문에|인데|이지만|이고|이며)/u;
const decisionState=/(?:(?:검토|논의)(?:하는)?\s*중|미(?:정|확정|결정)|(?:확정|결정)(?:[하되]기)?\s*전)/u;
const notYet=/(?:(?:(?:아직(?:까지)?|(?:지금|이제)(?:까지|껏)|여태(?:까지|껏)?)(?:도|는|은)?|여전히)\s*)?(?:(?:단\s+)?(?:한|1)\s*번도\s+)?/u;
const pendingPredicate=new RegExp('(?:'+/확실하|정하|확정[되하]|정해지|결정[되하]/u.source+'|(?:결정|확정)이\\s*'+
 notYet.source+'(?:나|내려지)|(?:결정|확정)을\\s*'+notYet.source+'내리)지(?:는|도)?\\s*'+notYet.source,'u');
const continuedState='(?:(?:상태|상황)'+stateEnding.source+'|채(?:로)?(?=\\s))';
const pendingContinuation=new RegExp('^(?:'+notYet.source+'(?:최종(?:적으로)?\\s+)?(?:'+
 decisionState.source+'(?:'+stateEnding.source+'|인\\s+'+continuedState+')|'+
 /(?:검토|논의)하고\s*있(?:습니다|어요|다)|(?:결정|확정)(?:이|을)?\s*안\s*(?:됐|되었|했|하였)(?:습니다|어요|다)/u.source+'|'+
 pendingPredicate.source+'(?:'+/않(?:았(?:습니다|어요|다|지만|으나|는데|으므로|기(?:에|\s+때문에))|습니다|으나|지만|아서|으므로|기\s+때문에)|못(?:했(?:습니다|어요|다|지만|으나|는데|으므로|기(?:에|\s+때문에))|합니다|하나|하지만|해서|하여(?:서)?|하므로|하기\s+때문에)/u.source+'|(?:않은|못한)\\s*'+continuedState+'))|'+
 /(?:아직(?:도|은)?\s*초안에(?:만)?|초안에만)\s*(?:적[힌은]|(?:적어|써)\s*(?:둔|놓은)|쓴|기재된)\s*(?:수치|인원|숫자|수)(?:입니다|이에요|이다)/u.source+')(?=[\\s.!?,，…]|$)','u');
const cancelledDecision=/^(?:취소|철회|보류|유보)(?:했|하였|됐|되었)(?:습니다|어요|다)(?=[\s.!?,，…]|$)/u;
const revisedDecision=/^(?:변경|수정|조정)(?:했|하였|됐|되었)(?:습니다|어요|다)(?=[\s.!?,，…]|$)/u;
const deniedCancellation=/^(?:취소|철회|보류|유보|변경|수정|조정)하지\s*않았(?:습니다|어요|다)(?=[\s.!?,，…]|$)/u;
const reconsidering=/^(?:(?:아직|다시|조금|한번|더|좀)\s+)*(?:(?:살펴보|재?검토하|논의하|고민하)겠(?:습니다|어요|다)|(?:살펴볼|(?:재?검토|논의|고민)할)\s+(?:예정|계획|겁니다|거예요|것입니다|거다)|(?:취소|철회|확정|결정)할지)/u;
// '다음 상담에서 확정합니다'의 일정은 결정하기로 한 때다. 같은 때를 붙인 완료형은 이미 정했다는 진술이다.
const confirmationTense=/(?:^|\s)(?<verb>확정|결정|정)?(?<ending>합니다|한다|하고|하며|하겠(?:습니다|어요|다)|할\s+(?:예정|계획)(?:입니다|이에요|이다))$/u;
// ‘바로’는 확정 동사뿐 아니라 ‘일주일 뒤’를 꾸밀 수도 있다. 실제 장소나 현재 진행 중인 회의라는 근거가 필요하다.
const placeOwner=/(?:이|우리|저희|교내|중앙|시립|구립|국립|[가-힣]*(?:학교|대학|학과|운영진|동아리|학생회|위원회|연구소|도서관|센터|팀))(?:의)?\s+/u;
const placeName=/(?:여기|이곳|자리|현장|집|[가-힣]*(?:실|관|당|카페|로비|부스|센터|학교|대학|기관|회사|사무소|연구소|학원|건물|회의장|행사장|운동장))/u;
const currentSite=new RegExp('(?:'+placeOwner.source+')*(?:(?:옆|앞)\\s+)?'+placeName.source+'|'+
 /(?:[가-힣]+[이가]\s+)?(?:있는|머무는|앉은)\s+[가-힣]+/u.source,'u');
// ‘차기 운영진의’는 회의를 여는 사람을 가리키고, ‘이번에 열린’은 이미 열린 회의를 가리킨다.
const ownerTerm=/(?:차기|신임|전임|후임|현임)\s+/u;
const roleNoun=/(?![가-힣]+(?:에서|부터|까지|하는|되는|했던|하던)\s)[가-힣]+\s+/u;
const ownerEnd=/(?:(?!(?:회의|강의)\s)[가-힣]+의|[가-힣]+[이가]\s+(?:주관|주최|진행|소집|운영|개최)하(?:는|던))\s+(?=[가-힣])/u;
const meetingOwner=new RegExp(ownerTerm.source+'(?:'+roleNoun.source+')*?'+ownerEnd.source,'u');
const underwayMeeting=/(?:진행\s+중인|(?:이번에|이미|막|방금)\s+(?:열린|연|시작된|개최된|소집된))\s+/u;
// '바로 이 (꾸밈말)* 회의에서'. '차기 가의 차기 가의'는 소유자 둘로도 하나로도 읽히므로 정규식 반복으로 맞추면 계산이 지수로 는다.
// 낱말 위치와 상태(소유자 밖·안)를 한 번씩만 지나며 같은 표현을 맞춘다.
const currentMeetingStart=/^바로\s+(?:이|진행\s+중인)\s+/u;
const [stickyOwnerTerm,stickyRoleNoun,stickyOwnerEnd,stickyPlaceOwner,stickyUnderway,stickyMeetingEnd]=
 [ownerTerm,roleNoun,ownerEnd,placeOwner,underwayMeeting,/(?:회의|모임|상담|수업)에서(?:는|도)?$/u].map(part=>new RegExp(part.source,'uy'));
const meetingSteps=[
 [[stickyPlaceOwner,0],[stickyUnderway,0],[stickyOwnerTerm,1]],
 [[stickyRoleNoun,1],[stickyOwnerEnd,0]],
];
function inCurrentMeeting(timing){
 const start=currentMeetingStart.exec(timing);
 if(!start)return false;
 const queue=[[0,start[0].length]],seen=[new Set([start[0].length]),new Set()];
 for(const [state,at] of queue){
  if(state===0){
   stickyMeetingEnd.lastIndex=at;
   if(stickyMeetingEnd.test(timing))return true;
  }
  for(const [step,next] of meetingSteps[state]){
   step.lastIndex=at;
   if(!step.test(timing)||seen[next].has(step.lastIndex))continue;
   seen[next].add(step.lastIndex);
   queue.push([next,step.lastIndex]);
  }
 }
 return false;
}
const immediatePlace=new RegExp(/^(?:(?:지금|즉시|바로|이제|현재|(?:여기|이곳)(?:에)?서|이\s*자리에서|그대로)(?:은|는)?\s*)+$/.source+
 '|^바로\\s+(?:'+currentSite.source+')에서(?:는|도)?$','u');
const explicitPresentPlace=/^(?:바로\s+)?(?:지금|현재)(?:은|는)?\s+([가-힣\d]+(?:\s+[가-힣\d]+)*)에서(?:는|도|만)?$/u;
const displacedDate=new RegExp(/(?:^|\s)(?:(?:다다음|다음|지난|저번|직전|이번)(?:\s*(?:번|날|주말|주|달|해|학기))?|차기|차후|추후|향후|이따(?:가)?|나중|곧|어제|내일(?:모레)?|모레|내주|내달|내년|[월화수목금토일]요일)/u.source+
 timeParticle.source+'(?:의)?(?=\\s|$)','u');
const relativeInterval=/(?:^|\s)(?:[가-힣\d]+\s*(?:일|주일|주|달|개월|년|학기|시간|분)|하루|이틀|사흘|나흘|닷새|며칠|얼마|잠시|조금)\s*(?:뒤|후|전|이후|이전)(?:에|의|부터|까지)?(?=\s|$)/u;
const eventNotPresent=/(?:^|\s)(?:[가-힣]+(?:될|릴)|재?(?:참석|개최|주최|주관|주재|진행|소집|방문|시작|개회|속개|재개|폐회|종료|중단|연기|취소)할|갈|있을|끝날|모일|예정된|예정인|끝난|종료된|취소된|폐회한|폐회된)(?=\s|$)/u;
// 날짜와 관형절을 소유자에게 붙이려면 사람의 동작이라는 근거가 있어야 한다.
// '내일 출국할 선배의 회의'는 선배가 출국하고 '곧 열릴 운영진의 회의'는 회의가 열린다.
const personalOwner=/(?:선배|후배|친구|동료|교수|선생|학생|직원|담당자|참가자|지원자|신청자|발표자|운영진|임원|회원|위원(?:장)?|조장|회장|팀장|실장|학과장|부장|[가-힣]+(?:님|씨))(?:들)?(?:님)?의/u;
// ‘설명회장’에 포함된 ‘회장’만으로 사람이라 단정할 수 없다. 독립 직함이나 기관 이름에 붙은 ‘장’을 본다.
const meetingPerson=new RegExp('^(?:'+personalOwner.source+')$','u');
const chairTitle=/^(?:(?:부)?(?:총|원|교|학|이사)장|교감|[가-힣]*(?:기관|본부|지부|부서|센터|위원회|협회|연구소|병원|대학|도서관)장)$/u;
const personalAction=/(?:(?:다시|또다시|또)\s+)?(?:떠날|맡은|재?(?:부임|취임|퇴임|이임|은퇴|출근|퇴근|출퇴근|출국|입국|귀국|복귀|이사|입학|졸업)할)/u;
// '퇴임할 교장의'에서 퇴임 날짜는 교장의 일정이다. 소유자의 직함을 미리 열거할 필요가 없다.
const timeHead=/(?:날|날짜|이튿날|당일|때|시간|시간대|무렵|시점|시기|순간|즈음|직후|직전)/u;
// 소유자 앞의 '시식 행사'는 명사구다. '선배를 위해 열릴'과 '귀국할 날'은 회의를 꾸미는 별개의 절이다.
const futureEventDate=/(?:내일(?:모레)?|모레|(?:다다음|다음)\s*(?:주말|주|달|학기)|곧)/u;
const ownerModifier='(?:(?!(?:'+timeHead.source+'|'+futureEventDate.source+timeParticle.source+'|위해(?:서)?|[가-힣]+(?:의|에서|에게|으로|할|될|릴|하는|되는|하던|열린))\\s)[가-힣]+\\s+)*?';
const ownerTitle='(?:'+ownerModifier+personalOwner.source+'|[가-힣]+의)';
const ownedLocation=new RegExp('^'+ownerTitle+'\\s+(?:[가-힣]+\\s+)*[가-힣]+에서(?:는|도|만)?(?=\\s|$)','u');
const relativeOwner=new RegExp('(?<![가-힣0-9])(?:'+displacedDate.source+'\\s+)?'+personalAction.source+'\\s+(?!'+timeHead.source+'의\\s)'+ownerTitle+'\\s+(?=[가-힣])','u');
const meetingOfOwner=new RegExp('(?:^|\\s)(?:(?<object>[가-힣]+)[을를]\\s+)?[가-힣]*(?:할|하실)\\s+'+ownerModifier+personalOwner.source+'\\s+(?<event>회의|모임|상담|수업|강의)(?=\\s|$)','u');
const scheduledMeeting=new RegExp(eventNotPresent.source+'\\s+(?:'+ownerTitle+'\\s+)?(?:회의|모임|상담|수업|강의)\\s*$','u');
// '다음 주에 열리는 운영진의 회의'의 날짜는 회의의 일정이다. 앞서 나온 사람의 동작과 따로 읽는다.
// 조사로 표시한 방식·장소와 부사는 주관 대상에 영향을 주지 않는다. '마치고' 같은 연결 술어에서 끊는다.
const eventAdverb=/(?:[가-힣]+(?:로|에서|하게|히)(?:만|도|는)?|먼저|다시|미리|함께|직접)/u;
const stockObservationModifier=new RegExp('^(?:(?:'+eventAdverb.source+'|모두|전부|전량|다)\\s+)+','u');
const eventObject=new RegExp(/(?:^|\s)(?<other>다른\s+)?(?<name>[가-힣]+?)(?<particle>만(?:은|을|이)?|[을를은는도])/u.source+'(?:\\s+'+eventAdverb.source+')*\\s*$','u');
const datedMeeting=new RegExp('(?:^|\\s)'+futureEventDate.source+timeParticle.source+'(?:\\s+'+eventAdverb.source+')*'+
 '\\s+(?:열리(?:는|게\\s+될)|열릴|(?:재?개최|개회|시작|소집|진행)(?:되는|될)|(?<active>(?:재?개최|주재|주최|주관|소집|개회)(?:할|하실)))\\s+(?:(?<owner>'+ownerTitle+')\\s+)?(?:회의|모임|상담|수업|강의)$','u');
// 관형절이 끝난 뒤의 '시식 행사 담당자'는 한 사람이다. 담당자의 업무에 '시식 행사'를 더하지 않는다.
const datedOwnerSite=new RegExp('^(?:'+displacedDate.source+'|'+relativeInterval.source+')\\s+(?<activity>(?:[가-힣\\d]+\\s+)*[가-힣]*(?:할|하실|될|지을|설|샐|새울|허물|세울|열|을))\\s+(?:(?<owner>'+ownerTitle+')\\s+)?(?:(?:개인|기존|공동|작은|큰|새)\\s+)?(?<site>'+placeName.source+')$','u');
const physicalSite=new RegExp('^'+placeName.source+'$','u');
const workAtSite=/(?:^|\s)(?:(?:[가-힣]*(?:근무|야근|숙직|당직|밤샘)|일)(?:[을를]\s+)?(?:할|하실)|밤(?:을\s+)?(?:샐|새울)|당직(?:을\s+)?설)$/u;
const futureSiteChange=/(?:^|\s)(?:[가-힣]*(?:개관|공사|신축|건설|철거|보수|수리|증축|준공|폐관|폐쇄)(?:할|될)|지을|허물|세울|문을\s+열)$/u;
function physicalOwnerTiming(place){
 const owned=place.trim().match(datedOwnerSite);
 if(!owned)return null;
 const {activity,owner,site}=owned.groups;
 if(displacedDate.test(activity)||relativeInterval.test(activity)||otherClause.test(activity))return null;
 if(!owner)return futureSiteChange.test(activity)?'scheduled':null;
 if(workAtSite.test(activity))return 'current';
 if(!personalOwner.test(owner))return null;
 const object=activity.match(/(?:^|\s)([가-힣]+)[을를]\s+(?:[가-힣]+\s+)*[가-힣]+$/u)?.[1];
 // '식당 문을 열 담당자의 사무실'에서 내일 여는 곳은 식당이고 지금 확정하는 곳은 사무실이다.
 const doorOf=activity.match(/(?:^|\s)([가-힣]+?)(?:의)?\s+문을\s+열$/u)?.[1];
 if(doorOf&&physicalSite.test(doorOf)&&doorOf!==site)return 'current';
 // '행사를 준비할 담당자의 연구실'에서 준비의 목적어는 이미 행사다.
 if(object&&object!==site&&!physicalSite.test(object)&&!futureSiteChange.test(activity))return 'current';
 if(futureSiteChange.test(activity))return object&&object!=='문'&&object!==site?'ambiguousOwner':'scheduled';
 if(eventNotPresent.test(activity))return null;
 // '준비할 담당자의 연구실'만으로 연구실 자체의 준비가 끝났는지는 확인하기 어렵다.
 return /(?:할|하실|을)$/u.test(activity)?'ambiguousOwner':null;
}
const meetingAttribution=new RegExp(meetingOwner.source+'|'+underwayMeeting.source+'|'+relativeOwner.source,'gu');
const otherClause=/(?:^|\s)[가-힣]+(?:했고|했으며|했지만|하면|하고서|하더라도|했습니다|합니다)(?=\s|$)/u;
function distinctPlaceObject(place){
 let other=false;
 for(const word of place.trim().split(/\s+/u)){
  const marked=word.match(/^([가-힣]+)([을를])$/u);
  // ‘마을’의 을은 조사가 아니다. 목적격 뒤 관형절은 그 목적어와 함께 장소를 꾸민다.
  if(marked&&Boolean((marked[1].charCodeAt(marked[1].length-1)-0xac00)%28)===(marked[2]==='을')){
   other=!countArgument.test(word);
  }else if(other&&/(?:는|던|한|된|받은|지은|만든)$/u.test(word))other=false;
  else if(/[은는]$/u.test(word)&&reviewTarget.test(word.slice(0,-1)))other=true;
 }
 return other;
}
function presentDecisionPlace(timing){
 if(immediatePlace.test(timing)||inCurrentMeeting(timing))return 'current';
 const located=timing.match(explicitPresentPlace);
 if(!located)return null;
 const meetingDate=located[1].match(datedMeeting);
 if(meetingDate){
  // '다른 수업을 다음 주에 주관하실 교수님의 회의'에서는 주관하는 대상이 이미 수업이다.
  const object=meetingDate.groups.active&&located[1].slice(0,meetingDate.index).match(eventObject);
  if(object){
   // '만/도'로는 주어와 목적어를 확정할 수 없다. 같은 행사나 존칭 주어가 명백한 경우만 그 회의의 일정이다.
   const {name,particle,other}=object.groups;
   const sameEvent=!other&&name===located[1].split(/\s+/u).at(-1);
   const accusative=/[을를]$/u.test(particle);
   // '만이'는 주격을 드러낸다. '만'만 쓰면 주재할 사람이라는 근거가 있어야 한다.
   // '설명회만 주재할 운영진의 회의'에서는 설명회가 주재의 목적어일 수 있다.
   const chair=meetingDate.groups.active.startsWith('주재')&&!other&&
    (particle==='만이'||chairTitle.test(name));
   const markedPerson=!accusative&&(chair||meetingPerson.test(name+'의'));
   // 소유자가 없으면 '위원장만 주재할 회의'의 회의가 바로 주재할 대상이다.
   // '다른 워크숍만 주재할 교수님의 회의'에서는 주재가 교수님의 다른 일정일 수 있다.
   if(!sameEvent&&!markedPerson&&(other||accusative||meetingDate.groups.owner))return 'ambiguousOwner';
  }
  return 'scheduled';
 }
 // ‘지금 …에서’는 임의의 기관·장소·회의 이름을 받는다. 그 이름에 딸린 소유격과 완료된 개회는 일정이 아니다.
 const place=(located[1]+' ').replace(meetingAttribution,' ');
 const ownerTiming=physicalOwnerTiming(place);
 if(ownerTiming)return ownerTiming;
 const meeting=place.match(meetingOfOwner);
 // '발표를 할 선배의 회의'에서 발표는 선배가 한다. 회의 자체를 진행한다고 밝혀야 행사 일정이다.
 if(meeting?.groups.object&&meeting.groups.object!==meeting.groups.event&&!otherClause.test(place))return 'ambiguousOwner';
 if(scheduledMeeting.test(place)&&!otherClause.test(place))return 'scheduled';
 if(eventNotPresent.test(place)||otherClause.test(place)||distinctPlaceObject(place))return null;
 // '내일 발표할 선배의 회의'에서 발표 시점만으로 그 회의가 언제 열리는지는 단정하기 어렵다.
 if(meeting)return 'ambiguousOwner';
 return displacedDate.test(place)||relativeInterval.test(place)?null:'current';
}
// 일정에 붙는 부사격 조사와 미래 시제를 본다. 목적어나 주제가 새로 나온 절은 앞 인원의 확정 일정이 아니다.
const scheduledTime=new RegExp(/(?:에(?:서)?|쯤|까지|후|뒤|때|안으로)(?:야|는|도)?$|[가-힣]+(?:서야|어야|아야)$|(?:^|\s)(?:곧|추후|차후|나중|내일|모레|이따|다음\s+[가-힣]+)$/u.source+
 '|(?:^|\\s)'+datedPosition.source+'$','u');
const futureDisposition=/(?:^|[\s,，])(?:확정|결정|정)(?:하겠(?:다고|다며)|할\s+(?:예정|계획|것|거)(?=$|[이입라]))/gu;
const conditionalRecord=/(?:^|\s)(?:확정|결정|정)(?:되면|하면)(?=[\s,，]|$)/gu;
const afterReview=/(?:^|\s)(?:검토|논의|확정|결정)\s+(?:후|뒤)(?:에)?(?=[\s,，]|$)/u;
const completedResult=/(?:했|하였|됐|되었|었|았|쳤|썼|뒀|놨)(?:습니다|어요|다)[\s,，]*$/u;
const finishedDecision=/(?:확정|결정)(?:(?:을)?\s+(?:(?:이미|벌써|드디어|마침내)\s+)?(?:마쳤|마무리했|끝냈|내렸)|이\s+(?:(?:이미|벌써|드디어|마침내)\s+)?(?:났|내려졌))(?:습니다|어요|다)/u;
const reportedDecision=new RegExp('(?:^|\\s)(?:'+
 /(?:기록|기재|기입|작성|제출|보고|공지|준비|반영|유지)(?:합니다|한다)|(?:기록|기재|기입|작성|제출|보고|공지|준비|반영|유지|확정|결정)(?:했|하였|됐|되었)(?:습니다|어요|다)|(?:적었|썼)(?:습니다|어요|다)/u.source+
 '|'+finishedDecision.source+')(?=[.!?,，…]|$)','u');
const recordPhrase=/((?:신청서|지원서|보고서|문서|서류|명단)에(?:도|는)?)\s+(?:(?:그대로|옮겨|미리|이렇게|다음과\s+같이)\s+)*(?:(?:적어|써)\s*(?:두었|뒀|놓았|놨)|적었|썼|적겠|쓰겠|적)(?:습니다|어요|다)/u;
const writtenRecord=new RegExp(recordPhrase.source+'(?=[.!?,，…]|$)','u');
const writingPhrases=new RegExp(recordPhrase.source+'(?=[\\s.!?,，…]|$)','gu');
const participantActivity=/^(?:(?:모두|다|함께)\s+)*(?:시식|참가|참여)(?:합니다|할\s*수\s*있(?:습니다|어요|다))(?=[.!?,，…]|$)/u;
function guessOnCount(prefix,pairs){
 if(!guessBefore.test(prefix))return false;
 const parts=prefix.split(speechBoundary).at(-1).split(guessBefore);
 if(parts.length===1)return false;
 // ‘행사를 시작하기에 앞서’는 한 덩어리의 시간 표현이다. 그 안의 ‘기에’를 이유 어미로 읽지 않는다.
 const tail=parts.at(-1)
  .replace(/(?:^|[\s,，])(?:그니[까깐]|그러니깐)(?=[\s,，]|$)/gu,' 그러니까')
  .replace(/[가-힣]+기에\s+앞(?:서(?:서)?|선|서는|섰던)(?=[\s,，]|$)/gu,' ');
 // 양보·대조 어미는 그 앞의 술어가 끝났다는 증거다. ‘신청 자료 때문에’와 달리 명사화한 용언도 이유를 진술한다.
 const contrast=/[가-힣]+(?:지만|더라도|는데|은데|으나|니까|므로|[했됐었았였]기에)(?=[\s,，]|$)/u;
 // ‘늘어나기/줄어들기’처럼 수요가 변하는 복합 동사를 인정하되 ‘학기에’ 같은 명사는 남겨 둔다.
 const demand=/[가-힣]*(?:하|되|많|적|있|없|늘|줄|높|낮|몰리|붐비|오|찾|모이|[아어여져려](?:나|들|가|오|지)|[했됐었았였])기(?:\s+때문에|에(?=[\s,，]|$))|(?:선호|증가|감소|집중|신청|참여)(?:해|돼)서(?=[\s,，]|$)/u;
 // '가능성이 크기 때문에' 뒤의 결론은 '모집 인원을', '저희 동아리는' 등으로도 시작한다.
 // 명사 '크기'가 조사 '에'를 취하면 맞추거나 비교하는 다음 술어까지 한 구가 된다.
 const sizePredicate=[...tail.matchAll(/(?:^|[\s,，])(?:(커서|작아서)|(?:크|작)기(\s+때문에|에))(?=[\s,，]|$)/gu)].some(match=>{
  const words=tail.slice(0,match.index).trim().split(/\s+/u);
  const subject=words.findLastIndex(word=>/[가-힣][이가은는]$/u.test(word));
  const last=words.at(-1);
  // '저희의 예상보다'에서 비교 기준 전체를 받는 조사는 마지막 어절에 있다.
  const adverb=last?.replace(/(?:도|는|만)$/u,'');
  const manner=sizeAdverbs.has(adverb)||adverb?.endsWith('로')&&degreeWords.has(adverb.slice(0,-1))||
   /^(?:예상|기대|예정|계획|전망|예측|계산|생각|짐작|우려|추측)대로$/u.test(adverb);
  const degree=degreeWords.has(last)||degreeWords.has(adverb)||manner||/(?:(?:보다|만큼|(?:이상|이하|외|밖|안팎|정도|수준|배|갑절|곱절|적)(?:으)?로)(?:도|는|만|이나)?|하게|히|스레)$/u.test(last)||
   /^(?:비해|비하여|견줘|견주어)$/u.test(last);
  if(subject<0)return Boolean(match[1]&&degree); // '신청 규모 더 커서'처럼 조사를 생략한 구어
  // '모집 인원은 행사장 크기'에서 행사장은 크기를 꾸미는 명사다.
  if(!match[1]&&subject<words.length-1&&!degree)return false;
  if(match[1]||match[2].trim()==='때문에')return true;
  const after=tail.slice(match.index+match[0].length);
  const row=rowAnchors(pairs,after)[0];
  if(!row)return false;
  // '크기에 맞춰'와 '크기에 이번 행사에 대해'의 '맞춰/대해'가 받는 명사는 다르다.
  for(const word of after.slice(0,row.at).trim().split(/[\s,，]+/u)){
   if(/^(?:[가-힣]*(?:맞[춰추게는지]|걸맞|알맞|적합|비례|의존|상관|근거|기초|준하)|따(?:라|른|르)|비(?:해|하)|대(?:해|한)|관(?:해|한))/u.test(word))return false;
   // '대략 맞춰'에서는 부사가 사이에 들어가도 크기가 기준이다. 새 조사구나 절이 시작되면 거기서 멈춘다.
   if(/(?:에서|에게|한테|보다|에|에는|에도|에서의|으로|로|은|는|께|을|를|과|와|지만|면서|므로|기에)$/u.test(word))break;
  }
  return true;
 });
 // 독립 술어 뒤의 결론 접속어는 '상황에 따라서'와 달리 새 진술을 연다.
 const conclusion=/(?:^|[\s,，])(?!(?:그리고|그러니까|따라서|그러므로|그래서)(?=[\s,，]))[가-힣]+(?:고|며|므로|기에|지만|니까|[아어해]서)[\s,，]+(?:따라서|그러므로|그래서|그러니까)(?=[\s,，]|$)/u;
 const predicates=tail.replace(/(?:^|\s)(?:그러니까|그러므로)(?=[\s,，]|$)/gu,' ');
 const tendency=/(?:^|\s)(?:편|셈)이(?:기\s+때문에|기에|므로)(?=[\s,，]|$)/u;
 return !(contrast.test(predicates)||demand.test(tail)||sizePredicate||tendency.test(tail)||endOfReason.test(tail)||conclusion.test(tail));
}
function decisionTiming(modifiers){
 // 확정 방법이나 정도를 말하는 부사는 시점과 독립적이다.
 return modifiers.replace(/(?:^|\s)(?:최종|정식으로|새로|새롭게|재차|거듭|다시금|(?:또\s*)?다시(?:\s+(?:한|1)\s*(?:번|차례)(?:만(?:\s+더)?|\s+더)?)?|(?:(?:딱|단|정확히|오직)\s+)?(?:한|1)\s*(?:번|차례)(?:만(?:\s+더)?|\s+더)|[가-힣]+(?:적으로|히|하게))(?=\s|$)/gu,' ').trim();
}
// 목적격 명사구에 직접 이어지는 검토·열람·경유 동사까지 한 절이다. 뒤에 다시 나온 목적어와 지속되는 주제는 남긴다.
const afterProcedure=/(?:직후|뒤|후|다음)(?:에(?:야|는|도)?|엔|부터|까지)?/u;
// '장소를 정했고'의 장소는 다음 행의 결정 대상이다. '비용을 정한 직후'의 비용은 앞서 끝난 결정의 목적어다.
const directDecisionStem=/(?:(?:확정|결정|정|취소|철회|보류|유보|변경|수정|조정)(?:하|한|할|했|해|되|됐)|잡(?:았|고|은|으며))/u;
const completedProcedure='[가-힣]*(?:은|한|낸|친|본|들은|살핀|거친|난)\\s+'+afterProcedure.source;
const procedureVerb=new RegExp('(?!'+directDecisionStem.source+')(?:'+
 /(?:바탕|토대|근거|기준|참고)(?:으)?로|[가-힣]+고\s+나서|거쳐(?:서)?|통해(?:서)?|살펴(?:서)?|[가-힣]*(?:보|읽|받|듣|찾|살피|거치|마치|끝내)(?:고(?:서)?|며|면서)/u.source+
 '|'+completedProcedure+'|'+
 // '신청서를 활용해서', '학생 의견을 모으고'에서 연결 어미로 끝난 술어는 앞 목적어를 이미 취했다.
 /[가-힣]+(?:해서|하여|하며|하면서|고(?:서)?)/u.source+'|'+
 /(?:검토|논의|확인|참고|점검|검사|열람|대조|작성|반영)해/u.source+')','u');
const procedureObject=new RegExp('(?:^|[\\s,，])[가-힣]+[을를]\\s+(?:(?:먼저|다시|미리|함께|직접|[가-힣]+(?:히|하게|에서|대로))\\s+)*'+procedureVerb.source+'(?=[\\s,，]|$)','gu');
const datedProcedure=new RegExp('^(?=\\s+[가-힣]*(?:서|표|자료|기록|메모|명단|현황|통계)[을를]\\s)'+procedureObject.source,'u');
const quoteLink=/(?<=지만|면서|했고|했으며|이며|이고)[\s,，]+/u;
const reviewTarget=/^(?:[가-힣]*(?:장소|후보지|예정지|일정|예산|메뉴|방식|안건|계획|날짜|비용|금액)|시간|시간대|품목|회의실|강의실)$/u;
const reviewPhrase=new RegExp('(?:^|[\\s,，])([가-힣]+)[을를]\\s+(?:(?:먼저|다시|미리|함께|직접|[가-힣]+(?:히|하게|에서|대로))\\s+)*'+
 '((?:검토|논의|심사|점검|조정)(?:(?:하는|하고\\s*있는)?\\s*중(?:이며|이고)|하고\\s+있(?:으며|고))|'+completedProcedure+'|'+procedureVerb.source+')(?=[\\s,，]|$)','gu');
const countArgument=/^(?:(?:모집|최종)\s*)?(?:인원|수치|숫자|정원|수)[은는을를](?=[\s,，]|$)/u;
const recruitmentPlan=/(?:모집|인원)(?:(?:의|을|를)?\s*재?(?:조정|변경|배정|확정|증원|감원)(?:할)?)?\s*계획$/u;
function namesRecruitmentPlan(text){
 // '모집 인원 확대 계획'은 '인원'이 뒤의 계획을 꾸미는 명사구다. '인원을 검토하고 시식 장소 계획'은 두 절이다.
 if(recruitmentPlan.test(text))return true;
 const compound=text.match(/(?:^|\s)(?:모집\s*)?인원(?:수)?(?:의)?\s*([가-힣\s]+)계획$/u);
 if(!compound)return false;
 return compound[1].trim().split(/\s+/u).every(word=>!reviewTarget.test(word)&&
  !/^(?:이|가|은|는|을|를|과|와)$|(?:[을를]|에서|하고|했고|해서|하면서|지만|위한|거친)$/u.test(word));
}
function quotedDecisionFrame(text,independentEntry){
 // 별도로 모집 수를 기입한 경우, 검토하던 장소·일정은 미래 결정의 대상이 될 수 있다.
 // '신청 현황을 검토 중이며'처럼 판단 자료만 밝힌 절은 인원과 별개의 결정을 증명하지 않는다.
 let reviewedTarget=false,reviewEnd=0;
 const reviewed=text.replace(reviewPhrase,(match,noun,action,at)=>{
  // 비용·예산을 살핀 과정이나 모집 계획 자체는 '그 인원'과 독립된 확정 대상의 증거가 아니다.
  const before=text.slice(0,at).trimEnd();
  const plan=(before+' '+noun).trim();
  const countPlan=noun==='계획'&&(!before||/(?:^|\s)(?:그|이|해당)$/u.test(before))||namesRecruitmentPlan(plan);
  const reference=countPlan||/(?:비용|금액|예산)$/u.test(noun);
  reviewedTarget=Boolean(independentEntry&&!reference&&reviewTarget.test(noun)&&/^(?:검토|논의|심사|점검|조정|살펴)/u.test(action));
  reviewEnd=at+match.length;
  return ' 거쳐 ';
 });
 const parts=reviewed.split(quoteLink);
 const local=(parts.pop()+' ').replace(dateInModifiers,' ').trimStart();
 const target=local.replace(repeatedCount,' ').replace(countArgument,' ');
 // '장소를 검토하면서 그 인원을 확정'처럼 목적어를 다시 말하면 새 대상이 우선한다.
 const nextArgument=reviewedTarget&&(text.slice(reviewEnd)+' ').replace(dateInModifiers,' ').trimStart();
 if(nextArgument&&countArgument.test(nextArgument))return {text:nextArgument.replace(countArgument,' '),other:false};
 return {text:target,other:reviewedTarget&&target===local};
}
// 결정하는 사람(이/가)이나 일정의 관형절은 결정할 대상이 아니다. 새 목적어·화제가 나온 경우만 분리한다.
function differentDecisionObject(timing,{nominal=false,quoted=false,independentEntry=false}={}){
 // '회의를 거쳐 확정'의 회의는 경과를, '회의를 확정'의 회의는 결정 대상을 가리킨다.
 const quotedFrame=quoted&&quotedDecisionFrame(timing,independentEntry);
 if(quotedFrame.other)return true;
 const frame=quoted?quotedFrame.text:timing.replace(procedureObject,' 거쳐 ');
 const direct=(frame+' ').replace(relativeTimeClause,' ').replace(dateInModifiers,' ')
  .replace(/(?:^|\s)[가-힣]+(?:에서|에|으로|로|까지|부터)는(?=\s)/gu,' ');
 if(/(?:^|\s)[가-힣]+[을를은는](?=\s)/u.test(direct))return true;
 if(!nominal)return false;
 // '시식 장소 확정을 마쳤다'의 장소는 조사가 없어도 대상이다. 모집 수 자체와 경과·수단은 남긴다.
 // 명사형 ‘확정’의 꾸밈말을 걷어 낸 뒤 목적 대상을 찾는다. ‘장소 공식 확정’에는 장소가 남는다.
 const nominalModifiers=/(?:^|\s)(?:이미|벌써|함께|같이|다|모두|먼저|우선|직접|바로|방금|공식|정식|공동|일단|마침내|드디어|(?:논의|검토|협의|상의|심의|토의|확인)(?:해|하여|해서))(?=\s|$)/gu;
 const head=decisionTiming(direct).replace(nominalModifiers,' ').trim().split(/\s+/u).at(-1);
 return Boolean(head&&!/^(?:수|인원|숫자|수치|정원|모집|후|뒤|끝|다음)$|(?:에서|에|로|과|와|거쳐|통해|보고|고|며|해서|하여)$/u.test(head));
}
const relativeDays=new Map([['오늘',0],['현재',0],['지금',0],['방금',0],['어제',-1],['그제',-2],['그저께',-2]]);
const elapsedDays=new Map([['하루',1],['이틀',2],['사흘',3],['나흘',4],['닷새',5]]);
const clockInDate=new RegExp('(?:^|\\s)(\\d{1,2})\\s*시(?:\\s*(반|\\d{1,2}\\s*분))?(?<range>\\s*(?:이전|이후|직전|직후)|부터|까지)?'+timeParticle.source+'(?=\\s|$)','u');
// '9시'만으로는 오전 9시와 오후 9시 중 하나를 고를 수 없다. 가능한 시각을 분 단위 구간으로 보관한다.
function decisionClock(text){
 const part=text.match(/(?:^|\s)(새벽|오전|아침|오후|저녁|밤)(?=$|[에도은는\s])/u)?.[1];
 const half=part&&(/^(?:새벽|오전|아침)$/u.test(part)?0:720);
 const clock=text.match(clockInDate);
 if(!clock)return half===undefined?null:[half,half+719];
 const hour=Number(clock[1]),minute=clock[2]==='반'?30:parseInt(clock[2]||'0',10);
 if(hour>23||minute>59||half!==undefined&&(hour===0||hour>12)||part==='밤'&&hour===12)return null;
 const total=hour*60+minute;
 const lower=(hour%12)*60+minute;
 const times=hour===0||hour>12?[total,total]:half===undefined?[lower,lower+720]:[lower+half,lower+half];
 // ‘9시 20분까지 미정’의 끝은 9시 20분이고, ‘이후에도 미정’이면 그보다 늦을 수 있다.
 const range=clock.groups.range?.trim();
 if(range==='까지'||range==='이전'||range==='직전')times[0]=0;
 if(range==='부터'||range==='이후'||range==='직후')times[1]=1439;
 return times;
}
function decisionDate(text){
 const day=text.match(/(?:^|\s)(오늘|현재|지금|방금|어제|그저께|그제)(?=$|[에도은는\s])/u);
 const period=text.match(/(?:^|\s)(이번|지난|저번|직전)\s*(주\s*말|주|달|학기|해)/u);
 const before=text.match(/(?:^|\s)(하루|이틀|사흘|나흘|닷새|\d+\s*일)\s*전/u);
 const clock=decisionClock(text);
 if(before&&(day||!period))return {day:(day?relativeDays.get(day[1]):0)-(elapsedDays.get(before[1])??parseInt(before[1],10)),clock};
 if(day)return {day:relativeDays.get(day[1]),clock};
 if(period&&!before){
  if(/^주\s*말$/u.test(period[2]))return {unit:'주',current:period[1]==='이번',weekday:5,lastWeekday:6,clock};
  const rest=text.slice(period.index+period[0].length);
  const weekday=period[2]==='주'&&rest.match(/^\s*([월화수목금토일])요일/u);
  const periodEnd=endOfPeriod.test(rest);
  return {unit:period[2],current:period[1]==='이번',weekday:weekday?'월화수목금토일'.indexOf(weekday[1]):undefined,periodEnd,clock};
 }
 if(previousMeetingAt.test(text))return {pastMeeting:true};
 const weekday=text.match(/(?:^|\s)([월화수목금토일])요일(?=$|[에도은는\s])/u);
 if(weekday)return {unit:'주',current:true,weekday:'월화수목금토일'.indexOf(weekday[1]),clock};
 return null;
}
// 같은 달력 단위의 전후 또는 발화 시점에 상대적인 날짜를 비교한다. 겹칠 수 있는 두 기간의 순서는 추정하지 않는다.
function decisionLater(when,earlier){
 const a=decisionDate(when),b=decisionDate(earlier);
 if(!a||!b)return false;
 if(b.pastMeeting)return a.day===0;
 const laterClock=Boolean(a.clock&&b.clock&&a.clock[0]>b.clock[1]);
 if(a.day!==undefined&&b.day!==undefined)return a.day>b.day||a.day===b.day&&laterClock;
 if(a.unit&&b.unit){
  if(a.unit!==b.unit||a.current!==b.current)return a.unit===b.unit&&a.current;
  const last=b.lastWeekday??b.weekday;
  return a.weekday!==undefined&&last!==undefined&&(a.weekday>last||a.weekday===last&&laterClock);
 }
 // 발화한 요일을 모른다. '어제'와 '지난주 일요일'은 같은 날일 수 있다.
 if(a.day!==undefined&&b.weekday!==undefined&&!b.current){
  const latest=(b.lastWeekday??b.weekday)-7;
  return a.day>latest||a.day===latest&&laterClock;
 }
 // 지난달 말이 어제였을 수 있다. 오늘의 결정 또는 그날의 더 늦은 시각만 미정을 갱신한다.
 if(a.day!==undefined&&b.periodEnd&&!b.current)return a.day>-1||a.day===-1&&laterClock;
 // 지난 기간은 늦어도 어제 끝났다. 오늘/어제로 시점을 좁혀 밝힌 결정은 지난 기간의 미정 이력을 갱신한다.
 return a.day>=-1&&b.unit&&!b.current;
}
// 같은 '결정합니다'를 모집 동사의 보어와 그 인원을 가리키는 다음 절에서 같은 시제 기준으로 읽는다.
const notYetOpen=/(?:(?:지금|현재)(?:도|는)?\s+)?(?:아직(?:까지)?(?:도|는|은)?|여전히)\s+(?:(?:열리|시작되|개최되|개회되)지\s*(?:않았|못했)|(?:안|못)\s*(?:열렸|시작됐|개최됐|개회됐))(?:습니다|어요|다)/u;
const opensLater=/(?:내일(?:모레)?|모레|다음\s*(?:주말|주|달|학기)|곧)(?:쯤|에|부터)?\s+(?:열립|시작(?:합|됩)|개최됩|개회됩)니다/u;
const unopenedMeeting=new RegExp(/^[\s.!…]*(?:그|해당)\s*(회의|모임|수업|강의|상담)[은는이가]\s+/u.source+
 '(?:'+notYetOpen.source+'|'+opensLater.source+')'+
 /(?=[.!…]|\s*$|\s+(?:그래서|따라서|그러므로|그러니|그런데|하지만|그리고)(?=[\s,，]))/u.source,'u');
function nonpastDecision(clause,context,complement=false,following='',nextActionStated=false){
 const aspect=clause.match(confirmationTense);
 if(!aspect||!aspect.groups.verb&&!complement)return null;
 const modifiers=(context+clause.slice(0,aspect.index)).trim();
 const timing=decisionTiming(modifiers);
 if(temporaryDecision.test(modifiers+' '))return 'uncertain';
 if(/^(?:합니다|한다|하고|하며)$/u.test(aspect.groups.ending)){
  const present=timing?presentDecisionPlace(timing):'current';
  if(present){
   // 바로 이어지는 '그 회의는 아직 열리지 않았습니다'는 방금 확정 장소로 지목한 회의의 상태다.
   const unopened=following.match(unopenedMeeting);
   if(unopened&&explicitPresentPlace.exec(timing)?.[1].split(/\s+/u).at(-1)===unopened[1])return 'scheduled';
   return present;
  }
 }
 if(differentDecisionObject(timing))return 'unrelated';
 // ‘확정하고 … 기입했습니다’의 결정도 과거인지 살핀다. 더 이른 기입이나 임시 기록은 이후 결정의 완료 근거가 되지 않는다.
 if(complement&&/^(?:하고|하며)$/u.test(aspect.groups.ending)){
  const record=following.split(speechBoundary,1)[0].trim();
  const date=decisionDate(timing);
  const future=/(?:다음|내일|모레|예정)/u.test(timing);
  const past=date&&!future&&(date.day<0||date.unit&&!date.current||date.pastMeeting);
  if(past&&nextActionStated)return 'current';
  const provisional=temporaryDecision.test(record+' ')||/(?:초안|가안)(?:에(?:만)?|으로)(?=\s)/u.test(record);
  if(date&&!future&&completedResult.test(record)&&
   (past||reportedDecision.test(record)||writtenRecord.test(record))&&!decisionLater(timing,record)&&(past||!provisional))return 'current';
 }
 return scheduledTime.test(timing)||/^(?:하겠|할\s)/u.test(aspect.groups.ending)?'scheduled':'uncertain';
}
function decisionComplement(text){
 const match=text.match(declaredDecision);
 if(!match)return null;
 const when=match.groups.when;
 const timing=decisionTiming(when);
 if(/(?:^|\s)(?:안|못)$/u.test(timing))return null;
 if(!timing||presentDecisionPlace(timing)||!(timing+' ').replace(commentPrefix,'').trim())return match;
 // '-기로' 뒤의 다른 행동이나 그 목적어까지 모집 확정의 보어로 삼지 않는다.
 if(differentDecisionObject(timing)||/(?:^|\s)[가-힣]+(?:하고|했고|하면|지만|려고|다고)(?=\s)/u.test(when.replace(procedureObject,' ')))return null;
 return scheduledTime.test(timing)||temporaryDecision.test(when)?match:null;
}
// 후행절은 그 술어가 속한 행에서 한 번만 읽는다. 인원은 공유 서술어의 앞 행에도 있지만 이후의 설명까지 공유하지 않는다.
function countFollowup(tail,decision){
 let offset=tail.match(commentPrefix)[0].length;
 const beforeName=tail.slice(0,offset);
 const named=tail.slice(offset).match(countReference);
 const ref=named||decision&&tail.slice(offset).match(omittedDecision);
 offset+=ref?ref[0].length:0;
 const afterName=tail.slice(offset).match(commentPrefix)[0];
 let context=beforeName+afterName;
 offset+=afterName.length;
 // 능동인 '운영진이 정하지 못했다'는 인원의 상태다. 피동인 '행사가 취소됐다'는 그 행사의 상태다.
 const firstClause=tail.slice(offset).split(/[.!?…\n]|(?<=니다|어요|아요|예요|이다|했다|됐다|한다|된다)[\s,，]/u,1)[0];
 // '모집 인원 추가 확대 계획을'은 하나의 목적어다. '추가'의 '가'를 결정 주체의 조사로 떼지 않는다.
 const planObject=ref&&firstClause.match(/^((?:모집\s*)?인원[가-힣\s]*?계획)[을를](?=\s)/u);
 const actor=ref&&!(planObject&&namesRecruitmentPlan(planObject[1]))&&firstClause.match(agentPhrase);
 const voice=actor&&firstClause.slice(actor[0].length).match(dispositionVoice)?.groups;
 // '근무할 작가 선배의 연구실에서'의 작가는 역할 이름의 일부다. 명사구 중간을 결정 주어로 떼지 않는다.
 const title=actor&&ownedLocation.test(firstClause.slice(actor[0].length))&&actor[0].trim().split(/\s+/u).slice(0,-1).some(word=>
  JONG[(word.charCodeAt(word.length-1)-0xac00)%28]==='ㄹ');
 if(voice&&(voice.active||voice.transitive)&&!title&&!relativeTimeClause.test(firstClause)){
  offset+=actor[0].length;
  const afterActor=tail.slice(offset).match(commentPrefix)[0];
  offset+=afterActor.length;
  context+=afterActor;
 }
 const detail=tail.slice(offset);
 // 부연에서 새 절의 별개 대상에 붙은 보고·완료 술어를 앞 인원의 확정 근거로 쓰지 않는다.
 const clause=detail.split(/[.!?…\n]/u,1)[0].trimEnd();
 context=context.replace(/^[\s,，]+/u,'');
 const status=nonpastDecision(clause,context,false,detail.slice(clause.length));
 const comparison=named&&!/^(?:결정|계획)$/.test(named[1])&&detail.match(comparedColumn);
 const pending=detail.match(pendingContinuation);
 // 별도 장소·행사가 피동 술어의 주어라면 그 부정은 이전 모집 행동을 뒤집지 않는다.
 const otherPending=actor&&voice&&!voice.active&&!voice.transitive&&!/(?:인원|수치|숫자|수|정원|결정|계획)[이가]\s*$/u.test(actor[0])&&
  firstClause.slice(actor[0].length).match(pendingContinuation);
 const denied=ref&&detail.match(deniedCancellation);
 const historical=decision&&pending&&completedResult.test(pending[0])&&decisionLater(decision.groups.when,context);
 const inactive=Boolean(pending&&!historical||ref&&(cancelledDecision.test(detail)||status==='scheduled'));
 const entireDecision=inactive&&(named?/^(?:결정|계획)$/.test(named[1]):Boolean(ref&&decision));
 const record=clause.match(reportedDecision);
 const sameRecord=record&&(!/(?:확정|결정)/u.test(record[0])||!differentDecisionObject(clause.slice(0,record.index),{nominal:finishedDecision.test(record[0])}));
 const settled=status==='current'||denied||comparison||sameRecord||writtenRecord.test(clause)||participantActivity.test(clause)||confirmDraft.test(detail);
 // 보고·기입의 완료와 인용한 결정의 시제를 분리한다. 인원 외의 직접 목적어를 가진 인용은 그 대상의 일정이다.
 // 인원 자체의 기입과 '확정 예정이라고 기입'은 다르다. 인용을 닫는 술어 뒤 기입한 대상까지 확인한다.
 const entry=record&&/(?:기입|기재|기록|적었|썼)/u.test(record[0])&&clause.slice(0,record.index)
  .split(/(?:라고|다고)\s+(?:[가-힣]+(?:에|게|께)\s+)*[가-힣]+(?:고|며|면서|지만)[\s,，]+/u);
 const independentEntry=entry&&entry.length>1&&!differentDecisionObject(entry.at(-1),{quoted:true});
 const sameTargetAt=index=>!differentDecisionObject(clause.slice(0,index),{quoted:true,independentEntry});
 const awaitsDecision=ref&&[...clause.matchAll(futureDisposition),...clause.matchAll(conditionalRecord)].some(m=>sameTargetAt(m.index));
 const review=ref&&clause.match(afterReview);
 const awaitsResult=awaitsDecision||review&&sameTargetAt(review.index)&&!(settled&&completedResult.test(clause));
 const uncertain=!inactive&&!historical&&(Boolean(named&&!settled)||Boolean(ref&&(awaitsResult||reconsidering.test(detail)||revisedDecision.test(detail))));
 return {inactive,entireDecision,uncertain,comparison,offset:offset+(otherPending?actor[0].length:0),negation:denied||pending||otherPending};
}
const unfinishedPlan=/(?:[가-힣]+려(?:고)?\s*했|계획했)(?:지만|으나)[,，]?\s*/gu;
// 새 계획 앞에 이미 확정한 수량이 있으면 받아쓰기의 종결점·쉼표가 빠져도 보존한다.
const completedAction=new RegExp('('+measuredQuantity+')(?:만[을를]?|[을를]|(?:으)?로)?\\s+([가-힣]+(?:다|요|는데|지만))(?=[\\s.,，!?]|$)','gu');
const draftNotice=/^[\s.,，!?]*(?:이건|이것은|이는|이\s*(?:내용|인원|수치)(?:은|는))\s*초안(?:에|이|입|으로)/;
const speechBoundary=/[.!?…\n]|(?<=니다|어요|아요|예요|이다|한다|된다|있다|없다)\s/u;
const countHead=new RegExp('(?<![\\p{L}\\p{N}])'+measuredQuantity,'gu');
const statedOrigin=new RegExp('^(?:에는|엔|에|은|는)?\\s*('+measuredQuantity+')에서','u');
const currentNames=target=>/^이번\s/.test(target)?[target,'이번',...(target==='이번 학기'?['올해']:[])]:target;
const undecidedCount=/(?<qualified>최종\s*(?:모집\s*)?|모집\s*)?인원(?:수)?(?:은|는|이|가)?\s*(?:(?:아직|당시|한때)(?:은|도)?\s*)?(?:(?:미(?:정|확정|결정)|논의\s*중|(?:결정|확정)\s*전)(?=입니다|이에요|이다|이었|이지만|[이가은는]\s*아[닌니닙]|[\s.!?,，]|$)|(?:(?:[가-힣]+(?:에는|에|엔)|추후|차후|곧)\s+){0,2}(?:정|결정|확정)(?:하겠(?:습니다|어요|다)|할\s+예정(?:입니다|이에요|이다))(?=[\s.!?,，]|$))/gu;
// 주어가 행 인원을 정하지 못했다고 완결한 경우도 같은 행의 미정 진술이다.
const unsettledObject=new RegExp('(?<qualified>최종\\s*(?:모집\\s*)?|모집\\s*)?인원(?:수)?(?<active>[을를])\\s*(?='+notYet.source+pendingPredicate.source+')','gu');
// 관형절이 꾸민 명사구가 실제로 수신·전달된 것이면 앞의 미정 진술도 그 안에 들어갈 수 있다.
// 이름을 특정하지 않는다. '카메라는 준비하고 신청서는 받았다'처럼 다른 절에서 받은 대상은 제외한다.
const modifierWords=/(?:(?![가-힣]+(?:고|며|면서|지만|해서|을|를|은|는|이|가)\s)[가-힣]+\s+)*/u;
const receivedClaim=new RegExp('^'+modifierWords.source+'[가-힣]+(?<particle>[은는이가을를]|만)\\s+'+
 modifierWords.source+/(?<transfer>(?<active>[가-힣]*(?:받|들었|듣))|(?:전송|전달|접수|수신|발송|도착)(?:됐|되|되었|했|하)|전해(?:졌|지|듣|들)|보냈)/u.source,'u');
// 관형절은 뒤 명사구가 전달물인지, 화자 자신의 판단·계획인지 본다. '계획을 전달받았다'에서는 수신 동사가 우선한다.
const claimHead=new RegExp('^'+modifierWords.source+'?(?<noun>[가-힣]+?)(?:에서|으로|이며|입니다|이에요|이다|[은는이가을를에도로만]|(?=\\s+때문에))(?=\\s|$)','u');
// 기초 어휘 층(strata/topik-i.words.json)에서 '다/라'로 끝나는 명사다. 뒤의 '는'은 화제 조사다.
const topicNouns=new Set(['바다','우리나라','나라','카메라','콜라']);
const messageNoun=/(?:공지(?:문|사항)?|안내(?:문|사항)?|연락|문자|메시지|소식|통지(?:문)?|알림|보도|소문|전언|답변|회신|얘기|이야기)$/u;
const speakerNoun=/^(?:계획|예정|방침|판단|생각|의견|점|사실|것|이유|근거)$/u;
const reportingVerb=/^(?:말(?:씀|하|한|했|해|합)|알(?:리|렸|려|립)|전(?:하|했|해|합)|(?:공지|보도|전달|설명|주장)(?:하|했|해|합)|듣|들(?:었|어|은|렸)|하(?:셨|십)|했(?:다|습니다|어요)|합니다$)/u;
// 활용 때 어간에 붙는 받침을 분리하면 '판단하며/판단합니다', '느끼고/느낍니다'를 같은 동작으로 읽는다.
const thinkingStem=new RegExp('^(?:(?:생각|판단|예상|고려|정|(?:재)?(?:검토|논의|확정|결정))(?:하|해)|느(?:끼|껴)|여(?:기|겨))'.normalize('NFD'),'u');
const adnominalThinking=new RegExp('^(?:ᆫ|ᆯ|는|던|ᆻ던|신|실|시던|셨던)$'.normalize('NFD'),'u');
const honorificStem=/^(?:시|셔)/u;
const independentPredicate=new RegExp('^(?:(?:'+eventAdverb.source+'|이미|벌써)\\s+)*[가-힣]+(?:습니다|니다|했어요|한다|했다)$','u');
const shortFact=new Map([['걸','것을'],['건','것은'],['게','것이'],['거','것'],['거를','것을'],['거로','것으로'],['걸로','것으로']]);
const thinkingSee=/^(?:보(?:고$|고서$|아|았|겠|니|면|기|는|지)|봐|봤|봅니|본다)/u;
const ownClaimOwner=/^(?:제|내|(?:저|나|저희|우리)의)$/u;
const ownsTableEntry=word=>ownClaimOwner.test(word)||word==='우리'||word==='저희';
const opinionHead=/^(?:판단|의견|생각|결론|평가|추정)(?:입니다|이다|이에요|으로|에|을|를|은|는|이|가)(?:서|는|도)?$/u;
const speakerSubject=/^(?:제가|내가|저희가|우리가)$/u;
function anotherClaimActor(word){
 if(speakerSubject.test(word))return false;
 const topic=word.match(/^(.+)[은는]$/u);
 return /(?:[가-힣]+[이가]|[가-힣]+께서(?:는|도)?)$/u.test(word)||Boolean(topic&&personalOwner.test(topic[1]+'의'));
}
const opinionAdverb=new RegExp('^(?:'+eventAdverb.source+'|몸소)$','u');
const pendingAdverb=new RegExp('^'+notYet.source+'$','u');
// 판단을 내린 주어와 확인의 부정은 같은 절 안에서 찾는다. '오늘/끝내'처럼 조사가 없는 말은
// 주어·목적어·외부 출처·서술어를 새로 밝히지 않는다. 종속절과 독립된 서술에서는 탐색을 멈춘다.
const claimNegator=/^(?:아니|아닌|아닙|못$|안$|하지(?:는|도)?$)/u;
const claimWordBoundary=/(?:[은는이가을를의과와]|께서|에게|한테|[고며]|면서|지만|해서|하여|다고|[다요])$/u;
function claimArgumentAt(words,at,step){
 while(words[at]){
  const word=words[at];
  if(claimNegator.test(word)||ownClaimOwner.test(word)||messageNoun.test(word))break;
  const adjunct=negationAdverb.test(word)||pendingAdverb.test(word)||opinionAdverb.test(word)||word.endsWith('없이');
  if(!adjunct&&(!/^[가-힣]+$/u.test(word)||claimWordBoundary.test(word)))break;
  at+=step;
 }
 return at;
}
const verificationActivity=/^(?:테스트|시험|실험|시도|시연|시행|체험|점검|검사|실습|실측)[을를]$/u;
const verificationVia=/^통(?:해(?:서)?|하여(?:서)?)$/u;
const completedSwitch='ᆻ다가'.normalize('NFD');
const performedDirectly=/^(?:직접|몸소)$/u;
const questionEnding=/(?:는지|은지|을지|[한된할될]지)$/u;
const excludedAlternative=/^(?:아닌|아니라|말고)$/u;
function outsideQuestion(words){
 // ‘신청서가 열리는지 테스트’에서 신청서는 확인할 내용의 주어다. 수행자는 내포절 바깥에서 찾는다.
 const modifiers=[],subjects=[];
 for(const word of words){
  // '다른 모임이 아닌 우리 모임'의 앞 명사는 부정된 대조항이고 뒤 서술의 주어가 아니다.
  if(excludedAlternative.test(word)&&subjects.length&&subjects.at(-1)===modifiers.length-1){
   modifiers.pop();subjects.pop();continue;
  }
  if(questionEnding.test(word)){
   if(subjects.length){
    const subject=subjects.at(-1);
    // '제가 직접 신청할 수 있는지'는 주어 하나가 두 행동을 잇는다. 두 번째 주어가 있으면 그 내포절만 덜어 낸다.
    const shared=subjects.length===1&&speakerSubject.test(modifiers[subject])&&modifiers.some(token=>performedDirectly.test(token));
    if(!shared){modifiers.length=subject;subjects.pop();}
   }
  }else if(!(word.endsWith('다가')&&word.normalize('NFD').endsWith(completedSwitch))){
   if(speakerSubject.test(word)||anotherClaimActor(word))subjects.push(modifiers.length);
   modifiers.push(word);
  }
 }
 return modifiers;
}
function directVerification(words,i){
 if(!verificationActivity.test(words[i]))return false;
 const activityClause=/는$/u.test(words[i-1]??'');
 const modifiers=outsideQuestion(words.slice(0,i));
 return modifiers.some(word=>speakerSubject.test(word)||performedDirectly.test(word))&&
  !modifiers.some(word=>anotherClaimActor(word)||/(?:의|했지만|했고|했으며)$/u.test(word)||!activityClause&&word.endsWith('하고'));
}
// '것을 공지에서 읽었다'의 것은 읽은 내용이다. '것을 알고 공지를 읽었다'에서 공지는 별개 행동의 목적어다.
function learnedFactSource(predicate,ownDocuments){
 const words=predicate.trim().split(/[\s,，]+/u);
 let source=false,via=false,location='',document=false,deniedOpinion=false;
 // '신청하고 취소하는 테스트를 통해'는 앞선 두 행동까지 포함하는 수단이다.
 // 그 안의 '-고'에서 독립된 서술이 끝났다고 판단하기 전에 수행 주체를 확인한다.
 const trial=words.findIndex((word,i)=>verificationActivity.test(word)&&verificationVia.test(words[i+1]??'')&&/는$/u.test(words[i-1]??''));
 for(let i=0;i<words.length;i++){
  const word=words[i];
  // '제 개인적인 판단'에서 꾸밈말은 소유자를 바꾸지 않는다. '제 판단이 아닌 공지'에서는 부정 뒤까지 읽는다.
  if(opinionHead.test(word)){
   let owner=i-1;
   while(owner>=0&&/(?:적인|한|운)$/u.test(words[owner]))owner--;
   const byActor=/^(?:내린|밝힌|한)$/u.test(words[i-1]??'');
   const actor=byActor?words[claimArgumentAt(words,i-2,-1)]??'':'';
   const mine=ownClaimOwner.test(words[owner]??'')||speakerSubject.test(actor);
   if(mine||byActor&&anotherClaimActor(actor)){
    if(!/^아(?:닌|니|닙)/u.test(words[claimArgumentAt(words,i+1,1)]??''))return mine?'speaker':'external';
    deniedOpinion=true;
    document=false;
    continue;
   }
  }
  // '게시판을 통해'는 뒤의 확인 행위를 매개한다. ‘책을 사고’와 달리 새 독립 목적어가 아니다.
  if(/[을를]$/u.test(word)&&verificationVia.test(words[i+1]??'')){
   source||=messageNoun.test(word.slice(0,-1));
   via||=!directVerification(words,i);
   i++;
   continue;
  }
  const origin=word.match(/^(.+?)(에서|에게서|한테서|(?:으)?로부터|으로|로)(?:는|도|만)?$/u);
  if(origin){
   source||=/^(?:에게서|한테서|(?:으)?로부터)$/u.test(origin[2])||messageNoun.test(origin[1]);
   const ownDocument=ownDocuments?.has(i);
   if(origin[2]==='에서'&&!ownDocument)location=origin[1];
   continue;
  }
  // '공지 내용입니다'에서는 무엇을 읽었는지 밝히는 동사 없이도 출처가 서술어가 된다.
  if(/^아(?:니라|니고|니었|닙)/u.test(word))document=false;
  document||=messageNoun.test(word.replace(/의$/u,''));
  if(document&&/^[가-힣]+(?:입니다|예요|이에요|이다)$/u.test(word))return 'external';
  const read=/^(?:읽|열람[하했해합])/u.test(word);
  if(read||/^(?:알(?![리려렸립린릴])|확인|파악|보[았아고니는]|봤|봅|봐|듣|들[었어])/u.test(word)){
   // '공지에서 읽은 게 아니라'는 부정된 출처다. 이후 절의 근거를 처음부터 다시 본다.
   const deniedFact=/^(?:게|건|것(?:은|이)?)$/u.test(words[i+1]??'')&&/^아(?:니|닌|닙)/u.test(words[i+2]??'');
   const deniedAction=/[지진](?:는|도)?$/u.test(word)&&/^(?:않|못)/u.test(words[i+1]??'');
   // '확인을 못 했다'에서 부정은 명사형 '확인'과 서술어 '했다' 전체에 걸린다.
   const nominal=/^(?:확인|파악|열람)[을를은는도]$/u.test(word);
   const helper=nominal?claimArgumentAt(words,i+1,1):i+1;
   const negativeHelper=nominal&&(/^(?:못|안)$/u.test(words[helper]??'')&&/^[하했해합한]/u.test(words[helper+1]??'')||
    /^하지(?:는|도)?$/u.test(words[helper]??'')&&/^(?:않|못)/u.test(words[helper+1]??''));
   if(deniedFact||deniedAction||negativeHelper||/^(?:안|못)$/u.test(words[i-1]??'')){
    if(negativeHelper)i=helper+1;
    else if(deniedFact||deniedAction)i+=deniedFact?2:1;
    source=false;
    via=false;
    document=false;
    location='';
    continue;
   }
   if(read||source)return 'external';
   return via||location&&!physicalSite.test(location)?'uncertain':'speaker';
  }
  if(i>=trial&&(/[을를]$|(?:고|며|면서|지만|해서|하여|해|합니다|했습니다|[았었했]습니다)$/u.test(word)))break;
 }
 return deniedOpinion?'uncertain':'speaker';
}
function makesOwnResult(predicate){
 for(const word of predicate.split(/\s+/u)){
  if(/^(?:내리|내려|내렸|내립|세우|세워|세웠|세웁|정[하해했합])/u.test(word))return true;
  if(/^(?:제가|내가|우리가|저희가)$/u.test(word))continue;
  // 중간 부사에는 제약을 두지 않는다. 새 주체·목적어 또는 다른 동작이 나오면 연결을 끊는다.
  if(/(?:[이가을를]|께서(?:는|도)?|하고|해서|했으며|했고|습니다|니다)$/u.test(word))break;
 }
 return false;
}
function nominalClaimSource(marker,tail){
 // '카메라는 준비 안내를 받았다'의 수신 대상은 준비 안내다. 화제 명사는 안내 내용을 인용하지 않는다.
 if(topicNouns.has(marker.slice(0,-1)))return 'speaker';
 // '걸 알고'와 '것을 알고'는 같은 근거다. '걸 전해 들었다'에서는 수신 여부까지 확인한다.
 tail=tail.replace(/^\S+(?=\s|$)/u,word=>shortFact.get(word)??word);
 const phrase=tail.match(claimHead);
 const head=phrase?.groups.noun??(/^것(?=\s|$)/u.test(tail)?'것':undefined);
 const delivery=tail.match(receivedClaim)?.groups;
 if(delivery&&!(delivery.active&&/[이가]/u.test(delivery.particle))||head&&(head==='말'||messageNoun.test(head)))return 'external';
 const after=tail.slice(phrase?phrase[0].length:1).trim();
 // '빠르다는 평가를 홈페이지에서 읽었다'는 평가의 출처가 명확하다. 평가를 직접 내린 경우는 아래에서 판단한다.
 if(head){
  const source=learnedFactSource(after);
  if(source!=='speaker')return source;
 }
 // '결론을 내리다/계획을 세우다'는 화자가 결과를 만든다. '결론을 공지에서 읽다'는 남의 결과를 전한다.
 const basis=/^(?:바탕|토대|근거|기준)(?:으)?로(?=\s|$)/u.test(after);
 const makesResult=phrase&&(/[을를]$/u.test(phrase[0])&&(basis||makesOwnResult(after))||
  /에(?:서)?$/u.test(phrase[0])&&/^(?:(?:근거|기초|기반)(?:하|해)|따라)/u.test(after));
 if(head&&(speakerNoun.test(head)||makesResult)){
  // 누가 세운 계획인지 명시한 소유격은 막연히 화자 몫으로 돌리지 않는다.
  return /^(?!(?:저|나|저희|우리)의\s)[가-힣]+의\s/u.test(tail)?'uncertain':'speaker';
 }
 if(/^[가-힣]+(?:에\s+따라(?:서)?|\s+때문에)(?=\s|$)/u.test(tail))return 'speaker';
 // 서술어·인용 근거가 없고 뒤가 완결된 독립문이면 '사이다는'은 화제다. 뒤 주어의 직업이나 부사는 무관하다.
 const stem=marker.slice(0,-2);
 const predicative=(stem.charCodeAt(stem.length-1)-0xac00)%28!==0||/(?:[하되]다는|이라는|아니라는|[하으]라는)$/u.test(marker);
 const assessesContent=/(?:틀렸|사실이\s+아[니닙]|잘못\s+(?:전달|전송))/u.test(tail);
 if(!head&&independentPredicate.test(tail)||!predicative&&!assessesContent&&/[가-힣]+(?:습니다|니다|해요|했어요|한다|했다)$/u.test(tail))return 'speaker';
 return 'uncertain';
}
const judgmentTime=new RegExp('^(?:'+afterProcedure.source+'|'+timeHead.source+'(?:에|엔)?|결과(?:로)?)$','u');
function modifiesTime(words){
 for(const word of words){
  if(judgmentTime.test(word))return true;
  // 다른 사람이나 전달물에 붙은 조사를 넘겨 그 뒷절의 날짜까지 소급하지 않는다.
  if(/(?:에게|한테|께서?|의|[이가은는을를]|고|며|서)$/u.test(word))break;
 }
 return false;
}
function verbalClaimSource(tail){
 if(/^(?:해도|하여도|하더라도)(?=[\s,，]|$)/u.test(tail))return 'speaker';
 if(/^(?:해서|하여서)(?:는)?(?=[\s,，])/u.test(tail)){
  return /(?:것(?:은|이)?|건|게)\s+아(?:닌|니|닙)|지는\s+않/u.test(tail)?'speaker':'uncertain';
 }
 // 첫 서술어가 어떤 행위인지를 본다. '생각해서 … 전했다'에서 뒤의 전했다가 이유절까지 소급하지 않는다.
 const delivery=tail.match(receivedClaim);
 // '판단해 신청서를 받았다'에서는 판단이 인용절을 먼저 받는다. '공지를 받고 판단했다'에서는 수신이 먼저다.
 const beforeDelivery=delivery?tail.slice(0,delivery[0].length-delivery.groups.transfer.length):tail;
 let otherActor=false;
 const words=beforeDelivery.trim().split(/[\s,，]+/u);
 for(const [i,word] of words.entries()){
  if(reportingVerb.test(word))return 'external';
  const form=word.normalize('NFD'),thinking=form.match(thinkingStem);
  if(thinking||thinkingSee.test(word)){
   const ending=thinking&&form.slice(thinking[0].length);
   // '생각한 담당자의 연락'은 담당자가 생각했다. '생각한 뒤 연락을 받았다'는 앞서 마친 자기 판단이다.
   const relative=thinking&&adnominalThinking.test(ending)||/^(?:본|볼|보는|봤던)$/u.test(word);
   if(relative&&!modifiesTime(words.slice(i+1))&&
    (delivery||receivedClaim.test(words.slice(i+1).join(' '))))return 'external';
   const honored=thinking&&honorificStem.test(ending);
   return otherActor||honored?'uncertain':'speaker';
  }
  if(/[가-힣]+(?:습니다|합니다|했다|한다|한다면|하니|하여|해서|하고|하며|지만)$/u.test(word))return 'uncertain';
  if(anotherClaimActor(word)&&!/^(?:자기가|스스로가)$/u.test(word))otherActor=true;
 }
 return delivery?'external':'uncertain';
}
function recalledClaimSource(text){
 let source='speaker';
 for(const match of text.matchAll(/[가-힣]+(?:다|라)(는|고|며)(?=\s)/gu)){
  const tail=text.slice(match.index+match[0].length).trimStart();
  const claim=match[1]==='는'?nominalClaimSource(match[0],tail):verbalClaimSource(tail);
  if(claim==='external')return claim;
  if(claim==='uncertain')source=claim;
 }
 return source;
}
const recalledQuantity=/(?<![가-힣])(?:아까|앞서|전에|앞에서|그때)\s+(?:(?:제가|저희가|다시|이미)\s+)*(?:말한|말씀드린|언급한)\s+(?<label>(?:[가-힣]+\s+){0,3}?)(?:모집\s*)?(?:인원수?|수치|숫자|정원|수)[은는이가]\s+/gu;
const draftEntry=new RegExp('(?:('+measuredQuantity+')[을를]?|(?:이|그)\\s*(?:인원|숫자|수치|수)[은는을를])\\s*초안에만\\s*(?:(?:적|써|썼|기재|기록)[가-힣]*(?:\\s+(?:두|둔|뒀|놓|놨)[가-힣]*)?|있(?:는|던)\\s*(?:숫자|인원|수치|수)(?:(?:이었|였|이)(?:지만|다가))?)','gu');
const pastFrame=/(?:처음|당시|한때|예전|이전|어제|그제|작년|지난\s*[가-힣]+?)(?:에는|엔|에|은|는)?\s*$/u;
const previousRecord=/(?:초안|예전|당시|한때|어제|그제|작년|지난\s*[가-힣]+?)(?:에는|에만|엔|에|은|는)?\s*$/u;
const referenceBridge=/^[\s.,，!?…]*(?:[아앗][\s.,，!?…]+)?(?:(?:죄송|미안)(?:합니다|해요|하다|해)[\s.,，!?…]*)?$/u;
const correctStatement=/(?:^|[.!?…]\s*|(?<=니다|어요|예요|이다)\s+)(?:아니(?:\s*[,，]|(?=\s))|(?:(?:제가|다시)\s+)?(?:정정|수정)(?:하겠습니다|합니다|할게요)(?=[\s.!?…]|$))/gu;
const withdrawnCount=/(?:(?:모집\s*)?(?:인원|숫자|수치)(?:은|는|이|가)|(?<reference>(?:이|그)(?:건|게|것은|것이)))\s*(?:잘못(?:됐|되었)|틀렸)(?:습니다|어요|다)(?=[\s.!?…]|$)/gu;
const tentative='(?:잠정|임시|일시|한시)';
const temporaryDecision=new RegExp('(?:^|\\s)(?:'+tentative+'|[대개]략)(?:적(?:으로)?|로)?\\s','u');
const uncertainResult=new RegExp('^[\\s,，]*(?:(?:이|그|모집|최종)\\s*)?(?:(?:인원|수치|숫자)(?:은|는|이|가)?\\s*)?(?:(?:아직|여전히|다시)\\s+)*'+
 '(?:'+tentative+'(?:적인|적)?\\s*(?:모집\\s*)?(?:인원|수치|숫자|수)(?:입니다|이에요|이다)|(?:바뀔|달라질|변경될|조정될)\\s*수(?:도|는)?\\s*있|(?:확정|결정)하지\\s*않)','u');
// 확정 대상이 같은 수량인 경우만 받는다. '줄이기로 결정', '나머지는 확정'은 별개의 결정이다.
const confirmDraft=/^[\s,，]*((?:(?:(?:지금|이제|현재|방금|오늘|나중)(?:은|는|에|에는)?|[가-힣]+(?:적으로|식으로|히|하게|스럽게)|최종|그대로|실제로|결국)\s+){0,3})(?:(?:확정|결정)(?:한\s*(?:수|인원)(?:입니다|이에요|이다)|했(?:습니다|어요|다))|(?:실제|확정된)\s*모집\s*인원(?:입니다|이에요|이다))(?=[\s.!?,，]|$)/u;
function externalTopic(prefix){
 const clause=prefix.split(speechBoundary).at(-1);
 const other=clause.match(/(?:^|\s)(?:다른|별도(?:의)?|옆|타)\s+([가-힣]+(?:\s+[가-힣]+)*?)(?:에서는|에는|은|는|이|가|의)\s*$/);
 if(!other)return false;
 const phrase=other[1],own=[...phrase.matchAll(/(?:^|\s)(?:저희|우리|저|나)(?:의)?(?=\s|$)/g)].at(-1);
 // '저희 동아리는'이 주체지만 '우리 동아리를 초대한 행사'에서 동아리는 목적어다.
 const relative=/[가-힣]+(?:는|은|한|할|된|될|던)\s/;
 const dependent=own?phrase.slice(own.index+own[0].length).trim():'';
 const application=dependent.match(/[가-힣]+에\s+(?:신청|지원)(?:하는|한)\s+(.+)/);
 if(application&&!relative.test(application[1]))return false;
 const otherActs=own&&/[이가]$/.test(phrase.slice(0,own.index))&&relative.test(dependent);
 if(own&&!otherActs&&!/(?:^|\s)[가-힣]+(?:(?:을|를|에게|한테)\s|[과와]\s+(?:별도|별개|함께|같이|달리))/.test(dependent))return false;
 const link=[...phrase.matchAll(/(?:^|\s)[가-힣]+(?:해|해서|하여|하고|하며|해도|으니|지만|는데|(?:한|은)\s+(?:결과|뒤|[이직]?후|다음)(?:에|에는)?)\s+/g)].at(-1);
 // '일정도 참고해서 운영진은'에서 다음 주체가 시작한다. '주최해서 여는 행사'에서는 관형절이 행사를 꾸민다.
 if(link&&!relative.test(phrase.slice(link.index+link[0].length)))return false;
 return !/(?:^|\s)(?:달리|비해|비하여|대신|비교[가-힣]*)\s/.test(phrase);
}
// 같은 행에서 목표 열의 수를 다시 말하면 그 문장의 실제 목적어를 확인한다.
// 행과 열 제목으로 범위를 정하므로 쉼표나 문장 끝의 유무에 영향을 받지 않는다.
function targetObjects(spec,actions,row,start,nextRow,lead,undecided,goals){
 const column=spec.pairColumn;
 const names=currentNames(column.target);
 const heads=[{at:0,end:0},...termHits(names,row)],plans=[],drafts=[];
 const completed=[...row.matchAll(completedAction)].filter(m=>columnAction(actions,m[1],m[2]));
 for(const statement of completed){
  if(undecided<=start+statement.index&&!heads.some(h=>h.end<=statement.index&&/^(?:에는|엔|에|은|는)?\s*$/.test(row.slice(h.end,statement.index)))){
   heads.push({at:statement.index,end:statement.index});
  }
 }
 for(const statement of completed){
  const at=statement.index,end=at+statement[0].length;
  const description=row.slice(end).replace(/^[\s.,，!?]+/,'').split(speechBoundary,1)[0];
  if(draftNotice.test(description)&&!/(?:같|동일|일치|아니|않)/.test(description))drafts.push({at,end,draft:true});
 }
 for(const plan of row.matchAll(unfinishedPlan)){
  const end=plan.index+plan[0].length;
  const before=row.slice(0,plan.index);
  let at=before.search(/[^.!?…\n]*$/);
  const prior=completed.findLast(statement=>statement.index+statement[0].length<=plan.index);
  if(prior){
   const end=prior.index+prior[0].length;
   at=Math.max(at,end);
  }
  const outcome=row.slice(end).split(/[.!?…\n]/,1)[0];
  plans.push({at,end,prior:prior?.index});
  // '신청자가 늘어 40명을 모집한다'처럼 계획과 실제 모집 사이에 까닭이 올 수 있다.
  for(const count of outcome.matchAll(countHead)){
   const pos=end+count.index;
   if(!heads.some(h=>h.end<=pos&&/^(?:에는|엔|에|은|는)?\s*$/.test(row.slice(h.end,pos))))heads.push({at:pos,end:pos});
  }
 }
 const claims=heads.flatMap(hit=>{
  const change=row.slice(hit.end).match(currentChange);
  let offset=hit.end+(change?.[0].length||0);
  const statement=row.slice(offset),nominal=actions.has('모집')&&statement.match(nominalCount);
  let claim=nominal||statement.match(columnObject);
  if(!claim)return [];
  // '다른 동아리에서는'은 별개 주체다. '저희는'과 '학교에서는'은 같은 행의 모집 인원을 설명할 수 있다.
  const subject=row.slice(0,hit.at);
  if(externalTopic(subject))return [];
  const tail=row.slice(offset+claim[0].length),first=claim.groups;
  // '25명을 모집하는 대신 40명을 모집한다'에서 실제 선택한 목적어는 40명이다.
  const instead=tail.match(/^\s*(?:대신(?:에)?|않고|말고)\s*[,，]?\s+/);
  const bareChoice=/^(?:대신|대신에|말고)$/.test(first.verb||'');
  let excluded;
  if(first.amount&&(bareChoice||instead&&columnAction(actions,first.amount,first.verb))){
   const marker=instead?.[0]||tail.match(/^\s*[,，]?\s*/)[0];
   const chosen=tail.slice(marker.length).match(columnObject);
   if(!chosen?.groups.amount)return [];
   const at=start+offset+claim[0].indexOf(first.amount);
   offset+=claim[0].length+marker.length;
   excluded={at,end:start+offset,text:'',negated:/않고/.test(marker)};
   claim=chosen;
  }
  const {amount,reference,verb,total,resultCase}=claim.groups;
  const rest=row.slice(offset+claim[0].length);
  if(/지(?:는)?$/.test(verb||'')&&/^\s*(?:않|못)/.test(rest))return [];
  // '아침에는 40명을, 저녁에는 20명을 모집한다'에서 두 행은 마지막 동사를 공유한다.
  let shared,sharedRest;
  if(!nominal&&!verb&&nextRow&&/^[\s,，]*$/.test(rest)){
   const header=termHits(names,nextRow).find(h=>/^(?:에는|엔|은|는|에)?\s*$/.test(nextRow.slice(0,h.at)));
   const right=nextRow.slice(header?.end||0),match=right.match(columnObject);
   shared=match?.groups.verb;
   if(shared)sharedRest=right.slice(match[0].length);
  }
  if(shared&&/지(?:는)?$/.test(shared))return [];
  if(!nominal&&!columnAction(actions,amount,verb||shared))return [];
  const valueAt=offset+claim[0].indexOf(amount||reference);
  if(plans.some(plan=>plan.at<=valueAt&&valueAt<plan.end))return [];
  const difference=change&&{...change.groups,at:start+hit.end+change[0].indexOf(change.groups.delta),end:start+hit.end+change[0].length};
  const resultClause=(sharedRest??rest).split(speechBoundary,1)[0];
  const objectVerb=verb||shared||'';
  const proposed=/(?:면|다면)$/.test(objectVerb);
  const stem=actionStem(objectVerb),ending=stem?objectVerb.slice(stem.length):'';
  const remainder=sharedRest??rest;
  const decisionClause=/^(?:하)?기로$/.test(ending);
  const complement=/^(?:할|을)$/.test(ending)?remainder.match(declaredFuture):
   decisionClause?decisionComplement(remainder):/^(?:하)?게$/.test(ending)?remainder.match(declaredResult):null;
  const afterPredicate=remainder.slice(complement?.[0].length||0);
  const hedge=afterPredicate.match(guessAfter);
  const guess=guessOnCount(lead+row.slice(0,hit.at),spec.orderedPairs)||Boolean(hedge&&(hedge[1]||hedge[2]||!nextRow));
  const nextAction=decisionClause&&complement&&nextRow&&/^[\s,，]*$/u.test(afterPredicate)&&nextRow.match(columnObject)?.groups;
 const nextStem=nextAction&&actionStem(nextAction.verb);
 const nextActionStated=nextStem&&columnAction(actions,nextAction.amount,nextAction.verb)&&statedEnding.test(nextAction.verb.slice(nextStem.length));
 const directStatus=decisionClause&&complement&&nonpastDecision(complement[0].trim(),'',true,afterPredicate,nextActionStated);
  const decided=complement&&!temporaryDecision.test(complement[0])&&(!directStatus||directStatus==='current');
  const stated=!guess&&(Boolean(nominal)||statedEnding.test(ending)||Boolean(decided));
  const linkedComplement=decided&&/(?:고요?|며)$/.test(complement[0]);
  const linked=Boolean(verb&&(linkedEnding.test(ending)||linkedComplement));
  const nextLead=nextRow&&linked&&afterPredicate.match(nextRowLead);
  const linksRow=Boolean(nextLead);
  const followup=linked&&countFollowup(afterPredicate,linkedComplement&&decisionClause&&complement);
  const adjuncts=[];
  const disposition=followup?.negation;
  if(disposition&&/(?:지(?:는|도)?\s*(?:(?:아직(?:도|은)?|여전히)\s+)?(?:않|못)|안\s)/.test(disposition[0])){
   const at=start+offset+claim[0].length+(complement?.[0].length||0)+followup.offset;
   adjuncts.push({at,end:at+disposition[0].length,text:' '});
  }
  // '다른 대학이 아닌 저희 동아리는'에서 부정하는 대상은 모집 행동이 아니라 다른 주체다.
  const own=subject.match(/[이가]\s+아닌\s+(?:저희|우리)(?:의)?(?:\s+[가-힣]+)*(?:은|는|이|가)\s*$/);
  if(own){
   const at=start+own.index+own[0].indexOf('아닌');
   adjuncts.push({at,end:at+2,text:' '});
  }
  let conditional=guess||/(?:할지|는지)(?:도|는)?$|(?:습니까|합니까|입니까|나요|까요)$/.test(objectVerb)||/^\s*[?？]/.test(afterPredicate)||
   /(?:할|을)$/.test(objectVerb)&&/^\s*(?:것\s*같|듯|지도\s*모)/.test(sharedRest??rest);
  let statedPurpose=resultClause.search(/(?:^|\s)(?:[가-힣]+\s+)?(?:계획|목적|목표)(?:은|는|이|가)\s/);
  if(proposed){
   const premise=(lead+row.slice(0,hit.at)).split(speechBoundary).at(-1);
   const example=/(?:^|\s)(?:만약(?:에)?|예를\s+들(?:어|면|자면)|가령)\s/.test(premise);
   // 가능·불가능과 의문은 이 원고의 목적 동사에 연결된 것만 읽는다. 전제나 별도 부연은 다른 술어다.
   const goal=goals.map(word=>({word,at:resultClause.indexOf(word)})).find(hit=>hit.at>=0);
   const predicate=goal&&resultClause.slice(goal.at+goal.word.length);
   // '…하려고 이 인원을 정한 것'의 긍정·부정은 앞의 가정이 아니라 실제 모집 목적에 걸린다.
   if(statedPurpose<0&&/^(?:하려고|하고자|하기\s*위해)\s+(?:(?:이|그)\s*(?:인원|수)(?:을|를|로)\s*(?:정|결정|확정)|(?:정|결정|확정)한\s*(?:인원|수|것|건|게))/.test(predicate||''))statedPurpose=goal.at;
   const ability=predicate?.match(/^(?:(?:할|해\s*(?:드릴|줄|둘|놓을|볼))\s+수\s+있|하는\s+(?:게|것(?:이|도)?)\s+가능)/);
   const uncertain=ability&&/^(?:을지|할지|하지\s*않|한지)/.test(predicate.slice(ability[0].length));
   const proposal=/^\s*(?:됩니다|돼요|좋겠습니다|좋겠어요)(?:\s|$)/.test(resultClause)||ability&&!uncertain;
   conditional=example||!proposal;
   if(!conditional&&!shared&&goal){
    // '모자라지 않게 더 마련'의 부정은 앞의 꾸밈말에만 걸린다. 목적 자체의 부정은 남긴다.
    const before=resultClause.slice(0,goal.at),base=start+offset+claim[0].length;
    for(const m of before.matchAll(/(?:^|\s)([가-힣]+)지\s*않(?:게|도록)(?=\s)/gu)){
     if(!goals.some(word=>m[1].startsWith(word.split(/\s+/).at(-1))))adjuncts.push({at:base+m.index,end:base+m.index+m[0].length,text:' '});
    }
   }
  }
  const previous=/(?:던|한)$/.test(verb||'')&&column.others.find(other=>termHits(columnName(other),rest).some(h=>!rest.slice(0,h.at).trim()));
  const onlyAt=amount?claim[0].indexOf(amount)+amount.length:-1;
  const only=onlyAt>=0&&claim[0][onlyAt]==='만'?start+offset+onlyAt:null;
  const end=start+offset+claim[0].length;
  // ‘모집하기로 한 번 더 확정합니다’의 1번은 결정을 반복한 횟수다. 이 보어 안에서만 인원표의 수량과 분리한다.
  const repetition=verb&&decided&&decisionClause&&complement[0].match(/(?<!\S)1번\s+더(?=\s)/u);
  const repeatedDecision=repetition?{at:end+repetition.index,end:end+repetition.index+repetition[0].length,text:'다시'}:null;
  return [{amount,reference,total,excluded,difference,proposed,conditional,adjuncts,resultCase,only,previous,repeatedDecision,stated,underReview:followup?.inactive||directStatus==='scheduled',
   entireDecision:followup?.entireDecision,undecidedComment:followup?.uncertain||decisionClause&&!decided,ambiguousOwner:directStatus==='ambiguousOwner',comparison:followup?.comparison?.groups,
   nextComparison:nextLead?.groups,sharesNext:Boolean(shared),
   nextCorrectionRow:shared||linksRow?start+row.length:undefined,start:start+hit.at,end,assertionEnd:end+(complement?.[0].length||0),valueAt:start+valueAt,
   conditionEnd:end+(shared?0:statedPurpose<0?resultClause.length:statedPurpose),
   at:start+offset+(reference?claim[0].indexOf(reference):0)}];
 });
 // 초안과 같다고 한 인원은 그대로 유효하다. 초안을 폐기하는 근거는 뒤에서 독립적으로 확정한 모집 진술이다.
 const assertions=claims.filter(c=>c.amount&&!c.conditional&&!c.previous);
 for(const draft of drafts){
  if(!assertions.some(c=>c.valueAt>=start+draft.end))continue;
  const linked=plans.filter(p=>p.prior===draft.at);
  plans.push({...draft,end:Math.max(draft.end,...linked.map(p=>p.end))});
 }
 const retained=claims.filter(c=>!plans.some(p=>p.draft&&start+p.at<=c.valueAt&&c.valueAt<start+p.end));
 for(const claim of retained){
  if(!claim.conditional)continue;
  // 같은 문장의 주절에 명시한 실제 인원은 앞 조건을 지울 때 보존한다.
  for(const other of retained)if(!other.conditional&&!other.previous&&other.start>=claim.end){
   claim.conditionEnd=Math.min(claim.conditionEnd,other.start);
  }
 }
 return {claims:retained,plans:plans.map(p=>({...p,at:start+p.at,end:start+p.end}))};
}
const listedAmount=new RegExp('^(?:에는|엔|에|은|는)?\\s*('+measuredQuantity+')'+nounEnd,'u');
// 총원이라고 한 뒤 모든 행과 그 수를 순서대로 열거했을 때만 합계를 계산한다.
function listedTotal(pairs,after,total){
 if(!total||pairs.length<2)return null;
 const stated=total.match(simpleQuantity),rows=rowAnchors(pairs,after);
 if(!stated||rows.length<pairs.length)return null;
 let end=0,sum=0,correct=true;
 for(const [i,pair] of pairs.entries()){
  const row=rows[i];
  if(row.index!==i||!/^\s*(?:(?:이고|이며|과|와)\s*)?[,，·:]?\s*$/.test(after.slice(end,row.at)))return null;
  const value=after.slice(row.end).match(listedAmount);
  if(!value)return null;
  const quantity=value[1].match(simpleQuantity);
  if(quantity[2]!==stated[2]||!choices(pair[1]).some(v=>numberText(v)===value[1]))correct=false;
  sum+=Number(quantity[1]);
  end=row.end+value[0].length;
 }
 const remainder=after.slice(end).trimStart();
 if(!quantityStatementEnd.test(remainder)&&!/^(?:입니다|이에요|예요|이다)(?=\s)/.test(remainder))return null;
 return correct&&Math.abs(sum-Number(stated[1]))<1e-8;
}
// 이미 '아침 40명, 저녁 20명을 모집합니다'라고 한 뒤 표의 총원만 덧붙일 수도 있다.
function precedingTotal(pairs,column,before,total){
 const stated=total?.match(simpleQuantity);
 if(!stated||pairs.length<2||!pairParts(pairs,before,undefined,column).parts)return null;
 let sum=0;
 for(const [,value] of pairs){
  const allowed=[...new Set(choices(value).map(numberText))];
  const quantity=allowed.length===1&&allowed[0].match(simpleQuantity);
  if(!quantity)return null;
  if(quantity[2]!==stated[2])return false;
  sum+=Number(quantity[1]);
 }
 return Math.abs(sum-Number(stated[1]))<1e-8;
}
function planEvidence(column,index,line,span){
 const plan=line.slice(span.at,span.end);
 let cut=plan.search(countHead),text=' ';
 if(cut<0)return {};
 // 실현되지 않은 목표를 제외할 때에도 실제 과거 수는 그 행의 출발값과 비교한다.
 for(const other of column.others){
  for(const past of termHits(columnName(other),plan)){
   const origin=plan.slice(past.end).match(statedOrigin);
   if(!origin)continue;
   if(typeof other==='object'&&origin[1]!==numberText(other.values[index]))return {wrong:true};
   cut=Math.max(cut,past.end+origin[0].length);
   text=' '+column.target+' ';
  }
 }
 return {edit:{at:span.at+cut,end:span.end,text}};
}
function contradictsColumn(column,index,amount,comparison){
 if(!comparison?.period||!comparison.direction)return false;
 const name=comparison.period.replace(/\s/g,'');
 const previous=column.others.find(o=>typeof o==='object'&&o.name.replace(/\s/g,'')===name);
 const from=previous&&numberText(previous.values[index]).match(simpleQuantity),to=amount?.match(simpleQuantity);
 return Boolean(from&&to&&from[2]===to[2]&&Math.sign(Number(to[1])-Number(from[1]))!==(comparison.direction==='많'?1:-1));
}
function applyEvidence(line,edits){
 // 모든 범위는 최초 받아쓰기의 좌표다. 겹친 계획·조건절을 두 번 잘라내지 않는다.
 const spans=[];
 for(const edit of edits.sort((a,b)=>a.at-b.at||b.end-a.end)){
  const last=spans.at(-1);
  if(!last||edit.at>=last.end)spans.push({...edit});
  else if(edit.end>last.end){
   last.end=edit.end;
   if(!last.text.trim())last.text=edit.text;
  }
 }
 let result='',cursor=0;
 for(const span of spans){
  result+=line.slice(cursor,span.at)+span.text;
  cursor=span.end;
 }
 return result+line.slice(cursor);
}
// 행마다 이미 말한 실제 수량을 기억하고, 철회·재확정은 원문에서 나온 순서로 적용한다.
// '아침 40명, 저녁 20명' 뒤의 '40명은 초안에만'은 마지막 행이 아닌 40명을 말했던 행의 정정이다.
function resolveCountStates(sections,pairs,line,scope){
 if(!sections.some(section=>section.rowStates.length||section.claims.some(c=>c.undecidedComment)))return {};
 const history=pairs.map(()=>[]),current=pairs.map(()=>null),pending=new Set(),ambiguous=new Set(),changed=new Set();
 const lastMention=pairs.map(()=>-1);
 const events=[];
 // 연결어미만 있는 수량은 바로 다음 행이 긍정 평서로 끝날 때 그 진술과 함께 확정된다.
 for(let i=sections.length-2;i>=0;i--){
  const next=sections[i+1],first=next.claims[0];
  for(const claim of sections[i].claims)if(claim.nextCorrectionRow!==undefined){
   // '아침 40명을 모집하기로 했고 저녁은 아직 미정'의 첫 결정은 자체 술어로 이미 끝났다.
   if(claim.stated&&!claim.sharesNext&&(!first||next.rowStates.some(state=>state.rowPending))){
    claim.nextCorrectionRow=undefined;
    continue;
   }
   claim.stated=claim.nextCorrectionRow===next.anchor?.at&&Boolean(first?.stated&&!first.conditional&&!first.proposed);
  }
 }
 for(const {anchor,claims,rowStates} of sections){
  for(const state of rowStates)events.push({at:state.at,anchor,state});
  if(anchor)for(const claim of claims){
   if(!claim.amount||claim.previous||claim.total||scope&&!scope(claim.valueAt))continue;
   lastMention[anchor.index]=Math.max(lastMention[anchor.index],claim.valueAt);
   if(!claim.conditional)events.push({at:claim.valueAt,anchor,claim});
  }
 }
 let uncertain=false,statement=[],shared=false,assertionEnd,correction;
 for(const {anchor,claim,state} of events.sort((a,b)=>a.at-b.at)){
  const row=anchor?.index;
  if(claim){
   // 독립된 정정 선언 바로 뒤의 실제 수량만 같은 행·단위의 마지막 진술을 고친다.
   if(correction){
    const previous=history[row].at(-1),between=line.slice(correction.end,claim.valueAt).replace(/^[\s.!?…]+/u,'');
    const adjacent=correction.nextRow===undefined||correction.nextRow===anchor.at;
    // 명시적으로 고쳐 부른 수에서 회의 날짜만 애매하면 앞 수를 다시 요구하지 않고 확신을 보류한다.
    if(adjacent&&!claim.proposed&&!speechBoundary.test(between)&&(claim.stated||claim.ambiguousOwner||claim.nextCorrectionRow!==undefined)){
     if(previous&&previous.amount.match(simpleQuantity)?.[2]===claim.amount.match(simpleQuantity)?.[2])correction.pairs.push([previous,claim]);
     if(claim.nextCorrectionRow===undefined){
      for(const [prior,currentClaim] of correction.pairs){prior.withdrawn=true;prior.replacedBy=currentClaim;}
      correction=undefined;
     }else{
      correction.end=claim.assertionEnd;
      correction.nextRow=claim.nextCorrectionRow;
     }
    }else{
     // 이미 밝힌 올바른 수와 같더라도 확인하지 못하는 정정 표현만으로 확신도를 올리지 않는다.
     if(adjacent&&!claim.stated&&previous?.amount===claim.amount&&!speechBoundary.test(between))uncertain=true;
     correction=undefined;
    }
   }
   // 철회된 수는 질문·추측·근거 없는 표현을 다시 말해도 확정된 값으로 복구되지 않는다.
   if(pending.has(row)&&(!claim.stated||claim.outside))continue;
   history[row].push(claim);
   current[row]=claim.amount;
   statement=shared?[...new Set([...statement,row])]:[row];
   shared=claim.sharesNext;
   assertionEnd=claim.stated?claim.assertionEnd:undefined;
   if(claim.undecidedComment)ambiguous.add(row);
   else if(!claim.proposed)ambiguous.delete(row);
   if(claim.stated&&changed.has(row)){
    pending.delete(row);
    claim.reasserted=true;
   }
   continue;
  }
  let targets=state.entireDecision&&statement.length?statement:row===undefined?[...pairs.keys()]:[row];
  if(state.authoredAmount){
   current[row]=state.authoredAmount;
   pending.delete(row);
   ambiguous.delete(row);
   continue;
  }
  if(state.correctionEnd){correction={end:state.correctionEnd,pairs:[]};continue;}
  if(state.reference){
   const end=correction?.end??assertionEnd;
   if(end===undefined||!referenceBridge.test(line.slice(end,state.at))){state.end=undefined;continue;}
  }
  correction=undefined;
  if(Object.hasOwn(state,'recalled')){
   // '아까 말한 수'는 마지막으로 말한 행이라고 단정할 수 없다. 한 행에서도 숫자를 고쳐 말했을 수 있다.
   const candidates=state.recalled===null?current.flatMap((value,i)=>value===null?[]:[i]):[state.recalled];
   if(state.claimSource!=='speaker'||candidates.length!==1||new Set(history[candidates[0]].map(claim=>claim.amount)).size!==1){
    for(const i of candidates)ambiguous.add(i);
    continue;
   }
   targets=candidates;
  }
  if(state.end){
   if(state.past&&!state.confirmed||state.denied)continue;
   const explicit=anchor&&!speechBoundary.test(line.slice(anchor.end,state.at))&&
    !anchor.claims.some(c=>c.end<=state.at&&!c.conditional&&!c.previous);
   if(!explicit){
    const active=current.flatMap((amount,i)=>amount===null?[]:[i]);
    // 숫자 없는 '이 인원'은 직전 진술을 가리킨다. 두 행이 한 동사를 공유하면 둘을 함께 가리킨다.
    const matches=state.amount?active.filter(i=>current[i]===state.amount):statement;
    if(state.amount&&matches.length>1){for(const i of matches)ambiguous.add(i);continue;}
    if(matches.length)targets=matches;
    else if(!state.confirmed)continue;
    else if(row===undefined&&!active.length){uncertain=true;continue;}
    else if(active.length>1){for(const i of active)ambiguous.add(i);continue;}
   }
   if(state.earlier){
    // '이전에 말한'만으로 앞선 답과 이번 답을 구별할 수 없다. 같은 행을 이어 말한 경우에만 철회한다.
    const resumed=targets.filter(i=>lastMention[i]>state.end);
    if(!resumed.length){for(const i of targets)ambiguous.add(i);continue;}
    targets=resumed;
   }
   if(state.unspecified){for(const i of targets)ambiguous.add(i);continue;}
   for(const target of targets){
    const quantity=state.amount??current[target];
    if(quantity===null){uncertain=true;continue;}
    changed.add(target);
    if(state.confirmed){
     if(!choices(pairs[target][1]).some(value=>numberText(value)===quantity))return {missing:pairLabel(pairs[target])};
     state.text=(state.text||'')+' '+choices(pairs[target][0])[0]+' '+quantity+' ';
     current[target]=quantity;
     pending.delete(target);
     ambiguous.delete(target);
    }
   }
   if(state.confirmed){statement=targets;shared=false;assertionEnd=state.end;continue;}
   targets=targets.filter(i=>!state.amount||state.amount===current[i]);
  }
  for(const index of targets){
   for(const past of history[index])if(!state.amount||past.amount===state.amount)past.withdrawn=true;
   pending.add(index);
   changed.add(index);
  }
 }
 if(pending.size)return {missing:pairLabel(pairs[pending.values().next().value])};
 // 여러 번 정정해도 각 자리는 마지막 확정 수를 가리킨다. 뒤에서부터 한 번만 연결한다.
 for(const [i,claims] of history.entries())for(let j=claims.length-1;j>=0;j--){
  const claim=claims[j];
  if(claim.replacedBy?.replacedBy)claim.replacedBy=claim.replacedBy.replacedBy;
  if(claim.amount===current[i])claim.withdrawn=false;
 }
 return {uncertain:uncertain||ambiguous.size>0};
}
// '지난 학기 25명에서 40명'은 두 셀과 단위가 맞아야 40명부터 이번 학기로 읽는다.
function tableTransitions(column,pairs,rows,line){
 const transitions=[];
 for(const previous of column.others){
  if(typeof previous==='string')continue;
  for(const label of termHits(previous.name,line)){
   const tail=line.slice(label.end),change=sourceToTarget.exec(tail)||deltaToTarget.exec(tail);
   if(!change)continue;
   const {topic,source,link,pastSubject,current,total}=change.groups;
   if(current&&!/^이번|^올/.test(column.target))continue;
   if(!current&&(topic&&/[는엔]$/.test(topic)||link&&link!=='에서'&&!pastSubject))continue;
   const lastRow=rows.findLast(anchor=>anchor.end<=label.at);
   if(!lastRow||!choices(pairs[lastRow.index][1]).some(w=>numberText(w)===total))continue;
   const origin=numberText(previous.values[lastRow.index]),a=origin.match(simpleQuantity),b=total.match(simpleQuantity);
   if(!a||!b||a[2]!==b[2]||source&&source!==origin)continue;
   const after=tail.slice(change[0].length),reached=after.match(destinationChange);
   if(pastSubject&&!reached)continue;
   transitions.push({at:label.end+change[0].lastIndexOf(total),label,change,lastRow,a,b,after,reached});
  }
 }
 return transitions;
}
// '장소는 아침에는 정했지만 저녁에는 아직…'에서 시간대는 장소를 나눈다.
// 직전 모집 진술 뒤에 새로 밝힌 화제·목적어를 따르고, 별도 대상이 없으면 행의 모집 수를 가리킨다.
const rowPendingLead=new RegExp('^(?:에는|엔|은|는|에)?\\s+(?:(?<choice>'+measuredQuantity+')'+
 '(?:(?:(?:\\s*(?:정도|쯤))?으?로\\s+(?:(?:확정|결정|정|모집)?할지|(?:확정|결정)될지|정해질지)|[을를]\\s+(?<candidateVerb>[가-힣]+지))'+
 '(?:\\s+(?<questionForm>여부(?:를|가)?|말지(?:를)?))?|'+
 '(?:이나|나|\\s+(?:또는|혹은))\\s+'+measuredQuantity+'\\s+중(?:에서)?)(?<choiceParticle>[은는도]|(?:만|조차|마저|까지|라도)(?:[은는도])?)?\\s+)?','u');
const parallelRow=/^[\s,，]*(?:(?:한편|반면(?:에)?|반대로|다만|그러나|하지만|그리고|그런데)[\s,，]*)?$/u;
// 이미 완료한 '확정한 뒤'의 목적어는 다음 행에서 확인한 대상까지 지배하지 않는다.
const precedingDecision=new RegExp('(?:^|[\\s,，])(?![가-힣]+\\s+(?:'+afterProcedure.source+'|나서)(?=[\\s,，]|$))'+directDecisionStem.source,'u');
const consultsMaterial=/^(?:(?:참고|참조|고려|검토|대조|열람|분석|점검|확인|활용|반영)(?:하|해|했)|살펴|읽)/u;
const fieldDisposition=/(?:^|\s)(확정|결정|정|취소|철회|보류|유보)(?:(?<negative>(?:하|되|해지)지(?:는|도)?\s*(?:않은|못한|않았던|못했던))|한|된|했던|됐던|해진|해\s*(?:둔|놓은))(?=\s|$)/gu;
function fieldIsSettled(description){
 const events=[...description.matchAll(fieldDisposition)];
 let settled=false;
 for(const [i,event] of events.entries()){
  const before=description.slice(0,event.index);
  const after=description.slice(event.index+event[0].length,events[i+1]?.index);
  // '확정한 적 없는'의 '없다'는 확정 경험을 부정한다. '취소한 적 없는'은 새 확정 사실을 만들지 않는다.
  const experience=after.match(/^\s+(?:적|사실|바)(?:[이은는도]|조차(?:도)?|마저(?:도)?)?(?=\s|$)/u);
  const exists=experience&&after.slice(experience[0].length).match(/(?:^|\s)(있|없)(?:는|던|었던)(?=\s|$)/u);
  const denied=event.groups.negative||/(?:^|\s)(?:안|못)\s*$/u.test(before)||experience&&exists?.[1]!=='있';
  const cancels=/^(?:취소|철회|보류|유보)$/u.test(event[1]);
  if(!denied)settled=!cancels;
  else if(!cancels)settled=false;
 }
 return settled;
}
function rowDecisionIsQuantity(before,pairs,predicate,choiceUnit,isTableMetric,following){
 const parts=before.trimEnd().split(speechBoundary);
 let topic=parts.pop().trim();
 const prior=parts.map(p=>p.trim()).filter(Boolean);
 // '장소는 정했습니다. 저녁에는 아직…'은 바로 앞 문장에서 말한 결정의 대상을 이어받는다.
 const previous=prior.at(-1);
 if(!topic&&previous&&(/(?:정했|결정했|확정했|정해졌)(?:습니다|어요|다)$/u.test(previous)||
  completedResult.test(previous)&&pairs.some(([label])=>termHits(label,previous).length)))topic=prior.pop();
 // 화제를 소개한 뒤 문장을 끊어도 바로 이어지는 결정의 대상은 같다.
 if(/(?:\s말인데(?:요)?|에\s+(?:대해|관해)(?:서)?(?:는)?\s+(?:말씀드릴게요|말씀드리겠습니다))$/u.test(prior.at(-1)))topic=prior.at(-1)+' '+topic;
 // '다만 사람이 적은 저녁에는'의 관형절은 시간대를 꾸민다. '몰리는'의 는도 새 화제가 아니다.
 for(const subject of topic.matchAll(/(?:^|[\s,，])[가-힣]+[이가](?=\s)/gu)){
  if(nextRowLead.exec(topic.slice(subject.index))?.groups.subject){topic=topic.slice(0,subject.index);break;}
 }
 // '장소를 예약하며 저녁에는…'은 장소의 결정을 이어 간다. 정하면서 참고한 자료는 앞서 밝힌 대상과 구분한다.
 const original=(topic+' ').replace(procedureObject,(phrase,at,text)=>{
  if(!/(?:고|며)$/u.test(phrase)||!parallelRow.test(text.slice(at+phrase.length)))return ' ';
  const verb=phrase.trimEnd().split(/\s+/u).at(-1);
  return precedingDecision.test(text.slice(0,at))&&consultsMaterial.test(verb)?' ':phrase;
 });
 const clause=original.replace(dateInModifiers,m=>' '.repeat(m.length));
 let quantity;
 for(const mention of clause.matchAll(/(?:^|[\s,，])([가-힣]+)([은는을를이가도]|부터|\s+말인데(?:요)?|에\s+(?:대해|관해)(?:서)?(?:는)?)(?=[\s,，]|$)/gu)){
  const noun=mention[1];
  if(mention[2].startsWith('에')){
   const rest=original.slice(mention.index+mention[0].length).trimStart();
   // '장소에 대해 논의한 뒤'에서는 장소가 논의의 대상이고, 뒤의 결정에는 별도의 목적어가 있다.
   if(rest&&!/^(?:[,，]|말씀드릴게요|말씀드리겠습니다)/u.test(rest)&&!pairs.some(([label])=>termHits(label,rest)[0]?.at===0))continue;
  }
  const modifier=original.slice(0,mention.index).trimEnd().split(/\s+/u).at(-1);
  const group=modifier?.replace(/의$/u,'');
  const otherGroup=isTableMetric&&/(?:자|진|팀|학생회|위원회)$/u.test(group)&&!isTableMetric(group)&&!isTableMetric(group+noun);
  const countNoun=/^(?:인원수?|수|수치|숫자|정원|모집)$/u.test(noun)&&!otherGroup;
  if(mention[2]==='부터'&&!countNoun&&!reviewTarget.test(noun))continue;
  if(/(?:에|에서|부터|까지|으로|로)$/u.test(noun)||pairs.some(([label])=>choices(label).includes(noun)))continue;
  // '아침 시간대는', '신청자가 많은 아침에는'에서 기준을 꾸미는 말은 모집 인원을 대체하지 않는다.
  if(/^(?:시간대|회차|타임|것|쪽|편)$/u.test(noun)&&
   (pairs.some(([label])=>choices(label).includes(modifier))||/^(?:첫|둘째|마지막|다음|같은|다른)$/u.test(modifier)))continue;
  if(/[은는]/u.test(mention[2])&&opposites.some(axis=>axis.some(re=>re.test(noun+mention[2]))))continue;
  // '운영진이 정했다'의 주어는 사람이다. '장소가 정해졌다'의 주어는 결정의 대상이다.
  if(/[이가]/u.test(mention[2])&&!/(?:정해[지졌]|(?:확정|결정)[되됐])/u.test(clause.slice(mention.index)+predicate))continue;
  // '장소는 … 20명으로 할지'는 사람 수로 화제가 바뀌지만 '담당자는 … 2명으로 할지'는 담당자의 수다.
  quantity=countNoun||Boolean(choiceUnit&&(choiceUnit!=='명'||reviewTarget.test(noun)));
 }
 if(quantity!==undefined)return quantity;
 if(!choiceUnit&&/(?:서|므로|때문에)$/u.test(predicate)){
  // '못해서 비워 둔 시식 장소 칸'에서 빈칸이 무엇인지 뒤에 명시한다. 명사구의 첫 목적격을 넘지 않는다.
  const field=following.split(speechBoundary,1)[0].match(/^\s*((?:(?![가-힣]+[을를]\s)[가-힣\d]+\s+)+?)([가-힣]+)\s+(?:칸|항목|(?:입력|작성|기입|기재)란)(?:[은는을를이가]|에(?:는|도)?)?(?=[\s,.!?，]|$)/u);
  // 따로 확정한 장소는 앞의 '미정' 대상일 수 없다. 다른 칸을 꾸미는 설명만으로 모집 인원 노트를 내지는 않는다.
  if(field&&reviewTarget.test(field[2])&&!fieldIsSettled(field[1])&&!namesRecruitmentPlan(field[1]+field[2])){
   const modifiesField=field[1].trim().split(/\s+/u).some(word=>{
    const final=JONG[(word.charCodeAt(word.length-1)-0xac00)%28];
    return final==='ㄴ'||final==='ㄹ';
   });
   if(modifiesField)return false;
  }
 }
 return true;
}
const quoteLead=/인용|이렇게|다음과\s*같이/u;
const quotePairs=new Map([['“','”'],['‘','’'],['「','」'],['『','』'],['"','"'],["'","'"]]);
const quoteWriting=/(?:이렇게|다음과\s*같이)\s+(?:(?:쓰여|써|적혀|기재되어)\s*있(?:습니다|어요|다)|(?<active>썼|적었|안내했)(?:습니다|어요|다))$/u;
const applicationTeam=/^(?:동아리|팀|조)$/u;
function deliveryToLearner(words,verb){
 // '학교에'는 보내는 곳, '학교에서'는 출발점이다. 시간·수단의 부사어로 수령자를 추측하지 않는다.
 for(let i=words.length-1;i>=0;i--){
  const word=words[i];
  if(/^(?:제게|내게)(?:는|도|만)?$/u.test(word))return true;
  const to=word.match(/^(.+?)(에게|한테|께|에|(?:으)?로)(?:는|도|만)?$/u);
  if(!to)continue;
  const [,name,particle]=to;
  if(/^(?:저|나|저희|우리)$/u.test(name)||applicationTeam.test(name)&&ownsTableEntry(words[i-1]))return true;
  if(/^(?:에게|한테|께)$/u.test(particle)||physicalSite.test(name)||applicationTeam.test(name))return false;
 }
 // 이미 받아 쓴 양식과 달리, 수령자를 밝히지 않은 미래 발송은 제출 주체를 보증하지 않는다.
 return !verb.normalize('NFD').endsWith('ᆯ');
}
function applicationRole(word){
 if(/^(?:[쓴쓸낸낼]|(?:쓰|내)는|적[은을]|(?:작성|완성|기재|제출)(?:한|할|하는|하신|하실))$/u.test(word))return 'applicant';
 // ‘보내 주신’과 ‘보내주신’은 같은 전달 동작이다. 본용언이 없으면 ‘양식을 준’ 꼴이다.
 if(/^(?:(?:보내|나눠|나누어|건네|전해|(?:전달|배부|제공)(?:해|하여))?(?:[준줄]|주[는신실])|보[낸낼]|건[넨넬]|(?:전달|배부|제공)(?:한|할|하는|하신|하실))$/u.test(word))return 'supplier';
}
// 원고의 현재·최종 답을 직접 밝히는 표지는 인용한 답과 서류의 소유 표현에 공통이다.
const currentAnswerLabels=['이번','현재','최종'];
const ownedAnswerHead=new RegExp('(?:^|\\s)(?:제|내|(?:저|나|저희|우리)의)\\s+(?:(?:'+currentAnswerLabels.join('|')+')\\s+)*(?:답변?|대답)(?:은|는|을|입니다)(?=\\s|$)','u');
function quotationSource(sentence,answerDocument){
 if(!quoteLead.test(sentence))return;
 const cites=/(?:다음|이어지는)\s*(?:문장|말|내용)[은는을를]?.*인용(?:합니다|하겠습니다|하겠어요|한다)$/u.test(sentence);
 const writing=sentence.match(quoteWriting);
 if(!cites&&!writing)return;
 const lead=(writing?sentence.slice(0,writing.index):sentence).trim(),words=lead.split(/\s+/u);
 const heads=answerDocument?.map(name=>name.trim().split(/\s+/u).at(-1));
 const source=words.findLastIndex(word=>/(?:에|에서)(?:는|도|만)?$/u.test(word)||
  messageNoun.test(word.replace(/[을를은는의]$/u,''))||heads?.some(head=>word===head+'을'||word===head+'를'));
 if(source===-1)return cites?'external':undefined;
 const head=words.slice(0,source+1).join(' ');
 const document=answerDocument&&termHits(answerDocument,head).find(hit=>/^(?:에(?:서)?|[을를])(?:는|도|만)?$/u.test(head.slice(hit.end)));
 // ‘지난 학기 자료를 참고해서’는 이미 끝난 절이다. 작성 시점은 실제 답을 적는 문서에 붙은 말을 따른다.
 const procedure=[...head.matchAll(procedureObject)].at(-1);
 const record=words.slice(procedure?head.slice(0,procedure.index+procedure[0].length).trim().split(/\s+/u).length:0,source);
 const past=record.some((word,i)=>previousRecord.test((record[i-1]??'')+' '+word.replace(/의$/u,'')));
 if(past)return 'external';
 const ownedAnswer=ownedAnswerHead.test(head);
 const statedWriter=ownedAnswer||words.slice(source+1).some(word=>speakerSubject.test(word));
 const actors=[];
 const roles=words.slice(0,source).map(applicationRole),lastAction=roles.findLastIndex(Boolean);
 let author,modifierStart=0,actorAt=-1;
 for(const [i,word] of words.entries()){
  if(i===source)continue;
  if(speakerSubject.test(word)||/^(?:저는|나는|저희는|우리는)$/u.test(word)){
   actors.push('speaker');
   actorAt=i;
  }else if(anotherClaimActor(word)){
   // 우리 동아리/팀/조가 제출하는 답은 자신이 속한 모임의 답이다.
   // '우리 선생님이'는 다른 개인, '선생님께'는 제출을 받는 사람이다.
   const belongs=/^(?:속한|소속된|가입한)$/u.test(words[i-1])&&actors.at(-1)==='speaker'&&
    !words.slice(actorAt+1,i-1).some(token=>/(?:[을를에]|에서|에게|한테|의)$/u.test(token));
   const member=ownsTableEntry(words[i-1])||belongs,subject=word.replace(/[이가]$/u,'');
   const team=applicationTeam.test(subject);
   actorAt=i;
   const role=member&&!personalOwner.test(subject+'의')?'uncertain':'other';
   actors.push(member&&team?'speaker':role);
  }
  else if(i<source&&/[ᆫᆯ]$/u.test(word.normalize('NFD'))){
   // '선생님이 보내 주신 학교 지원서'에서 선생님은 양식을 보낸 사람이다. 그 뒤의 '썼습니다'는 화자의 행동이다.
   // 신청서를 작성·제출할 사람은 답의 주체다. 양식을 보내 준 사람은 답을 낼 사람과 다를 수 있다.
   const role=roles[i];
   // '오늘 보내주신'에서 '오늘'의 받침과 '대신 제출할'의 '대신'은 동작의 끝이 아니다.
   if(document&&!role&&i<lastAction)continue;
   if(role==='applicant')author=words[i-1]==='대신'?'proxy':actors.at(-1);
   else if(role==='supplier'&&actors.at(-1)!=='speaker'&&!deliveryToLearner(words.slice(actorAt+1,i),word))author??='uncertain';
   else if(!role&&actors.at(-1)==='other'&&actors.length>1&&word!=='다른')author??='uncertain';
   if(actors.length>1||actors.length&&statedWriter&&role==='supplier'){
    // '다른 선생님이 보내 주신'까지는 양식을 보낸 주체의 절이다.
    // 그 뒤 '다른 신청서'라고 했을 때만 '다른'이 제출 문서를 꾸민다.
    actors.pop();
    modifierStart=i+1;
   }
  }
 }
 const writer=actors.at(-1);
 if(document){
  if(author==='other'||writer==='other')return 'external';
  // '선생님의 안내에 따라 신청서에 썼다'에서 선생님이 소유하는 것은 안내다.
  // '우리 동아리의 신청서'처럼 문서 바로 앞 소유격이 학습자 쪽을 가리킬 수도 있다.
  const modifier=head.slice(0,document.at).trim().split(/\s+/u).slice(modifierStart);
  // 처소격·목적격 뒤에 오는 도움이나 작성 과정은 소유격과 답 문서를 연결하지 않는다.
  const ownerAt=modifier.findLastIndex(word=>ownsTableEntry(word)||word.endsWith('의')||word==='다른');
  const attached=ownerAt>=0&&modifier.slice(ownerAt+1).every(word=>!/(?:[을를에]|에서|에게|한테|으로|로)$/u.test(word));
  const owner=attached?modifier[ownerAt]:undefined;
  const ours=ownsTableEntry(owner)||owner?.endsWith('의')&&ownsTableEntry(modifier[ownerAt-1])&&!personalOwner.test(owner);
  if(owner==='남의'||owner==='다른')return 'external';
  if(owner?.endsWith('의')&&!ours){
   if(modifier[ownerAt-1]==='다른'||!writing?.groups.active||writer!=='speaker')return 'external';
   // 화자가 쓴 것만으로 어느 단체가 제출할 문서인지는 정해지지 않는다.
   if(!ownedAnswer)return 'uncertain';
  }
  if((author==='uncertain'||writer==='uncertain'||author==='proxy')&&!ours&&!ownedAnswer)return 'uncertain';
  if(!cites||ours||ownedAnswer||author==='speaker')return;
  return 'uncertain';
 }
 if(cites)return 'external';
 if(writing.groups.active)return writer==='other'?'external':undefined;
 const documentName=words[source].replace(/(?:에(?:서)?(?:는)?|[을를은는의])$/u,'');
 return answerDocument&&!messageNoun.test(documentName)?'uncertain':'external';
}
function quotationEnd(line,start){
 const closing=quotePairs.get(line[start]);
 if(!closing)return -1;
 const stack=[closing];
 for(let i=start+1;i<line.length;i++){
  const char=line[i];
  if(char===stack.at(-1)){
   stack.pop();
   if(!stack.length)return i+1;
  }else if(quotePairs.has(char))stack.push(quotePairs.get(char));
 }
 return -1;
}
const tableValueRef=/(?:^|[\s,，])(?:이|그)\s*(?:두\s*)?(?:수치|숫자|값|인원)(?:[가이은는을를])?(?=\s|$)/u;
function planOwnerSize(words){
 const last=words.at(-1),team=applicationTeam.test(last?.replace(/의$/u,''));
 if(ownsTableEntry(words.at(team?-2:-1)))return team?2:1;
 if(!/^(?:정한|확정한)$/u.test(last))return 0;
 const size=words.at(-2)==='직접'?3:2;
 return speakerSubject.test(words.at(-size))?size:0;
}
const learnerPlanOwner=lead=>planOwnerSize(lead.trim().split(/\s+/u))>0;
// 완료형 '하였-'과 준말 '했-'은 같은 결정이다. 주절 끝의 평서형만 현재 답으로 쓴다.
const assertedHada=/(?:했|하였)(?:습니다|어요|다|죠|지요|고요|네요|는데요)|합니다|해요|한다/u;
const currentTableDecision=new RegExp('기로\\s+(?:정|결정|확정)?(?:'+assertedHada.source+')\\s*$','u');
const speechAct=new RegExp('^(?:말씀드(?:리|려)|말(?:하|해)|알(?:리|려)|밝(?:히|혀)|(?:보고|설명|전달|전)(?:하|해))'.normalize('NFD'),'u');
function teamOwnedBySpeaker(name,owner){
 return applicationTeam.test(name)&&ownsTableEntry(owner);
}
const recruitingGroup=name=>applicationTeam.test(name)||/(?:학생회|위원회|운영진|팀|동아리)$/u.test(name);
// 장소·기관으로 모두 쓰이는 이름은 단독으로 모집 주체를 밝히지 못한다. 강당·회의실 등은 앞서 쓰는 장소 판별을 공유한다.
const institutionSite=/(?:센터|학교|대학|기관|회사|사무소|연구소|학원)$/u;
const spatialPosition=/^(?:이쪽|그쪽|저쪽|왼쪽|오른쪽|앞|뒤|옆|안|밖|바깥|근처|맞은편)$/u;
const recruitmentVenue=word=>word==='캠퍼스'||spatialPosition.test(word)||physicalSite.test(word)&&!institutionSite.test(word);
const recruitmentChannel=/^(?:온라인|오프라인)$/u;
const separateEvent=/^(?:다른|별도|별개|옆|타|외부|남|다음|지난|이전|다다음|저번|차기)$/u;
const eventNoun=(word,events)=>word==='행사'||events?.includes(word);
// '다른 한국어학과'의 학과는 이름이고, '다른 대학과 공동으로'의 과는 대학에 붙인 조사다.
const eventGroup=name=>recruitingGroup(name)||institutionSite.test(name)||name==='반'||name==='과'||
 name.endsWith('학과')&&!institutionSite.test(name.slice(0,-1));
// 국립국어원(2023), ‘국어 기초 어휘 선정 및 어휘 등급화 목록 전체.xlsx’ (공공누리 제1유형).
// https://www.korean.go.kr/front/reportData/reportDataView.do?report_seq=1160
// 전체 시트 B열의 한글 명사(D열) 중 앞 음절 받침에 맞게 이/가로 끝나는 표제어를 중복 없이 추렸다.
// ‘달팽이 동아리의’ 안에서 달팽이를 온전한 명사로 읽는다. 실제 모집 주어나 일반 대사에는 적용하지 않는다.
const clubLabelNouns=new Set(`가난뱅이 가랑이 가루받이 가슴앓이 가을걷이 가을맞이 각설이 간덩이 간이 감옥살이 갓난쟁이 강냉이 개가 개구쟁이 개량아궁이 갯지렁이 거름종이 거북이 거짓말쟁이
거짓말투성이 걸음걸이 걸이 검둥이 검정이 겁쟁이 겉넓이 겉절이 게으름뱅이 겨드랑이 겨레붙이 겨우살이 경이 계란말이 고가 고갱이 고기잡이 고래잡이 고무줄놀이
고싸움놀이 고양이 고자질쟁이 고쟁이 고집쟁이 고추냉이 곡괭이 골뱅이 골잡이 곰팡이 곱사등이 공기놀이 공놀이 공예가 공이 공처가 관등놀이 관자놀이 광대놀이 괭이
교가 구덩이 구두닦이 구렁이 구렁텅이 국말이 굼벵이 굽이 궁둥이 귀가 귀걸이 귀양살이 귀염둥이 귀퉁이 그루갈이 글쓴이 글쟁이 금덩이 금붙이 기름종이 기름투성이
기차놀이 길놀이 길라잡이 길모퉁이 길이 길잡이 깊이 까막눈이 깍쟁이 깜빡이 깜찍이 깨순이 깽깽이 꺼벙이 꺾꽂이 껌팔이 꼬맹이 꼬챙이 꼭두각시놀이 꽃가루받이 꽃꽂이
꽃놀이 꽃목걸이 꽃송이 꾀돌이 꿍꿍이 끈끈이 나들이 나부랭이 낚시걸이 난쟁이 날품팔이 남사당놀이 남의집살이 남향받이 납덩이 내숭쟁이 냉이 넓이 네쌍둥이 논갈이
놀이 농부가 높낮이 높이 누렁이 눈높이 눈덩이 눈두덩이 눈송이 눈퉁이 늙은이 능구렁이 늦깎이 늦둥이 다듬이 다듬잇방망이 닥종이 단풍놀이 달걀말이 달덩이 달맞이
달팽이 담쟁이 대가 대강이 대꼬챙이 대장장이 더듬이 더부살이 덜렁이 덩이 도가 도둑고양이 도롱이 도매가 도배장이 독지가 돈놀이 돈벌이 돌덩이 돌맞이 돌멩이
돌연변이 돌잡이 돌팔이 동강이 동양화가 동이 되풀이 됨됨이 두견이 두해살이 뒤꽂이 뒤풀이 들놀이 들이 등받이 등성이 딸딸이 딸랑이 땀받이 땀투성이 땅덩이 때밀이
땜장이 땟덩이 떠돌이 떡볶이 떨이 떼쟁이 뚜쟁이 뚱뚱이 뜻풀이 마구잡이 마당놀이 마수걸이 막내둥이 막둥이 만신창이 만화가 맏이 말괄량이 말놀이 말더듬이 말라깽이
말썽쟁이 망둥이 맞벌이 매잡이 맨몸뚱이 맹꽁이 머슴살이 먹이 먼지떨이 먼지투성이 멋쟁이 멍멍이 멍청이 명절놀이 모눈종이 모래투성이 모퉁이 목걸이 목화송이 몸길이
몸뚱이 못난이 못뽑이 몽둥이 무말랭이 무허가 문둥이 물갈이 물굽이 물놀이 물동이 물막이 물받이 물웅덩이 뭉텅이 미닫이 미련퉁이 미장이 미치광이 민속놀이 밑넓이
바깥나들이 바늘꽂이 바람둥이 바람막이 바랭이 바짓가랑이 반닫이 반딧불이 발걸이 밤송이 밥벌이 방망이 밭갈이 배불뚝이 배앓이 뱃놀이 번화가 벌거숭이 벌이 베짱이
벼슬살이 벽걸이 변덕쟁이 병정놀이 보퉁이 복덩이 복쟁이 본토박이 봄나들이 봄놀이 봄맞이 봉급쟁이 부가 부엉이 부엌살이 부지깽이 분갈이 분풀이 불꽃놀이 불놀이
불덩이 붙박이 빚쟁이 빨갱이 빨랫방망이 뺀질이 뺑뺑이 뻥쟁이 사면초가 사물놀이 사자놀이 삭정이 산굽이 산대놀이 산등성이 산모퉁이 살림살이 살붙이 살쾡이 살풀이
삼발이 상이 상처투성이 새해맞이 색종이 서가 서양화가 서예가 석수장이 세도가 세상살이 셋방살이 소금쟁이 소꿉놀이 소매가 소몰이 소용돌이 속앓이 손님맞이 손잡이
손톱깎이 솜덩이 솜방망이 송이 송충이 쇠붙이 쇳덩이 수다쟁이 수신제가 순둥이 술주정뱅이 승강이 승냥이 시가 시집살이 식충이 신토불이 실랑이 실수투성이 실지렁이
심술쟁이 심심풀이 십자가 십자말풀이 쌍둥이 씀씀이 아궁이 아지랑이 아편쟁이 안무가 앉은뱅이 알갱이 알궁둥이 알맹이 알몸뚱이 앞잡이 애꾸눈이 애늙은이 애송이 애주가
애처가 애호가 액막이 야옹이 양동이 양송이 어깨걸이 어린이 어중이떠중이 얼간이 얼갈이 얼음덩이 엄살쟁이 엉덩이 여가 여닫이 여러해살이 여름살이 역사가 연구가
연주가 연탄아궁이 연필깎이 연필꽂이 옆넓이 오광대놀이 오뚝이 오른손잡이 오막살이 오메가 오이소박이 옥살이 올챙이 옷걸이 옹기장이 옹알이 옹이 왕눈이 외가 외톨이
왼발잡이 왼손잡이 요가 요술쟁이 욕심쟁이 욕쟁이 우렁쉥이 우렁이 웅덩이 원숭이 월급쟁이 유가 윷놀이 은종이 음높이 응석받이 이갈이 인생살이 자가 잔챙이 잠방이
장수풍뎅이 재가 재떨이 저가 전갱이 전이 전쟁놀이 절굿공이 절름발이 젊은이 점박이 점쟁이 정강이 정치가 젖먹이 종살이 종이 주가 주둥이 주정뱅이 주제가 중매쟁이
중저가 쥐불놀이 지렁이 지은이 지킴이 지팡이 질경이 집고양이 집들이 징역살이 짚신장이 짝짝이 쩔뚝발이 쭉정이 찡찡이 차돌멩이 차전놀이 창갈이 책꽂이 처가 처가살이
첫나들이 초가 초상화가 총알받이 추가 칠푼이 침쟁이 카드놀이 칸막이 코맹맹이 코찡찡이 타향살이 탈놀이 탈춤놀이 탑돌이 턱걸이 턱받이 털갈이 털북숭이 토기장이
토끼몰이 토박이 투자가 특이 파랑이 판막이 판매가 팔걸이 팔삭둥이 패랭이 팽이 펴낸이 편지꽂이 폐가 포도송이 폭죽놀이 푸른곰팡이 풀이 품앗이 품팔이 풍뎅이
풍류놀이 풍물놀이 피난살이 피란살이 피붙이 피투성이 핏덩이 하기휴가 하루갈이 하루살이 한살이 한해살이 해돋이 해맞이 허가 허풍쟁이 호랑이 호사가 홀쭉이 화가
화전놀이 화풀이 휘묻이 휴가 흉내쟁이 흔들이 흙덩이 흙투성이 흥부가 흰둥이`.split(/\s+/u));
// 명사에서 주격을 뗀 뒤에도 두 음절 이상의 한국어 이름이 되는 경우(위키데이터, CC0).
// P31 이름, P407 한국어, P1705 한글 표기와 위 명사 목록의 교집합. 한 음절 '종' 때문에 '종이'를 제외하지 않는다.
const ambiguousLabelStems=new Set('세도 애주 연구 연주 은종 정치 정강 지은 파랑 호랑'.split(' '));
// 같은 국립국어원 명사 자료의 분야(H열)가 동물 또는 식물인 표제어.
const biologicalClubNouns=new Set(`가루받이 갯지렁이 겨우살이 고갱이 고양이 고추냉이 골뱅이 구렁이 굼벵이 꽃가루받이 냉이 능구렁이 달팽이 담쟁이 더듬이 두견이 두해살이 망둥이 맹꽁이 몸길이 바랭이 반딧불이
베짱이 복쟁이 부엉이 살쾡이 소금쟁이 송이 송충이 승냥이 실지렁이 양송이 여러해살이 올챙이 우렁쉥이 우렁이 원숭이 장수풍뎅이 전갱이 지렁이 질경이 패랭이 풍뎅이 하루살이
한살이 한해살이 호랑이`.split(/\s+/u));
// 같은 어휘표에서 동물의 생애 단계·친자를 뜻하는 독립 명사. 아기는 사람과 동물 양쪽에 쓴다.
const animalLifeStage=new Set(['새끼','아기','어미']);
function clubTopicModifier(word){
 if(!word||ownsTableEntry(word)||eventGroup(word.replace(/의$/u,''))||recruitingHumanNoun(word))return false;
 // '백두산 호랑이', '호랑이 돌보기'에서 앞뒤에 따로 붙은 내용어와 동아리 머리를 구별한다.
 return /^[가-힣]+$/u.test(word)&&!eventPhraseBreak(word);
}
// 낱말을 붙여 쓴 '국물떡볶이'도 '국물 떡볶이'와 같은 명사로 읽는다.
// 두 글자 꼬리만 일치하는 임의의 이름과 인명으로도 쓰이는 꼬리는 복합 명사의 근거로 삼지 않는다.
const maxClubNounLength=Math.max(...Array.from(clubLabelNouns,word=>word.length));
function compoundClubLabel(word){
 for(let i=Math.max(1,word.length-maxClubNounLength);i<=word.length-3;i++){
  const head=word.slice(i);
  if(clubLabelNouns.has(head)&&!ambiguousLabelStems.has(head.slice(0,-1)))return true;
 }
 return false;
}
function ambiguousClubName(word,teamIsSubject=false,previous,next){
 const part=word.match(/^([가-힣]+)([이가을를로])$/u);
 if(!part||word.endsWith('으로')||eventGroup(part[1])||personalRole.test(part[1])||personalOwner.test(part[1]+'의'))return false;
 // ‘우리 반 지수가 동아리의 …’에서 뒤의 동아리가 앞 사람의 주격을 지우지 않는다.
 // ‘종이 공예’의 ‘종이’는 완전한 명사이므로 끝 글자를 조사로 떼지 않는다.
 const [,stem,ending]=part;
 if(ending==='이'||ending==='가'){
  const nominative=(stem.charCodeAt(stem.length-1)-0xac00)%28===0?'가':'이';
  // ‘저희 꽃꽂이 동아리가’에서는 명칭 뒤의 동아리에 이미 주격이 붙어 있다.
  // ‘우리 신입생 지수가’의 앞 두 낱말은 지수가 동아리 이름이라는 근거가 아니다.
  if(teamIsSubject||ending!==nominative)return true;
  // ‘지은이’와 ‘연주가’는 명사로 읽어도, 사람 이름에 주격을 붙여 읽어도 문장이 된다.
  if(lessonPeople.has(stem)||ambiguousLabelStems.has(stem)){
   if(!biologicalClubNouns.has(word))return false;
   if(animalLifeStage.has(previous))return true;
   return !recruitingHumanNoun(previous)&&(clubTopicModifier(previous)||clubTopicModifier(next));
  }
  return clubLabelNouns.has(word)||compoundClubLabel(word)||/(?:놀이|고양이|지킴이|꽂이|맞이|걸이|잡이)$/u.test(word);
 }
 return true;
}
const eventPhraseBreak=word=>excludedAlternative.test(word)||!/^\p{L}+$/u.test(word)||/^(?:달리|함께|같이|대신)$/u.test(word)||
 /(?:[은는이가을를와과]|보다|처럼|에서|에게|한테|로|에|하고|지만|해서)$/u.test(word);
function clubNameAt(words,at){
 if(!ambiguousClubName(words[at],false,words[at-1],words[at+1]))return false;
 for(let i=at+1;i<words.length;i++){
  const word=words[i];
  if(word.endsWith('의'))return applicationTeam.test(word.slice(0,-1));
  if(ownsTableEntry(word)||separateEvent.test(word)||/[가-힣](?:한|할|된|될|던)$/u.test(word)||eventPhraseBreak(word)&&!ambiguousClubName(word,false,words[i-1],words[i+1]))break;
 }
 return false;
}
const hasFinal=syllable=>(syllable.charCodeAt(0)-0xac00)%28!==0;
// '쓰신', '읽으실', '만드신', '모으신', '확인하시는'에서 높임 관형형의 기본 어간을 돌려준다.
// 받침 있는 어간 뒤에는 '-으시-'가 와야 하므로 '입실', '심신', '결실'처럼 받침 뒤 '-신/-실'은 높임 관형형이 아니다.
function politeAdnominalStem(word){
 const part=word.match(/^([가-힣]+?)(시는|시던|[신실])$/u);
 if(!part||word==='지하실')return;
 const [,stem,suffix]=part,last=stem.slice(-1);
 if(stem.length>=2&&last==='으'){
  const base=stem.slice(0,-1);
  if(hasFinal(base.slice(-1))&&recruitingPredicates.has(base))return base;
 }
 if(hasFinal(last))return;
 // '내신', '사실', '자신', '가신'처럼 두 글자 명사와 겹치지 않게 한 글자 어간은 쓰임이 분명한 것만 받는다.
 if(suffix.length===1&&stem.length===1)return /^(?:보|쓰|주|하)$/u.test(stem)?stem:undefined;
 if(recruitingPredicates.has(stem)||stem.endsWith('하'))return stem;
 // ㄹ 탈락('만드신' → 만들)은 '여신', '노신' 같은 명사를 피하려고 두 글자 이상 어간에서만 되돌린다.
 if(stem.length>=2){
  const base=stem.slice(0,-1)+String.fromCharCode(last.charCodeAt(0)+8);
  if(recruitingPredicates.has(base))return base;
 }
}
function memberRecruitmentTopic(words,at,column,pairs,leadsRows=false){
 const topic=words[at].match(/^([가-힣]+)[은는]$/u),owner=words[at-1];
 if(!topic)return false;
 const noun=topic[1];
 // ‘우리 반 지수는’은 사람을 화제로 삼지만 ‘우리 동아리는’, ‘우리 시식회에서는’은 다르다.
 if(/(?:에서|에|으로|부터|까지)$/u.test(noun)||(!leadsRows||ownsTableEntry(owner))&&eventGroup(noun)||eventNoun(noun,column.subjectEvents)||
   speakerNoun.test(noun)||column.subjects?.includes(noun)||recruitmentVenue(noun)||pairs.some(([label])=>choices(label).includes(noun)))return false;
 if(leadsRows){
  // '수필가는 아침에는 … 저녁에는 … 모집합니다'의 첫 화제는 두 행에 걸린다.
  // 표의 지표나 시점 자체는 모집자를 밝히지 않는다.
  const lead=words.slice(0,at+1).join(' ');
  // '첫 칸에 적을 내용은'도 신청서의 항목을 가리킨다. '신청서의 담당자는'은 사람을 가리킨다.
  if(/^(?:빈?칸|란|항목|행|열|내용)$/u.test(noun)){
   // 칸을 읽는 사람과 그 내용을 정하거나 적는 사람은 다르다. '정한 표의 첫 칸'에서는 표를 정했다.
   let i=at,verb,polite;
   while(--i>=0){
    verb=words[i];
    polite=politeAdnominalStem(verb);
    if(recruitmentAdnominal(verb)||polite)break;
    if(eventPhraseBreak(verb))return false;
   }
   if(i<0)return false;
   const authored=!words.slice(i+1,at).some(word=>word.endsWith('의'))&&
    (applicationRole(verb)==='applicant'||directDecisionStem.exec(verb)?.index===0||
     /^(?:쓰|맡|적|만들|기입하|배정하)$/u.test(polite??'')||/^(?:(?:맡|적)(?:[은을]|는|던)|(?:기입|배정)(?:한|할|하는))$/u.test(verb));
   let other;
   for(i--;i>=0;i--){
    const word=words[i];
    const actor=word.match(/^(.+?)(?:께서(?:는|도)?|[은는이가])$/u);
    if(actor){
     const self=rowSpeaker(word);
     if(!self&&!recruitmentParticipant(actor[1],column.recruiterNames))break;
     const outsider=!self&&!speakerInRecruitingGroup(words,i,actor[1],column.recruiterNames);
     if(other!==undefined)return outsider; // '지수는 제가 읽을 내용은 … 모집합니다'의 모집자는 지수다.
     other=outsider;
     i=recruitingPersonStart(words,i,actor[1],column.recruiterNames);
     continue;
    }
    if(other!==undefined&&linkedRecruiter(word,column.recruiterNames))continue;
    if(!opinionAdverb.test(word)&&!/(?:[을를에]|에서|에게|한테)$/u.test(word))break;
   }
   return authored&&other===true;
  }
  const adnominal=recruitingPredicates.has(noun)&&/(?:[이가을를에]|에서|보다)$/u.test(owner??'');
  return !adnominal&&!recruitmentTimeHeading.test(words[at])&&
   commentPrefix.exec(words[at]+' ')[0].trim()!==words[at]&&!column.target.split(' ').includes(noun)&&
   !participantCount.test(noun)&&!countSubject.test(words[at])&&!countArgument.test(words[at])&&
   !column.subjects?.some(label=>label.split(' ').includes(noun))&&
   !documentNames(column)?.some(doc=>lead.endsWith(doc+words[at].at(-1)));
 }
 return lessonPeople.has(noun)||column.recruiterNames?.some(name=>name.normalize('NFC')===noun)||recruitingHumanNoun(noun)||
  Boolean(owner&&(ownsTableEntry(owner)||eventGroup(owner)));
}
function recruitmentEventOwner(words,at,events,target,teamIsSubject=false){
 // ‘다른 교내 시식 행사’는 별개지만 ‘이번 학교 시식 행사’에서 학교는 행사 이름을 꾸민다.
 const current=target==='올해'||target?.startsWith('이번 ');
 let owned=false,groupNeedsOwner=false;
 while(at>0){
  const word=words[--at],name=word.replace(/의$/u,'');
  if(ownsTableEntry(word)){owned=true;continue;}
  if(separateEvent.test(name))return 'other';
  if(current&&/^(?:내년|내후년|작년|재작년|지난해)$/u.test(name))return 'other';
  // '다음 주 시식 행사'의 다음은 주를, '다음 시식 행사'의 다음은 행사를 가리킨다.
  const previous=words[at-1];
  if(/^(?:주|달|날|해|학기)$/u.test(name)&&/^(?:이번|다음|다다음)$/u.test(previous)){
   if(previous!=='이번'&&(target==='이번 '+name||current&&name==='해'))return 'other';
   at--;continue;
  }
  const group=eventGroup(name);
  if(word.endsWith('의')){
   if(name==='올해'||events?.includes(name))continue;
   // '저희 한국어 동아리의'는 단체 이름 전체의 소유자를 같은 명사구 안에서 찾는다.
   if(group){
    if(groupNeedsOwner&&!owned)return 'other'; // ‘우리 학교의 학생회의 행사’에서 학교의 소유자는 학생회의 소유자가 아니다.
    if(ownsTableEntry(previous)){owned=true;at--;continue;}
    if(!applicationTeam.test(name)&&!owned)return 'other'; // '우리 학교 학생회의'에서 우리 학교와 신청 동아리는 별개다.
    groupNeedsOwner=true;continue;
   }
   if(!owned)return 'other'; // '친구의 행사'는 단체 이름의 수식어가 아니다.
   break;
  }
  if(events?.includes(name)||group)continue;
  if(groupNeedsOwner&&(/[가-힣](?:한|할|된|될|던)$/u.test(word)||
   teamIsSubject&&previous&&anotherClaimActor(previous)&&!ambiguousClubName(previous,false,words[at-2],word)&&recruitmentAdnominal(word)))break;
  // 동아리 이름의 '놀이·요가·마을·진로' 끝 글자만으로는 조사라고 단정할 수 없다.
  if(groupNeedsOwner&&ambiguousClubName(word,teamIsSubject,previous,words[at+1]))continue;
  if(eventPhraseBreak(word))break;
 }
 return owned?'speaker':groupNeedsOwner?'other':undefined;
}
const rowSideTopic=new RegExp('\\s+쪽(?:은|에서는|에서도|에서만)(?=\\s*'+measuredQuantity+')','gu');
const targetQuantity=new RegExp('^'+measuredQuantity+'(?:씩)?(?:[을를]|만|정도)?$','u');
const recruitmentAdjunct=/^(?:에서|에는|에선|은|는|에|쪽(?:은|에서는|에서도|에서만)|각각|모두|총|약)$/u;
const participantNoun=/^(참가자|참석자|참여자|지원자|신청자|사람|분|학생|회원|인원)(?:들)?(?:[을를]|(?:으)?로)$/u;
const recruitmentPeriod=new RegExp('(?:^|\\s)'+calendarPeriod+timeParticle.source+'$','u');
const recruitmentTimeHeading=new RegExp('^'+timeEnding+'$','u');
const recruitmentTerm='(?:'+calendarPeriod+'|(?:다다음|저번|이전|차기)\\s*(?:학기|분기|주|달|해))';
const comparedRecruitmentTime=new RegExp('(?<![가-힣\\d])'+recruitmentTerm+
 '(?:'+comparedTo+'|보다(?:는|도)?|[과와](?:는|도)?\\s+(?:달리|다르게|비교'+compareEnding.source+')|(?:[이가은는을를])?\\s+(?:아닌|아니라|아니고|말고|대신(?:에)?))(?=[\\s,，]|$)','gu');
const statedRecruitmentTime=new RegExp('(?<![가-힣\\d])('+recruitmentTerm+')(에(?:는|도|만)?|엔|부터|까지)?(?=[\\s,，]|$)','gu');
const periodDetail=/^[\s,，]*(?:(?:동안|초|말|중)(?:에(?:는|도|만)?|엔|부터|까지)?(?=[\s,，]|$)[\s,，]*)?/u;
function hasOtherRecruitmentTime(clause,rows,target){
 const wanted=periodKey(target),unit=periodKind(wanted);
 if(!unit||!wanted.startsWith('이번'))return false;
 let outsideSince;
 for(const time of clause.matchAll(statedRecruitmentTime)){
  const key=periodKey(time[1]);
  const otherYear=unit==='학기'&&/^(?:다음|다다음|지난)해$/u.test(key);
  if(!otherYear&&(periodKind(key)!==unit||!/^(?:이번|다음|다다음|지난|저번|이전|차기)/u.test(key)))continue;
  const end=time.index+time[0].length,nextRow=rows.find(row=>row.at>=end);
  // 무조사 시점은 수량 행이나 끝의 모집 동사에 붙는다. '다음 학기 신청서'의 문서 시점과 구별한다.
  if(!time[2]){
   const tail=clause.slice(end,nextRow?.at).replace(periodDetail,'');
   if(nextRow?tail.length>0:!rows.length||!/^\p{L}+\s*$/u.test(tail))continue;
  }
  // '지난 학기에 공지를 읽은 뒤 … 모집'에서 앞선 열람 날짜는 모집 시점이 아니다.
  if(clause.slice(end,nextRow?.at).search(procedureObject)>=0)continue;
  if(outsideSince!==undefined&&rows.some(row=>row.at>=outsideSince&&row.at<time.index))return true;
  outsideSince=key!==wanted?end:undefined;
 }
 return outsideSince!==undefined;
}
function recruitmentPlaceStart(words,end,events){
 let start=end;
 for(let i=end-1;i>=0;i--){
  const word=words[i],name=word.replace(/의$/u,'');
  if(participantNoun.test(word)||excludedAlternative.test(name))break;
  // '다른 동아리 행사에서'는 여기서 시작한다. 그 앞의 '참가자를 만나서'까지 장소가 되지 않는다.
  if(separateEvent.test(name)||ownsTableEntry(word)){
   start=i;
   if(!words[i-1]?.endsWith('의'))break;
   continue;
  }
  if(word.endsWith('의')||physicalSite.test(name)||recruitingGroup(name)||eventNoun(name,events)||name==='학과'){
   if(start===i+1)start=i;
   continue;
  }
  // 종류를 모르는 꾸밈말은 왼쪽에서 '다른/우리' 등 명사구의 시작을 확인한 경우에만 포함한다.
  if(!/^[가-힣]+$/u.test(name)||claimWordBoundary.test(name)||/(?:에서|에|로|엔|부터|까지)$/u.test(word))break;
 }
 return start;
}
function ownRecruitmentTarget(clause,rows,events,target){
 // 모집 동사 바로 앞에서 표의 행·수량을 걷어 내면 '누구를/누구로'가 남는다.
 // ‘우리 시식회 참가자를 만난 뒤 …’에서 만난 목적어가 뒤의 모집 대상으로 넘어가지 않는다.
 const edits=rows.filter(row=>row.end<=clause.length).map(row=>({...row,text:' '}));
 const words=applyEvidence(clause,edits).trim().split(/[\s,，]+/u);
 let at=words.length-2;
 while(at>=0&&!participantNoun.test(words[at])){
  const word=words[at];
  if(/에서(?:는|도|만)?$/u.test(word)){
   at=recruitmentPlaceStart(words,at,events);
  }else if(!targetQuantity.test(word)&&!recruitmentAdjunct.test(word)&&!opinionAdverb.test(word)&&word!=='지금'&&word!=='현재'){
   // calendarPeriod의 가장 긴 표기는 '2026 년 10 월' 네 어절이다.
   const period=recruitmentPeriod.exec(words.slice(Math.max(0,at-3),at+1).join(' '));
   if(!period)break;
   at-=period[0].trim().split(/\s+/u).length-1;
  }
  at--;
 }
 const person=words[at]?.match(participantNoun)?.[1];
 if(!person)return false;
 let event=at-1;
 if(/^(?:참가|참여|참석)(?:할|하는|하려는)$/u.test(words[event]))event--;
 else if(/^(?:사람|분|학생|회원|인원)$/u.test(person))return false;
 return eventNoun(words[event]?.replace(/(?:의|에)$/u,''),events)&&recruitmentEventOwner(words,event,events,target)==='speaker';
}
function speakerRecruits(clause,rows,spec){
 const column=spec.pairColumn;
 let speaker=false,recruiter=false,unresolved=false,otherEvent=false;
 // 비교·부정한 학기는 모집일이 아니다. 행 위치는 원문 좌표를 유지한다.
 clause=clause.replace(comparedRecruitmentTime,match=>' '.repeat(match.length));
 if(hasOtherRecruitmentTime(clause,rows,column.target))return false;
 // 명세의 행 이름 바로 뒤 '쪽은 40명'은 수량의 대상이다. '학교 쪽에서'는 모집 주체일 수도 있다.
 const roles=clause.includes('쪽')?clause.replace(rowSideTopic,(topic,at)=>rows.some(row=>row.end===at)?' ':topic):clause;
 const words=recruiterWords(roles);
 for(const [i,word] of words.entries()){
  const role=word.match(/^(.+?)(에서(?:는|도|만|가)?|[이가은는])$/u);
  if(role&&excludedAlternative.test(words[i+1]))continue;
  if(rowSpeaker(word)){
   // 첫 '저는'은 보고한 사람, 그 뒤의 '제가'는 누가 모집하기로 했는지 밝힌 주어다.
   if(speaker&&speakerSubject.test(word))recruiter=true;
   speaker=true;continue;
  }
  if(role&&/^[이가]$/u.test(role[2])&&clubNameAt(words,i))continue; // '놀이 동아리의'에서 '놀이'는 모집 주어가 아니다.
  const head=role?.[1],side=head?.match(/^(.*?)(쪽|측)$/u);
  const name=side?side[1]||words[i-1]:head,owner=words[side&&!side[1]?i-2:i-1];
  if(role&&/^[이가은는]$/u.test(role[2])&&speakerInRecruitingGroup(words,i,head,column.recruiterNames)){
   recruiter=true;speaker=true;continue;
  }
  if(role&&teamOwnedBySpeaker(name,owner)){
   if(/^[이가]$/u.test(role[2]))recruiter=true;
   speaker=true;continue;
  }
  if(role?.[2].startsWith('에서')){
   if(!side&&recruitmentChannel.test(head))continue;
   if(!side&&eventNoun(head,column.subjectEvents)){
    if(recruitmentEventOwner(words,i,column.subjectEvents,column.target)==='other')otherEvent=true;
    continue;
   }
   // ‘학교 쪽에서 자체적으로’의 보고자는 알지만 모집 주체는 모른다. ‘강당 쪽에서’는 방향이다.
   if(side?.[2]==='측'||!spatialPosition.test(head)&&!recruitmentVenue(name))unresolved=true;
  }else if(side||recruitingGroup(name)||role&&owner==='다른'||anotherClaimActor(word)||memberRecruitmentTopic(words,i,column,spec.orderedPairs))return false;
 }
 if(!speaker||unresolved&&!recruiter)return false;
 if(!otherEvent)return true;
 // '다른 행사에서 우리 시식회 참가자를 모집'은 장소만 다르며 누구를 모집하는지 밝혔다.
 return ownRecruitmentTarget(clause,rows,column.subjectEvents,column.target);
}
function ownsDecisionReport(tail,answerDocument){
 // '했다고 말씀드립니다/신청서에 적었습니다'에서 주절의 행위가 화자 자신의 보고·기록이어야 한다.
 const words=tail.trim().split(/\s+/u);
 const nominal=/^(?:겁니다|것입니다|거예요|것이에요|것이다)$/u.test(words.at(-1));
 if(nominal)words.pop();
 const verb=words.pop()||'';
 const recording=/^(?:적었|썼|(?:기록|기재|기입)(?:했|하였))(?:습니다|어요|다)$/u.test(verb);
 const reporting=speechAct.test(verb.normalize('NFD'))&&(nominal?verb.endsWith('는'):/(?:니다|어요|아요|했다|한다|드린다|밝힌다)$/u.test(verb));
 if(!reporting&&!recording)return false;
 const phrase=words.join(' '),hit=termHits(answerDocument,phrase).find(m=>/^에(?:는|도)?(?=\s|$)/u.test(phrase.slice(m.end)));
 const first=hit?phrase.slice(0,hit.at).trim().split(/\s+/u).filter(Boolean).length:-1;
 const target=hit?first+phrase.slice(hit.at,hit.end).trim().split(/\s+/u).length-1:-1;
 for(const [i,word] of words.entries()){
  if(i>=first&&i<=target||i+1===first&&teamOwnedBySpeaker(word.replace(/의$/u,''),words[i-1]))continue;
  if(rowSpeaker(word)||ownsTableEntry(word)||/^(?:직접|지금|방금|공식적으로)$/u.test(word))continue;
  if(reporting&&/(?:에게|께|한테)(?:는|도)?$/u.test(word))continue;
  return false;
 }
 return !recording||target>=0;
}
const adoptedCountStatement=new RegExp('(?:^|[\\s,，])(?:(?:이번\\s+학기|최종|모집)\\s+)*(?:계획|인원|값|수치)'+
 '(?:(?:으)?로\\s+(?:정|확정|결정|채택)(?:'+assertedHada.source+')|(?<declared>입니다|이에요|예요|이다))[\\s.!…]*$','u');
function adoptedTableValues(part,column){
 const statement=part.match(adoptedCountStatement);
 if(!statement)return false;
 const period=column.target.match(/^이번\s+(.+)$/u)?.[1];
 if(columnScope(column,part,period?['다음 '+period]:[])?.allows(statement.index)===false)return false;
 const prefix=part.slice(0,statement.index);
 if(!learnerPlanOwner(prefix)||rowStatementSource(prefix,false)?.reportedAt!==undefined)return false;
 // '두 수치가'는 선언문의 주어이며 결정을 내린 사람이 아니다.
 const referenced=tableValueRef.exec(prefix);
 if(statement.groups.declared&&!referenced)return false;
 const actors=prefix.replace(tableValueRef,' ').trim().split(/\s+/u);
 const actor=actors.findLastIndex(word=>speakerSubject.test(word)||anotherClaimActor(word));
 return actor<0||speakerSubject.test(actors[actor])||applicationTeam.test(actors[actor].replace(/[이가]$/u,''))&&ownsTableEntry(actors[actor-1]);
}
function instructionSources(line,spec){
 const column=spec.pairColumn;
 if(!column.answerDocument||!line.includes('대로')||!validPairs(spec.orderedPairs))return [];
 const edits=[];
 for(const form of line.matchAll(/(?:^|\s)(?:([가-힣]+?)에(?:서)?\s+([가-힣]+?)(?:\s+(있[는던을]))?|([가-힣]+?))\s*대로(?=[\s,，]|$)/gu)){
  const source=form[1]||form[4];
  if(!messageNoun.test(source)||form[2]&&!form[3]&&!/[ᆫᆯ]$/u.test(form[2].normalize('NFD')))continue;
  if(documentNames(column).includes(source)&&learnerPlanOwner(line.slice(0,form.index)))continue;
  const start=form.index+form[0].length,rest=line.slice(start),clause=rest.split(speechBoundary,1)[0];
  const rows=rowAnchors(spec.orderedPairs,clause),first=rows[0];
  if(!first)continue; // '안내에 적힌 대로 신청서를 열었다' 뒤 별도 문장은 독립된 답이다.
  const lead=clause.slice(0,first.at);
  const plan=lead.match(/(?:^|[\s,，])(?:(?:이번\s+학기|최종|모집)\s+)*(?:계획|답|인원)(?:[은는이가]|(?:으)?로(?:는)?|에(?:는)?)\s*$/u);
  const ownDocument=termHits(documentNames(column),lead).some(hit=>
   /^(?:에(?:는)?|[은는])\s*$/u.test(lead.slice(hit.end))&&learnerPlanOwner(lead.slice(0,hit.at)));
  const speaker=/(?:^|[\s,，])(?:저는|나는|우리는|저희는|제가|내가|우리가|저희가)\s*$/u.test(lead);
  const ownPlan=ownDocument||Boolean(plan&&learnerPlanOwner(lead.slice(0,plan.index)));
  // '결정했다'는 종결과 '결정했다는 공지/결정했던 안' 안의 수는 역할이 다르다.
  const decided=rest[clause.length]!=='?'&&clause.match(currentTableDecision);
  const proposal=clause.match(/기로\s+(?:정|결정|확정)?(?:했|하였|한)(?:던|다는|다고|다던|는지)(?=[\s,，]|$)/u);
  if(proposal?.[0].endsWith('다고')&&rest[clause.length]!=='?'&&speakerRecruits(clause.slice(0,proposal.index),rows,spec)&&
   ownsDecisionReport(clause.slice(proposal.index+proposal[0].length),documentNames(column))){
   // 한 문장에 표 전체를 직접 보고했다면, '했다고 신청서에 적었다'가 꾸민 두 수를 함께 확정한다.
   if(new Set(rows.filter(row=>row.end<=proposal.index).map(row=>row.index)).size===spec.orderedPairs.length){
    edits.push({at:start+proposal.index,end:start+clause.length,text:'기로 했습니다',source:'direct'});
   }
   continue;
  }
  if((speaker||ownPlan)&&proposal&&decided){
   const after=proposal.index+proposal[0].length,between=clause.slice(after,decided.index);
   const next=rowAnchors(spec.orderedPairs,between)[0];
   if(next){
    edits.push({at:start,end:start+after+next.at,text:' ',source:'uncertain'});
    continue;
   }
   // '저녁에는 25명을 … 취소하고 20명을 모집하기로 했다'에서 생략한 행은 하나여야 한다.
   const rows=rowAnchors(spec.orderedPairs,clause.slice(0,proposal.index));
   const amounts=[...between.matchAll(new RegExp(measuredQuantity,'gu'))];
   const oldAmount=clause.slice(first.end,proposal.index).match(new RegExp(measuredQuantity,'u'));
   if(rows.every(row=>row.index===first.index)&&oldAmount&&amounts.length===1){
    edits.push({at:start+first.end+oldAmount.index,end:start+after+amounts[0].index,text:' ',source:'uncertain'});
    continue;
   }
  }
  if(!proposal&&(ownPlan||speaker&&decided)||adoptedTableValues(clause,column))continue;
  // 다음에 다른 행을 다시 말하기 전까지, 방금 제시한 두 값의 직접 채택을 확인한다.
  const next=rest.slice(clause.length),nextRow=rowAnchors(spec.orderedPairs,next)[0];
  if(next.slice(0,nextRow?.at).split(speechBoundary).some(part=>tableValueRef.test(part)&&adoptedTableValues(part,column)))continue;
  edits.push({at:start,end:start+clause.length,text:' ',source:'uncertain'});
 }
 return edits;
}
function quotedTableText(line,spec){
 const answerDocument=documentNames(spec.pairColumn),edits=instructionSources(line,spec);
 if(!edits.length&&!quoteLead.test(line))return {line};
 const breaks=new RegExp(speechBoundary.source+'|[:：](?=\\s*["“‘「『])','gu');
 let start=0;
 while(start<line.length){
  breaks.lastIndex=start;
  const stop=breaks.exec(line);
  if(!stop)break;
  const sentence=line.slice(start,stop.index).trim();
  start=breaks.lastIndex;
  const source=quotationSource(sentence,answerDocument);
  if(!source)continue;
  const first=line.slice(start).search(/[^\s.!?…]/u);
  if(first<0)break;
  start+=first;
  let end=quotationEnd(line,start);
  if(end<0){
   // 받아쓰기에 따옴표가 없으면 예고 직후 한 문장만 인용한다.
   breaks.lastIndex=start;
   end=breaks.exec(line)?.index??line.length;
  }else{
   // ‘…”는 공지와 달리’ 뒤의 새 화제와 수량은 학습자가 직접 밝힌 답이다.
   const link=line.slice(end).match(/^(?:[은는]|(?:이)?라는)\s+(?:[가-힣]+\s+)?([가-힣]+?)[과와](?:는)?\s+달리[,，]?\s*/u);
   if(link&&messageNoun.test(link[1]))end+=link[0].length;
  }
  if(end>start)edits.push({at:start,end,text:' ',source});
  start=end;
 }
 if(!edits.length)return {line};
 const uncertain=edits.some(edit=>edit.source==='uncertain');
 return {line:applyEvidence(line,edits),quoted:edits.some(edit=>edit.source!=='direct'),possible:uncertain?applyEvidence(line,edits.filter(edit=>edit.source!=='uncertain')):undefined};
}
// 1인칭은 확인한 사람을 나타낸다. 같은 절에서 확인한 내용이 전언이면 모집값의 단언자는 별개다.
const rowSpeaker=word=>speakerSubject.test(word)||/^(?:저는|나는|저희는|우리는)$/u.test(word);
const rowActor=word=>rowSpeaker(word)||anotherClaimActor(word);
const observesRow=/^(?:확인|파악|점검|검산|계산|조사|검토|접수|살펴[보본봤])/u;
// ‘봤지만’과 ‘보고’는 자료 열람이 될 수 있다. ‘보고했지만’은 화자 자신의 보고다.
const readsRowMaterial=/^(?:읽|열람|듣|들(?:었|은)|확인|파악|봤|보았|보(?:고|며|지만|는데)$)/u;
const completedRowProcedure=new RegExp('^'+procedureObject.source,'u');
function readsRowSource(words,i,source){
 const verb=words[i],prior=words[i-1];
 if(!readsRowMaterial.test(verb))return false;
 if(!/^(?:보|봤)/u.test(verb))return true;
 // '확인해 봤다/조사해 봤다'에서 무엇을 했는지는 본동사로 결정한다.
 if(observesRow.test(prior)&&/[아어여해]$/u.test(prior))return readsRowMaterial.test(prior);
 // ‘공지를 읽은 뒤에 ~해야 한다고 보다’의 공지는 이미 마친 행동의 목적어다.
 // ‘공지에서 ~해야 한다고 보다’라면 그 문서가 현재 수의 출처다.
 const obligation=(prior==='한다고'||prior==='된다고')&&words[i-2]?.endsWith('야');
 return !(obligation&&completedRowProcedure.test(words.slice(source,i-2).join(' ')));
}
function rowMaterial(word){
 const mark=word.match(/^(.+?)(?:[을를]|에(?:서)?(?:는|도|만)?)$/u);
 return Boolean(mark&&messageNoun.test(mark[1]));
}
function externalRowMaterialIndex(words,documents){
 // 앞서 읽은 공지보다 지금 확인한 신청서가 우선한다. ‘공지를 바탕으로/공지에 따라’는 판단 방법이다.
 const at=words.findLastIndex((word,i)=>rowMaterial(word)||documents.own.has(i)||documents.outside.has(i));
 if(documents.own.has(at)||/^(?:(?:바탕|토대|근거|기준)(?:으)?로|따라(?:서)?)$/u.test(words[at+1]))return -1;
 return at;
}
// 시점은 문서명에 바로 붙거나 소유 표현 앞에 온다. 다른 절의 날짜를 이 문서의 학기로 옮기지 않는다.
function assessmentDocuments(words,column){
 const names=documentNames(column),own=new Set(),outside=new Set();
 if(!names)return {own,outside};
 const phrase=words.join(' '),hits=termHits(names,phrase);
 if(!hits.length)return {own,outside};
 const period=column.target.match(/^이번\s+(.+)$/u)?.[1];
 const earlier=column.others.map(columnName);
 if(period)earlier.push('다음 '+period);
 const active=new Set([...choices(currentNames(column.target)),...currentAnswerLabels]);
 const terms=[...earlier.map(name=>[name,false]),...[...active].map(name=>[name,true])];
 const seen=new Set();
 for(const hit of hits){
  if(seen.has(hit.end)||!/^(?:[을를]|에(?:서)?(?:는|도|만)?)(?=\s|$)/u.test(phrase.slice(hit.end)))continue;
  seen.add(hit.end); // '지원금 신청서'와 그 끝의 '신청서'가 같은 자리에서 끝난다.
  const index=phrase.slice(0,hit.end).trim().split(/\s+/u).length-1;
  let lead=phrase.slice(0,hit.at).trim(),ownerKnown=false,otherPeriod=false;
  // 문서명에 이어 붙은 시점·판본·소유자만 소비한다. 다른 명사나 새 절을 건너 소유자를 찾지 않는다.
  const markers=terms.flatMap(([label,current])=>termHits(label,lead).map(part=>({...part,current})));
  while(lead){
   const marker=markers.find(part=>part.end<=lead.length&&/^(?:의)?$/u.test(lead.slice(part.end)));
   if(marker){
    if(!marker.current){otherPeriod=true;break;}
    lead=lead.slice(0,marker.at).trimEnd();
    continue;
   }
   const words=lead.split(/\s+/u),size=planOwnerSize(words);
   if(!size)break;
   ownerKnown=true;
   lead=words.slice(0,-size).join(' ');
  }
  const parts=lead.split(/\s+/u),last=parts.at(-1);
  if(otherPeriod||previousRecord.test(lead)){outside.add(index);continue;}
  if(ownerKnown){own.add(index);continue;}
  if(last==='다른'||last==='남의'||last==='아닌'||last.endsWith('의')){outside.add(index);continue;}
  const owner=parts.findLastIndex(ownsTableEntry);
  const unnamed=owner>=0&&parts.slice(owner+1).every(word=>!/(?:[은는이가을를의에]|까지|부터|에서|에게|한테|지만|라고)$/u.test(word));
  if(unnamed)outside.add(index);
 }
 return {own,outside};
}
function rowAssessmentSource(clause,ownRow,column){
 // 완료된 선행 행동('공지를 읽은 뒤에')의 목적어는 뒤 주절의 판단 근거가 아니다.
 const transitions=clause.matchAll(/(?:^|\s)(?:([가-힣]+)\s+(?:뒤|후|다음)(?:에(?:는|도)?)?|[가-힣]+고\s+나(?:서|니))\s+/gu);
 const completed=[...transitions].findLast(match=>!match[1]||match[1].normalize('NFD').endsWith('ᆫ'));
 const earlier=completed?clause.slice(0,completed.index+completed[0].length).trim().split(/\s+/u):[];
 const segment=completed?clause.slice(completed.index+completed[0].length):clause;
 const words=segment.match(/[^\s,，]+/gu)||[];
 const question=words.findLastIndex(word=>questionEnding.test(word));
 const asks=question>=0&&words.slice(question+1).some(word=>observesRow.test(word));
 // 행위자는 주절에서 찾지만, 확인한 내용에 표시된 자료 출처는 내포절 안에 있어도 보존한다.
 const main=asks?[...outsideQuestion(words.slice(0,question+1)),...words.slice(question+1)]:words;
 const actor=main.findLast(rowActor)||outsideQuestion(earlier).findLast(rowActor);
 const self=rowSpeaker(actor),last=words.at(-1);
 if((completed||asks)&&actor&&!self)return 'uncertain';
 const modifiers=words.filter(word=>!rowSpeaker(word));
 if(!last||self&&modifiers.every(word=>pendingAdverb.test(word)||relativeDays.has(word)||/(?:히|하게)$/u.test(word)))return 'speaker';
 const matrix=main.join(' ');
 if(/^듣기로(?:는|도)?$/u.test(last)||/들은\s+(?:바|말)(?:로|에)(?:는|도)?$/u.test(matrix))return 'external';
 const documents=assessmentDocuments(words,column);
 const material=externalRowMaterialIndex(words,documents);
 if(material===words.length-1)return 'external';
 if(material>=0&&words.some((word,i)=>i>material&&readsRowSource(words,i,material)))return 'external';
 const source=learnedFactSource(segment,documents.own);
 if(source!=='speaker')return source;
 // 공지를 읽고 무엇을 확인했는지 생략하면 그 공지인지 다른 자료인지 정해지지 않는다.
 if(completed&&!asks&&earlier.some(rowMaterial)&&words.some(word=>observesRow.test(word))&&
  !words.some(word=>/[을를]$/u.test(word)||physicalSite.test(word.replace(/에서$/u,''))))return 'uncertain';
 if(self&&/^(?:말한|말씀드린|언급한)$/u.test(last)&&!main.some(anotherClaimActor))return material<0?'speaker':'external';
 if(main.some(word=>thinkingStem.test(word.normalize('NFD'))||observesRow.test(word)))return 'speaker';
 return ownRow?'speaker':'uncertain';
}
function rowStatementSource(frame,ownRow,column){
 const report=[...frame.matchAll(/(?:^|\s)([가-힣]+)에\s+(?:따르면|의하면)(?=$|[\s,，])/gu)].at(-1);
 if(!report){
  const words=frame.match(/[^\s,，]+/gu)||[];
  if(!/(?:니|니까)$/u.test(words.at(-1))||!words.some(word=>observesRow.test(word)))return;
  // 실제 출처를 밝힌 확인절만 떼어 낸다. '20명을 모집한다고'의 -다고는 아직 앞 동사의 내용이다.
  const pieces=[...frame.matchAll(/(?<![가-힣])([가-힣]+(?:지만|으나|는데|은데|으며|며|고))(?:[,，]?\s+|[,，])/gu)]
   .filter(hit=>!/(?:다고|라고|냐고|자고)$/u.test(hit[1]));
  const names=documentNames(column);
  const hasSource=part=>(part.match(/[^\s,，]+/gu)||[]).some(rowMaterial)||Boolean(names&&termHits(names,part).length);
  const split=pieces.findLastIndex(hit=>hasSource(frame.slice(hit.index+hit[0].length)));
  let at=split<0?0:pieces[split].index+pieces[split][0].length;
  const clause=frame.slice(at);
  if(!hasSource(clause))return;
  const local=clause.match(/[^\s,，]+/gu)||[];
  if(!local.some(word=>observesRow.test(word)))return;
  const source=rowAssessmentSource(clause,ownRow,column),actor=outsideQuestion(local).findLast(rowActor);
  if(source==='speaker'&&(!actor||rowSpeaker(actor)))return {direct:true};
  // 바로 앞 절도 타인의 자료에서 수를 읽었다고 명시한 경우에만 그 절까지 전언으로 묶는다.
  for(let i=split;i>=0;i--){
   if(!readsRowMaterial.test(pieces[i][1]))break;
   const start=i?pieces[i-1].index+pieces[i-1][0].length:0;
   const prior=frame.slice(start,at),args=prior.match(/[^\s,，]+/gu)||[];
   const source=externalRowMaterialIndex(args,assessmentDocuments(args,column));
   if(source<0||!readsRowSource(args,args.length-1,source))break;
   at=start;
  }
  return {reportedAt:at};
 }
 const own=personalAssessment(report[1],frame.slice(0,report.index));
 const end=report.index+report[0].length,tail=frame.slice(end);
 // ‘확정됐지만 공지에 적힌 저녁 인원은’은 여전히 공지의 주장이다. 자신의 판단을 먼저 밝혔으면 그 부분은 남긴다.
 const attributed=tail.match(/(?:^|\s)([가-힣]+?)(?:의|에(?:서)?\s+([가-힣]+)(?:\s+(있[는던을]))?)$/u);
 if(attributed&&messageNoun.test(attributed[1])&&(!attributed[2]||attributed[3]||/[ᆫᆯ]$/u.test(attributed[2].normalize('NFD')))){
  return {reportedAt:own?end+attributed.index:report.index};
 }
 const contrast=/(?:[가-힣]+(?:지만|으나)|(?:^|[\s,，])(?:그러나|하지만|반면(?:에)?|다만|달리))(?=[\s,，]|$)/gu;
 const speakerChanges=/(?:[가-힣]+(?:지만|으나|는데|은데)[,，]?\s+|[,，]\s*)(?<actor>저는|나는|저희는|우리는|제가|내가|저희가|우리가)(?=\s|$)/gu;
 const speaker=[...tail.matchAll(speakerChanges)].at(-1);
 const change=speaker||[...tail.matchAll(contrast)].at(-1);
 if(change){
  const clause=(speaker?.groups.actor??'')+' '+tail.slice(change.index+change[0].length).replace(/^[\s,，]+/u,'');
  // 소유어는 행의 주인이다. 판단을 새로 밝힌 화자가 있는지와 그가 확인한 경로는 따로 읽는다.
  if(speaker||ownRow||clause.trim().split(/\s+/u).some(rowSpeaker)){
   return rowAssessmentSource(clause,ownRow,column)==='speaker'?{direct:true}:{reportedAt:own?end+change.index:report.index};
  }
 }
 return own?{direct:true}:{reportedAt:report.index};
}
function personalAssessment(noun,prefix){
 const words=prefix.trim().split(/\s+/u);
 const assessment=speakerNoun.test(noun)||opinionHead.test(noun+'은')||noun==='계산'||noun==='결과';
 if(assessment&&ownsTableEntry(words.at(-1)))return true;
 // ‘제가 확인한 결과’는 자기 판단, ‘학교 공지에서 확인한 결과’는 외부 경로다.
 if(assessment&&/^(?:확인|계산|검산|점검|판단|조사|검토|신청|접수)한$/u.test(words.at(-1))){
  const actor=words.findLastIndex(word=>speakerSubject.test(word)||anotherClaimActor(word));
  const via=words.slice(actor+1,-1).some(word=>{
   const object=word.match(/^(.+?)[을를]$/u);
   return object&&messageNoun.test(object[1])||/(?:에서|에게서|한테서|로부터)(?:는|도|만)?$/u.test(word)||verificationVia.test(word);
  });
  if(speakerSubject.test(words[actor])&&!via)return true;
 }
 return false;
}
function outsideRow(prefix){
 const lead=prefix.split(speechBoundary).at(-1).trim();
 const from=lead.match(/([가-힣]+?)(?:에(?:서)?(?:는)?|[은는의])$/u);
 return pastFrame.test(lead)||externalTopic(prefix)||/["“‘「]$/u.test(lead)||Boolean(from&&messageNoun.test(from[1]));
}
// 동아리 모집문에서 이름과 관형 서술어를 구분할 기초 용언 어간(국립국어원, strata/topik-i.words.json의 동·형·보).
// talk 사본도 같은 표를 사용한다. 한자어 행동 명사는 -하다에서 떼어 -하고와 -한/할에 함께 쓴다.
const recruitingPredicates=new Set((
 '가 가깝 가꾸 가르치 가리 가리키 가볍 가져오 가지 갈 감 갖 같 건너 걷 걸 걸리 걸어가 걸어오 검 견디 계시 고르 고맙 고치 고프 곱 괜찮 굵 굽 ' +
 '귀엽 그렇 그리 그만두 그치 기다리 기르 기쁘 길 깊 깎 깨 꺼내 꾸미 끄 끄덕이 끊 끌 끓이 끝나 끝내 끼 나 나가 나누 나쁘 나서 나오 나타나 ' +
 '나타내 날 날아가 낡 남 남기 낫 낮 낯설 낳 내 내놓 내려가 내려오 내리 내밀 넓 넘 넘어가 넘어서 넘치 넣 놀 놀라 놀랍 높 높아지 높이 놓 놓이 ' +
 '놓치 누르 눕 느껴지 느끼 늘 늘리 늘어나 늙 늦 다가가 다가오 다녀오 다니 다르 닦 닫 달 달라지 달려가 달려오 달리 달아나 닮 담 담기 닿 던지 ' +
 '덥 덮 데리 도와주 돌 돌리 돌아가 돌아보 돌아오 돕 되 두 둘러보 둥글 드리 듣 들 들려오 들르 들리 들어가 들어서 들어오 들여다보 따 따라가 따르 ' +
 '떠나 떠오르 떠올리 떨 떨리 떨어뜨리 떨어지 떼 똑같 뛰 뛰어들 뜨 뜨겁 마르 마시 마치 막 막히 만나 만들 만들어지 만지 많 많아지 말 맑 맛없 ' +
 '맛있 맞 맞추 맡 맡기 맵 머무르 먹 먹이 멀 멈추 모르 모시 모으 모이 몰 무겁 무섭 묶 묻 물 물어보 미치 믿 밀 바꾸 바뀌 바라 바라보 바르 ' +
 '바쁘 반갑 받 받아들이 밝 밝히 밟 배고프 배부르 배우 버리 벌 벌리 벌어지 벌이 벗 벗기 보 보내 보이 볶 부끄럽 부드럽 부딪치 부럽 부르 불 불리 ' +
 '붉 붓 붙 붙이 비싸 빌리 빠르 빠지 빨갛 빼 뻗 뽑 뿌리 사 사라지 살 살리 살펴보 생각나 생겨나 생기 서 서두르 섞 섞이 세우 세워지 소리치 수많 ' +
 '숙이 숨 쉬 쉽 슬프 시키 신 싣 싫 심 싶 싸 싸우 쌓 쌓이 썰 쏘 쏟 쏟아지 쓰 씻 아니 아름답 아프 안 안타깝 앉 않 알 알려지 알리 알맞 ' +
 '알아듣 앓 앞서 어둡 어떻 어렵 어리 어울리 어쩌 얻 없 없애 없어지 열 열리 예쁘 오 오르 올라가 올라오 옮기 옳 울 울리 움직이 웃 이기 이끌 ' +
 '이렇 이루 이루어지 이뤄지 이르 일어나 일으키 읽 잃 잃어버리 입 있 잊 잊어버리 자 자라 자랑스럽 자르 자연스럽 자유롭 작 잠들 잠자 잡 잡수시 ' +
 '잡히 재미없 재미있 적 전해지 젊 젓 젖 조그맣 좁 좋 주 죽 죽이 줄이 쥐 즐겁 즐기 지 지나 지나가 지나치 지내 지르 지우 지치 지키 집 짓 짙 ' +
 '짜 짧 찌르 찍 차 차갑 차리 참 찾 찾아가 찾아내 찾아보 찾아오 채우 챙기 쳐다보 추 춤추 춥 치 커다랗 커지 켜 크 키우 타 태어나 터뜨리 털 틀 ' +
 '틀리 틀림없 팔 펴 펼쳐지 푸르 풀 풀리 피 피우 하 하얗 헤어지 흐르 흔들 흘리 희 힘들'
).split(' '));
const recruitingHada=new Set((
 '가난 가능 간단 감사 강 강조 개발 걱정 건강 결정 결혼 경험 계속 고려 공부 공유 관 관련 관찰 교류 구 궁금 권 그러 급 기대 기록 기억 깨끗 ' +
 '노래 노력 논의 논쟁 다 다양 단순 담당 답답 당연 당황 대 대단 대답 대면 대화 더 도착 동의 동행 따뜻 마련 말 말씀 면담 못 무시 미안 반대 ' +
 '발견 발달 발생 발전 발표 방문 변 변화 보관 복잡 부족 분석 불가능 불안 불편 비교 비슷 비판 사랑 사용 상 상담 상봉 상의 생각 생활 선물 선택 ' +
 '설명 성공 소개 소통 속 솔직 순수 시도 시원 시작 식사 신선 실례 싫어 심 심각 안녕 약 약속 양해 얘기 어떠 여행 연결 연구 연락 연습 완벽 요구 ' +
 '요리 운동 운전 원 위 위치 위험 유명 의 의논 의미 이러 이상 이야기 이용 이해 인사 일 잘 잘못 적당 적용 전 전달 전화 정 정리 정확 제공 조사 ' +
 '조심 조용 조율 졸업 좋아 죄송 주장 준비 중요 진행 질문 착 참가 참석 청소 초대 축하 출발 출연 충분 취 친절 토의 통 통화 특별 편 편리 편안 ' +
 '포기 포함 표현 피곤 필요 합류 합의 해결 행동 행복 향 협력 협상 협업 협의 협조 화려 확대 확실 확인 활동 활발 활용 회의 훌륭'
).split(' '));
function recruitmentAdnominal(word){
 if(!word)return false;
 if(/(?:는|던)$/u.test(word))return true;
 const noun=word.endsWith('인')&&word.slice(0,-1);
 if(noun&&(noun==='동갑'||personalRole.test(noun)||personalOwner.test(noun+'의')))return true;
 const form=word.normalize('NFD');
 if(!/[ᆫᆯ]$/u.test(form))return false;
 const root=form.slice(0,-1),stem=root.normalize('NFC');
 // '온/오는'의 원형은 오다, '만든/만드는'의 원형은 만들다. 이름 '유진'의 '유지다'는 기초 용언이 아니다.
 if(recruitingPredicates.has(stem)||recruitingPredicates.has((root+'ᆯ').normalize('NFC')))return true;
 if(stem.endsWith('하')||stem.endsWith('되')||/(?:아|어|여|워|해)지$/u.test(stem))return true;
 if(word.endsWith('은')||word.endsWith('을')){
  const base=word.slice(0,-1);
  if(/[ᆨ-ᇂ]$/u.test(base.normalize('NFD'))&&recruitingPredicates.has(base))return true;
 }
 // '가까운/가까울'의 ㅂ 불규칙. '가을'처럼 명사의 마지막 글자를 어미로 취급하지 않는다.
 return stem.endsWith('우')&&recruitingPredicates.has((stem.slice(0,-1).normalize('NFD')+'ᆸ').normalize('NFC'));
}
// '기획부장·운영위원장'은 부서 이름이 붙은 직책이다. '설명회장' 같은 행사 장소는 회장으로 해석하지 않는다.
const compoundTeamRole='(?:[가-힣]+(?:부장|팀장|위원장)|[가-힣]*(?:학생회|자치회|학회|동호회|동문회|협회|연합회|연구회|친목회)장)';
const teamRole='(?:부?(?:대표|회장|팀장|부장)|위원장|총무|회계|서기|운영진|임원|회원|부원|'+compoundTeamRole+')';
const teamRoleAs=teamRole+'(?:으)?로';
const teamRoleMarker=new RegExp('^'+teamRoleAs+'$','u');
const membershipState=String.raw`(?:속해|소속(?:되어|돼)|가입해|${teamRoleAs})\s+있`;
// 같은 주어가 '소속돼 있고 활동하는' 단체. 앞 동사와 끝 관형절이 모두 현재 소속을 밝혀야 한다.
const connectedRelation=String.raw`(?:${membershipState}(?:고|으며)|(?:운영|활동)(?:을\s+|\s*)하(?:고|며))`;
const teamRelation=new RegExp(String.raw`^(?:${connectedRelation}\s+)*(?:(?:운영|활동)(?:(?:을\s+|\s*)(?:하는|하고\s+있는|(?:해|하여)\s*온)|\s+중인)|속한|소속된|가입한|${membershipState}는|${teamRole}인|(?:${teamRole}[을를]|운영을)\s+(?:직접\s+)?(?:맡은|맡고\s+있는))(?=\s|$)`,'u');
// '공방 바로 건너', '카페 지하실에서'처럼 시설과 다른 공간을 가리키는 표현.
const relativeLocation=/^(?:(?:바로|맨)?(?:앞|뒤|옆|안|밖|바깥|위|아래|밑|왼|오른|건너|맞은|반대|동|서|남|북)(?:쪽|편)?|너머|대각선|맞은편|가운데|한가운데|사이|주위|주변|인근|부근|근방|일대|지하|지상|옥상|옥탑|(?:위|윗|아래|아랫|밑|중간|중|상|하|최상|최하|(?:지상|지하)?(?:\d+|[일이삼사오육칠팔구십백]+))층|(?:별|본|신|구)관|별채|별동|정문|후문|출입구|복도|계단|로비)$/u;
// 같은 국립국어원(2023) 명사에서 용도·공간 뜻이 있는 '-실'을 추렸다. '사실', '열매 과실'과 구별한다.
const clubRooms=new Set(`강의실 객실 거실 경비실 공작실 과학실 관리실 교실 교장실 급식실 기관실 냉동실 냉장실 대기실 대합실 도서실 독서실 면회실 목욕실 무용실 미용실 밀실 방송실 별실 병실 보건실
보일러실 분만실 분장실 비서실 사무실 산실 상황실 서무실 선실 세탁실 수술실 수위실 숙직실 실험실 암실 양실 연구실 열람실 영사실 영안실 오락실 온실 요리실 욕실 음악실 응급실
응접실 의상실 입원실 자료실 작업실 전시실 전자오락실 조리실 조명실 조사실 조제실 조종실 주조정실 중환자실 지하실 진료실 진찰실 집무실 치료실 침실 탈의실 특실 편집실 표본실 화실
화장실 회의실 휴게실 흡연실`.split(/\s+/u));
const sitePart=/(?:(?:앞|뒤|뒷|옆|위|윗|아래|아랫|밑|안|바깥|건너|건넌|건넛|지하|옥탑)(?:실|방|칸|채|집|가게|매장|층)|주차장|창고|마당|뜰|출입문|현관|테라스|승강장|입구|출구|통로|정원|건물|종점|정류장|골목|광장|사거리|공터|거점|건너편|별채|맞은쪽)$/u;
const clubFacility=word=>physicalSite.test(word)||/(?:공방|가게|점포|매장|공장|작업장|문화원|연습장|베이커리|[가-힣]+(?:집|점|숍|샵|세탁소))$/u.test(word);
// 국립국어원(2023, 위 clubLabelNouns와 같은 원본)의 뜻풀이에 학문, 악기, 예술, 종목 등이 명시된 명사.
// 교육·예체능 분야 낱말이어도 '자리·모서리'처럼 종목이나 활동을 뜻하지 않는 말은 이 근거로 쓰지 않는다.
const clubTopics=new Set(`가극 가야금 간주곡 간호학 거문고 건축학 검도 검술 겉뜨기 게이트볼 게임 격투기 견직물 경마 경보 경영학 경음악 경제 경제학 계주 고고학 고생물학 고취 골프 공학 관악
관악기 관현악 교육학 구기 국문학 국악 국어학 군사학 군악 권투 기마전 기악 기타 기하 기하학 꽹과리 나각 나발 나전 나팔 논리 논리학 농구 농학 높이뛰기 다이빙 단소
단식 단체전 당초무늬 대수학 대풍류 데칼코마니 도예 도학 동물학 드럼 뜀뛰기 뜀틀 럭비 레슬링 리코더 마라톤 멀리뛰기 멜로디언 면직물 모자이크 모직 목공예 무도 무용 문과
문법 문법론 문학 문학사 물들이기 물레 물리 물리학 미술 미술사 미식축구 미학 민속학 바늘방석 바둑 바라춤 바리톤 바순 바이올린 박공예 발레 발야구 배드민턴 백자 백파이프
법학 베이스 복싱 볼레로 볼링 봅슬레이 비브라폰 비올라 비파 사물놀이 사학 사회학 색소폰 생물 생물학 생화학 생황 서양장기 서예 서학 성악 세팍타크로 셔틀 소고 소조
소프트볼 수공 수구 수련법 수의학 수학 스카이다이빙 스크래치 스키 스킬 스텐실 승마 시나위 식물학 신학 실로폰 실학 심리 심리학 심벌즈 십자수 씨름 아이스하키 아쟁
아코디언 안뜨기 알토 야구 약학 양궁 양금 양탄자 어학 어휘론 언어학 역도 역사 역사학 역학 연극 연장전 영문학 영화 예학 오목 오버랩 오보에 오페라 오픈 용머리 용상
우쿨렐레 원반던지기 원예학 유도 유학 육종학 윤리 융단 음성학 음악 음운론 의미론 의학 이두 이어달리기 인류학 인문학 인상 인조견 임학 자바라 자유형 작은북 장거리 장구
장기 재즈 전반전 점프 정구 정치학 제례악 제자리멀리뛰기 조각 조소 족구 종교학 좌고 죽공예 준결승 준결승전 줄넘기 중거리 지리 지리학 지진학 지질학 진혼곡 집짓기
창던지기 천문 천문학 철금 철학 청자 체스 체육학 체조 첼로 초벌구이 축구 축국 축산학 취주악 칠보 카펫 캐스터네츠 컬링 코넷 콘트라베이스 큰북 클라리넷 클래식 클레이
탁구 태권 태권도 태평소 탬버린 턱걸이 테너 테니스 통계학 통사론 투각 투우 퉁소 튜바 튜브 트라이앵글 트럼펫 트럼프 트롬본 패러글라이딩 펜싱 편경 편종 편직물 평균대
평행봉 포환던지기 풍금 풍물 풍악 플루트 피구 피아노 필드하키 하모니카 하키 하프 학춤 한국학 한문학 한학 해금 핸드볼 행정법 행정학 행진곡 향악 허들 현악 현악기 호른
홀짝 화각 회화 후반전`.split(/\s+/u));
// 시설 뒤에 실제 활동·과목이 제시되어야 '제가 운영하는'을 동아리에 연결한다. 앞말이 바뀌는 합성 활동명도 받는다.
const clubActivityHead=/(?:창업|경영|기획|설계|연구|조사|실험|실습|체험|학습|분석|평가|탐구|탐방|탐사|개발|관찰|재배|재활용|보전|보존|보호|돌봄|교육|지도|교류|봉사|상담|토론|독서|회화|작문|문예|문학|예술|공예|작품|창작|그림|사진|촬영|편집|제작|출판|디자인|염색|미술|요리|시식|차림|제과|제빵|베이킹|로스팅|바리스타|원예|음악|악기|오케스트라|합창|합주|연주|밴드|재즈|공연|연극|영화|감상|무용|체육|축구|야구|농구|배구|수영|요가|운동|게임|수집|코딩|연습|놀이|뜨개질|국어|한국어|영어|중국어|일본어|외국어|과학|사회|문화)$/u;
const clubActivityNominal=/(?:하기|만들기|가꾸기|기르기|모으기|나누기|꾸미기|그리기|접기|배우기|읽기|듣기|쓰기|찍기|굽기|걷기|달리기|짓기|돕기)$/u;
// 위 국립국어원 목록의 동사에 '-기'를 붙인다. '공방 그릇 빚기'의 빚다는 동사이며 '카페 크기'의 크기는 따로 등재된 명사다.
// '-하기'는 앞에서 처리한다. 끝 글자가 같은 어간은 묶어서 talk 사본에도 원문을 한 번만 싣는다.
const clubVerbStemGroups=[
 ['',`가 가꾸 가누 가다듬 가두 가라앉 가라앉히 가려내 가려듣 가려보 가로막 가로막히 가로맡 가로젓 가로지르 가로채 가르 가르치 가리키 가만두 가만있 가물 가시 가져가 가져다주 가져오 간지럽히
갇히 갈겨쓰 갈고닦 갈기 갈라내 갈라놓 갈라서 갈마들 갈아엎 갈아입 갈아입히 갈아타 갉 갉아먹 감겨들 감기 감돌 감싸 감질나 감추 감치 값나가 강요받 갖 갖추 갚 개 개기 개키 거닐 거두
거들 거들떠보 거들뜨 거듭나 거르 거리끼 거머쥐 거스르 거울삼 거저줍 거치 건너 건너가 건너다니 건너다보 건너뛰 건너서 건너오 건너지르 건네 건네받 건네주 건들 걷어차 걷어채 걷잡 걷히 걸
걸려들 걸어가 걸어오 걸치 걸터앉 검잡 겁나 겁내 겁먹 겁주 겉늙 겉돌 겨누 겪 견디 견주 겯 결딴내 결론짓 결정짓 결판나 결판내 겹치 경치 계시 고러 고르 고쳐먹 고치 고함치 고해바치
곤두박 곤두박질치 곤두서 곧이듣 곧추 곧추서 골 골나 골내 골라내 골라잡 곪 곯 곰삭 곱씹 공갈치 공들 관두 관련짓 광나 괴 괴롭히 괴어들 구기 구르 굳 굴 굴러가 굴러다니 굶 굶기 굽
굽어보 굽이치 굽히 귀담 귀담아듣 귀먹 그러 그러안 그러쥐 그르 그르치 그만두 그을 그치 긁 긁어놓 긁어모으 긁히 긋 기대서 기르 기어가 기어들 기어오르 기억나 기죽 긷 길 길들 깁 깃들
까 까놓 까먹 까무러치 까부르 까부수 까불 깎 깔 깔보 깔아뭉개 깨 깨닫 깨물 깨어나 깨우치 깨치 꺼내 꺾 껴안 껴입 꼬 꼬드기 꼬시 꼬집 꼽 꼽히 꽂 꽂히 꽃피 꾀 꾸 꾸기 꾸미 꾸짖 꿇
꿇어앉 꿈꾸 꿰 꿰뚫 꿰매 뀌 끄 끄르 끄집 끄집어내 끊 끊기 끌 끌려가 끌려오 끌어가 끌어내 끌어당기 끌어안 끌어오 끓 끓어오르 끝나 끝내 끝내주 끝닿 끝마치 끝맺 끝장나 끼 끼어들 끼얹
끼치 나 나가 나뉘 나다니 나돌 나뒹굴 나들 나르 나무라 나부끼 나붙 나서 나아가 나앉 나오 나타나 나타내 낚 낚아채 날 날뛰 날아가 날아다니 날아들 날아오 날아오르 낡 남 남기 남모르
남아돌 낫 낮잡 낮추 낯모르 낯익히 낳 내가 내걸 내깔기 내놓 내다보 내닫 내동댕이치 내두르 내디디 내딛 내려가 내려놓 내려다보 내려보내 내려서 내려쓰 내려앉 내려오 내려찍 내려치 내리감
내리긋 내리깔 내리꽂 내리누르 내리닫 내리덮 내리뜨 내리밟 내리붓 내리뻗 내리쏟 내리쓸 내리지르 내리쬐 내리치 내맡기 내몰 내밀 내뱉 내버려두 내보 내보내 내비치 내빼 내뻗 내뿜 내쉬 내쏘
내어놓 내오 내젓 내주 내지르 내쫓 내쫓기 내치 내키 내팽개치 내흔들 냄새나 널 널어놓 넓히 넘 넘겨다보 넘겨주 넘겨짚 넘기 넘나들 넘보 넘어가 넘어다보 넘어서 넘어오 넘쳐흐르 넘치 넣
노닐 노려보 녹 녹슬 녹아들 놀 놀고먹 놀라 놀래 놀아나 농사짓 농익 놓 놓아기르 놓아두 놓아주 놓치 놔두 뇌 누 누비 눅 눈감 눈뜨 눈멀 눈물짓 눈여겨보 눈여기 눈웃음치 눈치채 눋 눌러쓰
눌러앉 눌어붙 눕 눕히 뉘 뉘우치 느끼 늘 늘어나 늘어놓 늘어서 늙 늦 늦추 다가가 다가서 다가앉 다가오 다그 다그치 다녀가 다녀오 다니 다다르 다듬 다루 다물 다시 다잡 다치 다투 닥쳐오
닥치 닦 닫 닫히 달 달구 달라붙 달래 달려가 달려들 달려오 달아나 달아매 달아오르 달음질치 닮 닳 담 담그 담기 담아내 당기 닿 대들 대보 댕기 더듬 더럽히 더불 덜 덤벼들 덤비 덥히
덧나 덧보태 덧붙 덧입 덩달 덮 덮어놓 덮어쓰 덮쳐들 덮치 데 데려가 데려다주 데려오 데치 도둑맞 도려내 도망가 도망치 도맡 도와주 돋 돋아나 돋치 돌려놓 돌려받 돌려보내 돌려쓰 돌려주
돌보 돌아가 돌아눕 돌아다니 돌아다보 돌아들 돌아보 돌아서 돌아앉 돌아오 돌이키 돕 동글 동나 동댕이치 동여매 동트 돼먹 되 되감 되뇌 되돌 되돌아가 되돌아보 되돌아서 되돌아오 되묻 되받
되받아치 되살 되살아나 되새기 되씹 되짚 되찾 되팔 두 두들기 두르 둘러놓 둘러막 둘러메 둘러보 둘러서 둘러싸 둘러쓰 둘러앉 둘러치 둘째가 둥개 둥글 뒤덮 뒤돌 뒤돌아보 뒤돌아서 뒤따라가
뒤따라오 뒤따르 뒤바꾸 뒤바뀌 뒤서 뒤섞 뒤얽히 뒤엉키 뒤엎 뒤잇 뒤집어쓰 뒤집어엎 뒤집히 뒤쫓 뒤치 뒤틀 뒤흔들 뒷걸음치 뒹굴 드나들 드러나 드러내 드러눕 드새 들 들고나 들고일어나 들끓
들뜨 들러붙 들려오 들려주 들르 들볶 들쑤시 들어가 들어내 들어맞 들어붓 들어붙 들어서 들어앉 들어오 들어주 들어차 들여놓 들여다보 들여보내 들여오 들오 들이닥치 들이마시 들이밀 들이박
들이받 들이쉬 들이치 들이켜 들추 들추어내 들치 들키 들통나 디디 디밀 딛 따 따내 따라가 따라나서 따라다니 따라붙 따라오 따라잡 따르 따먹 따시 땅기 땋 때 때려눕히 때려잡 때맞추
땡땡이치 떠가 떠나 떠나가 떠나보내 떠나오 떠내 떠내려가 떠넘기 떠다니 떠다밀 떠돌 떠돌아다니 떠들 떠맡 떠맡기 떠먹 떠메 떠밀 떠받 떠받들 떠받치 떠보 떠안 떠오 떠오르 떨구 떨치 떼
떼밀 떼쓰 떼어먹 뚫 뚱기 뛰 뛰놀 뛰어나가 뛰어나오 뛰어넘 뛰어놀 뛰어다니 뛰어들 뛰어오 뛰어오르 뛰쳐나가 뛰쳐나오 뜨 뜯 뜯기 뜯어고치 뜯어내 뜯어먹 뜯어보 띄 띠 마르 마시 마음먹
마음잡 마주나 마주치 마치 막 막아서 막히 만나 만들 말라붙 말려들 말미암 말아먹 맘먹 망보 망치 맞 맞닿 맞들 맞먹 맞물 맞바꾸 맞받 맞받아치 맞부딪치 맞붙 맞서 맞잡 맞장구치 맞추 맞히
맡 맡기 맡아보 매 매기 매달 매듭짓 맴돌 맺 맺히 머금 머무르 머물 먹 먹고살 먹혀들 먹히 멀 멈추 멋들 멋모르 멍들 멎 메기 메꾸 메아리치 메어치 모르 모시 모양내 모여들 모으 모자라
목마르 목매 목매달 목메 목쉬 몰 몰라보 몰라주 몰려가 몰려나오 몰려다니 몰려들 몰려오 몰아가 몰아내 몰아넣 몰아쉬 몰아치 몸담 몸부림치 몸서리나 몸서리치 몸져눕 못나 못살 못생기 못쓰
무르 무르익 무릅쓰 무찌르 무치 묵 묵어가 묵히 묶 문지르 묻 묻어나 묻히 물결치 물들 물러가 물러나 물러서 물려받 물려주 물리치 물밀 물어내 물어뜯 물어보 물오르 물장구치 뭉개 뭉치 미루
미치 믿 믿기 밀 밀려가 밀려나 밀려들 밀려오 밀어닥치 밀어주 밀치 밑돌 바꾸 바뀌 바닥나 바라 바라다보 바라보 바래 바래다주 바로잡 바로잡히 바르 바치 박 박차 박타 박히 반기 받 받들
받아넘기 받아먹 받치 받히 발가벗 발가벗기 발라내 발맞추 밝혀내 밝히 밟 밟히 밤새 배 배기 배어들 뱉 버금가 버려두 버림받 버티 벅차오르 번갈 벋 벌 벌거벗 벌서 벌주 벗 벗기 벗어나 베
베끼 베풀 벼르 병나 병들 보내 보내오 보듬 보살피 보아주 보채 보태 복받치 볶 본받 봐주 뵈 뵙 부닥치 부대끼 부둥켜안 부딪 부딪치 부딪히 부르 부르짖 부르트 부릅뜨 부수 부시 부어오르
부여안 부여잡 부추기 부치 부풀 북돋 북받치 분지르 붇 불나 불러내 불러오 불러일으키 불붙 불사르 불어나 불어넣 불어오 불타 불타오르 불티나 붉 붉히 붐비 붓 붙 붙들 붙잡 붙잡히 비 비기
비껴가 비꼬 비끼 비비 비웃 비집 비추 비취 비치 비켜나 비키 비틀 빌 빌려주 빌붙 빌어먹 빗 빗기 빗나가 빗맞 빗발치 빚 빚어내 빛나 빛내 빠개 빠져나가 빠져나오 빠져들 빨 빨가벗 빨아내
빨아먹 빻 빼내 빼놓 빼닮 빼먹 빼물 빼앗 빼앗기 뺏 뺏기 뺑소니치 뺨치 뻐기 뻗 뻗치 뻥치 뽐내 뽑 뽑아내 뽑히 뿌리박 뿌리치 뿔나 뿜 뿜어내 삐 삐져나오 삐치 사고팔 사귀 사그라들
사로잡 사로잡히 사뢰 사르 사무치 사위 삭 삭히 살아가 살아나 살아남 살아오 살찌 살판나 살펴보 살피 삶 삼 삼가 삼키 새 새겨듣 새기 샘내 샘솟 생각나 생겨나 생기 생색내 서두르 서둘
서슴 섞 선보 설레 설익 설치 섬기 성나 성내 세주 소리치 소문나 소문내 소스라치 소용돌이치 솎 손꼽 손꼽히 손들 손보 손쓰 손잡 솟 솟구 솟구치 솟아나 솟아오르 솟치 쇠 수그러들 수놓
수지맞 숨 숨기 숨어들 쉬 스며들 스미 스치 시들 시중들 시집가 시집보내 시집오 시치 시키 식히 신기 신나 싣 싸 싸고돌 싸다니 싸매 싸잡 쌓 쌔 써내 써넣 써먹 썩 썩히 썰 쏘 쏘다니
쏘아보 쏟 쏟아붓 쏠 쐬 쑤 쑤시 쓰다듬 쓸 씌 씹 씹히 씻 씻기 아끼 아로새기 아뢰 아물 아우르 악물 악쓰 안 안기 안치 앉 앉히 않 알 알아내 알아듣 알아맞히 알아보 알아주 알아채 앓
앓아눕 앗 앞다투 앞당기 앞두 앞서 앞서가 앞장서 애끊 애끓 애달 애쓰 애타 야단나 야단맞 야단치 야물 야위 얕보 얕잡 어긋나 어기 어르 어림잡 어우르 어지럽히 어지르 어쩌 억누르 얹 얹히
얻 얻어듣 얻어맞 얻어먹 얼 얼싸안 얼어붙 얽 얽매 얽어매 얽히 엄살떨 업 업신여기 업히 없애 엇걸 엇나가 엇바꾸 엉겨들 엉기 엉클 엉키 엎 엎디 엎지르 엎치 에 에돌 에워싸 여겨보 여기
여닫 여물 여미 여위 여의 여쭈 여쭙 엮 연달 연잇 열나 엿듣 엿보 영글 오가 오그라들 오래가 오르 오므라들 올라가 올라서 올라앉 올라오 올라타 올려놓 올려다보 올려치 옭 옭아매 옮 옮기
옮아가 옴츠러들 외 외치 요동치 요절나 욕먹 욕심내 용솟음치 용쓰 우기 우러나 우러나오 우러러보 우러르 우려내 우려먹 우짖 울 울부짖 움츠러들 움켜잡 움켜쥐 움키 움트 웃 웃기 웃돌 웃자라
으깨 으뜸가 으르 윽박지르 을러메 읊 이기 이끌 이러 이루 이르 이름나 이보 이어받 이울 익 익히 인정받 일구 일러바치 일삼 일어나 일어서 일으키 일컫 읽히 잃 입히 잇달 잇닿 잇따르 있
잊 잊히 자라 자라나 자랑삼 자르 자시 자아내 잘나 잘나가 잘살 잘생기 잠그 잠기 잠들 잠자 잡수 잡수시 잡숫 잡아가 잡아끌 잡아내 잡아넣 잡아당기 잡아떼 잡아매 잡아먹 잡아먹히 잡아채
잡아타 잡치 잡혀가 잡히 잣 장가가 장난삼 장난치 잦아들 재미나 저러 저물 저미 저지르 적시 적히 점찍 점치 접 접어놓 접어들 접히 젓 정들 젖 젖히 제일가 제치 조각나 조러 조르 조여들
족치 졸 졸라매 졸아들 좀먹 좁히 종잡 좇 좇아가 좇아오 죄 죄어들 죄짓 주고받 주름잡 주무르 주무시 주워듣 주워섬기 주저앉 죽치 줄어들 줄잡 줄짓 줍 쥐 쥐어뜯 쥐어뜯기 쥐어박 쥐어짜
즐기 지나 지나가 지나다니 지나오 지나치 지내 지니 지르 지새 지어내 지저귀 지지르 지치 지켜보 지키 지피 진력나 질러가 집어내 집어넣 집어먹 집어삼키 집히 짓 짓누르 짓무르 짓뭉개 짓밟
짓밟히 짓이기 짓찧 짖 짚 짜 짜개 짜내 째 째려보 쩔쩔매 쪄내 쪼 쪼개 쪼그라들 쫒 쫓 쫓겨나 쫓기 쫓아가 쫓아내 쫓아다니 쫓아오 쬐 찌들 찌르 찍 찍히 찢 찢기 찢어발기 찧 차려입
차오르 참 참고삼 찾 찾아가 찾아내 찾아다니 찾아들 찾아뵈 찾아뵙 찾아오 채 챙기 처넣 처매 처박 처박히 철나 철들 철모르 쳐내 쳐다보 쳐들 쳐들어가 쳐들어오 쳐부수 쳐주 추 추스르 추켜들
추키 축나 축내 춤추 치닫 치뜨 치르 치밀 치받 치받치 치솟 치우치 치켜들 치켜뜨 치키 캐 캐내 캐묻 케케묵 켕기 켜 큰소리치 큰코다치 타고나 타들 타오르 타이르 탐나 탐내 태어나 터놓 털
털어놓 털어먹 통틀 퉁기 튀기 튀어나오 튕기 트 틀 틀어막 틀어박히 틈나 틈타 틔 파 파고들 파내 파도치 파먹 파묻 파묻히 파헤치 판치 팔 팔아넘기 팔아먹 팽개치 퍼내 퍼먹 퍼붓 펴 펴내
펴놓 편들 펼치 포개 푸 풀려나 풀어내 풀어놓 풀어헤치 품 풍기 피 피나 피맺히 피어나 피어오르 핀잔주 한눈팔 한물가 한숨짓 한턱내 할퀴 핥 합치 해내 해묵 해치 허물 허비 헐 헐뜯 헐벗
헛나가 헛돌 헛듣 헛디디 헛살 헝클 헤 헤매 헤어나 헤엄치 헤집 헤치 헹구 혼나 혼내 혼쭐내 홀치 화나 화내 후려갈기 후려치 후비 훑 훑어보 훔쳐보 훔치 휘 휘갈기 휘감 휘감기 휘덮 휘돌
휘두르 휘둘러보 휘말 휘몰 휘몰아치 휘어잡 휘젓 휩싸 휩쓸 흉보 흐느끼 흐르 흔들 흘겨보 흘기 흘러가 흘러나오 흘러들 흘러오 흘려보내 흠잡 흩 힘내 힘닿 힘쓰 힘입 힘주`],
 ['거리',`가물 갸우뚱 갸웃 거드럭 거들먹 거치적 건들 걸리적 겅정 구시렁 굽신 굽실 그렁 그르렁 근질 글썽 긁적 기우뚱 기웃 까딱 까물 깐족 깐죽 깔깔 깜박 깜짝 깝죽 깡충 꺽꺽 껄껄 껌벅 껌뻑
꼬물 꼼지락 꾸물 꾸벅 꿀꿀 꿈지럭 꿈틀 끄덕 끄적 끈적 끔벅 끔적 끙끙 끼적 낄낄 낑낑 나불 나풀 날름 너덜 너울 너풀 넘실 노닥 능글 니글 다독 달그락 달랑 대롱 더듬 덜거덕 덜덜 덜렁
덜커덕 덜커덩 덜컹 덤벙 도닥 도란 동동 두근 두런 두리번 뒤뚱 뒤적 드르렁 득실 들락 들먹 들썩 따끔 딱딱 딸그락 땍땍 떠듬 떵떵 떽떽 뜨끔 만지작 매끈 머무적 머뭇 멀뚱 멈칫 메슥 물렁
물컹 뭉클 미끈 바글 바동 바삭 바스락 반들 반짝 방글 방실 버둥 버석 번들 번쩍 벌렁 벌름 법석 벙글 벙긋 부글 부스럭 북적 붕붕 비비적 비아냥 비쭉 비틀 빈둥 빈정 빌빌 빤질 빤짝 빨빨
빵빵 빽빽 뺀질 삐걱 삐죽 사각 살랑 새근 생글 서걱 서성 소곤 속닥 속살 수군 수런 숙덕 술렁 스멀 시시덕 시큰 식식 실룩 싱글 쌔근 쑤군 쑥덕 씨근 씨근덕 씩씩 씰룩 아롱 아른 아물
아삭 알랑 알짱 앙알 앵앵 야옹 어기적 어른 어물 어슬렁 어정 얼씬 얼쩡 오물 옹알 와글 왈가닥 우글 우물 우쭐 욱신 울렁 울먹 움찔 웅성 윙윙 으르렁 으쓱 이글 이죽 재잘 재재 저벅 절뚝
절룩 절름 조잘 졸졸 종알 주물럭 주절 주춤 중얼 지끈 지분 지절 질겅 질금 질척 질퍽 집적 징징 짹짹 쩔뚝 쫑알 쭈뼛 쭝긋 찍찍 찔끔 찰랑 찰싹 철렁 철썩 첨벙 촐랑 추근 출렁 치근 칭얼
캑캑 콜록 쿡쿡 쿨럭 쿨룩 쿵쾅 쿵쿵 킁킁 키득 킥킥 킬킬 탈탈 터덜 토닥 통통 투덜 툭탁 툴툴 파닥 팔딱 팔랑 퍼덕 퍼드덕 펄떡 펄럭 푸덕 푸드덕 하늘 한들 할딱 해롱 허둥 허우적 헉헉
헐떡 헐레벌떡 홀짝 화끈 후끈 후들 후비적 훌쩍 휘청 흐느적 흔들 흥얼 흥청 희번덕 희희낙락 히죽 히히 힐끔`],
 ['대',`기 깔깔 꺽꺽 끙끙 낑낑 나 나불 덧 둘러 들이 맞 머뭇 문 미적 법석 비비 빗 뻗 손 우글 웅얼 으스 을러 잇 조잘 종알 주워 찰랑 치 투덜 허둥 흥청`],
 ['되',`가결 가공 가동 가미 가열 가입 가중 각질화 간소화 간직 간행 감금 감소 감염 감전 감화 강매 강압 강조 강탈 강행 강화 개량 개막 개발 개방 개봉 개선 개입 개정 개척 개최 개통 개폐
개화 거듭 거래 거론 거행 걱정 건립 건설 건축 검출 게시 게양 게재 격리 격앙 격하 결렬 결박 결부 결성 결여 결정 결핍 결합 경작 경직 경질 계산 계속 계승 계획 고갈 고려 고립 고속화
고안 고정 고조 공개 공급 공산화 공업화 공인 공통 공포 과대평가 과열 과장 과학화 관계 관련 관리 관찰 관철 관측 광복 교차 교체 교환 구별 구분 구비 구성 구속 구전 구조 구체화 구축
구출 국한 굴절 권장 규정 그릇 그리 극복 근대화 금지 기계화 기대 기록 기억 기재 긴장 나열 나포 낙오 낙후 난파 납북 납치 낭비 내재 내포 냉각 노출 녹음 논의 농축 누락 누적 누출 늦
다양화 다운 단결 단련 단장 단절 단축 단합 달성 당선 당첨 대두 대립 대비 대응 대조 대중화 대체 대치 도달 도입 도착 도취 도치 도태 독립 동결 동원 동화 되풀이 뒤범벅 뒷거래 뒷받침
등록 등분 등용 등재 마감 마련 마멸 마모 마무리 마비 마취 만료 매료 매몰 매장 매혹 면제 멸종 명시 모금 모순 몰수 묘사 무산 무시 무장 문제시 미달 미완성 미화 미확인 밀매 밀봉 밀수
밀수입 밀수출 밀집 밀착 밀폐 반대 반복 반사 반영 반입 반출 반포 발각 발견 발굴 발급 발달 발령 발명 발사 발생 발전 발탁 발표 발행 발효 발휘 방송 방영 방출 방치 방해 배달 배반
배설 배속 배열 배척 배출 배치 배포 번역 변경 변모 변색 변성 변질 변형 변화 병합 병행 보고 보관 보급 보도 보석 보완 보장 보전 보존 보편화 보호 복구 복원 복제 복합 부각 부결 부과
부속 부수 부식 부여 부착 부패 부합 분단 분류 분리 분비 분산 분석 분업화 분열 분출 분포 분해 분화 불통 붕괴 비공개 비교 비롯 비유 비치 사살 사용 사정 삭제 산성화 산재 산출 살해
상기 상반 상비 상속 상연 상영 상징 상충 상품화 생각 생략 생산 생성 생활화 서술 석방 선발 선임 선정 선출 선택 설계 설득 설립 설명 설정 설치 성립 성숙 성취 소개 소독 소멸 소모
소비 소속 소외 소요 소용 소탕 소통 소화 손상 손실 송출 송환 수감 수리 수립 수반 수복 수습 수여 수용 수입 수정 수집 수출 숙달 숙련 숙성 순화 승격 승인 승화 시작 시정 시판 시해
시행 신고 신설 신장 실례 실시 실종 실천 실추 실행 실현 심화 악화 안 안내 안심 안정 압송 압축 애창 약속 약화 양단 얘기 억압 억제 언급 역전 연결 연계 연관 연구 연기 연상 연소
연속 연장 연재 연주 연행 열거 염려 영입 예고 예금 예상 예정 예측 오도 오염 와전 와해 완결 완공 완료 완비 완성 완충 완쾌 완화 왜곡 요구 요청 용납 용인 용해 우려 운반 운영 운행
위배 위축 유괴 유래 유배 유실 유입 유전 유지 유출 유통 유행 융합 융해 응결 응고 응용 응집 의논 의심 이동 이등분 이룩 이상화 이식 이용 이해 인도 인멸 인쇄 인식 인정 일관 일반화
일치 임명 입력 입양 입증 잉태 자극 자동화 자화 작곡 작동 작성 잘 잘못 잠재 장기화 장려 장식 장착 재개 재건 재구성 재방송 재배 재조정 재조직 재현 재활용 저장 저촉 저하 적발 적용
적응 전개 전달 전도 전래 전문화 전승 전시 전염 전이 전입 전파 전환 절약 절제 절종 점철 접수 접착 정당화 정돈 정리 정반대 정복 정비 정비례 정전 정제 정지 정착 정체 정화 제거 제공
제기 제시 제안 제외 제작 제정 제창 제출 제한 조각 조립 조사 조성 조작 조절 조준 조직 조화 존속 존중 종결 종료 좌우 좌절 좌천 좌초 주 주목 주장 준비 중단 중독 중복 중시 중요시
중지 중화 증가 증대 증명 증발 증설 증축 증폭 지급 지명 지목 지불 지속 지연 지적 지정 지출 직결 진압 진열 진전 진척 진행 짐작 집중 집행 징용 징집 차단 착색 창설 창시 창안 창작
창제 창조 채취 채택 처단 처리 처벌 처치 처형 철거 철수 철폐 첨가 청소 체결 체포 초과 초대 초래 초청 촉진 총집결 총집합 추가 추대 추서 추정 추진 추천 추출 추측 축소 축약 축적
출간 출력 출시 출토 출판 출품 충전 충족 충혈 취급 취소 취직 측정 치료 침몰 침식 침체 타살 탄생 탈락 탈피 토착화 통과 통용 통일 통제 통풍 통합 퇴색 퇴적 퇴출 투옥 투입 투하 파견
파괴 파급 파생 파선 파손 파악 판단 판매 판별 편성 편입 편중 편찬 평가 폐쇄 폐지 폐차 폐출 포위 포장 포착 포함 폭로 폭파 표기 표시 표출 표현 풀이 풍화 피살 하옥 한정 할인 함락
함몰 함유 합격 합선 해결 해당 해방 해석 해소 해제 해체 행방불명 행사 향상 허가 허락 허비 허여 허용 현대화 현혹 형성 호전 혼합 확대 확립 확보 확산 확인 확장 확정 활성화 활용 황폐
회복 후회 훈련 훼손 휴간 흡수 흥분 희생`],
 ['지',`가 가까워 가려 가벼워 가빠 갈라 같아 거꾸러 거세 거칠어 건 걸머 겹쳐 경사 고꾸라 고부라 곯아떨어 구겨 구부러 굳어 굴러떨어 귀빠 그늘 그리워 기울어 길어 김빠 깊어 까 까라 까매
까부라 깨 깨어 꺼 꺾어 꼬부라 끊어 나가떨어 나누어떨어 나동그라 나둥그러 나빠 나아 나자빠 남겨 낮아 내던 내려 내리쏟아 널브러 넓어 넘어 높아 누그러 누레 느려 늘어 늦어 다 다듬어
달라 닳아빠 더러워 더워 던 덩어리 덩이 도 도드라 동그래 되가 되바라 두드러 두려워 둥그레 뒈 뒤 뒤떨어 뒤집어 뒤처 뒤쳐 드리워 등 따 떨어 뚫어 뜨거워 만 많아 맑아 망가 망울
맞아떨어 매만 맺어 멀어 무거워 무너 문드러 뭉개 미끄러 미어 미어터 밑 바스러 발개 밝아 버려 번 벌게 벌어 벗겨 벗어 부끄러워 부러 부서 부스러 불거 붉어 비뚤어 비틀어 빚 빚어 빠
빠개 빨개 뻐드러 삐 삐뚤어 사그라 사라 새빨개 세 수그러 숙어 숨 쉬워 스러 슬퍼 싫어 써 쏟아 쓰러 아롱 알려 앵돌아 어그러 어루만 어우러 어지러워 얼룩 얼빠 없어 엉클어 엎더 엎드러
엎어 엎질러 예뻐 오그라 오므라 우거 우그러 우라 움츠러 으스러 이루어 이뤄 이어 이지러 일그러 자빠 자지러 작아 잦아 잦혀 적어 젊어 정떨어 젖혀 좁아 좋아 주어 줄어 지 짊어 집어던
짙어 짜부라 짧아 째 쪼개 쭈그러 찌그러 찢어 차가워 책임 처 추워 커 켜 터 토라 퉁겨 틀어 파래 퍼 펴 펼쳐 포개 풀어 하얘 해 해어 허기 허물어 헝클어 헤벌어 헤어 휘둥그레 휘어 흐려
흐트러 흩어 힘들어`],
 ['리',`간추 갈 감아올 거꾸러뜨 거느 거슬 건드 걸 결 고집부 곧이들 골 곯 구부 구슬 굴 굶주 그슬 그을 기 기다 까발 깔 깨뜨 깨트 꺼 꺼뜨 꼬부 꾀부 꾸 꾸부 꿀 꿇 끌 끌어내 끌어올 날
낯가 내 내걸 내달 내려뜨 내몰 내버 널 넘어뜨 노 녹아내 놀 뇌까 누 누그러뜨 눌 늘 늘어뜨 다 다물 다스 대물 데 도 도사 도와드 돌 돌아내 되돌 되살 되울 두드 둘 둥글 뒤틀 드 드날
들 들날 따돌 딸 때 떠밀 떠벌 떠올 떨 떨어뜨 떨어트 뚜드 뚫 뛰어내 뜯어말 말 말씀드 망가뜨 망가트 맞물 매달 모셔다드 몰 무너뜨 무너트 문안드 물 뭉그러뜨 뭉뚱그 미끄러뜨 밀 받들
배짱부 버 버무 벌 부 부라 부러뜨 부러트 부서뜨 부스러뜨 부풀 불 붙들 비틀 빌 빠뜨 빠트 빨 빨아올 빼돌 뿌 뿌리내 사 사과드 살 서 수그 시달 신들 실 심술부 쏠 쓰러뜨 쓸 알 알아차
어 어울 억눌 얼 얼버무 엇갈 엎드 열 열어젖뜨 오 오그 오르내 오므 올 옴츠 옹크 우 우그 울 움츠 웅크 읊조 이끌 일그러뜨 잃어버 잊어버 잘 저 저버 조아 졸 주 지 질 짓눌 쪼그 쪼들
쪽팔 쫑그 쭈그 찌푸 찔 찡그 차 쳐올 추 추어올 추켜올 터뜨 터트 털 틀 팔 퍼뜨 퍼트 풀 허물어뜨 헐 헤아 헷갈 홀 후 휘날 휘돌 휘둘 휘말 휩쓸 흐 흐트러뜨 흔들 흘 흘러내 흩날 흩뜨
흩뿌`],
 ['이',`가로놓 간질 거두어들 거둬들 건너다보 걷어붙 곁들 고 곤두박 공들 글썽 긁적 기울 길들 깃들 깎 깜박 깜빡 꺾 껌벅 꼬 끄덕 끄떡 끊 끌어들 끓 끔벅 끼 끼적 낚 내다보 내려다보 내리쪼
내보 녹 높 놓 누 눅 늘 다독 닦 달 달싹 덧붙 덮 돋보 동 둘러싸 뒤덮 뒤섞 뒤적 뒤척 드높 들 들먹 들볶 들썩 들여다보 떼 뜨 망설 맞붙 맞아들 매 먹 모 모아들 몰아붙 묶 물먹
밀어붙 밉보 바꾸 박 반짝 받아들 발붙 번득 번뜩 번쩍 벌 벌어들 베 보 불러들 붙 빤짝 빨아들 삐죽 사들 삭 서성 섞 선보 속 속삭 숙 술렁 숨죽 싸 쌓 썩 쏘 쏘아붙 쓰 얽매 에워싸 엮
엿보 울먹 움직 웅성 일렁 잡아들 쟁 절 조 졸 죽 줄 지껄 짚 짜 쪼 차 축 출렁 치 토닥 트 파 파닥 퍼덕 펄럭 할딱 허덕 헐떡 휩싸 힘들`],
 ['우',`걷어치 게 곤두세 곧추세 깨 꽃피 끼 내세 늘어세 닦아세 덧세 덧씌 덮어씌 데 돋 돌려세 뒤집어씌 드리 때 때려치 띄 맞싸 메 몰아세 바람피 밤새 배 북돋 불태 비 살찌 새 세 시새 싸 씌
앞세 앞장세 애태 에 외 일깨 잠재 재 지 지새 집어치 채 추켜세 치 치켜세 키 태 틔 피 해치`]
];
let clubVerbStems;
function nominalizedClubVerb(word){
 if(!word.endsWith('기'))return false;
 if(!clubVerbStems){
  clubVerbStems=new Set();
  for(const [ending,prefixes] of clubVerbStemGroups)for(const prefix of prefixes.split(/\s+/u))clubVerbStems.add(prefix+ending);
 }
 return clubVerbStems.has(word.slice(0,-1));
}
const quotedClubName=/^([가-힣]+?)(?:이?라는|이란)$/u;
function hasClubNameEvidence(head){
 return clubTopics.has(head)||clubActivityHead.test(head)||clubActivityNominal.test(head)||nominalizedClubVerb(head)||quotedClubName.test(head);
}
// '분관'에 조사가 없어도 두 시설을 나열한 구문이다. 뒤에 동아리 이름을 인용해도 첫 시설의 운영을 넘기지 않는다.
// 반대로 사진의 '세계관 연구'나 '현실 탐구'에서 관·실은 건물이 아니다. 실제 활동을 명시한 경우에만 이 해석을 쓴다.
const abstractClubSubject=/^(?:(?:세계|가치|인생|인간|도덕|직업|경제|국가|종교|역사|예술|가족|교육|문학)관|습관|사실|진실|현실)$/u;
// 국립국어원 목록의 '-방' 명사 중 방(房)이나 위치를 뜻하지 않는 것. '가방 만들기'는 둘째 장소가 아니다.
const nonRoomNouns=new Set('가방 가석방 건방 공공칠가방 공방 나방 낙방 내방 누에나방 돌하르방 만방 모방 백방 비방 상대방 석방 소방 순방 승방 시방 신라방 쌍방 예방 우방 일방 제방 중구난방 처방 최전방 탐방 표방 합방 해방'.split(' '));
function secondClubFacility(place,word,head){
 if(place.endsWith('방')&&!nonRoomNouns.has(place)&&!clubActivityHead.test(place))return true;
 return clubFacility(place)&&!(place===word&&abstractClubSubject.test(place)&&!quotedClubName.test(head)&&hasClubNameEvidence(head));
}
function confirmsClubName(modifiers){
 let venueIndex=-1;
 for(const [index,word] of modifiers.entries()){
  const place=word.replace(/(?:에서부터|에서|에|의|(?:으)?로|부터|까지)(?:는|도|만)?$/u,'');
  if(spatialPosition.test(place)||relativeLocation.test(place))return false;
  // '카페 이웃'은 카페를 기준으로 잡지만 '이웃 돕기'의 이웃은 돕는 대상이다.
  // '그 쪽 사진'의 쪽처럼 어느 쪽인지 앞에서 지목한 맨말도 장소로 남겨 둔다.
  if(/^(?:이웃|쪽|편)$/u.test(place)){
   const anchored=venueIndex>=0||place!==word||place!=='이웃'&&index>0;
   if(anchored||index===modifiers.length-1||!hasClubNameEvidence(modifiers.at(-1)))return false;
  }
  if((venueIndex>=0||place!==word)&&(clubRooms.has(place)||sitePart.test(place)))return false;
  if(venueIndex>=0&&secondClubFacility(place,word,modifiers.at(-1)))return false;
  if(venueIndex<0&&clubFacility(place))venueIndex=index;
 }
 if(venueIndex<0||venueIndex===modifiers.length-1)return true;
 // '카페 모루'는 시설과 미확인 명사일 뿐이다. '카페 모루라는 동아리'나 '카페 창업 동아리'는 이름·활동을 밝힌다.
 return hasClubNameEvidence(modifiers.at(-1));
}
function speakerRunsOrBelongsToTeam(words,at,name,column){
 const owners=words.slice(0,at);
 for(let i=0;i<at;i++){
  const subject=words[i].match(/^(.+?)[이가은는]$/u);
  if(!rowSpeaker(words[i])&&!(subject&&speakerInRecruitingGroup(words,i,subject[1],column.recruiterNames)))continue;
  let start=i+1;
  while(start<at&&!(teamRoleMarker.test(words[start])&&words[start+1]?.startsWith('있'))&&(degreeAdverb.test(words[start])||opinionAdverb.test(words[start])||/^(?:현재|지금)$/u.test(words[start])))start++;
  const relation=teamRelation.exec(owners.slice(start).join(' '));
  if(!relation)continue;
  const end=start+relation[0].split(' ').length-1;
  // '카페 창업 동아리'에서는 창업이 주제이고 '공방 위층 동아리'에서는 앞 공방을 기준으로 장소를 정했다.
  if(confirmsClubName(owners.slice(end+1))){
   owners[end]='우리';
   // 마지막 '모루라는'은 동아리 이름을 인용한 말이므로 새 절의 '-는'으로 자르지 않는다.
   owners[at-1]=owners[at-1].replace(quotedClubName,'$1');
  }
 }
 // '제가 속한 요가 동아리'는 '우리 요가 동아리'와 같은 소유 표현이다.
 owners.push(name+'의');
 return recruitmentEventOwner(owners,owners.length,column.subjectEvents,undefined,true)==='speaker';
}
// TOPIK 문항(experiences/topik-items/items)과 strata/topik-i.situation-examples.json에서 '이름 씨'로 명시한 배역.
const lessonPeople=new Set('김민수 김준호 나디아 다니엘 도현 루카 리나 마리아 마이클 미나 민수 민지 민호 바야르 바트 사라 소희 수빈 수진 아마라 유나 유진 은서 은정 응우옌 준호 지수 지안 지영 지은 카밀라 태민 하산'.split(' '));
// 위키데이터(CC0)의 한국어 이름(P407=Q9176, P1705 한국어 표기)과 민준(Q6862481).
// 같은 첫 음절의 실제 두 음절 이름을 한 줄로 묶어 검사한다. 서로 다른 이름의 음절을 새로 조합하지 않는다.
// CC0 원본 응답 SHA256 d1271fd3ec4676f8a10465f902b6fba766bd8a5c4f88d70b5a596f5b0dd83a0f. 고정 목록 5,820개.
// https://www.wikidata.org/wiki/Property:P1705
const givenNameEndings=new Map(`가경람령미연영원유윤은을인정준진한향현흔희 각경수 감찬 갑상석성수순용종주희 강건국균근남래록륜률모민배백산서석선성수식온우욱운원율인일재조준진찬철태표하한해헌혁현호환후훈휘희 개울호 거정
건국규도률만명모무부빈수승식안엽영오용우욱웅윤율의일재주준중찬창철춘태표필하학한혁현형호홍환후훈희 검재 겨라레루운울 격호 견우 결희 겸재
경건구규균근기남대덕도돈동두득란래량렬로록률린림만명모목무묵문미민배범병보복빈삼상서석선섭성세손수숙순승식신실심아애언업여열엽영오옥완용우욱운원유윤율은의익인일자재전조종주준중직진징찬채천철춘탁태택표필하한헌현혜호화환회후훈휘흠희
계군남덕룡범봉선숙순영용원월철현형호환훈희 고건성운윤은태훈 공명수주철청 관률명석선수순식용우욱웅유율일주진철태표현형호후훈휘희
광고교국규균근기남노덕도래렬로록림만명모문민범보복사상석선섭성수순식연영옥용우욱운웅원윤은인일자재정제조종주준지진찬철춘태필한혁현협호화환회훈휘희 교덕문성승언영원익재준진찬창한현환훈
구국권락리민성수연영완원윤율준택현홍환 국양영원인일진찬철태헌현화환희 군생 궁도민영옥 권능률민빈수영우율준혁호후 귀남령리미비선연영원자주화
규갑광나남대도동래리명민백범병보복봉빈상서석선설섭성수승식언연열영오옥완용웅원은인일정종준진찬창철탁태택풍하학한항헌혁현형호홍화환훈희 균상성하호희 그루림 극관성영
근기래령만명모민배백범상석수식아안애영우욱원율일준찬창철태택표행혁현형혜호홍화환후휘희 금강란룡봉빈빛산석선성손수숙순식영옥이일자재주진찬철택형화희 긍섭호
기건광구권남담대덕도동두락람량룡륜름리만명문방배백범병보복봉빈쁜쁨산상서석선섭성세수숙순승식안언연열영옥완왕용우욱운웅원윤율은인일재정제조종주준중진찬창천철춘탁태택표풍하학한헌혁현형호홍화환훈흥
길남로룡부상선섭성수순승영용우자재주준중창태현형호훈 깊은 꽃님 나건경균나단라래루리미연영예온원윤은인일준진한혁현훈희 낙건곤규균길성순연영용원윤준현 난순
남건경구국규균기길석선성수숙순식신열영옥용우율일정조주준진철춘택표풍혁현형호훈희 내경리무영현훈 녕군 노경랑민상수식아양을준진찬풍현 녹안주호 누나리 늘찬 능욱화후 니나엘
다건경노누니다래름리미비빈빗솔솜슬승연영예온우운움원윈윗은인일정준지찬혁현혜환훈희 단비우유태테하호후 달래성수승식영용준중호훈희 담덕비수현호
대건겸경곤관광교권귀규균근기길남니두련령로룡륜림명민범복봉산상석선섭성송수순승식안양언업연열엽영오완용우욱운웅원위유윤율은익인일장정종준중진찬철춘탁택한항해헌혁현협형호홍화환후훈휘희
덕계구귀규균근기룡민배부상선수순여열영용우원윤인일임재제주준중진천철한해현혜호홍화환회훈희
도건결겸경권규균근년담도률명빈석선섭성수순아안양언연열엽영완우욱운움웅원윤은일준창한향헌혁현협형호화환후훈훤흔희 돈구규명희 돌쇠순
동건걸겸경관교구국권규균근기길녕녘렬령륜률리림만면명목문민범빈산석선섭성수순식신언연열엽영오옥완용우욱운원유윤율은의이익인일재제조주준진찬채천철춘하학한헌혁현협형혜호화환회효후훈휘흔희
두갑겸경관권나리만봉빛산석선섭성수승식언연열영완용원율익일재종준진찬창철표하한헌혁현협형호환흥희 득구민수신종진환 라건나니라미연영옥온윤은익임준한혁호훈희 란사 래건경군영오전준혁협호환훈 레오온이
려원준훈 령군우 로건민운준한훈 록기주현호 룡국 루기다오크한호 류건진한환 륜우 르샤 릉군 리나리사수스아안야오원 린아 릴리 마리을주
만갑규기길년리만복석섭성수식영용우운원익재종준중채춘택표형호희 말봉 맑은음 매리불순 맹우 면식우
명건곤관구국군규균근기길남덕도래련렬룡리묵미박보빈석선섭성세수숙순승식신아애연예오옥완용우욱운원윤은익인자정제주준중지직진찬창철태하학한행혁현호화환회훈흠희 모나모범세아임현 목일 몽규룡우인필 묘정
무건경관구규근모방사상생성송식열영와인전제진하학현협환희 문경구권규근기덕배석성수숙순술식연영용웅원재정종주지철태표학헌혁현형호화환회희 물빛
미경나도라란래령례룡리림미선섭성소수숙순아애연영예옥원은자정주증지진향현형화희 민경관교구국규기도배상서석선섭성수순승시식아열영용우욱웅원자재정제종주준중지진찬채철춘태택표하학행혁현형혜호환후희 믿음
밀라 바다른름울위 반석 밝은음 방간번석신연용우원의현 배석숙신영용진 백경권규균만선순신영원일준현호 범계관규근기도동래룡모서석선수순식용우재준진찬철호희 법래 별이
병건걸곤관교구국권규균근기길노대덕도돈두득렬로률립만모무묵문민배삼상서석선섭성세수숙순승식연열엽영오옥완용우욱운원윤의익인일임재조주준지직진찬채천철춘탁태택하학헌혁현호화환훈흠희
보검경고군균근기나라람랑래령름리린명무미민배석선성송승아연영욱원윤은인정지통하현형혜화환희 복근기남동래례성수순실심영원인주진희 본수승영웅준창혁
봉건곤구규균근기길덕래룡서석선성수순식애영옥우원의재조주준진철하학한혁호환훈희 부건겸관근길열영완용원일자혁현형 분식희 비나누룡류빔야 빛나내
사강공권도라람랑량리명문미민보석연영용유익인정종준철하향훈 산군보수하호 삼권규룡봉석수순식혁혜호
상건경곤교구국군권규균근기길남대덕도돈동두득래렬로록룡률린만면명모목무묵문미민배백번범벽병복봉빈선설섭성수숙순식아억업연열엽영오옥완용우욱운웅원유윤은의이익인일재정조주준중지직진채천철춘태택표필하학한해헌혁현협호홍화환훈휘희
새록론롬벽봄 샛별 서경구규비빈안양연영용우원윤율은인일준진하현희
석경교구권규균근기남두래린만모문민배범보복봉빈수순양연열영오옥용우원윤의인일재정제조종주준중지진찬창채천철춘태필하한헌현형호홍화환황훈흥희
선경관구군권규균근기길녀덕도동란명묵미민빈섭수숙신아애업엽영오옥용우욱웅유이일임자재정종주준지진태택필하행형혜호홍화환회휘희 설경아야영옥은주현희
성갑걸경곤관광교구국권규균근금기길남대덕도동두득락란래렬령록룡률린만모무문미민배범보봉부빈삼서석수숙순식신실심아애언연열엽영옥용우욱운웅원윤은익인일자재정제조종주준중지진찬천철춘태택표필하학한해헌혁현혜호홍화환회효후훈휘희
세갑걸겸경공광권균근기나덕도돌동득라랑령림만문미민범보복봉빈빛실아연영옥완용욱운웅원윤은응이인일정종주준중직진찬창철필하헌혁현형호홍화환황훈희
소공녀니담도동라리미민보앙연영예울원유윤율은응이정진헌현형혜희 손하 솔미빈이 송래송아엽웅원월이주하학호화희
수강경공관광교권근길남도동란련로리린림만면명묵미민범병보복봉비빈생석선성수아안애언연열영예완용욱웅원은이인일임자잔장정종준지진찬창천철하학한항행향헌혁현형혜호홍화환훈훤흥희 숙경녀영일자정주향환희
순갑걸경권규길남달대덕득례명모목묵민배범봉석선식신실애언영옥용우욱원이일자재정조주지진창천철탁태택표학현형호화훤흥희 숭인조 스안코트퍼 슬기비아주
승건경관구국권규균근기길남대덕도락래렬로록룡리만모목무문미민배범보복봉빈석선섭수숙식신아언업연열엽영옥완용우욱운원유윤율은인일자장재정제조종주준지진찬채천철춘칠태택표필하학한해행헌혁현형혜호홍화환효훈휘희
시공나내노덕도라명목몬민백보수아안양언연열영온완우운원유윤율은인종준중진찬창춘태학헌혁현형호홍화환황후훈 신국군규명범성아애업열엽영예용우욱일자재정조지철혁형혜호환 심원
아남담라란람랑름리린미성연영윤인정중진현형 안군나사석섭성승중 애경라란리무선신심정주 야성 약수 양건곤구국균근도래모수숙순식양우원자재준하호홍희 어령선지 억령 언경군니영정종주충학호 에덴바
여경름리빈상성송우운울인자정주준중진창해홍화훈 연경구국두명미상서석선성수숙순승식아옥우재정주준지창철태하호홍화환훈희 열심음
영갑건걸경곤관광교구국권규균근기길남달대덕도돈동두득락란래렬로록롱린림립만명모목무묵문미민배범보복봉분붕빈삼상서석선섭성세수숙순승식신실심아안암애양오옥완우욱운웅원유윤은의익인일임자재전정제조종주준중지직진찬창철춘탁태택표필하학한해혁현혜호화환회효후훈휘희
예경나담라랑리린림무별빈빛쁜쁨서선성솔수숙슬신연영온원윤은인정종주준중지진찬현환훈휘희 오갑권규남랑록름리만미민봉석성승영용윤정준철현 옥경균금례빈빛선성숙윤은임자정주준진찬창현화환희 온리열유율조
완구군규기서선섭수순영용종주혁호 왕근기용재 요기나람리림상섭셉숙안요운한환훈
용각갑건걸검관광구국규균근기길남달대덕득락래만명모목무묵미민배범보복부빈삼상서석선섭성수순식신애연오옥완우욱운웅원의익인일재제조주준중직진찬채철태택하학한헌현호화환훈휘휴희
우갑걸경규근기남덕동람량룡리림만민봉빈상석선섭성수순식신여연열엽영용원유익일재정제종주준진찬창철치태택혁현형호홍희 욱진찬창철희 운경교규기룡봉성영용재찬택하학해형호 웅규렬모용재진철평
원건경계곤관구국규균근기길대도동래량룡만목묵민배복봉빈상생석선섭성수숙순술식영용우욱웅익일자장재정제조종주준중지진찬창철춘치탁태택하형혜호홍화효후훈희 월환 위상
유건걸경관구권근기나녕동라란람랑룡리린림미민방복봉비빈상석선섭성수숙식신아안연영옥용원유은인자정주준진찬천철청택하한현호화환훈 육권
윤걸겸경구국근기길나남덕동명모문미민배복상서석선섭성수숙승식심아열영오옥우원의일재정제조종주준중지진찬철태택표하학행현형혜호홍화환희 율미하희 으뜸
은경교국군규기나녕래령례리미배범별분비빈빛상샘서석선성세솔수숙순식실심아애영옥우원이인일임재정종주준중지진찬채철총택하혁형혜호화환효희 을나병분수호 응거국기룡모민선성수순식인정조준찬천태현환
의건겸경근기도돈동립민상석선섭성손수식영용윤재정제조종준중진찬철태한현환 이갑건경교권나남니담든디라런름린만미민반브삭서석섭성소수순스슬식아안영온우원윤은재주준즈지진징찬택혁현화환
익경균래렬상선성수순원준중진찬창철태표하한현환훈희
인간갑걸검겸경곤구국권규균근기길덕득래로명모무문민배범벽보복봉비상석선섭성손수숙순승식실아열엽영옥용우욱원자재정제종주준지진찬창천철태택평표하한행혁협형혜호홍화환회후희
일갑경곤관구국권규근남도동두룡민범봉상선섭성수순식신엽영용우웅원재제주진천철청표한해혁현형호홍화환훈희 임학헌 자경당록룡명미민선성야연영옥완운원유윤은인준지철춘향현형혜호홍훈흥 잔디
장경교근대무미생석선섭수식열영용우욱원표혁현호환회훈흠희
재갑건걸경곤관광교구국권규균근기덕도돌동량록룡륜림만명무문미민백범복봉상서석선섭성수숙순승식신앙억연열엽영옥완왕용우욱운웅원유윤율은이익인일정종준중진찬창천철청춘택필하학한항헌혁현형호홍화환황효후훈흥희
전식혁 점식
정각갑강건경곤관광구국권규균근기길남대덕도동두락란래렬례로록룡륜리린림립만명모목무묵문미민방배백범보복봉부빈상서석선섭성소수숙순승식신실아애양언연열영옥완용우욱운웅원윤은음의익인일임자재제주준진찬철춘치탁태택필하학한해행헌혁현협혜호화환효후훈휴희
제강국규균남덕동두무민범상석선성세승연영왕우운원이하헌혁현형호환황훈 조미순식아안영운윤은이현형 존수화
종갑건걸경관구국권규근기길남대덕도두락래렬록룡률린만명무묵문민배백범복봉부빈삼상서석선설섭성수숙순승식신아양억열엽영오옥완왕우욱운원윤은응익일임주준진찬창천철태택표필하학한해헌혁현협형호홍화환회효후훈희
좌기 죄앙왕인 주건경관나남란령룡리만명미민봉빈상석선섭성수승식아애억언연열엽영와완용우원은익인일주찬천철택하한향헌혁현형혜호홍화환훈흥희
준경교구규기길만모민배범병보상서석선섭성수승식아양연열엽영오용우원이익일재철태택평표하학한행헌혁현협형혜호홍환후희 중광국권근기길동락로문배부빈서석선섭손수식연원은혁현호화환회훈휘희 증남대미한현
지겸광규근나남노담량룡만문미민범빈산상서석선섭성수숙순슬승아안애양언연열영예오완용우운웅원유윤율은인일찬창철태풍하한해행향헌혁현형혜호홍화환효후훈희
진갑걸경곤관교구국권균근기길나남덕동래례록룡만명모목무미민백범보복봉부빈산삼상생서석선설섭성세솔수숙순승식실아애양열엽영오옥완용우욱웅원유응의이일장재종주준진찬창천철춘탁태택표하학한해행헌혁현형호홍화환후훈휘흥희
차미연욱운원윤 찬가경기덕도동미민사서석선성송수숙식양열엽영오옥용우욱운웅윤종주진해혁현형호휘희
창건경구국권규균근기길남덕동두렬룡림명모무묵민배범보복석선섭성손수숙순식언업연열엽영옥완용우욱운원윤의익일재제조종주준진평하학한헌혁현호화환회효훈흠희
채경기령린림만민상서섭성연영옥용원윤은이임정진하헌현호 천계국군기모사서석수식우일택호 철건곤구권규균기래만민상석성수순승식언용우욱웅원주중진하학한현형호홍환훈희 청도보소수아옥용원일조천호 체리
초랑록롱아안연원월윤은하현혜화희 축복 춘광군규근기남란방복삼석선섭성수식옥욱원위일자재택향호화흠희히 충교구길남대렬모무선수식우원현호환훈희 치구국규상성열영왕용우욱운원윤인정중형호홍화환훈
칠권성승 카이 케이 탁현형희
태강건겸경곤관구권규균근기남년동령리림망명문민범복봉상서석선섭성수순술승식아악양연열엽영오옥완왕용우욱운웅원유윤은이인일임정제조종주준중지진철춘평하한항향헌혁현형호홍화환후훈희
택규근기상수열영우욱진현형환 토미 틀맨 파랑 판규석 팔권용 평구래우호효 푸른름 풍연조 필곤근립모상선성수순용우주준중현호화휴
하경국권균나늘늬니다담라람랑련령룡루리린림민봉빈석선섭성수얀양연영와운원유윤율은이정준진 학규기년도래림만문민봉선성수순승연영용원자재주준진철
한갑결경교구국규근글기길나동들량림만민별복봉비빈빛상새샘서섭성솔수슬승식신아얼열영용우욱울위일재정조종주준중진철필협호홍희 항길래로복석섭준진
해경구근나남랑룡른리린림명무미민상선성솔송수숙승식심연영용욱운웅원은익인일정종주준진창철현 행검리석준진 향기미숙순욱이자희 헌구만수식영오일재정조진태표 혁교권규래명민발배봉상수순승신오인재주진철
현경곤관광교구국규균근기덕도돈동룡만명모무미민배백범보빈산상서석선섭성수숙순승식아애영옥우욱웅일재전정제조종주준중지직진찬창채철탁태택하협호화희
형곤교구국권규근기남도돈두래렬로록룡만모목무묵민배범보부산상서석선섭수숙순식용우욱운원윤은익인일조종주준중직진찬철탁태택표필호환
혜경교근나동라란랑련령리린림미민빈상석선성수숙승신연영옥온원윤은이인자전정주준지진찬훈희 호건경곤균근기길남동랑룡림문민범봉산상석선섭성수승양언연열영왕용우웅원익인일재정제조준중진찬창철택
홍걸구규균근기길도렬만목묵배범복빈석선섭수순식열영우욱원위윤일장재제종주준직진집천철희 화가갑길동랑룡리린선섭성수숙식연영용원자정준진평 환경규기동수영진희 황근보식제 회경성수열정찬
효경곤근기남동리린림만민범빈상서석선섭성수숙순실심언연영원은이인일재정제종주준진찬철희 후란연영완원조 훈교기만석재정철현희 휘동성인준찬 흥군기길동래렬민배선섭수식신왕재주준진천철
희갑경곤관구규균근나남덕도동두라락량련령로룡린목문범보봉상서석선섭성소수숙순승아연열영옥완용우욱웅원윤은인재정제종주준중지진찬창채천철춘탁태택팔헌현훈희 힘찬`.split(/\s+/u).map(row=>[row[0],row.slice(1)]));
const longerGivenNames=new Set(`꽃노을 다누리 다니엘 맑은샘 미리내 미카엘 보드래 보라미 빛가람 빛나라 빛내리 사무엘 산다라 수잔나 어덕둥 온누리 요안나 요한나 유복자`.split(/\s+/u));
// 위 이름에 성을 붙인 형태가 국립국어원 어휘(명사 혹은 용언 어간)와 겹치면 양쪽 해석을 남긴다.
// 통계청 2015 인구주택총조사 성씨 상위 10개. https://kosis.kr/webtoon/images/idx103/103.html
const familyInitials='김이박최정강조윤장임';
const ambiguousFullNames=new Set(`강건하 강경하 강성하 강수일 강연하 강우량 강원도 강인하 강제성 박수하 이동하 이미지 이민국 이민자 이민하 이사하 이상하 이상화 이스트 이슬비 이양하 이어지 이용원 이용하 이유식
이재민 이주민 이주하 이차원 이태리 이해심 임명식 임명하 임종하 장기화 장보기 장사하 장성하 장수하 장승제 장지문 정나미 정미소 정보원 정보지 정보통 정보화 정상인 정수리 정수장
정연하 정원수 정정하 정지선 정지하 정진하 정치인 정화수 조리사 조바위 조사하 조상하 조선업 조성하 조아리 조용하 조인하 조정자 조정하 조제하 조종석 조종하 조준하 최대한 최신형
최우선 최우수 최종회`.split(/\s+/u));
function listedGivenName(name){
 return name.length===2?Boolean(givenNameEndings.get(name[0])?.includes(name[1])):longerGivenNames.has(name);
}
function knownGivenName(name){
 return lessonPeople.has(name)||listedGivenName(name)||
  name.length===3&&familyInitials.includes(name[0])&&!ambiguousFullNames.has(name)&&listedGivenName(name.slice(1));
}
// 일반 이름이라도 '수영하고'는 수영하다의 활용일 수 있다. 원고의 배역 이름, 호칭, 명백한 공동 주어는 따로 확인한다.
const predicateNameStems=new Set(`가미 가정 강건 강성 강인 강조 건국 건의 건재 경건 경기 경애 경영 경유 경주 경직 경호 공명 관용 관철 광고 광복 교환 구성 구수 구원 구현 귀화 규명 규정 기구 기권 기대
기도 기만 기상 기용 기원 기인 기재 기진 기탁 남진 다운 다정 단호 달성 대기 대두 대련 대령 대범 대성 대우 대항 대화 도도 도안 도우 동경 동석 동원 동의 동일 동조 동화
마주 만만 명석 명중 명철 무관 무모 무방 무사 무상 무성 무식 미령 미미 미숙 미진 미화 배신 보고 보람 보석 복수 복원 봉기 사랑 사용 사정 상경 상기 상대 상봉 상연 상영
상용 상의 상이 상조 상주 석연 선동 선명 선임 선정 선택 선호 선회 성교 성대 성숙 성실 성원 성화 소담 소리 소원 소유 수도 수련 수리 수복 수비 수선 수수 수영 수용 수정
수하 수학 수행 수호 순례 순애 순진 순화 승리 승복 승선 승인 승진 승화 시도 시원 시인 신성 신호 아담 애무 양순 양식 양양 양호 연구 연명 연상 연재 연주 영광 영구 영도
영롱 영민 영원 예리 예정 예찬 오만 온유 완수 완주 요리 용서 용인 우람 우선 우수 우연 운영 원대 원만 원숙 원조 유구 유람 유랑 유리 유복 유수 유식 유연 유용 유인 유정
유한 윤택 응모 응수 의도 의식 이만 이민 이식 이주 인수 인식 인용 인자 인정 인지 인하 인화 일관 일신 일주 자명 자옥 자원 자인 장대 장생 장수 장식 재건 재기 재수 재연
재청 재현 정대 정렬 정리 정립 정복 정숙 정연 정의 정제 정진 정치 정화 주관 주선 준수 중화 증대 지순 지양 지연 지원 지향 진기 진동 진부 진상 진솔 진실 진열 진진 진학
진행 진화 찬동 찬성 찬양 창건 창제 창조 채용 철수 청소 청아 청원 초록 초월 축복 충원 치열 치중 태연 태평 하산 하선 한정 항복 해명 행진 현명 현상 현숙 형용 환기 환영
후원 희원`.split(/\s+/u));
function ambiguousHadaName(name){
 return recruitingHada.has(name)||predicateNameStems.has(name)||ambiguousFullNames.has(name);
}
// 국립국어원(2023), 국어 기초 어휘 선정 및 어휘 등급화 목록 전체(공공누리 제1유형). 출처는 clubLabelNouns 위에 있다.
// XLSX SHA256 6eec715bca39d1006702da020f5c61a7a1f3db81fdb6101619f68d0b0ff70b53. 전체 시트 40,000행 B·D·F·G·H열.
// 학교·동아리 직책을 확인하고, 한자 원어가 師·士·官·員으로 끝나며 다른 동형 명사 행이 없고 첫 뜻의
// 첫 문장이 사람·직원·교사 등의 명사로 끝나는 직업을 더했다. 사람을 언급한 물건이나 관용구까지 뽑지 않는다.
const recruitmentTitles=new Set(`가족원 간부 간호사 감독 감독관 감시원 감정사 강사 건축사 경비원 경호원 곡예사 공무원 관리원 관원 교감 교관 교도관
교사 교수 교원 교육자 교장 교직원 구성원 궁사 기관사 노조원 논설위원 단원 단장 담당관 담당자 담임 당원 대변인
대원 대의원 대표 대표자 도박사 도사 도우미 리더 마법사 마술사 미용사 미화원 반장 배달원 배심원 법관 변리사 변호사
봉사자 부반장 부원 부장 부회장 분장사 비서관 비행사 사무원 사무장 사서 사장 사진사 사회자 상담원 생원 서기 선교사
선생 선수 선장 세관원 소대원 소방대원 수간호사 수행원 순국열사 승무원 신입생 실장 심령술사 악사 안내원 약사 역무원 연구원
연구자 연사 열사 영양사 외판원 요리사 용사 우편집배원 운동원 운전사 원장 위원 은행원 이발사 이사장 인턴 일원 임원
재단사 재봉사 재판관 저명인사 점원 정보원 정원사 제빵사 조교 조련사 조리사 조사원 조원 조율사 조장 조종사 조합원 종업원
주번 주인 주인장 주장 주재원 지방관 지휘관 지휘자 집배원 차관 책사 척척박사 총무 총장 코치 통신원 통역사 투사
투우사 특파원 팀원 팀장 판매원 학부장 학사 학생회장 학장 한의사 환경미화원 회계 회계사 회사원 회원 회장 흥행사`.split(/\s+/u));
// 상담사는 한국어기초사전 600148에서 확인한 직업 명사. https://krdict.korean.go.kr/kor/dicSearch/SearchView?ParaWordNo=600148
recruitmentTitles.add('상담사');
// 학습자·참가자·가족 등 명시적인 사람 명사. ‘저와 동갑’처럼 비교의 상대를 나타내는 술어는 공동 주어 근거가 아니다.
const recruitmentMembers=new Set(`가입자 가족 간병인 고객 고모 고모님 고모부 고모할머니 고조할머니 고조할아버지 구경꾼 근로자 급우 기숙생 남동생 남매 남자 남편
누나 누님 누이 단골 단골손님 대학생 대학원생 동급생 동기 동료 동문 동생 동창 동창생 따님 딸 딸아이 마누라
매부 매형 며느리 모범생 방문객 배우자 벗 보호자 복학생 부모 부모님 부부 사돈 사위 사촌 삼촌 새내기 선배
성인 손녀 손녀딸 손님 손자 수험생 숙모 스승 시누이 시동생 시아버지 시어머니 신랑 신부 실습생 아내 아들 아버님
아버지 아빠 아우 아이 아저씨 아주머니 아줌마 어린이 어머니 어머님 언니 엄마 여동생 여자 연구생 연수생 오누이 오라버니
오빠 외동딸 외동아들 외삼촌 외손녀 외손자 외숙모 외조모 외조부 외할머니 외할아버지 원생 유학생 이모 이모부 자녀 자매 자식
장남 장녀 장모 장모님 장인 장학생 재학생 전학생 조부 조부모 조카 졸업생 지원자 직원 짝꿍 참가자 참석자 처남
처제 친구 친동생 친언니 친척 친형 큰아버지 큰어머니 파트너 편입생 학부모 학생 학우 할머니 할아버님 할아버지 형 형님
형부 형수 형수님 형제 후배 훈련생`.split(/\s+/u));
// 위 어휘 중 일상적인 X하다 동사·형용사가 있거나 행위·과정의 뜻도 있는 말. ‘인턴하고’의 신분/과정은 발음이 같다.
const actionRoleHeads=new Set(`감독 교감 단장 담임 대표 동기 벗 선수 인턴 조장 주장 코치 형 회계`.split(/\s+/u));
// 같은 자료의 교육·체육·예술·전문 교과 분야 또는 행사·강의·활동을 뜻하는 명사. 확인된 사람 머리 앞에서만 수식어로 읽는다.
const schoolRoleEvents=new Set(`가 가감승제 가곡 가공업 가극 가드 가락 가로대 가로축 가부키 가분수 가불 가사 가산 가성 가야금 가요 가요계 가요제 가운뎃점
가위표 가장무도회 가장조 가정 가정일 가차 각계 각광 각기둥 각도 각본 각뿔 각형 간결체 간담회 간주곡 간호학 갈등 갈래 감독
감상문 감탄문 감탄사 감탄형 갑 강건체 강당 강독 강세 강속구 강습료 강습반 강습생 강습소 강습회 강연회 강좌 강타 개강 개관식
개교식 개막식 개원식 개인기 개인전 개인주의 개학 개학식 개회식 갤러리 거듭제곱 거문고 거센소리 건축술 건축학 검도 검산 검술 검열 겉넓이
게이트 게이트볼 겨루기 격 격몽요결 격음 격투기 견우 견우직녀 결승선 결정타 결혼식 겹낫표 겹받침 경량급 경로잔치 경마 경마장 경보 경시대회
경영학 경음 경음악 경제 경제계 경제학 경주 경주로 경주마 계급 계산법 계이름 계제 계주 계통 고고학 고교 고구려어 고동 고등학교
고발정신 고생물학 고유어 고적대 고전주의 고차원적 고취 고풍 곡면 곡명 곡목 곡선 곡선형 곡집 곤봉 골 골대 골무 골문 골인
골잡이 골키퍼 골프 골프공 골프장 골프채 곱 곱셈 곱셈표 곱하기 공 공격수 공고 공교육 공교육비 공납금 공배수 공식 공약수 공연회
공작 공제 공집합 공청회 공통분모 공통어 공학 과 과거형 과목 과목낙제 과외 과정 과제 과학계 과학관 과학실 관 관계 관계식
관악 관악기 관용구 관용어 관현악 관현악단 관형사 관형사형 관형어 괄호 광학 괘도 교감 교과 교과목 교과서 교관 교단 교대 교도
교련 교목 교무 교무실 교본 교사 교생 교수 교수요목 교수용 교실 교양 교원 교육 교육가 교육감 교육계 교육법 교육부 교육비
교육세 교육열 교육자 교육장 교육적 교육청 교육학 교육학자 교육회 교의 교장 교재 교재원 교직 교집합 교탁 교편 교향곡 교향악 교향악단
교화 교훈 교훈가 구 구간 구개음 구개음화 구구 구구표 구기 구단 구도 구두점 구름판 구성 구어 구어체 구운몽 구음 구절
구조 구호 국면 국문학 국민가요 국민학교 국세 국악 국악기 국어학 국제어 군사학 군악 굳히기 굴곡 굴절 굿거리장단 권투 귀동냥 그라운드
그래프 그룹사운드 그리기 그림그래프 그림물감 그림씨 극 극대 극본 극시 극음악 극한 근 글감 글러브 글말 글방 금와 금혼식 급수
급훈 기공식 기념식 기대치 기도 기록화 기마전 기말고사 기본기 기본형 기사문 기성회비 기수 기악 기악곡 기역 기울기 기타 기하 기하학
기행문 긴소리 길 깍지 껍질 꼭짓점 꽹과리 꾸밈 꾸밈음 끝소리 끝자리 끝점 끼인각 나각 나누기 나눗셈 나발 나선 나이프 나팔
낚시걸이 낚싯줄 난타 남고 남보라 남색 남성 남중 낭독회 낭만주의 낮은음자리표 낮춤 낮춤말 낱말 낱자 내각 내간체 내과 내신 내야
내야수 내재율 내포문 네모 네모꼴 네트 노랑 노래 노랫가락 노어 노출 노크 노트 녹색 논리 논리학 논설 논설문 놀부 놀부전
놀잇감 농고 농과 농구 농도 농부가 농악 농학 높은음자리표 높이뛰기 높임 높임말 높임법 누드 누르기 느낌표 늑목 능동태 늴리리야 니은
다각형 다과회 다면체 다운 다의어 다이빙 다장조 다큐멘터리 단과 단군 단군왕검 단답형 단락 단소 단수 단식 단심가 단어 단역 단원
단위 단음 단음계 단일어 단조 단체전 단타 단편 닮은꼴 닮음 닮음비 담채 담채화 담화 당구 당국 당김음 당파 닿소리 대
대각선 대금 대단원 대동 대련 대면 대명사 대본 대분수 대비 대사 대수학 대응 대응각 대응변 대응점 대입 대중가요 대중문화 대중음악
대취타 대칭 대칭축 대타 대풍류 대하드라마 대하소설 대학 대학교 대학원 대화체 대회 더하기 덤 덧셈 덩 데생 데칼코마니 도 도덕의식
도돌이표 도레미 도레미파 도롱뇽 도루 도선 도수 도안 도움닫기 도입 도입부 도치 도핑 도학 도형 독립어 독백체 독서회 독어 독일어
독주 독주곡 독주회 독창 독창곡 독창회 돋을새김 돌개바람 돌잔치 동격 동기 동기생 동등 동몽선습 동문회 동물학 동사 동시 동심 동심원
동양화 동영상 동요 동음어 동음이의어 동의어 동조 동창회 동판화 동호회 동화 동회 되치기 된소리 두께 둔각 뒤집기 뒷소리 뒷자리 듀엣
드라마 드라이버 드라이브 드라큘라 드럼 드롭 드리블 드릴 드림 듣기 들배지기 들이 등식 등차 등판 등호 디귿 디스플레이 디테일 땅볼
때매김 뛰어가기 뜀뛰기 뜀틀 뜬공 뜻글자 뜻풀이 띄어쓰기 띠그래프 띠씨름 라 라단조 라운드 라이트 라이트급 라인 라켓 라틴 래프팅 랩
러닝 러시아어 럭비 레 레게 레슬링 레이스 레인 레코드 레포츠 로마자 로맨스 롤러 롤러스케이트 루프 르포 리그 리드 리듬 리메이크
리바운드 리사이틀 리을 리코더 릴레이 링 링크 마 마단조 마디 마라톤 마름모 마리오네트 마방진 마술피리 마우스피스 마운드 마이너스 마인드맵 마작
마침꼴 마침표 마크 막대그래프 막돌 만장 만주어 만파식적 말 말소리 말없음표 말줄임표 말하기 맘보 망년회 맞춤법 매스 매체 맹모삼천 맹모삼천지교
머플러 멀리뛰기 멍군 메달리스트 메조소프라노 멜로디 멜로디언 면적 명도 명령문 명사 명사형 명암 모눈 모눈종이 모데라토 모델 모둠 모방 모빌
모사 모서리 모어 모음 모음곡 모음자 모자이크 모형 목가 목각 목공예 목마 목적격 목적어 목청소리 목탄 목판화 몫 몽고어 몽타주
묘수 무기정학 무도 무도회 무드 무리 무성 무술 무시험 무용 무용곡 무채색 무한 무한대 묵화 묶음표 문과 문단 문맥 문법
문법론 문어 문어체 문예 문예반 문자 문장 문제집 문체 문학 문학사 문화계 문화부 문화비 문화어 물감 물결 물구나무서기 물리 물리학
물음표 뮤지컬 미 미개척지 미뉴에트 미대 미래 미래형 미로 미사 미술 미술사 미스터리 미식축구 미음 미지수 미팅 미학 민담 민속춤
민속학 민예품 민요 민요풍 민족어 민족주의 민화 밀어내기 밀집 밑각 밑그림 밑넓이 밑면 밑변 밑자리 밑줄 바나나킥 바다색 바둑 바둑돌
바둑알 바라춤 바른씨름 바리톤 바순 바스켓 바이엘 바이올린 바인딩 바장조 바탕색 박 박동 박물관 박사 박자 박타령 반구 반대말 반대색
반말 반비례 반사판 반어 반올림 반원 반음 반의어 반전 반점 반주 반지름 반직선 반칙패 반향 반환점 받침소리 발라드 발레 발상
발야구 발음 발차기 발코니 발표회 방면 방사선과 방송극 방언 방정식 방학 배경 배구 배드민턴 배따라기 배수 배양 배역 배영 배우
배지기 배턴 배트 백업 백일잔치 백일장 백파이프 밴드 밸브 뱃노래 번트 법조계 법칙 법학 베이스 벨 변 변성 변수 변역
변장술 변주 변주곡 변형 변환 별주부전 병창 병행 보고부르기 보모 보상 보색 보수 보어 보육원 보조사 보조선 보통학교 복선 복수
복식 복싱 복합어 본능 본동사 본루 본문 본용언 볼 볼레로 볼륨 볼링 봅슬레이 봉체조 부각 부교수 부녀회 부등식 부등호 부사
부사어 부심 부인과 부정문 부정형 부조 부채꼴 부채춤 부총리 부총장 부피 부호 북 북면 북장단 분 분과 분교 분단 분모
분산 분수 분자 불가 불능 불문학 불사조 불안 불어 불연속 불협화음 붙임표 브리핑 브이 블레이드 블로킹 블루스 비 비교 비교급
비극영화 비극적 비뇨기과 비례 비례식 비밀회의 비브라폰 비올라 비율 비읍 비트 비파 빗금 빗면 빗변 빙고 빠르기 빨강 빼기 뺄셈
사 사각 사각기둥 사각뿔 사각형 사건 사계 사관 사관생도 사관후보생 사교육 사교육비 사다리꼴 사동사 사면 사물놀이 사범 사변형 사사조 사생화
사선 사설시조 사실주의 사씨남정기 사역 사은회 사이시옷 사장조 사중주 사중창 사진기 사진술 사차원 사투리 사행시 사회 사회과 사회권 사회성 사회주의
사회학 산림 산림녹화 산문 산문시 산부인과 산수 산수화 산술 산업 살풀이 삼각기둥 삼각뿔 삼각형 삼국지연의 삼색 삼원색 삼인칭 삼중주 삼중창
삼진 삼차원 삼천리 삼총사 삼화음 상고 상관 상량식 상상도 상상화 상수 상징 상행 샅바 새말 색상 색상환 색소폰 색조 생도
생물 생물학 생산성 생화학 생황 샤프 샹송 서간문 서곡 서당 서도 서동요 서문 서브 서사시 서술부 서술어 서술형 서양장기 서양화
서예 서울 서유기 서재 서정시 서편제 서학 석고상 석사 석전 석판화 선 선교회 선발 선분 선생 선수 선수권 선수단 선수촌
선율 선집 선풍 설명문 설장구 설화 성 성교육 성년식 성부 성분 성악 성악가 성악곡 성적 성조 성형외과 성화 성화대 세계관
세계사 세단뛰기 세레나데 세례 세로줄 세로축 세모 세모꼴 세미나 세이프 세제곱 세트 세팅 세팍타크로 셈 셈여림 셔터 셔틀콕 소고 소괄호
소나타 소년단 소년원 소도구 소리굽쇠 소리글자 소묘 소설 소수 소수점 소승 소싸움 소아과 소유격 소장 소재 소절 소조 소집 소켓
소품 소프라노 소프트볼 소학 소학교 속공 속도 손 손오공 손질 솔 솔로 송년회 송별회 수 수강 수공 수구 수궁가 수능
수동태 수렴 수로 수묵 수묵화 수비수 수사법 수상식 수식 수식어 수심가 수업 수업료 수영 수의학 수직 수직면 수직선 수채 수채화
수치 수평 수평면 수평선 수필 수학 수학여행 수형도 수화 숙어 순발력 순색 순서쌍 술대 술어 숨쉬기 쉼표 슈팅 슛 스냅
스노보드 스위치 스카이다이빙 스케이트 스케이트보드 스케이트장 스케이팅 스케치 스케치북 스코어 스코틀랜드 스크래치 스크린 스키 스타디움 스타일 스타카토 스텐실 스톱 스트라이크
스트레스 스파이크 스펀지 스페이스 스펙트럼 스포츠 스푼 스핑크스 슬라이드 슬라이딩 슬로프 습관 승마 승무 승점 시 시구 시나리오 시나위 시드니
시리즈 시무식 시사회 시상식 시선 시어 시업식 시옷 시조 시트콤 시행착오 식 식물학 신경과 신교육 신극 신기술 신데렐라 신뢰도 신문학
신시 신조어 신좌익 신체시 신춘문예 신학 신학교 신화 실과 실기 실내악 실내악단 실로폰 실록 실책 실체 실학 심령술 심리 심리학
심벌즈 심상 심청 심청가 심청전 심판원 심포니 십진법 십진수 쌍곡선 쌍기역 쌍디귿 쌍비읍 쌍시옷 쌍점 쌍지읒 쑥대머리 쓰기 씨름 아니리
아동극 아랫변 아령 아리랑 아리아 아악 아웃 아이러니 아이스하키 아이큐 아쟁 아코디언 아테나 아폴론 아프로디테 악곡 악공 악기 악단 악대
악보 악사 악센트 악장 안과 안다리 안단테 안드로메다 안무 안전사고 안타 안테나 알레그로 알토 알파 알파벳 암시 암전 앞소리 애국가
애니메이션 액션 앤드 앵커 야간 야구 야구공 야구장 야구팀 야유회 야학 약어 약학 약혼식 양 양각 양감 양궁 양금 양반전
양변 양성소 양수 양심 어간 어군 어근 어두 어린 어린이회 어미 어법 어부사시사 어순 어시스트 어원 어절 어조 어족 어학
어학연수 어학원 어휘 어휘론 억양 언어학 업계 엇시조 에러 에세이 에스페란토 에어로빅 에이스 에피소드 엑스축 엠피스리 여고 여상 여성 여음
여중 여학교 여행기 역광 역기 역도 역사 역사성 역삼각형 역학 역행 엮음 연 연결 연구개음 연극 연두 연등 연등회 연산
연속 연속극 연속성 연수원 연습장 연승 연시조 연예계 연장 연장전 연주법 연주회 연중행사 연지 연출 연합 연합고사 연합회 연회 염불
영 영결식 영문 영문법 영문학 영사기 영사실 영산회상 영어 영자 영패 영화 영화계 영화제 옆면 옆줄 예 예각 예배 예사소리
예술계 예술제 예식 예학 옛시조 오각기둥 오각뿔 오각형 오너 오래달리기 오르간 오른씨름 오리엔테이션 오리온 오목 오버랩 오보에 오선지 오차 오케스트라
오페라 오픈 옥타브 온음 온점 올려본각 올림말 올림표 올림피아드 올림픽 옹고집전 옹헤야 와아 와이축 왈츠 외과 외국어 외래어 외야 외야수
외화 왼씨름 요들송 요소 요청 용상 용언 용적 우 우변 우승자 우이독경 우익 우쿨렐레 우화 운 운동감 운동회 운문 운율
울림소리 울림통 웅녀 웅변대회 워킹 원 원그래프 원근감 원근법 원급 원기둥 원둘레 원말 원무 원반 원반던지기 원뿔 원뿔형 원색 원소
원예 원예학 원운동 원음 원작 원점 원주율 원추 원통 원형 월드컵 월반 월사금 위기감 위상 윗변 유격수 유네스코 유년기 유도
유리수 유미주의 유의어 유채색 유추 유치원 유토피아 유학 유화 유희 육각기둥 육각형 육면체 육상 육성회비 육자배기 육종학 윤리 율 율명
으뜸음 은막 은유 은유법 은혼식 음 음각 음계 음높이 음량 음률 음색 음성 음성학 음소 음수 음악 음악계 음악극 음악실
음악제 음악학 음악회 음역 음운 음운론 음이름 음자리표 음절 음정 음조 음표 음화 응답 의례 의문문 의문사 의미론 의성어 의술
의식 의의 의인법 의태어 의학 의학계 이두 이름씨 이미지 이벤트 이비과 이비인후과 이어달리기 이응 이인칭 이젤 이중 이중주 이중창 이차
이차원 이태리어 이행시 인당수 인라인스케이트 인류학 인문학 인물 인물도 인물화 인상 인쇄술 인수 인용문 인칭 인화 인화지 일 일급 일본어
일어 일인칭 일차 일차원 일치 읽기 임명식 임원회 임학 입말 입술소리 입체 입학시험 입학식 잉여 자동사 자릿수 자모 자바라 자살골
자서전 자습 자연 자연과 자연수 자연주의 자유시 자유주의 자유투 자유형 자음 자의식 자장가 자전 자주 자책골 자축연 자취 자치회 자칭
자화상 작곡 작곡가 작곡자 작문 작은따옴표 작은북 잡가 잡색 장거리 장고 장구 장군 장기 장끼전 장단 장대높이뛰기 장례식 장르 장방형
장송곡 장시 장음 장음계 장조 장타 장편 장학관 장학사 장화홍련전 재개 재교육 재생 재즈 재현 재회 잼버리 저변 저음부 저장품
저학력 적시타 전개 전개도 전개식 전경 전공 전과 전달식 전람회 전력투구 전문 전문학교 전반전 전선 전시회 전우치전 전이 전쟁시 전주
전주곡 전항 절 절단 절정 점보 점프 접두사 접미사 접사 접선 접속사 접속어 접영 접점 접촉 정계 정구 정규군 정다각형
정돈 정물 정물화 정비례 정사각뿔 정사각형 정삼각형 정서법 정석 정수 정식 정신과 정악 정오각형 정육각형 정육면체 정점 정착 정치계 정치학
정학 정형시 정형외과 정화 정확도 제곱 제례악 제사 제시 제시어 제우스 제위보 제자리걸음 제자리멀리뛰기 제작진 제전 제창 제트 조각 조각상
조교 조교수 조기회 조깅 조동사 조련사 조례 조리개 조사 조소 조어 조연 조연출 조합 조형미 조회 족구 존재사 존칭 졸
졸업 졸업생 졸업식 종강 종교계 종교학 종성 종속 종장 종점 좌고 좌담회 좌변 좌익 좌표 좌표축 주간 주객 주격 주니어
주동 주법 주성분 주심 주어 주어부 주입 주자 주장 주제 주체 주축 죽도 죽창 준결승 준결승전 준공식 준말 줄글 줄넘기
줄임표 줄표 줄풍류 중 중간고사 중거리 중견 중고등학교 중국어 중단원 중등 중등학교 중량급 중성 중심 중심각 중심선 중앙선 중엽 중장
중주 중창 중창단 중퇴 중편 중학 중학교 중화 즉위식 즉흥곡 증명 지그재그 지도 지름 지리 지리학 지배 지수 지시문 지역
지읒 지정사 지진아 지진학 지질학 지표 지휘 지휘법 지휘봉 지휘자 직각 직경 직녀 직사각형 직삼각형 직선 직육면체 진가 진도 진도표
진동 진분수 진주 진행 진행형 진혼곡 질감 질풍노도 집단 집안일 집중 집짓기 집합 집회 징 짝수 짧은소리 차 차시 차용
차용어 차원 착복식 착수 착지 참값 참고서 창 창던지기 창작품 채 채도 채색화 채편 챔피언 천문 천문학 천자문 철금 철봉
철자 철자법 철퇴 철학 첨자 첫소리 청년회 청록 청록파 청문회 청사진 청음 청주 체급 체스 체언 체육 체육부 체육학 체육회
체적 체전 체조 첼로 초단 초등학교 초상화 초서 초성 초장 초점 초크 초현실주의 총장 총집합 총회 최대치 최상급 최소치 최적화
추도식 추모식 추상화 추임새 추정 추출 추측 축구 축구공 축국 축산학 축약 축전 축제 축하식 축하연 춘향 춘향가 춘향전 출발선
출장 춤곡 춤사위 충혈 취임식 취주악 취타 취학 측면 치과 치사 치읓 친목회 카메라 카메오 카시오페이아 카타르시스 카트 칼춤 캉캉
캐스터네츠 캠페인 커버 커브 커서 커트 컨트롤 컬링 케이오 코너 코넷 코러스 코미디 코스 코치 코트 콘서트 콘테스트 콘트라베이스 콜라주
콧소리 콩트 쿠션 쿵후 큐레이터 큐피드 크레용 크레파스 크로키 크리스마스트리 큰따옴표 큰말 큰북 클라리넷 클라이맥스 클래식 클럽 클레이 클로버 클립
키보드 키읔 킥 킬러 타 타격 타구 타동사 타령 타석 타선 타수 타악기 타원 타원형 타율 타이 타이머 타이탄 타이틀
타임 타임아웃 타자 타점 탁구 탁구공 탁아소 탈락 탈춤 탐미주의 탑돌이 태권 태권도 태그 태극권 태극무늬 태껸 태클 태평소 택견
탬버린 탱고 터널 터치아웃 턱걸이 텀블링 텃세 테 테너 테니스 테라스 테마 텍스트 템포 토 토끼전 토너먼트 토론회 토박이말 토스
토씨 톤 통계 통계학 통사론 통신 통일부 통지표 통찰 통합 퇴임식 투각 투구 투수 투스텝 투시도 투우 퉁소 튜바 트라이앵글
트랙 트럼펫 트럼프 트레이닝 트로트 트롬본 트리오 특강 특징 특활 티읕 팀 팀파니 팁 파 파국 파랑 파생 파생어 파스텔
파울 파트 파티 판소리 판정승 판정패 판타지 판화 팔각 팔각형 팔걸이 팔등신 팔레트 팔모 팝송 패널 패러글라이딩 패스 패스볼 팩
팬클럽 펀치 페가수스 페널티 페르세우스 페스티벌 펜싱 편경 편곡 편종 평균 평균값 평균대 평균치 평면 평면도 평서문 평시조 평양말 평영
평행 평행봉 평행선 폐막식 폐회식 포물선 포볼 포세이돈 포수 포인트 포환 포환던지기 폭주 폴 폴카 표기법 표면적 표본 표상 표제어
표준말 표준어 표창 풀이 품사 품새 품세 품평회 풋고추 풍경화 풍금 풍란 풍물 풍물놀이 풍속도 풍속화 풍악 프랑스어 프로듀서 프로젝트
플라멩코 플래시 플랫 플랫폼 플러스 플레이 플롯 플루트 피구 피그말리온 피날레 피노키오 피동 피동문 피동사 피부과 피스 피아노 피아니스트 피에로
피읖 필기시험 필드 필드하키 필름 하모니 하모니카 하이라이트 하키 하트 하프 학계 학과 학교 학교생활 학군 학군단 학급 학기 학년
학년도 학당 학력 학령기 학사 학생부 학생회 학습서 학습장 학습지 학예회 학용품 학우회 학원 학원비 학위 학장 학적 학적부 학점
학춤 학칙 학회 한국말 한국어 한국학 한국화 한문학 한시 한판 한학 함수 함축 합 합기도 합동 합성 합성어 합주 합주곡
합집합 합창 합창곡 항 항법 해결 해금 해머 해모수 해프닝 핸드볼 핸디캡 행 행렬 행정법 행정직 행정학 행진곡 향가 향악
향연 향피리 허 허구 허들 허무 허생전 허수 허용 헤딩 헤르쿨레스 헬스 현 현상 현악 현악기 현재형 협공 협연 협의회
협주곡 협회 형용사 형태론 형태소 호 호구 호국단 호른 호수 호응 혼례 혼례식 혼성 혼영 혼인식 홀소리 홀수 홀짝 홈런
홍길동 홍길동전 홍익인간 화각 화법 화용론 화음 화장술 화조 화학 화훼 확률 환상곡 환영회 환웅 환인 환조 활동사진 활쏘기 활용
활용형 회 회갑연 회견 회동 회문 회식 회오리바람 회의 회장 회장단 회전체 회전축 회전판 회합 회화 획 횡영 효과음 후렴
후반전 후원회 후프 후항 훈련 훈몽자회 훈민정음 훈장 휘슬 휴교 휴머니즘 휴학 흉부외과 흉상 흑백 흥부 흥부가 흥부전 희곡 히읗
히트 힙합`.split(/\s+/u));
function inflectedRecruiter(name,known){
 if(!name)return false;
 // ‘손님’은 한 단어다. ‘손님들’, ‘조교님들’도 각 단계에서 먼저 온전한 명사를 찾는다.
 if(known(name))return true;
 const singular=name.replace(/들$/u,'');
 if(singular!==name&&known(singular))return true;
 const base=singular.replace(/(?:님|분)$/u,'');
 return base!==singular&&known(base);
}
function recruitingHumanNoun(name){
 return inflectedRecruiter(name,word=>recruitmentMembers.has(word)||recruitmentTitles.has(word)||personalRole.test(word));
}
function recruitingTitle(name){
 return inflectedRecruiter(name,word=>recruitmentTitles.has(word));
}
function recruitingName(name,cast){
 const known=person=>cast?.some(actor=>actor.normalize('NFC')===person)||knownGivenName(person);
 return known(name)||name.endsWith('이')&&known(name.slice(0,-1));
}
function recruitmentParticipant(name,cast,withHago=false){
 if(!name)return false;
 if(withHago&&actionRoleHeads.has(name))return false;
 return /^(?:저|나|우리|저희|씨|님)$/u.test(name)||recruitingHumanNoun(name)||recruitingName(name.replace(/(?:씨|님)$/u,''),cast);
}
// 배역에 실제 쓰인 ‘박 조교’, ‘축제 담당자’처럼 앞말이 붙은 호칭과 ‘총무 하린’을 한 사람으로 읽는다.
// ‘저와 만난 조교 둘이’의 ‘만난’은 앞 절에 속하므로 주어 명사구의 시작이 될 수 없다.
function recruitingPersonStart(words,at,person,cast){
 const modifier=words[at-1];
 if(!modifier)return at;
 // 배역과 학습 어휘의 한 단어(‘단골손님’)는 띄어서 말해도 같은 사람이다.
 if(recruitingHumanNoun(modifier+person))return at-1;
 if(recruitmentAdnominal(modifier))return at;
 if(recruitingHumanNoun(person)){
  if(eventGroup(modifier))return at-(ownsTableEntry(words[at-2])?2:1);
  // ‘하린 동생’, ‘남자 친구’처럼 조사 없이 이어진 사람 명사구도 동반자 한 명을 가리킨다.
  if(ownsTableEntry(modifier)||recruitingName(modifier,cast)||modifier==='남자'||modifier==='여자')return at-1;
 }
 if(recruitingTitle(person)){
  // ‘카페 주인’, ‘공방 사장님’은 시설을 운영하는 사람 한 명이다. 앞의 ‘만난’ 같은 관형절은 넘지 않는다.
  if(clubFacility(modifier)||eventNoun(modifier)||schoolRoleEvents.has(modifier))return at-1;
  if(modifier.length===1&&familyInitials.includes(modifier)||recruitingTitle(modifier))return at-1;
 }
 return recruitingTitle(modifier)&&recruitingName(person,cast)?at-1:at;
}
// 국립국어원의 ‘-오다’ 동사에서 오다를 뗀 앞말과, 위 두 음절 이상 인명의 교집합.
const namesBeforeMotionWa=new Set(['지나']);
function linkedRecruiter(word,cast){
 const link=word?.match(/^([가-힣]+?)(하고|이랑|랑|와|과)$/u);
 if(!link)return false;
 const [,name,particle]=link;
 // '돌아와'는 동사이고 '하린과'는 사람을 잇는다. '지나와'는 지나(인명)와 지나오다가 겹친다.
 if(particle==='하고'&&ambiguousHadaName(name)||particle==='와'&&namesBeforeMotionWa.has(name))return false;
 return recruitmentParticipant(name,cast,particle==='하고')||recruitingGroup(name);
}
// ‘나와, 지수가’는 잠깐 쉰 공동 주어와 선행 이동을 글만으로 구별하기 어렵다. 그 쉼표만 단어에 남긴다.
function recruiterWords(text){
 return text.match(/나와\s*[,，]|[^\s,，]+/gu)??[];
}
function speakerInRecruitingGroup(words,at,name,cast){
 let i=at-1;
 const collective=/^(?:모두|모두들|전부|전체|둘|셋)$/u.test(name);
 if(eventGroup(words[i]??'')&&ownsTableEntry(words[i-1])){
  // 우리 반 모두는 화자를 포함하지만 우리 반 둘은 반의 일부일 수 있다.
  if(collective&&!/^(?:둘|셋)$/u.test(name))return true;
  i-=2;
 }
 if(collective&&/^(?:우리|저희)(?:들)?$/u.test(words[i]))return true;
 if(collective&&i>1&&/^(?:씨|님)$/u.test(words[i])&&linkedRecruiter(words[i-2],cast)&&!recruitmentAdnominal(words[i-1]))i-=2;
 if(!collective)i=Math.min(i,recruitingPersonStart(words,at,name,cast)-1);
 else if(i>=1&&recruitmentParticipant(words[i],cast)){
  const start=recruitingPersonStart(words,i,words[i],cast);
  if(start<i&&linkedRecruiter(words[start-1],cast))i=start-1;
 }
 if(collective&&i>0&&linkedRecruiter(words[i-1],cast)){
  // '지수와 저 둘이'는 마지막 구성원이 화자다. '저와 지수 둘이'는 앞 구성원도 확인한다.
  if(/^(?:저|나)$/u.test(words[i]))return true;
  const member=words[i];
  if(recruitmentAdnominal(member))return false;
  // '저와 하린 둘이'는 함께 모집하지만 '저와 상의하고 둘이'의 화자는 상의한 상대다.
  if(recruitmentParticipant(member,cast))i--;
 }
 // '저하고 지수가'의 '하고'는 조사다. '저와 상의하고 지수가'처럼 앞 절의 동사일 수도 있는 말은 넘지 않는다.
 for(;i>=0;i--){
  if(/^나와\s*[,，]$/u.test(words[i])){
   const role=words[i-1];
   return Boolean(role?.endsWith('인')&&recruitingHumanNoun(role.slice(0,-1)));
  }
  if(/^(?:저|나|우리|저희)(?:와|과|하고|랑|이랑)$/u.test(words[i])){
   // '나와 지수가'의 나는 공동 주어다. '카페에서 나와 지수가'의 나와는 이동을 나타낸다.
   if(words[i]!=='나와'||i===0)return true;
   const previous=words[i-1];
   // 두 번째 이후의 '나와'를 공동 주어로 보려면 앞에도 실제 구성원이 있어야 한다.
   // '집을 나와/카페에서 나와'는 출발점을, '지수와 나와'는 이어진 사람을 가리킨다.
   if(previous.endsWith('인')&&recruitingHumanNoun(previous.slice(0,-1)))return true; // '시식 담당자인 나와 지수'
   if(/^(?:저|나|저희|우리)(?:와|과|랑|이랑|하고)$/u.test(previous)||!linkedRecruiter(previous,cast))return false;
   // ‘교실에서 천천히 동생과 나와’처럼 동반자와 출발점 사이에 부사가 들어갈 수 있다.
   let before=i-1;
   while(before>=0&&linkedRecruiter(words[before],cast)){
    const person=words[before].replace(/(?:이랑|하고|랑|와|과)$/u,'');
    before=recruitingPersonStart(words,before,person,cast)-1;
   }
   // 앞 절·주어를 만나면 멈춘다. ‘방을 … 나와’의 출발점은 시설 이름 목록에 없어도 드러난다.
   for(;before>=0;before--){
    const word=words[before];
    if(targetQuantity.test(word))break; // '20명을 하린과 나와 수빈이가 모집한다'의 인원은 장소가 아니다.
    if(/에서(?:는|도|만)?$/u.test(word)||/[을를]$/u.test(word)&&!participantNoun.test(word))return false;
    if(rowSpeaker(word)||recruitmentAdnominal(word)||consultsMaterial.test(word)||/(?:대로|따라|뒤|후|해서|하고|려고|지만|므로)$/u.test(word))break;
   }
   return true;
  }
  if(!linkedRecruiter(words[i],cast))break;
  if(i&&/^(?:씨|님)(?:와|과|하고|랑|이랑)$/u.test(words[i])&&!recruitmentAdnominal(words[i-1]))i--;
  else i=recruitingPersonStart(words,i,words[i].replace(/(?:이랑|하고|랑|와|과)$/u,''),cast);
 }
 return false;
}
// 주어가 행 이름이나 수량의 앞·뒤 어느 곳에 와도 같은 모집 술어에 속한다.
function otherRecruitmentSubject(frame,column,pairs,topicAt){
 const words=recruiterWords(frame);
 for(let i=words.length-1;i>=0;i--){
  const word=words[i];
  if(rowSpeaker(word))return false;
  if(/므로$/u.test(word))break; // ‘신청자가 많으므로’는 모집의 이유를 말한 절이다.
  if(/^\d/u.test(word)||recruitmentAdjunct.test(word)||clubNameAt(words,i))continue;
  if(anotherClaimActor(word)||memberRecruitmentTopic(words,i,column,pairs,i===topicAt)){
   const name=word.replace(/(?:께서(?:는|도)?|[은는이가])$/u,'');
   if(speakerInRecruitingGroup(words,i,name,column.recruiterNames))return false;
   // ‘저희 요가 동아리가’의 소유자는 같은 동아리 이름 전체에서 찾는다.
   return !applicationTeam.test(name)||!speakerRunsOrBelongsToTeam(words,i,name,column);
  }
  const period=recruitmentPeriod.exec(words.slice(Math.max(0,i-3),i+1).join(' '));
  if(period){i-=period[0].trim().split(/\s+/u).length-1;continue;}
  // '지수가 지원금 신청서에 … 모집하기로 했다'의 문서명과 조사는 모집 주어를 바꾸지 않는다.
  const location=word.match(/^(.+?)(?:에서|에)(?:는|도|만)?$/u)?.[1];
  if(location){
   const forms=documentNames(column);
   const start=forms.reduce((first,form)=>{
    const parts=form.split(' '),from=i-parts.length+1;
    return from>=0&&parts.at(-1)===location&&parts.slice(0,-1).every((part,k)=>part===words[from+k])?Math.min(first,from):first;
   },i+1);
   if(start<=i){
    // '지수가 낼 신청서에'만으로는 화자가 결정했다고 확정할 수 없다. 뒤에서 '제가'를 밝히면 먼저 읽힌다.
    i=start;
    const modifier=words[i-1];
    // '선생님이 보실/읽으실 신청서'에서는 높임 -(으)시- 앞의 어간이 문서의 관형절에 속한다.
    const polite=modifier?.match(/^(.+?)(?:으)?[실신]$/u)?.[1];
    if(recruitmentAdnominal(modifier)||polite&&(recruitingPredicates.has(polite)||/(?:하|되)$/u.test(polite))){
     i--;
     const inner=i-1;
     if(inner>0&&rowActor(words[inner])){
      const subjectStart=recruitingPersonStart(words,inner,words[inner].replace(/(?:께서|[은는이가])$/u,''),column.recruiterNames);
      if(subjectStart>0&&rowActor(words[subjectStart-1]))i=subjectStart;
     }
    }
    continue;
   }
   if(clubFacility(location)&&i>=2&&rowActor(words[i-2])&&recruitmentAdnominal(words[i-1])){
    i-=2;continue; // '제가 일하는 카페에서'의 제가만 장소 수식에 속한다.
   }
   if(eventNoun(location,column.subjectEvents)||physicalSite.test(location))continue;
  }
  if(participantNoun.test(word)&&/^(?:참가|참석|참여)(?:할|하는|하려는)$/u.test(words[i-1])){
   i--;continue; // '시식 행사에 참여할 사람을'은 모집 대상이다.
  }
  if(consultsMaterial.test(word)&&/(?:해|해서|하여|하여서)$/u.test(word)&&/[을를]$/u.test(words[i-1]??'')){
   i--;continue; // '표를 참고해'에서 참고한 자료는 목적어이고 같은 절의 모집 주어는 남는다.
  }
  if(opinionAdverb.test(word))continue;
  const name=word.replace(/(?:의|에서(?:는|만|도)?|[을를])$/u,'');
  if(ownsTableEntry(word)||eventGroup(name)||eventNoun(name,column.subjectEvents)||recruitmentVenue(name)||
   /(?:의|에서(?:는|만|도)?|[을를])$/u.test(word))continue;
  break; // ‘지수가 추천한 행사’의 지수는 추천한 사람이다.
 }
 return false;
}
function anotherPersonsRecruitment(line,rows,column,pairs){
 if(!column.answerDocument||!rows.length||!line.includes('모집'))return false;
 const outside=new Set();
 let start=0;
 for(const verb of line.matchAll(/(?<![가-힣])모집[가-힣]+/gu)){
  const ending=verb[0].slice(2),end=verb.index+verb[0].length;
  const sentence=line.slice(end).split(speechBoundary,1)[0];
  if(!statedEnding.test(ending)&&!(ending==='하기로'&&currentTableDecision.test('기로'+sentence)))continue;
  const frame=line.slice(start,verb.index).split(speechBoundary).at(-1);
  start=end;
  const offset=verb.index-frame.length,targets=rows.filter(row=>row.at>=offset&&row.end<=verb.index);
  if(!targets.length)continue;
  const text=applyEvidence(frame,targets.map(row=>({at:row.at-offset,end:row.end-offset,text:' '})));
  // 표의 행 바로 앞에 남은 화제만 판별한다. 그 뒤에 붙은 ‘이번 학기에’는 시점이고,
  // ‘신청서를 읽은 뒤’, ‘시식회에 참여하는 학생들을’의 읽은/참여하는은 앞 구절의 용언이다.
  const lead=frame.slice(0,targets[0].at-offset).trimStart().replace(/[\s,，]+$/u,'');
  const beforeRow=lead.replace(recruitmentPeriod,'').replace(/[\s,，]+$/u,'');
  const topicAt=beforeRow?beforeRow.split(/[\s,，]+/u).length-1:-1;
  const other=otherRecruitmentSubject(text,column,pairs,topicAt);
  for(const row of targets)if(other)outside.add(row.index);else outside.delete(row.index);
 }
 return outside.size>0;
}
function columnEvidence(spec,line,actions,goals,isTableMetric,models){
 const column=spec.pairColumn,pairs=spec.orderedPairs;
 if(!column||!validPairColumn(column,pairs))return {line};
 // '저녁 신청자가 … 적은 저녁에는'의 첫 저녁은 비교 주어의 꾸밈말이고, 둘째 저녁이 수량의 행이다.
 const edits=[],negationEdits=[],rows=rowAnchors(pairs,line).filter((row,i,all)=>{
  const next=all[i+1];
  const modifier=next&&next.index===row.index&&line.slice(row.end,next.at).match(nextRowLead)?.groups?.subject;
  if(modifier)edits.push({at:row.at,end:row.end,text:' '});
  return !modifier;
 });
 const reports=[];
 const states=[...line.matchAll(undecidedCount),...line.matchAll(unsettledObject)].flatMap(m=>{
  const before=line.slice(0,m.index),after=line.slice(m.index+m[0].length);
  const row=rows.findLast(anchor=>anchor.end<=m.index);
  const namedRow=row&&/^\s*(?:의\s*)?$/u.test(before.slice(row.end));
  const standalone=m.groups.active?after.match(pendingContinuation):
   after.match(/^(?:입니다|이에요|예요|이다)(?=\s*["”’」]?\s*(?:[.!…]|$))/u);
  if(m.groups.active&&(!standalone||!/^\s*(?:[.!…]|$)/u.test(after.slice(standalone[0].length))))return [];
  const state={at:m.index};
  if(namedRow&&standalone){
   const prefix=before.slice(0,row.at),lead=prefix.split(speechBoundary).at(-1).trim();
   const possessive=lead.match(/(?:^|\s)(\S+)$/u);
   const ownRow=possessive&&ownsTableEntry(possessive[1]);
   const frame=ownRow?lead.slice(0,possessive.index).trim():lead;
   const source=rowStatementSource(frame,ownRow,column);
   if(source?.reportedAt!==undefined){
    reports.push({at:prefix.lastIndexOf(lead)+source.reportedAt,end:m.index+m[0].length+standalone[0].length,text:' '});
    return [];
   }
   if(outsideRow(frame))return [];
   if(!m.groups.qualified&&!ownRow&&!source?.direct&&!parallelRow.test(lead)&&!choices(currentNames(column.target)).some(name=>
    ['','의','에','에는','은','는'].some(particle=>lead===name+particle)))return [];
   state.withdrawal={at:row.at,end:m.index+m[0].length+standalone[0].length,text:' '};
  }else if(!m.groups.qualified)return [];
  const present=!/^이었/.test(after)&&!pastFrame.test(before)&&!/(?:당시|한때)/.test(m[0]);
  const denial=after.match(/^\s*(?:상태)?[이가은는]?\s*(?:아닌|아닙니다|아니(?:라|고|지만|다|에요|었(?:습니다|어요|다)))(?=[\s,.!?]|$)/u);
  if(denial){
   if(/(?:아니라|아니고|아니지만)$/.test(denial[0])&&uncertainResult.test(after.slice(denial[0].length)))return present?[state]:[];
   negationEdits.push({at:m.index,end:m.index+m[0].length+denial[0].length,text:' '});
   return [];
  }
  return present?[state]:[];
 });
 if(reports.length){
  // 전언의 미정과 그 안의 배경 수치를 함께 제외한 뒤, 남은 직접 답만 한 번 판정한다.
  const direct=columnEvidence(spec,applyEvidence(line,reports),actions,goals,isTableMetric,models);
  return {...direct,uncertain:true};
 }
 for(const ref of line.matchAll(recalledQuantity)){
  const label=ref.groups.label.trim();
  const index=label?pairs.findIndex(([term])=>choices(term).some(name=>label===name||label===name+'의')):null;
  if(index===-1)continue;
  const at=ref.index+ref[0].length,tail=line.slice(at),clause=tail.split(speechBoundary,1)[0].trimEnd();
  if(/^[?？]/u.test(tail.slice(clause.length)))continue;
  // '학교에서 정합니다'는 현재 결정일 수도 있다. 미래 시점 또는 미래 어미를 직접 밝힌 경우만 센다.
  const aspect=clause.match(confirmationTense),when=aspect&&decisionTiming(clause.slice(0,aspect.index));
  const scheduled=aspect?.groups.verb&&(/^(?:내일|모레|나중|추후|차후|다음\s*(?:주말|주|달|학기))(?:에(?:는|야)?|쯤)?$/u.test(when)||
   !when&&/^(?:하겠|할\s)/u.test(aspect.groups.ending));
  const pending=clause.match(pendingContinuation)?.[0];
  // ‘미정이고 신청서를 작성합니다’가 두 서술을 이어도 첫 번째 서술은 모집 수를 직접 유보한다.
  if(scheduled||pending&&(pending===clause||/(?:이고|이며|이지만|인데)$/u.test(pending))){
   // 뒤 절에서 남의 말로 인용한 복문은 모집값을 직접 철회했다는 근거가 아니다.
   const claimSource=pending?recalledClaimSource(clause.slice(pending.length)):'speaker';
   states.push({at,recalled:index,claimSource});
  }
 }
 for(const m of line.matchAll(withdrawnCount)){
  const qualifier=line.slice(0,m.index).split(speechBoundary).at(-1).match(/^(.*?)(?:말한|말씀드린|적[힌은]|(?:적어|써)\s*(?:둔|놓은)|쓴|기록[한된]|기재[한된])\s*(?:[가-힣]+\s+)?$/u);
  const timing=qualifier&&qualifier[1].replace(/(?<![가-힣])(?:(?:제가|저희가|우리가|저는|저희는|직접)\s+)+/gu,m=>' '.repeat(m.length));
  const record=timing&&timing.match(previousRecord);
  if(record){
   // '초안에 적어 둔 인원'의 적다는 수량이 작다는 말이 아니다.
   edits.push({at:m.index-qualifier[0].length+record.index,end:m.index+m[0].length,text:' '});
   continue;
  }
  const earlierWord=timing&&timing.match(/(?:처음|이전)(?:에|엔|에는)?\s*$/u);
  const earlier=Boolean(earlierWord&&!/(?:방금|지금|이(?:번)?\s*답(?:변)?에서)\s*$/u.test(timing.slice(0,earlierWord.index)));
  states.push({at:m.index,end:m.index+m[0].length,reference:m.groups.reference,earlier});
 }
 for(const m of line.matchAll(correctStatement))states.push({at:m.index+m[0].length-1,correctionEnd:m.index+m[0].length});
 // '초안에만'이라고 한 수에는 독립된 확정 근거가 필요하다. '초안과 같다'는 여기에 포함되지 않는다.
 for(const m of line.matchAll(draftEntry)){
  const end=m.index+m[0].length;
  const rest=line.slice(end);
  // 명시적으로 같은 인원을 다시 가리키면 다음 문장에 나온 확정도 같은 수량에 속한다.
  const refer=rest.match(/^(?:입니다|이에요|이다)?[.!?]\s*(?:이|그)\s*(?:인원|숫자|수치|수)(?:(?:으)?로|[을를])\s*/u);
  const contrast=rest.match(/^\s*(?:(?:것[은이]|건|게|[이가])\s*아니라\s*|(?:것[은이]|건|게)\s*(?:아닙니다|아니에요|아니다)(?=[\s.!?]|$))/u),link=refer||contrast;
  const next=(link||/(?:다가|지만|고서)$/.test(m[0]))&&rest.slice(link?.[0].length||0).match(confirmDraft);
  const confirmation=next&&!pastFrame.test(next[1])&&!temporaryDecision.test(next[1])&&
   !rows.some(row=>row.at>=end&&row.at<end+(link?.[0].length||0)+next[0].length)&&next;
  const past=pastFrame.test(line.slice(0,m.index));
  const correction=contrast&&rest.slice(contrast[0].length).match(/^(?:(?:제가|저희가|우리가)\s+)?(?:(?:잘못|틀리게)\s*(?:말한|적은|쓴|기록한)|잘못된|틀린)\s*(?:수치|숫자|인원|수)(?:입니다|이에요|이다)(?=[\s.!?]|$)/u);
  const unspecified=Boolean(contrast&&/아니라/.test(contrast[0])&&!confirmation&&!correction);
  states.push({at:m.index,end:end+(link?.[0].length||0)+(confirmation?.[0]?.length||correction?.[0]?.length||0),amount:m[1],past,
   denied:Boolean(contrast&&!confirmation&&!correction&&!unspecified),unspecified,confirmed:Boolean(confirmation)});
 }
 states.sort((a,b)=>a.at-b.at);
 const period=column.target.match(/^이번\s+(.+)$/)?.[1];
 const transitions=tableTransitions(column,pairs,rows,line);
 const selected=columnScope(column,line,period?['다음 '+period]:[],transitions),scope=selected?.allows;
 // 별도 동아리나 지난 학기의 초안에 적힌 수도 모집 수량에서 제외하되, 현재 행을 철회하지 않는다.
 const unresolved=states.filter(s=>(!scope||scope(s.at))&&
  !externalTopic(line.slice(0,s.at).replace(/(?:^|\s)(?:사실(?:은)?|아니)[\s,，]*$/u,'')));
 const sections=[];
 let cursor=0,otherRowQuestion=false;
 // 첫 행보다 앞에 나온 전체 모집 인원도 뒤에 이어지는 명시적 분해로 확인한다.
 for(let i=-1;i<rows.length;i++){
  const anchor=rows[i],start=anchor?.end||0,tail=line.slice(start,rows[i+1]?.at);
  const pair=anchor&&pairs[anchor.index],allowed=pair&&choices(pair[1]).map(numberText);
  if(comparisonTail.test(tail)||allowed&&!allowed.every(value=>simpleQuantity.test(value)))continue;
  const next=rows[i+1],rowStates=[];
  while(cursor<unresolved.length&&unresolved[cursor].at<start+tail.length){
   if(unresolved[cursor].at>=start)rowStates.push(unresolved[cursor]);
   cursor++;
  }
  const {claims,plans}=targetObjects(spec,actions,tail,start,next&&line.slice(next.end,rows[i+2]?.at),line.slice(0,start),unresolved[0]?.at,goals);
  if(anchor){
   // 앞에서 미정이라고 한 행만 뒤의 실제 결정으로 복구한다. 지난 열이나 별개 행사·인용은 확정 근거가 아니다.
   const earlierWithdrawal=unresolved.some(s=>s.withdrawal&&s.at<anchor.at);
   if(earlierWithdrawal){
    const prefix=line.slice(0,anchor.at);
    if(outsideRow(prefix)){
     for(const claim of claims)claim.outside=true;
    }else if(!claims.length){
     // 등재 변형이 지난 학기에서 이번 학기로의 변화까지 담아 그 행 전체를 확정하는 경우다.
     const utterance=line.slice(anchor.at).split(speechBoundary,1)[0];
     const end=anchor.at+utterance.length;
     if((!next||next.at>=end)&&!/[?？]/u.test(line[end]??'')&&
      models.some(model=>model.split(speechBoundary).some(part=>part.trim()===utterance.trim()))){
      const value=allowed.find(amount=>termHits(amount,utterance).some(hit=>!scope||scope(anchor.at+hit.at)));
      if(value)rowStates.push({at:end,authoredAmount:value});
     }
    }
   }
   anchor.claims=claims;
   // '저녁에는 아직 정하지 못했습니다'는 저녁 행의 미정 진술이다. 같은 행의 다음 확정이 이를 갱신한다.
   const topic=tail.match(rowPendingLead);
   const candidate=topic?.groups.candidateVerb;
   // '뽑을지+만'은 아직 열린 선택이다. 평서 대조 '뽑지만'에는 관형형 받침 ㄹ이 없다.
   const openChoice=!candidate||((!topic.groups.choiceParticle&&!topic.groups.questionForm||JONG[(candidate.charCodeAt(candidate.length-2)-0xac00)%28]==='ㄹ')&&
    columnAction(actions,topic.groups.choice,candidate.replace(/을지$/u,'을')));
   const pending=topic&&openChoice&&tail.slice(topic[0].length).match(pendingContinuation);
   const priorAssertion=sections.at(-1)?.claims.at(-1)?.assertionEnd||0;
   const explicitUnit=topic?.groups.choice?.match(simpleQuantity)?.[2];
   const countChoice=explicitUnit&&allowed.some(value=>value.match(simpleQuantity)?.[2]===explicitUnit);
   if(pending&&(!scope||scope(start))){
    const at=start+topic[0].length;
    if(rowDecisionIsQuantity(line.slice(priorAssertion,anchor.at),pairs,pending[0],countChoice&&explicitUnit,isTableMetric,tail.slice(topic[0].length+pending[0].length))){
     rowStates.push({at,rowPending:true});
     negationEdits.push({at,end:at+pending[0].length,text:' '});
     if(topic.groups.choice)edits.push({at:start+topic[0].indexOf(topic.groups.choice),end:at+pending[0].length,text:' '});
    }else if(topic.groups.choice){
     // 별도로 정하는 담당자 수는 모집 표의 시간·인원 짝을 추가하지 않는다.
     edits.push({at:anchor.at,end:at,text:' '});
     otherRowQuestion=true;
    }
   }
   const link=sections.at(-1)?.claims.find(c=>c.nextCorrectionRow===anchor.at&&c.nextComparison?.period);
   if(link&&claims.length){
    const subject=link.nextComparison.subject;
    const label=choices(pair[0]).find(word=>subject.startsWith(word));
    const head=label?subject.slice(label.length).trimStart():subject;
    // 명세가 지표를 지정한 표에서는 같은 지표에 대한 비교만 모집 인원 노트의 근거가 된다.
    if(isTableMetric(head))claims[0].rowComparison=link.nextComparison;
   }
   for(const claim of claims)if(claim.underReview&&!claim.previous&&(!scope||scope(claim.valueAt)))rowStates.push({at:claim.assertionEnd,entireDecision:claim.entireDecision});
  }
  sections.push({anchor,pair,allowed,claims,plans,rowStates});
 }
 const resolution=resolveCountStates(sections,pairs,line,scope);
 if(resolution.missing)return {line,missing:resolution.missing};
 for(const {anchor,pair,allowed,claims,plans,rowStates} of sections){
  // 여기까지 왔으면 철회 뒤에 같은 행을 확정했다. 지워진 첫 저녁을 답의 첫 번째 행으로 세지 않는다.
  for(const state of rowStates)if(state.withdrawal)edits.push(state.withdrawal);
  if(anchor)for(const plan of plans){
   const result=planEvidence(column,anchor.index,line,plan);
   if(result.wrong)return {line,missing:pairLabel(pair)};
   if(result.edit)edits.push(result.edit);
  }
  for(const claim of claims){
   negationEdits.push(...claim.adjuncts);
   if(claim.repeatedDecision)edits.push(claim.repeatedDecision);
   if(claim.previous&&anchor){
    if(typeof claim.previous==='object'&&claim.amount!==numberText(claim.previous.values[anchor.index]))return {line,missing:pairLabel(pair)};
    edits.push({at:claim.start,end:claim.end,text:' '});
    continue;
   }
   if(claim.conditional){
    // 조건절은 실제 모집의 진술이 아니다. 다른 열의 값과 같다고 명시한 경우에는 그 열로 검산한다.
    const rest=line.slice(claim.end);
    const base=anchor&&column.others.find(o=>typeof o==='object'&&termHits(o.name,rest).some(h=>
     /^[\s,，]*$/.test(rest.slice(0,h.at))&&/^[과와]\s*같은\s*(?:수|인원|규모)/.test(rest.slice(h.end))));
    if(base&&claim.amount!==numberText(base.values[anchor.index]))return {line,missing:pairLabel(pair)};
    edits.push({at:claim.start,end:claim.conditionEnd,text:' ',negated:true});
    continue;
   }
   const source=selected?.sourceAt(claim.valueAt);
   if(source&&source!==column.target){
    // '지난 학기 아침 모집 인원은 25명입니다'는 그 행의 과거 셀에 귀속한다.
    if(anchor&&claim.amount&&typeof source==='object'){
     if(claim.amount!==numberText(source.values[anchor.index]))return {line,missing:pairLabel(pair)};
     edits.push({at:claim.start,end:claim.end,text:' '});
    }
    continue;
   }
   if(claim.withdrawn){
    // 실제 정정은 수만 바꾼다. 다른 행과 공유하는 모집 동사와 두 행을 말한 순서는 남긴다.
    const final=claim.replacedBy;
    if(final&&!final.withdrawn)edits.push({at:claim.valueAt,end:claim.valueAt+claim.amount.length,text:final.amount});
    else edits.push({at:claim.start,end:claim.end,text:' '});
    continue;
   }
   if(anchor&&(contradictsColumn(column,anchor.index,claim.amount,claim.comparison)||
    contradictsColumn(column,anchor.index,claim.amount,claim.rowComparison)))return {line,missing:pairLabel(pair)};
   const total=claim.total?(listedTotal(pairs,line.slice(claim.end),claim.amount)??
    precedingTotal(pairs,column,line.slice(0,claim.start),claim.amount)):null;
   if(total===false||total===null&&allowed&&claim.amount&&!allowed.includes(claim.amount))return {line,missing:pairLabel(pair||pairs[0])};
   if(claim.resultCase&&allowed?.includes(claim.amount)){
    const at=claim.valueAt+claim.amount.length;
    edits.push({at,end:at+claim.resultCase.length,text:''});
   }
   if(claim.reasserted&&claim.start>anchor.end){
    // 미정이던 수를 다음 절에서 확정하면 그 진술에서 같은 행을 다시 읽는다.
    edits.push({at:claim.start,end:claim.start,text:' '+choices(pair[0])[0]+' '});
   }
   // 초안을 별도 문장으로 철회한 뒤 밝힌 실제 값에도 같은 행 이름을 이어 준다.
   if(pair&&claim.amount&&!total&&plans.some(p=>p.draft&&p.end<claim.start&&speechBoundary.test(line.slice(p.end,claim.start)))){
    edits.push({at:claim.start,end:claim.start,text:' '+choices(pair[0])[0]+' '});
   }
   if(claim.difference&&anchor&&claim.amount&&column.others.length===1&&column.others[0].values){
    const from=numberText(column.others[0].values[anchor.index]).match(simpleQuantity);
    const to=claim.amount.match(simpleQuantity),delta=claim.difference.delta.match(simpleQuantity);
    const sign=/^(?:늘|증가)/.test(claim.difference.verb)?1:-1;
    if(from[2]!==to[2]||delta[2]!==to[2]||Math.abs(Number(to[1])-Number(from[1])-sign*Number(delta[1]))>1e-8)return {line,missing:pairLabel(pair)};
    edits.push({at:claim.difference.at,end:claim.difference.end,text:''});
   }
   if(total===true)edits.push({at:claim.start,end:claim.end,text:''});
   else{
    if(claim.excluded)edits.push(claim.excluded);
    if(claim.only!==null&&allowed?.includes(claim.amount))edits.push({at:claim.only,end:claim.only+1,text:''});
   }
  }
 }
 for(const state of states)if(state.end)edits.push({at:state.at,end:state.end,text:state.text||' ',negated:state.denied});
 for(const {label,change,lastRow,a,b,after,reached} of transitions){
   if(edits.some(edit=>edit.at<=label.at&&edit.end>=label.end))continue;
   if(edits.some(edit=>edit.at<label.end+change[0].length&&edit.end>label.end))continue;
   const {source,pastSubject,delta,direction,total}=change.groups,row=lastRow.index;
   const distance=Number(b[1])-Number(a[1]);
   const switchedRow=pastSubject&&pairs.some(([name],i)=>i!==row&&termHits(name,pastSubject).length);
   const wrongDirection=[direction,reached?.[1]].some(word=>word&&Math.sign(distance)!==(/^(?:늘|증가)/.test(word)?1:-1));
   const amount=delta?.match(simpleQuantity);
   const wrongDelta=delta&&(!amount||amount[2]!==a[2]||Math.abs(Math.abs(distance)-Number(amount[1]))>1e-8);
   // '40명이 늘었다'와 '40명으로 늘었다'는 증가 폭과 도착 수량으로 구분한다.
   if(switchedRow||(!reached&&changeAfterNumber.test(after))||wrongDirection||wrongDelta){
    // '아침 시식에는'도 원고의 시식을 가리킨다. 새 주어가 끼면 자료의 증가분인지 단정하지 않는다.
    const topic=line.slice(lastRow.end,label.at);
    const noun=topic.match(/^\s+([가-힣 ]+?)(?:에는|엔|에|은|는|이|가)\s*$/)?.[1];
    const namesRow=/^\s*(?:에는|엔|에|은|는|이|가)?\s*$/.test(topic)||
     noun&&[spec.line,...(spec.variants||[])].some(model=>termHits(noun,model).length);
    if(namesRow)return {line,missing:pairLabel(pairs[row])};
    continue;
   }
   if(reached){
    const offset=label.end+change[0].length;
    for(const claim of lastRow.claims||[]){
     if(!claim.reference||claim.at<offset||termHits(column.others.map(columnName),line.slice(offset,claim.at)).length)continue;
     edits.push({at:claim.at,end:claim.at+claim.reference.length,text:total});
    }
   }
   const start=source?' '+source+'에서 ':'보다 ';
   // 이미 표로 검산한 증감은 다른 행의 반의어와 다시 대조하지 않는다.
   const end=label.end+change[0].length+(reached?.[2]?reached[0].length:0);
   // 받아쓰기에서 생략된 마침표는 검산한 변화 문장의 종결 어미 자리에서 보존한다.
   const stop=reached?.[2]&&/(?:습니다|어요|다)$/.test(reached[2])&&!/^[.!?]/.test(after.slice(reached[0].length))?'.':'';
   edits.push({at:label.end,end,text:start+column.target+' '+total+stop});
 }
 const otherRecruiter=anotherPersonsRecruitment(line,rows,column,pairs);
 const negationLine=negationEdits.length?applyEvidence(line,[...edits,...negationEdits]):undefined;
 line=applyEvidence(line,edits);
 return {line,uncertain:resolution.uncertain||otherRowQuestion||otherRecruiter,negationLine:negationLine??(edits.some(edit=>edit.negated)?line:undefined)};
}
const differenceStatement=new RegExp('(?<![\\p{L}\\p{N}.])(\\d+(?:\\.\\d+)?)('+counters+')'+
 '(?:이|가|이나|나|만큼)?\\s*(?:더\\s*)?(많|적|늘|줄|증가|감소)[가-힣]*(?:[.!?])?$', 'u');
const comparisonParticles=new Set(['보다','에서','에서는','에는','에','은','는','이','가','엔','비해','비하여','비하면']);
function columnMetricMatcher(column){
 if(!Array.isArray(column?.subjects))return head=>participantCount.test(head.replace(/\s/g,''));
 const events=(Array.isArray(column.subjectEvents)?column.subjectEvents:[]).filter(s=>typeof s==='string').map(s=>s.trim().replace(/\s+/g,' ')).sort((a,b)=>b.length-a.length);
 function metricKey(text){
  let key=text.trim().replace(/\s+/g,' ').replace(/^(?:전체|실제)\s*/u,'');
  const event=events.find(name=>key.startsWith(name));
  // ‘시식회의 신청자’는 시식회의 인원이고 ‘시식 회의 신청자’는 별도 회의의 인원이다.
  if(event)key=key.slice(event.length).replace(/^(?:의|\s+의(?=\s))/u,'').trimStart().replace(/^(?:전체|실제)\s*/u,'');
  return key.replace(/\s/g,'');
 }
 const names=new Set(column.subjects.filter(s=>typeof s==='string').map(metricKey));
 return head=>{
  const key=metricKey(head);
  return names.has(key)||key.endsWith('수')&&names.has(key.slice(0,-1));
 };
}
const priorRowDescription=new RegExp('^(?:에(?:는|도)?|엔)?\\s*('+measuredQuantity+')(?:이었던|였던)\\s+','u');
function withoutKnownPriorCount(spec,line){
 const column=spec.pairColumn,pairs=spec.orderedPairs;
 if(!/(?:이었던|였던)\s/u.test(line)||!validPairColumn(column,pairs))return line;
 const rows=rowAnchors(pairs,line),edits=[];
 for(const prior of column.others){
  if(typeof prior==='string')continue;
  for(const period of termHits(prior.name,line)){
   const value=priorRowDescription.exec(line.slice(period.end));
   if(!value)continue;
   const end=period.end+value[0].length,row=rows.find(row=>row.at===end);
   // '지난 학기에 25명이었던 아침'의 수가 실제 지난 학기 아침 칸과 같을 때만 현재 답에서 떼어 낸다.
   if(row&&value[1]===numberText(prior.values[row.index]))edits.push({at:period.at,end,text:' '});
  }
 }
 return edits.length?applyEvidence(line,edits):line;
}
function tableReader(spec,models){
 const actions=spec.pairColumn&&modelActions(models),goals=spec.pairColumn&&modelGoals(spec,models);
 const isTableMetric=columnMetricMatcher(spec.pairColumn);
 return (heard,references=models)=>{
  const source=spec.pairColumn?quotedTableText(withoutKnownPriorCount(spec,heard),spec):{line:heard};
  let column=columnEvidence(spec,source.line,actions,goals,isTableMetric,models);
  if(column.missing)return column;
  // 출처가 모호해 그 말까지 제외하면 행이 비는 경우, 학습자가 말한 값으로도 대조한다.
  // 생략했을 때의 첫 빈 행보다 그 값에서 실제로 틀린 행을 먼저 물어본다.
  if(source.possible&&pairProblem(spec.orderedPairs,column.line,references,spec.pairColumn)){
   column=columnEvidence(spec,source.possible,actions,goals,isTableMetric,models);
   if(column.missing)return column;
  }
  const evidence=numericPostscript(spec.orderedPairs,column.line,references);
  if(column.negationLine)evidence.negationLine=column.negationLine;
  if(column.uncertain||source.quoted)evidence.uncertain=true;
  return evidence;
 };
}
function numericPostscript(pairs,line,models){
 if(!validPairs(pairs)||pairs.length<2)return {line};
 // 받아쓰기에서는 문장 부호가 빠진다. 확실한 문장 종결 뒤에 같은 두 기준이 다시 나오는지도 본다.
 const end=line.match(/^([\s\S]*(?:[.!?…]|니다|니까|[가-힣][요죠]|[왔했됐았었였이]다))\s+([^\n]+)$/);
 if(!end)return {line};
 const [,body,last]=end,amount=last.match(differenceStatement);
 if(!amount)return {line};
 const lead=last.slice(0,amount.index);
 const mentions=pairs.flatMap(([label],i)=>termHits(label,lead).map(hit=>({...hit,i,base:comparisonTail.test(lead.slice(hit.end))})));
 let rest=lead;
 for(const hit of [...mentions].sort((a,b)=>b.at-a.at))rest=rest.slice(0,hit.at)+' '+rest.slice(hit.end);
 // 다른 사실이나 부정이 함께 있는 문장을 계산한 한 문장으로 축약하지 않는다.
 const subjects=rest.trim().split(/\s+/).filter(word=>word&&!comparisonParticles.has(word));
 if(subjects.length){
  // '신청자가 20명 더 적다'에서 원고에 나온 주어 하나만 다시 말할 수 있다.
  if(subjects.length!==1||!/^.+[이가]$/.test(subjects[0])||
   !models.some(model=>model.split(/[\s.,!?]+/).includes(subjects[0])))return {line};
 }
 const bases=mentions.filter(m=>m.base);
 if(bases.length!==1)return {line};
 const base=bases[0].i,targets=mentions.filter(m=>!m.base);
 // 기준만 말했을 때는 두 수량 중 나머지 하나로 대상을 확정할 수 있다.
 const target=targets.length===1?targets[0].i:(!targets.length&&pairs.length===2?1-base:null);
 if(target===null||!pairParts(pairs,body).parts)return {line};
 const quantities=[base,target].map(i=>choices(pairs[i][1]).map(numberText).map(s=>s.match(simpleQuantity)));
 if(quantities.some(options=>!options.length||options.some(q=>!q||q[2]!==amount[2]||q[1]!==options[0][1])))return {line};
 const [from,to]=quantities.map(options=>Number(options[0][1]));
 const sign=/^(?:적|줄|감소)$/.test(amount[3])?-1:1;
 const correct=Math.abs((to-from)-sign*Number(amount[1]))<1e-8;
 return {line:body,missing:correct?null:pairLabel(pairs[target])};
}

// ── 부르는 말(2026-12-08, WORLD 그룹 합류 설계 docs/WORLD_그룹합류_설계_20261207.md 5절 판정기 줄 · 7절 「부르는 말 판정」) ──
// 위의 열쇠말 길은 말이 받아 적은 답 어디에 들어 있기만 하면 말한 것으로 본다(findIn). 그래서 「선배」 자리의 「대선배님」, 「형」 자리의
// 「형광펜」도 붙는다. 부르는 말은 열쇠말에 넣지 않고 이 검사가 따로 본다. 열쇠말 · 통째 닮음 · 끝맺음 · nextTake 길은 그대로다.
// · 멤버 한 사람에게 하는 학생 줄은 원문 명세 안에 부르는 말 표를 둔다(대본 원문이라 검수 지문에 든다 — 한 칸이나 규칙판을 바꾸면 다시 검수).
//     부르는말: {규칙판:'call-rules-1', 아이돌|배우: {rivet|noctin: {언니|형|선배: {calls:[받는 말], wrongCalls:[받지 않는 말]}}}}
//   칸은 문마다 넷(언니와 rivet, 형과 noctin, 선배와 rivet, 선배와 noctin)이고, 두 칸에 없는 호칭은 어느 쪽도 아니다.
//   받는 말이 있는 줄의 모범 대사와 허용 변형은 호칭을 글자로 적지 않고 맨 앞에 호칭 자리 하나({호칭}, 바로 뒤에 쉼표, 조사 없음)를 둔다.
//   받는 말이 없는 칸(막내)의 줄에는 호칭 자리가 없다.
// · 칸 펼치기(expandCallCell)가 학생의 문 · addr · team과 상대 이름으로 그 칸을 편다. 표가 있는 명세를 펼치지 않고 judgeLine에 넣으면
//   판정하지 않고 던진다(표를 모르는 쪽이 표를 건너뛰고 틀린 호칭을 붙이지 않게).
// · 부르는 말 검사(callCheck)는 숫자 읽기 · 자모 바꾸기 전의 받아 적은 글을 띄어쓰기와 문장 부호로 나눈 어절로 본다. 어절이 호칭 그대로이거나,
//   호칭 뒤에 조사 하나만 붙었거나, 그 상대의 이름 바로 뒤에 호칭이 붙은 꼴(카린언니, 뒤에 조사 하나까지)이면 그 호칭을 부른 것으로 센다.
//   받지 않는 말을 하나라도 불렀으면 call-wrong, 그렇지 않은데 받는 말이 있고 하나도 부르지 않았으면 call-unheard 노트를 통째 닮음과
//   다른 노트보다 먼저 준다. call-unheard는 받아 적기가 호칭을 놓친 답도 받는다(짧은 열쇠말을 단정하지 않는 규칙의 예외 — 배울 것이 호칭이라서).
// · 두 칸(calls · wrongCalls)도 표도 없는 명세는 이 검사를 건너뛰어 판정이 그대로다. 그래서 DRAMA_JUDGE_VERSION을 올리지 않는다(1화 검수 지문 그대로).
//   어절 나누기 · 조사 목록 · 이름이 붙은 꼴 · 노트 차례를 바꾸면 CALL_RULES의 이름을 바꾼다. 옛 이름을 적은 표는 checkSpec이 문제로 낸다.
export const CALL_RULES='call-rules-1';
/** 여섯 호칭(설계 3-5 원칙 표). 표의 칸에는 이 가운데서만 고른다. */
export const CALL_WORDS=Object.freeze(['언니','형','누나','오빠','선배','선배님']);
// 호칭 뒤에 이 가운데 하나만 붙으면 그 호칭을 부른 것으로 센다(「언니한테는」처럼 둘이 붙거나 「언니들 · 형이야」처럼 다른 말이 붙으면 세지 않는다).
const CALL_PARTICLES=Object.freeze(['아','야','이','가','은','는','을','를','도','께','께서','한테','에게','랑','이랑','하고','요']);
const CALL_SLOT='{호칭}';
// 학생의 문(door 값)과 표의 문 키.
const CALL_DOORS=Object.freeze({idol:'아이돌',actor:'배우'});
// addr와 team의 짝(설계 3-2): 언니는 늘 리벳, 형은 늘 녹틴, 선배만 두 팀에 있다. id는 talk 은행 칸 항목 id에 쓰는 로마자다.
const CALL_PAIRS=Object.freeze([
 Object.freeze({addr:'언니',team:'rivet',id:'eonni'}),Object.freeze({addr:'형',team:'noctin',id:'hyeong'}),
 Object.freeze({addr:'선배',team:'rivet',id:'seonbae'}),Object.freeze({addr:'선배',team:'noctin',id:'seonbae'})
]);
/** 부르는 말 표의 칸 여덟(문 둘과 addr · team 짝 넷). talk 은행 빌더가 이 차례로 펼친다. */
export const CALL_CELLS=Object.freeze(Object.keys(CALL_DOORS).flatMap(door=>CALL_PAIRS.map(({addr,team})=>Object.freeze({door,addr,team}))));
const CALL_TABLE_ERROR='부르는말 표가 있는 명세는 칸 펼치기(expandCallCell)로 학생 칸을 펼친 뒤에 판정한다';
const hasCallTable=spec=>spec?.부르는말!=null;
const callPair=(addr,team)=>CALL_PAIRS.find(pair=>pair.addr===addr&&pair.team===team)||null;
const callList=value=>Array.isArray(value)?value.filter(word=>typeof word==='string'&&word):[];
// 표의 칸 하나는 calls와 wrongCalls 목록을 둘 다 가진 객체다(빈 목록은 된다).
const CALL_CELL_LISTS='calls와 wrongCalls 목록이 둘 다 있어야 함';
const callCellListed=cell=>cell!==null&&typeof cell==='object'&&!Array.isArray(cell)&&Array.isArray(cell.calls)&&Array.isArray(cell.wrongCalls);
/** talk 은행에서 부르는 말 표가 있는 줄의 칸 항목 id: 줄 id 뒤에 「:문.addr.team」(addr는 로마자 eonni · hyeong · seonbae). 예 s1e05-r2:idol.eonni.rivet. */
export function callCellId(lineId,{door,addr,team}={}){
 const pair=callPair(addr,team);
 if(!Object.hasOwn(CALL_DOORS,door)||!pair)throw new TypeError(`부르는말 표에 없는 칸: ${door} ${team} ${addr}`);
 return `${lineId}:${door}.${pair.id}.${team}`;
}
/**
 * 칸 펼치기 — 원문 명세(drama-spec-review-unit.mjs dramaSpecOf가 낸 꼴)를 학생의 칸으로 편다. 셈하지 않는다.
 * door: 'idol'|'actor', addr: '언니'|'형'|'선배', team: 'rivet'|'noctin', name: 그 상대의 이름(부르는 쪽이 명세의 상대로 인물표에서 찾아 넘긴다.
 * 원문에 없는 값이라 검수 지문에 들지 않는다). 그 칸의 calls · wrongCalls를 넣고, 상대 이름을 names와 callName에 넣고, line과 variants의
 * {호칭}을 calls의 첫 호칭으로 채우고, 표는 뺀다. 표가 없는 명세는 그대로 돌려주고, 표에 그 칸이 없으면 던진다.
 */
export function expandCallCell(spec,{door,addr,team,name}={}){
 if(!hasCallTable(spec))return spec;
 const table=spec.부르는말,cell=Object.hasOwn(CALL_DOORS,door)&&callPair(addr,team)?table?.[CALL_DOORS[door]]?.[team]?.[addr]:null;
 if(!cell||typeof cell!=='object')throw new TypeError(`부르는말 표에 없는 칸: ${door} ${team} ${addr}`);
 // 칸의 두 목록은 빈 목록이어도 꼭 적는다. 빠진 목록을 빈 목록으로 채우면 받지 않는 말 검사가 조용히 꺼진다(GPT 검수 GA2).
 if(!callCellListed(cell))throw new TypeError(`${CALL_CELL_LISTS}: ${CALL_DOORS[door]} ${team} ${addr}`);
 const calls=[...cell.calls],wrongCalls=[...cell.wrongCalls];
 const fill=value=>typeof value==='string'&&calls.length?value.split(CALL_SLOT).join(calls[0]):value;
 const {부르는말:_table,부르는때:_time,...rest}=spec,callee=typeof name==='string'&&name.trim()?name.trim():null;
 return {...rest,line:fill(spec.line),...(Array.isArray(spec.variants)?{variants:spec.variants.map(fill)}:{}),calls,wrongCalls,
  ...(callee?{callName:callee,names:[...new Set([...(Array.isArray(spec.names)?spec.names:[]),callee])]}:{})};
}
// 어절: 띄어쓰기와 문장 부호(글자 · 숫자 밖의 모든 것)로 나눈 덩어리.
const callChunks=value=>String(value??'').normalize('NFC').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// 어절 하나가 부른 호칭(없으면 null). words는 긴 것부터 — 「선배님」은 「선배」 + 「님」이 아니다(님은 조사 목록에 없다).
function calledIn(chunk,words,name){
 const bodies=name&&chunk.length>name.length&&chunk.startsWith(name)?[chunk,chunk.slice(name.length)]:[chunk];
 for(const body of bodies)for(const word of words)
  if(body===word||(body.startsWith(word)&&CALL_PARTICLES.includes(body.slice(word.length))))return word;
 return null;
}
function heardCalls(said,words,name){
 const list=[...new Set(callList(words))].sort((a,b)=>b.length-a.length);
 return list.length?callChunks(said).map(chunk=>calledIn(chunk,list,name)).filter(Boolean):[];
}
/**
 * 부르는 말 검사(CALL_RULES). 명세에 calls도 wrongCalls도 없으면 null이다(판정에 들지 않는다). said는 숫자 읽기 전의 받아 적은 글이다.
 * 돌려주는 것: {heard:[어절 차례로 센 호칭], note:null | {kind:'call-wrong', got:들린 받지 않는 말, want:받는 말의 첫 호칭(없으면 null)}
 * | {kind:'call-unheard', want:받는 말의 첫 호칭}}.
 */
export function callCheck(spec,said){
 if(!Array.isArray(spec?.calls)&&!Array.isArray(spec?.wrongCalls))return null;
 const calls=callList(spec.calls),wrongCalls=callList(spec.wrongCalls);
 const heard=heardCalls(said,[...calls,...wrongCalls],typeof spec.callName==='string'?spec.callName:'');
 const wrong=heard.find(word=>wrongCalls.includes(word));
 if(wrong)return {heard,note:{kind:'call-wrong',got:wrong,want:calls[0]??null}};
 if(calls.length&&!heard.some(word=>calls.includes(word)))return {heard,note:{kind:'call-unheard',want:calls[0]}};
 return {heard,note:null};
}
// 펼친 명세(calls · wrongCalls가 있는 명세)의 부르는 말 점검.
function callFieldProblems(spec){
 const listed=value=>Array.isArray(value)&&value.every(word=>CALL_WORDS.includes(word))&&new Set(value).size===value.length;
 if(!listed(spec.calls)||!listed(spec.wrongCalls))return [`calls와 wrongCalls는 여섯 호칭(${CALL_WORDS.join(', ')}) 가운데서 고른 목록이어야 함`];
 const problems=[],{calls,wrongCalls}=spec,name=typeof spec.callName==='string'?spec.callName:'';
 const both=calls.filter(word=>wrongCalls.includes(word));
 if(both.length)problems.push(`받는 말과 받지 않는 말이 겹침: ${both.join(', ')}`);
 const models=[spec.line,...(Array.isArray(spec.variants)?spec.variants:[])].map(model=>String(model??''));
 if(calls.length&&!callChunks(models[0]).includes(calls[0]))problems.push(`모범 대사에 받는 말의 첫 호칭(${calls[0]})이 한 어절로 없음: ${models[0]}`);
 for(const model of models){
  if(model.includes(CALL_SLOT))problems.push(`호칭 자리(${CALL_SLOT})가 채워지지 않음: ${model}`);
  const wrong=heardCalls(model,calls.length?wrongCalls:CALL_WORDS,name);
  if(wrong.length)problems.push(`${calls.length?'받지 않는 말':'받는 말이 없는 줄에 호칭'}(${wrong[0]})이 모범 대사나 허용 변형에 있음: ${model}`);
 }
 return problems;
}
// 설계 3-5 원칙 표(call-rules-1). 상대와 때마다 네 칸의 받는 말과 받지 않는 말이 모두 정해져 있다. 칸 키는 「addr.team」.
// 표의 한 문은 그 상대가 따를 수 있는 원칙 줄 하나와 칸마다 같아야 한다(받는 말의 첫 호칭이 같고, 두 목록이 같은 호칭 모음).
// 막내 칸의 받지 않는 말에서 한 호칭을 빼면 그 호칭을 붙인 답이 틀린 호칭 노트를 받지 못하므로 문제로 낸다(GPT 검수 GA2).
const CALL_PRINCIPLE=(()=>{
 const cell=(calls,wrongCalls)=>Object.freeze({calls:Object.freeze(calls),wrongCalls:Object.freeze(wrongCalls)});
 const row=(name,cells)=>Object.freeze({name,cells:Object.freeze(cells)});
 const same=make=>Object.fromEntries(CALL_PAIRS.map(({addr,team})=>[`${addr}.${team}`,make()]));
 return Object.freeze({
  senior:row('아이돌 문의 리더, 비주얼, 상대역',{'언니.rivet':cell(['언니'],['형','누나','오빠']),'형.noctin':cell(['형'],['언니','누나','오빠']),
   '선배.rivet':cell(['선배','선배님'],['형','오빠']),'선배.noctin':cell(['선배','선배님'],['언니','누나'])}),
  actorFirst:row('배우 문 리더에게 낸 첫 답',same(()=>cell(['선배님'],['언니','형','누나','오빠','선배']))),
  actorAfter:row('배우 문에서 리더가 편하게 부르라고 한 뒤',{'언니.rivet':cell(['언니'],['형','누나','오빠','선배님']),'형.noctin':cell(['형'],['언니','누나','오빠','선배님']),
   '선배.rivet':cell(['선배'],['형','오빠','선배님']),'선배.noctin':cell(['선배'],['언니','누나','선배님'])}),
  maknae:row('막내(두 문)',same(()=>cell([],[...CALL_WORDS]))),
 });
})();
// 상대와 문마다 표가 따를 원칙 줄 하나. 배우 문의 리더만 때에 따라 갈리고, 때는 대본의 자리(부르는때 — dramaSpecOf)가 정한다.
// 표와 잘 맞는 쪽을 고르지 않는다. 고르면 편하게 부르라고 한 뒤의 줄에 첫 답 표를 둔 것도 통과한다(검수 1209-2 GA6).
const CALL_PRINCIPLE_ROWS=Object.freeze({
 리더:Object.freeze({idol:()=>'senior',actor:spec=>({첫답:'actorFirst',뒤:'actorAfter'})[spec.부르는때]??null}),
 비주얼:Object.freeze({idol:()=>'senior',actor:()=>'actorAfter'}),
 상대역:Object.freeze({idol:()=>'senior',actor:()=>'actorAfter'}),
 막내:Object.freeze({idol:()=>'maknae',actor:()=>'maknae'}),
});
const sameWords=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&a.every(word=>b.includes(word));
const principleCellOk=(cell,want)=>sameWords(cell.calls,want.calls)&&(cell.calls[0]??null)===(want.calls[0]??null)&&sameWords(cell.wrongCalls,want.wrongCalls);
const wordsLabel=list=>list.length?list.join(', '):'없음';
function callPrincipleProblems(spec){
 const rows=typeof spec.상대==='string'&&Object.hasOwn(CALL_PRINCIPLE_ROWS,spec.상대)?CALL_PRINCIPLE_ROWS[spec.상대]:null;
 // 상대가 멤버 자리 키가 아니면 맞출 원칙 줄이 없다(그런 줄에 표를 둔 것은 talk 은행 빌더가 상대 검사로 막는다).
 if(!rows)return [];
 const problems=[];
 for(const door of Object.keys(CALL_DOORS)){
  const label=CALL_DOORS[door],byTeam=spec.부르는말[label];
  const key=rows[door](spec);
  if(!key){problems.push(`부르는말 표가 있는 리더 줄의 때(부르는때: 첫답 또는 뒤)를 몰라 ${label} 문의 원칙을 정하지 못함 — 명세는 dramaSpecOf로 만든다`);continue;}
  const row=CALL_PRINCIPLE[key];
  for(const {addr,team} of CALL_PAIRS){
   const want=row.cells[`${addr}.${team}`];
   if(principleCellOk(byTeam[team][addr],want))continue;
   problems.push(`부르는말 표의 칸이 원칙 표(${CALL_RULES} ${row.name}: 받는 말 ${wordsLabel(want.calls)}, 받지 않는 말 ${wordsLabel(want.wrongCalls)})와 다름: ${label} ${team} ${addr}`);
  }
 }
 return problems;
}
// 원문 명세(부르는 말 표가 있는 명세)의 점검: 표의 꼴 → 호칭 자리 → 원칙 표 → 칸마다 펼친 명세(checkSpec 그대로).
function checkCallTable(spec){
 const problems=[],table=spec.부르는말;
 if(!spec.id)problems.push('id 없음');
 if(!syllables(spec.line))return [...problems,'대사 없음'];
 if(typeof table!=='object'||Array.isArray(table))return [...problems,'부르는말 표는 {규칙판, 아이돌, 배우} 꼴이어야 함'];
 if(table.규칙판!==CALL_RULES)problems.push(`부르는말 표의 규칙판(${table.규칙판??'없음'})이 판정기의 규칙판(${CALL_RULES})과 다름`);
 if(typeof spec.상대!=='string'||!spec.상대.trim())problems.push('부르는말 표가 있는 줄의 상대는 한 사람(자리 키 하나)이어야 함');
 const doors=Object.values(CALL_DOORS),shape=[],cells=[];
 for(const key of Object.keys(table))if(key!=='규칙판'&&!doors.includes(key))shape.push(`부르는말 표에 모르는 문: ${key}`);
 for(const door of Object.keys(CALL_DOORS)){
  const label=CALL_DOORS[door],byTeam=table[label];
  if(!byTeam||typeof byTeam!=='object'){shape.push(`부르는말 표에 ${label} 문이 없음`);continue;}
  for(const [team,byAddr] of Object.entries(byTeam))for(const addr of Object.keys(byAddr&&typeof byAddr==='object'?byAddr:{}))
   if(!callPair(addr,team))shape.push(`부르는말 표에 없는 칸: ${label} ${team} ${addr}`);
  for(const {addr,team} of CALL_PAIRS){
   const cell=byTeam[team]?.[addr];
   if(!cell||typeof cell!=='object')shape.push(`부르는말 표에 칸이 빠짐: ${label} ${team} ${addr}`);
   else if(!callCellListed(cell))shape.push(`부르는말 표의 칸에 ${CALL_CELL_LISTS}: ${label} ${team} ${addr}`);
   else cells.push({door,addr,team,filled:cell.calls.length>0});
  }
 }
 if(shape.length)return [...problems,...shape];
 // 호칭 자리: 받는 말이 빈 칸과 있는 칸이 섞이지 않고, 받는 말이 있는 줄은 문장마다 맨 앞에 쉼표가 뒤따르는 {호칭} 하나, 막내 줄에는 없다.
 const models=[spec.line,...(Array.isArray(spec.variants)?spec.variants:[])].map(model=>String(model??''));
 const filled=cells.filter(cell=>cell.filled).length,slots=[];
 if(filled&&filled<cells.length)slots.push('부르는말 표에 받는 말이 빈 칸과 있는 칸이 섞임');
 else if(filled){
  for(const model of models){
   const count=model.split(CALL_SLOT).length-1;
   if(count!==1)slots.push(`받는 말이 있는 줄은 문장마다 호칭 자리(${CALL_SLOT})가 꼭 하나여야 함(${count}개): ${model}`);
   else if(!model.startsWith(CALL_SLOT+','))slots.push(`호칭 자리(${CALL_SLOT})는 문장 맨 앞에 두고 바로 뒤에 쉼표를 둔다: ${model}`);
  }
 }else for(const model of models)if(model.includes(CALL_SLOT))slots.push(`받는 말이 없는 줄(막내)에는 호칭 자리(${CALL_SLOT})를 두지 않는다: ${model}`);
 if(slots.length)return [...problems,...slots];
 if(table.규칙판===CALL_RULES)problems.push(...callPrincipleProblems(spec));
 const seen=new Set(problems);
 for(const cell of cells)for(const problem of checkSpec({...expandCallCell(spec,cell),id:spec.id||'call-cell'})){
  const labeled=`${CALL_DOORS[cell.door]} ${cell.team} ${cell.addr} 칸: ${problem}`;
  if(!seen.has(labeled)){seen.add(labeled);problems.push(labeled);}
 }
 return problems;
}

// 한글 밖의 글자 — 어느 문자권이든(로마자·키릴·가나·한자·버마·타이…) 글자면 센다(GPT 2차 검수 GA2: 몇 문자권만 세면 버마어가 0으로 빠졌다).
const OTHER_LETTERS=/(?!\p{Script=Hangul})\p{L}/gu;
/**
 * 소리 관문: 말이 없거나(no_speech) 한국어가 아니거나(not_korean) 사람이 낼 수 없게 빠르면(too_fast) 판정하지 않는다 — 학생의 약점으로 세지 않는다.
 * 받아 적기가 들은 언어(language 'other')는 받아 적은 글이 거의 한글(한글 음절이 다른 글자의 두 배 이상)이면 믿지 않는다 — 1초 남짓한 짧은 대답에서
 * 언어를 틀린다(10-31 리허설: 「과제요.」를 한글로 맞게 적고 언어는 zh). 다른 말을 한글 소리로 옮겨 적는 일은 언어 힌트를 줄 때 났다(10-30 측정 — 주지 않는다).
 */
export function gate({transcript,seconds=0,language=''}={}){
 const t=text(transcript,1200),n=syllables(t),other=(t.match(OTHER_LETTERS)||[]).length;
 const hangul=n>=1&&n>=2*other;
 if((language==='other'&&!hangul)||(n<2&&other>=6))return 'not_korean';
 if(n<1)return 'no_speech';
 if(Number(seconds)>0&&n/Number(seconds)>MAX_SYLLABLES_PER_SECOND)return 'too_fast';
 return 'ok';
}

/**
 * 대사 한 줄의 판정. spec: 칸 명세 {id, line, to, ending?, keys:[{word, alts?}], names?(장면에 나오는 사람 이름 모두 — 학습자 배역 포함), variants?, minSyllables?,
 * orderedPairs?(절 순서대로 [기준, 값]. 각 자리는 표면형 문자열 또는 같은 뜻의 문자열 배열),
 * pairColumn?(순서쌍을 읽을 표의 열 이름 {target, others:[다른 열 이름], subjects?:[행의 비교 지표 표현], subjectEvents?:[지표 앞에 붙는 행사명], answerDocument?:학습자가 답을 적는 문서 이름, answerDocumentAliases?:같은 문서의 다른 이름들, recruiterNames?:[모집 대화에 등장하는 배역의 이름·별칭]}),
 * free?(학습자가 스스로 만드는 말 — 일반 핵심 말의 누락만으로 노트를 주지 않는다),
 * calls? · wrongCalls? · callName?(부르는 말 표를 칸 펼치기로 편 명세의 받는 말 · 받지 않는 말 · 상대 이름 — callCheck)}.
 * 부르는 말 표(부르는말)가 남은 명세는 판정하지 않고 TypeError를 던진다(expandCallCell로 학생 칸을 먼저 편다).
 * heard: {transcript, seconds?(녹음 길이), speechSeconds?(실제로 말한 시간), language?}.
 * 돌려주는 것: {status:'ok'|'no_speech'|'not_korean'|'too_fast'|'unclear', verdict:'pass'|'note'|null,
 * note:null|{kind:'call-wrong'|'call-unheard'|'ending'|'length'|'missing',…}, sure, checks}
 * — sure는 노트 없이 통과했고 모든 칸이 확실할 때만 true다(혼자 해냄으로 셀 수 있는 통과).
 * — unclear는 오래 말했는데 받아 적은 말이 짧아 받아 적기가 놓친 것으로 보이는 경우다(「잘 안 들렸어요」, 세지 않음).
 * — 부르는 말 노트(call-wrong · call-unheard)는 통째 닮음과 다른 노트보다 먼저다. calls · wrongCalls가 없는 명세에서는 판정이 그대로다.
 */
export function judgeLine(spec,heard={},{whole=true}={}){
 if(hasCallTable(spec))throw new TypeError(CALL_TABLE_ERROR);
 heard??={};
 const transcript=text(heard.transcript,1200),status=gate({...heard,transcript});
 if(status!=='ok')return {status,verdict:null,note:null,sure:false,checks:null};
 const n=syllables(transcript),min=minSyllablesOf(spec),speech=Number(heard.speechSeconds)||0;
 if(n<min&&speech>0&&n/speech<MIN_SYLLABLES_PER_SPEECH_SECOND)return {status:'unclear',verdict:null,note:null,sure:false,checks:null};
 const call=callCheck(spec,transcript);
 if(call?.note)return {status,verdict:'note',note:call.note,sure:false,checks:{whole:false,calls:call}};
 const calls=call?{calls:call}:{};
 const ending=endingCheck(spec,transcript);
 const spoken=withoutIdleOne(spec,transcript),read=numberReader(spec,spoken),normalized=read(spoken);
 const models=[spec.line,...(spec.variants||[])].map(read);
 const table=tableReader(spec,models),evidence=table(normalized);
 const modelBodies=models.map(line=>line===normalized?evidence.line:table(line).line);
 const keys=keyCheck(spec,normalized,read);
 const vocabulary=(spec.keys||[]).flatMap(key=>[key.word,...(key.alts||[])]).map(read);
 const comparison=reversedComparison(models[0],models.slice(1),normalized);
 const polarity=polarityMismatch(comparison?.line||modelBodies[0],evidence.line,[...modelBodies.slice(1),...vocabulary]);
 // 부정만 어긋난 경우 기존처럼 노트 없이 확신을 보류한다.
 const contrary=polarity&&!polarity.negated?polarity.word:null;
 const pair=evidence.missing||pairProblem(spec.orderedPairs,evidence.line,modelBodies,spec.pairColumn);
 // 순서쌍이 이미 어느 행의 수가 틀렸는지 밝혔으면 일반 수량 추론을 덧씌우지 않는다.
 const counts=numberComparison(spec,evidence.line,modelBodies,read,pair);
 const numbers=counts===countConflict||Boolean(read.vehicles?.wrong);
 const flipped=Boolean(counts===countUnclear||read.ambiguousTurn||read.vehicles?.missing||evidence.uncertain||polarity||pair||numbers||changedReading(spec,transcript)||negationOff(spec,evidence.negationLine||transcript));
 // 명시한 허용 변형을 그대로 말한 경우는 원문과 다른 핵심 어휘도 허용한다.
 // 근사 일치는 이 예외가 아니다 — 「정문」을 「후문」으로 바꾸는 오통과를 다시 열지 않는다.
 const exactVariant=models.slice(1).some(v=>literal(v)&&literal(v)===literal(normalized));
 // 통째로 닮아도 끝맺음은 먼저 본다 — 긴 대사에서 「요」 하나 빠진 것은 자모 한두 개 차이라 통째 닮음에 묻힌다.
 // 끝맺음이 애매하면(「…아세요」 대신 「…알아?」) 노트 없이 통과하되 혼자 해냄으로 세지 않는다(10-30 Fable 실측).
 // 핵심 말도 먼저 본다 — 긴 대사에서 짧은 핵심 말 하나를 바꾼 것(「정문」 → 「후문」)도 통째 닮음 0.9를 넘는다(GPT 2차 검수 GA2).
 // 빠진 핵심 말이 있으면 통째 통과가 아니고(아래에서 노트), 확신 없는 핵심 말이 있으면 통과하되 혼자 해냄으로 세지 않는다.
 // 비교 관점을 뒤집어도 두 문장이 함께 요구한 핵심 말(예: '훨씬')은 남아야 한다.
 const omitted=new Set([...keys.missing,...keys.unsure]);
 const lostSharedKey=comparison?.matched&&(spec.keys||[]).some(key=>omitted.has(key.word)
  &&[key.word,...(key.alts||[])].some(w=>said(w,comparison.line,read)));
 const matchedVariant=exactVariant||(comparison?.matched===true&&!lostSharedKey);
 if(whole&&ending.state!=='off'&&!flipped&&(!keys.missing.length||matchedVariant)&&(matchedVariant||models.some(v=>similarEnough(jamo(v),jamo(normalized),WHOLE))))
  return {status,verdict:'pass',note:null,sure:counts!==countIncomplete&&ending.state==='ok'&&(matchedVariant||!keys.unsure.length),checks:{whole:true,ending,keys,exactVariant,flipped,numbers,...calls}};
 const length={state:n>=min?'ok':'short',min,got:n};
 let note=null;
 if(ending.state==='off')note={kind:'ending',want:ending.want,got:ending.got,at:ending.at};
 else if(length.state==='short')note={kind:'length',min};
 else if(pair||contrary)note={kind:'missing',word:pair||contrary};
 else if(keys.missing.length)note={kind:'missing',word:keys.missing[0]};
 const sure=!note&&counts!==countIncomplete&&ending.state==='ok'&&length.state==='ok'&&!keys.unsure.length&&!flipped;
 return {status,verdict:note?'note':'pass',note,sure,checks:{whole:false,ending,length,keys,flipped,numbers,...calls}};
}

/**
 * 테이크 다음 걸음(§3-4). attempt: 이번 테이크까지 판정된 횟수(소리 관문에 걸린 테이크는 세지 않는다). unheard: 소리 관문에 잇달아 걸린 횟수(이번 포함).
 * 1번째 어긋남은 상대 인물이 되묻고 노트 하나(있을 때만), 2번째는 모범 읽기를 따라 하게, 3번째는 그대로 통과시키고 다음 촬영일에 다시.
 * 돌려주는 것: {action:'again'|'self_check'|'cut'|'retake'|'model_reading'|'pass_through', note, assisted, counted, again, recognition}
 */
export function nextTake({result,attempt=1,unheard=1}={}){
 // 잘 안 들린 테이크는 세지 않는다. 세 번 잇달아 안 들리면 학생 탓이 아니니 녹음 다시 듣기·따라 말하기(스스로 확인)로 넘긴다.
 if(!result||result.status!=='ok')return {action:unheard>=3?'self_check':'again',note:null,assisted:false,counted:false,again:false,recognition:unheard>=3};
 // 모범 읽기를 들은 뒤(3번째 테이크)의 통과는 도움 받은 통과다.
 if(result.verdict==='pass')return {action:'cut',note:null,assisted:attempt>=3,counted:true,again:false,recognition:false};
 if(attempt<=1)return {action:'retake',note:result.note,assisted:false,counted:true,again:false,recognition:false};
 if(attempt===2)return {action:'model_reading',note:null,assisted:true,counted:true,again:false,recognition:false};
 // 세 번 어긋나면 인식 쪽 문제일 가능성이 크다 — 막지 않고 통과시키고, 인식 품질로 적는다.
 return {action:'pass_through',note:null,assisted:true,counted:true,again:true,recognition:true};
}

/**
 * 칸 명세 점검(대사 틀 검수 앞): 모범 대사와 허용 변형이 자기 명세를 통과하는지, 핵심 말이 대사에 있는지, 이름이 핵심 말에 섞이지 않았는지. 문제 목록을 돌려준다.
 * 부르는 말 표가 있는 원문 명세는 표의 꼴과 규칙판, 호칭 자리(받는 말이 빈 칸과 있는 칸이 섞이지 않음, 받는 말이 있는 줄은 문장마다 맨 앞에
 * 쉼표가 뒤따르는 {호칭} 하나, 막내 줄에는 없음)를 본 뒤 칸 여덟을 펼쳐 칸마다 이 점검을 그대로 한다. 펼친 명세(calls · wrongCalls)는
 * 두 칸이 겹치지 않는지, 모범 대사에 받는 말의 첫 호칭이 한 어절로 있는지, 받지 않는 말(받는 말이 없으면 여섯 호칭)이 어느 어절에도 없는지도 본다.
 */
export function checkSpec(spec){
 if(hasCallTable(spec))return checkCallTable(spec);
 const problems=[];
 if(!spec?.id)problems.push('id 없음');
 if(!syllables(spec?.line))return [...problems,'대사 없음'];
 const read=numberReader(spec);
 const names=spec.names||[];
 if(spec.pairColumn!==undefined&&!validPairColumn(spec.pairColumn,spec.orderedPairs))return [...problems,columnError];
 if(spec.orderedPairs!==undefined){
  if(!validPairs(spec.orderedPairs))return [...problems,'orderedPairs는 [기준, 값]으로 이루어진 배열이어야 함'];
  const models=[spec.line,...(spec.variants||[])],normalizedModels=models.map(read);
  const table=tableReader(spec,normalizedModels);
  for(const [i,model] of models.entries()){
   const normalized=normalizedModels[i],evidence=table(normalized,[normalized]);
   const missing=evidence.missing||pairParts(spec.orderedPairs,evidence.line,undefined,spec.pairColumn).missing;
   if(missing)problems.push(`순서쌍이 대사와 맞지 않음: ${missing} (${model})`);
  }
 }
 for(const key of spec.keys||[]){
  const words=[key.word,...(key.alts||[])].filter(Boolean);
  if(!words.some(w=>findIn(read(w),read(spec.line))===1))problems.push(`핵심 말이 대사에 없음: ${key.word}`);
  if(names.some(n=>n&&words.some(w=>w.includes(n))))problems.push(`이름이 핵심 말에 섞임: ${key.word}`);
 }
 if(Number.isInteger(spec.minSyllables)&&spec.minSyllables>syllables(spec.line))problems.push('최소 길이가 대사보다 김');
 if(spec.calls!==undefined||spec.wrongCalls!==undefined)problems.push(...callFieldProblems(spec));
 const self=judgeLine(spec,{transcript:spec.line},{whole:false});
 if(self.verdict!=='pass'||!self.sure)problems.push('모범 대사가 자기 명세를 확실히 통과하지 못함');
 // 허용 변형은 핵심 말 일부를 다르게 말하는 통째 대사라 통째 닮음으로 본다 — 그래도 끝맺음이 틀린 변형은 걸린다.
 for(const v of spec.variants||[]){const r=judgeLine(spec,{transcript:v});if(r.verdict!=='pass')problems.push(`허용 변형이 통과하지 못함: ${v}`);}
 return problems;
}
