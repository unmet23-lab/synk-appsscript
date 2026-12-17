// 입구 단추 그림(assets/mascots/*-base.webp)이 출처 기록(assets/mascots/provenance.json)과 같은지 확인한다.
// 그림을 다시 구웠으면 기록의 bytes · sha256도 함께 고친다: node scripts/mascot-assets.cjs --write
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const race=path.resolve(__dirname,'..');
const file=path.join(race,'assets/mascots/provenance.json');
const record=JSON.parse(fs.readFileSync(file,'utf8'));
const write=process.argv.includes('--write');
let changed=0;
for(const asset of record.assets){
  const bytes=fs.readFileSync(path.join(race,asset.path)),sha256=crypto.createHash('sha256').update(bytes).digest('hex');
  if(asset.bytes===bytes.length&&asset.sha256===sha256)continue;
  if(!write)throw new Error(`${asset.path}: 출처 기록과 다릅니다. 다시 구운 그림이면 --write로 기록을 고치세요.`);
  Object.assign(asset,{bytes:bytes.length,sha256});changed++;
}
if(changed)fs.writeFileSync(file,JSON.stringify(record,null,2)+'\n');
console.log(`단추 그림 ${record.assets.length}장 확인${changed?`, 기록 ${changed}건 고침`:''}.`);
