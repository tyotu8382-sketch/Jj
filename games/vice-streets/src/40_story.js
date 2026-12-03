// ================= STORY: dialog, cutscenes, missions =================
const WHO={NICO:'#7fe3ff',MARISOL:'#ff7fb6',TITO:'#ffd23f',KANE:'#ffcf6b',EDDIE:'#9cff8a',RADIO:'#b9a7ff',GOON:'#ff6b6b'};
const DLG={q:[],cur:null,done:null,
  say(lines,done){this.q=lines.map(([who,text])=>({who,text,t:0}));this.done=done||null;this.next()},
  next(){this.cur=this.q.shift()||null;if(this.cur){AUD.blip(this.cur.who==='NICO'?330:440,.03)}else if(this.done){const d=this.done;this.done=null;d()}},
  skip(){if(this.cur){if(this.cur.t<this.cur.text.length/1.4)this.cur.t=999;else this.next()}},
  update(){if(!this.cur)return;this.cur.t++;if(this.cur.t>70+this.cur.text.length*2.3)this.next()}};
const V3=(x,h,y)=>({x,h,y});
// a step: {o:objective, mk():marker, tg():targets, init(s), done(s), fail(s), time:seconds}
const talk=(lines,cut)=>({init(s){s.td=0;if(cut)CUT=Object.assign({t:0,skippable:true},cut());DLG.say(lines,()=>s.td=1)},
  done(s){if(CUT&&CUT.skip){DLG.q=[];DLG.cur=null;s.td=1}if(s.td&&cut)CUT=null;return s.td}});
const phone=(who,lines)=>({init(s){s.td=0;s.t=0;AUD.phone();msg(`📱  ${who} is calling…`,WHO[who])},done(s){if(++s.t===70)DLG.say(lines,()=>s.td=1);return s.td}});
const go=(p,o,r=45,extra={})=>Object.assign({o,mk:()=>p,done:()=>Math.hypot(P.x-p.x,P.y-p.y)<r},extra);
const wait=n=>({init(s){s.w=n},done(s){return--s.w<=0}});
function npcAt(look,x,y,face){const p=makePed(x,y,'npc',look);p.keep=1;p.face=face;p.name=look===LOOKS.marisol?'MARISOL':look===LOOKS.tito?'TITO':look===LOOKS.kane?'KANE':null;peds.push(p);STORY.ents.push(p);return p}
function goonsAt(x,y,n,r=60,role='goon'){const out=[];for(let i=0;i<n;i++){for(let t=0;t<20;t++){const a=rnd(0,TAU),d=rnd(10,r),px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;if(!solid(px,py)){const p=makePed(px,py,role);p.keep=1;p.mis=1;peds.push(p);STORY.ents.push(p);out.push(p);break}}}return out}
function misCar(x,y,a,driver,kind,col){const c=makeCar(x,y,a,driver,kind,col);c.keep=1;cars.push(c);STORY.ents.push(c);return c}
const near=(o,r)=>Math.hypot(P.x-o.x,P.y-o.y)<r;
const camAt=(px,py,ox,oy,h=26)=>()=>({cam:V3(px+ox,h,py+oy),look:V3(px,18,py)});

