// ================= MENU: map, settings, cheats =================
const SET=Object.assign({sens:1,invert:false,vol:.8,music:.8,fov:60,gfx:2,minimap:true},(()=>{try{return JSON.parse(localStorage.getItem('viceSettings'))||{}}catch(e){return{}}})());
const CHEAT={god:false,ammo:false,bighead:false,pink:false,slow:false};
let WAYPOINT=null,curTab='map';
const menuEl=document.getElementById('menu'),mapC=document.getElementById('mapc'),MX=mapC.getContext('2d');
const PLACES=[{n:'Velvet Room (club)',c:'#ff3df2',p:LOC.club,i:'♥'},{n:'Starlight Diner',c:'#13b5b1',p:LOC.diner,i:'D'},{n:"Tito's Paint & Spray",c:'#e7a83c',p:LOC.garage,i:'$'},
  {n:'Police station',c:'#3d7bff',p:LOC.precinct,i:'P'},{n:'St. Mercy Hospital',c:'#ffffff',p:LOC.hospital,i:'+'},{n:'Kane Tower',c:'#d4af37',p:LOC.kane,i:'K'},
  {n:'Kane Storage',c:'#9aa0a6',p:LOC.warehouseGate,i:'W'},{n:'Ocean View Hotel',c:'#ffd36b',p:LOC.hotel,i:'H'},{n:'Port Vice pier',c:'#35f2ff',p:LOC.docks,i:'⚓'}];
const BLOCKCOL={tower:'#8fa3b5',deco:'#e8b4c8',mid:'#b5a998',shops:'#c9b08f',park:'#4e8f45',lot:'#62656c',hospital:'#e9eef2',club:'#ff3df2',diner:'#13b5b1',garage:'#e7a83c',precinct:'#3d6fd6',warehouse:'#8a8f94',hotel:'#ffd36b',kane:'#d4af37'};
let mapView=null,blink=null;
function drawMap(){const r=mapC.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1);mapC.width=r.width*d;mapC.height=r.height*d;const S=Math.min(r.width,r.height),ox=(r.width-S)/2,oy=(r.height-S)/2;
  const M=-BEACH-80,span=WORLD+2*BEACH+160,sc=S/span,T=(x,y)=>[ox+(x-M)*sc,oy+(y-M)*sc];mapView={M,sc,ox,oy};
  const g=MX;g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,r.width,r.height);g.fillStyle='#0b3247';g.fillRect(ox,oy,S,S);
  let[a,b]=T(-BEACH,-BEACH);g.fillStyle='#d8c08f';g.fillRect(a,b,(WORLD+2*BEACH)*sc,(WORLD+2*BEACH)*sc);[a,b]=T(0,0);g.fillStyle='#3c3f46';g.fillRect(a,b,WORLD*sc,WORLD*sc);
  for(let i=0;i<N;i++)for(let j=0;j<N;j++){const c=cells[i][j];[a,b]=T(c.x0+ROAD,c.y0+ROAD);g.fillStyle=BLOCKCOL[c.type]||'#999';g.fillRect(a,b,(CELL-ROAD)*sc,(CELL-ROAD)*sc)}
  [a,b]=T(PIER[0],PIER[1]);g.fillStyle='#7b5a3c';g.fillRect(a,b,(PIER[2]-PIER[0])*sc,(PIER[3]-PIER[1])*sc);
  g.font=`700 ${Math.max(9,S/70)}px system-ui,sans-serif`;g.textAlign='center';g.textBaseline='middle';
  for(const pl of PLACES){[a,b]=T(pl.p.x,pl.p.y);const big=pl===PLACES[0],rad=big?S/48:S/62,on=blink===pl;g.fillStyle=pl.c;g.strokeStyle=on?'#fff':'#000';g.lineWidth=on?3:1.5;g.beginPath();g.arc(a,b,rad*(on?1.5:1),0,TAU);g.fill();g.stroke();
    g.fillStyle=pl.c==='#ffffff'?'#d32f2f':'#000';g.fillText(pl.i,a,b+1);if(big||on){g.font=`800 ${Math.max(11,S/50)}px system-ui,sans-serif`;g.lineWidth=4;g.strokeStyle='#000';g.strokeText(pl.n.toUpperCase(),a,b-rad*2.2);g.fillStyle=pl.c;g.fillText(pl.n.toUpperCase(),a,b-rad*2.2);g.font=`700 ${Math.max(9,S/70)}px system-ui,sans-serif`}}
  const mk=STORY.marker();if(mk){[a,b]=T(mk.x,mk.y);g.fillStyle='#ffd21f';g.strokeStyle='#000';g.lineWidth=2;g.beginPath();g.arc(a,b,S/70,0,TAU);g.fill();g.stroke()}
  if(WAYPOINT){[a,b]=T(WAYPOINT.x,WAYPOINT.y);g.save();g.translate(a,b);g.rotate(PI/4);g.fillStyle='#ff3df2';g.strokeStyle='#fff';g.lineWidth=2;const q=S/80;g.fillRect(-q,-q,2*q,2*q);g.strokeRect(-q,-q,2*q,2*q);g.restore()}
  for(const c of cars)if(c.cop&&!c.wreck){[a,b]=T(c.x,c.y);g.fillStyle='#ff1744';g.fillRect(a-2,b-2,4,4)}
  [a,b]=T(P.x,P.y);g.save();g.translate(a,b);g.rotate(P.a);g.fillStyle='#fff';g.strokeStyle='#000';g.lineWidth=2;const q=S/55;g.beginPath();g.moveTo(q,0);g.lineTo(-q*.7,-q*.7);g.lineTo(-q*.35,0);g.lineTo(-q*.7,q*.7);g.closePath();g.fill();g.stroke();g.restore()}
