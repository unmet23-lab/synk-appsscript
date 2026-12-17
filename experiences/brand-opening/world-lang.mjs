// SYNK WORLD 화면 언어(2026-10-19 확정 — docs/공개판_설계.md §6, 결정 표 10-19 「WORLD 화면 언어」).
// 한 자리에 한 언어: 기능 글과 안내·설명은 고른 화면 언어, 학습 내용(표현·보기·이야기 대사·포스터의 큰 한글)은 늘 한국어다.
// 1판은 영어·몽골어. 글은 world-strings.mjs의 표(키 → ko 원문 · en · mn)에 있고, 빠진 말은 한국어로 보이며 missingStrings()에 남는다.
// 고른 언어는 이 기기(localStorage)에 두고, 계정이면 생활 기록의 display.language에도 둔다(app-shell이 맞춘다).
// 고르기 전에는 한국어 원문 그대로다. 기기 언어(navigator.languages)는 언어 고르기에서 미리 고르는 데만 쓰고,
// 지원하지 않는 언어를 조용히 영어로 간주하지 않는다.
// hangul-stage/lang.mjs는 게임이 혼자 열려도 돌도록 같은 저장 키·언어 목록을 따로 들고 있다(시험이 둘을 대조한다).
import STRINGS,{ME_KO,SITUATIONS_KO} from './world-strings.mjs';
import {josa} from './kit/josa.mjs';

export const LANGS=Object.freeze(['en','mn','ko']);
// 언어 이름은 그 언어 글자로 쓴다(언어 고르기·설정).
export const LANG_NAMES=Object.freeze({en:'English',mn:'Монгол',ko:'한국어'});
export const LANG_KEY='synk.world.lang';
// 날짜·숫자 표기용(Intl). 몽골어는 키릴 문자 몽골어(몽골국)다.
export const LANG_LOCALES=Object.freeze({en:'en-US',mn:'mn-MN',ko:'ko-KR'});
const listeners=new Set(),missing=new Map();
let current=null;

