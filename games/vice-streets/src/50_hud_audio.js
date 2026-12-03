// ================= AUDIO (all synthesized, no files) =================
const AUD=(()=>{let ctx=null,master,sfx,music,eng,engG,engF,sir,sirG,radioOn=true,muted=false,noise,nextNote=0,step=0;
  function init(){if(ctx)return;try{ctx=new(window.AudioContext||window.webkitAudioContext)()}catch(e){return}
    master=ctx.createGain();master.gain.value=SET.vol;master.connect(ctx.destination);sfx=ctx.createGain();sfx.connect(master);music=ctx.createGain();music.gain.value=0;music.connect(master);
    const L=ctx.sampleRate;noise=ctx.createBuffer(1,L,L);const d=noise.getChannelData(0);for(let i=0;i<L;i++)d[i]=Math.random()*2-1;
    eng=ctx.createOscillator();eng.type='sawtooth';const e2=ctx.createOscillator();e2.type='square';engF=ctx.createBiquadFilter();engF.type='lowpass';engF.frequency.value=400;engG=ctx.createGain();engG.gain.value=0;
    eng.connect(engF);e2.connect(engF);engF.connect(engG);engG.connect(sfx);eng.start();e2.start();eng.e2=e2;
    sir=ctx.createOscillator();sir.type='triangle';sirG=ctx.createGain();sirG.gain.value=0;sir.connect(sirG);sirG.connect(sfx);sir.start()}
  function env(node,g0,t,dur){const g=ctx.createGain();g.gain.setValueAtTime(g0,t);g.gain.exponentialRampToValueAtTime(.0008,t+dur);node.connect(g);return g}
  function nz(dur,f,q,g0,type='bandpass',dest=sfx,t=ctx.currentTime){const s=ctx.createBufferSource();s.buffer=noise;s.playbackRate.value=rnd(.8,1.2);const fl=ctx.createBiquadFilter();fl.type=type;fl.frequency.value=f;fl.Q.value=q;s.connect(fl);env(fl,g0,t,dur).connect(dest);s.start(t,rnd(0,.5));s.stop(t+dur+.05)}
  function tone(f,dur,g0,type='sine',dest=sfx,t=ctx.currentTime,f2){const o=ctx.createOscillator();o.type=type;o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+dur);env(o,g0,t,dur).connect(dest);o.start(t);o.stop(t+dur+.05)}
  const vol=d=>clamp(1-d/1400,0,1);
  // synthwave radio: Am F C G, 104 bpm
  const PROG=[[57,60,64],[53,57,60],[48,52,55],[55,59,62]],mtof=m=>440*Math.pow(2,(m-69)/12);
  function sched(){const spb=60/104/2;while(nextNote<ctx.currentTime+.25){const t=nextNote,bar=Math.floor(step/16)%4,s=step%16,ch=PROG[bar];
      tone(mtof(ch[0]-24+(s%4===2?12:0)),spb*.9,.22,'sawtooth',music,t);
      if(s%4===0){tone(150,.25,.9,'sine',music,t,40);}if(s%4===2)nz(.12,6000,1,.12,'highpass',music,t);if(s===4||s===12)nz(.2,1800,.8,.35,'bandpass',music,t);
      if(s===0)for(const m of ch){tone(mtof(m),spb*15,.05,'sawtooth',music,t);tone(mtof(m)*1.005,spb*15,.05,'sawtooth',music,t)}
      if(s%2===0&&Math.random()<.6)tone(mtof(ch[(s/2)%3]+12+(Math.random()<.3?12:0)),spb*1.6,.07,'square',music,t);
      nextNote+=spb;step++}}
  return{init,
    gun(k,d){if(!ctx||muted)return;const v=vol(d);if(!v)return;nz(k===1?.09:.16,k===2?1400:1100,.7,.9*v);tone(k===1?160:120,.1,.5*v,'square',sfx,ctx.currentTime,40)},
    boom(d){if(!ctx)return;const v=vol(d*.6);nz(1.6,300,.5,1.6*v,'lowpass');tone(90,.9,1.2*v,'sine',sfx,ctx.currentTime,25)},
    crash(s){if(!ctx)return;nz(.35,900,.6,Math.min(1,s/8));tone(70,.2,.5,'square',sfx,ctx.currentTime,40)},
    door(){if(!ctx)return;nz(.08,500,2,.5);tone(90,.06,.4,'square')},
    horn(){if(!ctx)return;tone(392,.4,.25,'square');tone(330,.4,.25,'square')},
    blip(f,d){if(!ctx)return;tone(f,d+.05,.2,'triangle')},
    phone(){if(!ctx)return;const t=ctx.currentTime;for(let i=0;i<3;i++){tone(1318,.12,.15,'sine',sfx,t+i*.4);tone(1046,.12,.15,'sine',sfx,t+i*.4+.15)}},
    jingle(){if(!ctx)return;const t=ctx.currentTime;[60,64,67,72,76].forEach((m,i)=>tone(mtof(m+12),.35,.18,'square',sfx,t+i*.09))},
    sirenPing(){},
    toggleRadio(){radioOn=!radioOn;msg(radioOn?'📻  VICE FM 97.3 — ON':'📻  Radio off','#b9a7ff')},
    setVol(){if(master)master.gain.value=muted?0:SET.vol},
    toggleMute(){muted=!muted;if(master)master.gain.value=muted?0:SET.vol;msg(muted?'Sound off':'Sound on','#fff')},
    duck(b){if(master)master.gain.setTargetAtTime(b||muted?0:SET.vol,ctx.currentTime,.1)},
    update(){if(!ctx)return;const t=ctx.currentTime,c=P.car,s=c?Math.abs(c.sp):0;
      engG.gain.setTargetAtTime(c&&!paused?.07+Math.min(.08,s*.008):0,t,.1);const rpm=40+s*9+(c&&c.thr>0?18:0);eng.frequency.setTargetAtTime(rpm,t,.08);eng.e2.frequency.setTargetAtTime(rpm*.5,t,.08);engF.frequency.setTargetAtTime(250+s*90,t,.1);
      let cd=1e9;for(const k of cars)if(k.cop&&!k.wreck&&(k.driver==='cop'))cd=Math.min(cd,Math.hypot(k.x-P.x,k.y-P.y));
      sirG.gain.setTargetAtTime(wanted()>0&&!paused?.06*vol(cd):0,t,.2);sir.frequency.setTargetAtTime(650+Math.sin(t*5)*230,t,.02);
      music.gain.setTargetAtTime((c&&radioOn||CLUB.in)&&!paused&&!muted?.36*SET.music:CUT&&!paused?.22*SET.music:0,t,.5);if(nextNote<t)nextNote=t+.05;sched()}}})();

