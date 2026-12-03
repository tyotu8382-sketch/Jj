// ================= WORLD: city generation =================
// sim plane is (x, y); three.js is (x, height, z=y)
const cells=[];
const SPECIAL={'6,6':'hospital','3,8':'diner','9,3':'garage','8,7':'precinct','1,2':'warehouse','11,4':'hotel','6,5':'kane','5,9':'club'};
for(let i=0;i<N;i++){cells[i]=[];for(let j=0;j<N;j++){
  const dc=Math.hypot(i-5.5,j-5.5);let type=SPECIAL[i+','+j];
  if(!type){const r=R();
    if(dc<2.6&&r<.88)type='tower';
    else if(i===N-1||j===0)type=r<.82?'deco':'park';
    else type=r<.09?'park':r<.15?'lot':r<.3?'deco':r<.68?'mid':'shops'}
  cells[i][j]={i,j,type,sol:[],x0:i*CELL,y0:j*CELL,parking:[]}}}
const GSOL=[];// world-space solid rects outside cells
const PIER=[850,WORLD+BEACH-40,1060,WORLD+BEACH+330];
function cellAt(x,y){const i=Math.floor(x/CELL),j=Math.floor(y/CELL);return(i<0||j<0||i>=N||j>=N)?null:cells[i][j]}
const onPier=(x,y)=>x>PIER[0]&&x<PIER[2]&&y>PIER[1]&&y<PIER[3];
const ROOM=[-3200,2300,-2780,2600];const inRoom=(x,y)=>x>ROOM[0]-30&&x<ROOM[2]+30&&y>ROOM[1]-30&&y<ROOM[3]+30;
function solid(x,y){
  if(inRoom(x,y)){for(const r of GSOL)if(x>r[0]&&x<r[2]&&y>r[1]&&y<r[3])return true;return false}
  if(x<-BEACH+12||y<-BEACH+12||x>WORLD+BEACH-12||y>WORLD+BEACH-12)return!onPier(x,y)||x<PIER[0]+6||x>PIER[2]-6||y>PIER[3]-6;
  for(const r of GSOL)if(x>r[0]&&x<r[2]&&y>r[1]&&y<r[3])return true;
  const c=cellAt(x,y);if(!c)return false;const mx=x-c.x0,my=y-c.y0;
  for(const r of c.sol)if(mx>r[0]&&mx<r[2]&&my>r[1]&&my<r[3])return true;return false}
const inCity=(x,y)=>x>=0&&y>=0&&x<=WORLD&&y<=WORLD;
const isRoad=(x,y)=>inCity(x,y)&&(x%CELL<ROAD||y%CELL<ROAD);
const groundY=(x,y)=>inRoom(x,y)?0:onPier(x,y)?5:!inCity(x,y)?-.25:isRoad(x,y)?0:3;

// ---------- geometry builder ----------
class GB{constructor(){this.p=[];this.n=[];this.c=[];this.uv=[];this.i=[]}
  quad(a,b,c,d,n,col,uv){const k=this.p.length/3;for(const v of[a,b,c,d]){this.p.push(v[0],v[1],v[2]);this.n.push(n[0],n[1],n[2]);this.c.push(col.r,col.g,col.b)}
    this.uv.push(...uv);this.i.push(k,k+1,k+2,k,k+2,k+3)}
  // three coords: x, y (up), z
  box(x0,y0,z0,x1,y1,z1,col,o={}){const tw=o.tw||40,th=o.th||40,vb=o.vb===undefined?y0:o.vb,top=o.top===undefined?this:o.top,tc=o.topCol||col;
    const v0=(y0-vb)/th,v1=(y1-vb)/th,uw=w=>o.tw?Math.max(1,Math.round(w/tw)):w/tw;
    const dx=x1-x0,dz=z1-z0;
    if(o.sides!==false){
      if(!o.skip||!o.skip.includes('px'))this.quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[1,0,0],col,[0,v0,uw(dz),v0,uw(dz),v1,0,v1]);
      if(!o.skip||!o.skip.includes('nx'))this.quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[-1,0,0],col,[0,v0,uw(dz),v0,uw(dz),v1,0,v1]);
      if(!o.skip||!o.skip.includes('pz'))this.quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[0,0,1],col,[0,v0,uw(dx),v0,uw(dx),v1,0,v1]);
      if(!o.skip||!o.skip.includes('nz'))this.quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[0,0,-1],col,[0,v0,uw(dx),v0,uw(dx),v1,0,v1])}
    if(top)top.quad([x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[0,1,0],tc,[x0/40,z0/40,x0/40,z1/40,x1/40,z1/40,x1/40,z0/40])}
  geo(g,m,col){// append a THREE geometry transformed by matrix m
    const gg=g.index?g.toNonIndexed():g,p=gg.attributes.position,n=gg.attributes.normal,uv=gg.attributes.uv,k0=this.p.length/3;
    const v=new THREE.Vector3(),nm=new THREE.Matrix3().getNormalMatrix(m);
    for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(m);this.p.push(v.x,v.y,v.z);v.fromBufferAttribute(n,i).applyMatrix3(nm).normalize();this.n.push(v.x,v.y,v.z);
      this.c.push(col.r,col.g,col.b);this.uv.push(uv?uv.getX(i):0,uv?uv.getY(i):0);this.i.push(k0+i)}}
  mesh(mat,shadow=true){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));g.setIndex(this.i);g.computeBoundingSphere();
    const m=new THREE.Mesh(g,mat);m.receiveShadow=true;m.castShadow=shadow;scene.add(m);return m}}

