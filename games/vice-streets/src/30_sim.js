// ================= SIMULATION =================
const TH=[0,1,3,6,10,15];
const WEAP=[{name:'PISTOL',rate:13,spread:.02,dmg:1,gun:'pistol'},{name:'SMG',rate:5,spread:.055,dmg:1,gun:'smg'},{name:'SHOTGUN',rate:44,spread:.2,dmg:1,pellets:7,life:13,gun:'shotgun'},{name:'ROCKET LAUNCHER',rate:75,spread:0,dmg:0,rocket:1,gun:'rpg'}];
const owned=i=>i===0||P.ammo[i]>0||CHEAT.ammo&&i>0&&P.got&&P.got[i];
const P={x:LOC.hospital.x,y:LOC.hospital.y,a:-PI/2,hp:100,armor:0,car:null,money:0,heat:0,bust:0,lastSeen:0,cool:0,hitCd:0,dead:0,walk:0,spd:0,kills:0,weapon:0,ammo:[Infinity,0,0,0],got:[1,0,0,0],aimT:0,body:null};
let cars=[],peds=[],bullets=[],pickups=[],barrels=[],msgs=[],shake=0,nextId=1,banners=[];
let CUT=null;// cutscene camera
function wanted(){let w=0;for(let i=1;i<6;i++)if(P.heat>=TH[i])w=i;return w}
function crime(n){if(STORY_LOCK.noCrime)return;const w0=wanted();P.heat=Math.min(20,P.heat+n);P.lastSeen=0;if(wanted()>w0)AUD.blip(220,.15)}
function setWanted(w){P.heat=Math.max(P.heat,TH[w]);P.lastSeen=0}
function msg(t,col='#fff'){msgs.push({t,col,life:170})}
function banner(t,sub,col,life=240){banners.push({t,sub,col,life,max:life})}
const STORY_LOCK={noCrime:false};

// ---------- spawning helpers ----------
function makeCar(x,y,a,driver,kind,col){const K=KINDS[kind];if(CHEAT.pink&&driver==='npc')col='#ff4fa3';
  return{id:nextId++,x,y,a,la:a,vx:0,vy:0,sp:driver==='npc'?3:0,sl:0,hp:K.hp,max:driver==='npc'?rnd(8,10):K.max,kind,col:col||mpick(['#c0392b','#2e86de','#f1c40f','#ecf0f1','#27ae60','#8e44ad','#e67e22','#16a085','#34495e','#ff6b9d','#111318','#c9ced4','#7a1e2c','#1e7a6b']),
    driver,cop:kind==='cop',stun:0,wreck:0,stuck:0,rev:0,panic:0,steer:0,thr:0}}
function laneSpot(minD,maxD,cx=P.x,cy=P.y){for(let t=0;t<40;t++){const v=Math.random()<.5,dir=Math.random()<.5;
    const k=clamp(Math.round((v?cx:cy)/CELL)+((Math.random()*9)|0)-4,0,N),along=(v?cy:cx)+rnd(-maxD,maxD);if(along<20||along>WORLD-20)continue;
    let x,y,a;if(v){x=k*CELL+(dir?28:72);y=along;a=dir?PI/2:-PI/2}else{y=k*CELL+(dir?72:28);x=along;a=dir?0:PI}
    const d=Math.hypot(x-cx,y-cy);if(d>minD&&d<maxD&&!cars.some(c=>Math.hypot(c.x-x,c.y-y)<80))return{x,y,a}}return null}
function sidewalkSpot(minD,maxD){for(let t=0;t<40;t++){const x0=P.x+rnd(-maxD,maxD),y0=P.y+rnd(-maxD,maxD);const i=Math.floor(x0/CELL),j=Math.floor(y0/CELL);if(i<0||j<0||i>=N||j>=N)continue;
    let x,y;const along=rnd(ROAD+8,CELL-8),side=Math.random()<.5?ROAD+10:CELL-10;if(Math.random()<.5){x=i*CELL+side;y=j*CELL+along}else{x=i*CELL+along;y=j*CELL+side}
    const d=Math.hypot(x-P.x,y-P.y);if(d>minD&&d<maxD&&!solid(x,y))return{x,y}}return null}
function makePed(x,y,role='civ',look){const hp={civ:1,cop:3,goon:4,npc:99,boss:7}[role]||1;
  return{id:nextId++,x,y,a:rnd(0,TAU),hp,dead:0,deadT:0,flee:0,role,look:look||(role==='cop'?LOOKS.cop():role==='goon'?LOOKS.goon():randLook()),step:rnd(0,7),spd:0,armed:role==='cop'||role==='goon'||role==='boss',cool:rnd(30,90),strafe:rnd(-1,1),hostile:role==='goon'||role==='boss'}}

// ---------- combat ----------
function killPed(p,src){if(p.dead)return;p.dead=1;p.deadT=0;p.hp=0;blood(p.x,p.y);
  if(p.role==='civ'&&Math.random()<.55)dropPick(p.x,p.y,'cash',Math.round(rnd(1,10))*10);
  if(p.role!=='civ'&&Math.random()<.5)dropPick(p.x,p.y,mpick(['health','armor','smg','shotgun']));
  if(src==='player'){P.kills++;if(p.role==='civ')crime(1);else if(p.role==='cop')crime(2)}
  scare(p.x,p.y,300);STORY.onKill&&STORY.onKill(p)}
