// ================= ACTORS: skinned characters, cars, FX =================
// ---------- characters (one skinned draw call each) ----------
// vertex slots baked in Blender: 0 skin 1 shirt 2 pants 3 shoes 4 hair 5 dark 6 white 7 accent(jacket/cap)
function boneDefs(fem){const sy=fem?4.1:4.55;return[
  ['root',-1,[0,0,0]],['hips',0,[0,13.4,0]],['torso',1,[0,0,0]],['head',2,[-.15,9.1,0]],
  ['uarmL',2,[-.25,7.7,-sy]],['farmL',4,[0,-5.5,0]],['uarmR',2,[-.25,7.7,sy]],['farmR',6,[0,-5.5,0]],
  ['thighL',1,[0,-.1,-1.95]],['shinL',8,[.15,-6.1,0]],['thighR',1,[0,-.1,1.95]],['shinR',10,[.15,-6.1,0]]]}
const bodyCache={};
function bodyGeo(fem,jacket,hair){const key=fem+'|'+jacket+'|'+hair;if(bodyCache[key])return bodyCache[key];
  const defs=boneDefs(fem),wp=[];defs.forEach((d,i)=>{const p=new THREE.Vector3(...d[2]);if(d[1]>=0)p.add(wp[d[1]]);wp[i]=p});
  const bi=n=>defs.findIndex(d=>d[0]===n),sx=fem?'f':'m';
  const parts=[['hips_'+sx,'hips'],['torso_'+sx+(jacket?'j':''),'torso'],['head','head'],['uarm_'+sx,'uarmL'],['farm_'+sx,'farmL'],['uarm_'+sx,'uarmR'],['farm_'+sx,'farmR'],['thigh','thighL'],['shin','shinL'],['thigh','thighR'],['shin','shinR']];
  if(hair)parts.push(['hair_'+hair,'head']);
  let nv=0,ni=0;for(const[m]of parts){nv+=model(m).nv;ni+=model(m).idx.length}
  const pos=new Float32Array(nv*3),nr=new Float32Array(nv*3),si=new Uint16Array(nv*4),sw=new Float32Array(nv*4),slot=new Uint8Array(nv),idx=new Uint16Array(ni);
  let v0=0,i0=0;for(const[mn,bn]of parts){const m=model(mn),b=bi(bn),o=wp[b];
    for(let k=0;k<m.nv;k++){pos[(v0+k)*3]=m.pos[k*3]+o.x;pos[(v0+k)*3+1]=m.pos[k*3+1]+o.y;pos[(v0+k)*3+2]=m.pos[k*3+2]+o.z;nr.set(m.nr.subarray(k*3,k*3+3),(v0+k)*3);si[(v0+k)*4]=b;sw[(v0+k)*4]=1;slot[v0+k]=m.slot[k]}
    for(let k=0;k<m.idx.length;k++)idx[i0+k]=m.idx[k]+v0;v0+=m.nv;i0+=m.idx.length}
  return bodyCache[key]={attrs:{position:new THREE.BufferAttribute(pos,3),normal:new THREE.BufferAttribute(nr,3),skinIndex:new THREE.Uint16BufferAttribute(si,4),skinWeight:new THREE.BufferAttribute(sw,4)},index:new THREE.BufferAttribute(idx,1),slot,nv,defs}}
const pedMat=new THREE.MeshStandardMaterial({vertexColors:true,skinning:true,roughness:.68});
const gunMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.35,metalness:.8});
const GUNGEO={};const gunGeo=k=>GUNGEO[k]||(GUNGEO[k]=slotGeo(k,[C('#1d1e21'),C('#2e241b')]));
const bodyPool={};
function makeBody(look){const key=look.fem+'|'+look.jacket+'|'+look.hair;let b=(bodyPool[key]||[]).pop();
  if(!b){const bg=bodyGeo(look.fem,look.jacket,look.hair),g=new THREE.BufferGeometry();for(const k in bg.attrs)g.setAttribute(k,bg.attrs[k]);g.setIndex(bg.index);
    g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(bg.nv*3),3));g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,14,0),24);
    const bones=bg.defs.map(d=>{const o=new THREE.Bone();o.name=d[0];o.position.set(...d[2]);return o});bg.defs.forEach((d,i)=>{if(d[1]>=0)bones[d[1]].add(bones[i])});
    const m=new THREE.SkinnedMesh(g,pedMat);m.add(bones[0]);m.bind(new THREE.Skeleton(bones));m.castShadow=true;
    b={mesh:m,key,bone:{},bg,gun:null};bones.forEach(o=>b.bone[o.name]=o)}
  const ca=b.mesh.geometry.attributes.color,s=b.bg.slot;for(let i=0;i<b.bg.nv;i++){const c=look.col[s[i]];ca.array[i*3]=c.r;ca.array[i*3+1]=c.g;ca.array[i*3+2]=c.b}ca.needsUpdate=true;
  b.mesh.scale.setScalar(look.scale||1);b.mesh.rotation.set(0,0,0);scene.add(b.mesh);return b}