// ---------- facade textures ----------
function winTex(kind){const S=512,G=8,cs=S/G;const lit=[];for(let i=0;i<G*G;i++)lit.push(Math.random()<(kind==='glass'?.42:.34)?mpick(['#ffd28a','#ffe7b8','#ffb066','#cfe6ff','#ffd28a']):null);
  if(kind==='glass')for(let r=0;r<G;r++)if(Math.random()<.18)for(let c=0;c<G;c++)lit[r*G+c]='#fff0d0';
  const alb=ctex(S,S,g=>{
    if(kind==='glass'){g.fillStyle='#5d6a74';g.fillRect(0,0,S,S);
      for(let r=0;r<G;r++)for(let c=0;c<G;c++){const x=c*cs,y=r*cs,l=lit[r*G+c];const gr=g.createLinearGradient(0,y,0,y+cs);gr.addColorStop(0,l?'#f2dcb0':'#5a7d96');gr.addColorStop(1,l?'#d8b98a':'#243a4c');g.fillStyle=gr;g.fillRect(x+2,y+8,cs-4,cs-8)}
      g.fillStyle='#aab4bc';for(let c=0;c<=G;c++)g.fillRect(c*cs-1.5,0,3,S)}
    else{noiseFill(g,S,S,'#f3eee6',.06,4000);
      for(let r=0;r<G;r++)for(let c=0;c<G;c++){const x=c*cs,y=r*cs,l=lit[r*G+c];
        g.fillStyle='#cfc7ba';g.fillRect(x+12,y+12,cs-24,cs-20);g.fillStyle=l?'#f7d49a':mpick(['#2c3644','#344150','#3b3f4a','#2a3340']);g.fillRect(x+15,y+15,cs-30,cs-26);
        if(!l){g.fillStyle='rgba(255,255,255,.18)';g.fillRect(x+15,y+15,cs-30,5)}
        g.fillStyle='#cfc7ba';g.fillRect(x+cs/2-1,y+15,2,cs-26);g.fillStyle='#ffffff';g.fillRect(x+9,y+cs-11,cs-18,4)}}});
  const em=ctex(S,S,g=>{g.fillStyle='#000';g.fillRect(0,0,S,S);
    for(let r=0;r<G;r++)for(let c=0;c<G;c++){const l=lit[r*G+c];if(!l)continue;const x=c*cs,y=r*cs;g.fillStyle=l;g.globalAlpha=rnd(.55,1);
      if(kind==='glass')g.fillRect(x+3,y+9,cs-6,cs-10);else{g.fillRect(x+15,y+15,cs-30,cs-26);if(Math.random()<.3){g.globalAlpha=.85;g.fillStyle='#000';g.fillRect(x+15,y+15,cs-30,(cs-26)*rnd(.3,.7))}}
      g.globalAlpha=1}});
  return[alb,em]}
const [resA,resE]=winTex('res'),[glsA,glsE]=winTex('glass');
const [shopA,shopE]=(()=>{const W2=512,H2=64,cols=['#e74c3c','#2e86de','#16a085','#f39c12','#8e44ad','#e84393','#27ae60','#d35400'];const lit=[0,1,2,3].map(()=>Math.random()<.85);
  const a=ctex(W2,H2,g=>{g.fillStyle='#e9e2d6';g.fillRect(0,0,W2,H2);for(let k=0;k<4;k++){const x=k*128;g.fillStyle=cols[(Math.random()*cols.length)|0];g.fillRect(x,0,128,11);
    g.fillStyle=lit[k]?'#ffe2ad':'#37414c';g.fillRect(x+8,16,82,42);g.fillStyle='#6b5040';g.fillRect(x+98,18,24,46);g.fillStyle=lit[k]?'#ffd18a':'#3c4652';g.fillRect(x+102,22,16,24);
    g.fillStyle='rgba(0,0,0,.25)';g.fillRect(x+8,16,82,4)}});
  const e=ctex(W2,H2,g=>{g.fillStyle='#000';g.fillRect(0,0,W2,H2);for(let k=0;k<4;k++){if(!lit[k])continue;const x=k*128;g.fillStyle='#ffb35c';g.fillRect(x+8,20,82,38);g.fillStyle='#ff9e40';g.fillRect(x+102,22,16,24)}});
  return[a,e]})();
const matRes=new THREE.MeshStandardMaterial({vertexColors:true,map:resA,emissiveMap:resE,emissive:new THREE.Color(1,1,1),emissiveIntensity:1.5,roughness:.86});
const matGlass=new THREE.MeshStandardMaterial({vertexColors:true,map:glsA,emissiveMap:glsE,emissive:new THREE.Color(1,1,1),emissiveIntensity:1.35,roughness:.16,metalness:.72,envMapIntensity:1.3});
const matShop=new THREE.MeshStandardMaterial({vertexColors:true,map:shopA,emissiveMap:shopE,emissive:new THREE.Color(1,1,1),emissiveIntensity:2.2,roughness:.7});
const matPlain=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82});
const swTex=ctex(256,256,g=>{noiseFill(g,256,256,'#b9b4ad',.08,5000);g.strokeStyle='rgba(60,55,50,.35)';g.lineWidth=2;for(let k=0;k<=256;k+=64){g.beginPath();g.moveTo(k,0);g.lineTo(k,256);g.moveTo(0,k);g.lineTo(256,k);g.stroke()}});
const matWalk=new THREE.MeshStandardMaterial({vertexColors:true,map:swTex,roughness:.9});
const grassTex=ctex(256,256,g=>{noiseFill(g,256,256,'#5b8f3a',.16,9000,2)});
const matGrass=new THREE.MeshStandardMaterial({vertexColors:true,map:grassTex,roughness:.95});
const B={res:new GB(),glass:new GB(),shop:new GB(),plain:new GB(),walk:new GB(),grass:new GB(),neon:new GB(),mark:new GB(),glow:new GB(),room:new GB()};

// ---------- neon atlas ----------
const NA_W=2048,NA_H=4096;const NEON=(()=>{const c=document.createElement('canvas');c.width=NA_W;c.height=NA_H;const g=c.getContext('2d');let hs=0,vs=0;const cache={};
  function glowText(t,x,y,col,size,font){g.font=`${size}px ${font||'"Anton",Impact,sans-serif'}`;g.textAlign='center';g.textBaseline='middle';
    g.shadowColor=col;g.shadowBlur=size*.5;g.fillStyle=col;for(let k=0;k<3;k++)g.fillText(t,x,y);g.shadowBlur=size*.12;g.fillStyle='#fff';g.globalAlpha=.85;g.fillText(t,x,y);g.globalAlpha=1;g.shadowBlur=0}
  function H(text,col,bg){const key='h'+text+col+bg;if(cache[key])return cache[key];const k=hs++%96,x=(k%4)*512,y=Math.floor(k/4)*128;
    g.clearRect(x,y,512,128);if(bg){g.fillStyle=bg;g.fillRect(x+4,y+8,504,112);g.strokeStyle=col;g.lineWidth=5;g.strokeRect(x+8,y+12,496,104)}
    let sz=84;g.font=`${sz}px "Anton",Impact,sans-serif`;while(g.measureText(text).width>440&&sz>20){sz-=4;g.font=`${sz}px "Anton",Impact,sans-serif`}
    glowText(text,x+256,y+66,col,sz);return cache[key]=[x,y,512,128]}
  function V(text,col){const key='v'+text+col;if(cache[key])return cache[key];const k=vs++%32,x=(k%16)*128,y=3072+Math.floor(k/16)*512;
    g.clearRect(x,y,128,512);const L=text.split(''),step=Math.min(84,480/L.length);L.forEach((ch,i)=>glowText(ch,x+64,y+16+step*(i+.5),col,step*.95));return cache[key]=[x,y,128,512]}
  const tex=new THREE.CanvasTexture(c);tex.encoding=THREE.sRGBEncoding;tex.anisotropy=MAXANI;
  return{H,V,tex,canvas:c}})();