function hitPed(p,dmg,src){if(p.dead)return;p.hp-=dmg;blood(p.x,p.y,4);if(p.role==='civ'||p.role==='npc')p.flee=300;if(p.role==='cop'&&src==='player')crime(.6);if(p.hp<=0)killPed(p,src)}
function dropPick(x,y,kind,v=0){pickups.push({x:x+rnd(-8,8),y:y+rnd(-8,8),kind,v,t:0})}
function blood(x,y,n=10){addDecal(x+rnd(-4,4),y+rnd(-4,4),rnd(6,13),bloodMat);puff(x,y,n,'#9a0000',2.2,3,25,12,.6,0,.05)}
function scare(x,y,r){for(const p of peds)if(!p.dead&&p.role==='civ'&&Math.hypot(p.x-x,p.y-y)<r)p.flee=240;for(const c of cars)if(c.driver==='npc'&&Math.hypot(c.x-x,c.y-y)<r)c.panic=200}
function damageCar(c,amt,src){if(c.wreck||c===P.car&&CHEAT.god)return;c.hp-=amt;if(src==='player'&&c.cop)crime(.3);if(c.hp<=0)explode(c,src)}
function explode(c,src){c.wreck=1;c.vx*=.3;c.vy*=.3;c.hp=0;if(src==='player'&&c.cop)crime(2);
  if(P.car===c){P.car=null;exitSpot(c);hurt(50)}
  if(c.driver&&c.driver!=='player'&&Math.random()<.6&&c.driver!=='boss'){/* driver burns */}
  c.driver=null;boom(c.x,c.y,src);STORY.onWreck&&STORY.onWreck(c)}
function boom(x,y,src,big=1){shake=Math.max(shake,14*big);boomLight.position.set(x,40,y);boomLight.intensity=9*big;AUD.boom(Math.hypot(x-P.x,y-P.y));
  puff(x,y,45*big,'#ffcf4a',6,16,30,14,1.6,1);puff(x,y,35*big,'#ff4d0a',5,20,42,18,1.3,1);puff(x,y,30*big,'#2a2523',2.5,26,120,22,1.1);puff(x,y,24,'#ffdd88',9,2.5,40,10,3,1,.25);
  addDecal(x,y,38,scorchMat);scare(x,y,600);
  for(const p of peds)if(!p.dead&&Math.hypot(p.x-x,p.y-y)<95*big)killPed(p,src);
  for(const c of cars)if(!c.wreck&&Math.hypot(c.x-x,c.y-y)<95*big)damageCar(c,big>1.25&&Math.hypot(c.x-x,c.y-y)<60?200:70,src);
  for(const b of barrels)if(!b.dead&&Math.hypot(b.x-x,b.y-y)<80)b.hp=0;
  if(!P.dead&&Math.hypot(P.x-x,P.y-y)<95*big)hurt(P.car?20:45)}
function hurt(n){if(P.dead||CUT||CHEAT.god)return;if(P.armor>0){const a=Math.min(P.armor,n*.7);P.armor-=a;n-=a}P.hp-=n;shake=Math.max(shake,5);hurtFlash=1;if(P.hp<=0)die()}
let hurtFlash=0;
function die(){P.hp=0;P.dead=220;if(P.car){P.car.driver=null;P.car.vx*=.5;P.car.vy*=.5;exitSpot(P.car);P.car=null}blood(P.x,P.y);AUD.blip(110,.5);STORY.onDeath&&STORY.onDeath()}
function busted(){const fine=Math.min(P.money,200);P.money-=fine;P.bust=0;P.heat=0;P.lastSeen=0;if(P.car){P.car.driver=null;P.car=null}
  P.x=LOC.precinct.x-60;P.y=LOC.precinct.y;P.a=PI;camYaw=PI;banner('BUSTED',fine?`Bail  -$${fine}`:'Let off with a warning','#4fc3f7',220);AUD.blip(196,.5);
  peds=peds.filter(p=>{if(p.role==='cop'){freeBody(p.body);return false}return true});cars=cars.filter(c=>{if(c.cop&&!c.keep){freeCarMesh(c);return false}return true});
  if(STORY.busy())STORY.fail('You got busted.')}
function respawn(){Object.assign(P,{x:LOC.hospital.x,y:LOC.hospital.y,hp:100,armor:0,heat:0,car:null,lastSeen:0,a:PI/2});camYaw=PI/2;const fee=Math.min(P.money,500);P.money-=fee;
  cars=cars.filter(c=>{if(c.cop&&!c.keep){freeCarMesh(c);return false}return true});peds=peds.filter(p=>{if(p.role==='cop'){freeBody(p.body);return false}return true});
  msg(fee?`Hospital bill  -$${fee}`:'Back on your feet','#ff8080');STORY.onRespawn&&STORY.onRespawn()}
function los(x0,y0,x1,y1){const d=Math.hypot(x1-x0,y1-y0),n=Math.ceil(d/18);for(let i=1;i<n;i++){const t=i/n;if(solid(lerp(x0,x1,t),lerp(y0,y1,t)))return false}return true}
function shoot(x,y,a,owner,spread,h=16,o={}){const aa=a+rnd(-spread,spread),v=o.rocket?11:24;bullets.push({x,y,h,vx:Math.cos(aa)*v,vy:Math.sin(aa)*v,life:o.rocket?120:o.life||34,rocket:o.rocket,owner,dmg:owner==='cop'?4:6,m:null});
  puff(x+Math.cos(a)*4,y+Math.sin(a)*4,4,'#ffd27a',1.2,5,5,h,0,1);flashLight.position.set(x+Math.cos(a)*8,h+2,y+Math.sin(a)*8);flashLight.intensity=6;
  if(!o.quiet)AUD.gun(owner==='player'?[0,1,3,4][P.weapon]:2,Math.hypot(x-P.x,y-P.y))}
