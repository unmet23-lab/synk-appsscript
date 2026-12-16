import fs from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { inputs, project } from '../tools/PULSE명단동기화.mjs';
import { IDOL_TEAMS, ACTIVE_SOLO_MODELS, ACTIVE_IDOL_MODELS, CASTING_MODELS } from '../docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/casting-catalog.mjs';
const source = fs.readFileSync(new URL('../docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/casting-catalog.mjs',import.meta.url), 'utf8');
test('10명만 새로 고를 수 있고 과거의 17개 ID와 영상 링크를 보존한다',()=>{
  const data = inputs();
  const active = [...ACTIVE_SOLO_MODELS,...ACTIVE_IDOL_MODELS].map(x=>x.id);
  assert.equal(active.length,10);
  assert.deepEqual(active.slice().sort(),data.ledger.entries.filter(e=>/^[FM]\d{2}$/.test(e.id)&&e.id!=='M03'&&e.status==='active').map(e=>e.id).sort());
  assert.ok(ACTIVE_IDOL_MODELS.some(m=>m.id==='F08'));
  assert.ok(!active.includes('F15')&&CASTING_MODELS.some(m=>m.id==='F15'));
  assert.equal(CASTING_MODELS.length,data.roster.models.length);
  assert.deepEqual(CASTING_MODELS.map(m=>m.id).sort(),
    ['F08','F09','F10','F11','F12','F13','F14','F15','M03','M07','M08','M09','M10','M11','M12','M13','M14']);
  // 12-16 옛 데뷔 티저 두 편을 채널에서 내렸다: RIVET은 공개 중인 EP.01 데뷔 필름, NOCTIN은 12-17 공개한 EP.01로 잇는다.
  assert.deepEqual(IDOL_TEAMS.map(t=>t.teaserUrl),
    ['https://www.youtube.com/shorts/Slki-jECk4I','https://www.youtube.com/shorts/PoSKroHaNH0']);
  assert.equal(project(source,data),source);
  const old=source.replace("['M07', 'M08']","['F08', 'M07', 'M08']").replace("'F14', 'F08']","'F14', 'F15']");
  assert.notEqual(old,source);
  assert.equal(project(old,data),source);
});
test('명단 추가, 중복, 권리 변경, 뜻밖의 구문을 자동으로 승인하지 않는다',()=>{
  const data=inputs();
  assert.throws(()=>project(source.replace("id: 'F08'","id: 'F12'"),data));
  assert.throws(()=>project(source.replace("photos('f08'","photos('wrong'"),data));
  assert.throws(()=>project(source.replace('hairLabels:','otherField:'),data));
  const before=JSON.stringify(data);
  const updated=project(source.replace(/hairLabels: \[k\('[^']+'/,"hairLabels: [k('OLD'"),data);
  assert.equal(updated,source);
  assert.equal(JSON.stringify(data),before);
  data.ledger.entries.find(e=>e.id==='F08').status='retired';
  assert.throws(()=>project(source,data));
});

test('캐스팅북의 소속 이력에 퇴역 행을 남겨도 새 앱 명단에서는 빠진다',()=>{
  const data = inputs();
  data.catalog.groups[0].members.push({code:'F15', retired:true});
  assert.equal(project(source,data),source);
});