// sign quad on a wall: center (x,y,z) three coords, outward normal (nx,nz)
function sign(rect,x,y,z,nx,nz,w,h){const rx=nz,rz=-nx,hw=w/2,hh=h/2;x+=nx*.8;z+=nz*.8;const[px,py,pw,ph]=rect,u0=px/NA_W,u1=(px+pw)/NA_W,vt=1-py/NA_H,vb=1-(py+ph)/NA_H;
  B.neon.quad([x-rx*hw,y-hh,z-rz*hw],[x+rx*hw,y-hh,z+rz*hw],[x+rx*hw,y+hh,z+rz*hw],[x-rx*hw,y+hh,z-rz*hw],[nx,0,nz],{r:1,g:1,b:1},[u0,vb,u1,vb,u1,vt,u0,vt])}
const NEONCOL=['#ff3df2','#35f2ff','#ff5a5a','#ffe14d','#7dff6b','#ff9a3d','#b66bff','#ff4d9a'];
const SHOPNAMES=['TACOS','PAWN','LIQUOR','PIZZA','SURF SHOP','VINYL','BOUTIQUE','CAFÉ CUBANO','GYM','LAUNDRY','NAILS','DISCO','CHECKS CASHED','TATTOO','BODEGA','ARCADE','JEWELRY','KARAOKE','GELATO','BARBER','DONUTS','SUSHI'];
const HOTELS=['FLAMINGO','AZURE','PALMS','SEABREEZE','CORAL','TROPICANA','STARDUST','MIRAMAR','PARADISE','NEPTUNE','SUNRISE','LAGUNA'];
const PASTEL=['#f6b6c8','#a8e6d4','#ffe5a0','#c8b6f0','#9fd8f0','#ffc9a0','#f7f3e8','#ffb3a7','#b8f0c0'];
const MUTED=['#d8cbb5','#c9b8a6','#b9c4c9','#e3d5c3','#c4a99a','#d9c7d9','#bfcab0','#d2b48c','#a9b7c6','#e8d7b0'];
const palms=[],lamps=[],umbrellas=[],props=[];

// ---------- style helpers ----------
const SIDES=[[1,0,'px'],[-1,0,'nx'],[0,1,'pz'],[0,-1,'nz']];
// a building on rect (world x0,z0,x1,z1), from height y0, with storefront band and body
function building(x0,z0,x1,z1,h,col,kind='res',o={}){
  const y0=3,shopH=o.noShop?0:24,b=kind==='glass'?B.glass:B.res,c=C(col),roofC=C(o.roof||'#5d5a58');
  if(shopH){B.shop.box(x0,y0,z0,x1,y0+shopH,z1,C(o.shopCol||'#f4f0e8'),{tw:160,th:24,top:null});B.plain.box(x0-1.5,y0+shopH,z0-1.5,x1+1.5,y0+shopH+3,z1+1.5,C('#e8e2d8'),{top:null})}
  const by=y0+shopH+(shopH?3:0);
  b.box(x0,by,z0,x1,y0+h,z1,c,{tw:kind==='glass'?160:192,th:kind==='glass'?176:208,vb:by,top:B.plain,topCol:roofC});
  // parapet
  if(!o.noParapet){const p=2.5,ph=5,yt=y0+h;B.plain.box(x0,yt,z0,x1,yt+ph,z0+p,c);B.plain.box(x0,yt,z1-p,x1,yt+ph,z1,c);B.plain.box(x0,yt,z0,x0+p,yt+ph,z1,c);B.plain.box(x1-p,yt,z0,x1,yt+ph,z1,c)}
  // rooftop clutter
  if(!o.clean){const n=(R()*4)|0;for(let k=0;k<n;k++){const w=rr(10,22),d=rr(10,22),x=rr(x0+10,x1-10-w),z=rr(z0+10,z1-10-d);B.plain.box(x,y0+h,z,x+w,y0+h+rr(5,12),z+d,C(pick(['#8d8f93','#a4a19b','#6f7074'])))}
    if(R()<.35){const x=rr(x0+20,x1-30),z=rr(z0+20,z1-30);const m=new THREE.Matrix4().makeTranslation(x,y0+h+18,z);B.plain.geo(new THREE.CylinderGeometry(7,7,18,10),m,C('#7a5b43'));B.plain.geo(new THREE.ConeGeometry(8,6,10),new THREE.Matrix4().makeTranslation(x,y0+h+30,z),C('#5c4433'))}}
  return y0+h}
function shopSigns(x0,z0,x1,z1,sides){// awnings + neon names along the storefront band
  for(const[nx,nz,s]of SIDES){if(sides&&!sides.includes(s))continue;const len=nx?z1-z0:x1-x0;const n=Math.max(1,Math.floor(len/70));
    for(let k=0;k<n;k++){const t=(k+.5)/n,cx=nx?(nx>0?x1:x0):lerp(x0,x1,t),cz=nz?(nz>0?z1:z0):lerp(z0,z1,t),w=Math.min(56,len/n-8);
      const ac=C(pick(['#e74c3c','#1f8a70','#2e86de','#f39c12','#c0392b','#16a085','#8e44ad','#ff6f91'])),aw=7,ay=19;
      if(nx)B.plain.box(cx+(nx>0?0:-aw),ay,cz-w/2,cx+(nx>0?aw:0),ay+2.2,cz+w/2,ac);else B.plain.box(cx-w/2,ay,cz+(nz>0?0:-aw),cx+w/2,ay+2.2,cz+(nz>0?aw:0),ac);
      if(R()<.75){const nm=pick(SHOPNAMES);sign(NEON.H(nm,NEONCOL[[...nm].reduce((a,ch)=>a+ch.charCodeAt(0),0)%NEONCOL.length]),cx,31,cz,nx,nz,Math.min(46,w),11.5)}}}}
