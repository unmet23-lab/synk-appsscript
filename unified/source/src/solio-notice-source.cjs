'use strict';

// 공개 목록만 공유한다. 회원 자료, 검색어, 공고 본문은 요청과 캐시에 들어가지 않는다.
const {createPageFetcher} = require('./office-page-fetch.cjs');
const {kstDay} = require('./solio-design-common.cjs');
const SITE = 'https://www.bizinfo.go.kr/sii/siia/';
const LIST = SITE + 'selectSIIA200View.do?target=M';
const validId = v => typeof v === 'string' && /^PBLN_\d{15}$/.test(v);
const detail = id => validId(id) ? SITE + 'selectSIIA200Detail.do?pblancId=' + id : null;
function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const t = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().startsWith(value);
}
// 전체 문장이 한 가지 형식에 맞을 때만 날짜를 확정한다. 한 행의 모호한 날짜가
// 같은 쪽의 다른 공고를 막지 않으며, 화면에는 항상 원래 기간을 남긴다.
function applicationPeriod(period) {
  const unknown={kind:'unknown',start:'',deadline:''};
  if (typeof period!=='string'||period.length>250) return unknown;
  const dates=[];
  const grammar=period.replace(/(?<!\d)(\d{4})([-.])(\d{1,2})\2(\d{1,2})(?!\d)/gu,
    (_,y,sep,m,d)=>{ dates.push(y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')); return '#'; })
    .replace(/#\s*\.?\s*(?:\([일월화수목금토](?:요일)?\)\s*)?(?:(?:오전|오후)?\s*(?:(?:[01]?\d|2[0-3])(?::[0-5]\d(?::[0-5]\d)?|시(?:\s*[0-5]?\d분)?)|24:00))?/gu,'#')
    .replace(/\s+/gu,'').replace(/(?:부터|[~∼～〜])+/gu,'~');
  if (period.includes('#') || !dates.length || dates.length>2 || !dates.every(date) || /\d/.test(grammar)) return unknown;
  const [a,b]=dates;
  if (b) {
    if (a>b || !/^(?:신청기간|접수기간)?[:：]?#(?:~|–|—|-)#(?:까지|이내|마감)?$/u.test(grammar)) return unknown;
    return {kind:'range',start:a,deadline:b};
  }
  // 날짜 다음의 예산 소진과 상시 등의 문구는 자동 마감일이 아니다.
  if (/^(?:(?:접수|신청)?(?:개시일?|시작일?)[:：]?#|#(?:시작|이후)|#~[^#~]*)$/u.test(grammar)) {
    return {kind:'start',start:a,deadline:''};
  }
  if (/^(?:(?:(?:공고|게시|공고게시|접수시작|신청시작)(?:일|일자)?(?:로)?)?~#(?:까지|이내|마감)?|#(?:까지|이내|마감|접수마감|종료)|(?:접수|신청)?(?:마감일?|종료일?|기한)[:：]?#(?:까지)?)$/u.test(grammar)) {
    return {kind:'deadline',start:'',deadline:a};
  }
  return unknown;
}
function plain(html) {
  const named = {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
  return html.replace(/<[^<>]*>/g, ' ').replace(/&(amp|quot|apos|lt|gt|nbsp|#\d{1,7}|#x[\da-f]{1,6});/gi,
    (_, k) => {
      if (k[0] !== '#') return named[k.toLowerCase()];
      const n = Number(k.slice(1).replace(/^x/i,'0x'));
      return n > 31 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
    }).replace(/\s+/g,' ').trim();
}
function parseList(html) {
  if (typeof html !== 'string' || html.length > 900000) return null;
  const table = Array.from(html.matchAll(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/gi), m=>m[1])
    .find(body=>body.includes('selectSIIA200Detail.do'));
  if (!table) return /<tbody\b[^>]*>\s*<tr\b[^>]*>\s*<td\b[^>]*colspan[^>]*>[^<]{0,70}(?:없습니다|없음)/i.test(html) ? [] : null;
  const rows = [];
  for (const match of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = Array.from(match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi), m=>m[1]);
    if (cells.length !== 8 || rows.length >= 60) return null;
    const href = cells[2].match(/<a\s[^>]*?href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href?.startsWith('/sii/siia/selectSIIA200Detail.do?')) return null;
    const sourceId = new URL(plain(href),SITE).searchParams.get('pblancId');
    const [,category,title,period,agency] = cells.map(plain);
    if (!validId(sourceId) || !category || !title || !period || !agency ||
        [category,title,period,agency].some(v=>v.length > 250 || /[\u0000-\u001f\u007f-\u009f\ufffd]/.test(v))) return null;
    rows.push({sourceId,title,period,agency,category,...applicationPeriod(period)});
  }
  return rows.length && rows.length === (table.match(/<tr\b/gi)||[]).length ? rows : null;
}
function matchPlan({industry,products}, rows, today) {
  const omit = new Set(['지원','사업','사업자','서비스','기타','전문','및','관련','제공','확인','필요','가림']);
  const terms = [...new Set((industry+' '+products).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[])]
    .filter(t=>t.length>=2 && !omit.has(t) && !/^\d+$/.test(t)).slice(0,60);
  const hits=[];
  for (const {sourceId,title,period,agency,category,start,deadline} of rows) {
    if (deadline && deadline < today) continue;
    const index=(category+' '+title).normalize('NFKC').toLowerCase();
    const matched=terms.filter(t=>index.includes(t));
    if (!matched.length) continue;
    const text=[title,'기업마당 / '+category+' / '+agency,'신청 기간: '+period].join('\n');
    hits.push({sourceId,title,period:start>today?'접수 예정 '+period:period,agency,deadline,matched:matched.slice(0,6),text});
  }
  return hits.sort((a,b)=>b.matched.length-a.matched.length).slice(0,10);
}
function createSource({now=Date.now,fetcher}={}) {
  let cache, running;
  async function download() {
    const client=fetcher||createPageFetcher();
    const all=new Map();
    for (let i=1;i<=3;i++) {
      const url=LIST+(i===1?'':'&cpage='+i);
      const response=await client.read(url);
      if (response.status!=='ok'|| response.finalUrl!==url) return {ok:false,code:'SOURCE'};
      const rows=parseList(response.text);
      if (!rows) return {ok:false,code:'FORMAT'};
      const before=all.size;
      for (const row of rows) all.set(row.sourceId,row);
      if (before===all.size||rows.length<15) break;
    }
    cache={ok:true,rows:[...all.values()],fetchedAt:now()};
    return cache;
  }
  return async plan=>{
    const age=cache ? now()-cache.fetchedAt : Infinity;
    const data=age>=0 && age<300000 ? cache :
      await (running??=download().catch(()=>({ok:false,code:'SOURCE'})).finally(()=>{running=null;}));
    if (!data.ok) return data;
    const today=kstDay(now());
    return {ok:true,today,fetchedAt:data.fetchedAt,scanned:data.rows.length,candidates:matchPlan(plan,data.rows,today)};
  };
}
module.exports={applicationPeriod,createSource,validId,detail,date,parseList,LIST};