function freeBody(b){if(!b)return;b.mesh.parent&&b.mesh.parent.remove(b.mesh);setGun(b,null);(bodyPool[b.key]=bodyPool[b.key]||[]).push(b)}
const RPGGEO=(()=>{const g=new THREE.CylinderGeometry(1.4,1.4,20,12);g.rotateZ(PI/2);g.translate(2,1.6,0);return g})(),rpgMat=new THREE.MeshStandardMaterial({color:C('#4a5a2a'),roughness:.6,metalness:.3});
function setGun(b,k){if(b.gunK===k)return;if(b.gun){b.gun.parent.remove(b.gun);b.gun=null}b.gunK=k;if(!k)return;
  const g=k==='rpg'?new THREE.Mesh(RPGGEO,rpgMat):new THREE.Mesh(gunGeo(k==='shotgun'?'smg':k),gunMat);if(k==='shotgun')g.scale.set(1.7,1.05,1.05);g.position.set(.15,-5.9,0);g.rotation.z=-PI/2;g.castShadow=true;b.bone.farmR.add(g);b.gun=g}
const LK=(o)=>({fem:!!o.fem,jacket:!!o.jacket,hair:o.hair||'',scale:o.scale,col:[o.skin,o.shirt,o.pants,o.shoes,o.hairc||'#1a120c','#0b0b0d','#f4f1ea',o.acc||o.shirt].map(C)});
const SKINS=['#f1c9a5','#e0ac69','#c68642','#8d5524','#5c3a1e','#ffdbac','#b97a4e'],HAIRC=['#1a120c','#3a1c10','#6b4226','#c9a15b','#0c0c0c','#8a8a8a','#b8442a'];
const SHIRTS=['#ff4d6d','#3ec1d3','#ffd23f','#ffffff','#7bd389','#ff8c42','#b388ff','#f45d8c','#2e86de','#ffb3c6','#1abc9c','#f7f3e8'];
const PANTS=['#2b3346','#1b1b1f','#3c4a2a','#d9cbb0','#4a5a7a','#6b4b3a','#f2f2f2','#22324a'];
function randLook(){const fem=Math.random()<.45;return LK({fem,jacket:Math.random()<.28,hair:fem?mpick(['long','long','bun','short']):mpick(['short','buzz','afro','cap','short','buzz']),
  skin:mpick(SKINS),shirt:mpick(SHIRTS),pants:mpick(PANTS),shoes:mpick(['#f2f2f2','#1b1b1b','#7a4a2b','#e74c3c','#2e86de']),hairc:mpick(HAIRC),acc:mpick(['#f7f3e8','#2a2a2e','#c9b8a6','#e84393','#3d5a9e','#ffd23f','#5a3a24'])})}
const LOOKS={
  player:LK({jacket:1,hair:'short',skin:'#b97a4e',shirt:'#f2efe6',acc:'#1f8aa8',pants:'#2b3346',shoes:'#f2f2f2',hairc:'#140d08'}),
  marisol:LK({fem:1,hair:'bun',skin:'#e2b48b',shirt:'#ff5f9b',pants:'#262632',shoes:'#f2f2f2',hairc:'#2b140a'}),
  tito:LK({hair:'cap',skin:'#7a4a2b',shirt:'#f5c242',acc:'#7b2fbe',pants:'#3c4a2a',shoes:'#efefef',hairc:'#120b07'}),
  kane:LK({jacket:1,hair:'short',skin:'#f1c9a5',shirt:'#1a1c22',acc:'#ece4cf',pants:'#ece4cf',shoes:'#5a3a1a',hairc:'#9a9a9a',scale:1.04}),
  goon:()=>LK({jacket:1,hair:mpick(['buzz','cap','short']),skin:mpick(SKINS),shirt:'#a8202a',acc:'#16171b',pants:'#16171b',shoes:'#0d0d0d',hairc:'#0c0c0c'}),
  cop:()=>LK({hair:'cap',skin:mpick(SKINS),shirt:'#3d5a9e',acc:'#1b2a55',pants:'#1b2a55',shoes:'#0d0d0d'})};

