// 기획 당일의 추천을 보존한다. 나중에 바뀐 제목, 후보와 오늘의 답으로 과거를 복원하지 않는다.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { 관련점검 } from './오리진엔진대조.mjs';
import 판 from '../오리진판.js';
import 성과 from './오리진성과.cjs';
import { 다른세션대조 } from './다른세션대조.mjs';
import { 추천대상 } from './세션별추천.mjs';
import { 기여집계, 추천날짜표 } from './오리진채택기회.mjs';
import { 기록조회 } from './오리진판단기록.mjs';
import { 대조항목 } from './추천지적대조.mjs';
import { 운영반복 } from './성과후속.mjs';

const 지문=(...items)=>createHash('sha256').update(JSON.stringify(items)).digest('hex').slice(0,16);
const 날짜=ms=>new Date(ms+32400000).toISOString().slice(0,10);
const 표식=코드=>'[판단 '+코드+']';
const 종류=['개선','사례','원인','taste','fluency','motif','guard'];

export function 작업권고(장,p,판단,엔진) {
  if (!장 || !Array.isArray(p?.확인) || !Array.isArray(p?.사례) || p.id!==장.id || !추천대상(장)) return [];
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
  const 목록=[...개선.분석.예정,...(개선.별도예정??[])].flatMap(p=>작업권고(장표.get(p.id),p,개선.판단,엔진));
  // 안내 문구는 해당 날짜의 두 원본에 있다. 내용 대신 고정 코드와 검수 분류만 둔다.
  return 목록.map(({내용,...r})=>r);
}