const MISSIONS=[
 {title:'PROLOGUE',sub:'VICE STREETS',reward:0,silent:1,steps:[
   {init(s){CUT={t:0,skippable:true,cam:t=>V3(WORLD/2+Math.cos(t*.0016+2)*1500,520-t*.6,WORLD/2+Math.sin(t*.0016+2)*1500),look:t=>V3(WORLD/2,120,WORLD/2)};s.td=0;
     DLG.say([['NICO','Vice. Five years and the place still smells like money and salt water.'],['NICO','Five years in Halloway Pen for a job that was never mine.'],['NICO','Victor Kane promised he\'d look after my family if I kept my mouth shut.'],['NICO','Time to find out how well he kept that promise.']],()=>s.td=1)},
    done(s){if(CUT&&CUT.skip){DLG.q=[];DLG.cur=null;s.td=1}if(s.td){CUT=null;camYaw=PI/2;camPitch=.35}return s.td}}]},
 {title:'HOMECOMING',reward:250,steps:[
   phone('MARISOL',[['MARISOL','Nico? They let you out? Dios mío…'],['MARISOL','Come to the diner. Now. Please.']]),
   {o:'Find a car — walk up to one and press E.',done:()=>!!P.car},
   {o:'Drive to the Starlight Diner.',init(s){s.m=npcAt(LOOKS.marisol,LOC.dinerDoor.x,LOC.dinerDoor.y,LOC.diner)},mk:()=>LOC.diner,done:()=>near(LOC.diner,50)},
   talk([['MARISOL','Look at you. Thinner. Meaner.'],['NICO','Missed your coffee, prima.'],['MARISOL','Kane\'s men come every Friday now. "Protection." Half of what we make.'],['MARISOL','Last week they broke Papa\'s sign. Next time, they say, it\'s the windows.'],['NICO','Kane swore he\'d take care of you.'],['MARISOL','Oh, he takes care of me. Like a shark takes care of a fish.']],camAt(LOC.dinerDoor.x,LOC.dinerDoor.y,-70,40))]},
 {title:'THE COLLECTORS',reward:600,steps:[
   phone('MARISOL',[['MARISOL','Nico! They just took today\'s envelope — black SUV, two of Kane\'s boys.'],['MARISOL','They\'re still on the street outside!']]),
   {o:'Destroy the collectors\' SUV.',init(s){const sp=laneSpot(200,450,LOC.diner.x,LOC.diner.y)||{x:LOC.diner.x-130,y:LOC.diner.y,a:PI/2};s.c=misCar(sp.x,sp.y,sp.a,'goon','suv','#111318');s.c.flee=1;s.c.panic=99999;s.c.max=9.2;s.c.hp=230;s.c.target=1;s.c.shooter=1},
    tg:s=>[s.c],done:s=>s.c.wreck,fail:s=>Math.hypot(s.c.x-P.x,s.c.y-P.y)>1700&&'The collectors got away.'},
   {o:'Grab Marisol\'s money.',init(s){s.k={x:s.prev.c.x+20,y:s.prev.c.y,kind:'case',keep:1};pickups.push(s.k)},mk:s=>s.k,done:s=>s.k.got},
   go(LOC.diner,'Bring the money back to the diner.',50),
   talk([['MARISOL','You actually got it back…'],['MARISOL','Nico, Kane won\'t let this go.'],['NICO','Good. Neither will I.']],camAt(LOC.dinerDoor.x,LOC.dinerDoor.y,-70,-40))]},
 {title:'HOT WHEELS',reward:900,steps:[
   phone('TITO',[['TITO','Nico! My man! Marisol told me everything.'],['TITO','You need wheels that don\'t get pulled over. Know what never gets pulled over?'],['NICO','…a cop car.'],['TITO','Precinct on the east side has a cruiser parked out front. Bring it to my shop.']]),
   {o:'Steal the police cruiser from the precinct.',init(s){s.c=misCar(LOC.precinct.x-20,LOC.precinct.y-10,PI/2,null,'cop');s.c.target=1},tg:s=>[s.c],done:s=>P.car===s.c,fail:s=>s.c.wreck&&'The cruiser was destroyed.'},
   {o:'Lose them at Tito\'s Paint & Spray.',init(s){s.c=s.prev.c;setWanted(2);STORY.holdHeat=1;s.t=npcAt(LOOKS.tito,LOC.garageNPC.x,LOC.garageNPC.y,LOC.garage)},mk:()=>LOC.garage,
    done:s=>P.car===s.c&&near(LOC.garage,50),fail:s=>s.c.wreck&&'The cruiser was destroyed.',o2:s=>P.car!==s.c?'Get back in the cruiser.':null},
   {init(s){P.heat=0;STORY.holdHeat=0;for(const c of cars)if(c.cop&&c!==P.car)c.driver=null;P.ammo[1]+=300;P.got[1]=1;P.weapon=1},done:()=>1},
   talk([['TITO','HAHA! Bold, primo. Real bold.'],['TITO','Fresh plates, fresh paint. Nobody\'s looking for you now.'],['TITO','And here — a little something from my private collection.'],['NICO','An SMG? Tito…'],['TITO','Press Q to switch. Don\'t say I never gave you nothing.']],camAt(LOC.garageNPC.x,LOC.garageNPC.y,-60,50))]},
 {title:'RUSH DELIVERY',reward:1200,steps:[
   phone('MARISOL',[['MARISOL','There\'s a man at the docks — Eddie. He has papers proving Kane forged the deeds on our whole street.'],['MARISOL','He won\'t wait long. Go!']]),
   {o:'Get to the Port Vice pier.',time:150,init(s){s.e=npcAt(LK({hair:'buzz',skin:'#c68642',shirt:'#2e86de',acc:'#f7f3e8',jacket:1,pants:'#d9cbb0',shoes:'#7a4a2b'}),LOC.docks.x,LOC.docks.y+30,LOC.docks);s.e.name='EDDIE'},mk:()=>LOC.docks,done:()=>near(LOC.docks,60)},
   talk([['EDDIE','You Reyes? Took you long enough.'],['EDDIE','Everything\'s in the case. Ocean View Hotel — my lawyer\'s waiting in the lobby.'],['EDDIE','And Reyes? Kane\'s people have been watching me all day.']],()=>({cam:V3(LOC.docks.x+70,30,LOC.docks.y-60),look:V3(LOC.docks.x,16,LOC.docks.y+20)})),
   {o:'Pick up the documents.',init(s){s.k={x:LOC.docks.x,y:LOC.docks.y+10,kind:'case',keep:1};pickups.push(s.k)},mk:s=>s.k,done:s=>s.k.got},
   go(LOC.hotel,'Deliver the documents to the Ocean View Hotel.',50,{time:130,init(s){for(let i=0;i<2;i++){const sp=laneSpot(250,500,LOC.docks.x,WORLD-60);if(sp){const c=misCar(sp.x,sp.y,sp.a,'goon','sedan','#16171b');c.chase=1;c.shooter=1;c.target=1}}}}),
   {o:'Kane\'s men followed you. Take them out!',init(s){s.g=goonsAt(LOC.hotel.x-30,LOC.hotel.y,4,90);msg('AMBUSH!','#ff4d4d')},tg:s=>s.g.filter(p=>!p.dead),done:s=>s.g.every(p=>p.dead)},
   phone('MARISOL',[['MARISOL','The lawyer has the papers. It\'s really happening.'],['NICO','Kane knows I\'m coming now.'],['MARISOL','Then be careful, Nico. Please.']])]},
 {title:'BURN IT DOWN',reward:2000,steps:[
   phone('TITO',[['TITO','Word on the street: Kane keeps every deed he ever stole in one place. Kane Storage, up north.'],['NICO','Then let\'s make some smoke.'],['TITO','Fuel barrels in the yard. One spark, primo. One spark.']]),
   go(LOC.warehouseGate,'Go to Kane Storage.',70),
   {o:'Take out Kane\'s crew.',init(s){s.g=goonsAt(LOC.warehouse.x,LOC.warehouse.y,6,70)},tg:s=>s.g.filter(p=>!p.dead),done:s=>s.g.every(p=>p.dead)},
   {o:'Shoot the fuel barrels to torch the warehouse.',init(s){s.b=[];for(const[dx,dy]of[[-70,30],[-30,36],[20,34],[70,30]]){const b={x:LOC.warehouse.x+dx,y:LOC.warehouse.y+dy,hp:2};barrels.push(b);s.b.push(b)}},
    tg:s=>s.b.filter(b=>!b.dead).map(b=>({x:b.x,y:b.y,h:20})),done:s=>s.b.every(b=>b.dead)},
   {init(s){s.t=0},done(s){s.t++;if(s.t%14===0&&s.t<120)boom(LOC.warehouse.x+rnd(-100,100),LOC.warehouse.y+rnd(40,140),null,1.3);if(s.t<400&&s.t%2===0)puff(LOC.warehouse.x+rnd(-110,110),LOC.warehouse.y+rnd(50,150),2,s.t%4?'#ff6a1a':'#222',1.5,26,90,60,1.6,s.t%4?1:0);return s.t>150}},
   phone('TITO',[['TITO','I can see the smoke from my shop! Kane\'s gonna lose his mind!'],['NICO','That\'s the idea.']])]},
 {title:'KANE\'S LAST RIDE',reward:5000,steps:[
   phone('MARISOL',[['MARISOL','Nico… Kane\'s men came to the diner. They smashed everything. I\'m okay.'],['MARISOL','He\'s leaving the city tonight. His car is at Kane Tower.'],['NICO','He\'s not going anywhere.']]),
   {o:'Get to Kane Tower.',init(s){s.k=npcAt(LOOKS.kane,LOC.kane.x,LOC.kane.y-6,LOC.kane);s.k.name='KANE';s.car=misCar(LOC.kane.x+50,LOC.kane.y+40,0,null,'sports','#d4af37')},mk:()=>LOC.kane,done:()=>near(LOC.kane,170)},
   talk([['KANE','Nico Reyes. Five years, and you learned nothing.'],['NICO','I learned who keeps their promises.'],['KANE','Promises are for people who can\'t afford lawyers.'],['KANE','Gentlemen — clean this up.']],()=>({cam:V3(LOC.kane.x-60,30,LOC.kane.y+90),look:V3(LOC.kane.x+10,20,LOC.kane.y)})),
   {o:'Stop Kane!',init(s){const st=STORY.steps[1].s;st.k.dead=1;st.k.keep=0;freeBody(st.k.body);st.k.body=null;peds=peds.filter(p=>p!==st.k);s.c=st.car;s.c.driver='goon';s.c.flee=1;s.c.panic=99999;s.c.max=11.3;s.c.hp=420;s.c.target=1;s.c.boss=1;
     goonsAt(LOC.kane.x,LOC.kane.y-20,3,60);const sp=laneSpot(150,350);if(sp){const e=misCar(sp.x,sp.y,sp.a,'goon','suv','#111318');e.chase=1;e.shooter=1}},
    tg:s=>[s.c],done:s=>s.c.wreck,fail:s=>Math.hypot(s.c.x-P.x,s.c.y-P.y)>2000&&'Kane escaped.'},
   {o:'Kane crawled out of the wreck. Finish it.',init(s){const c=STORY.steps[3].s.c;s.k=makePed(c.x+28,c.y,'boss',LOOKS.kane);s.k.keep=1;s.k.name='KANE';peds.push(s.k);STORY.ents.push(s.k)},tg:s=>s.k.dead?[]:[s.k],done:s=>s.k.dead},
   talk([['NICO','Kane\'s empire burned faster than his warehouse.'],['MARISOL','The diner\'s still standing. So are we.'],['NICO','This city\'s still crooked, prima.'],['NICO','But tonight… tonight it\'s ours.']],()=>({cam:t=>V3(WORLD/2+Math.cos(t*.002)*900,260,WORLD+BEACH+600+Math.sin(t*.002)*200),look:t=>V3(WORLD/2,90,WORLD/2)}))]}];

