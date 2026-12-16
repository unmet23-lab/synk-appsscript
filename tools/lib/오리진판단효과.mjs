// 기획 당일의 추천을 보존한다. 나중에 바뀐 제목, 후보와 오늘의 답으로 과거를 복원하지 않는다.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { 관련점검 } from './오리진엔진대조.mjs';
import 성과 from './오리진성과.cjs';
import { 운영반복 } from './성과후속.mjs';

const 지문=(...items)=>createHash('sha256').update(JSON.stringify(items)).digest('hex').slice(0,16);
const 날짜=ms=>new Date(ms+32400000).toISOString().slice(0,10);
const 종류=['개선','사례','원인','taste','fluency','motif','guard'];

export function 작업권고(장,p,판단,엔진) {
  if (!장 || !Array.isArray(p?.확인) || !Array.isArray(p?.사례) || p.id!==장.id || !['설계중','기획됨','만드는중'].includes(장.머리.상태)) return [];
  const 결과=[];
  function 추가(구분,선택,내용,유형=null) {
    if (!종류.includes(구분) || !선택 || !내용) return;
    결과.push({id:p.id,구분,내용,유형,사례:구분==='사례'?선택:null,코드:지문(p.id,구분,선택,내용,유형)});
  }
  for (const q of Array.isArray(판단?.목록)?판단.목록:[]) {
    if (q.결과!=='제안') continue;
    if (q.구분==='원인') {
      if (p.확인.some(x=>x.유형===q.대상)) 추가('원인',q.선택,q.내용,q.대상);
    } else if (q.대상===p.id && q.구분==='사례' && p.사례.some(x=>x.id===q.선택)) 추가('사례',q.선택,q.내용);
    else if (q.대상===p.id && q.구분==='개선' && p.확인.some(x=>x.유형===q.선택)) 추가('개선',q.선택,q.내용,q.선택);
  }
  for (const r of 관련점검(장,엔진)) 추가(r.종류,r.판단,r.우선점검);
  return [...new Map(결과.map(r=>[r.코드,r])).values()];
}

export function 추천연결(장들,개선,엔진) {
  if (!개선?.분석 || !Array.isArray(개선.분석.예정)) return null;
  const 판단=개선.판단;
  // 읽기 실패는 완료로 굳히지 않는다. 문항이 없거나 당일 원본이 기존 기준으로 확정된 경우에는 엔진 추천만 가능하다.
  if (!Array.isArray(판단?.목록) || (판단.문항수!==0 &&
      !['성공','일부 변경','기존 기준 유지'].includes(판단.상태))) return null;
  const 장표=new Map(장들.map(p=>[p.id,p]));
  const 목록=개선.분석.예정.flatMap(p=>작업권고(장표.get(p.id),p,개선.판단,엔진));
  // 안내 문구는 해당 날짜의 두 원본에 있다. 내용 대신 고정 코드와 검수 분류만 둔다.
  return 목록.map(({내용,...r})=>r);
}

// 조회하는 작업에서도 당시의 판단과 현재 적용 가능한 후보가 같은 코드만 표시한다.
export function 근거안내(장,p,판단,엔진,당일) {
  if (!Array.isArray(판단) || !Array.isArray(엔진?.연결)) return [];
  const 저장=new Set(엔진.연결.filter(r=>r.id===장.id).map(r=>r.코드));
  const 원인=(Array.isArray(당일?.목록)?당일.목록:[]).filter(r=>r.구분==='원인');
  return 작업권고(장,p,{목록:[...판단,...원인]},엔진).filter(r=>저장.has(r.코드))
    .map(({구분,내용,코드,사례})=>({구분,내용,코드,적용문구:사례?'사례적용 '+사례+' <커밋>':'판단적용 '+코드+' <커밋>',
      철회문구:사례?'사례철회 '+사례:'판단철회 '+코드}));
}

// 오리진 판의 적기 기록은 분 단위다. 같은 분이라도 순서는 원래 판에 적힌 순서를 사용한다.
function 적용기록(r,장,ms,확인,사례표) {
  const 기록=장?.전체기록??[];
  let 적용=null;
  for (const [i,e] of 기록.entries()) {
    // 같은 분의 적용도 커밋이 추천보다 뒤일 때만 인정한다.
    if (e.종류!=='적음'||!(e.ms+60000>r.처음 && e.ms<=ms)) continue;
    const m=/^(판단|사례)(적용|철회) ([A-Za-z0-9-]+)(?: ([0-9a-f]{7,40}))?$/.exec(e.글??'');
    if (!m || (r.사례?m[1]!=='사례'||m[3]!==r.사례:m[1]!=='판단'||m[3]!==r.코드)) continue;
    if (m[2]==='철회') {
      if (e.ms>=r.처음 || 적용?.상태==='적용') 적용={상태:'철회'};
      continue;
    }
    if (!m[4] || 적용?.상태==='적용') continue;
    if (r.사례 && !사례표.some(x=>x.적용===r.id && x.원본===r.사례 && x.근거커밋===m[4])) continue;
    const commit=확인(m[4]);
    if (!commit || commit.ms<r.처음 || commit.ms>=e.ms+60000 || commit.ms>ms) {
      적용={상태:'근거 확인 필요'}; continue;
    }
    적용={상태:'적용',시각:e.ms,순서:i,커밋:commit.sha};
  }
  if (적용?.상태!=='적용') return 적용??{상태:'적용 미확인'};
  const 이후=기록.slice(적용.순서+1).filter(x=>x.ms>=적용.시각 && x.ms<=ms && x.이전==='검수중');
  const 검수=성과.검수집계([{기록:이후}],ms).전체;
  return {상태:'적용',커밋:적용.커밋,적용시각:적용.시각,순서:적용.순서,검수:검수.검수?검수:null};
}

