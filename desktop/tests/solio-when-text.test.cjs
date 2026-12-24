'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {whenKo,spanKo}=require('../src/solio-when-text.cjs');

test('손님께 보내는 글의 날짜와 시각은 말하는 대로 읽힌다',()=>{
  assert.equal(whenKo('2026-12-24','14:00'),'12월 24일 목요일 오후 2시');
  assert.equal(whenKo('2027-01-03','09:05'),'1월 3일 일요일 오전 9시 5분');
  assert.equal(whenKo('2026-12-31','12:30'),'12월 31일 목요일 오후 12시 30분');
  assert.equal(whenKo('2026-12-31','00:00'),'12월 31일 목요일 오전 12시');
  assert.equal(spanKo('2026-12-24','14:00','15:30'),'12월 24일 목요일 오후 2시부터 3시 30분까지');
  assert.equal(spanKo('2026-12-24','11:00','13:00'),'12월 24일 목요일 오전 11시부터 오후 1시까지');
});

// 두 모듈이 여는 도중에 서로를 부르면 한쪽은 빈 함수를 받아, 그 줄에 닿은 가게만 「자료 처리에 실패했습니다」로 멈춘다
test('가게 운영 모듈은 어느 것부터 열어도 다 열리지 않은 모듈을 부르지 않는다',()=>{
  const look=`const M=require('node:module'),path=require('node:path'),load=M._load,loops=[];
    M._load=function(name,parent,...rest){
      const m=name.startsWith('.')&&require.cache[M._resolveFilename(name,parent)];
      if(m&&!m.loaded)loops.push(path.basename(parent.filename)+' → '+path.basename(m.filename));
      return load.call(this,name,parent,...rest);
    };
    for(const f of process.argv.slice(1)){for(const k of Object.keys(require.cache))delete require.cache[k];require(f);}
    process.stdout.write(JSON.stringify(loops));`;
  const files=['solio-ops-host','solio-studio-service','solio-ops-sources','solio-ops-sales','solio-daily-ledger'].map(n=>path.join(__dirname,'../src',n+'.cjs'));
  const r=spawnSync(process.execPath,['-e',look,...files],{encoding:'utf8',windowsHide:true});
  assert.equal(r.status,0,r.stderr);
  assert.deepEqual(JSON.parse(r.stdout),[]);
});