// ================= HUD =================
const FONT='"Anton",Impact,"Arial Black",sans-serif',BODY='system-ui,-apple-system,"Segoe UI",sans-serif';
function txt(s,x,y,size,col,align='left',stroke=4,font=FONT){X.font=`${size}px ${font}`;X.textAlign=align;X.textBaseline='middle';X.lineJoin='round';if(stroke){X.lineWidth=stroke;X.strokeStyle='#000';X.strokeText(s,x,y)}X.fillStyle=col;X.fillText(s,x,y)}
function star(x,y,r,col){X.beginPath();for(let i=0;i<10;i++){const rr=i%2?r*.45:r,a=-PI/2+i*PI/5;X.lineTo(x+Math.cos(a)*rr,y+Math.sin(a)*rr)}X.closePath();X.fillStyle=col;X.strokeStyle='#000';X.lineWidth=3;X.stroke();X.fill()}
const _v=new THREE.Vector3();function toScreen(x,h,y){_v.set(x,h,y).project(camera);return _v.z<1?[(_v.x+1)/2*W,(1-_v.y)/2*H]:null}
function wrap(s,maxW){const words=s.split(' '),lines=[];let cur='';for(const w of words){const t=cur?cur+' '+w:w;if(X.measureText(t).width>maxW&&cur){lines.push(cur);cur=w}else cur=t}if(cur)lines.push(cur);return lines}
function hud(){X.setTransform(DPR,0,0,DPR,0,0);X.clearRect(0,0,W,H);if(!running)return;
  const w=wanted(),R=W-20;
  if(CUT){const lb=H*.1;X.fillStyle='#000';X.fillRect(0,0,W,lb);X.fillRect(0,H-lb,W,lb);txt('ENTER  ·  skip',W-20,lb/2,14,'rgba(255,255,255,.5)','right',0,BODY)}
  else{
    txt('$'+String(P.money).padStart(8,'0'),R,34,34,'#a5e07a','right',6);
    for(let i=0;i<5;i++){const on=4-i<w,blink=on&&P.lastSeen>0&&frame%30<15;star(R-13-i*30,72,12,on?(blink?'#777':'#fff'):'rgba(255,255,255,.18)')}
    const bw=Math.min(200,W*.34);X.fillStyle='rgba(0,0,0,.55)';X.fillRect(R-bw,94,bw,12);X.fillStyle=P.hp>30?'#e84a5f':frame%20<10?'#ff2b2b':'#7a1020';X.fillRect(R-bw+2,96,(bw-4)*Math.max(0,P.hp)/100,8);
    if(P.armor>0){X.fillStyle='rgba(0,0,0,.55)';X.fillRect(R-bw,109,bw,8);X.fillStyle='#5aa6ff';X.fillRect(R-bw+2,111,(bw-4)*P.armor/100,4)}
    txt(WEAP[P.weapon].name+(P.weapon&&!CHEAT.ammo?'  '+P.ammo[P.weapon]:'  ∞'),R,134,19,'#fff','right',4);
    if(P.car){const K=KINDS[P.car.kind];X.fillStyle='rgba(0,0,0,.55)';X.fillRect(R-bw,150,bw,6);X.fillStyle='#29b6f6';X.fillRect(R-bw+2,151,(bw-4)*Math.max(0,P.car.hp)/K.hp,4);
      txt(Math.round(Math.abs(P.car.sp)*14)+' KM/H',R,174,22,'#fff','right',4)}
    if(SET.minimap)minimap();txt('N map  ·  C cheats  ·  Esc menu',20,H-(SET.minimap?Math.min(190,W*.3)+34:20),13,'rgba(255,255,255,.55)','left',3,BODY);if(CHEAT.god)txt('GOD MODE',R,196,15,'#ffd21f','right',3);
    const tl=STORY.timeLeft();if(tl!==null)txt(`${Math.floor(tl/60)}:${String(Math.floor(tl%60)).padStart(2,'0')}`,W/2,40,40,tl<15&&frame%30<15?'#ff4d4d':'#fff','center',6);
    // targets + names
    let ai=0;for(const t of STORY.targets()){const p=toScreen(t.x,(t.h||0)+48,t.y);arrowAt(ai++,t.x,(t.h||groundY(t.x,t.y))+48,t.y,t.boss||t.role==='boss'?'gold':'red');}
    for(let i=ai;i<arrows.length;i++)if(arrows[i])arrows[i].visible=false;
    for(const p of peds)if(p.name&&!p.dead&&Math.hypot(p.x-P.x,p.y-P.y)<260){const s=toScreen(p.x,groundY(p.x,p.y)+38,p.y);if(s)txt(p.name,s[0],s[1],15,WHO[p.name]||'#fff','center',3)}
    const mk=WAYPOINT||STORY.marker();if(mk&&!P.dead){const d=Math.round(Math.hypot(mk.x-P.x,mk.y-P.y)/8);const rel=ang(Math.atan2(mk.y-P.y,mk.x-P.x)-camYaw)-PI/2;
      X.save();X.translate(W/2,H-150);X.rotate(rel);X.fillStyle='#ffd21f';X.strokeStyle='#000';X.lineWidth=2.5;X.beginPath();X.moveTo(16,0);X.lineTo(-9,-11);X.lineTo(-3,0);X.lineTo(-9,11);X.closePath();X.fill();X.stroke();X.restore();
      txt(d+' m',W/2,H-124,15,'#ffd21f','center',3)}
    if(!P.dead){const cx=W/2,cy=H*.5;X.strokeStyle='rgba(255,255,255,.9)';X.lineWidth=2;X.beginPath();X.moveTo(cx-11,cy);X.lineTo(cx-4,cy);X.moveTo(cx+4,cy);X.lineTo(cx+11,cy);X.moveTo(cx,cy-11);X.lineTo(cx,cy-4);X.moveTo(cx,cy+4);X.lineTo(cx,cy+11);X.stroke()}
    if(!P.car&&!P.dead){const c=nearestCar();if(c)txt(c.driver==='npc'||c.driver==='goon'?'E  ·  carjack':c.driver==='cop'?'E  ·  steal cop car':'E  ·  get in',W/2,H*.5+48,18,'#fff','center',4)}}
  // dialog / objective subtitle
  X.font=`600 19px ${BODY}`;const maxW=Math.min(760,W-60);
  if(DLG.cur){const d=DLG.cur,shown=d.text.slice(0,Math.floor(d.t*1.4)),lines=wrap(d.text,maxW),bh=lines.length*26+50,by=H-(CUT?H*.1:0)-bh-26;
    X.fillStyle='rgba(8,6,12,.78)';X.fillRect(W/2-maxW/2-20,by,maxW+40,bh);X.fillStyle=WHO[d.who]||'#fff';X.fillRect(W/2-maxW/2-20,by,4,bh);
    txt(d.who,W/2-maxW/2,by+20,17,WHO[d.who]||'#fff','left',0);let n=0;wrap(shown,maxW).forEach((l,i)=>txt(l,W/2-maxW/2,by+48+i*26,19,'#f4efe6','left',0,BODY))}
  else if(!CUT){const o=STORY.objective();if(o){const lines=wrap(o,maxW);lines.forEach((l,i)=>txt(l,W/2,H-44-(lines.length-1-i)*26,20,'#ffe9a8','center',4,BODY))}}
  if(CLUB.in&&!CUT&&!DLG.cur)txt('T  tip a dancer ($20)   ·   B  buy a drink ($10)   ·   leave by the green EXIT',W/2,H-72,16,'#ff9ee0','center',4,BODY);
  else if(!P.car&&!CUT&&Math.hypot(P.x-LOC.club.x,P.y-LOC.club.y)<70)txt('VELVET ROOM  ·  walk through the door',W/2,H*.5+76,18,'#ff7fe0','center',4);
  let y=H*.27;for(const m of msgs){X.globalAlpha=Math.min(1,m.life/30);txt(m.t,W/2,y,24,m.col,'center',5);y+=32}X.globalAlpha=1;
  for(const b of banners){const t=1-b.life/b.max,a=Math.min(1,b.life/40,t*8);X.globalAlpha=a;const s=Math.min(96,W/9)*(1+Math.max(0,.15-t)*2);txt(b.t,W/2,H*.4,s,b.col,'center',8);if(b.sub)txt(b.sub,W/2,H*.4+s*.75,Math.min(30,W/22),'#fff','center',5);X.globalAlpha=1;break}
  if(P.bust>0){const bw=220;X.fillStyle='rgba(0,0,0,.6)';X.fillRect(W/2-bw/2,H*.5+80,bw,10);X.fillStyle='#4fc3f7';X.fillRect(W/2-bw/2+2,H*.5+82,(bw-4)*Math.min(1,P.bust/110),6);txt('BEING ARRESTED',W/2,H*.5+70,16,'#4fc3f7','center',3)}
  if(hurtFlash>.05){const g=X.createRadialGradient(W/2,H/2,H*.3,W/2,H/2,H*.9);g.addColorStop(0,'rgba(255,0,0,0)');g.addColorStop(1,`rgba(200,0,0,${hurtFlash*.55})`);X.fillStyle=g;X.fillRect(0,0,W,H)}
  if(P.dead){X.fillStyle=`rgba(30,20,20,${Math.min(.65,(220-P.dead)/80)})`;X.fillRect(0,0,W,H);txt('WASTED',W/2,H/2,Math.min(130,W/5),'#d32f2f','center',9)}}