export function 효과집계(일별,장들,ms,{확인,이력=new Map(),사례표=[]}) {
  const 장표=new Map(장들.map(x=>[x.id,x]));
  const 추천=new Map();
  const 기간첫날=날짜(ms-13*86400000);
  let 관측일=0,이전형식=0,연결실패일=0,분류실패일=0;
  for (const d of 일별) {
    const t=Date.parse(d.연결시각??d.시각);
    if (!(t<=ms && d.날>=기간첫날 && 날짜(t)===d.날)) continue;
    if (d.목록?.some(r=>r.게시학습?.상태==='분류 확인 필요')) 분류실패일++;
    if (d.연결상태) { 연결실패일++; continue; }
    if (!Array.isArray(d.연결)) { if (d.목록) 이전형식++; continue; }
    관측일++;
    for (const r of d.연결) {
      if (!종류.includes(r.구분) || !/^[0-9a-f]{16}$/.test(r.코드)) continue;
      const key=r.id+'/'+r.코드, 기존=추천.get(key);
      if (!기존 || 기존.처음>t) 추천.set(key,{...r,처음:t});
    }
  }
  const 목록=[];
  for (const r of 추천.values()) {
    const 장=장표.get(r.id);
    const 결과=적용기록(r,장,ms,확인,사례표);
    const 재지적=이력.get(r.id)?.유형?.get(r.유형);
    목록.push({...r,...결과,진행:장?.머리.상태??'장 미확인',
      같은유형재지적:결과.검수 && r.유형 && 재지적>=결과.적용시각+60000 && 재지적<=ms ? true:null});
  }
  // 여러 조언이 하나의 검수로 이어져도 전체 수정 횟수는 한 번만 센다.
  const 작업=new Map();
  for (const r of 목록) {
    const 첫=작업.get(r.id);
    if (r.상태==='적용' && (!첫 || 첫.적용시각>r.적용시각 ||
        (첫.적용시각===r.적용시각 && 첫.순서>r.순서))) 작업.set(r.id,r);
  }
  const 합=key=>[...작업.values()].reduce((n,x)=>n+(x.검수?.[key]??0),0);
  const 집계=rows=>({추천:rows.length,적용:rows.filter(x=>x.상태==='적용').length,철회:rows.filter(x=>x.상태==='철회').length,
    미확인:rows.filter(x=>!['적용','철회'].includes(x.상태)).length,검수확인:rows.filter(x=>x.검수).length,
    같은유형재지적확인:rows.filter(x=>x.같은유형재지적).length});
  return {시작:기간첫날,끝:날짜(ms),관측일,이전형식,연결실패일,분류실패일,전체:집계(목록),적용작업:작업.size,
    검수:합('검수')?{횟수:합('검수'),첫통과:합('첫통과'),수정횟수:합('수정횟수'),미통과:합('미통과')}:null,
    구분별:Object.fromEntries(종류.map(k=>[k,집계(목록.filter(x=>x.구분===k))])),목록};
}

export function 판단효과(일별,장들,ms,뿌리,사례표) {
  const 캐시=new Map(), 이력=new Map();
  const 지적=운영반복(뿌리,장들.map(p=>p.id),날짜(ms-13*86400000),ms,이력);
  const 확인=hash=>{
    if (캐시.has(hash)) return 캐시.get(hash);
    const git=(...a)=>execFileSync('git',['--no-replace-objects',...a],{cwd:뿌리,encoding:'utf8',timeout:8000,windowsHide:true,stdio:['ignore','pipe','ignore']}).trim();
    let v=null;
    try {
      const [sha,sec]=git('show','-s','--format=%H %ct',hash+'^{commit}','--').split(' ');
      if (/^[0-9a-f]{40}$/.test(sha) && sha.startsWith(hash) && /^\d+$/.test(sec)) {
        git('merge-base','--is-ancestor',sha,'origin/master');
        v={sha,ms:Number(sec)*1000};
      }
    } catch { /* 미확인 상태로 남긴다. */ }
    캐시.set(hash,v);
    return v;
  };
  return {...효과집계(일별,장들,ms,{확인,이력,사례표}),지적자료:지적.상태};
}

