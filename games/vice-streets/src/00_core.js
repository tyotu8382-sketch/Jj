'use strict';
// ================= CORE: renderer, post FX, sky, ocean, models, input =================
if(!window.THREE){document.getElementById('err').hidden=false;throw new Error('three.js missing')}
const GL=document.getElementById('gl'),HC=document.getElementById('hud'),X=HC.getContext('2d');
const startEl=document.getElementById('start'),playBtn=document.getElementById('play'),subEl=document.getElementById('sub'),contBtn=document.getElementById('cont');
const PI=Math.PI,TAU=PI*2;
const rnd=(a,b)=>a+Math.random()*(b-a),ang=a=>Math.atan2(Math.sin(a),Math.cos(a)),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t;
const C=h=>new THREE.Color(h).convertSRGBToLinear();
// seeded RNG: the city is the same every visit, so story places never move
let seed=20261203;const R=()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const rr=(a,b)=>a+R()*(b-a),pick=a=>a[(R()*a.length)|0],mpick=a=>a[(Math.random()*a.length)|0];

const renderer=new THREE.WebGLRenderer({canvas:GL,antialias:true,powerPreference:'high-performance'});
renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const MAXANI=renderer.capabilities.getMaxAnisotropy();
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(60,1,1.5,9000);
let composer=null,bloom=null,quality=2;
function makeComposer(){
  if(!(THREE.EffectComposer&&THREE.UnrealBloomPass&&THREE.GammaCorrectionShader&&THREE.RenderPass))return;
  try{
    const opts={format:THREE.RGBAFormat,type:THREE.HalfFloatType};
    const rt=renderer.capabilities.isWebGL2&&THREE.WebGLMultisampleRenderTarget?new THREE.WebGLMultisampleRenderTarget(16,16,opts):new THREE.WebGLRenderTarget(16,16,opts);
    composer=new THREE.EffectComposer(renderer,rt);
    composer.addPass(new THREE.RenderPass(scene,camera));
    bloom=new THREE.UnrealBloomPass(new THREE.Vector2(256,256),.62,.6,.8);composer.addPass(bloom);
    composer.addPass(new THREE.ShaderPass(THREE.GammaCorrectionShader));
  }catch(e){console.warn('bloom off',e);composer=null}
}
makeComposer();
let W=1,H=1,DPR=1,dprCap=1.5;
function rs(){DPR=Math.min(dprCap,devicePixelRatio||1);W=innerWidth;H=innerHeight;renderer.setPixelRatio(DPR);renderer.setSize(W,H,false);
  if(composer){composer.setPixelRatio?composer.setPixelRatio(DPR):0;composer.setSize(W,H)}
  camera.aspect=W/H;camera.updateProjectionMatrix();HC.width=W*DPR;HC.height=H*DPR}
rs();addEventListener('resize',rs);

// ---------- world constants ----------
const CELL=400,ROAD=100,SW=20,N=12,WORLD=N*CELL+ROAD,BEACH=260;

// ---------- sky ----------
const SUN_DIR=new THREE.Vector3(-0.55,0.075,-0.83).normalize();
const SKY_GLSL=`
uniform vec3 sunDir;
vec3 skyCol(vec3 d){
  float h=d.y;
  vec3 zen=vec3(.018,.02,.075),mid=vec3(.16,.07,.22),hor=vec3(1.,.36,.16),low=vec3(.5,.16,.2);
  vec3 c=h>0.?mix(hor,mid,smoothstep(0.,.22,h)):mix(hor,low,smoothstep(0.,-.12,h));
  c=h>.22?mix(mid,zen,smoothstep(.22,.75,h)):c;
  float s=max(dot(d,sunDir),0.);
  c+=vec3(1.,.5,.2)*pow(s,8.)*.9+vec3(1.,.75,.45)*pow(s,90.)*2.+vec3(1.,.9,.7)*smoothstep(.9993,.9997,s)*14.;
  float hz=exp(-abs(h)*14.);c+=vec3(.9,.35,.25)*hz*.25*(.6+.4*s);
  return c;
}`;
const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:{sunDir:{value:SUN_DIR},time:{value:0}},
  vertexShader:`varying vec3 vD;void main(){vD=normalize(position);vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_Position.z=gl_Position.w*.99999;}`,
  fragmentShader:SKY_GLSL+`uniform float time;varying vec3 vD;
  float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  void main(){vec3 d=normalize(vD);vec3 c=skyCol(d);
    vec3 q=floor(d*420.);float st=step(.9985,hash(q))*smoothstep(.25,.6,d.y)*(.6+.4*sin(time*2.+hash(q+3.)*40.));c+=st*1.4;
    float cl=sin(d.x*9.+d.z*3.)*sin(d.z*7.-d.x*2.+1.)*.5+.5;cl*=smoothstep(.03,.12,d.y)*smoothstep(.35,.14,d.y);
    c=mix(c,vec3(.95,.42,.35)*(.5+.6*max(dot(d,sunDir),0.)),cl*.35);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`});
