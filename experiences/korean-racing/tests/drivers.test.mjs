import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {buildDriver,updateDriverPose,driverId} from '../drivers.js';
import {buildAlternativeCar,customizeCar} from '../vehicles.js';

function named(driver,name){const part=driver.getObjectByName(`driver-${name}`);assert(part,`${name} should exist`);return part;}
function meshes(driver){const list=[];driver.traverse(p=>{if(p.isMesh)list.push(p);});return list;}
function solid(driver){return meshes(driver).filter(p=>!p.isInstancedMesh);}
function worldPoints(mesh){
  const position=mesh.geometry.getAttribute('position'),list=[];
  for(let i=0;i<position.count;i++)list.push(new THREE.Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld));
  return list;
}
function firstHit(driver,point,direction){
  const ray=new THREE.Raycaster(point.clone().addScaledVector(direction,-1),direction);
  return ray.intersectObjects(solid(driver),false)[0]?.object;
}

test('drivers are lit 3D silhouettes: indigo velvet Noya with amber glass eyes, knit Yuzu with a cream face and stitched crescents',()=>{
  const noya=buildDriver(THREE,'noya'),yuzu=buildDriver(THREE,'yuzu');
  assert.equal(named(noya,'noya-velvet-body').material.color.getHexString(),'1c1c38');
  assert.equal(named(noya,'noya-cream-tail-tip').material.color.getHexString(),'f4eee2');
  const glass=named(noya,'noya-amber-glass'),pupil=named(noya,'noya-pupil');
  assert.equal(glass.material.color.getHexString(),'e8a033');
  assert(glass.material.roughness<.2&&glass.material.clearcoat>.9,'amber eyes are glass, not felt');
  assert(pupil.material.roughness<.2);
  assert(pupil.scale.y/pupil.scale.x>3,'Noya pupils are vertical slits');
  assert.equal(named(yuzu,'yuzu-knit-dress').material.color.getHexString(),'f7d886');
  const light=color=>.2126*color.r+.7152*color.g+.0722*color.b;
  for(const side of [-1,1]){
    const crescent=named(yuzu,`yuzu-crescent-eye-${side}`);
    assert.equal(crescent.material.color.getHexString(),'74431f');
    assert.equal(light(crescent.material.emissive),0,'stitched crescents are brown thread, not lamps');
  }
  assert(light(named(yuzu,'yuzu-knit-face').material.color)>.7,'the knitted face is cream');
  for(const driver of [noya,yuzu]){
    assert(meshes(driver).every(p=>p.material.isMeshStandardMaterial));
    assert(meshes(driver).every(p=>p.geometry.type!=='PlaneGeometry'));
    assert(meshes(driver).every(p=>!p.name.startsWith('rim_')&&p.name!=='body'));
    assert(solid(driver).every(p=>p.castShadow&&p.receiveShadow));
    const {depth,height}=driver.userData.modelStats;
    assert(depth/height>.45,'the driver needs a genuine back and sides');
  }
});

test('the canon keeps no mouth, nose or whiskers; Noya has two ears and Yuzu a leaf on a round hood',()=>{
  const noya=buildDriver(THREE,'noya'),yuzu=buildDriver(THREE,'yuzu');
  for(const driver of [noya,yuzu]){
    const names=[];driver.traverse(p=>names.push(p.name));
    assert(!names.some(n=>/mouth|nose|whisker|muzzle|horn|claw|visor/.test(n)));
    // 유주는 눈이 앞유리 윗테 위로 보이게 앉고 머리 위에 잎이 있어 그만큼 높다.
    const tallest=driver===yuzu?1.1:1.04;
    assert(driver.userData.modelStats.height>=.85&&driver.userData.modelStats.height<=tallest);
  }
  // 노야: 머리 윗선을 x로 훑으면 귀 끝 두 봉우리 사이에 정수리 골이 있다.
  noya.updateMatrixWorld(true);
  const head=named(noya,'noya-head').children.find(p=>p.isMesh)||named(noya,'noya-head');
  const top=new Map();
  for(const p of worldPoints(head)){const bin=Math.round(p.x/.01);top.set(bin,Math.max(top.get(bin)??-Infinity,p.y));}
  const bins=[...top.keys()].sort((a,b)=>a-b),middle=(bins[0]+bins.at(-1))/2;
  const peak=list=>list.reduce((best,bin)=>top.get(bin)>top.get(best)?bin:best);
  const left=peak(bins.filter(b=>b<middle)),right=peak(bins.filter(b=>b>middle));
  const valley=Math.min(...bins.filter(b=>b>left&&b<right).map(b=>top.get(b)));
  assert(Math.min(top.get(left),top.get(right))-valley>.04,'two pointed ears stand above the crown');
  // 유주: 동그란 유자 위에 초록 꼭지가 서고, 잎 한 장이 한쪽으로 뻗는다.
  yuzu.updateMatrixWorld(true);
  const box=name=>new THREE.Box3().setFromObject(named(yuzu,name)),hood=box('yuzu-knit-hood'),size=hood.getSize(new THREE.Vector3());
  assert(size.x/size.y>1.05&&size.x/size.y<1.3,'the hood is a slightly flattened yuzu');
  assert(size.x>box('yuzu-knit-dress').getSize(new THREE.Vector3()).x*1.15,'the round hood is wider than the dress');
  const leaf=box('yuzu-leaf'),stem=box('yuzu-leaf-stem');
  assert(leaf.max.y>hood.max.y+.10&&stem.max.y>hood.max.y+.06,'the stem and leaf rise above the hood');
  assert(leaf.max.x>.18&&leaf.min.x>-.01,'one leaf reaches to one side only');
  const green=named(yuzu,'yuzu-leaf').material.color;assert(green.g>green.r&&green.g>green.b*2,'the leaf is green');
  named(yuzu,'yuzu-knit-sleeve--1');named(yuzu,'yuzu-knit-sleeve-1');
});

