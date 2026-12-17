import * as THREE from './scene-assets/three.module.js';

// 우리 방 친구(노야 · 유주)가 함께 쓰는 입체 연장: 가로 단면을 쌓은 몸, 굵기가 바뀌는 관, 겉면 솜털, 바느질 결.
// 모두 이 자리에서 계산한다. 그림을 오려 붙이거나 내려받지 않는다.
export const TAU=Math.PI*2;
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
/** a에서 b까지 부드럽게 0에서 1로 간다. */
export const ease=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
/** start초부터 length초 동안 한 번 올랐다 내려오는 값(0 · 1 · 0). */
export const pulse=(t,start,length)=>t>start&&t<start+length?Math.sin((t-start)/length*Math.PI):0;
export function seeded(seed){let state=seed>>>0;return()=>{state=(state+0x6d2b79f5)>>>0;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}

/** 세 방향으로 부드럽게 이어지는 얼룩(0..1). 천의 은은한 명암에 쓴다. */
export function mottle(x,y,z){
 const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),fx=x-ix,fy=y-iy,fz=z-iz,s=t=>t*t*(3-2*t),u=s(fx),v=s(fy),w=s(fz);
 const hash=(a,b,c)=>{let n=Math.imul(a,374761393)^Math.imul(b,668265263)^Math.imul(c,2147483647);n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967295;};
 let value=0;for(let a=0;a<2;a++)for(let b=0;b<2;b++)for(let c=0;c<2;c++)value+=hash(ix+a,iy+b,iz+c)*(a?u:1-u)*(b?v:1-v)*(c?w:1-w);return value;
}

// 단면 한 줄: [높이, 반폭, 앞 깊이, 뒤 깊이, 가로 중심, 앞뒤 중심]. 맨 아래와 맨 위 줄의 반폭이 0이면 둥글게 닫힌다.
const curves=new WeakMap();
/** 단면 줄 사이를 균일 3차 B-스플라인으로 잇는다. 이웃 값 밖으로 튀지 않고, 잰 줄마다 꺾이지 않는다. */
export function sectionAt(profile,y){
 let state=curves.get(profile);
 if(!state){
  const controls=[profile[0],profile[0],...profile,profile.at(-1),profile.at(-1)],spans=controls.length-3;
  const at=u=>{
   const scaled=clamp(u,0,1)*spans,index=Math.min(spans-1,Math.floor(scaled)),t=scaled-index;
   const weights=[(1-t)**3/6,(3*t**3-6*t*t+4)/6,(-3*t**3+3*t*t+3*t+1)/6,t**3/6],value=[];
   for(let c=0;c<6;c++)value.push(weights.reduce((sum,w,i)=>sum+w*controls[index+i][c],0));return value;
  };
  const raw=target=>{let lo=0,hi=1;for(let i=0;i<26;i++){const mid=(lo+hi)/2;if(at(mid)[0]<target)lo=mid;else hi=mid;}const result=at((lo+hi)/2);result[0]=target;return result;};
  // 닫히는 끝은 제곱근 뚜껑으로 바꿔, 뾰족한 원뿔이 아니라 둥근 봉우리가 되게 한다.
  const start=profile[0][0],end=profile.at(-1)[0],length=Math.min(.028,(end-start)*.09),caps=[];
  for(const direction of [1,-1]){
   const tip=direction===1?profile[0]:profile.at(-1),join=tip[0]+direction*length,point=raw(join),before=raw(join-.0001),after=raw(join+.0001),entries=[];
   for(let c=1;c<=3;c++){
    if(tip[c]!==0)continue;
    const r=point[c],slope=(after[c]-before[c])/.0002*direction;let a=(2*r*r-2*r*slope*length)/length,b=(2*r*slope*length-r*r)/(length*length);
    if(a<=0){a=r*r/length;b=0;}entries[c]={a,b};
   }
   caps.push({direction,tip:tip[0],length,entries});
  }
  state={raw,caps};curves.set(profile,state);
 }
 const value=state.raw(y);
 for(const cap of state.caps){const t=(y-cap.tip)*cap.direction;if(t<0||t>cap.length)continue;for(const c of [1,2,3]){const entry=cap.entries[c];if(entry)value[c]=Math.sqrt(Math.max(0,entry.a*t+entry.b*t*t));}}
 return value;
}
/** 단면 위 한 점. 각도 0이 정면(+Z), 양수는 +X 쪽이다. */
export function pointOn(profile,y,angle,target=new THREE.Vector3()){
 const p=sectionAt(profile,y),s=Math.sin(angle),c=Math.cos(angle);return target.set(p[4]+p[1]*s,y,p[5]+(c>=0?p[2]:p[3])*c);
}
/** 높이 y, 가로 x에서 정면 겉면의 앞뒤 자리. */
export function frontAt(profile,x,y){const p=sectionAt(profile,y),s=clamp((x-p[4])/Math.max(1e-6,p[1]),-1,1);return p[5]+p[2]*Math.sqrt(Math.max(0,1-s*s));}