const sky=new THREE.Mesh(new THREE.SphereGeometry(5000,32,16),skyMat);sky.frustumCulled=false;sky.renderOrder=-10;scene.add(sky);
const FOGC=C('#b9677a');scene.fog=new THREE.Fog(FOGC,700,3600);
// environment map from the sky, for car paint and glass reflections
{const es=new THREE.Scene();es.add(new THREE.Mesh(new THREE.SphereGeometry(100,32,16),skyMat.clone()));
 const g=new THREE.Mesh(new THREE.PlaneGeometry(400,400),new THREE.MeshBasicMaterial({color:C('#1a1316')}));g.rotation.x=-PI/2;g.position.y=-8;es.add(g);
 const pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromScene(es,0.02).texture;pm.dispose()}

// ---------- lights ----------
const hemi=new THREE.HemisphereLight(C('#ffcfb8'),C('#3a2a4a'),.75);scene.add(hemi);
const sun=new THREE.DirectionalLight(C('#ffb27a'),2.6);sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-700,right:700,top:700,bottom:-700,near:10,far:3400});sun.shadow.bias=-.0004;sun.shadow.normalBias=.6;
scene.add(sun,sun.target);
const boomLight=new THREE.PointLight(C('#ff8a3d'),0,700,1.6);scene.add(boomLight);
const flashLight=new THREE.PointLight(C('#ffcf7a'),0,160,2);scene.add(flashLight);