test('Noya looks out through half-closed lids from the front and 3/4 views',()=>{
  const driver=buildDriver(THREE,'noya');driver.updateMatrixWorld(true);
  for(const side of [-1,1]){
    const eye=named(driver,`noya-eye-${side}`),glass=eye.getObjectByName('driver-noya-amber-glass');
    const front=new THREE.Vector3(0,0,-1).transformDirection(eye.matrixWorld);
    for(const yaw of [-.38,0,.38]){
      const direction=front.clone().applyAxisAngle(new THREE.Vector3(0,1,0),yaw);
      const on=(u,v)=>glass.localToWorld(new THREE.Vector3(u,v,Math.sqrt(1-u*u-v*v)));
      for(const [u,v] of [[0,.85],[0,.6],[.4,.5],[-.4,.5]])
        assert.equal(firstHit(driver,on(u,v),direction)?.name,'driver-noya-head',`eye ${side}, yaw ${yaw}: the lid covers ${u}/${v}`);
      for(const [u,v] of [[.5,-.3],[-.5,-.3],[.35,-.6],[-.35,-.6],[0,-.75]])
        assert.equal(firstHit(driver,on(u,v),direction)?.name,'driver-noya-amber-glass',`eye ${side}, yaw ${yaw}: amber shows at ${u}/${v}`);
    }
  }
});

test('Yuzu stitched crescents stay visible on the face from front and 3/4 views',()=>{
  const driver=buildDriver(THREE,'yuzu');driver.updateMatrixWorld(true);
  for(const side of [-1,1]){
    const eye=named(driver,`yuzu-crescent-eye-${side}`);
    eye.geometry.computeBoundingBox();
    const box=eye.geometry.boundingBox,half=(box.max.x-box.min.x)/2,centre=(box.max.x+box.min.x)/2,position=eye.geometry.getAttribute('position');
    const middle=[],ends=[];
    for(let i=0;i<position.count;i++){const x=position.getX(i)-centre;if(Math.abs(x)<half*.15)middle.push(position.getY(i));if(Math.abs(x)>half*.8)ends.push(position.getY(i));}
    const average=list=>list.reduce((n,y)=>n+y,0)/list.length;
    assert(average(middle)>average(ends)+.005,'crescents arch upward like smiling closed eyes');
    for(const yaw of [-.38,0,.38])for(const elevation of [0,.15,.3]){
      const direction=new THREE.Vector3(-Math.sin(yaw),-elevation,-Math.cos(yaw)).normalize();
      for(const s of [-.6,0,.6]){
        const width=.060,bow=.046,sag=.0071,point=eye.localToWorld(new THREE.Vector3(s*width,bow*(1-s*s)-bow*.5,-sag*s*s));
        assert.equal(firstHit(driver,point.clone().addScaledVector(direction,-1),direction)?.name,eye.name,
          `crescent ${side}, yaw ${yaw}, elevation ${elevation}, sample ${s}`);
      }
    }
  }
});

