import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {request} from 'node:http';
import {on,once} from 'node:events';
import {Store} from './store.mjs';
import {createClientProjectsService} from './client-projects.mjs';
import {createClientNotificationsService} from './client-notifications.mjs';
import {createPulseLiveService} from './pulse-live.mjs';
import {createCompanyApp} from './server.mjs';

async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-client-read-performance-')),store=new Store(directory),external=new Store(directory);
  t.after(async()=>{external.close();store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.includes('synk-client-read-performance-'));await rm(directory,{recursive:true,force:true});});
  const users={};for(const [name,role,teamId]of [['owner','member','a'],['reviewer','member','a'],['peer','member','a'],['manager','manager','a'],['viewer','viewer','a'],['other','member','b'],['admin','admin',null]])users[name]=store.createUser({name,email:name+'@read-performance.test',role,teamId});
  const projects=createClientProjectsService({store}),notifications=createClientNotificationsService({store,clientProjects:projects});
  const one=projects.save(users.owner,{title:'First synthetic project',customerName:'Synthetic',reviewerId:users.reviewer.id}).project;
  const two=projects.save(users.other,{title:'Second synthetic project',customerName:'Synthetic'}).project;
  return {store,external,users,projects,notifications,one,two};
}

test('live heartbeats refresh changed projects and receipts, including raw, rolled back and external writes',async t=>{
  const {store,external,users,projects,notifications,one,two}=await fixture(t);
  const service=createPulseLiveService({store,clientProjects:projects,clientNotifications:notifications});
  const admin={},owner={},projectReads=[],liveProject=notifications.liveProject;
  t.mock.method(projects,'workspace',()=>assert.fail('A revision must not build the workspace'));
  t.mock.method(notifications,'liveProject',(user,id)=>{projectReads.push(id);return liveProject(user,id);});
  const check=(connection,user)=>{const revision=service.staffEventRevision(connection,user);assert.equal(revision,service.staffState(user).revision);return revision;};
  const initial=check(admin,users.admin);check(owner,users.owner);
  for(const user of Object.values(users))assert.deepEqual(projects.readableRevisions(user).map(row=>row.id),projects.readableSources(user).map(row=>row.id));
  projectReads.length=0;
  store.put('snapshots','sample',{id:'sample'});
  assert.equal(check(admin,users.admin),initial);check(owner,users.owner);assert.deepEqual(projectReads,[]);
  const row=store.get('clientProjects',two.id);
  store.put('clientProjects',two.id,{...row,revision:row.revision+1});
  assert.notEqual(check(admin,users.admin),initial);check(owner,users.owner);assert.deepEqual(projectReads,[two.id]);
  const source=store.get('clientProjects',one.id),id='fixture-event';
  const news={id,revision:source.revision,type:'customer_preferences',projectId:one.id,createdAt:source.updatedAt,audiences:['owner'],actorId:'customer'};
  const earlier={...news,id:'early-event',createdAt:new Date(Date.parse(news.createdAt)-1000).toISOString()};
  const tied={...news,id:'z-tied'};
  store.db.prepare('UPDATE documents SET body=? WHERE kind=? AND id=?').run(JSON.stringify({...source,notificationEvents:[news,earlier,tied]}),'clientProjects',one.id);
  const unread=check(owner,users.owner),receipt=users.owner.id+'|'+id;
  assert.throws(()=>store.transaction(()=>{store.put('clientNotificationReads',receipt,{id:receipt,readAt:source.updatedAt});assert.notEqual(check(owner,users.owner),unread);throw Error('rollback');}),/rollback/);
  assert.equal(check(owner,users.owner),unread);
  external.put('clientNotificationReads',receipt,{id:receipt,readAt:source.updatedAt});assert.notEqual(check(owner,users.owner),unread);
  const expected=[[tied.id,true],[news.id,false],[earlier.id,true]];
  const idsAndUnread=items=>items.map(item=>[item.id,item.unread]);
  assert.deepEqual(idsAndUnread(service.staffState(users.owner).notifications),expected);
  assert.deepEqual(idsAndUnread(notifications.liveProject(users.owner,one.id).notifications),expected);
  external.put('clientProjects',one.id,{...source,ownerId:users.other.id,teamId:'b'});check(owner,users.owner);assert.deepEqual(service.staffState(users.owner).projects,[]);
  external.put('users',users.admin.id,{...users.admin,role:'member',teamId:'hidden'});check(admin,users.admin);assert.deepEqual(service.staffState(users.admin).projects,[]);
  // Irregular preexisting document ids must yield the same fingerprint as the full projection.
  store.put('clientProjects','legacy-key',{...source});check(owner,users.owner);
  // A customer authenticated against the storage key also sees same-revision changes.
  const legacy={...source,inviteHash:'fixture',inviteRevision:1};
  store.put('clientProjects','legacy-key',legacy);
  const customerToken=store.mint('pulse-session',null,{projectId:'legacy-key',inviteRevision:1,acceptedInvite:true},5);
  const customer={customerToken,hash:store.readToken(customerToken,'pulse-session').hash},customerRevision=()=>service.customerEventRevision(customer);
  const before=customerRevision();
  store.put('clientProjects','legacy-key',{...legacy,notificationEvents:[{...news,audiences:['customer'],actorId:'staff'}]});
  assert.notEqual(customerRevision(),before);
});