function minimap(){const S=Math.min(190,W*.3),x0=20,y0=H-S-20,Rv=1200,sc=S/(Rv*2),cx=x0+S/2,cy=y0+S/2;
  X.save();X.beginPath();X.arc(cx,cy,S/2,0,TAU);X.fillStyle='rgba(16,40,58,.92)';X.fill();X.clip();X.translate(cx,cy);X.rotate(-camYaw-PI/2);
  const toM=(wx,wy)=>[(wx-P.x)*sc,(wy-P.y)*sc];
  {const[a,b]=toM(-BEACH,-BEACH);X.fillStyle='#d8c08f';X.fillRect(a,b,(WORLD+BEACH*2)*sc,(WORLD+BEACH*2)*sc);const[c,d]=toM(0,0);X.fillStyle='#4a4d55';X.fillRect(c,d,WORLD*sc,WORLD*sc)}
  for(let i=0;i<N;i++)for(let j=0;j<N;j++){const c=cells[i][j],[a,b]=toM(i*CELL+ROAD,j*CELL+ROAD);X.fillStyle=c.type==='park'?'#4e8f45':c.type==='lot'||c.type==='diner'||c.type==='garage'?'#6d6f75':'#9a958c';X.fillRect(a,b,(CELL-ROAD)*sc,(CELL-ROAD)*sc)}
  for(const c of cars)if(c.cop&&!c.wreck){const[a,b]=toM(c.x,c.y);X.fillStyle=frame%20<10?'#ff1744':'#2979ff';X.fillRect(a-3,b-3,6,6)}
  if(WAYPOINT){const[a,b]=toM(WAYPOINT.x,WAYPOINT.y);X.save();X.translate(a,b);X.rotate(PI/4);X.fillStyle='#ff3df2';X.strokeStyle='#fff';X.lineWidth=2;X.fillRect(-5,-5,10,10);X.strokeRect(-5,-5,10,10);X.restore()}
  for(const t of STORY.targets()){const[a,b]=toM(t.x,t.y);X.fillStyle='#ff3b3b';X.beginPath();X.arc(a,b,4,0,TAU);X.fill()}
  {const[a,b]=toM(LOC.club.x,LOC.club.y);X.fillStyle='#ff3df2';X.beginPath();X.arc(a,b,4.5,0,TAU);X.fill()}
  {const[a,b]=toM(LOC.hospital.x,LOC.hospital.y);X.fillStyle='#fff';X.fillRect(a-1.5,b-5,3,10);X.fillRect(a-5,b-1.5,10,3)}
  const mk=STORY.marker();if(mk){let[a,b]=toM(mk.x,mk.y);const d=Math.hypot(a,b);if(d>S/2-8){a=a/d*(S/2-8);b=b/d*(S/2-8)}X.fillStyle='#ffd21f';X.strokeStyle='#000';X.lineWidth=2;X.beginPath();X.arc(a,b,6,0,TAU);X.fill();X.stroke()}
  X.rotate(P.a);X.fillStyle='#fff';X.strokeStyle='#000';X.beginPath();X.moveTo(9,0);X.lineTo(-6,-6);X.lineTo(-3,0);X.lineTo(-6,6);X.closePath();X.fill();X.stroke();X.restore();
  X.strokeStyle='rgba(255,255,255,.7)';X.lineWidth=3;X.beginPath();X.arc(cx,cy,S/2,0,TAU);X.stroke()}
