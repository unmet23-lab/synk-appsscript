import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {compare} from './bench-native-compare.mjs';
const require=createRequire(import.meta.url);
const {probe}=require('./server-backup/probe.cjs');
export function targets(ms=200) {
  return ['first','second'].map(id=>({id,command:process.execPath,
    args:['-e',`setTimeout(()=>process.stdout.write('${id}'),${ms})`]}));
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const jobs=targets(),engine=require('./lib/원격고속엔진.cjs');
  assert.ok(engine.isAvailable(),'install remote-ops-go before measuring');
  compare('Go 2x200ms',()=>probe(jobs,null),()=>probe(jobs,engine));
}