function sidewalkProps(c){// lamps + palms along the four street sides
  const X0=c.x0,Y0=c.y0,a=ROAD+7,b=CELL-7,beachy=c.type==='deco'||c.i===N-1||c.j===0;
  for(const t of[.3,.75]){const u=lerp(ROAD+SW,CELL-SW,t);
    lamps.push({x:X0+u,y:Y0+a,a:-PI/2},{x:X0+u,y:Y0+b,a:PI/2},{x:X0+a,y:Y0+u,a:PI},{x:X0+b,y:Y0+u,a:0})}
  if(beachy||R()<.35)for(const t of[.12,.52,.92]){const u=lerp(ROAD+SW,CELL-SW,t)+rr(-6,6);
    palms.push({x:X0+u,y:Y0+a+3,s:rr(.85,1.15)},{x:X0+u,y:Y0+b-3,s:rr(.85,1.15)},{x:X0+a+3,y:Y0+u,s:rr(.85,1.15)},{x:X0+b-3,y:Y0+u,s:rr(.85,1.15)})}}

// ---------- block styles ----------
const STY={
  tower(c,X0,Z0,X1,Z1,hmax=rr(330,760),tint=pick(['#9fc4dc','#b5d6e6','#d9c39a','#a8b8c8','#7fa6b8','#c4d8d0'])){
    building(X0,Z0,X1,Z1,30,'#d8d2c8','res',{noParapet:true,clean:true,roof:'#4e4b4a'});shopSigns(X0,Z0,X1,Z1);
    let i=rr(18,34),h1=hmax*rr(.55,.75);const yb=36;
    B.glass.box(X0+i,yb,Z0+i,X1-i,yb+h1,Z1-i,C(tint),{tw:160,th:176,vb:yb,top:B.plain,topCol:C('#3f4246')});
    const i2=i+rr(16,30);B.glass.box(X0+i2,yb+h1,Z0+i2,X1-i2,yb+hmax,Z1-i2,C(tint),{tw:160,th:176,vb:yb,top:B.plain,topCol:C('#3f4246')});
    const i3=i2+22;B.plain.box(X0+i3,yb+hmax,Z0+i3,X1-i3,yb+hmax+16,Z1-i3,C('#d8dde2'));
    if(R()<.6){const cx=(X0+X1)/2,cz=(Z0+Z1)/2;B.plain.box(cx-1.5,yb+hmax+16,cz-1.5,cx+1.5,yb+hmax+16+rr(40,110),cz+1.5,C('#cfd4d8'))}
    return yb+hmax},
  deco(c,X0,Z0,X1,Z1,name){const split=R()<.6&&!name,ax=R()<.5;const rects=split?(ax?[[X0,Z0,(X0+X1)/2,Z1],[(X0+X1)/2,Z0,X1,Z1]]:[[X0,Z0,X1,(Z0+Z1)/2],[X0,(Z0+Z1)/2,X1,Z1]]):[[X0,Z0,X1,Z1]];
    for(const[a,b,cc,d]of rects){const h=rr(70,150),col=pick(PASTEL),top=building(a,b,cc,d,h,col,'res',{roof:'#e9e2d6',clean:true});
      for(let y=60;y<h-10;y+=rr(40,70))B.plain.box(a-2,y,b-2,cc+2,y+3,d+2,C('#ffffff'),{top:null});
      B.plain.box(a+30,top,b+30,cc-30,top+16,d-30,C(col));B.plain.box(a+60,top+16,b+60,cc-60,top+26,d-60,C('#ffffff'));
      // vertical neon fin on a street side
      const[nx,nz]=pick(SIDES);const fx=nx?(nx>0?cc:a):(a+cc)/2,fz=nz?(nz>0?d:b):(b+d)/2,fh=Math.min(h-20,110);
      const F=9,fx0=nx?(nx>0?cc:a-F):fx-7,fx1=nx?(nx>0?cc+F:a):fx+7,fz0=nz?(nz>0?d:b-F):fz-7,fz1=nz?(nz>0?d+F:b):fz+7;
      B.plain.box(fx0,40,fz0,fx1,40+fh+30,fz1,C('#f7f3e8'));
      const nm=name||pick(HOTELS);sign(NEON.V(nm,pick(NEONCOL)),fx+nx*F,40+(fh+30)/2,fz+nz*F,nx,nz,13,Math.min(fh+20,nm.length*15))}
    shopSigns(X0,Z0,X1,Z1)},
  mid(c,X0,Z0,X1,Z1){const mx=(X0+X1)/2+rr(-30,30),mz=(Z0+Z1)/2+rr(-30,30);
    for(const[a,b,cc,d]of[[X0,Z0,mx,mz],[mx,Z0,X1,mz],[X0,mz,mx,Z1],[mx,mz,X1,Z1]])building(a,b,cc,d,rr(45,190),pick(MUTED),'res',{shopCol:pick(['#f4f0e8','#efe4d2','#e6ece9'])});
    shopSigns(X0,Z0,X1,Z1)},
  shops(c,X0,Z0,X1,Z1){const mx=(X0+X1)/2,mz=(Z0+Z1)/2;
    for(const[a,b,cc,d]of[[X0,Z0,mx,mz],[mx,Z0,X1,mz],[X0,mz,mx,Z1],[mx,mz,X1,Z1]]){const h=rr(32,70);const top=building(a,b,cc,d,h,pick(PASTEL.concat(MUTED)),'res');
      if(R()<.3){const[nx,nz]=pick(SIDES);B.plain.box((a+cc)/2-30,top,(b+d)/2-3,(a+cc)/2+30,top+30,(b+d)/2+3,C('#2a2a2e'),{top:null});sign(NEON.H(pick(SHOPNAMES),'#ff4d9a','#15151c'),(a+cc)/2,top+15,(b+d)/2+3,0,1,58,15)}}
    shopSigns(X0,Z0,X1,Z1)},
  park(c,X0,Z0,X1,Z1){c.sol=[];B.grass.box(X0,3,Z0,X1,3.4,Z1,C('#ffffff'),{sides:false});
    const cx=(X0+X1)/2,cz=(Z0+Z1)/2;B.plain.box(cx-9,3.4,Z0,cx+9,3.6,Z1,C('#d9c7a0'),{sides:false});B.plain.box(X0,3.4,cz-9,X1,3.6,cz+9,C('#d9c7a0'),{sides:false});
    B.plain.geo(new THREE.CylinderGeometry(26,28,4,24),new THREE.Matrix4().makeTranslation(cx,5.4,cz),C('#d7d2c8'));
    B.plain.geo(new THREE.CylinderGeometry(22,22,1,24),new THREE.Matrix4().makeTranslation(cx,7,cz),C('#3aa6c9'));
    B.plain.geo(new THREE.CylinderGeometry(3,4,14,10),new THREE.Matrix4().makeTranslation(cx,12,cz),C('#d7d2c8'));
    c.sol.push([cx-c.x0-28,cz-c.y0-28,cx-c.x0+28,cz-c.y0+28]);
    for(let k=0;k<12;k++){const x=rr(X0+15,X1-15),z=rr(Z0+15,Z1-15);if(Math.abs(x-cx)<38&&Math.abs(z-cz)<38||Math.abs(x-cx)<14||Math.abs(z-cz)<14)continue;palms.push({x,y:z,s:rr(.8,1.25)})}
    for(let k=0;k<4;k++){const[nx,nz]=SIDES[k];const bx=cx+nx*48,bz=cz+nz*48;B.plain.box(bx-(nz?10:2),3.4,bz-(nx?10:2),bx+(nz?10:2),7,bz+(nx?10:2),C('#7a5232'))}},
  lot(c,X0,Z0,X1,Z1,building_=true){c.sol=[];B.plain.box(X0,3,Z0,X1,3.15,Z1,C('#3b3c40'),{sides:false});
    for(let k=0;k<6;k++){const x=X0+30+k*36;B.plain.box(x,3.15,Z0+10,x+1.6,3.25,Z0+60,C('#e8e8e8'),{sides:false});B.plain.box(x,3.15,Z1-60,x+1.6,3.25,Z1-10,C('#e8e8e8'),{sides:false});
      if(k<5){c.parking.push({x:x+18,y:Z0+36,a:PI/2},{x:x+18,y:Z1-36,a:-PI/2})}}
    if(building_){const h=26;building(X1-60,(Z0+Z1)/2-25,X1-10,(Z0+Z1)/2+25,h,pick(PASTEL),'res',{noShop:true});c.sol.push([X1-60-c.x0,(Z0+Z1)/2-25-c.y0,X1-10-c.x0,(Z0+Z1)/2+25-c.y0]);
      sign(NEON.H('PARKING','#35f2ff','#15151c'),X1-60,24,(Z0+Z1)/2,-1,0,40,10)}},
  hospital(c,X0,Z0,X1,Z1){const top=building(X0,Z0,X1,Z1,130,'#f2f4f6','glass',{shopCol:'#e9f0f4',clean:true});
    B.plain.box(X0+40,top,Z0+40,X1-40,top+30,Z1-40,C('#f2f4f6'));
    for(const[nx,nz]of SIDES){sign(NEON.H('✚',  '#ff2b2b','#ffffff'),(X0+X1)/2+nx*((X1-X0)/2-40),top+15,(Z0+Z1)/2+nz*((Z1-Z0)/2-40),nx,nz,26,26*128/512*4)}
    sign(NEON.H('ST. MERCY HOSPITAL','#ff4d4d','#ffffff'),(X0+X1)/2,40,Z0,0,-1,120,22)},
  kane(c,X0,Z0,X1,Z1){const top=STY.tower(c,X0,Z0,X1,Z1,900,'#e8c57a');
    for(const[nx,nz]of SIDES)sign(NEON.H('KANE','#ffd36b'),(X0+X1)/2+nx*((X1-X0)/2-62),top-30,(Z0+Z1)/2+nz*((Z1-Z0)/2-62),nx,nz,90,24);
    sign(NEON.H('KANE DEVELOPMENTS','#ffd36b','#101014'),(X0+X1)/2,44,Z1+.2,0,1,120,22)},
  hotel(c,X0,Z0,X1,Z1){STY.deco(c,X0,Z0,X1,Z1,'OCEAN VIEW')},
  diner(c,X0,Z0,X1,Z1){STY.lot(c,X0,Z0,X1,Z1,false);const a=X0+90,b=Z0+20,cc=X1-10,d=Z1-130;
    B.shop.box(a,3,b,cc,30,d,C('#dfe6ea'),{tw:160,th:24,top:null});B.plain.box(a-3,30,b-3,cc+3,36,d+3,C('#13b5b1'));B.plain.box(a,8,b-.6,cc,11,d+.6,C('#e0457b'),{top:null});
    B.plain.box(a+40,36,(b+d)/2-2,a+44,70,(b+d)/2+2,C('#888'));B.plain.box(cc-44,36,(b+d)/2-2,cc-40,70,(b+d)/2+2,C('#888'));
    for(const nz of[-1,1])sign(NEON.H('STARLIGHT DINER','#ff4fa3','#111'),(a+cc)/2,64,(b+d)/2+nz*2.2,0,nz,140,34);
    c.sol.push([a-c.x0,b-c.y0,cc-c.x0,d-c.y0]);c.parking=c.parking.filter(p=>!(p.x>a-30&&p.y<d+30))},
  garage(c,X0,Z0,X1,Z1){STY.lot(c,X0,Z0,X1,Z1,false);const a=X0+110,b=Z0+10,cc=X1-5,d=Z1-10;
    building(a,b,cc,d,50,'#e7a83c','res',{noShop:true,roof:'#555'});B.plain.box(a-.5,3,(b+d)/2-30,a,40,(b+d)/2+30,C('#2c2f33'),{top:null});
    for(let y=8;y<40;y+=5)B.plain.box(a-1,y,(b+d)/2-30,a-.4,y+.8,(b+d)/2+30,C('#4a4f55'),{top:null});
    sign(NEON.H("TITO'S PAINT & SPRAY",'#4dfcff','#111'),a,64,(b+d)/2,-1,0,150,28);B.plain.box(a-1,50,(b+d)/2-76,a,78,(b+d)/2+76,C('#111'),{top:null});
    c.sol.push([a-c.x0,b-c.y0,cc-c.x0,d-c.y0]);c.parking=c.parking.filter(p=>p.x<a-25)},
  precinct(c,X0,Z0,X1,Z1){STY.lot(c,X0,Z0,X1,Z1,false);const a=X0+120,b=Z0+5,cc=X1-2,d=Z1-5;
    building(a,b,cc,d,90,'#dfe4ea','glass',{shopCol:'#dfe8f2'});B.plain.box(a-1,30,b,a,36,d,C('#1e4fd6'),{top:null});
    sign(NEON.H('POLICE','#5aa0ff','#0b1430'),a,52,(b+d)/2,-1,0,90,22);c.sol.push([a-c.x0,b-c.y0,cc-c.x0,d-c.y0]);c.parking=c.parking.filter(p=>p.x<a-25)},
  club(c,X0,Z0,X1,Z1){STY.lot(c,X0,Z0,X1,Z1,false);const a=X0+8,b=Z0+8,cc=X1-8,d=Z0+150;
    building(a,b,cc,d,58,'#2a1430','res',{noShop:true,roof:'#1a0f1f',clean:true});c.sol.push([a-c.x0,b-c.y0,cc-c.x0,d-c.y0]);
    const mx=(a+cc)/2;B.plain.box(mx-16,3,d,mx+16,34,d+.6,C('#0c0610'),{top:null});
    B.glow.box(mx-18,34,d,mx+18,36,d+1.2,new THREE.Color(4,.4,3));B.glow.box(mx-18,3,d,mx-16,36,d+1.2,new THREE.Color(4,.4,3));B.glow.box(mx+16,3,d,mx+18,36,d+1.2,new THREE.Color(4,.4,3));
    B.plain.box(mx-40,36,d,mx+40,38,d+22,C('#ff3df2'));
    sign(NEON.H('VELVET ROOM','#ff3df2','#12060f'),mx,58,d+.2,0,1,190,46);
    sign(NEON.H('LIVE SHOWS · OPEN LATE','#35f2ff'),mx+75,22,d+.2,0,1,90,20);sign(NEON.H('COCKTAILS','#ffe14d'),mx-75,22,d+.2,0,1,80,20);
    for(const s of[-1,1])sign(NEON.V('CLUB',s>0?'#ff3df2':'#b66bff'),s>0?cc:a,38,(b+d)/2,s,0,16,70);
    for(let x=a;x<cc;x+=24)B.glow.box(x,61,d-.4,x+14,62.5,d+.8,x%48<24?new THREE.Color(4,.4,3):new THREE.Color(1.2,.6,4));
    c.parking=c.parking.filter(p=>p.y>d+40)},
  warehouse(c,X0,Z0,X1,Z1){c.sol=[];B.plain.box(X0,3,Z0,X1,3.15,Z1,C('#55534f'),{sides:false});
    const a=X0+20,b=Z0+120,cc=X1-10,d=Z1-10;B.plain.box(a,3,b,cc,62,d,C('#8a8f94'));B.plain.box(a-3,62,b-3,cc+3,66,d+3,C('#6c7075'));
    for(let x=a+10;x<cc;x+=14)B.plain.box(x,3,b-.7,x+1.4,62,b,C('#757a80'),{top:null});
    B.plain.box((a+cc)/2-36,3,b-1.2,(a+cc)/2+36,46,b-.7,C('#3a3d40'),{top:null});
    sign(NEON.H('KANE STORAGE','#ffd36b','#111'),(a+cc)/2,54,b-1.3,0,-1,90,16);
    c.sol.push([a-c.x0,b-c.y0,cc-c.x0,d-c.y0]);
    // fence with a gate on the north side
    const f=(x0,z0,x1,z1)=>{B.plain.box(x0,3,z0,x1,20,z1,C('#7d7f82'));c.sol.push([x0-c.x0,z0-c.y0,x1-c.x0,z1-c.y0])};
    f(X0,Z0,X0+90,Z0+2);f(X1-90,Z0,X1,Z0+2);f(X0,Z0,X0+2,Z1);f(X1-2,Z0,X1,Z1);f(X0,Z1-2,X1,Z1);
    for(const[x,z]of[[60,60],[90,85],[180,70],[205,95]]){const w=34,d2=14;B.plain.box(X0+x-w/2,3,Z0+z-d2/2,X0+x+w/2,17,Z0+z+d2/2,C(pick(['#b8432f','#2f6fb8','#d1962b','#3c8a4a'])));c.sol.push([ROAD+SW+x-w/2,ROAD+SW+z-d2/2,ROAD+SW+x+w/2,ROAD+SW+z+d2/2])}}};

