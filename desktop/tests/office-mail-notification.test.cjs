'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
test('오늘 일정은 오늘 마감과 구분하고 알림에는 내용 없이 건수만 표시한다',()=>{
  const src=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  const block=src.match(/function mailReportReady\([^]*?\n\}/)[0];
  const calls=[];
  class Notification {
    static isSupported(){return true;}
    constructor(data){this.data=data;}
    show(){calls.push(this.data);}
  }
  const ready=vm.runInNewContext('('+block+')',{Notification,smoke:false});
  ready(false,{agenda:2,subject:'과업1'});
  ready(false,{today:1,agenda:3,wake:2});
  assert.equal(calls[0].body,'오늘 일정 2건');
  assert.equal(calls[1].body,'오늘 일정 3건, 오늘 마감 1건, 다시 알림 2건');
  assert.equal(calls[0].silent,true);
  assert.doesNotMatch(JSON.stringify(calls),/과업1/);
});