/** 단면을 쌓은 닫힌 몸. shape가 있으면 점마다 손볼 수 있다(갈비 골, 후드 안, 눈 자리). uv는 [둘레, 높이] 칸 수.
 *  색(shade)은 점마다 [r,g,b]나 밝기 하나를 돌려준다. 이음매는 뒤에 있고 법선을 맞춰 티가 나지 않는다. */
export function loft(profile,{radial=64,rows=64,uv=[1,1],shape=null,shade=null}={}){
 const positions=[],uvs=[],colours=[],indices=[],rings=[],bottom=profile[0],top=profile.at(-1),point=new THREE.Vector3(),info={angle:0,y:0,t:0,section:null,depth:0};
 const add=(x,y,z,u,v,angle,section)=>{
  point.set(x,y,z);info.angle=angle;info.y=y;info.t=(y-bottom[0])/(top[0]-bottom[0]);info.section=section;info.depth=0;if(shape)shape(point,info);
  const i=positions.length/3;positions.push(point.x,point.y,point.z);uvs.push(u,v);
  if(shade){const c=shade(point,info);if(Array.isArray(c))colours.push(...c);else colours.push(c,c,c);}return i;
 };
 const low=add(bottom[4],bottom[0],bottom[5],.5*uv[0],0,0,bottom);
 for(let row=1;row<rows;row++){
  const t=row/rows,y=bottom[0]+(top[0]-bottom[0])*(.5-.5*Math.cos(Math.PI*t)),p=sectionAt(profile,y),ring=[];if(p[1]<1e-6)continue;
  for(let j=0;j<=radial;j++){const angle=-Math.PI+j/radial*TAU,s=Math.sin(angle),c=Math.cos(angle);ring.push(add(p[4]+p[1]*s,y,p[5]+(c>=0?p[2]:p[3])*c,j/radial*uv[0],(y-bottom[0])/(top[0]-bottom[0])*uv[1],angle,p));}
  rings.push(ring);
 }
 for(let j=0;j<radial;j++)indices.push(low,rings[0][j+1],rings[0][j]);
 for(let row=0;row<rings.length-1;row++)for(let j=0;j<radial;j++){const a=rings[row][j],b=rings[row][j+1],c=rings[row+1][j],d=rings[row+1][j+1];indices.push(a,b,c,b,d,c);}
 const high=add(top[4],top[0],top[5],.5*uv[0],uv[1],0,top),last=rings.at(-1);for(let j=0;j<radial;j++)indices.push(high,last[j],last[j+1]);
 const geometry=build(positions,uvs,indices,colours);
 const normals=geometry.getAttribute('normal'),first=new THREE.Vector3(),other=new THREE.Vector3();
 for(const ring of rings){const a=ring[0],b=ring.at(-1);first.fromBufferAttribute(normals,a).add(other.fromBufferAttribute(normals,b)).normalize();normals.setXYZ(a,first.x,first.y,first.z);normals.setXYZ(b,first.x,first.y,first.z);}
 return geometry;
}
function build(positions,uvs,indices,colours){
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
 if(colours.length)geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}

/** 굵기와 단면이 자유로운 관. radius(t,angle)이 반지름, frame이 있으면 단면의 위쪽을 그 방향으로 잡는다.
 *  caps: 'both' · 'end' · 'none'. 닫는 끝은 둥글다. uv는 [둘레, 길이] 칸 수. */