for(let i=0;i<N;i++)for(let j=0;j<N;j++){const c=cells[i][j],X0=c.x0+ROAD+SW,Z0=c.y0+ROAD+SW,X1=c.x0+CELL-SW,Z1=c.y0+CELL-SW;
  B.walk.box(c.x0+ROAD,0,c.y0+ROAD,c.x0+CELL,3,c.y0+CELL,C('#ffffff'),{});
  c.sol=[[ROAD+SW,ROAD+SW,CELL-SW,CELL-SW]];
  STY[c.type](c,X0,Z0,X1,Z1);sidewalkProps(c)}

// ---------- roads ----------
const asphaltTex=ctex(512,512,g=>{noiseFill(g,512,512,'#3a3b40',.1,22000,2);for(let k=0;k<14;k++){g.fillStyle=`rgba(0,0,0,${rnd(.05,.14)})`;g.beginPath();g.ellipse(rnd(0,512),rnd(0,512),rnd(20,80),rnd(10,40),rnd(0,3),0,7);g.fill()}});
asphaltTex.repeat.set(WORLD/160,WORLD/160);
{const m=new THREE.Mesh(new THREE.PlaneGeometry(WORLD,WORLD),new THREE.MeshStandardMaterial({map:asphaltTex,roughness:.88,color:C('#ffffff')}));m.rotation.x=-PI/2;m.position.set(WORLD/2,.02,WORLD/2);m.receiveShadow=true;scene.add(m)}
{const Y=.1,yl=C('#f2b53a'),wh=C('#e9e9e9');
  for(let k=0;k<=N;k++)for(let s=0;s<N;s++){const a=s*CELL+ROAD,b=(s+1)*CELL,L=k*CELL;
    for(let t=a+8;t<b-20;t+=34){B.mark.box(L+48.8,Y,t,L+51.2,Y+.05,t+18,yl,{sides:false});B.mark.box(t,Y,L+48.8,t+18,Y+.05,L+51.2,yl,{sides:false})}
    for(const e of[5,93]){B.mark.box(L+e,Y,a,L+e+2,Y+.05,b,wh,{sides:false});B.mark.box(a,Y,L+e,b,Y+.05,L+e+2,wh,{sides:false})}
    for(let q=10;q<ROAD-8;q+=11){B.mark.box(L+q,Y,a+3,L+q+6,Y+.05,a+15,wh,{sides:false});B.mark.box(a+3,Y,L+q,a+15,Y+.05,L+q+6,wh,{sides:false});
      B.mark.box(L+q,Y,b-15,L+q+6,Y+.05,b-3,wh,{sides:false});B.mark.box(b-15,Y,L+q,b-3,Y+.05,L+q+6,wh,{sides:false})}}}