// pose: o={ph,amt,run,aim,sit,dead,t,hands}
function animBody(b,o){const B=b.bone,s=Math.sin(o.ph||0),a=o.amt||0;
  for(const k in B)B[k].rotation.set(0,0,0);B.hips.position.y=13.4;
  if(o.dead!==undefined){const d=Math.min(1,o.dead);const e=1-(1-d)*(1-d);b.mesh.rotation.z=e*PI/2;b.mesh.position.y+=e*2.4;
    B.uarmL.rotation.x=e*1.2;B.uarmR.rotation.x=-e*1.2;B.thighL.rotation.x=e*.25;B.thighR.rotation.x=-e*.25;B.head.rotation.y=e*.6;return}
  b.mesh.rotation.z=0;B.head.scale.setScalar(CHEAT.bighead?1.9:1);
  if(o.dance){const t=(o.t||0)*.06;B.hips.rotation.y=Math.sin(t)*.35;B.hips.position.x=Math.sin(t)*.6;B.hips.position.y=13.4-Math.abs(Math.sin(t))*1.2;
    B.torso.rotation.z=Math.sin(t*2)*.08;B.torso.rotation.x=Math.sin(t)*.12;B.head.rotation.x=-Math.sin(t)*.1;B.head.rotation.z=Math.sin(t*2)*.12;
    B.uarmR.rotation.set(-.3,0,PI*.82);B.farmR.rotation.z=.3;B.uarmL.rotation.set(.4+Math.sin(t)*.3,0,.6+Math.sin(t*2)*.5);B.farmL.rotation.z=.9;
    B.thighL.rotation.z=Math.max(0,Math.sin(t))*.4;B.shinL.rotation.z=-Math.max(0,Math.sin(t))*.7;B.thighR.rotation.z=Math.max(0,-Math.sin(t))*.25;return}
  if(o.sit){B.thighL.rotation.z=B.thighR.rotation.z=1.5;B.shinL.rotation.z=B.shinR.rotation.z=-1.45;B.uarmL.rotation.z=B.uarmR.rotation.z=.95;B.farmL.rotation.z=B.farmR.rotation.z=.55;
    B.uarmL.rotation.x=.2;B.uarmR.rotation.x=-.2;B.head.rotation.y=(o.look||0);B.torso.rotation.z=.08;return}
  B.thighL.rotation.z=s*.6*a;B.thighR.rotation.z=-s*.6*a;
  B.shinL.rotation.z=-Math.max(0,Math.sin((o.ph||0)+1.4))*(.5+.6*a)*a;B.shinR.rotation.z=-Math.max(0,Math.sin((o.ph||0)+PI+1.4))*(.5+.6*a)*a;
  B.uarmL.rotation.z=-s*.5*a;B.uarmR.rotation.z=s*.5*a;B.farmL.rotation.z=B.farmR.rotation.z=.2+.45*a;
  B.uarmL.rotation.x=.09;B.uarmR.rotation.x=-.09;
  B.hips.position.y=13.4+Math.abs(Math.cos(o.ph||0))*.55*a-.25*a;B.hips.rotation.y=s*.12*a;B.torso.rotation.y=-s*.2*a;
  B.torso.rotation.z=-.16*Math.max(0,a-.7)+Math.sin((o.t||0)*.05)*.015;B.head.rotation.z=.08*Math.max(0,a-.7);
  if(o.hands){B.uarmL.rotation.set(.35,0,PI*.85);B.uarmR.rotation.set(-.35,0,PI*.85);B.farmL.rotation.z=B.farmR.rotation.z=.4}
  if(o.aim){const p=o.aimPitch||0;B.torso.rotation.y=-.25;B.uarmR.rotation.set(-.12,.25,PI/2-.04+p);B.farmR.rotation.set(0,0,.02);
    B.uarmL.rotation.set(.5,0,PI/2-.35+p);B.farmL.rotation.set(0,-.2,.55);B.head.rotation.y=.25}
  if(o.talk)B.head.rotation.x=Math.sin((o.t||0)*.3)*.05,B.uarmR.rotation.z=.4+Math.sin((o.t||0)*.12)*.3,B.farmR.rotation.z=1.1}