export function tube(points,radius,{segments=40,radial=14,caps='end',uv=[1,1],closed=false,up=null,shade=null}={}){
 const curve=points instanceof THREE.Curve?points:new THREE.CatmullRomCurve3(points.map(p=>p instanceof THREE.Vector3?p:new THREE.Vector3(...p)),closed,'centripetal');
 const frames=curve.computeFrenetFrames(segments,closed),positions=[],uvs=[],colours=[],indices=[],centre=new THREE.Vector3(),normal=new THREE.Vector3(),side=new THREE.Vector3(),p=new THREE.Vector3(),capStart=caps==='both'&&!closed,capEnd=caps!=='none'&&!closed;
 for(let i=0;i<=segments;i++){
  const t=i/segments;curve.getPointAt(t,centre);
  if(up){side.crossVectors(frames.tangents[i],up).normalize();normal.crossVectors(side,frames.tangents[i]).normalize();}
  else{normal.copy(frames.normals[i]);side.copy(frames.binormals[i]);}
  const round=clamp(Math.min(capStart?t/.06:1,capEnd?(1-t)/.06:1),0,1),close=Math.max(.002,Math.sqrt(round*(2-round)));
  for(let j=0;j<=radial;j++){
   const angle=j/radial*TAU,r=radius(t,angle)*close;p.copy(centre).addScaledVector(normal,Math.cos(angle)*r).addScaledVector(side,Math.sin(angle)*r);
   positions.push(p.x,p.y,p.z);uvs.push(j/radial*uv[0],t*uv[1]);if(shade){const c=shade(p,t,angle);if(Array.isArray(c))colours.push(...c);else colours.push(c,c,c);}
  }
 }
 const width=radial+1;for(let i=0;i<segments;i++)for(let j=0;j<radial;j++){const a=i*width+j,b=a+1,c=a+width,d=c+1;indices.push(a,c,b,b,c,d);}
 const geometry=build(positions,uvs,indices,colours),normals=geometry.getAttribute('normal'),first=new THREE.Vector3(),other=new THREE.Vector3();
 // 바깥을 보게 뒤집히지 않았는지 첫 고리로 확인한다(위 방향을 준 관은 감는 방향이 바뀔 수 있다).
 curve.getPointAt(.5,centre);const mid=Math.round(segments/2)*width;first.fromBufferAttribute(normals,mid);p.fromBufferAttribute(geometry.getAttribute('position'),mid).sub(centre);
 if(first.dot(p)<0)flip(geometry);
 for(let i=0;i<=segments;i++){const a=i*width,b=a+radial;first.fromBufferAttribute(normals,a).add(other.fromBufferAttribute(normals,b)).normalize();normals.setXYZ(a,first.x,first.y,first.z);normals.setXYZ(b,first.x,first.y,first.z);}
 return {geometry,curve};
}

/** 천 한 장. point(u,v,target)가 자리를 정한다(u, v는 0..1). 바깥은 outward(점)이 가리키는 쪽이고, uv는 [가로, 세로] 칸 수다. */
export function sheet(point,{columns,rows,uv=[1,1],outward=null,shade=null}={}){
 const positions=[],uvs=[],colours=[],indices=[],p=new THREE.Vector3(),n=new THREE.Vector3(),width=columns+1;
 for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){const u=i/columns,v=j/rows;point(u,v,p);positions.push(p.x,p.y,p.z);uvs.push(u*uv[0],v*uv[1]);if(shade){const c=shade(p,u,v);if(Array.isArray(c))colours.push(...c);else colours.push(c,c,c);}}
 for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){const a=j*width+i,b=a+1,c=a+width,d=c+1;indices.push(a,b,c,b,d,c);}
 const geometry=build(positions,uvs,indices,colours);
 if(outward){const middle=Math.round(rows/2)*width+Math.round(columns/2);p.fromBufferAttribute(geometry.getAttribute('position'),middle);n.fromBufferAttribute(geometry.getAttribute('normal'),middle);if(n.dot(outward(p))<0)flip(geometry);}
 return geometry;
}
function flip(geometry){const index=geometry.index;for(let i=0;i<index.count;i+=3){const b=index.getX(i+1);index.setX(i+1,index.getX(i+2));index.setX(i+2,b);}geometry.computeVertexNormals();}