function autoAim(a){let best=null,bs=.22;const tg=[];
  for(const p of peds)if(!p.dead&&p.role!=='npc'){const d=Math.hypot(p.x-P.x,p.y-P.y);if(d<480)tg.push([p.x,p.y,d,p.hostile||p.role==='cop'&&wanted()>0?2:1])}
  for(const c of cars)if(!c.wreck&&c!==P.car){const d=Math.hypot(c.x-P.x,c.y-P.y);if(d<480)tg.push([c.x,c.y,d,c.target?2.5:.6])}
  for(const b of barrels)if(!b.dead){const d=Math.hypot(b.x-P.x,b.y-P.y);if(d<480)tg.push([b.x,b.y,d,2.5])}
  for(const[x,y,d,w]of tg){const da=Math.abs(ang(Math.atan2(y-P.y,x-P.x)-a));const s=da-(w-1)*.04;if(da<.22&&s<bs&&los(P.x,P.y,x,y)){bs=s;best=Math.atan2(y-P.y,x-P.x)}}
  return best===null?a:best}

// ---------- cars ----------
const _CRN=[[22,10],[22,-10],[-22,10],[-22,-10],[0,11],[0,-11],[11,11],[-11,-11],[11,-11],[-11,11]];
function carHits(x,y,a){const ca=Math.cos(a),sa=Math.sin(a);for(const[f,s]of _CRN)if(solid(x+ca*f-sa*s,y+sa*f+ca*s))return true;return false}
function phys(c,acc,steer,hb){const K=KINDS[c.kind],pl=c===P.car;let h0=Math.cos(c.a),h1=Math.sin(c.a);
  let f=c.vx*h0+c.vy*h1;const g=Math.min(1,Math.abs(f)/2.5)*Math.sign(f);c.a+=steer*K.turn*g*(hb?1.5:1)*(pl?1:1.1);c.steer=steer;
  h0=Math.cos(c.a);h1=Math.sin(c.a);f=c.vx*h0+c.vy*h1;let l=-c.vx*h1+c.vy*h0;
  if(acc>0)f+=acc*(f<0?.4:K.acc);else if(acc<0)f+=acc*(f>0?.38:.12);
  f*=hb?.972:(acc?.992:.984);f=clamp(f,-4.5,c.max);l*=hb?.955:pl?.8:.4;
  c.vx=h0*f-h1*l;c.vy=h1*f+h0*l;c.sp=f;c.sl=l;c.thr=acc;
  const skidding=(Math.abs(l)>1.3||hb&&Math.abs(f)>4)&&!c.wreck;
  if(skidding&&frame%2===0){for(const s of[1,-1]){const rx=c.x-h0*15-h1*9*s,ry=c.y-h1*15+h0*9*s;skid(rx,ry,Math.atan2(c.vy,c.vx),Math.hypot(c.vx,c.vy)+1)}
    if(frame%4===0)puff(c.x-h0*18,c.y-h1*18,1,'#cfcfcf',.6,14,45,4,.4)}
  c.skid=skidding;return move(c)}
function move(c){const nx=c.x+c.vx,ny=c.y+c.vy;
  if(!carHits(nx,ny,c.a)){c.x=nx;c.y=ny;return false}
  const s=Math.hypot(c.vx,c.vy);
  if(!carHits(nx,c.y,c.a)){c.x=nx;c.vy*=-.2}else if(!carHits(c.x,ny,c.a)){c.y=ny;c.vx*=-.2}else{c.vx*=-.3;c.vy*=-.3}
  if(s>4.5){damageCar(c,s*2,null);puff(nx,ny,6,'#ffd27a',3,3,14,10,0,1);if(c===P.car){shake=Math.max(shake,s*.8);AUD.crash(s)}}
  return true}
function nearestCar(r=58){let best=null,bd=r;for(const c of cars){if(c.wreck)continue;const d=dist(c,P);if(d<bd){bd=d;best=c}}return best}
function exitSpot(c){const ca=Math.cos(c.a+PI/2),sa=Math.sin(c.a+PI/2);for(const s of[-30,30,-45,45]){const x=c.x+ca*s,y=c.y+sa*s;if(!solid(x,y)){P.x=x;P.y=y;return}}P.x=c.x;P.y=c.y}
function toggleCar(){if(P.dead||paused||CUT)return;
  if(P.car){const c=P.car;if(Math.abs(c.sp)>3){msg('Slow down to get out','#ffd54f');return}c.driver=null;c.vx=c.vy=0;P.car=null;exitSpot(c);P.a=c.a;AUD.door();return}
  const c=nearestCar();if(!c){msg('No car nearby — walk up to one','#ffd54f');return}
  if(c.driver==='npc'||c.driver==='goon'){const p=makePed(c.x,c.y,c.driver==='goon'?'goon':'civ');const ca=Math.cos(c.a-PI/2),sa=Math.sin(c.a-PI/2);p.x=c.x+ca*30;p.y=c.y+sa*30;if(solid(p.x,p.y)){p.x=c.x-ca*30;p.y=c.y-sa*30}
    if(p.role==='civ')p.flee=300;peds.push(p);msg('Carjacked!','#ff6b6b');crime(.5)}
  if(c.driver==='cop'){crime(2);msg('Stole a cop car!','#4fc3f7')}
  c.driver='player';c.panic=0;P.car=c;camYaw=c.a;lastLook=-999;AUD.door();STORY.onEnter&&STORY.onEnter(c)}