const STORY={idx:0,steps:null,si:0,ents:[],holdHeat:0,failT:0,nextT:0,job:null,
  start(i){this.cleanup();this.idx=i;const M=MISSIONS[i];if(!M){this.steps=null;this.nextT=200;return}
    this.steps=M.steps.map(st=>({...st,s:{}}));this.si=-1;if(!M.silent)banner(M.title,i>0?'MISSION '+i:'',  '#ffd21f',260);this.adv()},
  adv(){const prev=this.steps[this.si];this.si++;const st=this.steps[this.si];if(!st)return this.pass();st.s.prev=prev?prev.s:{};st.t0=frame;if(st.init)st.init(st.s);if(st.time)st.deadline=frame+st.time*60},
  pass(){const M=MISSIONS[this.idx];if(M.reward){P.money+=M.reward;banner('MISSION PASSED',`+$${M.reward}`,'#ffd21f',300);AUD.jingle()}
    if(this.idx===4){P.ammo[2]+=24;P.got[2]=1;msg('Eddie left you a SHOTGUN — press 3','#ffd21f')}if(this.idx===6){P.ammo[3]+=10;P.got[3]=1;msg('Kane\'s ROCKET LAUNCHER is yours — press 4','#ffd21f')}
    this.steps=null;this.cleanup(true);save(this.idx+1);this.idx++;
    if(this.idx>=MISSIONS.length){banner('THE END','Vice is yours. Drop-off jobs are now open.','#ff7fb6',420);this.nextT=300}else this.nextT=this.idx===1?60:420},
  fail(reason){if(!this.steps)return;banner('MISSION FAILED',reason,'#ff4d4d',260);AUD.blip(130,.6);this.steps=null;CUT=null;DLG.q=[];DLG.cur=null;DLG.done=null;STORY.holdHeat=0;this.cleanup();this.failT=P.dead?-1:280},
  cleanup(soft){for(const e of this.ents){e.keep=0;if(e.driver==='goon'&&!soft)e.driver='npc';if(e.flee&&soft)e.flee=0}this.ents=[];barrels.length=0;pickups=pickups.filter(k=>k.kind!=='case');
    peds=peds.filter(p=>{if(p.role==='npc'&&!soft){freeBody(p.body);return false}return true})},
  busy(){return!!this.steps},
  cur(){return this.steps&&this.steps[this.si]},
  update(){
    if(this.failT>0&&--this.failT===0)this.start(this.idx);
    if(this.nextT>0&&--this.nextT===0){if(this.idx<MISSIONS.length)this.start(this.idx);else this.newJob()}
    if(!this.steps){if(this.job&&near(this.job,45)&&!P.dead){P.money+=this.job.reward;msg(`Drop-off complete  +$${this.job.reward}`,'#7CFC00');AUD.jingle();this.newJob()}return}
    const st=this.cur();if(!st)return;
    if(st.deadline&&frame>st.deadline)return this.fail('Out of time.');
    const f=st.fail&&st.fail(st.s);if(f)return this.fail(f);
    if(st.done(st.s))this.adv()},
  newJob(){let s=null;for(let t=0;t<50&&!s;t++){const i=(Math.random()*N)|0,j=(Math.random()*N)|0,x=i*CELL+rnd(ROAD+10,CELL-10),y=j*CELL+ROAD+10;if(Math.hypot(x-P.x,y-P.y)>1000&&!solid(x,y))s={x,y}}
    this.job=s||{x:ROAD+10,y:ROAD+10};this.job.reward=Math.round((150+Math.hypot(this.job.x-P.x,this.job.y-P.y)/8)/10)*10},
  objective(){const st=this.cur();if(!st)return this.job?`Drop-off job — follow the beam.  $${this.job.reward}`:'';return(st.o2&&st.o2(st.s))||st.o||''},
  marker(){const st=this.cur();if(!st)return this.job;return st.mk?st.mk(st.s):null},
  targets(){const st=this.cur();return st&&st.tg?st.tg(st.s):[]},
  timeLeft(){const st=this.cur();return st&&st.deadline?Math.max(0,(st.deadline-frame)/60):null},
  onDeath(){if(this.steps)this.fail('You were wasted.')},
  onRespawn(){if(this.failT===-1)this.failT=120},
  onPickup(k){AUD.jingle()}};
function save(i){try{localStorage.setItem('viceStreets',JSON.stringify({m:i,money:P.money,smg:P.ammo[1],ammo:P.ammo.slice(1),got:P.got}))}catch(e){}}
function load(){try{return JSON.parse(localStorage.getItem('viceStreets'))}catch(e){return null}}