/** 두 덩어리를 k만큼 둥글게 이어 붙인 거리와, 둥글게 깎아 낸 거리. */
export const blend=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k*.25;};
export const carve=(a,b,k)=>-blend(-a,-b,k);
/** 중심에서 잰 (x,y,z)와 세 반지름으로 구한 타원체 겉까지의 거리(안이 음수). */
export const egg=(x,y,z,a,b,c)=>{const u=x/a,v=y/b,w=z/c,k=Math.hypot(u,v,w),g=Math.hypot(u/a,v/b,w/c);return g<1e-9?-Math.min(a,b,c):k*(k-1)/g;};
/** 겉면의 한 점이 둘레에 얼마나 트여 있는지(1 열림, 0 막힘). 눈 자리와 목 아래의 그늘에 쓴다. */
export function openness(distance,p,n,reach=.10){let sum=0,weight=0;for(let i=1;i<=4;i++){const h=reach*i/4,w=1/i;sum+=w*clamp(distance(p.x+n.x*h,p.y+n.y*h,p.z+n.z*h)/h,0,1);weight+=w;}return sum/weight;}

/** 부드럽게 이어 붙인 덩어리(겉까지의 거리 함수)를 그물 하나로 뜬다. 칸마다 점 하나를 두고 겉면까지 밀어 붙이며, 법선은 거리의 기울기로 구해
 *  귀 · 눈꺼풀 · 목이 이음매 없이 한 덩어리로 보인다. keep이 거짓인 점만 모인 자리(가려진 속)는 버린다.
 *  한 덩어리를 두 그물로 나눠 뜰 때는 skin에 나누기 전 거리를 주어, 자른 가장자리의 법선이 꺾이지 않게 한다. */
