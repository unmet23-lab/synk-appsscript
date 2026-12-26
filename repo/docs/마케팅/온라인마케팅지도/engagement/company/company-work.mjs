import {randomUUID,createHash} from 'node:crypto';
import {hasWorkspaceFeature,requireWorkspaceFeature,workspaceAccess} from './workspace-access.mjs';

const definitions={PATH:{feature:'path',title:'상담·정착 업무'},SHIFT:{feature:'lectures',title:'강의'}};
const koreanDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
export function createCompanyWork({store,clock=()=>new Date().toISOString()}){
  function current(actor,company,write=false){
    const definition=Object.hasOwn(definitions,company)?definitions[company]:null,user=actor&&store.get('users',actor.id);
    if(!definition)throw fail('업무 공간을 찾지 못했어요.',404);
    requireWorkspaceFeature(user,definition.feature);
    if(write&&user.role==='viewer')throw fail('보기 전용 계정이에요.',403);
    return user;
  }
  const manager=(user,company)=>user.role==='admin'||workspaceAccess(user).memberships.some(row=>row.company===company&&row.role==='manager');
  const allowed=(user,row)=>row.ownerId===user.id||manager(user,row.company);
  function workspace(actor,company){
    const user=current(actor,company);
    const rows=manager(user,company)
      ? store.allWhere('companyWork','company',company)
      : store.allWhere('companyWork','ownerId',user.id).filter(row=>row.company===company);
    const names=new Map([[user.id,user.name||'담당자']]);
    const items=rows.sort((a,b)=>Number(a.status==='done')-Number(b.status==='done')||(a.date||'9999').localeCompare(b.date||'9999')||b.updatedAt.localeCompare(a.updatedAt))
      .map(row=>{
        if(!names.has(row.ownerId))names.set(row.ownerId,store.get('users',row.ownerId)?.name||'담당자');
        return {...row,ownerName:names.get(row.ownerId)};
      });
    return {company,title:definitions[company].title,canWrite:user.role!=='viewer',items};
  }
  function mine(actor, { includeNote = false } = {}) {
    const user = actor && store.get('users', actor.id);
    if (!user || user.active === false) throw fail('먼저 회사 계정으로 로그인해 주세요.', 401);
    const companies = ['SHIFT', 'PATH'].filter(company => hasWorkspaceFeature(user, definitions[company].feature));
    const date = koreanDate.format(new Date(clock()));
    const items = companies.length ? store.allWhere('companyWork','ownerId',user.id)
      .filter(row => row.status === 'open' && companies.includes(row.company))
      .sort((a, b) => (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99') || a.id.localeCompare(b.id))
      .map(row => ({
        id: row.id, company: row.company, title: row.title, date: row.date || '', revision: row.revision,
        href: '/?tab=' + definitions[row.company].feature + '&workId=' + encodeURIComponent(row.id),
        ...(includeNote ? { note: row.note || '' } : {}),
      })) : [];
    return { companies, items, date, canAct: user.role !== 'viewer' };
  }
  function save(actor,company,id,input){
    return store.transaction(()=>{
      const user=current(actor,company,true),before=id?store.get('companyWork',id):null;
      if(!input||typeof input!=='object'||Array.isArray(input))throw fail('제목·일정·진행 상태를 확인해 주세요.');
      if(id&&(!before||before.company!==company||!allowed(user,before)))throw fail('이 업무를 수정할 수 없어요.',403);
      if(before&&input.revision!==before.revision)throw fail('그사이 업무가 바뀌었어요. 새로 불러와 주세요.',409);
      const title=typeof input.title==='string'?input.title.trim():'',rawNote=input.note===undefined?(before?.note??''):input.note,date=input.date===undefined?(before?.date??''):input.date,status=input.status===undefined?(before?.status??'open'):input.status;
      const note=typeof rawNote==='string'?rawNote.trim():rawNote;
      if(!title||title.length>160||typeof rawNote!=='string'||rawNote.length>2000||!['open','done'].includes(status)||typeof date!=='string'||date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))throw fail('제목·일정·진행 상태를 확인해 주세요.');
      const requestId=!id?input.requestId:null;
      if(requestId!=null&&(typeof requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)))throw fail('저장 요청을 확인할 수 없어요. 업무 목록을 새로 불러와 주세요.');
      const requestKey=requestId?company+':'+user.id+':'+requestId.toLowerCase():null;
      const fingerprint=requestKey?createHash('sha256').update(JSON.stringify([title,note,date,status])).digest('hex'):null;
      const priorRequest=requestKey?store.get('companyWorkCreates',requestKey):null;
      if(priorRequest){
        const saved=store.get('companyWork',priorRequest.itemId);
        if(priorRequest.fingerprint!==fingerprint||!saved||saved.company!==company||saved.ownerId!==user.id)throw fail('이미 처리한 저장 요청의 내용이 달라요. 업무 목록을 확인한 뒤 다시 작성해 주세요.',409);
        return {item:saved};
      }
      const at=clock(),row={id:before?.id||randomUUID(),company,ownerId:before?.ownerId||user.id,title,note,date,status,revision:(before?.revision||0)+1,createdAt:before?.createdAt||at,updatedAt:at};
      store.put('companyWork',row.id,row);
      if(requestKey)store.put('companyWorkCreates',requestKey,{itemId:row.id,fingerprint,createdAt:at});
      const auditId=randomUUID();store.put('audit',auditId,{id:auditId,userId:user.id,action:before?'company-work-updated':'company-work-created',subject:row.id,company,at});
      return {item:row};
    });
  }
  return {workspace,mine,save};
}
