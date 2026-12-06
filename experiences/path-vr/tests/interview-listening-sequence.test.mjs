import test from 'node:test';
import assert from 'node:assert/strict';
import { createListeningSequence, LISTENING_CLIP_IDS, LISTENING_VARIANTS } from '../interview/film/listening-sequence.mjs';
let serial = 0;
const item = id => LISTENING_VARIANTS.find(v => v.id === id);
const OWN = { 'strict-question': 'strict-listen-question-tail', 'strict-followup-plan': 'strict-listen-plan-tail', 'strict-followup-experience': 'strict-listen-experience-tail' };
function answer(s,source,limit,tail) {
 s.reset(source);
 let at=tail;
 let id=s.next({sourceClipId:source,remainingMs:limit*1000,currentRemainingMs:tail*1000});
 const shown=[];
 while (at<limit) {
  const clip=item(id); shown.push({id,at,duration:clip.durationSeconds,note:clip.note,kind:clip.kind,edges:clip.stillEdgesSeconds});
  s.observe({id,playbackId:++serial});
  id=s.next({sourceClipId:id,remainingMs:(limit-at)*1000,currentRemainingMs:clip.durationSeconds*1000});
  at+=clip.durationSeconds;
 }
 return shown;
}
function checkAnswer(clips,limit,source) {
 assert.equal(clips[0].kind,'neutral','a pause comes first after the question clip');
 for(let i=1;i<clips.length;i++) {
  assert.notEqual(clips[i].id,clips[i-1].id);
  if(clips[i].kind!=='neutral') assert.equal(clips[i-1].kind,'neutral','a pause separates two movements');
 }
 assert.ok(!clips.some(c=>c.id===OWN[source]),'the answered question\'s own cut is not replayed');
 const gestures=clips.filter(c=>c.kind==='gesture').map(c=>c.id);
 assert.equal(new Set(gestures).size,gestures.length,'each gesture once per answer');
 assert.ok(clips.filter(c=>c.note).length<=1);
 for(const c of clips.filter(c=>c.kind!=='neutral')) assert.ok(c.at+c.duration<=limit,'movement finishes within answer budget');
 const moves=clips.filter(c=>c.kind!=='neutral').map(c=>[c.at+c.edges[0],c.at+c.duration-c.edges[1]]);
 for(let i=1;i<moves.length;i++) assert.ok(moves[i][0]-moves[i-1][1]<=6,'interviewers move again within six seconds');
}
test('full 30/25-second answers pause before each movement, play each other gesture once and keep the two notes distinct',()=>{
 for(const [follow,tail] of [['strict-followup-experience',4.64],['strict-followup-plan',5.79]]) {
  const s=createListeningSequence();
  const first=answer(s,'strict-question',30,6.75);
  const second=answer(s,follow,25,tail);
  checkAnswer(first,30,'strict-question'); checkAnswer(second,25,follow);
  const firstNotes=first.filter(c=>c.note), secondNotes=second.filter(c=>c.note);
  assert.deepEqual(firstNotes.map(c=>c.id),['strict-listening']);
  assert.deepEqual(secondNotes.map(c=>c.id),['strict-listen-question-tail']);
  assert.ok(firstNotes[0].at>=6.75+4.5);
  assert.equal(first.filter(c=>c.kind==='gesture').length,1);
  assert.deepEqual(second.filter(c=>c.kind==='gesture').map(c=>c.id),[follow==='strict-followup-plan'?'strict-listen-experience-tail':'strict-listen-plan-tail']);
 }
});
test('the frames just shown never return within three seconds',()=>{
 const s=createListeningSequence();s.reset('strict-followup-plan');
 s.observe({id:'strict-listen-experience-tail',playbackId:++serial});
 s.observe({id:'strict-listen-breath-tail',playbackId:++serial});
 assert.equal(s.next(),'strict-listen-pause-tail','the note waits instead of replaying the breath it begins with');
 s.observe({id:'strict-listen-pause-tail',playbackId:++serial});
 assert.equal(s.next(),'strict-listening');
 s.observe({id:'strict-listening',playbackId:++serial});
 assert.equal(s.next(),'strict-listen-breath-tail','the pause cut from the note\'s own end does not follow it');
});
test('a gesture already shown returns only after five still seconds, never in its own question\'s answer',()=>{
 const s=createListeningSequence();
 const shown=answer(s,'strict-followup-experience',60,4.64);
 assert.ok(!shown.some(c=>c.id==='strict-listen-experience-tail'));
 const plan=shown.map((c,i)=>[c,i]).filter(([c])=>c.id==='strict-listen-plan-tail');
 assert.ok(plan.length>=2);
 for(const [,i] of plan.slice(1)) {
  let still=0,j=i-1;
  for(;shown[j].kind==='neutral';j--) still+=shown[j].duration;
  assert.ok(still+shown[j].edges[1]>=5);
 }
});
test('plan followup does not replay its own silent cut',()=>{
 const s=createListeningSequence(); answer(s,'strict-question',30,6.75);
 const shown=answer(s,'strict-followup-plan',25,5.79);
 assert.equal(shown[0].kind,'neutral');
 assert.ok(!shown.some(c=>c.id==='strict-listen-plan-tail'));
 assert.deepEqual(shown.filter(c=>c.note).map(c=>c.id),['strict-listen-question-tail']);
});
test('short or nearly completed answers do not start a ten-second writing action',()=>{
 const s=createListeningSequence(); s.reset('strict-question');
 s.observe({id:'strict-listen-plan-tail',playbackId:++serial});
 s.observe({id:'strict-listen-experience-tail',playbackId:++serial});
 for(const remainingMs of [0,2000,8000,12000]) {
  const id=s.next({sourceClipId:'strict-listen-experience-tail',remainingMs,currentRemainingMs:2250});
  assert.equal(item(id).note,false);
 }
});
test('preloaded or cancelled choices are not counted as observed and duplicate playing events are ignored',()=>{
 const s=createListeningSequence();s.reset('strict-question');
 const id=s.next(); const before=s.snapshot();
 assert.equal(s.next(),id);assert.deepEqual(s.snapshot(),before);
 const record={id,playbackId:++serial};s.observe(record);s.observe(record);
 assert.equal(s.snapshot().history.length,1);
 assert.equal(s.snapshot().quietSeconds,item(id).durationSeconds);
});
test('answer reset retains session note history while a new interview clears it and immutable snapshots stay isolated',()=>{
 const s=createListeningSequence();answer(s,'strict-question',30,6.75);
 const lastNote=s.snapshot().lastNoteId;s.reset('strict-followup-plan');
 assert.equal(s.snapshot().lastNoteId,lastNote);assert.equal(s.snapshot().notePlayed,false);assert.deepEqual(s.snapshot().gesturesPlayed,[]);
 assert.throws(()=>s.snapshot().history.pop(),TypeError);
 s.resetSession();assert.equal(s.snapshot().lastNoteId,null);assert.equal(s.snapshot().history.length,0);
});
test('quiet-only, legacy one-clip and unavailable-media manifests remain bounded to real media',()=>{
 for(const ids of [['strict-listen-plan-tail'],['strict-listening'],['strict-listen-plan-tail','strict-listen-experience-tail'],['strict-listen-breath-tail','strict-listen-pause-tail']]){
  const s=createListeningSequence({availableClipIds:ids});s.reset('strict-question');
  for(let n=0;n<8;n++){const id=s.next();assert.ok(ids.includes(id));s.observe({id,playbackId:++serial});}
 }
 const empty=createListeningSequence({availableClipIds:['unknown']});assert.equal(empty.next(),null);
});
test('invalid availability is rejected and exported lists retain only the six existing assets',()=>{
 assert.throws(()=>createListeningSequence({availableClipIds:null}),TypeError);
 assert.throws(()=>createListeningSequence({availableClipIds:[12]}),TypeError);
 assert.equal(LISTENING_CLIP_IDS.length,6);
});
