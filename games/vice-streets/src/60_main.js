// ================= RENDER SYNC, CAMERA, LOOP =================
P.body=makeBody(LOOKS.player);setGun(P.body,'pistol');
const wreckMats=[wreckMat,wreckMat,wreckMat,wreckMat,wreckMat,wreckMat];
const _cam=new THREE.Vector3(),_look=new THREE.Vector3(),camLook=new THREE.Vector3(P.x,20,P.y);
function placeBody(b,x,y,a,h=0){b.mesh.position.set(x,groundY(x,y)+h,y);b.mesh.rotation.set(0,-a,0)}
function sync(){
  const cx=camera.position.x,cz=camera.position.z;
  for(const c of cars){const m=c.mesh||getCarMesh(c),u=m.userData,K=KINDS[c.kind];
    m.position.set(c.x,groundY(c.x,c.y),c.y);const pitch=c.wreck?0:clamp((c.thr||0)*-.012-(c.sp<0?0:0),-.03,.03);
    m.rotation.set(c.wreck?.05:clamp(-(c.steer||0)*Math.abs(c.sp)*.004-(c.sl||0)*.02,-.07,.07),-c.a,pitch,'YXZ');
    for(let i=0;i<4;i++){const w=u.wheels[i];w.rotation.z-=c.sp/K.w[2];w.rotation.y=i<2&&!c.wreck?-(c.steer||0)*.45:0}
    u.hp.visible=!c.wreck&&Math.hypot(c.x-cx,c.y-cz)<900;
    if(c.wreck&&!u.burnt){u.burnt=1;u.body.material=wreckMats}
    if(c.cop&&c.redM){const on=(c.driver==='cop'||c.chase)&&!c.wreck&&wanted()>0||c.driver==='cop'&&frame%240<4;const f=c.flash;c.redM.color.setRGB(on&&f?4:.25,.05,.05);c.blueM.color.setRGB(.05,.15,on&&!f?4:.25)}
    // drivers
    const want=c.driver&&c.driver!=='player'&&!c.wreck&&Math.hypot(c.x-cx,c.y-cz)<450;
    if(want&&!c.drv){c.drv=makeBody(c.driver==='cop'?LOOKS.cop():c.driver==='goon'?LOOKS.goon():randLook());m.add(c.drv.mesh);c.drv.mesh.position.set(...K.seat);c.drv.mesh.scale.setScalar(.78)}
    else if(!want&&c.drv){freeBody(c.drv);c.drv=null}
    if(c.drv)animBody(c.drv,{sit:1,look:Math.sin(frame*.01+c.id)*.3})}
  for(const p of peds){const d=Math.hypot(p.x-cx,p.y-cz);
    if(d<1000&&!p.body){p.body=makeBody(p.look);if(p.armed)setGun(p.body,p.role==='boss'?'smg':'pistol')}else if(d>1100&&p.body){freeBody(p.body);p.body=null}
    if(!p.body)continue;placeBody(p.body,p.x,p.y,p.a,p.h);
    animBody(p.body,p.dead?{dead:p.deadT}:p.dance?{dance:1,t:frame+p.id*40,spin:p.twirl>0}:p.seated?{sit:1,look:Math.sin(frame*.01+p.id)*.5}:{ph:p.step,amt:p.spd,t:frame+p.id*9,aim:p.aiming,hands:p.flee>0&&p.role==='civ'&&p.spd>1,talk:p.role==='npc'&&DLG.cur&&DLG.cur.who===p.name})}
  // player
  const pb=P.body;
  if(P.car&&P.car.mesh){if(pb.mesh.parent!==P.car.mesh){P.car.mesh.add(pb.mesh);pb.mesh.position.set(...KINDS[P.car.kind].seat);pb.mesh.rotation.set(0,0,0);pb.mesh.scale.setScalar(.78)}
    setGun(pb,null);animBody(pb,{sit:1})}
  else{if(pb.mesh.parent!==scene){scene.add(pb.mesh);pb.mesh.scale.setScalar(1)}setGun(pb,WEAP[P.weapon].gun);placeBody(pb,P.x,P.y,P.a);
    animBody(pb,P.dead?{dead:Math.min(1,(220-P.dead)/25)}:{ph:P.walk,amt:P.spd,t:frame,aim:P.aimT>0,aimPitch:-(camPitch-.3)*.4})}
  for(const k of pickups){if(!k.mesh){k.mesh=new THREE.Mesh(pickGeo[k.kind],pickMat[k.kind]);k.mesh.castShadow=true;scene.add(k.mesh)}k.mesh.position.set(k.x,groundY(k.x,k.y)+9+Math.sin(frame*.08+k.x)*2,k.y);k.mesh.rotation.y=frame*.05}
  for(const o of scene.children.filter(o=>o.isMesh&&pickGeo&&Object.values(pickGeo).includes(o.geometry)&&!pickups.some(k=>k.mesh===o)))scene.remove(o);
  for(const b of barrels){if(!b.mesh){b.mesh=new THREE.Mesh(new THREE.CylinderGeometry(6,6,16,14),new THREE.MeshStandardMaterial({color:C('#c0262b'),roughness:.4,metalness:.4}));b.mesh.castShadow=true;scene.add(b.mesh)}b.mesh.visible=!b.dead;b.mesh.position.set(b.x,groundY(b.x,b.y)+8,b.y)}
  for(const o of scene.children.filter(o=>o.isMesh&&o.geometry.type==='CylinderGeometry'&&o.geometry.parameters.height===16&&!barrels.some(b=>b.mesh===o)))scene.remove(o);
  for(const b of bullets){if(!b.m)b.m=tracer();const sp=Math.hypot(b.vx,b.vy);b.m.position.set(b.x-b.vx*.4,groundY(b.x,b.y)+b.h,b.y-b.vy*.4);b.m.rotation.set(0,-Math.atan2(b.vy,b.vx),0);b.m.scale.set(b.rocket?9:sp*.9,b.rocket?3:b.owner==='player'?1:1.2,b.rocket?3:1)}
  const mk=STORY.marker();beam.visible=ring.visible=!!mk&&!CUT;if(mk){const gy=groundY(mk.x,mk.y);beam.position.set(mk.x,gy+260,mk.y);ring.position.set(mk.x,gy+.5,mk.y);ring.scale.setScalar(1+Math.sin(frame*.1)*.1)}
  CLUB.render();drawParts()}
