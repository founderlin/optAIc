import {camcount,lenscount} from './stats.js';
const PI=Math.PI,rad=PI/180, tau=PI*2, sin=Math.sin,cos=Math.cos;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const rand=i=>(sin(i*127.13+9)*41761.413%1+1)%1;
const ease=t=>{t=clamp(t);return t*t*(3-2*t)};
const diff=(a,b)=>(a-b+900)%360-180;
const polar=(a,r)=>[500+cos(a*rad)*r,500+sin(a*rad)*r];
const ledGlyphs=[
 [14,17,17,17,17,17,14],[4,12,4,4,4,4,14],[14,17,1,2,4,8,31],
 [30,1,1,14,1,1,30],[2,6,10,18,31,2,2],[31,16,16,30,1,1,30],
 [14,16,16,30,17,17,14],[31,1,2,4,8,8,8],[14,17,17,14,17,17,14],[14,17,17,15,1,1,14]
];
const bright='#f8f8fa',grey='#bdbfc6',orange='#ff7112',warm='#ff8c32';
const sectors=['相机','分辨率','镜头','光圈','视野','采样'];
const legends=[ [113,119,197,147,237,147,291,196],[875,91,873,119,826,119,763,176],[986,221,989,249,930,249,899,286],[896,902,947,931,883,931,828,866],[118,900,72,929,154,929,215,869],[20,500,58,500,84,500,112,500] ];
const turn=wd=>-41+Math.log(wd/378)*125;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const dpr=()=>Math.min(3,Math.max(1.4,devicePixelRatio||1));
function surface(el,w=1000,h=w){
 const W=Math.max(1,Math.round(el.clientWidth*dpr())),H=Math.max(1,Math.round(el.clientHeight*dpr()));
 if(el.width!==W || el.height!==H){el.width=W;el.height=H}
 const c=el.getContext('2d');
 c.setTransform(W/w,0,0,H/h,0,0);c.clearRect(0,0,w,h);
 return c;
}
function stroke(c,color,alpha,width){
 c.strokeStyle=color;c.globalAlpha=clamp(alpha);c.lineWidth=width;c.stroke();
}
function line(c,a,b,col=grey,alpha=1,w=1){c.beginPath();c.moveTo(...a);c.lineTo(...b);stroke(c,col,alpha,w)}
function curve(c,p,col,alpha,w){
 c.beginPath();c.moveTo(...p[0]);c.bezierCurveTo(...p[1],...p[2],...p[3]);stroke(c,col,alpha,w);
}
function dot(c,[x,y],r,col=bright,alpha=1){
 c.fillStyle=col;c.globalAlpha=clamp(alpha);c.beginPath();c.arc(x,y,r,0,tau);c.fill();
}
function arc(c,r,a,b,col,alpha,w){c.beginPath();c.arc(500,500,r,a*rad,b*rad);stroke(c,col,alpha,w)}
function glow(c,[x,y],r,col,alpha){
 const g=c.createRadialGradient(x,y,0,x,y,r);
 g.addColorStop(0,col);g.addColorStop(1,col+'00');dot(c,[x,y],r,g,alpha);
}
function point(p,t){const v=1-t;return [0,1].map(i=>p[0][i]*v**3+3*p[1][i]*t*v**2+3*p[2][i]*v*t*t+p[3][i]*t**3)}
function matrix(el,num){
 const s=String(num), c=surface(el,250,111);
 const cols=6*s.length-1, pitch=Math.min(15.5,250/cols);
 for(let i=0;i<s.length;i++){
   const digit=ledGlyphs[s[i]];
   for(let y=0;y<7;y++)for(let x=0;x<5;x++){
     if(digit?.[y] & (16>>x))dot(c,[125+(i*6+x-(cols-1)*.5)*pitch,55.5+(y-3)*pitch],pitch*.349,'#fff');
   }
 }
}
function threads(el){
 const w=el.clientWidth,h=el.clientHeight,c=surface(el,w,h);
 for(let k=0;k<6;k++){
   const right=k>2,s=right?1:-1,row=k%3,edge=right?w:0;
   const y=h*(.06+row*.44),end=[w*.5+s*h*(row===1?.37:.26),h*(.237+row*.26)];
   for(let j=0;j<21;j++){
     const rnd=rand(35*k+j),a=(j-10)*h*.005,d=(row===0?1:row===1?.25:-1);
     const p=[[edge,y+a*.6],[edge-s*w*.15,y+h*.32*d+a],[end[0]+s*w*.24,end[1]-h*.16*d-a*1.6],end];
     curve(c,p,'#cbccd3',.015+rnd*.046,.45+rnd*.3);
     if(j%3===2)dot(c,point(p,rand(j+22*k)),.5+rand(7*k+j)*.6,bright,rnd*.6);
   }
 }
}
function ring(c,s,r,hover,phase,expand){
 const R=359+expand*39, step=(484-R)/8;
 const ca=-130+clamp((s.diag-17.5)*2.3,-11,28),la=clamp((s.lensF-25)*.84,-18,18)-4;
 const aims=[ca,-60,la,60,clamp(123-(r.w/r.targetW-1)*44,102,141),clamp(176+(r.q/r.qLimit-1)*45,160,200)];
 const hot=[true,hover===1,true,hover===3,true,!r.sampling||hover===5];
 const time=phase>=0 && phase<1;
 const open=(1-expand),level=hover<0?1:.49;
 c.save();
 c.beginPath();c.arc(500,500,499,0,tau);c.arc(500,500,220+expand*167,0,tau,true);c.clip();
 if(open>.01){
  // Adjacent bundles cross at a common waist, keeping the core clear.
  for(let k=0;k<6;k++){
   const mid=k*60-120,h=hover===k || hover===(k+1)%6;
   const col=h?warm:bright;
   for(let j=0;j<19;j++){
    const u=j/18,a=mid-26+u*52,b=mid+60+26-u*52;
    const p=[polar(a,R),polar(mid-16+u*18,220+19*cos(4*u+k)),polar(mid+76-u*17,226+25*sin(5*u+k)),polar(b,R)];
    curve(c,p,col,(h?.73:(.185+.47*rand(3*k+j))*level)*open,.78+.92*rand(56+j));
   }
   for(let j=0;j<8;j++){
    const p=[polar(mid-18+j*3,R),polar(mid+13,315+j*11),polar(mid+96,309+j*11),polar(mid+131-j*3,R)];
    curve(c,p,grey,.15*level*open,.85);
   }
  }
  for(const [index,[a,b]] of [[0,2],[0,4],[2,4],[4,5]].entries()){
    const dx=diff(aims[b],aims[a]);
    const fade=index===3&&r.sampling&&hover!==5?.10:1;
    const col=hover===a||hover===b?warm:orange;
    for(let j=-3;j<=3;j++){
      const u=aims[a]+j*3.0,v=aims[b]-j*3.0,d=diff(v,u),rr=218+Math.abs(dx)*.86+j*6;
      const p=[polar(u,R),polar(u+.264*d,rr),polar(v-.264*d,rr),polar(v,R)];
      curve(c,p,col,(.99-.06*Math.abs(j))*fade*open*(hover<0 || hover===a || hover===b?1:.45),1.58+(j===0?.82:0));
      if(time && Math.abs(j)<=1){
        const t=(phase-.09*index-.024*j)*1.48;
        if(t>0 && t<1){const p0=point(p,t);glow(c,p0,18,orange,.8);dot(c,p0,3)}
      }
    }
  }
 }
 c.restore();
 const stepCount=[19,23,24,26,27,30,32,34,35];
 for(let k=0;k<6;k++){
   for(let i=0;i<9;i++){
     const count=stepCount[i],radius=R+i*step;
     for(let j=0;j<count;j++){
       const t=j/(count-1),a=k*60-120-27.8+t*55.6,seed=91*k+13*j+i;
       let weight=rand(seed+12);
       if(k===0)weight=(camcount[Math.round(t*67)]/448)**.4;
       if(k===2)weight=(lenscount[Math.round(t*86)]/1100)**.33;
       const delta=Math.abs(a-aims[k]);
       const cohort=hot[k] && delta<(k===4?9:11)-i*.15;
       const wave=time?Math.exp(-(((phase-i*.026-delta*.004-.16)/.15)**2)):0;
       const base=[6.8,2.5,3.8,6.3,2.8,3.51,3.04,2.1,2.15][i];
       const size=base*(.71+.55*weight+.19*wave)*(1-.26*expand);
       const shade=.32+.67*(.5+.5*cos(5.9*t+i*1.23+k*1.5))+.1*rand(seed);
       const al=cohort?.97:shade*(hover===k?1.35:hover<0?1:.68);
       const at=polar(a,radius+wave*5);
       dot(c,at,size,cohort?(i===0 || i===3?orange:'#ff811c'):bright,al*(1-.52*expand));
       if(cohort&&size>4)glow(c,at,size*2.4,orange,.25*al);
       if(size>5.3)dot(c,[at[0]-size*.19,at[1]-size*.38],size*.52,'#ffffff',.17*al);
     }
   }
 }
 if(expand<1)for(let k=0;k<6;k++){
    if(k===5)continue;
    const [,,x,y,x1,y1,x2,y2]=legends[k];
    const col=hover===k?orange:bright;
    c.beginPath();c.moveTo(x,y);c.lineTo(x1,y1);c.lineTo(x2,y2);stroke(c,col,.8*open,1.22);
    dot(c,[x2,y2],3.2,col,open);
 }
}
function clock(c,s,r,e){
 const a=turn(s.wd),rr=219+e*173;
 dot(c,[500,500],rr,'#050506');
 arc(c,rr,0,360,bright,.26,1.1);
 const h=rr-17;
 for(let j=0;j<100;j++){
   const deg=j*3.6,d=Math.abs(diff(deg,a)),big=j%5===0;
   line(c,polar(deg,h-(big?18:10)),polar(deg,h),d<16?warm:bright,(big?.96:.72)*(1-e*.6),big?2.1:1.55);
 }
 for(let i=0;i<104;i++)arc(c,rr-3,a-i-1.25,a-i+.2,orange,(1-i/105)**1.18,4.5);
 if(r.range && e===0){
   const lo=turn(r.range[0]),hi=turn(r.range[1]);
   arc(c,rr-46,lo,Math.min(lo+355,Math.max(lo+5.5,hi)),bright,.98,5.3);
 }
 const [x,y]=polar(a,rr-3);
 glow(c,[x,y],32,orange,.42);
 const g=c.createRadialGradient(x-5,y-8,2,x+1,y+1,19);
 g.addColorStop(0,'#ffc487');g.addColorStop(.42,'#ff8b2a');g.addColorStop(.83,'#fa6300');g.addColorStop(1,'#ac3900');
 dot(c,[x,y],17.6-e*8,'#571e00');dot(c,[x,y],16.4-e*8,g);
}
export function makeDial({onSector,onChange,onStart,onEnd,onInput}){
 const el=document.querySelector('#graph'),wd=document.querySelector('#wd'), labels=document.querySelector('#sectors'), led=document.querySelector('#led');
 let s,r,over=-1,start=-10000,frame=null,opened=0,from=0,to=0,switched=-5000;
 const tag=sectors.map((name,i)=>{
   const button=document.createElement('button');
   labels.appendChild(button);button.className='sector';button.textContent=name;
   button.style.left=legends[i][0]/10+'%';button.style.top=legends[i][1]/10+'%';
   button.onpointerenter=()=>highlight(i);button.onpointerleave=()=>highlight(-1);
   button.onclick=()=>{highlight(-1);onSector(i)};
   return button;
 });
 const highlight=i=>{if(over!==i){over=i;tag.forEach((b,j)=>b.classList.toggle('active',i===j));refresh()}};
 function refresh(){if(!frame)frame=requestAnimationFrame(draw)}
 function draw(now){
   frame=null;if(!s)return;
   const phase=reduced.matches?2:(now-start)/700,progress=reduced.matches?1:ease((now-switched)/370);
   opened=from+(to-from)*progress;
   const c=surface(el);
   ring(c,s,r,over,phase,opened);clock(c,s,r,opened);
   if(phase<1 || progress<1)refresh();
 }
 function loc(event){
   const box=el.getBoundingClientRect(),x=(event.clientX-box.left)*1000/box.width-500,y=(event.clientY-box.top)*1000/box.height-500;
   const a=Math.atan2(y,x)/rad,dist=Math.hypot(x,y);
   return {a,dist,sector:dist>312&&dist<495?Math.floor(((a+510)%360)/60):-1};
 }
 let drag,wasDragging=false;
 const grab=ev=>{
   if(ev.button || to || ev.target.closest('#range'))return;
   const p=loc(ev);wasDragging=false;if(p.dist>263)return;
   ev.preventDefault();ev.currentTarget.setPointerCapture(ev.pointerId);
   wasDragging=false;drag={wd:s.wd,x:ev.clientX,y:ev.clientY,angle:p.a,base:p.a,circular:p.dist>=166,active:false,input:ev.target.closest('#editWD')};
 };
 const move=ev=>{
   const p=loc(ev);
   if(!drag){
     if(to)return;
     el.style.cursor=p.sector>=0?'pointer':p.dist<260?'grab':'default';
     highlight(p.sector);return;
   }
   const dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
   if(!drag.active){
     if(Math.hypot(dx,dy)<3)return;
     drag.active=true;onStart();
   }
   drag.angle+=diff(p.a,drag.angle%360);
   const value=drag.circular?drag.wd*Math.exp((drag.angle-drag.base)/(ev.shiftKey?500:125)):drag.wd+(dx-dy)*(ev.shiftKey?.25:1);
   onChange(Math.round(value));
 };
 const release=ev=>{
   if(!drag)return;
   const {active,input}=drag;drag=null;
   if(active){wasDragging=true;onEnd()}else if(input && ev.type==='pointerup')onInput();
 };
 let scrollTimer;
 const nudge=amount=>{
   if(!scrollTimer)onStart();
   onChange(s.wd+amount);clearTimeout(scrollTimer);
   scrollTimer=setTimeout(()=>{scrollTimer=null;onEnd()},180);
 };
 for(const node of [wd,el]){
   node.onpointerdown=grab;node.onpointermove=move;node.onpointerup=node.onpointercancel=node.onlostpointercapture=release;
   node.addEventListener('wheel',e=>{
     if(to||loc(e).dist>300||e.ctrlKey)return;
     e.preventDefault();nudge(-Math.sign(e.deltaY)*(e.shiftKey?10:1));
   },{passive:false});
 }
 el.onpointerleave=()=>highlight(-1);
 el.onclick=e=>{const i=loc(e).sector;if(!to&&i>=0&&!wasDragging){highlight(-1);onSector(i)}};
 wd.onkeydown=e=>{
   if(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)){
     e.preventDefault();nudge((['ArrowUp','ArrowRight'].includes(e.key)?1:-1)*(e.shiftKey?10:1));
   }
   if(e.key==='Enter' && e.target===wd)onInput();
 };
 document.querySelector('#editWD').onclick=e=>{if(e.detail===0)onInput()};
 const resize=()=>{threads(document.querySelector('#threads'));if(s)matrix(led,s.wd);refresh()};
 new ResizeObserver(resize).observe(el);
 return {refresh,highlight,update(setup,result,space,animated=true){
   s=setup;r=result;
   if(to!==Number(space)){from=opened;to=Number(space);switched=performance.now();over=-1}
   if(animated)start=performance.now();
   wd.setAttribute('aria-valuenow',s.wd);wd.setAttribute('aria-valuetext',s.wd+' mm');
   document.querySelector('#editWD').setAttribute('aria-label','工作距离 '+s.wd+' mm，点击输入');
   wd.setAttribute('aria-valuemin',Math.floor(s.lensF)+1);
   tag[2].classList.toggle('risk',!r.circle||!r.mount);
   tag[4].classList.toggle('risk',!r.cover);tag[5].classList.toggle('risk',!r.sampling);
   if(!space)matrix(led,s.wd);refresh();
 }};
}