mapC.addEventListener('click',e=>{if(!mapView)return;const r=mapC.getBoundingClientRect(),{M,sc,ox,oy}=mapView,x=(e.clientX-r.left-ox)/sc+M,y=(e.clientY-r.top-oy)/sc+M;
  if(WAYPOINT&&Math.hypot(WAYPOINT.x-x,WAYPOINT.y-y)<120)WAYPOINT=null;else WAYPOINT={x:clamp(x,-BEACH,WORLD+BEACH),y:clamp(y,-BEACH,WORLD+BEACH)};blink=null;drawMap()});
document.getElementById('legend').innerHTML=PLACES.map((p,i)=>`<button type="button" data-i="${i}"><i style="background:${p.c}"></i>${p.n}</button>`).join('')+'<p>Click a place or anywhere on the map to set a pink waypoint. Click it again to clear it.</p>';
document.getElementById('legend').addEventListener('click',e=>{const bt=e.target.closest('button');if(!bt)return;const pl=PLACES[+bt.dataset.i];WAYPOINT={x:pl.p.x,y:pl.p.y};blink=pl;drawMap()});
// settings
const SETUI=[['gfx','Graphics','select',[[2,'Ultra (bloom + shadows)'],[1,'Fast']]],['sens','Mouse sensitivity','range',[.3,2.5,.1]],['invert','Invert mouse Y','check'],['fov','Field of view','range',[45,90,1]],
  ['vol','Master volume','range',[0,1,.05]],['music','Radio volume','range',[0,1,.05]],['minimap','Show minimap','check']];
function applySettings(){AUD.setVol();if(quality!==+SET.gfx){checked=9;setQuality(+SET.gfx)}try{localStorage.setItem('viceSettings',JSON.stringify(SET))}catch(e){}}
document.getElementById('settings').innerHTML=SETUI.map(([k,l,t,o])=>`<label><span>${l}</span>${t==='select'?`<select data-k="${k}">${o.map(([v,n])=>`<option value="${v}"${+SET[k]===v?' selected':''}>${n}</option>`).join('')}</select>`:
  t==='check'?`<input type="checkbox" data-k="${k}"${SET[k]?' checked':''}>`:`<input type="range" data-k="${k}" min="${o[0]}" max="${o[1]}" step="${o[2]}" value="${SET[k]}"><output>${SET[k]}</output>`}</label>`).join('');
