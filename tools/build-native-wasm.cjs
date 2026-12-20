// rustup target add wasm32-unknown-unknown
// node tools/build-native-wasm.cjs [--check]
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'synk-native-wasm-'));
try {
  for (const [src,dest,flags] of [
    ['tools/media-gate-rs/audio.rs','tools/media-gate-rs/audio.wasm',['-C','target-feature=+simd128']],
  ]) {
    const out=path.join(tmp,path.basename(dest));
    execFileSync('rustc',['--edition','2021','--target','wasm32-unknown-unknown','--crate-type','cdylib',
      '-O','-C','panic=abort','-C','strip=symbols',...flags,src,'-o',out],{cwd:root,windowsHide:true});
    const data=fs.readFileSync(out);
    if (!WebAssembly.validate(data))throw Error(dest+' invalid module');
    const target=path.resolve(root,dest);
    if(process.argv.includes('--check')){
      if (!fs.readFileSync(target).equals(data))throw Error(dest+' differs. Check rustc version before rebuilding.');
    } else fs.copyFileSync(out,target);
    console.log(dest,createHash('sha256').update(data).digest('hex'));
  }
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