// ---------- beach, docks ----------
const sandTex=ctex(256,256,g=>noiseFill(g,256,256,'#e3c99a',.12,9000,2));sandTex.repeat.set(60,60);
{const m=new THREE.Mesh(new THREE.PlaneGeometry(WORLD+BEACH*2,WORLD+BEACH*2),new THREE.MeshStandardMaterial({map:sandTex,roughness:.95}));m.rotation.x=-PI/2;m.position.set(WORLD/2,-.3,WORLD/2);m.receiveShadow=true;scene.add(m);
 const sk=new THREE.Mesh(new THREE.BoxGeometry(WORLD+BEACH*2,6,WORLD+BEACH*2),new THREE.MeshStandardMaterial({color:C('#c9ad80'),roughness:1}));sk.position.set(WORLD/2,-3.4,WORLD/2);scene.add(sk)}
for(let t=-BEACH+60;t<WORLD+BEACH-40;t+=rr(70,120)){for(const[x,y]of[[t,-BEACH+110],[t,WORLD+BEACH-110],[-BEACH+110,t],[WORLD+BEACH-110,t]]){if(onPier(x,y)||x>780&&x<1500&&y>WORLD)continue;palms.push({x:x+rr(-20,20),y:y+rr(-20,20),s:rr(.9,1.3)})}
  for(const[x,y]of[[t+30,-BEACH+180],[t+30,WORLD+BEACH-180],[-BEACH+180,t+30],[WORLD+BEACH-180,t+30]])if(R()<.45&&!(x>780&&x<1500&&y>WORLD))umbrellas.push({x,y,c:pick(['#ff4d6d','#ffd23f','#3ec1d3','#ff8c42','#7bd389','#ffffff'])})}
{// pier + shipping containers
  const wood=C('#7b5a3c');B.plain.box(PIER[0],1,PIER[1],PIER[2],5,PIER[3],wood);for(let x=PIER[0];x<=PIER[2];x+=35)for(let y=PIER[1]+60;y<=PIER[3];y+=60)B.plain.box(x-2,-30,y-2,x+2,1,y+2,C('#4b3a2a'));
  const cols=['#b8432f','#2f6fb8','#d1962b','#3c8a4a','#7a3fa0','#c0c0c0'];
  for(let k=0;k<7;k++){const x=800+(k%4)*80+(k>3?40:0),y=WORLD+40+(k>3?70:0),w=60,d=26;for(let s=0;s<1+((k*7)%3);s++)B.plain.box(x,s*26,y,x+w,s*26+26,y+d,C(cols[(k+s)%cols.length]));GSOL.push([x,y,x+w,y+d])}
  sign(NEON.H('PORT VICE','#35f2ff','#111'),955,40,PIER[1]-2,0,-1,70,16);B.plain.box(920,5,PIER[1]-4,990,46,PIER[1]-2,C('#222'))}