function cameraUpdate(){
  if(CUT){CUT.t++;const c=typeof CUT.cam==='function'?CUT.cam(CUT.t):CUT.cam,l=typeof CUT.look==='function'?CUT.look(CUT.t):CUT.look;
    if(CUT.t===1||typeof CUT.cam==='function'){camera.position.set(c.x,c.h,c.y)}else camera.position.lerp(_cam.set(c.x,c.h,c.y),.08);camLook.lerp(_look.set(l.x,l.h,l.y),CUT.t===1?1:.1);camera.lookAt(camLook);camera.fov=50;camera.updateProjectionMatrix();return}
  const fx=Math.cos(camYaw),fz=Math.sin(camYaw),inCar=!!P.car,sp=inCar?Math.abs(P.car.sp):0;
  const want=inCar?(P.car.kind==='suv'?135:120)+sp*4:72;let d=want;
  for(let t=8;t<=want;t+=8)if(solid(P.x-fx*t,P.y-fz*t)){d=Math.max(14,t-10);break}
  const gy=groundY(P.x,P.y),hgt=Math.min(CLUB.in?52:1e9,gy+(inCar?40:30)+camPitch*(inCar?140:100)*(d/want)),side=inCar?0:12;
  const tx=P.x-fx*d-fz*side+rnd(-shake,shake)*.5,tz=P.y-fz*d+fx*side+rnd(-shake,shake)*.5;
  camera.position.lerp(_cam.set(tx,Math.max(hgt,gy+6),tz),P.dead?.03:.22);if(P.dead)camera.position.y+=.6;
  camLook.lerp(_look.set(P.x+fx*50-fz*side*.5,gy+(inCar?20:24)-(camPitch-.3)*20,P.y+fz*50+fx*side*.5),.35);camera.lookAt(camLook);if(CLUB.drunk>0){const k=Math.min(1,CLUB.drunk/300),t=frame*.03;camera.rotateZ(Math.sin(t)*.09*k);camera.rotateX(Math.sin(t*.7)*.03*k)}
  const fov=SET.fov+(inCar?Math.min(14,sp*1.1):0);if(Math.abs(camera.fov-fov)>.05){camera.fov+=(fov-camera.fov)*.1;camera.updateProjectionMatrix()}}