// ---------- update ----------
function update(){
  frame++;const w=wanted();
  if(keys.ArrowLeft){camYaw-=.04;lastLook=frame}if(keys.ArrowRight){camYaw+=.04;lastLook=frame}
  if(keys.ArrowUp)camPitch=clamp(camPitch-.02,-.1,.95);if(keys.ArrowDown)camPitch=clamp(camPitch+.02,-.1,.95);
  for(const k of pressed){
    if(k==='KeyE'||k==='KeyF'){if(DLG.cur&&DLG.cur.wait)DLG.skip();else toggleCar()}
    if(k==='Enter'||k==='KeyX'){if(CUT&&CUT.skippable)CUT.skip=1;else DLG.skip()}
    if(k==='KeyQ'){let i=P.weapon;for(let n=0;n<4;n++){i=(i+1)%4;if(owned(i))break}if(i!==P.weapon){P.weapon=i;msg(WEAP[i].name,'#fff');AUD.blip(660,.05)}}
    if(/^Digit[1-4]$/.test(k)){const i=+k[5]-1;if(owned(i)){P.weapon=i;msg(WEAP[i].name,'#fff');AUD.blip(660,.05)}else msg('You don\'t have the '+WEAP[i].name+' yet','#ffd54f')}
    if(k==='KeyT')CLUB.tip();if(k==='KeyB')CLUB.drink();if(k==='KeyR')AUD.toggleRadio();if(k==='KeyM')AUD.toggleMute();if(k==='KeyG')setQuality(quality===2?1:2);if(k==='KeyH')AUD.horn()}
  pressed.clear();
  STORY.update();DLG.update();CLUB.update();
  if(P.dead){P.dead--;if(P.dead===0)respawn()}
  else if(!CUT){
    let ix=0,iy=0;if(keys.KeyW)iy--;if(keys.KeyS)iy++;if(keys.KeyA)ix--;if(keys.KeyD)ix++;
    const fire=(mdown||keys.KeyK||(!P.car&&keys.Space))&&!CLUB.in;
    if(P.car){const c=P.car;
      phys(c,-iy,ix,keys.Space);P.x=c.x;P.y=c.y;P.a=c.a;
      if(frame-lastLook>80&&Math.abs(c.sp)>.5)camYaw+=ang(Math.atan2(c.vy,c.vx)*(c.sp<0?0:1)+(c.sp<0?c.a:0)-camYaw)*.05;
      if(c.hp<45&&frame%4===0)puff(c.x+Math.cos(c.a)*18,c.y+Math.sin(c.a)*18,1,c.hp<22?'#222':'#999',.6,12,50,16,.8);
      if(c.hp<22&&frame%3===0)puff(c.x+Math.cos(c.a)*18,c.y+Math.sin(c.a)*18,1,'#ff7a1a',.6,7,22,18,.6,1);
      if(c.hp<15&&frame%60===0)damageCar(c,1,null);
    }else{
      const m=Math.hypot(ix,iy);P.a+=ang(camYaw-P.a)*(fire||P.aimT>0?.5:m?.18:0);
      if(m>0){const run=keys.ShiftLeft||keys.ShiftRight,s=(run?4.4:2.4)/m,f=-iy*s,r=ix*s;
        const vx=Math.cos(camYaw)*f+Math.cos(camYaw+PI/2)*r,vy=Math.sin(camYaw)*f+Math.sin(camYaw+PI/2)*r;
        if(!(fire||P.aimT>0))P.a+=ang(Math.atan2(vy,vx)-P.a)*.25;
        if(!solid(P.x+vx*3,P.y))P.x+=vx;if(!solid(P.x,P.y+vy*3))P.y+=vy;P.walk+=run?.3:.2;P.spd=run?1.5:.8}else P.spd*=.7}
    P.cool--;P.aimT--;
    if(fire&&P.cool<=0&&owned(P.weapon)){const W=WEAP[P.weapon],a=autoAim(camYaw),off=P.car?28:14;
      for(let n=0;n<(W.pellets||1);n++)shoot(P.x+Math.cos(a)*off,P.y+Math.sin(a)*off,a,'player',W.spread*(P.car?1.6:1),P.car?20:17,{life:W.life,rocket:W.rocket,quiet:n>0});if(W.pellets||W.rocket)shake=Math.max(shake,W.rocket?6:4);P.cool=P.car?W.rate+3:W.rate;P.aimT=40;P.a=P.car?P.a:a;scare(P.x,P.y,340);
      if(P.weapon>0&&!CHEAT.ammo&&--P.ammo[P.weapon]<=0){msg(WEAP[P.weapon].name+' out of ammo','#ffd54f');P.weapon=0}}
    P.hitCd--;
    if(!P.car)for(const c of cars){if(c.wreck)continue;const s=Math.hypot(c.vx,c.vy);if(s>2.2&&Math.hypot(c.x-P.x,c.y-P.y)<24&&P.hitCd<=0){hurt(s*4.5);P.hitCd=30;const a=Math.atan2(P.y-c.y,P.x-c.x);if(!solid(P.x+Math.cos(a)*22,P.y+Math.sin(a)*22)){P.x+=Math.cos(a)*22;P.y+=Math.sin(a)*22}}}
    if(P.heat===0&&P.hp<100)P.hp=Math.min(100,P.hp+.025);
    for(const k of pickups)if(!k.got&&Math.hypot(k.x-P.x,k.y-P.y)<(P.car?34:24)){
      if(k.kind==='health'&&P.hp>=100||k.kind==='armor'&&P.armor>=100)continue;k.got=1;puff(k.x,k.y,8,'#9cff6a',2,4,20,8,.5,1);AUD.blip(880,.06);
      if(k.kind==='cash'){P.money+=k.v;msg(`+$${k.v}`,'#9ccc65')}else if(k.kind==='health'){P.hp=Math.min(100,P.hp+40);msg('+ HEALTH','#ff7b7b')}else if(k.kind==='armor'){P.armor=Math.min(100,P.armor+50);msg('+ ARMOR','#6fb2ff')}
      else if(k.kind==='smg'){P.ammo[1]+=120;P.got[1]=1;msg('+120 SMG AMMO','#fff')}else if(k.kind==='shotgun'){P.ammo[2]+=12;P.got[2]=1;msg('+12 SHOTGUN SHELLS','#fff')}else if(k.kind==='rocket'){P.ammo[3]+=3;P.got[3]=1;msg('+3 ROCKETS','#fff')}else if(k.kind==='case'){STORY.onPickup&&STORY.onPickup(k)}}
    pickups=pickups.filter(k=>!k.got&&(k.keep||Math.hypot(k.x-P.x,k.y-P.y)<2000));
    // spray shop
    if(P.car&&w>0&&Math.hypot(P.x-LOC.garage.x,P.y-LOC.garage.y)<50&&!STORY.busy()){if(P.money>=100){P.money-=100;P.heat=0;P.lastSeen=0;P.car.col=mpick(['#e74c3c','#2e86de','#f39c12','#16a085','#ecf0f1','#111318']);recolorCar(P.car);msg('Fresh paint. Cops lost you.  -$100','#4fc3f7');AUD.blip(523,.2)}else if(frame%120===0)msg('Respray costs $100','#ffd54f')}
  }
  // busted
  if(!P.dead&&!CUT&&w>0&&w<=2){const cuff=peds.some(p=>p.role==='cop'&&!p.dead&&Math.hypot(p.x-P.x,p.y-P.y)<26)&&(!P.car||Math.abs(P.car.sp)<1);
    if(cuff){if(P.bust===0)msg('A cop is cuffing you — RUN!','#4fc3f7');P.bust++;if(P.bust>110)busted()}else P.bust=Math.max(0,P.bust-2)}else P.bust=0;
  // police heat
  let seen=false;for(const c of cars)if(c.cop&&!c.wreck&&c.driver==='cop'&&Math.hypot(c.x-P.x,c.y-P.y)<650)seen=true;
  for(const p of peds)if(p.role==='cop'&&!p.dead&&Math.hypot(p.x-P.x,p.y-P.y)<500)seen=true;
  if(w>0&&!STORY.holdHeat){if(seen)P.lastSeen=0;else P.lastSeen++;if(P.lastSeen>360){P.heat=TH[w-1];P.lastSeen=0;msg(P.heat?'Wanted level dropped':'You lost the cops','#4fc3f7')}}
  // spawning
  const npcCount=cars.filter(c=>c.driver==='npc').length;
  if(npcCount<24&&frame%6===0){const s=laneSpot(650,1300);if(s)cars.push(makeCar(s.x,s.y,s.a,'npc',mpick(['sedan','sedan','sedan','suv','sports','taxi','suv'])))}
  if(frame%30===0&&cars.filter(c=>!c.wreck).length<44&&Math.random()<.35){const s=laneSpot(500,900);if(s)cars.push(makeCar(s.x+Math.sin(s.a)*12,s.y-Math.cos(s.a)*12,s.a,null,mpick(['sedan','sports','suv','sedan'])))}
  const alive=peds.filter(p=>!p.dead&&p.role==='civ').length;if(alive<42&&frame%4===0){const s=sidewalkSpot(600,1150);if(s)peds.push(makePed(s.x,s.y))}
  const copWant=[0,1,2,3,4,6][w],cops=cars.filter(c=>c.cop&&!c.wreck&&(c.driver==='cop'||c.bailed&&Math.hypot(c.x-P.x,c.y-P.y)<900)).length;
  if(!P.dead&&cops<copWant&&frame%75===0){const s=laneSpot(600,1000);if(s){const c=makeCar(s.x,s.y,s.a,'cop','cop');c.vx=Math.cos(s.a)*5;c.vy=Math.sin(s.a)*5;cars.push(c);AUD.sirenPing()}}
  // cars
  for(const c of cars){
    if(c.wreck){c.vx*=.9;c.vy*=.9;if(Math.hypot(c.vx,c.vy)>.1)move(c);if(c.wreck<300){c.wreck++;if(frame%3===0){puff(c.x,c.y,1,c.wreck<120?'#ff8a3d':'#2b2b2b',1,c.wreck<120?10:18,70,18,1,c.wreck<120?1:0)}}continue}
    const K=KINDS[c.kind];
    if(c.driver==='npc'||c.driver==='goon'&&!c.chase){
      if(c.panic>0||c.flee){c.panic--;const aw=c.flee?Math.atan2(c.y-P.y,c.x-P.x):c.la;
        // fleeing cars still follow streets: pick the lane direction closest to "away"
        let ta=c.la;if(c.flee){const opts=[0,PI/2,PI,-PI/2];ta=opts.reduce((b,o)=>Math.abs(ang(o-aw))<Math.abs(ang(b-aw))?o:b,c.la);const cx=c.x%CELL,cy=c.y%CELL;if(cx<ROAD&&cy<ROAD&&!c.turned){c.la=ta;c.turned=1}if(!(cx<ROAD&&cy<ROAD))c.turned=0;laneKeep(c)}
        phys(c,1,clamp(ang(c.la-c.a)*2.5,-1,1),false);if(Math.hypot(c.vx,c.vy)<.5){if(++c.stuck>50){c.a+=PI*.5;c.la=c.a;c.stuck=0}}else c.stuck=0;
        if(c.shooter&&!P.dead&&(frame+c.id*7)%38===0){const d=Math.hypot(P.x-c.x,P.y-c.y);if(d<300&&los(c.x,c.y,P.x,P.y))shoot(c.x,c.y,Math.atan2(P.y-c.y,P.x-c.x),'enemy',.14,18)}}
      else{let block=false;const ca=Math.cos(c.a),sa=Math.sin(c.a);
        for(const d of[40,70]){const px=c.x+ca*d,py=c.y+sa*d;if(!P.car&&!P.dead&&Math.hypot(P.x-px,P.y-py)<26)block=true;
          for(const o of cars)if(o!==c&&Math.hypot(o.x-px,o.y-py)<28){block=true;break}
          for(const p of peds)if(!p.dead&&Math.abs(p.x-px)<20&&Math.abs(p.y-py)<20){block=true;break}if(block)break}
        if(c.stun>0)c.stun--;const target=(block||c.stun>0)?0:c.max*.34;let f=c.vx*ca+c.vy*sa;f+=(target-f)*.08;
        c.a+=ang(c.la-c.a)*.1;laneKeep(c);c.vx=Math.cos(c.a)*f;c.vy=Math.sin(c.a)*f;c.sp=f;c.steer=clamp(ang(c.la-c.a)*3,-1,1);
        if(move(c))c.stun=90;const cx=c.x%CELL,cy=c.y%CELL;
        if(cx<ROAD&&cy<ROAD&&!c.turned&&Math.random()<.02&&Math.abs(f)>1){c.la=ang(c.la+(Math.random()<.5?PI/2:-PI/2));c.turned=1}if(!(cx<ROAD&&cy<ROAD))c.turned=0}}
    else if(c.driver==='cop'||c.chase){
      const hunt=c.chase?!P.dead:(w>0&&!P.dead);
      if(!hunt){phys(c,0,0,false)}
      else{const d=Math.hypot(P.x-c.x,P.y-c.y),pa=Math.atan2(P.y-c.y,P.x-c.x),wp=roadTarget(c),ta=Math.atan2(wp.y-c.y,wp.x-c.x),df=ang(ta-c.a);
        if(c.rev>0){c.rev--;phys(c,-1,-Math.sign(df),false)}
        else{const acc=c.cop&&d<110&&wp===P?-.6:d<70&&!P.car?-.4:(Math.abs(df)<1.6?1:.45);phys(c,acc,clamp(df*2.5,-1,1),Math.abs(df)>1.2&&c.sp>5);
          if(Math.hypot(c.vx,c.vy)<.8){c.stuckT=(c.stuckT||0)+1;if(++c.stuck>45){c.rev=35;c.stuck=0}}else{c.stuck=0;c.stuckT=Math.max(0,(c.stuckT||0)-1)}}
        if(c.cop&&w>=3&&d<340&&(frame+c.id*7)%Math.max(34,90-w*10)===0&&los(c.x,c.y,P.x,P.y))shoot(c.x,c.y,pa,'cop',.17,18);
        if(c.shooter&&d<320&&(frame+c.id*5)%34===0&&los(c.x,c.y,P.x,P.y))shoot(c.x,c.y,pa,'enemy',.13,18);
        // officers bail out to fight a player on foot
        if(c.cop&&(d<220&&Math.abs(c.sp)<2.2||d<500&&(c.stuckT||0)>90)&&(!P.car||Math.abs(P.car.sp)<2.5)&&!c.bailed&&peds.filter(p=>p.role==='cop'&&!p.dead).length<6){c.bailed=1;c.driver=null;c.vx*=.3;c.vy*=.3;msg('Cops are getting out!','#4fc3f7');
          for(const s of[1,-1]){const p=makePed(c.x+Math.cos(c.a+PI/2)*s*28,c.y+Math.sin(c.a+PI/2)*s*28,'cop');if(!solid(p.x,p.y))peds.push(p)}}}
      if(frame%8===0)c.flash=!c.flash}
    else if(c.driver===null){phys(c,0,0,false)}
  }
  cars=cars.filter(c=>{if(c.cop&&c.driver==='cop'&&!c.keep&&(c.stuckT||0)>200&&Math.hypot(c.x-camera.position.x,c.y-camera.position.z)>450){freeCarMesh(c);return false}return true});
  // car-car collisions
  for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++){const a=cars[i],b=cars[j];const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
    if(d<40&&d>0){const nx=dx/d,ny=dy/d,o=(40-d)/2;
      if(!carHits(a.x-nx*o,a.y-ny*o,a.a)){a.x-=nx*o;a.y-=ny*o}if(!carHits(b.x+nx*o,b.y+ny*o,b.a)){b.x+=nx*o;b.y+=ny*o}
      const rv=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
      if(rv<0){const imp=-rv*.8;a.vx-=nx*imp;a.vy-=ny*imp;b.vx+=nx*imp;b.vy+=ny*imp;const rel=-rv;
        if(rel>3.2){const mine=a===P.car||b===P.car;damageCar(a,rel*2,b===P.car?'player':null);damageCar(b,rel*2,a===P.car?'player':null);
          puff((a.x+b.x)/2,(a.y+b.y)/2,8,'#ffd27a',3,3,15,10,0,1);if(mine){shake=Math.max(shake,rel*.7);AUD.crash(rel)}
          for(const c of[a,b])if(c.driver==='npc'){c.panic=150;c.stun=60}
          if((a.cop&&b===P.car)||(b.cop&&a===P.car))P.lastSeen=0}}}}
  // peds
  for(const p of peds){if(p.dead){p.deadT+=.05;continue}
    if(p.role==='npc'){p.spd=0;if(p.face)p.a+=ang(Math.atan2(p.face.y-p.y,p.face.x-p.x)-p.a)*.1;continue}
    if(p.armed&&(p.hostile||(p.role==='cop'&&w>0))&&!P.dead){armedAI(p);continue}
    const fleeing=p.flee>0,s=fleeing?2.6:.7;p.spd=fleeing?1.4:.55;
    if(fleeing){p.flee--;const aw=Math.atan2(p.y-P.y,p.x-P.x);p.a+=ang(aw-p.a)*.1+rnd(-.2,.2)}else if(Math.random()<.008)p.a+=rnd(-1.6,1.6);
    if(!fleeing&&p.idle>0){p.idle--;p.spd=0;continue}if(!fleeing&&Math.random()<.002)p.idle=rnd(60,240);
    const nx=p.x+Math.cos(p.a)*s,ny=p.y+Math.sin(p.a)*s;
    if(solid(nx,ny)||(!fleeing&&isRoad(nx,ny)&&!isRoad(p.x,p.y)))p.a+=PI*rnd(.5,1.5);else{p.x=nx;p.y=ny;p.step+=s*.2}
    for(const c of cars){const cs=Math.hypot(c.vx,c.vy);if(cs>1.8&&!c.wreck&&Math.hypot(c.x-p.x,c.y-p.y)<24){killPed(p,c===P.car?'player':null);if(c===P.car)AUD.crash(3);break}}}
  for(const p of peds)if(!p.dead&&p.armed)for(const c of cars){const cs=Math.hypot(c.vx,c.vy);if(c.cop&&p.role==='cop'&&c!==P.car)continue;if(cs>2&&!c.wreck&&Math.hypot(c.x-p.x,c.y-p.y)<24){killPed(p,c===P.car?'player':null);break}}
  // barrels
  for(const b of barrels)if(!b.dead&&b.hp<=0){b.dead=1;boom(b.x,b.y,'player',1.2);STORY.onBarrel&&STORY.onBarrel(b)}
  // bullets
  for(const b of bullets){if(b.rocket){puff(b.x-b.vx,b.y-b.vy,2,'#bbb',.4,7,40,b.h,.2);puff(b.x-b.vx,b.y-b.vy,1,'#ffb347',.3,5,8,b.h,0,1);
      let hit=b.life<=1;for(let s=0;s<3&&!hit;s++){b.x+=b.vx/3;b.y+=b.vy/3;if(solid(b.x,b.y))hit=true;for(const p of peds)if(!p.dead&&p.role!=='npc'&&Math.hypot(p.x-b.x,p.y-b.y)<14)hit=true;for(const c of cars)if(c!==P.car&&!c.wreck&&Math.hypot(c.x-b.x,c.y-b.y)<24)hit=true}
      if(hit){boom(b.x-b.vx*.3,b.y-b.vy*.3,b.owner==='player'?'player':null,1.3);b.life=0}b.life--;continue}
    for(let s=0;s<3&&b.life>0;s++){b.x+=b.vx/3;b.y+=b.vy/3;
      if(solid(b.x,b.y)){b.life=0;puff(b.x,b.y,4,'#d9d2c4',1.2,3,14,b.h);puff(b.x,b.y,2,'#ffd27a',2,2,6,b.h,0,1);break}
      if(b.owner==='player'){
        for(const p of peds)if(!p.dead&&p.role!=='npc'&&Math.hypot(p.x-b.x,p.y-b.y)<11){hitPed(p,WEAP[P.weapon].dmg,'player');b.life=0;break}
        if(b.life)for(const br of barrels)if(!br.dead&&Math.hypot(br.x-b.x,br.y-b.y)<10){br.hp--;b.life=0;puff(b.x,b.y,5,'#ffd27a',2,3,10,10,0,1);break}
        if(b.life)for(const c of cars)if(c!==P.car&&!c.wreck&&Math.hypot(c.x-b.x,c.y-b.y)<22){damageCar(c,c.cop?9:12,'player');if(c.driver==='npc')c.panic=200;puff(b.x,b.y,4,'#ffd27a',2,3,10,12,0,1);b.life=0;break}
      }else{
        if(P.car&&Math.hypot(P.car.x-b.x,P.car.y-b.y)<22){damageCar(P.car,b.dmg*.6,'enemy');b.life=0}
        else if(!P.car&&!P.dead&&Math.hypot(P.x-b.x,P.y-b.y)<10){hurt(b.dmg);blood(P.x,P.y,4);b.life=0}}}
    b.life--}
  bullets=bullets.filter(b=>{if(b.life>0)return true;if(b.m)freeTracer(b.m);return false});
  stepParts();
  cars=cars.filter(c=>{if(c===P.car||c.keep||Math.hypot(c.x-P.x,c.y-P.y)<(c.cop&&w>0?2600:1800))return true;freeCarMesh(c);return false});
  peds=peds.filter(p=>{if(p.keep||Math.hypot(p.x-P.x,p.y-P.y)<1500&&!(p.dead&&p.deadT>40))return true;freeBody(p.body);return false});
  for(const m of msgs)m.life--;msgs=msgs.filter(m=>m.life>0);for(const b of banners)b.life--;banners=banners.filter(b=>b.life>0);
  shake*=.88;boomLight.intensity*=.9;flashLight.intensity*=.5;hurtFlash*=.92;
}
// pursuit along the road grid: drive to the junction in line with the target, then turn toward it
function roadTarget(c){const d=Math.hypot(P.x-c.x,P.y-c.y);if(d<260&&los(c.x,c.y,P.x,P.y))return P;
  const onV=inCity(c.x,c.y)&&c.x%CELL<ROAD,onH=inCity(c.x,c.y)&&c.y%CELL<ROAD;if(!onV&&!onH){if(!inCity(c.x,c.y))return P;const rx=Math.round((c.x-50)/CELL)*CELL+50,ry=Math.round((c.y-50)/CELL)*CELL+50;return Math.abs(rx-c.x)<Math.abs(ry-c.y)?{x:rx,y:c.y}:{x:c.x,y:ry}}
  const tx=clamp(Math.round((P.x-50)/CELL),0,N)*CELL+50,ty=clamp(Math.round((P.y-50)/CELL),0,N)*CELL+50,cx=Math.floor(c.x/CELL)*CELL+50,cy=Math.floor(c.y/CELL)*CELL+50;
  if(onV&&onH){const ax=Math.abs(tx-cx),ay=Math.abs(ty-cy);if(ax<40&&ay<40)return P;return ax>=ay?{x:tx,y:cy}:{x:cx,y:ty}}
  if(onV)return Math.abs(tx-cx)<40?P:{x:cx,y:ty};return Math.abs(ty-cy)<40?P:{x:tx,y:cy}}