document.getElementById('settings').addEventListener('input',e=>{const el=e.target,k=el.dataset.k;if(!k)return;SET[k]=el.type==='checkbox'?el.checked:+el.value;if(el.nextElementSibling&&el.nextElementSibling.tagName==='OUTPUT')el.nextElementSibling.textContent=el.value;applySettings()});
// cheats
function spawnNear(kind,col){const s=laneSpot(40,220)||{x:P.x+Math.cos(P.a)*50,y:P.y+Math.sin(P.a)*50,a:P.a};const c=makeCar(s.x,s.y,s.a,null,kind,col);cars.push(c);return c}
function tp(x,y){if(CLUB.in)CLUB.exit();if(P.car){P.car.x=x;P.car.y=y;P.car.vx=P.car.vy=0}P.x=x;P.y=y;camera.position.set(x,80,y+80)}
const CHEATS=[
  ['God mode','toggle','god'],['Infinite ammo','toggle','ammo'],['All weapons',()=>{P.ammo[1]+=300;P.ammo[2]+=60;P.ammo[3]+=20;P.got=[1,1,1,1];P.weapon=3}],['Health + armor',()=>{P.hp=100;P.armor=100}],
  ['+$10,000',()=>P.money+=10000],['Clear wanted level',()=>{P.heat=0;P.lastSeen=0}],['5-star chaos',()=>{P.heat=15;P.lastSeen=0}],['Big heads','toggle','bighead'],
  ['Pink traffic','toggle','pink',()=>{for(const c of cars)if(c.driver==='npc'){c.col=CHEAT.pink?'#ff4fa3':mpick(['#2e86de','#c0392b','#ecf0f1','#27ae60']);recolorCar(c)}}],['Slow motion','toggle','slow'],
  ['Spawn sports car',()=>spawnNear('sports','#ff3c78')],['Spawn police car',()=>spawnNear('cop')],['Spawn SUV',()=>spawnNear('suv','#111318')],['Spawn taxi',()=>spawnNear('taxi','#ffc400')],
  ['Teleport: Velvet Room',()=>tp(LOC.club.x,LOC.club.y+45)],['Teleport: waypoint',()=>{if(WAYPOINT)tp(WAYPOINT.x,WAYPOINT.y);else return'Set a waypoint on the map first'}],['Teleport: beach',()=>tp(WORLD/2,WORLD+BEACH-120)],
  ['Skip current mission',()=>{if(!STORY.steps)return'No mission running';CUT=null;DLG.q=[];DLG.cur=null;DLG.done=null;STORY.pass()}]];
function renderCheats(){document.getElementById('cheats').innerHTML=CHEATS.map(([n,t,k],i)=>`<button type="button" data-i="${i}"${t==='toggle'?` class="${CHEAT[k]?'on':''}"`:''}>${n}${t==='toggle'?`<b>${CHEAT[k]?'ON':'OFF'}</b>`:''}</button>`).join('')}
document.getElementById('cheats').addEventListener('click',e=>{const bt=e.target.closest('button');if(!bt)return;const[n,t,k,after]=CHEATS[+bt.dataset.i];let r;
  if(t==='toggle'){CHEAT[k]=!CHEAT[k];if(after)after();if(k==='ammo'&&CHEAT.ammo)P.got=[1,1,1,1]}else r=t();renderCheats();document.getElementById('cheatmsg').textContent=r||`✓ ${n}${t==='toggle'?(CHEAT[k]?' ON':' OFF'):''}`;AUD.blip(r?220:880,.06)});
renderCheats();
// open / close
function showTab(t){curTab=t;for(const p of menuEl.querySelectorAll('.mpanel'))p.hidden=p.id!=='tab-'+t;for(const b of menuEl.querySelectorAll('[data-tab]'))b.classList.toggle('on',b.dataset.tab===t);if(t==='map')requestAnimationFrame(drawMap);if(t==='cheats')document.getElementById('cheatmsg').textContent=''}
function openMenu(t){if(!running)return;paused=true;mdown=false;menuEl.hidden=false;showTab(t||curTab);if(document.pointerLockElement)document.exitPointerLock();AUD.duck(true)}
function pause(){if(menuEl.hidden)openMenu('map')}
function closeMenu(){menuEl.hidden=true;paused=false;mdown=false;for(const k in keys)keys[k]=0;pressed.clear();AUD.duck(false);lock()}
menuEl.querySelector('.mtabs').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='resume')closeMenu();else showTab(b.dataset.tab)});
addEventListener('keydown',e=>{if(!running||!startEl.hidden)return;
  if(!menuEl.hidden){if(e.code==='Escape'||e.code==='KeyN'&&curTab==='map'||e.code==='KeyC'&&curTab==='cheats'){e.preventDefault();closeMenu()}else if(e.code==='KeyN')showTab('map');else if(e.code==='KeyC')showTab('cheats');return}
  if(e.code==='KeyN')openMenu('map');if(e.code==='KeyC')openMenu('cheats')});
addEventListener('resize',()=>{if(!menuEl.hidden&&curTab==='map')drawMap()});
