'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('구독 방의 실제 계정 행은 지원하는 자동 감지 계정에서만 질문과 키 설정을 연다', async () => {
  const {createOrbRooms} = await import('../renderer/orb-rooms.mjs');
  const rows = ['claude','gpt','gemini','typecast'].map((service, i) => ({
    id:'row-'+i, service, source:'auto', label:service, email:'fixture@example.invalid',
    kind:'weekly', state:'ok', live:{readAt:1,weekly:{usedPercent:0,resetsAt:null}}
  }));
  rows.push({...rows[0],id:'manual',source:'manual'});
  const snapshot = {ok:true,seq:1,rows,settings:{usdKrw:1400}};
  const rooms = createOrbRooms({subs:{},snapshot:()=>snapshot,changed(){}});
  rooms.observe(snapshot);
  rooms.open('manage');
  const view = rooms.scene({aside:'manage'}).manage.rows;
  for (const row of rows) {
    const rendered = view.find(item=>item.key==='a:'+row.id);
    assert.ok(rendered);
    const action = rendered.more.filter(line=>line[0]==='acts')
      .flatMap(line=>line[1]).find(button=>button[1]==='byok-open');
    assert.equal(Boolean(action),row.source==='auto' && ['claude','gpt','gemini'].includes(row.service));
  }
  rooms.close();
});