// ---------- cars ----------
// body slots: 0 paint 1 trim 2 chrome 3 head 4 tail 5 glass 6 - 7 - 8 livery 9 red 10 blue
const KINDS={sedan:{w:[15.2,9.2,4.6],seat:[-4,3.8,-4.6],max:10.4,acc:.17,turn:.046,hp:100,wheel:'wheel'},cop:{w:[15.2,9.2,4.6],seat:[-4,3.8,-4.6],max:11.2,acc:.19,turn:.048,hp:150,wheel:'wheel'},
  taxi:{w:[15.2,9.2,4.6],seat:[-4,3.8,-4.6],max:10,acc:.16,turn:.046,hp:100,wheel:'wheel'},sports:{w:[14.8,9.7,4.8],seat:[-6.5,2.4,-4.6],max:13.6,acc:.23,turn:.052,hp:90,wheel:'wheel'},
  suv:{w:[16,9.8,5.4],seat:[-1,6.4,-5],max:9.6,acc:.15,turn:.042,hp:160,wheel:'wheel_big'}};
const carShiny=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.2,metalness:.5,envMapIntensity:1.6});
const carTrim=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.7,metalness:.15});
const carGlass=new THREE.MeshStandardMaterial({color:C('#0a0f15'),roughness:.04,metalness:.9,transparent:true,opacity:.78,envMapIntensity:2.2});
const carLights=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const wheelMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.5,metalness:.55});
const wreckMat=new THREE.MeshStandardMaterial({color:C('#191716'),roughness:.95});
const GROUPOF=[0,1,0,3,3,2,1,0,0,4,5];
const carGeoBase={},wheelGeo={};
function carGeo(kind,paint){const base=carGeoBase[kind]||(carGeoBase[kind]=slotGeo('car_'+kind,[C('#888')],s=>GROUPOF[s]));
  const g=new THREE.BufferGeometry();for(const k of['position','normal'])g.setAttribute(k,base.attributes[k]);g.setIndex(base.index);for(const gr of base.groups)g.addGroup(gr.start,gr.count,gr.materialIndex);
  const m=model('car_'+kind),cols=[C(paint),C('#141518'),C('#cfd3d8'),new THREE.Color(3,2.85,2.5),new THREE.Color(2.4,.12,.08),C('#000'),C('#000'),C('#000'),C('#f2f2f2'),new THREE.Color(3,.1,.1),new THREE.Color(.2,.5,3)];
  const ca=new Float32Array(m.nv*3);for(let i=0;i<m.nv;i++){const c=cols[m.slot[i]];ca[i*3]=c.r;ca[i*3+1]=c.g;ca[i*3+2]=c.b}g.setAttribute('color',new THREE.BufferAttribute(ca,3));g.boundingSphere=base.boundingSphere;return g}