// 조회하는 작업에서도 당시의 판단과 현재 적용 가능한 후보가 같은 코드만 표시한다.
export function 근거안내(장,p,판단,엔진,당일) {
  if (!Array.isArray(판단) || !Array.isArray(엔진?.연결)) return [];
  const 저장=new Set(엔진.연결.filter(r=>r.id===장.id).map(r=>r.코드));
  const 원인=(Array.isArray(당일?.목록)?당일.목록:[]).filter(r=>r.구분==='원인');
  return 작업권고(장,p,{목록:[...판단,...원인]},엔진).filter(r=>저장.has(r.코드))
    .map(({구분,내용,코드,사례})=>({구분,내용,코드,커밋표식:표식(코드),적용문구:사례?'사례적용 '+사례+' <커밋>':'판단적용 '+코드+' <커밋>',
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
    const commit=확인(m[4],r);
    if (!commit?.sha || !Number.isFinite(commit.ms) || commit.ms<r.처음 || commit.ms>=e.ms+60000 || commit.ms>ms) {
      적용={상태:'근거 확인 필요',사유:commit?.사유??'커밋 또는 시각 미확인'}; continue;
    }
    적용={상태:'적용',시각:e.ms,순서:i,커밋:commit.sha,커밋시각:commit.ms};
  }
  if (적용?.상태!=='적용') return 적용??{상태:'적용 미확인'};
  const 이전=기록.slice(0,적용.순서).filter(x=>x.ms<적용.시각 && x.이전==='검수중');
  const 이전검수=성과.검수집계([{기록:이전}],ms).전체;
  const 이후=기록.slice(적용.순서+1).filter(x=>x.ms>=적용.시각 && x.ms<=ms && x.이전==='검수중');
  const 검수=성과.검수집계([{기록:이후}],ms).전체;
  return {상태:'적용',커밋:적용.커밋,커밋시각:적용.커밋시각,적용시각:적용.시각,순서:적용.순서,이전검수:이전검수.검수?이전검수:null,검수:검수.검수?검수:null};
}

function 유효판정(r,장,오늘,표시) {
  const 상태=장?.머리.상태;
  if (!상태) return '확인 필요';
  if (상태==='보류') return '작업 보류';
  if (!['기획됨','설계중','만드는중'].includes(상태)) return '단계 종료';
  if (!오늘) return '확인 필요';
  if (!오늘.has(r.id+'/'+r.코드)) return '지난 추천';
  if (!표시.has(r.id)) return '확인 필요';
  return 표시.get(r.id).has(r.코드)?'현재 유효':'후보 변경';
}

// 한 검수 안에서 되풀이된 지적은 한 건이다. 판에 적은 분 안에서는 순서를 추정하지 않는다.
function 재발대조(결과,r,자료,ms) {
  const 항목=대조항목(r);
  if (!결과.검수 || !항목 || !자료) return null;
  const 최초=자료.유형?.get(항목);
  const 시각=r.유형 ? 자료.유형시각?.get(항목)??(Number.isFinite(최초)?[최초]:[])
    : 자료.관련시각?.get(항목)??[];
  if (!r.유형 && !자료.검수시각?.some(t=>t>=결과.적용시각+60000 && t<=ms)) return null;
  const 구간={적용전:0,같은분:0,적용후:0};
  for (const t of 시각) {
    if (!Number.isFinite(t) || t>ms) continue;
    if (t<결과.적용시각) 구간.적용전++;
    else if (t<결과.적용시각+60000) 구간.같은분++;
    else 구간.적용후++;
  }
  return 구간;
}

export function 효과집계(일별,장들,ms,{확인,이력=new Map(),사례표=[],표시=new Map(),기준날=날짜(ms)}) {
  const 장표=new Map(장들.map(x=>[x.id,x]));
  const 추천=new Map();
  const 기간첫날=날짜(ms-13*86400000);
  let 오늘=null;
  let 관측일=0,이전형식=0,연결실패일=0,분류실패일=0;
  for (const d of 일별) {
    const t=Date.parse(d.연결시각??d.시각);
    if (!(t<=ms && d.날>=기간첫날 && 날짜(t)===d.날)) continue;
    if (d.목록?.some(r=>r.게시학습?.상태==='분류 확인 필요')) 분류실패일++;
    if (d.연결상태) { 연결실패일++; continue; }
    if (!Array.isArray(d.연결)) { if (d.목록) 이전형식++; continue; }
    관측일++;
    if (d.날===기준날) 오늘=new Set(d.연결.map(x=>x.id+'/'+x.코드));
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
    const 대조=재발대조(결과,r,이력.get(r.id),ms);
    const 지적대조=r.유형?대조:null;
    목록.push({...r,...결과,진행:장?.머리.상태??'장 미확인',유효:유효판정(r,장,오늘,표시),
      대조항목:대조항목(r),관련지적후보:r.유형?null:대조,지적대조,같은유형재지적:지적대조?.적용후>0?true:null});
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
  const 유효성=Object.fromEntries(['현재 유효','작업 보류','후보 변경','지난 추천','단계 종료','확인 필요']
    .map(k=>[k,목록.filter(x=>x.유효===k).length]));
  // 한 작업에서 같은 유형에 여러 조언이 걸리면 가장 먼저 적용한 뒤의 묶음만 한 번 센다.
  const 중복제외=new Map();
  for (const x of 목록) if (x.지적대조) {
    const key=x.id+'/'+x.유형;
    const first=중복제외.get(key);
    if (!first || x.적용시각<first.적용시각) 중복제외.set(key,x);
  }
  const 재발=[...중복제외.values()];
  const 횟수=k=>재발.reduce((n,x)=>n+x.지적대조[k],0);
  const 현재=목록.filter(x=>x.유효==='현재 유효');
  const 추가=new Map();
  for(const x of 목록) if(x.관련지적후보) {
    const key=x.id+'/'+x.대조항목;
    if(!추가.has(key) || 추가.get(key).적용시각>x.적용시각) 추가.set(key,x);
  }
  const 추가횟수=k=>[...추가.values()].reduce((합,x)=>합+x.관련지적후보[k],0);
  const 재발분석={현재유형:현재.filter(x=>x.유형).length,현재보완:현재.filter(x=>!x.유형 && x.대조항목).length,
    현재미분류:현재.filter(x=>!x.대조항목).length,관련검수확인:추가.size,
    관련지적후보:{적용전:추가횟수('적용전'),같은분:추가횟수('같은분'),적용후:추가횟수('적용후')}};
  return {유효성,현재:집계(현재),재발분석,
    근거확인필요:목록.filter(x=>x.상태==='근거 확인 필요').length,
    지적대조:{작업유형수:재발.length,적용전:횟수('적용전'),같은분:횟수('같은분'),적용후:횟수('적용후'),
      재지적작업:new Set(재발.filter(x=>x.같은유형재지적).map(x=>x.id)).size},
    시작:기간첫날,끝:날짜(ms),관측일,이전형식,연결실패일,분류실패일,전체:집계(목록),적용작업:작업.size,
    검수:합('검수')?{횟수:합('검수'),첫통과:합('첫통과'),수정횟수:합('수정횟수'),미통과:합('미통과')}:null,
    구분별:Object.fromEntries(종류.map(k=>[k,집계(목록.filter(x=>x.구분===k))])),목록};
}

// 기록과 같은 추천 표식이 있고 그 커밋의 작업 범위에서 실제 파일 내용이 바뀌었는지 확인한다.
// 경로와 커밋 본문은 읽는 동안에만 쓰고 보고서에는 고정된 판정 사유만 남긴다.
// 설계에는 참고 구현과 시험 예시도 있으므로 바꿀 파일 목록의 명시된 행만 읽는다.
function* 설계목록(장) {
  const 절=장.절.get('설계');
  if (!절) return;
  let 목록=false,울타리='',주석=false;
  for (const {글} of 장.줄들.slice(절.시작,절.끝)) {
    const 줄=글.trim();
    if (울타리) {
      if (줄.startsWith(울타리) && /^(```+|~~~+)$/.test(줄)) 울타리='';
      continue;
    }
    if (주석 || 줄.startsWith('<!--')) {
      주석=!줄.includes('-->');
      continue;
    }
    const 시작=/^(```+|~~~+)/.exec(줄);
    if (시작) { 울타리=시작[1]; continue; }
    if (/^#{1,6}\s/.test(줄)) 목록=/^###\s+바꿀 파일$/.test(줄);
    if (!목록) continue;
    const 행=/^[-*]\s+(새로|고침|이 저장소|고치지 않음)(\s*\([^:]*\)|,\s*[^:]+)?\s*:\s*(.+)$/.exec(줄);
    if (!행) continue;
    const 금지=행[1]==='고치지 않음',설명=(행[2]??'').replace(/이 저장소/g,'');
    if (/저장소|SYNK-talk/.test(설명) || (!금지 && /제외|금지|않음/.test(설명))) continue;
    yield {본문:행[3],금지};
  }
}

function 설계경로(본문,금지) {
  const 결과=[];
  let 앞폴더='',끝=0;
  for (const 토큰 of 본문.matchAll(/\x60([^\x60]+)\x60/g)) {
    const 경로=토큰[1].replace(/^\.\//,'');
    const 사이=본문.slice(끝,토큰.index),뒤=본문.slice(토큰.index+토큰[0].length);
    if (!금지 && /^(?:처럼|의 방식|[을를] 참고|와 비교|과 비교)/.test(뒤)) { 앞폴더=''; continue; }
    if (금지 && /^의\s*(?:출력 형식|입력 형식|동작|내용 중|인터페이스)/.test(뒤)) { 앞폴더=''; continue; }
    if (/^\.?[\p{L}\p{N}_-]+\/[^\s:\\*?"<>|]*$/u.test(경로) && !경로.includes('..') && !경로.includes('//')) {
      결과.push(경로);
      앞폴더=경로.slice(0,경로.lastIndexOf('/')+1);
    } else if (/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*\.[a-z0-9]+$/u.test(경로)) {
      // 'app.js(설명)와 i18n.mjs' 같은 나열만 바로 앞 파일의 폴더를 이어받는다.
      if (앞폴더 && /^\s*(?:\([^()]*\)\s*)?(?:와|과|,)\s*$/.test(사이)) 결과.push(앞폴더+경로);
      else {
        if (금지) 결과.push(경로);
        앞폴더='';
      }
    } else continue;
    끝=토큰.index+토큰[0].length;
  }
  return 결과;
}

export function 작업범위(장,파일) {
  const 대상=[],설계=[],제외=[];
  for (const 이름 of ['만들 것','완료 조건']) {
    const 절=장.절.get(이름);
    if (!절) continue;
    for (const 줄 of 장.줄들.slice(절.시작,절.끝)) {
      for (const [,값] of 줄.글.matchAll(/\x60([^\x60]+)\x60/g)) {
        const 경로=값.replace(/^\.\//,'');
        if (!경로 || 경로.startsWith('/') || 경로.includes('..')) continue;
        대상.push(경로);
      }
    }
  }
  for (const {본문,금지} of 설계목록(장)) {
    (금지?제외:설계).push(...설계경로(본문,금지));
  }
  const 포함=(f,p)=>f===p || (p.endsWith('/') && f.startsWith(p));
  const 허용=[...대상,...설계].filter(p=>!p.endsWith('/') || p.split('/').length>=3);
  // 정확한 제외 경로는 항상 우선한다. 이름만 적은 제외는 다른 폴더에 명시한 변경까지 막지 않는다.
  return 파일.some(f=>허용.some(p=>포함(f,p)) && !제외.some(p=>포함(f,p)) &&
    (설계.includes(f) || !제외.some(p=>!p.includes('/') && f.endsWith('/'+p))));
}

// 훅이 상속한 다른 저장소 환경보다 확인 대상 사본을 우선한다.
function 조회환경() {
  const env={...process.env};
  for (const k of Object.keys(env)) {
    if (/^GIT_(?:DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|PREFIX|NAMESPACE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|GRAFT_FILE|SHALLOW_FILE|REPLACE_REF_BASE)$/i.test(k)) delete env[k];
  }
  return env;
}

export function 근거조회(뿌리) {
  const 캐시=new Map();
  let 원격,끝=Infinity;
  const 기준판=()=>원격??=git('rev-parse','--verify','refs/remotes/origin/master^{commit}').trim();
  function git(...a) {
    const 한도=Math.floor(Math.min(8000,끝-performance.now()));
    if (한도<1) throw Error('TIMEOUT');
    return execFileSync('git',['--no-replace-objects',...a],{cwd:뿌리,env:조회환경(),encoding:'utf8',timeout:한도,windowsHide:true,
      maxBuffer:2*1024*1024,stdio:['ignore','pipe','ignore']});
  }
  function 커밋(hash) {
    const [head,...body]=git('show','-s','--format=%H %ct %P%n%B',hash+'^{commit}','--').split('\n');
    const [sha,sec,...parents]=head.trim().split(' ');
    if (!/^[0-9a-f]{40}$/.test(sha) || !sha.startsWith(hash) || !/^\d+$/.test(sec) || parents.length>1) return null;
    const 기준=기준판();
    try { git('merge-base','--is-ancestor',sha,기준); }
    catch(e) { if (e.status===1) return null; throw e; }
    const 파일=git('diff-tree','--root','--no-renames','--no-ext-diff','--no-textconv','-r','-z','--no-commit-id',
      '--numstat','--diff-filter=AM',sha,'--').split('\0')
      .flatMap(line=>{
        const m=/^(\d+)\t(\d+)\t([^\r\n\t]+)$/.exec(line);
        if (!m || !(+m[1]+ +m[2]) || /^docs\/(?:_ops|오리진\/판)\//.test(m[3])) return [];
        return [m[3]];
      });
    return {sha,ms:Number(sec)*1000,본문:body.join('\n'),파일,작업:new Map()};
  }
  const 조회=(hash,r)=>{
    if (!/^[0-9a-f]{7,40}$/.test(hash) || !/^[a-zA-Z0-9-]+$/.test(r.id)) return null;
    try {
      if (!캐시.has(hash)) 캐시.set(hash,커밋(hash));
      const v=캐시.get(hash);
      if (!v) return null;
      if (!v.본문.includes(표식(r.코드))) return {사유:'추천 표식 없음'};
      if (!v.작업.has(r.id)) {
        const file='docs/오리진/판/'+r.id+'.md';
        const 장=판.장풀기(git('show',v.sha+':'+file),file);
        v.작업.set(r.id,작업범위(장,v.파일));
      }
      return v.작업.get(r.id)?{sha:v.sha,ms:v.ms}:{사유:'작업 범위의 파일 변경 미확인'};
    } catch { return null; }
  };
  // 외부 세션은 표식이 없어도 작업 반영 여부만 따로 확인한다. 조회 결과를 곧바로 적용으로 세지 않는다.
  조회.별도=(한도)=>{
    끝=한도;
    const 판읽기=(id,sha=기준판())=>{
      if (!/^[A-Za-z0-9-]+$/.test(id)) throw Error('INVALID_ID');
      const file='docs/오리진/판/'+id+'.md';
      return 판.장풀기(git('show',sha+':'+file),file);
    };
    return {판읽기:id=>판읽기(id),변경(hash,id) {
      if (!/^[0-9a-f]{7,40}$/.test(hash)) return null;
      if (!캐시.has(hash)) {
        try { 캐시.set(hash,커밋(hash)); }
        catch (e) {
          if (e.status!==128) throw e;
          try { git('rev-parse','--quiet','--verify',hash+'^{commit}'); }
          catch (err) { if (err.status===1) return null; throw err; }
          throw e;
        }
      }
      const v=캐시.get(hash);
      if (!v) return null;
      let 장;
      try { 장=판읽기(id,v.sha); }
      catch (e) {
        if (e.status===128 && !git('ls-tree',v.sha,'--','docs/오리진/판/'+id+'.md')) return null;
        throw e;
      }
      const 파일=v.파일.filter(f=>작업범위(장,[f]));
      if (!파일.length) return null;
      return {sha:v.sha,ms:v.ms,본문:v.본문,장,파일,
        지문(f) {
          if (!파일.includes(f)) throw Error('INVALID_FILE');
          const 원본=git('show',v.sha+':'+f);
          if (원본.includes('\uFFFD')) return null;
          return createHash('sha256').update(원본.replaceAll('\r\n','\n')).digest('hex');
        }};
    },끝내기(){ 끝=Infinity; }};
  };
  return 조회;
}

// 판에 적기 줄이 없을 때도 같은 표식과 실제 변경이 모두 남은 커밋을 찾는다. 자동 채택하지 않는다.
export function 누락대조(root,rows,ms,확인) {
  const 후보=new Map(), 끝=performance.now()+25000;
  if (!rows.length) return {후보,상태:'대상 없음'};
  let 상태='정상';
  try {
    const since=Math.floor(Math.min(...rows.map(x=>x.처음))/1000);
    const log=execFileSync('git',['--no-replace-objects','log','--fixed-strings','--grep=[판단 ',
      '--no-merges','-n','81','--since-as-filter=@'+since,'--format=%H%x00%B%x00','refs/remotes/origin/master','--'],
      {cwd:root,env:조회환경(),encoding:'utf8',timeout:10000,maxBuffer:1048576,windowsHide:true,stdio:['ignore','pipe','ignore']}).split('\0');
    const 찾을것=new Map(rows.map(x=>[x.코드,x]));
    for (let i=0;i+1<log.length;i+=2) {
      if (i>=160 || performance.now()>=끝) { 상태='일부 확인 필요'; break; }
      for (const [,code] of log[i+1].matchAll(/\[판단 ([0-9a-f]{16})\]/g)) {
        const x=찾을것.get(code);
        if (!x) continue;
        if (performance.now()>=끝) { 상태='일부 확인 필요'; break; }
        const v=확인(log[i].trim(),x);
        if (!v) { 상태='일부 확인 필요'; continue; }
        if (!v.sha || !(v.ms>=x.처음 && v.ms<=ms)) continue;
        후보.set(x.id+'/'+code,v.sha); 찾을것.delete(code);
      }
    }
  } catch { 상태='조회 실패'; }
  return {후보,상태};
}

export function 판단효과(일별,장들,ms,뿌리,사례표,표시,기준날) {
  const 이력=new Map();
  const 지적=운영반복(뿌리,장들.map(p=>p.id),날짜(ms-13*86400000),ms,이력);
  const 확인=근거조회(뿌리);
  const 집계=효과집계(일별,장들,ms,{확인,이력,사례표,표시,기준날});
  let 판단일별=[];
  try { 판단일별=기록조회(ms).일별; } catch { /* 원본을 읽지 못하면 모델을 추측하지 않는다. */ }
  const 날짜표=추천날짜표(집계,일별,판단일별,ms,지문);
  const 다른세션=다른세션대조(집계,장들,뿌리,ms,확인,날짜표,표시);
  const 사용=기여집계(집계,장들,일별,판단일별,ms,지문,rows=>누락대조(뿌리,rows,ms,확인),이력,지적.상태,날짜표);
  return {...집계,...사용,다른세션,지적자료:지적.상태};
}
