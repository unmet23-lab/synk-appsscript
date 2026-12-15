// Runs in the operator's Windows session. No public route and no customer identifiers.
import {readFileSync,writeFileSync,mkdirSync,renameSync,rmSync,statSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import {operatorReport} from './solio-operator.mjs';

const source=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const template=()=>source('solio-operator.html');
const schema={freeMB:0,...operatorReport([],[])};
const integer=n=>Number.isSafeInteger(n)&&n>=0;
function valid(value,shape=schema){
  if(typeof shape==='number')return integer(value);
  if(!value||typeof value!=='object'||Array.isArray(value)!==Array.isArray(shape)||
      Object.keys(value).length!==Object.keys(shape).length)return false;
  return Object.keys(shape).every(k=>Object.hasOwn(value,k)&&(
    k==='eventMarks'?Array.isArray(value[k])&&value[k].every(integer):
    k==='day'?value[k]===shape[k]:valid(value[k],shape[k])));
}
// Only the two reviewed aggregation functions and the installed refund status reader run inside the company container.
export function reportSource(){
  const lib=source('solio-care-report.mjs'),analytics=source('solio-operator.mjs');
  if(!lib.includes('function bucket()')||!lib.includes('export function fromSnapshot('))throw Error('Report module changed');
  return analytics.replace("import {summarize} from './solio-care-report.mjs';",
    ()=>lib.slice(lib.indexOf('function bucket()'),lib.indexOf('export function fromSnapshot(')))
    .replace("from '../docs/","from './docs/")+
    '\nconsole.log(JSON.stringify(snapshotForOperator(process.argv[2])));';
}
export function readRequest(){
  const encoded=Buffer.from(reportSource()).toString('base64');
  return `import base64,json,pathlib,subprocess,shutil
node=json.loads(pathlib.Path('/etc/synk/ha/node.json').read_text())
root=pathlib.Path(node['companyVolume']).resolve(strict=True)
name='synk-company-company-1'
mounts=json.loads(subprocess.check_output(['docker','inspect','--format','{{json .Mounts}}',name],timeout=12))
paths=[pathlib.Path(m['Destination'])/'company.sqlite' for m in mounts if pathlib.Path(m['Source']).resolve()==root]
if len(paths)!=1 or not paths[0].is_absolute() or not (root/'company.sqlite').is_file(): raise ValueError()
r=subprocess.run(['docker','exec','-i','-w','/workspace',name,'node','--input-type=module','-',str(paths[0])],input=base64.b64decode('${encoded}'),capture_output=True,timeout=40,check=True)
data=json.loads(r.stdout)
def totals(v):
 if isinstance(v,list):return all(totals(x) for x in v)
 if isinstance(v,dict):return all(totals(x) for x in v.values())
 return type(v)==int
if set(data)!={'TEST','LIVE'} or not totals(data):raise ValueError()
data['freeMB']=shutil.disk_usage('/opt/synk/releases').free//1048576
print(json.dumps(data))
`;
}
export function transition(old,report,at){
  const ok=valid(report),previous=valid(old?.report)&&integer(old?.successAt)?old:null;
  const saved=ok?report:previous?.report??null;
  const snapshot={ok,checkedAt:at,successAt:ok?at:previous?.successAt||0,report:saved};
  const issues=[];
  if(!ok)issues.push('offline');
  else{
    const b=report.LIVE;
    if(b.exceptions||b.review||b.partial)issues.push('review-'+b.exceptions+'-'+b.review+'-'+b.partial);
    if(b.invalidAnswers)issues.push('survey-'+b.invalidAnswers);
    if(b.delayed)issues.push('delayed-'+b.delayed);
    if(report.freeMB<2048)issues.push('capacity');
  }
  const flag=issues.join('/');
  const incident=ok&&report.LIVE.incident||0;
  const prior=ok?old?.alert:old?.offlineAlert;
  const last=ok?old?.notifiedAt:old?.offlineAt;
  const prev=previous?.report.LIVE,b=ok&&report.LIVE;
  const seen=new Set(prev?.eventMarks);
  const change=!ok?flag!==prior:!prev||!prior||
    ['exceptions','review','partial','delayed','invalidAnswers'].some(k=>b[k]>prev[k])||
    (b.exceptions+b.delayed+b.review+b.partial>0&&
      (b.eventMarks.length?b.eventMarks.some(mark=>!seen.has(mark)):old.incident!==incident))||
    (report.freeMB<2048&&previous.report.freeMB>=2048);
  return {snapshot,flag,incident,notify:!!flag&&(change||!integer(last)||at-last>=86400000)};
}
function save(path,data){
  const temp=path+'.'+randomUUID()+'.new';
  try{writeFileSync(temp,data,{mode:0o600,flag:'wx'});renameSync(temp,path)}
  finally{rmSync(temp,{force:true})}
}
export function render(snapshot){
  const html=template();
  if(html.split('__SOLIO_SNAPSHOT__').length!==2)throw Error('Expected one data slot');
  return html.replace('__SOLIO_SNAPSHOT__',()=>JSON.stringify(snapshot,(key,value)=>key==='eventMarks'?undefined:value).replaceAll('<','\\u003c'));
}
function alertOwner(flag){
  const msg=flag==='offline'?'운영 자료를 읽지 못했습니다. 마지막 확인 시각을 확인해 주세요.':
    [flag.includes('display')?'운영 화면 저장에 실패했습니다.':'',flag.includes('survey')?'설문 집계를 확인해 주세요.':'',
     flag.includes('offline')?'운영 자료를 읽지 못했습니다.':'',flag.includes('review')?'확인할 거래가 있습니다.':'',flag.includes('delayed')?'30분을 넘긴 환불이 있습니다.':'',
     flag.includes('capacity')?'서버 저장 공간이 부족합니다.':''].filter(Boolean).join(' ');
  const ps=`$ErrorActionPreference='Stop'
[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom.XmlDocument,ContentType=WindowsRuntime] | Out-Null
$xml=[Windows.Data.Xml.Dom.XmlDocument]::new()
$xml.LoadXml('<toast><visual><binding template="ToastGeneric"><text>솔리오 운영 확인</text><text>${msg}</text></binding></visual></toast>')
$manager=[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe')
if ($manager.Setting.ToString() -ne 'Enabled') { throw 'unavailable' }
$manager.Show([Windows.UI.Notifications.ToastNotification]::new($xml))`;
  execFileSync(join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(ps,'utf16le').toString('base64')],
    {windowsHide:true,timeout:20000,stdio:'ignore'});
}
export async function poll(dir,fetchReport,notify,clock=Date.now){
  mkdirSync(dir,{recursive:true,mode:0o700});
  // Local SQLite releases the reservation even if this process is interrupted.
  const lock=new DatabaseSync(join(dir,'poll-lock.sqlite'));
  try{
    try{lock.exec('BEGIN IMMEDIATE')}catch(error){
      if(error.errcode===5)return {ok:true,skipped:true};
      throw error;
    }
    return await checkOnce(dir,fetchReport,notify,clock);
  }finally{lock.close()}
}
async function checkOnce(dir,fetchReport,notify,clock){
  const state=join(dir,'status.json');
  let old=null;
  try{old=JSON.parse(readFileSync(state,'utf8'))}catch{}
  let report,failure='invalid-report';
  try{report=await fetchReport()}catch(error){
    failure=error?.message==='Transport unavailable'||error?.code==='ENOENT'?'transport':'read';
  }
  const {snapshot,flag,incident,notify:needed}=transition(old,report,clock());
  if(!snapshot.ok)snapshot.failure=failure;
  let displayFailed=false;
  try{save(join(dir,'솔리오 운영 현황.html'),render(snapshot))}catch{displayFailed=true}
  let alert=flag,notifiedAt=(snapshot.ok?old?.notifiedAt:old?.offlineAt)||0;
  const displayAlert=displayFailed&&!old?.displayNotified;
  let notificationFailed=false;
  if(needed||displayAlert){
    try{
      await notify([needed?flag:'',displayAlert?'display':''].filter(Boolean).join('/'));
      if(needed)notifiedAt=snapshot.checkedAt;
    }catch{
      notificationFailed=true;
      if(needed){alert='';notifiedAt=0}
    }
  }
  save(state,JSON.stringify({...snapshot,
    incident:snapshot.ok?incident:old?.incident,
    alert:snapshot.ok?alert:old?.alert,notifiedAt:snapshot.ok?notifiedAt:old?.notifiedAt,
    offlineAlert:snapshot.ok?'':alert,offlineAt:snapshot.ok?0:notifiedAt,displayFailed,displayNotified:displayFailed&&!notificationFailed}));
  return {ok:snapshot.ok&&!displayFailed,displayFailed,alertAttempted:needed||displayAlert,notificationFailed};
}
async function main(){
  if(process.platform!=='win32'||process.argv.length!==3||process.argv[2]!=='--check')throw Error('Operator check required');
  const root=join(homedir(),'Documents','SYNK-appsscript');
  const dir=join(homedir(),'Documents','SYNK-보관함','SHIFT','솔리오_운영');
  const result=await poll(dir,async()=>{
    const modulePath=join(root,'.tmp','platform-ha-20261011','remote-app-current-v1.cjs');
    if(realpathSync(modulePath).toLowerCase()!==modulePath.toLowerCase()||!statSync(modulePath).isFile())throw Error('Transport unavailable');
    process.env.PATH=join(process.env.SystemRoot,'System32','OpenSSH')+';'+process.env.PATH;
    const remote=createRequire(import.meta.url)(modulePath);
    return remote('primary',readRequest(),72000);
  },alertOwner);
  console.log(JSON.stringify(result));
  if(!result.ok||result.notificationFailed)process.exitCode=1;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  main().catch(()=>{console.error('Solio operator check could not run');process.exitCode=1});