const headPoolMat=new THREE.MeshBasicMaterial({map:glowTex,color:C('#ffe3b0'),transparent:true,opacity:.35,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
const headPoolGeo=new THREE.PlaneGeometry(1,1);headPoolGeo.rotateX(-PI/2);
function carMesh(c){const K=KINDS[c.kind],g=new THREE.Group();
  const mats=[carShiny,carTrim,carGlass,carLights,carLights,carLights];
  if(c.kind==='cop'){c.redM=new THREE.MeshBasicMaterial({color:new THREE.Color(3,.1,.1),toneMapped:false});c.blueM=new THREE.MeshBasicMaterial({color:new THREE.Color(.2,.5,3),toneMapped:false});mats[4]=c.redM;mats[5]=c.blueM}
  const body=new THREE.Mesh(carGeo(c.kind,c.col),mats);body.castShadow=true;body.receiveShadow=true;g.add(body);
  const wg=wheelGeo[K.wheel]||(wheelGeo[K.wheel]=slotGeo(K.wheel,[C('#151515'),C('#b9bec4'),C('#e6e6e6')]));const wheels=[];
  for(const sx of[1,-1])for(const sz of[1,-1]){const w=new THREE.Mesh(wg,wheelMat);w.position.set(sx*K.w[0],K.w[2],sz*K.w[1]);w.rotation.order='YXZ';w.castShadow=true;g.add(w);wheels.push(w)}
  const hp=new THREE.Mesh(headPoolGeo,headPoolMat);hp.scale.set(60,1,44);hp.position.set(52,.6,0);hp.renderOrder=1;g.add(hp);
  g.userData={body,wheels,hp,mats};scene.add(g);return g}
const carPool={};
function getCarMesh(c){const L=carPool[c.kind];if(L&&L.length){const g=L.pop();c.mesh=g;const u=g.userData;if(c.kind==='cop'){c.redM=u.mats[4];c.blueM=u.mats[5]}u.body.material=u.mats;u.burnt=0;recolorCar(c);scene.add(g);return g}return c.mesh=carMesh(c)}
function freeCarMesh(c){if(c.drv){freeBody(c.drv);c.drv=null}if(!c.mesh)return;scene.remove(c.mesh);(carPool[c.kind]=carPool[c.kind]||[]).push(c.mesh);c.mesh=null}

// ---------- particles ----------
const MAXP=1400;
function partSystem(blend){const g=new THREE.BufferGeometry(),pos=new Float32Array(MAXP*3),col=new Float32Array(MAXP*4),size=new Float32Array(MAXP);
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('col',new THREE.BufferAttribute(col,4));g.setAttribute('size',new THREE.BufferAttribute(size,1));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:blend,uniforms:{uScale:{value:500}},
    vertexShader:'attribute float size;attribute vec4 col;varying vec4 vC;uniform float uScale;void main(){vC=col;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=size*uScale/-mv.z;gl_Position=projectionMatrix*mv;}',
    fragmentShader:'varying vec4 vC;void main(){vec2 d=gl_PointCoord-.5;float r=dot(d,d);if(r>.25)discard;gl_FragColor=vec4(vC.rgb,vC.a*(1.-r*3.6));}'});
  const p=new THREE.Points(g,m);p.frustumCulled=false;p.renderOrder=3;scene.add(p);return{g,pos,col,size,m,list:[]}}
const PS=[partSystem(THREE.NormalBlending),partSystem(THREE.AdditiveBlending)];
const colCache={};const tc=c=>colCache[c]||(colCache[c]=C(c));
function puff(x,y,n,col,sp=3,size=4,life=40,z=8,vz=0,add=0,grav=0){const c=tc(col),L=PS[add].list;for(let i=0;i<n;i++){if(L.length>=MAXP)L.shift();const a=rnd(0,TAU),s=rnd(0,sp);
  L.push({x,y,z:z+rnd(-2,2),vx:Math.cos(a)*s,vy:Math.sin(a)*s,vz:vz*rnd(.5,1.5),life:rnd(life*.5,life),max:life,c,size:rnd(size*.5,size),grav})}}
function stepParts(){for(const S of PS){for(const q of S.list){q.x+=q.vx;q.y+=q.vy;q.z+=q.vz;q.vz-=q.grav;q.vx*=.93;q.vy*=.93;q.life--;if(q.z<0&&q.grav){q.z=0;q.vz*=-.3}}S.list=S.list.filter(q=>q.life>0)}}
function drawParts(){for(const S of PS){const n=S.list.length;for(let i=0;i<n;i++){const q=S.list[i],t=q.life/q.max;S.pos[i*3]=q.x;S.pos[i*3+1]=q.z;S.pos[i*3+2]=q.y;
    S.col[i*4]=q.c.r;S.col[i*4+1]=q.c.g;S.col[i*4+2]=q.c.b;S.col[i*4+3]=Math.min(1,t*1.4);S.size[i]=q.size*(1.6-t*.6)}
  S.g.setDrawRange(0,n);S.g.attributes.position.needsUpdate=S.g.attributes.col.needsUpdate=S.g.attributes.size.needsUpdate=true;S.m.uniforms.uScale.value=H*DPR/(2*Math.tan(camera.fov*PI/360))}}