export function supportedLang(value){return LANGS.includes(value)?value:null;}
// 기기 언어 목록에서 처음 나오는 지원 언어. 몽골 전통 문자(mn-Mong)·중국 내몽골(mn-CN)은 키릴 몽골어로 보지 않는다.
export function deviceLang(languages=globalThis.navigator?.languages||[globalThis.navigator?.language].filter(Boolean)){
 for(const tag of languages||[]){
  const parts=String(tag||'').toLowerCase().split(/[-_]/),primary=parts[0];
  if(primary==='en'||primary==='ko')return primary;
  if((primary==='mn'||primary==='khk')&&!parts.includes('mong')&&!parts.includes('cn'))return 'mn';
 }
 return null;
}
export function savedLang(){try{return supportedLang(globalThis.localStorage?.getItem(LANG_KEY));}catch{return null;}}
// 주소의 ?lang=en은 이번 화면에서만 쓰는 미리 보기다(저장하지 않는다).
export function urlLang(){try{return supportedLang(new URLSearchParams(globalThis.location?.search||'').get('lang'));}catch{return null;}}
export function currentLang(){if(!current)current=urlLang()||savedLang()||'ko';return current;}
export function hasChosenLang(){return savedLang()!==null;}
// 언어 고르기에서 처음 눌러 둘 언어: 주소 → 기기 언어. 없으면 아무것도 고르지 않는다.
export function suggestedLang(){return urlLang()||savedLang()||deviceLang();}
function applyDocument(){try{if(globalThis.document?.documentElement)document.documentElement.lang=currentLang();}catch{}}
export function setLang(value,{save=true}={}){
 const next=supportedLang(value);if(!next)throw TypeError('Unsupported WORLD language');
 if(save)try{globalThis.localStorage?.setItem(LANG_KEY,next);}catch{}
 const changed=next!==currentLang();current=next;applyDocument();
 if(changed)for(const listener of [...listeners])try{listener(next);}catch(error){console.warn('WORLD language listener failed',error);}
 return changed;
}
export function onLang(listener){listeners.add(listener);return()=>listeners.delete(listener);}
// 표에 그 키가 있는지만 본다(없어도 빠진 말로 남기지 않는다). 1판 범위의 문장만 표에 있는 곳(예: 인사 팩 레슨 목표)에서 쓴다.
export function hasString(key){return Object.hasOwn(STRINGS,key);}
// 생활 상황(sit-*)의 화면 이름(4-4b — 관심 이유 문장의 이름). 지금은 한국어 화면에서만 준다 — 영어 · 몽골어 이름은 세 겹 대조 뒤에 들인다(world-strings.mjs SITUATIONS_KO).
export function situationName(id,lang=currentLang()){return lang==='ko'&&Object.hasOwn(SITUATIONS_KO,id)?SITUATIONS_KO[id]:null;}
// 「나」 칸의 글(4-5 §22-6). 지금은 한국어 화면에서만 준다 — 영어 · 몽골어는 켜기 전(4-8) 세 겹 대조 뒤에 들인다(world-strings.mjs ME_KO). 없으면 null(셸은 칸을 그리지 않는다).
export function meText(key,vars,lang=currentLang()){return lang==='ko'&&Object.hasOwn(ME_KO,key)?fill(ME_KO[key],vars,lang):null;}
function note(key,lang){
 const id=`${lang}:${key}`;if(missing.has(id))return;
 missing.set(id,{key,lang});console.warn(`[WORLD lang] ${lang==='*'?'unknown key':`no ${lang} text`}: ${key}`);
}
export function missingStrings(){return [...missing.values()];}
// 이름 뒤 조사는 「{name}과(와)」처럼 짝으로 적고, 채운 값의 끝 받침에 맞는 쪽만 남긴다(12-17 튜터 노야 · 유주는 받침이 없다).
const FILL_PARTICLES={'과(와)':['과','와'],'은(는)':['은','는'],'이(가)':['이','가'],'을(를)':['을','를'],'으로(로)':['으로','로']};
function fill(text,vars,lang){
 if(text&&typeof text==='object')text=vars?.n===1&&text.one!=null?text.one:text.other;
 return String(text??'').replace(/\{(\w+)\}(과\(와\)|은\(는\)|이\(가\)|을\(를\)|으로\(로\))?/g,(_,name,pair)=>{
  const value=vars&&vars[name]!=null?String(vars[name]):'';
  return pair?value+josa(value,...FILL_PARTICLES[pair]):value;
 });
}
// t('home.loading') · t('tutor.with',{name}) · t(key,vars,'mn')(그 언어로 미리 보기). 영어 복수는 {one,other}와 vars.n.
export function t(key,vars,lang=currentLang()){
 const entry=Object.hasOwn(STRINGS,key)?STRINGS[key]:null;
 if(!entry){note(key,'*');return fill(key,vars,lang);}
 let text=entry[lang];
 if(text==null||text===''){if(lang!=='ko')note(key,lang);text=entry.ko;}
 return fill(text,vars,lang);
}
// 다른 모듈(진도·계정·튜터 저장)이 한국어로 만든 상태·오류 문장을 화면에 보일 때 바꾼다. 표의 msg.* 줄과 글자가 같아야 하고,
// 모르는 문장은 그대로(한국어) 보이며 빠진 말로 남는다. 한국어 화면에서는 아무것도 바꾸지 않는다.
// 값 자리가 있는 msg 줄은 틀이다(Atlas Vellum의 추천 이유처럼 이름이 든 문장, 10-20). {skill}은 표의 position.skill.* 한국어
// (= Strata 항목 이름)일 때만 받아 그 언어 이름으로 바꾸고, 은(는)·을(를)은 이름 끝 받침에 맞는 쪽만 받는다
// (atlas/vellum.js particle과 같은 규칙). {label}은 학습 내용(낱말·문형)이라 그대로 옮긴다. 틀 뒤에 「고른 목표」 한 줄
// (msg.vellum.goal)이 붙은 문장도 받는다. 틀에 맞지 않거나 모르는 이름이면 문장 전체를 그대로 두고 빠진 말로 남긴다.
// 이름을 묶는 낫표는 문장을 만드는 쪽이 붙인다(11-10 — Vellum · 이번 주 숙제 문장). 그래서 한국어 틀도 「{skill}」을(를)처럼 낫표째이고,
// 조사는 닫는 낫표 바로 뒤에 온다.
const SKILL_PREFIX='position.skill.',GOAL_KEY='msg.vellum.goal',PARTICLES={'은(는)':['은','는'],'을(를)':['을','를']};
let messageIndex=null,templates=null,skillNames=null;
function particle(label,[withFinal,without]){
 for(let i=label.length-1;i>=0;i--){const code=label.charCodeAt(i);if(code>=0xAC00&&code<=0xD7A3)return (code-0xAC00)%28?withFinal:without;}
 return without;
}
function messageTables(){
 if(messageIndex)return;
 messageIndex=new Map();templates=[];skillNames=new Map();
 for(const [key,entry]of Object.entries(STRINGS)){
  if(key.startsWith(SKILL_PREFIX)&&!skillNames.has(entry.ko))skillNames.set(entry.ko,key);
  if(!key.startsWith('msg.'))continue;
  if(!/\{\w+\}/.test(entry.ko)){if(!messageIndex.has(entry.ko))messageIndex.set(entry.ko,key);continue;}
  // 값 자리 하나 = {이름}, 조사 짝이 따르면 그 앞의 닫는 낫표와 조사 짝까지(「{skill}」을(를) → {skill}」을(를)).
  const slots=[],source=entry.ko.split(/(\{\w+\}(?:」?(?:은\(는\)|을\(를\)))?)/).map((part,i)=>{
   if(i%2===0)return part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
   const [,name,close,pair]=part.match(/^\{(\w+)\}(」?)(.*)$/),particles=PARTICLES[pair]||null;slots.push({name,particles});
   return particles?`(.+?)${close}(${particles.join('|')})`:'(.+?)';
  }).join('');
  templates.push({key,slots,pattern:new RegExp(`^${source}$`)});
 }
}
function fromTemplate(text,lang){
 for(const {key,slots,pattern}of templates){
  const match=pattern.exec(text);if(!match)continue;
  const vars={};let group=1,known=true;
  for(const {name,particles}of slots){
   const value=match[group++],after=particles?match[group++]:null;
   if(name!=='skill'){vars[name]=value;continue;}
   const id=skillNames.get(value);
   if(!id||particles&&after!==particle(value,particles)){known=false;break;}
   vars.skill=t(id,undefined,lang);
  }
  if(known)return t(key,vars,lang);
 }
 return null;
}
// 틀 뒤에 「고른 목표」 한 줄이 붙은 문장: 앞의 틀만 맞춘다.
function withGoal(text,lang){
 const goal=STRINGS[GOAL_KEY]?.ko;
 if(!goal||!text.endsWith(` ${goal}`))return null;
 const head=fromTemplate(text.slice(0,-goal.length-1),lang);
 return head==null?null:`${head} ${t(GOAL_KEY,undefined,lang)}`;
}
export function tMessage(text,lang=currentLang()){
 if(typeof text!=='string'||!text||lang==='ko')return text;
 messageTables();
 const key=messageIndex.get(text);if(key)return t(key,undefined,lang);
 const found=fromTemplate(text,lang)??withGoal(text,lang);if(found!=null)return found;
 if(/[가-힣]/.test(text))note(`msg:${text.slice(0,60)}`,lang);
 return text;
}
// 정적 HTML의 data-i18n(글자) · data-i18n-html(표의 줄바꿈 표시까지, 표 글만 넣는다) · data-i18n-label(aria-label) ·
// data-i18n-title(title) · data-i18n-alt(alt)을 지금 언어로 채운다. JS가 따로 고치는 글자 자리에는 이 고리를 달지 않는다.
export function translateTree(root=globalThis.document){
 if(!root?.querySelectorAll)return;
 for(const node of root.querySelectorAll('[data-i18n]'))node.textContent=t(node.dataset.i18n);
 for(const node of root.querySelectorAll('[data-i18n-html]'))node.innerHTML=t(node.dataset.i18nHtml);
 for(const node of root.querySelectorAll('[data-i18n-label]'))node.setAttribute('aria-label',t(node.dataset.i18nLabel));
 for(const node of root.querySelectorAll('[data-i18n-title]'))node.setAttribute('title',t(node.dataset.i18nTitle));
 for(const node of root.querySelectorAll('[data-i18n-alt]'))node.setAttribute('alt',t(node.dataset.i18nAlt));
}
// 몽골어 날짜 자료가 없는 런타임(일부 웹뷰·내장 브라우저)에서는 Intl이 오류 없이 기기 언어(예: 한국어 「2027년 1월」) 꼴로 떨어진다.
// 한 자리 한 언어를 지키려고 그때는 ICU 몽골어의 짧은 꼴(「10-р сарын 26」)과 같은 숫자 꼴로 직접 만든다. 서울 시각(서머타임 없음).
let mongolianIntl=null;
const hasMongolianIntl=()=>mongolianIntl??=(()=>{try{return Intl.DateTimeFormat.supportedLocalesOf([LANG_LOCALES.mn]).length>0;}catch{return false;}})();
export function mongolianDate(at,options={}){
 const local=new Date(at+9*3600000),year=local.getUTCFullYear(),month=local.getUTCMonth()+1,day=local.getUTCDate();
 // 꼴을 주지 않으면 Intl 기본처럼 연·월·일.
 const given=options&&typeof options==='object'&&['year','month','day','hour'].some(key=>options[key]!==undefined)?options:{year:'numeric',month:'numeric',day:'numeric'};
 const has=key=>given[key]!==undefined,pad=n=>String(n).padStart(2,'0');
 const date=has('month')?`${has('year')?`${year} оны `:''}${month}-р сар${has('day')?`ын ${day}`:''}`:has('day')?String(day):has('year')?String(year):'';
 return `${date}${has('hour')?` ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`:''}`.trim();
}
export function formatDate(at,options,lang=currentLang()){
 if(!Number.isFinite(at))return '';
 if(lang==='mn'&&!hasMongolianIntl())return mongolianDate(at,options);
 try{return new Intl.DateTimeFormat(LANG_LOCALES[lang]||'ko-KR',{timeZone:'Asia/Seoul',...options}).format(new Date(at));}
 // 꼴이 잘못돼 Intl이 거절해도 그 화면 언어로(한국어 꼴로 떨어지지 않게) — 몽골어는 직접 만들고, 나머지는 기본 꼴로 한 번 더.
 catch{if(lang==='mn')return mongolianDate(at,options);try{return new Intl.DateTimeFormat(LANG_LOCALES[lang]||'ko-KR',{timeZone:'Asia/Seoul'}).format(new Date(at));}catch{return new Date(at+9*3600000).toISOString().slice(0,10);}}
}
applyDocument();
if(globalThis.window)window.__synkWorldLang={current:currentLang,set:setLang,missing:missingStrings,langs:LANGS};
export default {LANGS,LANG_NAMES,LANG_KEY,t,tMessage,currentLang,setLang,onLang,deviceLang,savedLang,urlLang,suggestedLang,hasChosenLang,supportedLang,missingStrings,translateTree,formatDate};
