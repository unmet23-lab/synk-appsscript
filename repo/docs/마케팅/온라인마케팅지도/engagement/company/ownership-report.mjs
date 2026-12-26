import { finish } from '../analytics.mjs';
import { ownerAt } from './organization.mjs';

// Historic snapshots without a trustworthy observation time stay unassigned.
export function observationOwner(row,channel,events){
  if(row.ownership?.known&&Array.isArray(row.ownership.ownerIds))return row.ownership;
  if(!row.checkedAt)return {ownerIds:[],teamId:null,known:false};
  try{return ownerAt(events,channel,row.checkedAt);}catch{return {ownerIds:[],teamId:null,known:false};}
}
// recordsForOwnerSteps is the same work as a generator that yields every ROWS_PER_STEP rows (see finish in analytics.mjs).
const ROWS_PER_STEP=1024;
function* pick(rows,keep,make){const kept=[];for(let i=0;i<rows.length;i++){if(i%ROWS_PER_STEP===ROWS_PER_STEP-1)yield;if(keep(rows[i]))kept.push(make(rows[i]));}return kept;}
export const recordsForOwner=(records,channels,events,ownerId,end)=>finish(recordsForOwnerSteps(records,channels,events,ownerId,end));
export function* recordsForOwnerSteps(records,channels,events,ownerId,end){
  const eventsByChannel=new Map();
  for(const e of events){if(!eventsByChannel.has(e.channelId))eventsByChannel.set(e.channelId,[]);eventsByChannel.get(e.channelId).push(e);}
  // ownerAt keeps only one channel's events, so hand it that channel's list instead of searching all of them for every row.
  const eventsOf=id=>eventsByChannel.get(id)||[];
  const channelIndex=new Map(channels.map(c=>[c.id,c]));
  const postIndex=new Map(records.posts.map(p=>[p.id,p]));
  const matches=(row,id)=>{
    const channel=channelIndex.get(id);if(!channel||row.date>end)return false;
    const owner=observationOwner(row,channel,eventsOf(id));return owner.known&&owner.ownerIds.includes(ownerId);
  };
  const grouped=(row,channelId)=>({...row,comparisonGroup:eventsOf(channelId).filter(e=>Date.parse(e.effectiveAt)<=Date.parse(row.checkedAt)&&e.beforeOwnerIds?.includes(ownerId)&&!e.afterOwnerIds?.includes(ownerId)).length});
  const channelOf=row=>postIndex.get(row.postId)?.channelId;
  const snapshots=yield* pick(records.snapshots,row=>matches(row,channelOf(row)),row=>grouped(row,channelOf(row)));
  const channelSnapshots=yield* pick(records.channelSnapshots,row=>matches(row,row.channelId),row=>grouped(row,row.channelId));
  const latestByPost=new Map();
  for(const row of snapshots){
    const observed=Date.parse(row.checkedAt)||0;
    latestByPost.set(row.postId,Math.max(latestByPost.get(row.postId)??-Infinity,observed));
  }
  const posts=[];
  for(const p of records.posts){
    if(!latestByPost.has(p.id))continue;
    const mine=eventsOf(p.channelId);
    let atPublication;try{atPublication=ownerAt(mine,channelIndex.get(p.channelId),p.publishedAt||p.publishedDate+'T00:00:00+09:00');}catch{}
    const publishedAt=Date.parse(p.publishedAt||p.publishedDate+'T00:00:00+09:00');
    const latestObservation=latestByPost.get(p.id);
    const removedSincePublication=mine.some(e=>Date.parse(e.effectiveAt)<=latestObservation&&Date.parse(e.effectiveAt)>=publishedAt&&e.beforeOwnerIds?.includes(ownerId)&&!e.afterOwnerIds?.includes(ownerId));
    const hasOwnershipAtPublication=atPublication?.known&&atPublication.ownerIds.includes(ownerId)&&!removedSincePublication;
    posts.push({...p,requiresRecordedBaseline:!hasOwnershipAtPublication});
    if(posts.length%64===0)yield;
  }
  const ids=new Set([...posts.map(p=>p.channelId),...channelSnapshots.map(r=>r.channelId)]);
  return {records:{...records,posts,snapshots,channelSnapshots},channels:channels.filter(c=>ids.has(c.id))};
}
