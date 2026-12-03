// ================= VELVET ROOM: a nightclub you can walk into =================
// Dancers wear stage costumes and dance on poles; nothing explicit.
const clubLights=[new THREE.PointLight(C('#ff3df2'),2.2,380,1.4),new THREE.PointLight(C('#6b5bff'),2,380,1.4),new THREE.PointLight(C('#ffcf9a'),1.2,200,1.6)];
clubLights[0].position.set(ROOM[0]+130,50,ROOM[1]+90);clubLights[1].position.set(ROOM[2]-130,50,ROOM[1]+120);clubLights[2].position.set(ROOM[0]+40,40,ROOM[1]+200);for(const l of clubLights)scene.add(l);
const discoBall=new THREE.Mesh(new THREE.IcosahedronGeometry(7,1),new THREE.MeshStandardMaterial({color:C('#ffffff'),metalness:1,roughness:.08,flatShading:true,envMapIntensity:3}));
discoBall.position.set((ROOM[0]+ROOM[2])/2,56,(ROOM[1]+ROOM[3])/2+20);scene.add(discoBall);
const spots=[...Array(6)].map((_,i)=>{const m=new THREE.Mesh(headPoolGeo,new THREE.MeshBasicMaterial({map:glowTex,color:C(['#ff3df2','#35f2ff','#ffe14d','#b66bff','#7dff6b','#ff4d9a'][i]),transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));m.scale.set(55,1,55);m.renderOrder=1;scene.add(m);return m});
const DANCE_COL=['#ff3db4','#b06bff','#35e0ff','#ffd23f','#ff5a5a','#e8e8f0'];
const CLUB={in:false,cool:0,drunk:0,npcs:[],out:null,tips:0,
  enter(){if(wanted()>0){if(this.cool<=0){msg('Bouncer: "Not with the cops on your tail, pal."','#ff9ee0');this.cool=120}return}
    this.out={x:LOC.club.x,y:LOC.club.y+30};this.in=true;this.cool=60;P.x=CLUBROOM.spawn.x;P.y=CLUBROOM.spawn.y;P.a=-PI/2;camYaw=-PI/2;camPitch=.2;camera.position.set(P.x,40,P.y+60);
    const add=(look,x,y,a,o)=>{const p=makePed(x,y,'npc',look);Object.assign(p,{a,keep:1},o);peds.push(p);this.npcs.push(p);return p};
    CLUBROOM.poles.forEach(([px,pz],i)=>{const c=DANCE_COL[(i*2+Math.floor(Math.random()*3))%DANCE_COL.length];
      add(LK({fem:1,hair:mpick(['long','bun','long']),skin:mpick(SKINS),shirt:c,pants:c,shoes:c,hairc:mpick(HAIRC),acc:c}),px+8,pz,PI,{dance:1,h:5,pole:[px,pz],ph:i*2.1,name:null})});
    for(const[x,y,a]of CLUBROOM.stools)if(Math.random()<.75)add(randLook(),x,y,a,{seated:1});
    for(const[x,y,a]of CLUBROOM.seats)if(Math.random()<.6)add(randLook(),x,y,a,{seated:1});
    for(let i=0;i<7;i++)add(randLook(),rnd(ROOM[0]+150,ROOM[2]-150),rnd(CLUBROOM.stageZ+30,CLUBROOM.stageZ+110),-PI/2,{face:{x:(ROOM[0]+ROOM[2])/2,y:ROOM[1]+60}});
    const bt=add(LK({jacket:1,hair:'short',skin:mpick(SKINS),shirt:'#f2f2f2',acc:'#111',pants:'#111',shoes:'#111'}),CLUBROOM.bar.x,CLUBROOM.bar.y,0,{});bt.name='BARTENDER';
    msg('Welcome to the VELVET ROOM','#ff3df2');AUD.door()},
  exit(){this.in=false;this.cool=90;for(const p of this.npcs){freeBody(p.body);p.body=null}peds=peds.filter(p=>!this.npcs.includes(p));this.npcs=[];
    P.x=this.out.x;P.y=this.out.y;P.a=PI/2;camYaw=PI/2;camera.position.set(P.x,50,P.y-70);AUD.door()},
  nearestDancer(){let b=null,bd=140;for(const p of this.npcs)if(p.dance){const d=Math.hypot(p.x-P.x,p.y-P.y);if(d<bd){bd=d;b=p}}return b},
  tip(){if(!this.in)return;const d=this.nearestDancer();if(!d){msg('Get closer to the stage to tip','#ff9ee0');return}if(P.money<20){msg('You\'re broke, hermano.','#ff9ee0');return}
    P.money-=20;this.tips++;d.twirl=90;for(let i=0;i<14;i++)puff(lerp(P.x,d.x,Math.random()),lerp(P.y,d.y,Math.random()),1,'#7dff6b',1.2,5,60,rnd(20,40),.4,0,.03);
    msg(this.tips%10===0?'The dancers love you. Big spender!':'Tipped $20','#9ccc65');AUD.blip(990,.08)},
  drink(){if(!this.in)return;if(Math.hypot(P.x-CLUBROOM.bar.x,P.y-CLUBROOM.bar.y)>90){msg('Walk up to the bar to order','#ff9ee0');return}if(P.money<10){msg('No cash, no cocktail.','#ff9ee0');return}
    P.money-=10;this.drunk=Math.min(2400,this.drunk+700);P.hp=Math.min(100,P.hp+5);msg(this.drunk>1600?'Whoa… the room is spinning':'Cheers! 🍹','#35f2ff');AUD.blip(523,.1)},
  update(){this.cool--;if(this.drunk>0)this.drunk--;
    if(!this.in){if(!P.car&&!P.dead&&!CUT&&this.cool<=0&&Math.hypot(P.x-LOC.club.x,P.y-LOC.club.y)<20)this.enter();return}
    if(this.cool<=0&&Math.hypot(P.x-CLUBROOM.door.x,P.y-CLUBROOM.door.y)<16)return this.exit();
    for(const p of this.npcs){if(p.dance){p.twirl=(p.twirl||0)-1;p.ph+=p.twirl>0?.06:.012;p.x=p.pole[0]+Math.cos(p.ph)*7;p.y=p.pole[1]+Math.sin(p.ph)*7;p.a=p.ph+PI}
      else if(!p.seated&&!p.face){}}},
  render(){const t=frame*.02;discoBall.rotation.y=t*.8;const on=this.in||Math.hypot(camera.position.x-ROOM[0],camera.position.z-ROOM[1])<900;
    for(const l of clubLights)l.visible=true;
    spots.forEach((s,i)=>{s.visible=on;s.position.set((ROOM[0]+ROOM[2])/2+Math.cos(t*(.6+i*.13)+i)*150,.4,(ROOM[1]+ROOM[3])/2+40+Math.sin(t*(.8+i*.09)+i*2)*90)})}};