export function sculpt(distance,{min,max,cell,shade=null,keep=null,skin=null}){
 const [nx,ny,nz]=[0,1,2].map(i=>Math.ceil((max[i]-min[i])/cell)+1),field=new Float32Array(nx*ny*nz),block=5,reach=(block*.5*Math.sqrt(3)+1)*cell*1.35;
 // 겉에서 먼 덩어리는 한 번만 재고 통째로 안이나 밖으로 채운다.
 for(let bz=0;bz<nz;bz+=block)for(let by=0;by<ny;by+=block)for(let bx=0;bx<nx;bx+=block){
  const ex=Math.min(nx,bx+block),ey=Math.min(ny,by+block),ez=Math.min(nz,bz+block),half=(block-1)/2,far=distance(min[0]+(bx+half)*cell,min[1]+(by+half)*cell,min[2]+(bz+half)*cell),skip=Math.abs(far)>reach;
  for(let z=bz;z<ez;z++)for(let y=by;y<ey;y++)for(let x=bx;x<ex;x++)field[(z*ny+y)*nx+x]=skip?far:distance(min[0]+x*cell,min[1]+y*cell,min[2]+z*cell);
 }
 const corner=[0,1,nx,nx+1,nx*ny,nx*ny+1,nx*ny+nx,nx*ny+nx+1],edges=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]],ids=new Int32Array(nx*ny*nz).fill(-1),points=[];
 for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
  const i=(z*ny+y)*nx+x;let inside=0;for(let c=0;c<8;c++)if(field[i+corner[c]]<0)inside++;if(inside===0||inside===8)continue;
  let px=0,py=0,pz=0,count=0;for(const [a,b] of edges){const da=field[i+corner[a]],db=field[i+corner[b]];if(da<0===db<0)continue;const t=da/(da-db);px+=(a&1)+((b&1)-(a&1))*t;py+=(a>>1&1)+((b>>1&1)-(a>>1&1))*t;pz+=(a>>2)+((b>>2)-(a>>2))*t;count++;}
  ids[i]=points.length/3;points.push(min[0]+(x+px/count)*cell,min[1]+(y+py/count)*cell,min[2]+(z+pz/count)*cell);
 }
 const total=points.length/3,slopes=new Float32Array(total*3),step=cell*.22,g=[0,0,0];
 const slope=(x,y,z,f=distance)=>{const a=f(x+step,y-step,z-step),b=f(x-step,y-step,z+step),c=f(x-step,y+step,z-step),d=f(x+step,y+step,z+step);g[0]=(a-b-c+d)/(4*step);g[1]=(-a-b+c+d)/(4*step);g[2]=(-a+b-c+d)/(4*step);return g[0]*g[0]+g[1]*g[1]+g[2]*g[2];};
 for(let i=0;i<total;i++){
  const k=i*3;for(let pass=0;pass<2;pass++){const x=points[k],y=points[k+1],z=points[k+2],size=slope(x,y,z),move=size>1e-6?clamp(distance(x,y,z)/size,-cell,cell):0;points[k]-=g[0]*move;points[k+1]-=g[1]*move;points[k+2]-=g[2]*move;}
  const length=Math.sqrt(slope(points[k],points[k+1],points[k+2],skin||distance))||1;slopes[k]=g[0]/length;slopes[k+1]=g[1]/length;slopes[k+2]=g[2]/length;
 }
 const seen=new Uint8Array(total),p=new THREE.Vector3(),n=new THREE.Vector3(),used=new Int32Array(total).fill(-1),positions=[],normals=[],colours=[],indices=[];
 for(let i=0;i<total;i++)seen[i]=!keep||keep(p.fromArray(points,i*3))?1:0;
 const place=i=>{if(used[i]>=0)return used[i];used[i]=positions.length/3;p.fromArray(points,i*3);n.fromArray(slopes,i*3);positions.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);if(shade){const c=shade(p,n);if(Array.isArray(c))colours.push(...c);else colours.push(c,c,c);}return used[i];};
 const gap=(a,b)=>(points[a*3]-points[b*3])**2+(points[a*3+1]-points[b*3+1])**2+(points[a*3+2]-points[b*3+2])**2;
 const quad=(a,b,c,d,flip)=>{
  if(!(seen[a]||seen[b]||seen[c]||seen[d]))return;if(flip)[b,d]=[d,b];
  const even=gap(a,c)<=gap(b,d);a=place(a);b=place(b);c=place(c);d=place(d);
  if(even)indices.push(a,b,c,a,c,d);else indices.push(b,c,d,b,d,a);
 };
 for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
  const i=(z*ny+y)*nx+x,here=field[i]<0;
  if(y&&z&&here!==field[i+1]<0)quad(ids[i-nx-nx*ny],ids[i-nx*ny],ids[i],ids[i-nx],!here);
  if(x&&z&&here!==field[i+nx]<0)quad(ids[i-nx*ny-1],ids[i-1],ids[i],ids[i-nx*ny],!here);
  if(x&&y&&here!==field[i+nx*ny]<0)quad(ids[i-1-nx],ids[i-nx],ids[i],ids[i-1],!here);
 }
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
 if(colours.length)geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));geometry.setIndex(indices);geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}

/** 겉면에 얇은 솜털을 세운다. 선 두 토막씩, 겉면 넓이에 고르게, 조금씩 눕는다. 그림자도 눌림도 받지 않는 장식이다. */
export function surfaceFuzz(geometry,{count,seed=1,palette,length,lean=.6,skip=()=>false}){
 const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal'),index=geometry.index,faces=index.count/3,areas=new Float64Array(faces);
 const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),u=new THREE.Vector3(),v=new THREE.Vector3();let total=0;
 for(let f=0;f<faces;f++){a.fromBufferAttribute(position,index.getX(f*3));b.fromBufferAttribute(position,index.getX(f*3+1));c.fromBufferAttribute(position,index.getX(f*3+2));total+=u.subVectors(b,a).cross(v.subVectors(c,a)).length()*.5;areas[f]=total;}
 const random=seeded(seed),positions=[],colours=[],point=new THREE.Vector3(),n=new THREE.Vector3(),side=new THREE.Vector3(),middle=new THREE.Vector3(),end=new THREE.Vector3(),colour=new THREE.Color();
 for(let k=0;k<count&&total>0;k++){
  const target=random()*total;let lo=0,hi=faces-1;while(lo<hi){const mid=(lo+hi)>>1;if(areas[mid]<target)lo=mid+1;else hi=mid;}
  let s=random(),t=random();if(s+t>1){s=1-s;t=1-t;}const w=1-s-t,ia=index.getX(lo*3),ib=index.getX(lo*3+1),ic=index.getX(lo*3+2);
  point.fromBufferAttribute(position,ia).multiplyScalar(w).addScaledVector(b.fromBufferAttribute(position,ib),s).addScaledVector(c.fromBufferAttribute(position,ic),t);
  n.fromBufferAttribute(normal,ia).multiplyScalar(w).addScaledVector(u.fromBufferAttribute(normal,ib),s).addScaledVector(v.fromBufferAttribute(normal,ic),t).normalize();
  if(skip(point,n))continue;
  side.set(random()-.5,random()-.5,random()-.5).cross(n).normalize();const size=length[0]+random()*(length[1]-length[0]);
  middle.copy(point).addScaledVector(n,size*.55).addScaledVector(side,size*lean*.35);end.copy(point).addScaledVector(n,size*.95).addScaledVector(side,size*lean*(.7+random()*.5));
  positions.push(point.x,point.y,point.z,middle.x,middle.y,middle.z,middle.x,middle.y,middle.z,end.x,end.y,end.z);colour.set(palette[Math.floor(random()*palette.length)]);for(let q=0;q<4;q++)colours.push(colour.r,colour.g,colour.b);
 }
 const lines=new THREE.BufferGeometry();lines.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));lines.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));lines.computeBoundingSphere();return lines;
}