// ---------- decals + skid marks ----------
const decalGeo=new THREE.CircleGeometry(1,14);decalGeo.rotateX(-PI/2);
const bloodMat=new THREE.MeshBasicMaterial({color:C('#5a0000'),transparent:true,opacity:.85,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3});
const scorchMat=new THREE.MeshBasicMaterial({color:'#000',transparent:true,opacity:.6,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3});
const decals=[];
function addDecal(x,y,r,mat){let d;if(decals.length>=90)d=decals.shift();else{d=new THREE.Mesh(decalGeo,mat);scene.add(d)}d.material=mat;d.scale.set(r,1,r);d.position.set(x,groundY(x,y)+.2,y);decals.push(d)}
const SKN=500,skidMesh=new THREE.InstancedMesh((()=>{const g=new THREE.PlaneGeometry(1,1);g.rotateX(-PI/2);return g})(),new THREE.MeshBasicMaterial({color:'#000',transparent:true,opacity:.42,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),SKN);
skidMesh.frustumCulled=false;scene.add(skidMesh);let skidI=0;{const o=new THREE.Object3D();o.scale.set(0,0,0);o.updateMatrix();for(let i=0;i<SKN;i++)skidMesh.setMatrixAt(i,o.matrix)}
const _so=new THREE.Object3D();
function skid(x,y,a,len){_so.position.set(x,groundY(x,y)+.15,y);_so.rotation.set(0,-a,0);_so.scale.set(len,1,3);_so.updateMatrix();skidMesh.setMatrixAt(skidI,_so.matrix);skidI=(skidI+1)%SKN;skidMesh.instanceMatrix.needsUpdate=true}

// ---------- tracers ----------
const tracerGeo=new THREE.BoxGeometry(1,.5,.5);const tracerMat=new THREE.MeshBasicMaterial({color:new THREE.Color(4,3,1.4),toneMapped:false});
const tracerPool=[];function tracer(){let m=tracerPool.pop();if(!m){m=new THREE.Mesh(tracerGeo,tracerMat)}scene.add(m);return m}
function freeTracer(m){scene.remove(m);tracerPool.push(m)}

// ---------- markers ----------
const beamMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,uniforms:{col:{value:new THREE.Color(1.6,1.2,.1)},time:{value:0}},
  vertexShader:'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform vec3 col;uniform float time;varying vec2 vU;void main(){float a=(1.-vU.y)*(.35+.15*sin(vU.y*30.-time*4.));gl_FragColor=vec4(col*a,a);}'});
const beam=new THREE.Mesh(new THREE.CylinderGeometry(24,24,520,32,1,true),beamMat);beam.renderOrder=4;scene.add(beam);
const ring=new THREE.Mesh(new THREE.RingGeometry(20,27,40),new THREE.MeshBasicMaterial({color:new THREE.Color(2,1.5,.15),toneMapped:false,side:THREE.DoubleSide,transparent:true,opacity:.9}));ring.rotation.x=-PI/2;scene.add(ring);
const arrowGeo=new THREE.ConeGeometry(6,12,4);arrowGeo.rotateX(PI);
const arrowMats={red:new THREE.MeshBasicMaterial({color:new THREE.Color(3,.2,.2),toneMapped:false}),blue:new THREE.MeshBasicMaterial({color:new THREE.Color(.4,1.2,3),toneMapped:false}),gold:new THREE.MeshBasicMaterial({color:new THREE.Color(3,2.2,.3),toneMapped:false})};
const arrows=[];function arrowAt(i,x,h,y,col){let m=arrows[i];if(!m){m=arrows[i]=new THREE.Mesh(arrowGeo,arrowMats.red);scene.add(m)}m.material=arrowMats[col];m.visible=true;m.position.set(x,h+Math.sin(frame*.1+i)*3,y);m.rotation.y=frame*.05}

// ---------- pickups ----------
const pickGeo={cash:new THREE.BoxGeometry(12,5,8),health:new THREE.BoxGeometry(10,10,10),armor:new THREE.CylinderGeometry(6,6,3,16),shotgun:new THREE.BoxGeometry(16,4,4),rocket:new THREE.CylinderGeometry(3,3,14,10),smg:new THREE.BoxGeometry(14,4,4),case:new THREE.BoxGeometry(12,9,4)};
const pickMat={cash:new THREE.MeshStandardMaterial({color:C('#35b04a'),emissive:C('#0f4a14'),roughness:.5}),health:new THREE.MeshStandardMaterial({color:C('#ff3b3b'),emissive:C('#661010')}),
  armor:new THREE.MeshStandardMaterial({color:C('#3d8bff'),emissive:C('#0e2a66'),metalness:.6,roughness:.3}),smg:gunMat,shotgun:new THREE.MeshStandardMaterial({color:C('#7a4a2b'),emissive:C('#3a1a08')}),rocket:new THREE.MeshStandardMaterial({color:C('#6b7a3a'),emissive:C('#2a3010')}),case:new THREE.MeshStandardMaterial({color:C('#c79a3a'),metalness:.6,roughness:.35,emissive:C('#4a3410')})};
