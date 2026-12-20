'use strict';
// Read-only, pinned SSH status collector. --save writes one separate local health receipt.
const fs=require('fs'),os=require('os'),path=require('path');
const {probeTimed}=require('./probe.cjs');
const policy=require('../모델정책.js'),PROJECT='synk-bake-unmet27';
const NODES=[
 {role:'company',id:'6695198820229895670',name:'synk-company-1',zone:'asia-northeast3-a',privateIp:'10.77.0.2',alias:'synk-company-1',hostKey:'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIE1uuTot3Sx+b6VV+7YvI+9MztZOT8BTdvRHv8djNXBh',key:'synk_company_20261008'},
 // research = 자동화 노드 synk-auto-1(yuhobuilds 프로젝트, 2026-12-04에 synk-company-2를 대신함). 배포 계정(clasp)으로만 읽히고, 사설 주소는 대조하지 않는다.
 {role:'research',project:'project-8e081299-8708-4cc1-9aa',id:'2686786313402650558',name:'synk-auto-1',zone:'asia-northeast3-a',auth:'clasp',alias:'synk-auto',hostKey:'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJHx8dmsD1OQ39xcGOMH8pIXmKb6S7l5cDmTtIcsqJvb',key:'synk_auto'},
];
const READ=String.raw`import json,pathlib,subprocess,hashlib,datetime,urllib.request
def read(p):
 try:return json.loads(pathlib.Path(p).read_text())
 except (OSError,ValueError):return None
def meta(p):return urllib.request.urlopen(urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+p,headers={'Metadata-Flavor':'Google'}),timeout=10).read().decode()
def unit(u):return dict(x.split('=',1) for x in subprocess.check_output(['systemctl','show',u,'-p','ActiveState','-p','SubState','-p','Result','-p','ExecMainStatus','-p','UnitFileState','-p','NextElapseUSecRealtime','-p','LastTriggerUSec'],text=True,timeout=15).splitlines() if '=' in x)
root='/var/lib/synk-server-backup/'
print(json.dumps({'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'instanceId':meta('instance/id'),'project':meta('project/project-id'),'current':read(root+'latest.json'),'lastSuccess':read(root+'latest-success.json'),'timer':unit('synk-server-backup.timer'),'service':unit('synk-server-backup.service'),'watchTimer':unit('synk-server-backup-watch.timer'),'heartbeat':read(root+'heartbeat-ack.json'),'radioAudit':read(root+'radio-audit.json'),'keyDependency':read(root+'key-dependency-check.json'),'nativeClient':read(root+'native-client-check.json'),'runtimeRefresh':read(root+'runtime-refresh.json'),'sourceHashes':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in pathlib.Path('/opt/synk-server-backup').iterdir() if p.is_file()},'stagingFiles':[{'name':p.name,'bytes':p.stat().st_size} for p in pathlib.Path(root+'staging').glob('*')]}))
`;
// Server addresses stay out of the public repo: every node's current address is read from Compute.
// Nodes with auth:'clasp' live in the deploy account's project, which the Vertex (bake) credential cannot read (403). The radio node was removed on 2026-11-28.
// Fixed value-free codes only: a missing file is DEPLOY_AUTH_MISSING, an unreadable/partial one DEPLOY_AUTH_INVALID (never the parser message, which can quote the file).
async function claspToken(){let raw;try{raw=fs.readFileSync(path.join(os.homedir(),'.clasprc.json'),'utf8');}catch{throw Error('DEPLOY_AUTH_MISSING');}let t;try{const j=JSON.parse(raw);t=(j&&j.tokens&&j.tokens.default)||j;}catch{throw Error('DEPLOY_AUTH_INVALID');}if(!t||typeof t!=='object'||![t.client_id,t.client_secret,t.refresh_token].every(v=>typeof v==='string'&&v))throw Error('DEPLOY_AUTH_INVALID');let r,a;try{r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:t.client_id,client_secret:t.client_secret,refresh_token:t.refresh_token,grant_type:'refresh_token'}),redirect:'error',signal:AbortSignal.timeout(20000)});a=await r.json().catch(()=>({}));}catch{throw Error('DEPLOY_AUTH_FAILED');}if(!r.ok||!a||typeof a.access_token!=='string'||!a.access_token)throw Error('DEPLOY_AUTH_FAILED');return a.access_token;}
// One node's health from its status read. Non-radio nodes also need a fresh watch heartbeat (GA4): the watch timer runs every 15 minutes and
// writes heartbeat-ack.json only after it delivered SYNK_SERVER_BACKUP_HEALTHY to Cloud Logging, so a missing, foreign or older-than-2-hours beat fails.
function healthOf(n,value,now=Date.now()){const latest=value.current,last=value.lastSuccess||(latest?.status==='success'?latest:null),age=last?(now-Date.parse(last.completedAt))/1000:Infinity;const hb=value.heartbeat,hbAge=hb?(now-Date.parse(hb.checkedAt))/1000:NaN;// GB1: the research node (synk-auto-1) also captures the collect server; a receipt that checked collect and found it absent is a failed backup.
// Older receipts without any collect check stay compatible.
const collectMissing=n.role==='research'&&Array.isArray(last?.sourceChecks)&&last.sourceChecks.some(c=>c&&c.kind==='collect'&&c.present!==true);const beat=n.role==='radio'||(hb?.event==='SYNK_SERVER_BACKUP_HEALTHY'&&hb?.role===n.role&&hbAge>=0&&hbAge<=2*3600);const okay=!!(last&&last.status==='success'&&last.receipt?.remoteVerifiedAt&&age>=0&&age<=26*3600&&value.timer?.ActiveState==='active'&&value.timer?.UnitFileState==='enabled'&&latest?.status!=='failed'&&(n.role==='radio'||value.watchTimer?.ActiveState==='active'&&value.watchTimer?.UnitFileState==='enabled')&&beat&&!collectMissing);return okay?'healthy':'failed';}
async function collect(){if(policy.벌텍스프로젝트()!==PROJECT)throw Error('PROJECT_MISMATCH');const result={schema:'synk-server-independent-health/v1',checkedAt:new Date().toISOString(),nodes:[]};let token,deployToken;
 const targets=[];
 const failed=(n,e)=>({role:n.role,health:'unavailable',error:/^[A-Z0-9_]+$/.test(e.message)?e.message:'STATUS_READ_FAILED'});
 for(const n of NODES){try{let address=n.address;if(!address){const bearer=n.auth==='clasp'?(deployToken=deployToken||await claspToken()):(token=token||await policy.벌텍스토큰());const r=await fetch('https://compute.googleapis.com/compute/v1/projects/'+(n.project||PROJECT)+'/zones/'+n.zone+'/instances/'+n.name,{headers:{Authorization:'Bearer '+bearer,'x-goog-user-project':n.project||PROJECT},redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('NODE_METADATA_FAILED');const v=await r.json(),nic=v.networkInterfaces?.find(x=>x.name==='nic0');if(v.id!==n.id||v.status!=='RUNNING'||!nic||(n.privateIp&&nic.networkIP!==n.privateIp)||nic.accessConfigs?.length!==1)throw Error('NODE_IDENTITY_CHANGED');address=nic.accessConfigs[0].natIP;if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(address||''))throw Error('NODE_ADDRESS_INVALID');}
  const known=path.join(os.tmpdir(),'synk-backup-'+n.role+'-hostkey');fs.writeFileSync(known,n.alias+' '+n.hostKey+'\n');targets.push({id:n.role,command:'ssh',args:['-i',path.join(os.homedir(),'.ssh',n.key),'-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile='+known.replaceAll('\\','/'),'-o','HostKeyAlias='+n.alias,'-o','CheckHostIP=no','-o','ConnectTimeout=15','synk@'+address,'sudo -n python3 -'],input:READ});
 }catch(e){result.nodes.push(failed(n,e));}}
 const outputs=probeTimed(targets);
 result.nodes=NODES.map(n=>{
   const index=targets.findIndex(t=>t.id===n.role);
   if(index<0)return result.nodes.find(v=>v.role===n.role);
   try{
     if(outputs[index]===null)throw Error('NODE_STATUS_READ_FAILED');
     const value=JSON.parse(outputs[index].stdout);
     if(value.instanceId!==n.id||value.project!==(n.project||PROJECT)||value.current?.role!==n.role)throw Error('RETURNED_NODE_IDENTITY_MISMATCH');
     return {...value,role:n.role,health:healthOf(n,value,outputs[index].finishedAt)};
   }catch(e){return failed(n,e);}
 });
 result.status=result.nodes.every(x=>x.health==='healthy')?'healthy':'attention';return result;
}
module.exports={collect,NODES,healthOf,claspToken};
if(require.main===module)collect().then(result=>{if(process.argv.includes('--save')){const dest=path.resolve(__dirname,'../../../SYNK_원본창고/server-independent-status.json');fs.writeFileSync(dest+'.tmp',JSON.stringify(result,null,2)+'\n');fs.renameSync(dest+'.tmp',dest);}console.log(JSON.stringify({status:result.status,checkedAt:result.checkedAt,nodes:result.nodes.map(n=>({role:n.role,health:n.health,status:n.current?.status,completedAt:n.lastSuccess?.completedAt||n.current?.completedAt,items:n.current?.items?.length,nextRun:n.timer?.NextElapseUSecRealtime,error:n.error}))}));process.exitCode=result.status==='healthy'?0:1;}).catch(e=>{console.error(/^[A-Z0-9_]+$/.test(e.message)?e.message:'STATUS_READ_FAILED');process.exitCode=1;});