/** 짧은 털 한 겹의 높이 그림(이어 붙여도 이음매가 없다). 털은 위아래로 눕고 spread만큼 흐트러진다. 길이와 굵기는 그림 칸 수다. */
export function strokeNap(size,{seed=1,count=4000,length=9,width=1.8,spread=.5}={}){
 const random=seeded(seed),heights=new Float32Array(size*size),data=new Uint8Array(size*size*4);
 for(let k=0;k<count;k++){
  const cx=random()*size,cy=random()*size,angle=(random()+random()-1)*spread*1.6,sx=Math.sin(angle),sy=Math.cos(angle),long=length*(.65+random()*.7),wide=width*(.75+random()*.5),lift=.45+random()*.55,reach=Math.ceil(long+wide);
  for(let y=-reach;y<=reach;y++)for(let x=-reach;x<=reach;x++){const along=x*sx+y*sy,across=x*sy-y*sx;if(Math.abs(along)>long||Math.abs(across)>wide*2)continue;const value=lift*Math.exp(-((across/wide)**2)*1.6)*Math.sqrt(Math.max(0,1-(along/long)**2))*(.72+.28*along/long),i=((Math.floor(cy+y)+size*2)%size)*size+(Math.floor(cx+x)+size*2)%size;if(value>heights[i])heights[i]=value;}
 }
 for(let i=0;i<heights.length;i++){const value=255*clamp(heights[i],0,1);data.set([value,value,value,255],i*4);}
 const texture=new THREE.DataTexture(data,size,size);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;texture.anisotropy=4;texture.needsUpdate=true;return texture;
}

/** 높이 값 한 장(0..1)으로 결 그림과 요철 그림을 만든다. 요철 세기는 strength, 골과 마루의 색은 low · high(0..1 세 값)다. */
export function reliefMaps(heights,size,{strength=2.4,low=[.8,.8,.8],high=[1,1,1],anisotropy=4}={}){
 const albedo=new Uint8Array(size*size*4),normal=new Uint8Array(size*size*4),n=new THREE.Vector3(),at=(x,y)=>heights[((y+size)%size)*size+(x+size)%size];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=(y*size+x)*4,h=at(x,y);for(let c=0;c<3;c++)albedo[i+c]=Math.round(255*clamp(low[c]+(high[c]-low[c])*h,0,1));albedo[i+3]=255;
  n.set(-(at(x+1,y)-at(x-1,y))*strength,-(at(x,y+1)-at(x,y-1))*strength,1).normalize();normal[i]=(n.x*.5+.5)*255;normal[i+1]=(n.y*.5+.5)*255;normal[i+2]=(n.z*.5+.5)*255;normal[i+3]=255;
 }
 const texture=(bytes,colour)=>{const t=new THREE.DataTexture(bytes,size,size);if(colour)t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.anisotropy=anisotropy;t.needsUpdate=true;return t;};
 return {map:texture(albedo,true),normalMap:texture(normal,false)};
}