test('retention notices re-evaluate on a quiet heartbeat and respond to persona writes without a project revision',async t=>{
  const {store,users,projects,one}=await fixture(t);
  const source=store.get('clientProjects',one.id),at='2026-11-29T09:00:00.000Z',earlier='2026-07-01T00:00:00.000Z';
  const persona={id:'legacy-persona',originProjectId:one.id,updatedAt:earlier,retentionNotice:{at}};
  store.put('pulsePersonas',persona.id,persona);
  store.put('clientProjects',one.id,{...source,updatedAt:earlier,notificationEvents:[{id:'retention-event',type:'persona_retention_notice',personaId:persona.id,audiences:['owner'],createdAt:at}]});
  let now=at;
  const notifications=createClientNotificationsService({store,clientProjects:projects,clock:()=>now});
  const service=createPulseLiveService({store,clientProjects:projects,clientNotifications:notifications,clock:()=>now});
  const connection={},initial=service.staffEventRevision(connection,users.owner),read=t.mock.method(notifications,'liveProject');
  now='2026-12-01T00:00:00.000Z';assert.equal(service.staffEventRevision(connection,users.owner),initial);assert.equal(read.mock.callCount(),1);
  assert.equal(service.staffState(users.owner).notifications.length,1);
  store.put('pulsePersonas',persona.id,{...persona,updatedAt:now});
  const latest=service.staffState(users.owner);assert.equal(latest.notifications.length,0);assert.notEqual(latest.revision,initial);
  assert.equal(service.staffEventRevision(connection,users.owner),latest.revision);
});

test('customer SSE catches an external same-revision event committed just after reading its session project',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'synk-live-snapshot-'));
  const heartbeatMs=291237,interval=globalThis.setInterval;
  let heartbeat;
  t.mock.method(globalThis,'setInterval',(fn,ms,...args)=>{
    if(ms===heartbeatMs)heartbeat=fn;
    return interval(fn,ms,...args);
  });
  const app=createCompanyApp({dataDir:directory,port:0,allowTestHost:true,schedule:false,backgroundJobsEnabled:'0',
    synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null,pulseHeartbeatMs:heartbeatMs});
  const external=new Store(directory);let req;
  t.after(async()=>{req?.destroy();await app.stop();external.close();await rm(directory,{recursive:true,force:true});});
  const {port}=await app.start(),owner=app.store.createUser({name:'Fixture',email:'owner@pulse.test',role:'member'});
  const p=app.clientProjects.save(owner,{title:'Synthetic project',customerName:'Client'}).project;
  const invite=app.clientProjects.invite(owner,p.id,{revision:p.revision}),opened=app.clientProjects.open(invite.invite);
  req=request('http://127.0.0.1:'+port+'/pulse/api/events',{agent:false,headers:{Cookie:'synk_pulse_session='+opened.session}});
  const opening=once(req,'response');req.end();
  const [res]=await opening;assert.equal(res.statusCode,200);res.setEncoding('utf8');
  const [first]=await once(res,'data');assert.match(first,/event: changed/);assert.equal(typeof heartbeat,'function');
  const session=app.clientProjects.session;
  t.mock.method(app.clientProjects,'session',token=>{
    const current=session(token),row=current.row;
    external.put('clientProjects',p.id,{...row,notificationEvents:[...row.notificationEvents,
      {id:'concurrent',projectId:p.id,revision:row.revision,type:'reference_ready',audiences:['customer'],actorId:owner.id,createdAt:row.updatedAt}]});
    return current;
  },{times:1});
  const frames=on(res,'data',{signal:AbortSignal.timeout(3000)});
  heartbeat();heartbeat();
  let next='';
  for await(const [chunk] of frames){next+=chunk;if(next.split('\n\n').length>=3)break;}
  assert.match(next,/event: changed/);
  assert.notEqual(next.match(/"revision":"([a-f0-9]+)"/)?.[1],first.match(/"revision":"([a-f0-9]+)"/)?.[1]);
});

test('a concurrent project reassignment retains the employee stream for the other authorized projects',async t=>{
  const {store,external,projects,users,notifications,one}=await fixture(t);
  const remaining=projects.save(users.owner,{title:'Always visible',customerName:'Client'}).project;
  const service=createPulseLiveService({store,clientProjects:projects,clientNotifications:notifications});
  const list=projects.readableRevisions,connection={};
  t.mock.method(projects,'readableRevisions',user=>{
    const seen=list(user),old=store.get('clientProjects',one.id);
    external.put('clientProjects',one.id,{...old,ownerId:users.other.id,teamId:'b'});return seen;
  },{times:1});
  const revision=service.staffEventRevision(connection,users.owner),state=service.staffState(users.owner);
  assert.deepEqual(state.projects.map(row=>row.id),[remaining.id]);assert.equal(revision,state.revision);
  assert.equal(service.staffEventRevision(connection,users.owner),revision);
});
