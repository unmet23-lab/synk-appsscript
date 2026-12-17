import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {TUTORS} from '../tutor-profiles.mjs';
import {readTutorChoice,saveTutorChoice,choiceKey,normalizeTutorId} from '../tutor-choice.mjs';
const storage=()=>{const map=new Map();return {getItem:key=>map.get(key),setItem:(key,value)=>map.set(key,value)};};
test('the three introduction cards stay equal to the approved source',()=>{
 const approved=JSON.parse(fs.readFileSync(new URL('../../../docs/캐릭터/소개글_정본.json',import.meta.url),'utf8')).카드;
 assert.equal(TUTORS.length,3);
 for(const tutor of TUTORS)assert.deepEqual(tutor.card,approved.find(card=>card.캐릭터===tutor.name));
});
test('retired ids move to their successors and prototype names stay plain strings',()=>{
 assert.equal(normalizeTutorId('kkamong'),'noya');assert.equal(normalizeTutorId('marin'),'yuzu');assert.equal(normalizeTutorId('marine'),'yuzu');
 for(const name of ['toString','constructor','__proto__','hasOwnProperty'])assert.equal(normalizeTutorId(name),name);
 const data=storage();data.setItem(choiceKey('guest'),'{"version":1,"completed":true,"tutor":"toString"}');assert.equal(readTutorChoice(data),null);
 assert.throws(()=>saveTutorChoice(data,'guest','constructor'),TypeError);
});
test('a committed tutor is restored only for its owner',()=>{
 const data=storage();assert.equal(saveTutorChoice(data,'guest','yuzu'),true);
 assert.equal(readTutorChoice(data),'yuzu');assert.equal(readTutorChoice(data,'account-a'),null);
 saveTutorChoice(data,'account-a','mongle');saveTutorChoice(data,'account-b','noya');
 assert.equal(readTutorChoice(data,'account-a'),'mongle');assert.equal(readTutorChoice(data,'account-b'),'noya');assert.equal(readTutorChoice(data),'yuzu');
});
test('corrupt, unfinished and unknown records cannot skip first meeting',()=>{
 const data=storage();for(const value of ['broken','null','{"version":1,"completed":false,"tutor":"yuzu"}','{"version":2,"completed":true,"tutor":"yuzu"}','{"version":1,"completed":true,"tutor":"other"}']){data.setItem(choiceKey('guest'),value);assert.equal(readTutorChoice(data),null);}
 assert.throws(()=>saveTutorChoice(data,'guest','other'),TypeError);
});
test('blocked storage leaves first meeting usable and reports failure to persist',()=>{
 const blocked={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}};
 assert.equal(readTutorChoice(blocked),null);assert.equal(saveTutorChoice(blocked,'guest','yuzu'),false);assert.equal(readTutorChoice(null),null);assert.equal(saveTutorChoice(null,'guest','mongle'),false);
});
// 12-17 마린 · 까몽 퇴역: 그 전에 고른 기록은 그 자리를 이어받은 친구로 읽는다(마린 자리에 유주, 까몽 자리에 노야).
test('a choice saved before the 12-17 swap reads as the friend who took that place',()=>{
 const data=storage();
 for(const [legacy,current] of [['marin','yuzu'],['marine','yuzu'],['kkamong','noya']]){
  data.setItem(choiceKey('guest'),JSON.stringify({version:1,completed:true,tutor:legacy}));
  assert.equal(readTutorChoice(data),current,legacy);
 }
});