test('geometry fits a mobile driver budget and batches fine strands',()=>{
  for(const id of ['yuzu','noya']){
    const driver=buildDriver(THREE,id),list=meshes(driver);
    const triangles=list.reduce((n,p)=>n+(p.geometry.index?.count||p.geometry.attributes.position.count)/3*(p.isInstancedMesh?p.count:1),0);
    assert(triangles<30000,`${id} should stay below 30k triangles`);
    assert(list.length<=24,`${id} should batch static details and strands`);
    assert(list.some(p=>p.isInstancedMesh&&p.count>300));
    for(const mesh of list){
      for(const [name,attribute] of Object.entries(mesh.geometry.attributes)){
        assert(attribute.array.every(Number.isFinite),`invalid ${name} breaks rendering or lighting`);
      }
      if(mesh.geometry.type==='BufferGeometry'){
        const normals=mesh.geometry.attributes.normal;
        for(let i=0;i<normals.count;i++){
          const length=Math.hypot(normals.getX(i),normals.getY(i),normals.getZ(i));
          assert(length>.98&&length<1.02,'batched details must retain normalized surface lighting');
        }
      }
      if(mesh.isInstancedMesh)assert(mesh.instanceMatrix.array.every(Number.isFinite));
    }
  }
});

test('steering remains forward and does not move the seated root or look toward the rear camera',()=>{
  for(const id of ['yuzu','noya']){
    const driver=buildDriver(THREE,id);driver.position.set(.4,.68,-.18);
    const seat=driver.position.clone();
    for(const steer of [-100,-1,0,1,100,NaN]){
      updateDriverPose(driver,{steer,mood:'cheer',time:123,speed:70});
      driver.updateMatrixWorld(true);
      const forward=new THREE.Vector3(0,0,1).transformDirection(driver.userData.pose.head.matrixWorld);
      assert(forward.z>.98,'driver must continue looking at the road');
      assert.deepEqual(driver.position.toArray(),seat.toArray());
    }
    updateDriverPose(driver,{steer:1,time:14,speed:70,motion:false});
    assert.equal(driver.userData.pose.rig.rotation.z,0);assert.equal(driver.userData.pose.head.rotation.y,0);
    updateDriverPose(driver,{steer:1,time:17,speed:0});
    assert.equal(driver.userData.pose.head.rotation.x,0,'parked drivers should not bob');
  }
});

test('Noya flicks only the cream tail tip, gently, and only while driving with motion allowed',()=>{
  const driver=buildDriver(THREE,'noya'),tip=driver.userData.pose.tail,angle=()=>2*Math.acos(Math.min(1,Math.abs(tip.quaternion.w)));
  assert.equal(tip.name,'driver-noya-tail-tip');
  let largest=0;
  for(let time=0;time<5.6;time+=.05){updateDriverPose(driver,{time,speed:60});largest=Math.max(largest,angle());}
  assert(largest>.1&&largest<.2,'a small, calm flick');
  updateDriverPose(driver,{time:.27,speed:0});assert.equal(angle(),0,'parked cats keep still');
  updateDriverPose(driver,{time:.27,speed:60,motion:false});assert.equal(angle(),0,'reduced motion keeps the tail still');
  assert.equal(buildDriver(THREE,'yuzu').userData.pose.tail,undefined);
});

test('car paint never recolours driver identity and height textures remain caller-owned',()=>{
  const texture=new THREE.Texture(),originalWrap=texture.wrapS,originalSpace=texture.colorSpace;
  const car=buildAlternativeCar('roadster'),noya=buildDriver(THREE,'noya',{feltTexture:texture}),yuzu=buildDriver(THREE,'yuzu',{feltTexture:texture});
  car.add(noya);car.add(yuzu);
  assert.equal(named(noya,'noya-velvet-body').material.bumpMap,texture);
  assert(meshes(noya).concat(meshes(yuzu)).every(p=>p.material.map===null),'the pink felt photo must not tint the friends');
  customizeCar(car,{paint:'#ff0000',wheelColor:'#ff0000'});
  assert.equal(named(noya,'noya-velvet-body').material.color.getHexString(),'1c1c38');
  assert.equal(named(noya,'noya-cream-tail-tip').material.color.getHexString(),'f4eee2');
  assert.equal(named(yuzu,'yuzu-knit-dress').material.color.getHexString(),'f7d886');
  assert.equal(texture.wrapS,originalWrap);assert.equal(texture.colorSpace,originalSpace);
  assert.throws(()=>buildDriver(THREE,'unknown'),RangeError);
});

test('legacy driver names open the friends who took over their seats',()=>{
  assert.equal(driverId('noya'),'noya');assert.equal(driverId('yuzu'),'yuzu');
  assert.equal(driverId('kkamong'),'noya');assert.equal(driverId('marin'),'yuzu');assert.equal(driverId('marine'),'yuzu');
  for(const value of ['unknown','toString','__proto__','',undefined,null,7])assert.equal(driverId(value),null);
  assert.equal(buildDriver(THREE).userData.driverId,'yuzu');
  assert.equal(buildDriver(THREE,'kkamong').name,'driver-noya');
  assert.equal(buildDriver(THREE,'marin').userData.driverId,'yuzu');
});