// ---------- Velvet Room interior (a separate room off the map) ----------
const CLUBROOM=(()=>{const[x0,z0,x1,z1]=ROOM,R=B.room,G=B.glow,H=66,wall=C('#2a1432');
  R.box(x0,-2,z0,x1,0,z1,C('#160c1c'));const t=6;
  for(const r of[[x0-t,z0-t,x1+t,z0],[x0-t,z1,x1+t,z1+t],[x0-t,z0,x0,z1],[x1,z0,x1+t,z1]]){R.box(r[0],0,r[1],r[2],H,r[3],wall);GSOL.push(r)}
  R.box(x0,H,z0,x1,H+2,z1,C('#120a16'));R.quad([x0,H,z0],[x1,H,z0],[x1,H,z1],[x0,H,z1],[0,-1,0],C('#1c0f22'),[0,0,1,0,1,1,0,1]);
  for(let x=x0+20;x<x1;x+=40)R.box(x,0,z0+.1,x+2,H,z0+1,C('#3a1d44'),{top:null});
  // stage + runway
  const sx0=x0+110,sx1=x1-110,sz0=z0+16,sz1=z0+92,rx=(x0+x1)/2;
  R.box(sx0,0,sz0,sx1,5,sz1,C('#3b1f48'),{topCol:C('#1b1020')});R.box(rx-26,0,sz1,rx+26,5,sz1+70,C('#3b1f48'),{topCol:C('#1b1020')});
  GSOL.push([sx0,sz0,sx1,sz1],[rx-26,sz1,rx+26,sz1+70]);
  G.box(sx0,4.2,sz1,rx-26,5.2,sz1+.8,new THREE.Color(4,.3,2.6));G.box(rx+26,4.2,sz1,sx1,5.2,sz1+.8,new THREE.Color(4,.3,2.6));
  G.box(rx-26.8,4.2,sz1,rx-26,5.2,sz1+70,new THREE.Color(4,.3,2.6));G.box(rx+26,4.2,sz1,rx+26.8,5.2,sz1+70,new THREE.Color(4,.3,2.6));G.box(rx-26,4.2,sz1+70,rx+26,5.2,sz1+70.8,new THREE.Color(4,.3,2.6));
  const poles=[[sx0+50,z0+56],[rx,sz1+52],[sx1-50,z0+56]];
  for(const[px,pz]of poles){R.geo(new THREE.CylinderGeometry(1.1,1.1,H-5,10),new THREE.Matrix4().makeTranslation(px,5+(H-5)/2,pz),C('#e8e8f0'));R.geo(new THREE.CylinderGeometry(8,8,1,20),new THREE.Matrix4().makeTranslation(px,5.6,pz),C('#d8d8e0'))}
  // bar on the west wall
  const bx0=x0+32,bx1=x0+52,bz0=z0+120,bz1=z1-24;R.box(bx0,0,bz0,bx1,16,bz1,C('#4a2614'),{topCol:C('#8a5a32')});GSOL.push([bx0,bz0,bx1,bz1]);
  G.box(bx1,13,bz0,bx1+.6,14,bz1,new THREE.Color(.4,1.6,4));
  R.box(x0,24,bz0,x0+8,26,bz1,C('#5a3a22'));R.box(x0,36,bz0,x0+8,38,bz1,C('#5a3a22'));
  for(let z=bz0+4;z<bz1-4;z+=6)for(const y of[26,38]){const k=(z*7+y)%5;G.box(x0+2,y,z,x0+5,y+6+(k%2)*2,z+3,[new THREE.Color(.2,1.4,.4),new THREE.Color(1.6,1,.2),new THREE.Color(.3,.6,2),new THREE.Color(1.8,.3,.3),new THREE.Color(1.4,1.4,1.4)][k])}
  const stools=[];for(let z=bz0+18;z<bz1-8;z+=30){R.geo(new THREE.CylinderGeometry(5,5,1.5,14),new THREE.Matrix4().makeTranslation(bx1+12,11.5,z),C('#c0264f'));R.geo(new THREE.CylinderGeometry(.8,.8,11,6),new THREE.Matrix4().makeTranslation(bx1+12,5.5,z),C('#ccc'));stools.push([bx1+12,z,PI])}
  // velvet booths on the east wall
  const seats=[];for(let z=z0+120;z<z1-50;z+=70){R.box(x1-44,0,z,x1-4,9,z+50,C('#7a1030'));R.box(x1-12,9,z,x1-4,26,z+50,C('#7a1030'));GSOL.push([x1-44,z,x1-4,z+50]);
    R.geo(new THREE.CylinderGeometry(10,10,1.2,18),new THREE.Matrix4().makeTranslation(x1-62,10,z+25),C('#2a2a2a'));R.geo(new THREE.CylinderGeometry(1.2,1.2,10,6),new THREE.Matrix4().makeTranslation(x1-62,5,z+25),C('#999'));GSOL.push([x1-72,z+15,x1-52,z+35]);
    seats.push([x1-30,z+14,PI],[x1-30,z+36,PI])}
  // neon on the walls
  sign(NEON.H('VELVET ROOM','#ff3df2'),rx,48,z0+.5,0,1,170,40);sign(NEON.H('BAR','#35f2ff'),x0+.5,50,(bz0+bz1)/2,1,0,60,20);sign(NEON.H('♥','#ff4d9a'),x1-.5,46,z0+150,-1,0,40,40);sign(NEON.H('EXIT','#7dff6b','#0b1a0b'),rx,40,z1-.5,0,-1,36,10);
  for(let x=x0;x<x1;x+=20){G.box(x,H-6,z0,x+12,H-5,z0+1,x%40<20?new THREE.Color(4,.3,2.6):new THREE.Color(1,.5,4));G.box(x,H-6,z1-1,x+12,H-5,z1,x%40<20?new THREE.Color(4,.3,2.6):new THREE.Color(1,.5,4))}
  for(let z=z0;z<z1;z+=20){G.box(x0,H-6,z,x0+1,H-5,z+12,new THREE.Color(1,.5,4));G.box(x1-1,H-6,z,x1,H-5,z+12,new THREE.Color(4,.3,2.6))}
  G.box(rx-12,0,z1-2,rx+12,30,z1-1.2,new THREE.Color(.3,1.2,.3));
  return{poles,stools,seats,door:{x:rx,y:z1-16},spawn:{x:rx,y:z1-60},bar:{x:x0+18,y:(bz0+bz1)/2},stageZ:sz1}})();
