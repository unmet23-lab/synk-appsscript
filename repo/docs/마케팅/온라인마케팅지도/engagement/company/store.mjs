import {workspaceAccess} from './workspace-access.mjs';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv, scryptSync, scrypt, timingSafeEqual } from 'node:crypto';
import { createConcurrencyGuard } from './request-security.mjs';

export const now = () => new Date().toISOString();
export const hash = value => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function passwordHash(password) {
  validatePassword(password);
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password,salt,64).toString('hex');
}
const passwordWork=createConcurrencyGuard(4);
const derive=(password,salt)=>passwordWork(()=>new Promise((resolve,reject)=>scrypt(password,salt,64,(error,key)=>error?reject(error):resolve(key))));
const inputError=message=>Object.assign(new Error(message),{status:400});
function validatePassword(password){if(typeof password!=='string'||password.length<9||password.length>256)throw inputError('비밀번호는 9~256자로 입력해 주세요.');}
// Synchronous hashing above is for offline setup/fixtures. HTTP mutations use
// this bounded asynchronous variant and never run scryptSync on a request.
export async function passwordHashAsync(password){validatePassword(password);const salt=randomBytes(16).toString('hex');return salt+':'+(await derive(password,salt)).toString('hex');}
export async function passwordMatches(password, stored) {
  if (typeof password !== 'string' || password.length > 256) return false;
  const valid=typeof stored==='string'&&/^[0-9a-f]{32}:[0-9a-f]{128}$/i.test(stored);
  const [salt,key]=(valid?stored:'0'.repeat(32)+':'+ '0'.repeat(128)).split(':');
  const actual=await derive(password,salt);
  return valid&&timingSafeEqual(actual,Buffer.from(key,'hex'));
}
export function publicUser(user) {
  if (!user) return null;
  const {passwordHash:_,...safe} = user;
  return {...safe,workspaceAccess:workspaceAccess(user)};
}
// Kinds read by one field far more often than in full get a partial expression index per field (allWhere below).
const INDEXED={socialPublishJobs:['postId','status','channelId']};
// 직원 자료는 기존 kind 색인 안에서 SQLite가 소유자와 회사를 가른다. 운영 DB에 새 색인을 만들지 않는다.
const FILTERABLE={
  ...INDEXED,
  posts:['channelId'],
  snapshots:['postId'],
  channelSnapshots:['channelId'],
  companyWork:['ownerId','company'],
  staffStories:['ownerId'],
  staffStoryInquiries:['ownerId','storyId'],
  // PATH 상담함(path-cases.mjs): 학생 한 사람의 건과 접수 줄만 고른다. 새 색인은 만들지 않는다.
  pathCases:['synkUserId'],
  pathCaseIntake:['synkUserId'],
};
// 답글함(1만 5천 줄)과 답장 시도는 여러 작업이 15초마다 통째로 훑는다. 부를 때마다 SQLite가 모두 읽어 정렬하고 다시 푸는 동안
// 앱이 1초 가까이 멈춰 모든 화면이 기다렸다(2026-12-22). 이 종류들만 얼린 줄을 메모리에 한 벌 들고 있는다.
// 뒤에 적은 것은 들고 있을 때 빼는 칸이다. 게시 링크 확인은 줄마다 지난 결과 50개(history)가 붙어 모두 16MB인데, 화면은 마지막 결과만
// 쓴다. 종 알림과 자동화 상태가 부를 때마다 이것을 두 번씩 풀어 1.8초 멈췄다(2026-12-23). 이력이 필요한 곳은 get으로 읽는다.
// 게시물 성과 기록(6.5MB)은 매분 도는 두 일이 같은 순간에 따로 통째로 읽었다. 자동화 알림 기록은 매분 모두 풀고 다시 한 줄씩 읽었다.
// 외부 통계 관측(25MB)과 하루 숫자(15MB)는 성과 화면과 관리 화면을 열 때마다 통째로 읽었다(2026-12-23).
const VIEWED=new Map([['socialInbox',[]],['socialReplyAttempts',[]],['publicationLinkChecks',['history']],['postPerformanceEntries',[]],['automationNotificationStates',[]],['externalMetricObservations',[]],['snapshots',[]],['channelSnapshots',[]]]);
// 수집 기록(10만 줄, 135MB)은 작업실의 모든 화면이 열릴 때마다 최신 100개를 고르려고 전부 훑었다. 줄이 커서 고르는 데 쓰는 칸만 남긴 작은 줄로 든다.
// 고른 뒤 온전한 줄은 get으로 읽는다. latestIn은 이 칸들로 고를 수 있으면 메모리에서 고른다.
const PICKED=new Map([['runs',['id','channelId','startedAt','status']]]);
export const VIEWED_KINDS=[...VIEWED.keys(),...PICKED.keys()];
const freeze=value=>{if(value&&typeof value==='object'){for(const key in value)freeze(value[key]);Object.freeze(value);}return value;};
const viewed=(kind,text)=>{const row=JSON.parse(text),picked=PICKED.get(kind);if(picked)return freeze(Object.fromEntries(picked.filter(field=>field in row).map(field=>[field,row[field]])));for(const field of VIEWED.get(kind))delete row[field];return freeze(row);};
export class Store {
  #statements=new Map();
  #statement(sql){let prepared=this.#statements.get(sql);if(!prepared){prepared=this.db.prepare(sql);this.#statements.set(sql,prepared);}return prepared;}
  constructor(directory) {
    mkdirSync(directory,{recursive:true,mode:0o700});
    this.directory=directory;
    this.bootId=randomUUID();
    const keyFile=join(directory,'encryption.key');
    if (!existsSync(keyFile)) {
      if (existsSync(join(directory,'company.sqlite'))) throw Object.assign(new Error('기존 회사 데이터의 암호화 키가 없습니다. 백업의 원래 키를 함께 복구해 주세요.'),{code:'SYNK_ENCRYPTION_KEY_MISSING'});
      writeFileSync(keyFile,randomBytes(32),{flag:'wx',mode:0o600});
    }
    this.key=readFileSync(keyFile);
    if(this.key.length!==32) throw new Error('암호화 키 파일을 확인해 주세요.');
    this.db=new DatabaseSync(join(directory,'company.sqlite'));
    // secure_delete=ON: every write zeroes the cells and the whole pages it frees, so a deleted row (an erased inquiry) leaves no copy
    // on a page that a later merge frees. FAST would leave those pages as they were. A page rebuilt while balancing can still keep
    // old bytes in its unused middle; only VACUUM clears those (deploy/free-space).
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;');
    this.db.exec(`CREATE TABLE IF NOT EXISTS documents (kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(kind,id));
      CREATE TABLE IF NOT EXISTS credentials (id TEXT PRIMARY KEY, ciphertext TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, purpose TEXT NOT NULL, userId TEXT, body TEXT NOT NULL, expiresAt TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS token_expiry ON tokens(expiresAt);`);
    for(const [kind,fields] of Object.entries(INDEXED))for(const field of fields)this.db.exec(`CREATE INDEX IF NOT EXISTS documents_${kind}_${field} ON documents(json_extract(body,'$.${field}')) WHERE kind='${kind}'`);
    if(!this.get('settings','company'))this.put('settings','company',{companyName:'SYNK',enabled:true,hourKst:9,hoursKst:[9,21]});
    this.#statement('DELETE FROM tokens WHERE expiresAt < ?').run(now());
  }
  // readScope(fn): during one synchronous build, repeated get/all of a document skip SQLite. Only the stored
  // JSON text is remembered and every read still returns a fresh object; any write or rollback forgets it all.
  #scope=null;
  readScope(fn){if(this.#scope)return fn();this.#scope={get:new Map(),all:new Map(),where:new Map()};try{return fn();}finally{this.#scope=null;}}
  #forget(){if(this.#scope){this.#scope.get.clear();this.#scope.all.clear();this.#scope.where.clear();}}
  get(kind,id) { if(id==null)return null;const scope=this.#scope,key=scope&&kind+'\u0000'+id;if(scope?.get.has(key)){const body=scope.get.get(key);return body==null?null:JSON.parse(body);}const row=this.#statement('SELECT body FROM documents WHERE kind=? AND id=?').get(kind,id);if(scope)scope.get.set(key,row?row.body:null);return row?JSON.parse(row.body):null; }
  all(kind) { const scope=this.#scope;if(scope?.all.has(kind))return scope.all.get(kind).map(body=>JSON.parse(body));const rows=this.#statement('SELECT body FROM documents WHERE kind=? ORDER BY rowid').all(kind);if(scope)scope.all.set(kind,rows.map(x=>x.body));return rows.map(x=>JSON.parse(x.body)); }
  put(kind,id,body) { this.#forget();this.#bump(kind);const text=JSON.stringify(body);this.#statement('INSERT INTO documents(kind,id,body) VALUES (?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body').run(kind,id,text);this.#see(kind,id,text);return body; }
  // view(kind): all(kind)와 같은 줄을 같은 차례로 주지만(VIEWED에 적은 칸은 빼고, PICKED는 적은 칸만) SQLite를 다시 읽지 않는다. viewOne은 그 가운데 한 줄, viewMany는 한 시점의 여러 줄(id → 줄, 없는 줄은 뺀다)이다. 받은 줄은 모두가 함께 쓰는 얼린 객체라 고칠 수 없다.
  // 고쳐서 저장할 줄은 get으로 새로 읽거나 {...row}로 옮겨 쓴다. put과 remove가 그 줄만 바꾸고, 되돌린 거래가 손댄 종류와
  // 다른 연결이 DB를 바꾼 때(data_version)는 버리고 다음에 새로 읽는다. db로 documents를 직접 고치는 코드는 이 종류들을 건드리지 않는다.
  #views=new Map();
  #viewVersion=null;
  // 거래 안에서 바뀐 종류. 넣기와 고치기는 앞의 줄을 적어 두었다가 되돌릴 때 그 줄만 되돌린다. 지운 줄은 차례를 되살릴 수 없어(null) 통째로 버리고 새로 읽는다.
  #touched=null;
  #see(kind,id,text){
    const rows=this.#views.get(kind);if(!rows)return;id=String(id);
    if(text===undefined){if(rows.delete(id))this.#touched?.set(kind,null);return;}
    if(this.#touched&&this.#touched.get(kind)!==null){if(!this.#touched.has(kind))this.#touched.set(kind,[]);this.#touched.get(kind).push([id,rows.get(id)]);}
    rows.set(id,viewed(kind,text));
  }
  #undo(touched){
    for(const [kind,changes] of touched){
      const rows=this.#views.get(kind);if(!rows)continue;if(!changes){this.#views.delete(kind);continue;}
      for(const [id,row] of changes.reverse())if(row===undefined)rows.delete(id);else rows.set(id,row);
    }
  }
  #viewRows(kind){
    if(!VIEWED.has(kind)&&!PICKED.has(kind))throw new Error('메모리에 들고 있는 종류가 아니에요: '+kind);
    const version=this.outsideVersion();
    if(version!==this.#viewVersion){this.#views.clear();this.#viewVersion=version;}
    let rows=this.#views.get(kind);
    if(!rows){
      // 한 줄씩 읽어 옮긴다. 135MB를 글자로 모두 들었다가 푸는 순간의 메모리를 아낀다.
      rows=new Map();for(const row of this.#statement('SELECT id,body FROM documents WHERE kind=? ORDER BY rowid').iterate(kind))rows.set(row.id,viewed(kind,row.body));
      this.#views.set(kind,rows);this.#touched?.set(kind,null);
    }
    return rows;
  }
  view(kind){return [...this.#viewRows(kind).values()];}
  // pick이 고른 줄을 저장한 열쇠를 준다. 고쳐서 저장할 줄은 본문의 id가 아니라 이 열쇠로 다시 읽고 이 열쇠에 저장한다.
  viewKeys(kind,pick){const keys=[];for(const [id,row] of this.#viewRows(kind))if(pick(row))keys.push(id);return keys;}
  viewOne(kind,id){return id==null?null:this.#viewRows(kind).get(String(id))??null;}
  viewMany(kind,ids){const rows=this.#viewRows(kind),found=new Map();for(const id of ids){const row=id==null?null:rows.get(String(id));if(row)found.set(id,row);}return found;}
  // Filter in SQLite and keep insertion order. Only the matched document bodies are parsed here.
  allWhere(kind,field,values,{present}={}) {if(!FILTERABLE[kind]?.includes(field))throw new Error('색인 또는 필터 조회에 등록되지 않은 항목이에요: '+kind+'.'+field);if(present!==undefined&&!/^[A-Za-z][A-Za-z0-9]*$/.test(present))throw new Error('조회 항목 이름을 확인해 주세요.');
    const list=[...new Set((Array.isArray(values)?values:[values]).filter(v=>v!=null).map(String))];if(!list.length)return [];
    // Indexed fields use individual seeks. For other fields, test all requested values in one pass over the kind.
    const onePass=list.length>1&&!INDEXED[kind]?.includes(field);
    const condition=onePass?'IN (SELECT value FROM json_each(?))':'= ?';
    const sql=`SELECT rowid AS r,body FROM documents WHERE kind='${kind}' AND json_extract(body,'$.${field}') ${condition}${present?` AND json_extract(body,'$.${present}') IS NOT NULL`:''} ORDER BY rowid`;
    const scope=this.#scope,key=scope&&sql+'\u0000'+JSON.stringify(list);if(scope?.where.has(key))return scope.where.get(key).map(body=>JSON.parse(body));
    const statement=this.#statement(sql);
    let rows;
    if(onePass)rows=statement.all(JSON.stringify(list));
    else if(list.length===1)rows=statement.all(list[0]);
    else rows=list.flatMap(value=>statement.all(value)).sort((a,b)=>a.r-b.r);
    if(scope)scope.where.set(key,rows.map(x=>x.body));
    return rows.map(x=>JSON.parse(x.body));}
  // id를 「<앞 번호>:<시각>」으로 짓는 종류에서 앞 번호가 같은 줄만 열쇠 범위로 읽는다. 종류 전체를 훑지 않는다. 차례는 id 순이다.
  // 앞 번호에도 「:」가 들 수 있어 다른 번호의 줄이 섞여 올 수 있다. 부르는 쪽이 줄에 적힌 번호를 다시 본다.
  under(kind,prefix){return this.#statement('SELECT body FROM documents WHERE kind=? AND id>=? AND id<? ORDER BY id').all(kind,prefix+':',prefix+';').map(row=>JSON.parse(row.body));}
  // How many times this process wrote a kind: a cheap way to tell whether anything of that kind changed.
  #generation=new Map();
  #writeSeq=0;
  #bump(kind){this.#generation.set(kind,(this.#generation.get(kind)||0)+1);this.#writeSeq++;}
  generation(kind){return this.#generation.get(kind)||0;}
  // 다른 연결이 이 DB를 바꾸면 달라지는 번호. 이 연결이 쓴 것은 generation이 센다.
  outsideVersion(){return this.#statement('PRAGMA data_version').get().data_version;}
  dataVersion(){return `${this.bootId}:${this.#writeSeq}`;}
  count(kind) { return this.#statement('SELECT COUNT(*) AS count FROM documents WHERE kind=?').get(kind).count; }
  createdBefore(kind,iso) { return this.#statement("SELECT id, json_extract(body,'$.createdAt') AS createdAt FROM documents WHERE kind=? AND json_extract(body,'$.createdAt')<?").all(kind,iso); }
  remove(kind,id) {if(id==null)return;this.#forget();this.#bump(kind);this.#statement('DELETE FROM documents WHERE kind=? AND id=?').run(kind,id);this.#see(kind,id);}
  // 보관 기한 정리처럼 많은 행을 지울 때 전부 읽지 않고 SQLite가 고른다. condition은 코드에 적은 고정 SQL만 받는다(사용자 입력 금지).
  // 메모리에 들고 있는 종류는 지운 줄만 함께 뺀다. 통째로 버리면 다음에 여는 화면이 전부 다시 읽느라 멈춘다.
  removeWhere(kind,condition,...params) {
    const sql=`DELETE FROM documents WHERE kind=? AND (${condition})`,rows=this.#views.get(kind);
    const removed=rows?this.#statement(sql+' RETURNING id').all(kind,...params):null,count=removed?removed.length:Number(this.#statement(sql).run(kind,...params).changes);
    // 지운 줄이 없으면 아무것도 바뀌지 않았다. 나눠 훑는 정리가 판 번호를 올려 화면들이 헛되이 다시 읽게 하지 않는다.
    if(!count)return 0;
    this.#forget();this.#bump(kind);if(removed){this.#touched?.set(kind,null);for(const {id} of removed)rows.delete(id);}
    return count;
  }
  // 메모리에 들고 있는 종류에서 pick이 고른 줄만 조건을 다시 확인하며 지운다. 종류 전체를 SQLite로 훑지 않는다.
  removeViewed(kind,pick,condition,...params) {
    const ids=this.viewKeys(kind,pick);
    return ids.length?this.removeWhere(kind,`id IN (SELECT value FROM json_each(?)) AND (${condition})`,JSON.stringify(ids),...params):0;
  }
  // 줄이 아주 많은 종류를 한 번에 rows줄씩만 훑어 지운다. 훑은 마지막 id를 주고(그 뒤부터 이어서 부른다), 더 없으면 null을 준다.
  // condition은 removeWhere처럼 코드에 적은 고정 SQL만 받는다.
  sweepWhere(kind,after,rows,condition,...params) {
    const last=this.#statement('SELECT id FROM documents WHERE kind=? AND id>? ORDER BY id LIMIT 1 OFFSET ?').get(kind,after,rows-1)?.id;
    const range=last===undefined?'id>?':'id>? AND id<=?',bounds=last===undefined?[after]:[after,last];
    const removed=this.removeWhere(kind,`${range} AND (${condition})`,...bounds,...params);
    return {removed,after:last??null};
  }
  // field 값이 values 중 하나인 행을 orderField 내림차순으로 limit개만 읽는다(전체를 읽어 정렬하지 않음).
  latestIn(kind,field,values,orderField,limit) {
    for(const name of [field,orderField])if(!/^[A-Za-z][A-Za-z0-9]*$/.test(name))throw new Error('조회 항목 이름을 확인해 주세요.');
    const picked=PICKED.get(kind);
    if(picked?.includes(field)&&picked.includes(orderField)){
      // 아래 SQL과 같은 차례다: 글자가 숫자보다 크고 빈 값이 가장 작으며, 같은 값끼리는 id 순이다. 온전한 줄은 본문의 id가 아니라 저장한 열쇠로 다시 읽는다.
      const wanted=new Set([...values].map(String)),rank=value=>value==null?0:typeof value==='string'?2:1;
      const newest=([i,a],[j,b])=>{const x=a[orderField],y=b[orderField];return rank(y)-rank(x)||(x<y?1:x>y?-1:i<j?-1:1);};
      const fits=row=>row?.[field]!=null&&wanted.has(String(row[field]));
      // 고른 뒤 온전한 줄을 읽는 사이 다른 연결이 바꿨으면 다시 고른다. 두 번 다 바뀌었으면 아래 SQL 한 번으로 고른다.
      for(let tries=0;tries<2;tries++){
        const found=[...this.#viewRows(kind)].filter(([,row])=>fits(row)).sort(newest).slice(0,limit).map(([id])=>this.get(kind,id)).filter(fits);
        if(this.outsideVersion()===this.#viewVersion)return found;
        this.#forget();
      }
    }
    return this.#statement(`SELECT body FROM documents WHERE kind=? AND json_extract(body,'$.${field}') IN (SELECT value FROM json_each(?)) ORDER BY json_extract(body,'$.${orderField}') DESC LIMIT ?`).all(kind,JSON.stringify([...values].map(String)),limit).map(row=>JSON.parse(row.body));
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');const touched=this.#touched=new Map();
    try{const result=fn();this.db.exec('COMMIT');return result;}
    catch(e){this.#forget();this.#undo(touched);this.db.exec('ROLLBACK');throw e;}
    finally{this.#touched=null;}
  }
  encrypt(value) {const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',this.key,iv);const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64');}
  decrypt(value) {const data=Buffer.from(value,'base64'),cipher=createDecipheriv('aes-256-gcm',this.key,data.subarray(0,12));cipher.setAuthTag(data.subarray(12,28));return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString());}
  setSecret(id,value) {this.#statement('INSERT INTO credentials VALUES (?,?) ON CONFLICT(id) DO UPDATE SET ciphertext=excluded.ciphertext').run(id,this.encrypt(value));}
  secret(id) {const row=this.#statement('SELECT ciphertext FROM credentials WHERE id=?').get(id);return row?this.decrypt(row.ciphertext):null;}
  deleteSecret(id) {this.#statement('DELETE FROM credentials WHERE id=?').run(id);}
  mint(purpose,userId,body={},minutes=30) {const value=token();this.#statement('INSERT INTO tokens VALUES (?,?,?,?,?)').run(hash(value),purpose,userId,JSON.stringify(body),new Date(Date.now()+minutes*60000).toISOString());return value;}
  readToken(value,purpose) {if(typeof value!=='string'||value.length>200)return null;const row=this.#statement('SELECT * FROM tokens WHERE hash=? AND purpose=? AND expiresAt>?').get(hash(value),purpose,now());return row?{...row,body:JSON.parse(row.body)}:null;}
  consume(value,purpose) {return this.transaction(()=>{const row=this.readToken(value,purpose);if(row)this.#statement('DELETE FROM tokens WHERE hash=?').run(hash(value));return row;});}
  revokeUser(userId) {this.#statement('DELETE FROM tokens WHERE userId=?').run(userId);}
  // One purpose only, e.g. the unused password-reset links of a user, leaving that user's sessions alone.
  revokeTokens(userId,purpose) {this.#statement('DELETE FROM tokens WHERE userId=? AND purpose=?').run(userId,purpose);}
  createUser({email,name,role='member',password,teamId=null}) {
    email=String(email||'').trim().toLowerCase();name=String(name||'').trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!name||name.length>80)throw inputError('이름과 이메일을 확인해 주세요.');
    if(this.all('users').some(u=>u.email===email))throw inputError('이미 등록된 이메일이에요.');
    if(!['admin','manager','member','viewer'].includes(role))throw inputError('크루 역할을 확인해 주세요.');
    const id=randomUUID();
    return this.put('users',id,{id,email,name,role,teamId,active:true,passwordHash:password?passwordHash(password):null,createdAt:now()});
  }
  close(){this.#views.clear();this.#statements.clear();this.db.close();}
}