// ---------- ocean ----------
const waterMat=new THREE.ShaderMaterial({uniforms:{sunDir:{value:SUN_DIR},time:{value:0},fogC:{value:FOGC},island:{value:new THREE.Vector3(WORLD/2,WORLD/2,WORLD/2+BEACH)}},
  vertexShader:`varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:SKY_GLSL+`uniform float time;uniform vec3 fogC,island;varying vec3 vW;
  float hsh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+1.),f.x),f.y);}
  void main(){
    vec2 p=vW.xz;float t=time;
    vec2 g=vec2(0.);
    g+=vec2(cos(p.x*.011+t*.9),cos(p.y*.013+t*.7))*.35;
    g+=vec2(cos(p.x*.031-p.y*.02+t*1.7),cos(p.y*.027+p.x*.015+t*1.4))*.18;
    g+=(vec2(ns(p*.06+t*.3),ns(p*.06-t*.25+9.))-.5)*.5;
    vec3 n=normalize(vec3(-g.x*.25,1.,-g.y*.25));
    vec3 v=normalize(vW-cameraPosition);vec3 r=reflect(v,n);r.y=abs(r.y);
    float fr=.04+.96*pow(1.-max(dot(-v,n),0.),5.);
    vec3 deep=vec3(.005,.05,.08),sh=vec3(.02,.25,.28);
    float de=max(abs(vW.x-island.x),abs(vW.z-island.y))-island.z;
    vec3 base=mix(sh,deep,smoothstep(0.,260.,de));
    vec3 c=mix(base,skyCol(r),fr);
    float sp=pow(max(dot(r,sunDir),0.),220.);c+=vec3(1.,.7,.45)*sp*6.;
    float foam=smoothstep(26.,0.,de+ns(p*.08+t)*14.-6.+sin(t*1.3+p.x*.02+p.y*.02)*5.);c=mix(c,vec3(.95,.9,.85),foam*.85);
    float d=length(vW-cameraPosition);c=mix(c,fogC,smoothstep(700.,3600.,d)*.92);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <encodings_fragment>
  }`});
const ocean=new THREE.Mesh(new THREE.PlaneGeometry(24000,24000,1,1),waterMat);ocean.rotation.x=-PI/2;ocean.position.set(WORLD/2,-1.2,WORLD/2);scene.add(ocean);

// ---------- canvas textures ----------
function ctex(w,h,draw,srgb=true,rep=true){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');draw(g,w,h);
  const t=new THREE.CanvasTexture(c);if(srgb)t.encoding=THREE.sRGBEncoding;if(rep)t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=MAXANI;return t}
function noiseFill(g,w,h,base,amt,n=6000,sz=2){g.fillStyle=base;g.fillRect(0,0,w,h);for(let i=0;i<n;i++){const v=Math.random();g.fillStyle=`rgba(${v<.5?0:255},${v<.5?0:255},${v<.5?0:255},${Math.random()*amt})`;g.fillRect(Math.random()*w,Math.random()*h,sz,sz)}}
const glowTex=ctex(128,128,(g,w)=>{const r=g.createRadialGradient(64,64,0,64,64,64);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.35,'rgba(255,255,255,.45)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,128,128)},false,false);

// ---------- Blender models ----------
function b64(s,T){const bin=atob(s),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return new T(u.buffer)}
const MODELS={};
function model(name){if(MODELS[name])return MODELS[name];const m=window.MODEL_DATA[name];
  const p=b64(m.p,Int16Array),n=b64(m.n,Int8Array),idx=b64(m.i,Uint16Array);
  const pos=new Float32Array(p.length),nr=new Float32Array(n.length);for(let i=0;i<p.length;i++)pos[i]=p[i]*m.s;for(let i=0;i<n.length;i++)nr[i]=n[i]/127;
  const slot=new Uint8Array(pos.length/3);for(const[s,st,c]of m.g)for(let k=st;k<st+c;k++)slot[idx[k]]=s;
  return MODELS[name]={pos,nr,idx,slot,groups:m.g,nv:pos.length/3}}
// geometry with per-vertex colors from a slot->color table; slots mapped to render groups
function slotGeo(name,colors,groupOf=null,xf=null){const m=model(name);const g=new THREE.BufferGeometry();
  let pos=m.pos,nr=m.nr;if(xf){pos=pos.slice();nr=nr.slice();const v=new THREE.Vector3();const nm=new THREE.Matrix3().getNormalMatrix(xf);
    for(let i=0;i<m.nv;i++){v.fromArray(pos,i*3).applyMatrix4(xf).toArray(pos,i*3);v.fromArray(nr,i*3).applyMatrix3(nm).normalize().toArray(nr,i*3)}}
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('normal',new THREE.BufferAttribute(nr,3));
  if(colors){const c=new Float32Array(m.nv*3);for(let i=0;i<m.nv;i++){const k=colors[m.slot[i]]||colors[0];c[i*3]=k.r;c[i*3+1]=k.g;c[i*3+2]=k.b}g.setAttribute('color',new THREE.BufferAttribute(c,3))}
  if(groupOf){// reorder indices so each render group is contiguous
    const buckets={};for(const[s,st,cnt]of m.groups){const gi=groupOf(s);if(gi<0)continue;(buckets[gi]=buckets[gi]||[]).push([st,cnt])}
    const out=[];for(const gi of Object.keys(buckets).map(Number).sort((a,b)=>a-b)){const s0=out.length;for(const[st,cnt]of buckets[gi])for(let k=st;k<st+cnt;k++)out.push(m.idx[k]);g.addGroup(s0,out.length-s0,gi)}
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(out),1));
  }else g.setIndex(new THREE.BufferAttribute(m.idx,1));
  g.computeBoundingSphere();return g}

// ---------- input ----------
const keys={};let mdown=false,locked=false,lockFailed=false,running=false,paused=false,started=false;
const pressed=new Set();
addEventListener('keydown',e=>{if(!running)return;if(!keys[e.code])pressed.add(e.code);keys[e.code]=1;
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(e.code))e.preventDefault()});
addEventListener('keyup',e=>keys[e.code]=0);
addEventListener('blur',()=>{for(const k in keys)keys[k]=0;mdown=false});
GL.addEventListener('mousedown',e=>{if(!running||paused)return;if(e.button===0)mdown=true;if(!locked&&!lockFailed)lock()});
addEventListener('mouseup',()=>mdown=false);
GL.addEventListener('contextmenu',e=>e.preventDefault());
let camYaw=0,camPitch=.3,lastLook=-999;
addEventListener('mousemove',e=>{if(!running||paused)return;
  if(locked||(lockFailed&&e.buttons)){camYaw+=e.movementX*.0026;camPitch=clamp(camPitch+e.movementY*.0018,-.1,.95);lastLook=frame}});
function lock(){try{const r=GL.requestPointerLock();if(r&&r.catch)r.catch(()=>{lockFailed=true})}catch(err){lockFailed=true}}
document.addEventListener('pointerlockerror',()=>{lockFailed=true});
let wasLocked=false;
document.addEventListener('pointerlockchange',()=>{locked=document.pointerLockElement===GL;if(locked){wasLocked=true;return}
  if(wasLocked&&running&&!P.dead)pause()});
function pause(){paused=true;subEl.textContent='PAUSED';playBtn.textContent='RESUME';contBtn.hidden=true;startEl.hidden=false;AUD.duck(true)}
let frame=0;