for(const k in B)if(k!=='neon'&&k!=='mark'&&k!=='glow'&&k!=='room')B[k].mesh({res:matRes,glass:matGlass,shop:matShop,plain:matPlain,walk:matWalk,grass:matGrass}[k],k!=='walk'&&k!=='grass');
B.room.mesh(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.35,metalness:.25}),false).receiveShadow=false;
B.glow.mesh(new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}),false).receiveShadow=false;
B.mark.mesh(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.7,polygonOffset:true,polygonOffsetFactor:-2}),false).receiveShadow=true;
{const m=B.neon.mesh(new THREE.MeshBasicMaterial({map:NEON.tex,transparent:true,depthWrite:false,toneMapped:false,color:new THREE.Color(1.7,1.7,1.7),polygonOffset:true,polygonOffsetFactor:-4}),false);m.receiveShadow=false;m.renderOrder=2}

// ---------- instanced props (chunked so the camera can cull them) ----------
function instanced(geo,mat,items,place,shadow,colorOf){const CH=1200,chunks={};for(const it of items){const k=Math.floor(it.x/CH)+','+Math.floor(it.y/CH);(chunks[k]=chunks[k]||[]).push(it)}
  geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(),CH*.75+120);const o=new THREE.Object3D(),out=[];
  for(const k in chunks){const L=chunks[k],[cx,cy]=k.split(',').map(v=>(+v+.5)*CH);const m=new THREE.InstancedMesh(geo,mat,L.length);m.position.set(cx,0,cy);
    L.forEach((it,i)=>{o.position.set(it.x-cx,groundY(it.x,it.y),it.y-cy);o.rotation.set(0,0,0);o.scale.setScalar(1);place(o,it);o.updateMatrix();m.setMatrixAt(i,o.matrix);if(colorOf)m.setColorAt(i,colorOf(it))});
    m.castShadow=!!shadow;m.receiveShadow=true;scene.add(m);out.push(m)}return out}
{const pg=slotGeo('palm',[C('#7a5a3e'),C('#3f8a2e'),C('#5a3e1e')]);
 instanced(pg,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8,side:THREE.DoubleSide}),palms,(o,it)=>{o.rotation.y=it.x*7.13%TAU;o.scale.setScalar(it.s)},true);
 const lm=slotGeo('lamp',null,s=>s===0?0:-1),lb=slotGeo('lamp',null,s=>s===1?0:-1),pl=(o,it)=>{o.rotation.y=-it.a};
 instanced(lm,new THREE.MeshStandardMaterial({color:C('#2b2d31'),roughness:.45,metalness:.7}),lamps,pl,false);
 instanced(lb,new THREE.MeshBasicMaterial({color:new THREE.Color(4,3.1,2),toneMapped:false}),lamps,pl,false);
 const pool=new THREE.PlaneGeometry(1,1);pool.rotateX(-PI/2);
 instanced(pool,new THREE.MeshBasicMaterial({map:glowTex,color:C('#ffb867'),transparent:true,opacity:.42,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}),lamps,(o,it)=>{o.position.x+=Math.cos(it.a)*12;o.position.z+=Math.sin(it.a)*12;o.position.y+=.35;o.scale.set(70,1,70)},false);
 const ug=new THREE.ConeGeometry(16,6,10);ug.translate(0,22,0);const pole=new THREE.CylinderGeometry(.5,.5,22,5);pole.translate(0,11,0);
 instanced(ug,new THREE.MeshStandardMaterial({roughness:.7}),umbrellas,()=>{},true,it=>C(it.c));
 instanced(pole,new THREE.MeshStandardMaterial({color:C('#ddd')}),umbrellas,()=>{},false)}

// ---------- story locations ----------
const LOC={
  hospital:{x:6*CELL+200,y:6*CELL+110},
  diner:{x:3*CELL+175,y:8*CELL+210},dinerDoor:{x:3*CELL+202,y:8*CELL+180},
  garage:{x:9*CELL+175,y:3*CELL+250},garageNPC:{x:9*CELL+222,y:3*CELL+200},
  precinct:{x:8*CELL+180,y:7*CELL+250},
  warehouse:{x:1*CELL+250,y:2*CELL+200},warehouseGate:{x:1*CELL+250,y:2*CELL+110},
  hotel:{x:11*CELL+392,y:4*CELL+250},
  docks:{x:955,y:WORLD+BEACH+120},
  club:{x:5*CELL+250,y:9*CELL+282},
  kane:{x:6*CELL+250,y:5*CELL+392},kaneRoad:{x:6*CELL+60,y:6*CELL+40}};