function laneKeep(c){if(Math.abs(Math.cos(c.la))>.5){const ly=Math.floor(c.y/CELL)*CELL+(Math.cos(c.la)>0?72:28);if(c.y%CELL<ROAD)c.y+=(ly-c.y)*.04}
  else{const lx=Math.floor(c.x/CELL)*CELL+(Math.sin(c.la)>0?28:72);if(c.x%CELL<ROAD)c.x+=(lx-c.x)*.04}}
function armedAI(p){const d=Math.hypot(P.x-p.x,P.y-p.y),ta=Math.atan2(P.y-p.y,P.x-p.x),see=d<520&&los(p.x,p.y,P.x,P.y);
  if(p.role==='cop'&&wanted()<=1){p.aiming=false;p.a+=ang(ta-p.a)*.2;const mv=d>18?2.8:0,dx=Math.cos(ta)*mv,dy=Math.sin(ta)*mv;if(!solid(p.x+dx,p.y))p.x+=dx;if(!solid(p.x,p.y+dy))p.y+=dy;p.step+=mv*.2;p.spd=mv?1.4:0;return}
  p.a+=ang(ta-p.a)*.2;let mv=0,ma=ta;
  if(!see||d>240){mv=2.6;ma=ta+(see?0:Math.sin(frame*.02+p.id)*.9)}else if(d<90){mv=1.6;ma=ta+PI}else{mv=1.1;ma=ta+PI/2*Math.sign(p.strafe||1);if(Math.random()<.01)p.strafe=-p.strafe}
  const dx=Math.cos(ma)*mv,dy=Math.sin(ma)*mv,okx=!solid(p.x+dx,p.y),oky=!solid(p.x,p.y+dy);if(okx)p.x+=dx;if(oky)p.y+=dy;if(!okx&&!oky)p.strafe=-p.strafe;p.step+=mv*.2;
  p.spd=mv>2?1.4:mv?.8:0;p.aiming=see&&d<420;
  const cop=p.role==='cop';if(--p.cool<=0&&see&&d<(cop?360:420)){shoot(p.x+Math.cos(ta)*12,p.y+Math.sin(ta)*12,ta,cop?'cop':'enemy',(cop?.11:.07)+(P.car?.04:0)+Math.min(.08,P.spd*.03),16);p.cool=cop?rnd(60,100):rnd(p.role==='boss'?20:38,p.role==='boss'?40:70)}}
function recolorCar(c){if(!c.mesh)return;const ca=c.mesh.userData.body.geometry.attributes.color,m=model('car_'+c.kind),k=C(c.col);for(let i=0;i<m.nv;i++)if(m.slot[i]===0){ca.array[i*3]=k.r;ca.array[i*3+1]=k.g;ca.array[i*3+2]=k.b}ca.needsUpdate=true}
