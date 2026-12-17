// 담당을 바꾸거나 조회만으로 판에 기록하지 않는다. 담당자가 적은 원격 판의 근거만 센다.
import {createHash} from 'node:crypto';

export const 맡음=e=>e?.종류==='상태' && e.상태==='보류' && /^판 밖에서 만든다\s*[:：]/.test(e.글??'');
export function 다른담당(장) {
  if (장?.머리?.상태!=='보류') return;
  const e=장.전체기록?.findLast(x=>x.종류==='상태');
  if (맡음(e) && Number.isFinite(e.ms) && e.누가?.trim()) return e;
}
export const 추천대상=장=>['설계중','기획됨','만드는중'].includes(장?.머리?.상태)||!!다른담당(장);
const 담당키=(id,e)=>createHash('sha256').update(JSON.stringify([id,e.ms,e.누가,e.글])).digest('hex').slice(0,16);
const 날짜=t=>new Date(t+32400000).toISOString().slice(0,10);
const 코드식=/^[a-f0-9]{16}$/;

export function 다른세션기록(장,근거,기준,ms) {
  const 담당=다른담당(장);
  if (!담당 || 담당.ms>ms || !기준?.날 || !근거?.length) return;
  const codes=[...new Set(근거.map(x=>x.코드))];
  if (!codes.every(x=>코드식.test(x))) return;
  const key=담당키(장.id,담당);
  return {조회문구:'별도조회 '+key+' '+기준.날+' '+ms+' '+codes.join(','),
    미채택문구:codes.map(c=>'별도미채택 '+key+' '+c),
    검수문구:'별도검수 '+key+' <커밋> <수정횟수>',
    안내:'실제로 받은 담당자만 보류 때와 같은 이름으로 적습니다. 쓴 추천은 판단근거의 커밋표식과 적용문구를 남깁니다. 검수를 마친 뒤 수정한 회차 수를 확인할 수 있을 때만 검수문구를 적습니다.'};
}

// 구현과 다른 세션 모두 같은 원본과 새벽 마감 시각을 사용한다.
export function 조회일치(날,t,시작,e,날별,ms) {
  const 원본=날별.get(날);
  if (!원본 || !(t>=시작 && t>=원본.연결 && t<e.ms+60000 && t<=ms)) return false;
  return 날===날짜(t) || ((t+32400000)%86400000<245*60000 && 날===날짜(t-86400000)
    && !(날별.get(날짜(t))?.연결<=t));
}

function 수정기록(회,키,x,ms) {
  const 횟수=new Set();
  for (const e of 회.기록) {
    if (e.누가!==회.담당.누가 || e.ms+60000<=x.커밋시각 || e.ms>ms) continue;
    const m=/^별도검수 ([a-f0-9]{16}) ([a-f0-9]{7,40}) (0|[1-9]\d{0,3})$/.exec(e.글);
    if (m && m[1]===키 && x.커밋.startsWith(m[2])) 횟수.add(Number(m[3]));
  }
  return 횟수.size===1?[...횟수][0]:null;
}

// 이관과 재보류를 넘어 한 회차의 전달과 다른 회차의 반영을 연결하지 않는다.
export function 별도사용(x,구간,적용,날별,ms) {
  let 최초,거절=false;
  for (const 회 of 구간) {
    if (!회.담당.누가?.trim()) continue;
    const 키=담당키(x.id,회.담당);
    let 조회;
    for (const e of 회.기록) {
      if (e.누가!==회.담당.누가) continue;
      const m=/^별도조회 ([a-f0-9]{16}) (\d{4}-\d\d-\d\d) (\d{13}) ([a-f0-9]{16}(?:,[a-f0-9]{16})*)$/.exec(e.글);
      if (m && m[1]===키 && m[4].split(',').includes(x.코드) && 조회일치(m[2],Number(m[3]),회.시작,e,날별,ms)) {
        조회??={기준일:m[2],시각:Number(m[3])};
        최초??=조회;
      }
      if (!조회) continue;
      if (e.글==='별도미채택 '+키+' '+x.코드) 거절=true;
      if (e===적용 && 조회.시각<=x.커밋시각)
        return {...조회,전달:true,채택:true,상태:'채택',수정횟수:수정기록(회,키,x,ms)};
    }
  }
  const 상태=적용?'채택 경로 미확인':최초?(x.상태==='철회'?'철회':거절?'검토 후 미채택':'조회 후 결정 미확인'):'조회 여부 미확인';
  return {...최초,전달:!!최초,채택:false,상태,수정횟수:null};
}