function setQuality(q){quality=q;dprCap=q===2?1.5:1;renderer.shadowMap.enabled=q>0;sun.castShadow=q>0;scene.traverse(o=>{if(o.material)o.material.needsUpdate=true});rs();msg(q===2?'Graphics: ULTRA (bloom on)':'Graphics: FAST (bloom off)','#fff')}
function draw(){
  sync();cameraUpdate();
  sky.position.copy(camera.position);skyMat.uniforms.time.value=waterMat.uniforms.time.value=beamMat.uniforms.time.value=performance.now()/1000;
  const sx=CUT?camLook.x:P.x,sz=CUT?camLook.z:P.y;sun.position.set(sx+SUN_DIR.x*1600,SUN_DIR.y*1600+700,sz+SUN_DIR.z*1600);sun.target.position.set(sx,0,sz);
  if(composer&&quality===2)composer.render();else renderer.render(scene,camera);
  hud()}

// ---------- boot ----------
for(let i=0;i<18;i++){const s=laneSpot(150,1200);if(s)cars.push(makeCar(s.x,s.y,s.a,'npc',mpick(['sedan','suv','sports','taxi'])))}
for(let i=0;i<40;i++){const s=sidewalkSpot(60,1100);if(s)peds.push(makePed(s.x,s.y))}
{const c=makeCar(LOC.hospital.x+60,LOC.hospital.y-70,0,null,'sports','#ff3c78');cars.push(c)}
for(const c of[cells[3][8],cells[9][3],cells[8][7]])for(const p of c.parking)if(Math.random()<.5)cars.push(makeCar(p.x,p.y,p.a,null,c===cells[8][7]?'cop':mpick(['sedan','suv','taxi'])));
camYaw=PI/2;camera.position.set(P.x,60,P.y-80);
if(+SET.gfx!==2){quality=1;dprCap=1;renderer.shadowMap.enabled=false;sun.castShadow=false;rs()}
const saved=load();if(saved&&saved.m>1){contBtn.hidden=false;contBtn.textContent=`CONTINUE  ·  ${MISSIONS[saved.m]?MISSIONS[saved.m].title:'FREE ROAM'}`}
function begin(cont){AUD.init();startEl.hidden=true;running=true;paused=false;mdown=false;lock();AUD.duck(false);
  if(!started){started=true;if(cont&&saved){P.money=saved.money||0;if(saved.ammo){saved.ammo.forEach((v,i)=>P.ammo[i+1]=v||0);P.got=saved.got||P.got}else{P.ammo[1]=saved.smg||0;P.got[1]=P.ammo[1]>0?1:0}STORY.idx=saved.m;STORY.nextT=60;msg('Welcome back to Vice.','#ffd21f')}else STORY.start(0)}}
playBtn.addEventListener('click',e=>{e.stopPropagation();begin(false)});contBtn.addEventListener('click',e=>{e.stopPropagation();begin(true)});
addEventListener('keydown',e=>{if(e.code==='Escape'&&running&&!paused&&!locked)pause();if(!startEl.hidden&&(e.code==='Enter'||e.code==='Space')&&document.activeElement!==contBtn){e.preventDefault();begin(false)}});
let titleT=0,last=performance.now(),acc=0,fpsT=0,fpsN=0,checked=SET.gfx!==2?9:0;
function loop(t){const dt=Math.min(100,t-last);acc+=dt;last=t;
  if(running&&!paused)while(acc>=(CHEAT.slow?33.3:16.67)){update();acc-=CHEAT.slow?33.3:16.67}else acc=0;
  if(WAYPOINT&&Math.hypot(WAYPOINT.x-P.x,WAYPOINT.y-P.y)<60){WAYPOINT=null;msg('Waypoint reached','#ff3df2')}
  if(!running){titleT++;CUT={t:titleT,cam:tt=>V3(WORLD/2+Math.cos(tt*.0012)*1500,380,WORLD/2+Math.sin(tt*.0012)*1500),look:()=>V3(WORLD/2,160,WORLD/2)}}
  AUD.update();draw();if(!running)CUT=null;
  // auto quality: drop bloom + resolution if the machine struggles
  if(running&&!paused&&checked<2){fpsT+=dt;fpsN++;if(fpsT>4000){const fps=fpsN*1000/fpsT;if(fps<32&&quality===2)setQuality(1);fpsT=fpsN=0;checked++}}
  requestAnimationFrame(loop)}
requestAnimationFrame(loop);playBtn.focus();
window.__vs={P,STORY,cars,peds,get frame(){return frame}};
