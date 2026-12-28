import {improve} from './improve.js';
import {cams,lenses,evaluate,recommend,isPaired} from './engine.js';
import {makeDial} from './dial.js';
import {createViewer} from './viewer.js';
import {importSTEP,loadSample} from './cad.js';
import {icon,initIcons} from './icons.js';
initIcons();
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const el=id=>document.getElementById(id),click=(id,fn)=>el(id).onclick=fn;
const html=(id,str)=>el(id).innerHTML=str,txt=(id,str)=>el(id).textContent=str;
const safe=str=>String(str??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=(n,d=2)=>n==null?'待核':Number.isFinite(n)?Number(n.toFixed(d))+'':'∞';
const size=(w,h)=>fmt(w)+' × '+fmt(h);
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const rangeText=r=>r?(r[0]===r[1]?r[0]:r[0]+'–'+r[1])+' mm':'暂无交集';
const pct=x=>x>0&&x<.001?'<0.1%':fmt(x*100,1)+'%';
const cam=s=>cams.find(c=>c.id===s.cam),lens=s=>lenses.find(l=>l.id===s.lens);
const data={cam:cams,lens:lenses};
const factorySetup={cam:'C05781',lens:'L03917',wd:378,focus:0,mode:'auto',aperture:4,tilt:0,yaw:0,x:0,y:0,face:null};
const defaults={w:220,h:160,feature:.22,pixels:4,qMax:null,min:50,max:2000,tolX:0,tolY:0,nx:null,ny:null,cam:'',lens:'',scope:'pilot'};
const viewNames={iso:'等轴测',top:'俯视',front:'正视',right:'右视',left:'左视',bottom:'仰视',back:'后视',custom:'自由观察'};
let setup={...factorySetup},req={...defaults},previous=null,gesture=null,comparing=false,space=false,mode='auto',enlarged=false,zoom=1;
let sheet=el('sheet'),report,local,proposal,customName='',part=null,plane=null,view='iso',revision=0,toastTimer,abort=null;
const equal=(a,b)=>Object.keys(a).every(k=>a[k]===b[k]);
const shown=()=>comparing&&previous?previous:setup;
function toast(message,duration=2400){
 clearTimeout(toastTimer);txt('toast',message);el('toast').hidden=false;
 toastTimer=setTimeout(()=>el('toast').hidden=true,duration);
}
function start(){gesture={initial:{...setup},before:previous}}
function end(){gesture=null}
function normalize(next){
 const l=lens(next);
 next.wd=clamp(Math.round(next.wd),Math.floor(l.f)+1,10000);
 next.focus=clamp(next.focus,l.f+1-next.wd,10000);
 return next;
}
function change(patch,{silent=false}={}){
 if(comparing)return;
 const next=normalize({...setup,...patch});
 if(equal(setup,next))return;
 previous=gesture?(equal(gesture.initial,next)?gesture.before:gesture.initial):setup;
 setup=next;render(!silent);
}
function toggleCompare(yes){
 if(yes===comparing)return;
 if(yes&&!previous){toast('先调整工作距离、器材或机位，再按住对比');return}
 comparing=yes;render(false);
}
function setMode(next){
 mode=next;
 for(const name of ['auto','manual'])el(name).setAttribute('aria-pressed',mode===name);
}
function close(){
 if(sheet.open)sheet.close();
 if(abort){abort.abort();abort=null}
}
function open(title,body,kind='',symbol=''){
 if(sheet.open)close();
 sheet.className=kind;
 html('sheetTitle',(symbol?icon(symbol):'')+title);
 html('content',body);el('content').scrollTop=0;
 sheet.showModal();
}
click('close',close);
sheet.addEventListener('click',e=>{
 if(e.target!==sheet)return;
 const b=sheet.getBoundingClientRect();
 if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close();
});
sheet.addEventListener('cancel',ev=>{ev.preventDefault();close()});
const viewer=createViewer({
 center:el('center'),preview:el('preview'),
 onFace:face=>{
  if(comparing)return;
  change({face,tilt:0,yaw:0,x:0,y:0,focus:0});
  
  toast('相机已正对检测面',1500)
 },
 onFocus:(focus,hit)=>{
  if(plane||comparing)return;
  change({focus});
  const dot=el('crosshair');
  dot.style.left=hit.x*100+'%';dot.style.top=hit.y*100+'%';
  dot.hidden=false;setTimeout(()=>dot.hidden=true,1100);
  toast('对焦距离 '+fmt(setup.wd+setup.focus)+' mm',1600);
 },
 onView:name=>{view=name;$('#viewSelect span').textContent=viewNames[name]||'自由观察'},
 onZoom:z=>{zoom=z;if(report)updateVignette(shown(),report);txt('zoomReset',Math.round(z*100)+'%')},onWarning:toast
});
const dial=makeDial({
 onSector:i=>[()=>catalog('cam'),()=>catalog('cam',true),()=>catalog('lens'),adjust,()=>evidence('视野'),()=>evidence('采样')][i](),
 onChange:wd=>change({wd}),onStart:start,onEnd:end,onInput:inputWD
});
const feed={
 cam:[cams[2],cams[0],cams[1],...cams.slice(3)],
 lens:[lenses[1],lenses[0],lenses[2],...lenses.slice(3)]
};
function adjacent(k,id,n){const list=feed[k];return list[(list.findIndex(d=>d.id===id)+n+list.length)%list.length]}
function pick(k,d){
 const patch={[k]:d.id};
 if(k==='lens'){
   if(setup.aperture<d.stops[0]||setup.aperture>d.stops.at(-1)){
     patch.aperture=d.stops.reduce((x,y)=>Math.abs(setup.aperture-y)<Math.abs(setup.aperture-x)?y:x);
     toast('光圈已调至支持的 F'+patch.aperture)
   }
   if(setup.wd<=d.f)toast('工作距离需大于焦距，已调至 '+(Math.floor(d.f)+1)+' mm');
 }
 change(patch);
}
function renderRoll(k,s,r){
 const root=el(k+'Roll'),key=[s[k],r.circle,r.mount,proposal?.setup?.[k]].join('/');
 if(root.dataset.key===key)return;
 root.dataset.key=key;
 const c=k==='cam', name=c?'相机':'镜头',arrow=n=>`<button class="rollBtn" aria-label="${n<0?'上一个':'下一个'}${name}" data-n="${n}">${icon(n<0?'up':'down')}</button>`;
 root.innerHTML=arrow(-1)+[-1,0,1].map(n=>{
   const suggested=proposal?.setup?.[k];
   const useSuggestion=n===1&&suggested&&suggested!==s[k]&&suggested!==adjacent(k,s[k],-1).id;
   const d=useSuggestion?data[k].find(dev=>dev.id===suggested):adjacent(k,s[k],n),hint=d.model+' · '+(c?d.nx+' × '+d.ny+' · '+d.pitch+' μm':d.f+' mm · '+d.apertureSpec);
   const warn=!c&&(!r.circle||!r.mount);
   const selected=`<b>${c?d.nx+' × '+d.ny:d.f+' mm'}</b><span class="sub">${c?d.pitch+' μm':safe(d.model)}</span>`;
   const suggest=n&&suggested===d.id;
   return `<button class="gear ${!n?'current':n===1?'last':''} ${suggest?'suggest':''}" data-n="${n}" title="${safe(hint)}${suggest?' · 点击查看建议':n?'':' · 点击选择型号'}" aria-label="${suggest?'查看建议':n?'选择':'当前'}${name} ${safe(hint)}">
    <span class="art">${!n?`<i class="dot ${warn?'problem':''}">${warn?'!':''}</i>`:''}</span>
    ${n?`<span>${c?fmt(d.nx*d.ny/1e6,1)+' MP':d.f+' mm'}</span>`:selected}
   </button>`;
 }).join('')+arrow(1);
}
for(const k of ['cam','lens']){
 const root=el(k+'Roll');
 let timer,dy=0,drag=null,ignore=false;
 const roll=n=>{
   if(comparing)return;
   pick(k,adjacent(k,setup[k],n));
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
     root.querySelectorAll('.gear').forEach(b=>b.animate([{transform:'translateY('+n*16+'px)',opacity:.4},{transform:'translateY(0)'}],{duration:180,easing:'ease-out'}));
 };
 root.onclick=e=>{
  const b=e.target.closest('button');
  if(!b||ignore)return;
  if(b.classList.contains('suggest'))return showProposal();
  const n=+b.dataset.n;
  if(n)roll(n);else catalog(k);
 };
 root.onpointerenter=()=>dial.highlight(k==='cam'?0:2);root.onpointerleave=()=>dial.highlight(-1);
 root.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();roll(e.key==='ArrowUp'?-1:1);root.querySelector('.current').focus()}};
 root.addEventListener('wheel',e=>{
   if(e.ctrlKey||!e.deltaY)return;
   e.preventDefault();
   if(!timer)start();
   dy+=e.deltaY*(e.deltaMode?20:1);
   if(Math.abs(dy)>=34){roll(Math.sign(dy));dy=0}
   clearTimeout(timer);timer=setTimeout(()=>{timer=null;dy=0;end()},180)
 },{passive:false});
 root.onpointerdown=e=>{if(!e.button){ignore=false;drag={y:e.clientY,step:0}}};
 root.onpointermove=e=>{
  if(!drag||!e.buttons)return;
  const d=drag.y-e.clientY,step=Math.round(d/(root.clientHeight*.23));
  if(!ignore&&Math.abs(d)>6){ignore=true;root.setPointerCapture(e.pointerId);start()}
  if(step!==drag.step){roll(step-drag.step);drag.step=step}
 };
 root.onpointerup=root.onpointercancel=root.onlostpointercapture=()=>{if(drag&&ignore){end();setTimeout(()=>ignore=false,50)}drag=null};
}
function sceneDeficit(s,g){
 if(!g||!s.face)return '';
 const parts=[];
 if(g.clipped>0)parts.push('出画 '+pct(g.clipped));
 if(g.occluded>0)parts.push('遮挡 '+pct(g.occluded));
 if(g.px!=null&&g.px<req.pixels-1e-9)parts.push('局部采样不足');
 if(req.qMax&&(g.qWorst??g.q)>req.qMax+1e-9)parts.push('局部间距超限');
 if(g.inFocus===false)parts.push('超出景深');
 return parts.join(' · ');
}
function calc(s){
 const c=cam(s);return {...evaluate(s,req),nx:c.nx,ny:c.ny};
}
function samplingText(r,g){
 const p=g?.px??r.px,q=g?.qWorst??g?.q??Math.max(r.q,r.qY);
 if(req.feature==null)return fmt(q,2)+' <small>μm/px</small>';
 const precision=p<req.pixels && Number(p.toFixed(2))>=req.pixels?5:2;
 return fmt(p,precision)+' <small>px</small>';
}
function updateVignette(s,r){
 const can=el('vignette');can.hidden=r.circle!==false||zoom>1;
 if(can.hidden)return;
 const w=can.width=900,h=can.height=900*r.ny/r.nx,ctx=can.getContext('2d');
 const radius=lens(s).circle*500*w/cam(s).pitch/r.nx;
 ctx.beginPath();ctx.rect(0,0,w,h);ctx.arc(w/2,h/2,radius,0,2*Math.PI,true);ctx.fillStyle='#000b';ctx.fill('evenodd');
 ctx.beginPath();ctx.arc(w/2,h/2,radius,0,2*Math.PI);ctx.strokeStyle='#ff7c24';ctx.setLineDash([12,7]);ctx.lineWidth=3;ctx.stroke();
}
function updateNotice(){
 const s=shown(),r=report,g=s.face?local:null;
 const geometry=sceneDeficit(s,g),name=r.circle===null?'像圈待核':!r.circle?'像圈不足':!r.mount?'卡口不符':!r.resolution?'分辨率不足':!r.locks?'型号与限定不符':!r.paired?'配对待核':!r.focusOK?'对焦行程待核':!r.install?'安装距离超限':!r.cover?'视野不足':!r.sampling?'采样不足':r.deficit;
 const msg=name||geometry;
 const prop=proposal?.setup;
 let act='';
 if(prop&&!equal(prop,s)){
  const label=proposal.warning?'检查建议':prop.cam!==s.cam?'换相机':prop.lens!==s.lens?'换 '+lens(prop).f+' mm 镜头':prop.aperture!==s.aperture?'调至 F'+prop.aperture:(s.wd<prop.wd?'拉远至 ':'靠近至 ')+prop.wd+' mm';
  act=`<button class="try" id="openProposal">${label}</button>`;
 }else if(proposal?.error)act='<button class="try" id="openProposal">无匹配</button>';
 else if(geometry)act='<button class="try" id="openProposal">复核组合</button>';
 const info=el('notice');
 info.hidden=!msg || comparing;
 if(msg){
   info.innerHTML=`<button class="warn" id="whatFailed">${icon('warning')}${safe(msg)}</button>${act}`;
   click('whatFailed',()=>evidence());
   if(el('openProposal'))click('openProposal',showProposal);
 }
 for(const k of ['cam','lens'])renderRoll(k,s,r);
}
let solveTimer;
function render(animate=true){
 const token=++revision,s=shown(),c=cam(s),l=lens(s),r=report=calc(s);
 proposal=null;clearTimeout(solveTimer);
 document.body.classList.toggle('inSpace',space);
 document.body.style.setProperty('--ratio',String(c.nx/c.ny));
 el('compare').classList.toggle('active',comparing);
 $('#compare span').textContent=comparing?'调整前':'按住对比';
 el('compare').setAttribute('aria-pressed',comparing);
 txt('pictureName',comparing?'调整前':plane?'平面样图':'模拟成像');
 html('source',r.source+icon('down'));
 el('toggleSpace').setAttribute('aria-pressed',space);
 el('toggleSpace').hidden=!!plane;$('.zoombar small').textContent=plane?'标定平面 · 居中缩放':'滚轮缩放，拖动平移，点击对焦';
 el('sceneRow').hidden=!space;
 $('#sceneWd span:last-child').textContent=s.wd+' mm';
 $('#scenePose span:last-child').textContent=fmt(s.tilt,1)+'° / '+fmt(s.yaw,1)+'°';
 txt('range',rangeText(r.range));
 el('range').classList.toggle('risk',!r.range||s.wd<r.range[0]||s.wd>r.range[1]);
 el('preview').hidden=!!plane;el('plane').hidden=!plane;
 if(plane)renderPlane(r);
 local=plane?null:viewer.update(s,r,req);
 const g=s.face?local:null;
 txt('faceLabel',g?g.faceName+' · '+(s.tilt||s.yaw?'偏角 '+fmt(s.tilt)+'° / '+fmt(s.yaw)+'°':'正对检测面'):'拖动观察 · 点击平面正拍');
 let issue=r.circle===null?'像圈待核':!r.circle?'像圈不足':g?.clipped>0?'检测面出画':g?.occluded>0?'遮挡 '+pct(g.occluded):g?.inFocus===false?'超出景深':s.face?g?.faceName:space?'未选检测面':customName&&local?.clipped>0?'工件出画':'';
 el('frameInfo').hidden=!issue;txt('frameInfo',issue||'');
 updateVignette(s,r);
 html('fov',size(r.w,r.h)+' <small>mm</small>');
 el('fov').classList.toggle('risk',!r.cover||g?.clipped>0);
 html('px',samplingText(r,g));
 el('px').classList.toggle('risk',!r.sampling||(g&&(req.feature?g.q:g.qWorst)>r.qLimit+1e-8));
 txt('size',size(req.w,req.h)+' mm');
 txt('featureLabel',req.feature?'特征采样':'最大采样间距');
 txt('feature',req.feature?req.feature+' mm ≥ '+req.pixels+' px':req.qMax+' μm/px');
 dial.update({...s,lensF:l.f,diag:c.diag},{...r,cover:r.cover&&!g?.clipped,sampling:r.sampling&&!(g&&(req.feature?g.q:g.qWorst)>r.qLimit+1e-8)},space,animate);
 if(!el('dock').hidden)syncTools();
 updateNotice();
 if(!r.pass&&!comparing){
  solveTimer=setTimeout(()=>{if(revision===token){proposal=solve();updateNotice()}},165);
 }
}
function solve(deep=false){
 const p=recommend(setup,req);
 if(p.setup&&setup.face&&viewer.inspect){
   p.local=viewer.inspect(p.setup,calc(p.setup),req);
   p.warning=sceneDeficit(p.setup,p.local);
 }
 return deep?improve(p,req,viewer.inspect):p;
}
function inputWD(){
 open('工作距离',`<form id="wdForm">${field('wdValue','镜头至目标面的距离',setup.wd,'mm',Math.floor(lens(setup).f)+1,10000,1)}
 <p class="row">当前器材的可用区间　${rangeText(report.range)}</p><div class="actions">${report.range?`<button type="button" id="minWd">取下限</button>`:''}<button class="primary">应用</button></div></form>`,'short','focus');
 if(el('minWd'))click('minWd',()=>el('wdValue').value=report.range[0]);
 el('wdForm').onsubmit=e=>{e.preventDefault();change({wd:+el('wdValue').value});close()};
 el('wdValue').focus();el('wdValue').select();
}
function field(id,name,val,unit='',min=.001,max=100000,step='any',optional=false){
 return `<label class="field">${name}<span class="control ${unit.length>4?'long':''}"><input aria-label="${name}" id="${id}" type="number" value="${val??''}" min="${min}" max="${max}" step="${step}" ${optional?'placeholder="不限"':'required'}><em>${unit}</em></span></label>`;
}
const row=(...cells)=>'<div class="row">'+cells.join('')+'</div>';
const info=(label,value,risk=false)=>`<div class="info"><span>${label}</span><span class="${risk?'warn':''}">${value}</span></div>`;
const option=(key,title,sub='',on=false,sym='')=>`<button type="button" class="option ${on?'on':''}" data-key="${key}">${sym?icon(sym):''}<span class="txt"><span>${title}</span>${sub?'<small>'+sub+'</small>':''}</span>${on?icon('check'):icon('right')}</button>`;
function wireOptions(fn){$$('#content .option').forEach(b=>b.onclick=()=>fn(b.dataset.key))}
function select(id,name,vals,value){
 return `<label class="field">${name}<select id="${id}">${vals.map(([v,t])=>`<option value="${v}" ${v===value?'selected':''}>${safe(t)}</option>`).join('')}</select></label>`
}

function catalog(k,resolution=false){
 const isCam=k==='cam',list=data[k],other=isCam?lens(setup):cam(setup);
 let filter='all';
 const values=Array.from(new Set(list.map(d=>isCam?d.nx+' × '+d.ny:d.f))).sort((a,b)=>isCam?parseFloat(a)-parseFloat(b):a-b);
 open(resolution?'选择分辨率':isCam?'选择相机':'选择镜头',`
 <p>${isCam?'保留当前镜头与工作距离':'保留当前相机与工作距离'}，点选型号后试配。</p>
 <div class="search">${icon('search')}<input id="find" type="search" placeholder="搜索型号、品牌或器材 ID" aria-label="搜索器材"></div>
 ${row(select('group',isCam?'分辨率':'焦距',[['','全部'],...values.map(v=>[v,isCam?v:v+' mm'])],''),select('relation','配对关系',[['all','全部器材'],['pair','图谱有配对'],['pilot','首组器材']],'all'))}
 <small id="count" style="margin-top:12px"></small>
 <div class="catalog" id="devices"></div>`,'wide',isCam?'camera':'lens');
 const refresh=()=>{
   const q=el('find').value.trim().toLowerCase(),group=el('group').value;
   filter=el('relation').value;
   const paired=d=>isCam?isPaired(d.id,other.id):isPaired(other.id,d.id);
   const items=list.filter((d,i)=>(!q||[d.id,d.model,d.brand,d.sensor,d.pitch,d.interface,d.format,d.f,d.nx,d.ny].join(' ').toLowerCase().includes(q))
    &&(!group||(isCam?d.nx+' × '+d.ny:d.f+'')===group)
    &&(filter==='all'||(filter==='pair'?paired(d):i<(isCam?2:3))));
   txt('count',`已显示 ${items.length} / ${list.length} 款 · 图谱配对仅作像圈初筛`);
   html('devices',items.map(d=>{
     const c=isCam?d:other,l=isCam?other:d;
     const risk=l.mount!==c.mount?'卡口冲突':l.circle<c.diag?'像圈不足':!paired(d)?'无配对记录':'';
     const detail=isCam?`${d.nx} × ${d.ny} · ${d.pitch} μm · ${d.interface} · ${d.color}`:`${d.f} mm · ${d.apertureSpec} · 像圈 Φ${d.circle} mm`;
     return `<button class="option ${setup[k]===d.id?'on':''}" data-key="${d.id}"><span class="txt"><b>${safe(d.model)}</b><small>${safe(detail)}</small><small>${safe(d.brand)} · ${d.id} · ${safe(d.mount)} 口</small></span>${risk?'<em class="warn">'+risk+'</em>':setup[k]===d.id?icon('check'):''}</button>`;
   }).join('')||'<p class="card">没有符合筛选条件的型号，请更换关键词或放宽筛选。</p>');
   wireOptions(id=>{pick(k,list.find(d=>d.id===id));close()});
   el('devices').scrollTop=0;
 };
 refresh();
 el('find').oninput=el('group').onchange=el('relation').onchange=refresh;
 if(resolution)el('group').focus();
}
function requirements(){
 setMode('auto');hideTools();
 const q=req,lock=(k,label)=>select('lock'+k,label,[['','不限'],...data[k].map(d=>[d.id,d.model])],q[k]);
 open('智能选型',`<form id="params">
 <h3>目标视野</h3>
 ${row(field('W','宽度',q.w,'mm'),field('H','高度',q.h,'mm'))}
 <div class="tabs"><button type="button" id="byFeature">按特征尺寸</button><button type="button" id="byQ">按采样间距</button></div>
 <div id="byFeatureRow">${row(field('a','横向特征',q.feature??.22,'mm'),field('p','最低像素数',q.pixels??4,'px'))}</div>
 <div id="byQRow">${field('q','最大物方采样间距',q.qMax??55,'μm/px')}</div>
 <p id="needed" style="margin-top:12px"></p>
 <h3>允许安装距离</h3>
 ${row(field('min','最近',q.min,'mm',1,10000,1),field('max','最远',q.max,'mm',1,10000,1))}
 <div class="row"><label class="check"><input type="checkbox" id="fixed" ${q.min===q.max?'checked':''}>固定在当前工作距离 ${setup.wd} mm</label></div>
 <h3>推荐范围</h3>
 ${select('scope','器材目录',[['pilot','首组 · 2 台相机与 3 支镜头'],['extended','海康面阵与定焦 · 444 台相机与 85 支镜头']],q.scope)}
 <details ${q.cam||q.lens||q.tolX||q.tolY||q.nx||q.ny?'open':''}><summary>限定型号、最低分辨率与定位偏差</summary>
 ${row(lock('cam','限定相机'),lock('lens','限定镜头'))}
 <div class="row"><button type="button" id="lockNow" class="secondary">限定当前组合</button><button type="button" id="unlock" class="secondary">取消限定</button></div>
 ${row(field('nx','水平像素下限',q.nx,'px',1,100000,1,true),field('ny','垂直像素下限',q.ny,'px',1,100000,1,true))}
 ${row(field('tolX','水平单边偏差',q.tolX,'mm',0),field('tolY','垂直单边偏差',q.tolY,'mm',0))}
 <small>已含余量的目标请保持偏差为 0。限定型号优先于目录范围。</small>
 </details>
 <p id="invalid" class="feedback"></p>
 <div class="actions"><button type="button" id="keep">只更新目标</button><button class="primary">查找推荐组合</button></div>
 </form>`,'','spark');
 let feature=q.feature!=null;
 const v=id=>Number(el(id).value);
 function limits(){
  const k=feature?v('a')*1000/v('p'):v('q');
  const nx=Math.ceil((v('W')+2*v('tolX'))*1000/k-1e-9),ny=Math.ceil((v('H')+2*v('tolY'))*1000/k-1e-9);
  txt('needed',k>0&&Number.isFinite(k)?'正拍采样间距 ≤ '+fmt(k,3)+' μm/px，至少需要 '+nx+' × '+ny+' px。':'');
 }
 function switchTab(next){
  feature=next;
  for(const method of ['byFeature','byQ']){
   const on=method==='byFeature'?feature:!feature;
   el(method+'Row').hidden=!on;el(method).classList.toggle('on',on);
   el(method+'Row').querySelectorAll('input').forEach(i=>i.disabled=!on);
  }
  limits();
 }
 switchTab(feature);click('byFeature',()=>switchTab(true));click('byQ',()=>switchTab(false));
 el('params').oninput=limits;
 function lockWD(){for(const a of ['min','max']){el(a).disabled=el('fixed').checked;el(a).value=el('fixed').checked?setup.wd:q.min===q.max?defaults[a]:q[a]}}
 lockWD();el('fixed').onchange=lockWD;
 click('lockNow',()=>{el('lockcam').value=setup.cam;el('locklens').value=setup.lens});
 click('unlock',()=>{el('lockcam').value='';el('locklens').value=''});
 function save(search){
   if(!el('params').reportValidity())return;
   if(v('min')>v('max')){txt('invalid','最近安装距离不能大于最远安装距离。');return}
   req={w:v('W'),h:v('H'),feature:feature?v('a'):null,pixels:feature?v('p'):null,qMax:feature?null:v('q'),min:v('min'),max:v('max'),tolX:v('tolX'),tolY:v('tolY'),nx:v('nx')||null,ny:v('ny')||null,cam:el('lockcam').value,lens:el('locklens').value,scope:el('scope').value};
   close();render();
   if(search)showProposal();else toast('目标已更新，当前器材和机位保持不变');
 }
 click('keep',()=>save(false));el('params').onsubmit=e=>{e.preventDefault();save(true)};
}
function showProposal(){
 clearTimeout(solveTimer);const p=proposal=solve(true),s=p.setup,r=p.result;updateNotice();
 const pool=req.scope==='extended'?'海康扩展目录':'首组器材';
 const extra=(setup.cam==='C04540'||req.cam==='C04540')?' · 含大靶面备选':'';
 if(p.error){
   open('当前范围无匹配',`<p>${safe(p.error)}</p><div class="card">${info('检索范围',pool+extra)}${info('目标视野',size(req.w,req.h)+' mm')+info('安装区间',rangeText([req.min,req.max]))}</div><div class="actions"><button id="stay">保留当前方案</button><button class="primary" id="revise">修改需求</button></div>`,'','warning');
   click('stay',close);click('revise',requirements);return;
 }
 const changeLine=(title,k,before,after)=>info(title,setup[k]!==s[k]?'<span style="color:#a8a8b1">'+before+' 调至 </span>'+after:after);
 open(p.warning?'正拍候选待复核':'推荐试拍组合',`
 <p>${safe(p.reason)}</p>
 <div class="card">
 ${changeLine('相机','cam',safe(cam(setup).model),safe(cam(s).model))}
 ${changeLine('镜头','lens',safe(lens(setup).model),safe(lens(s).model))}
 ${changeLine('工作距离','wd',setup.wd+' mm',s.wd+' mm')}
 ${changeLine('光圈','aperture','F'+setup.aperture,'F'+s.aperture)}
 </div>
 ${info('预计视野',size(r.w,r.h)+' mm')}
 ${info(req.feature?'横向特征采样':'采样间距',samplingText(r))}
 ${info('正拍可用区间',rangeText(r.range))}
 ${p.local?info('检测面可见比例',pct(p.local.visible))+info('局部最差采样',samplingText(r,p.local)):''}
 ${p.warning?`<p class="feedback">${safe(p.warning)}。这组参数只满足正拍几何要求，请调整机位或检测面再核对。</p>`:''}
 <hr><small>${pool+extra} · ${r.source}。优先保留可用相机，再比较资料依据、当前镜头与覆盖余量。试用后请核实安装基准及实拍效果。</small>
 <div class="actions"><button id="revise">修改需求</button><button class="primary" id="accept">${equal(s,setup)?'保留当前组合':p.warning?'仅试用参数':'试用推荐组合'}</button></div>`,'','spark');
 click('revise',requirements);
 click('accept',()=>{close();change(s);toast('已应用 '+lens(s).f+' mm 镜头 · 工作距离 '+s.wd+' mm')});
}

function slider(k,title,min,max,step=1,unit='mm'){
 return `<div class="strip"><label for="${k}Num">${title}</label>
 <input id="${k}Slider" type="range" aria-label="调节${title}" min="${min}" max="${max}" step="${step}" value="${setup[k]}">
 <span class="control"><input id="${k}Num" type="number" aria-label="${title}" value="${setup[k]}" step="${step}" min="${min}" max="${max}"><em>${unit}</em></span></div>`;
}
function bindSlider(k){
 const n=el(k+'Num'),sl=el(k+'Slider');
 function apply(){
  change({[k]:+sl.value});
  n.value=setup[k];
 }
 sl.onpointerdown=start;sl.onpointerup=sl.onpointercancel=sl.onlostpointercapture=end;
 sl.oninput=apply;
 n.onchange=()=>{if(!n.value||!n.checkValidity()){n.value=setup[k];return}
   if(+n.value>+sl.max)sl.max=n.value;if(+n.value<+sl.min)sl.min=n.value;
   sl.value=n.value;apply()};
 n.onkeydown=e=>{if(e.key==='Enter')n.blur()};
}
function syncTools(){
 const s=shown();
 for(const k of ['wd','focus','x','y','yaw','tilt']){
   const n=el(k+'Num'),sl=el(k+'Slider');
   if(!n||!sl)continue;
   if(s[k]>+sl.max)sl.max=s[k];
   if(s[k]<+sl.min)sl.min=s[k];
   if(document.activeElement!==n)n.value=s[k];
   sl.value=s[k];
 }
 if(el('fStop')){
   if(el('fStop').dataset.lens!==s.lens){
      const l=lens(s),stops=Array.from(new Set([...l.stops,s.aperture])).sort((a,b)=>a-b);
      html('fStop',stops.map(x=>`<option value="${x}">F${x}</option>`).join(''));
      el('fStop').dataset.lens=s.lens;
      el('wdNum').min=el('wdSlider').min=Math.floor(l.f)+1;
   }
   el('fStop').value=s.aperture;
 }
 if(el('currentDepth'))txt('currentDepth','焦点 '+fmt(s.wd+s.focus)+' mm　景深 '+fmt(report.dof)+' mm');
 if(el('currentPose'))txt('currentPose',local&&s.face?'出画 '+pct(local.clipped)+'　遮挡 '+pct(local.occluded)+'　'+(local.inFocus?'景深内':'超出景深'):'先点击平面，再检查遮挡和局部采样');
}
function hideTools(){
 el('dock').hidden=true;html('dock','');el('output').classList.remove('adjusting');
}
function toolsDock(title,reset,label,contents){
 el('dock').hidden=false;
 el('output').classList.add('adjusting');
 html('dock',`<div class="dockHead"><b>${title}</b><span class="spacer"></span>${reset?`<button id="resetTools">${icon('reset')}${label}</button>`:''}<button id="doneTools">${icon('check')}完成</button></div>${contents}`);
 click('doneTools',hideTools);
 if(reset)click('resetTools',reset);
}
function adjust(){
 setMode('manual');
 const l=lens(setup),max=Math.max(req.max,setup.wd,1000),maxFocus=Math.max(60,Math.ceil(Math.abs(setup.focus)));
 toolsDock('手动试配',plane?null:()=>change({focus:0}),'焦点归零',`
 ${slider('wd','工作距离',Math.floor(l.f)+1,max)}
 <div class="strip"><label for="fStop">光圈</label><select id="fStop"></select></div>
 ${plane?'<div class="dockFoot">平面样图仅核对视野与采样</div>':slider('focus','焦点偏移',-maxFocus,maxFocus,.001)+'<div class="dockFoot" id="currentDepth" title="点击预览中的实体表面可对焦"></div>'}`);
 el('wdNum').max=10000;bindSlider('wd');
 el('fStop').onchange=()=>change({aperture:+el('fStop').value});
 if(!plane)bindSlider('focus');
 syncTools();
}
function pose(){
 if(plane)return;
 if(!space)setSpace(true);
 const x=Math.max(150,Math.ceil(part?.width||0)),y=Math.max(150,Math.ceil(part?.height||0));
 toolsDock('调整机位',()=>change({tilt:0,yaw:0,x:0,y:0}),'恢复正拍',`
 ${slider('tilt','俯仰角',-75,75,1,'°')+slider('yaw','偏航角',-75,75,1,'°')}
 ${slider('x','水平平移',-x,x,.5)}${slider('y','垂直平移',-y,y,.5)}
 <div class="dockFoot" id="currentPose"></div>`);
 for(const k of ['tilt','yaw','x','y'])bindSlider(k);
 syncTools();
}
function sources(){
 const r1=calc({...setup,mode:'auto'}),r2=calc({...setup,mode:'thin'});
 const desc=r=>`${size(r.w,r.h)} mm · ${samplingText(r)} · ${!r.cover?'视野不足':!r.sampling?'采样不足':'覆盖与采样满足'}`;
 open('计算依据',`<p class="intro">${safe(cam(setup).model)} · ${lens(setup).f} mm · 工作距离 ${setup.wd} mm</p>
 ${option('auto','厂表优先 · '+r1.source,desc(r1),setup.mode==='auto')}
 ${option('thin','薄透镜估算',desc(r2),setup.mode==='thin')}
 <hr><p>${safe(r1.sourceDetail)}。仅在同一厂表相邻工况间插值，其余工况按可用倍率或薄透镜估算。</p>
 <p>薄透镜模型以工作距离近似物方主面距离。两种依据的安装基准可能不同，需试拍复核。</p>
 <div class="actions"><button id="moreDetails">查看全部依据</button></div>`,'','list');
 wireOptions(key=>{change({mode:key});close()});click('moreDetails',()=>evidence());
}
function evidence(title){
 const s=shown(),c=cam(s),l=lens(s),r=report,g=s.face?local:null;
 const diff=(a,b)=>fmt(Math.abs(a-b),3)+' mm '+(a>=b?'余量':'不足');
 const anchor=(url,name)=>url&&/^https?:/.test(url)?`<a target="_blank" rel="noopener noreferrer" href="${safe(url)}">${safe(name)}</a>`:safe(name);
 const rows=[
  info('水平视野',fmt(r.w)+' mm · '+diff(r.w,r.targetW),r.w<r.targetW),
  info('垂直视野',fmt(r.h)+' mm · '+diff(r.h,r.targetH),r.h<r.targetH),
  info('横 / 纵采样间距',size(r.q,r.qY)+' μm/px',!r.sampling),
  req.feature?info('横向特征',fmt(r.px,5)+' px · 至少 '+req.pixels+' px',!r.sampling):info('间距上限',req.qMax+' μm/px',!r.sampling),
  info('最低分辨率',r.needX+' × '+r.needY+' px',!r.resolution),
  info('正拍区间 · 1 mm 步长',r.ranges.map(rangeText).join('、')||'无交集',!r.range),
  info('安装区间',rangeText([req.min,req.max]),!r.install)
 ].join('');
 open(title?title+'与选型依据':'选型依据',`
 <p class="${r.pass?'':'warn'}">${r.pass?'正拍几何估算通过，安装前请试拍复核。':safe(r.deficit)}</p>
 <div class="card">${rows}</div>
 ${plane?`<h3>平面标定</h3><p>样图宽度 ${plane.width} mm · ${fmt(plane.width/plane.image.naturalWidth,5)} mm/px。没有深度数据。</p>`:`
 <h3>${g?'检测面投影':'工件与景深'}</h3>
 ${part?info('工件尺寸',size(part.width,part.height)+' × '+fmt(part.depth)+' mm'):''}
 ${g?info(g.faceName+' · 包络',size(g.width,g.height)+' mm')+info('出画 / 遮挡',pct(g.clipped)+' / '+pct(g.occluded),g.clipped+g.occluded>0)+info('最差横向采样',samplingText(r,g),(req.feature?g.q:g.qWorst)>r.qLimit)+info('目标深度',size(g.near,g.far)+' mm',!g.inFocus)+info('检测面景深',g.inFocus?'范围内':'范围外',!g.inFocus)+'<small>按实体面上的 '+g.samples+' 个等面积采样点估算可见性。斜拍投影与离焦仅供试配。</small>':'<small>尚未选择检测面。点三维选面，检查目标区域的出画、遮挡和景深。</small>'}
 ${info('名义 / 工作光圈','F'+s.aperture+' / F'+fmt(r.workingF))}
 ${info('焦点 / 估算景深',fmt(s.wd+s.focus)+' / '+fmt(r.dof)+' mm')}
 ${info('近限至远限',fmt(r.near)+' – '+fmt(r.far)+' mm')}
 <small>景深按 1 px 弥散圈、瞳倍率 1 估算，不含照明与反光。</small>`}
 <h3>器材与兼容性</h3>
 ${info(c.id,anchor(c.url,c.model))+info(l.id,anchor(l.url,l.model))}
 ${info('靶面对角线 / 像圈',fmt(c.diag)+' / '+l.circle+' mm',r.circle!==true)}
 ${info('卡口 / 图谱关系',safe(c.mount)+' / '+safe(l.mount)+' · '+(r.paired?'Circle 初筛':'无配对'),!r.mount||!r.paired)}
 ${info('镜头距离',safe(l.spec||'待核'),!r.focusOK)}
 ${c.note?'<p class="warn">'+safe(c.note)+'</p>':''}
 <h3>视野依据 · ${r.source}</h3>
 <p>${anchor(r.sourceUrl,r.sourceDetail)}</p>
 <p>图谱 v2.0 · 全库共 6,876 条相机、4,682 条镜头记录。本站收录海康 444 台面阵相机、85 款定焦镜头和 25,282 条配对，另含度申和 Computar 各一款供像圈复核。</p>
 <div class="actions"><button id="switchSource">切换计算依据</button><button class="primary" id="findNext">重新推荐</button></div>`,'','list');
 click('switchSource',sources);click('findNext',showProposal);
}

function setSpace(value){
 if(plane)return;
 if(!part&&value){toast('正在准备示例工件');return}
 if(el('currentPose'))hideTools();space=value;
 if(sheet.open)close();
 render(false);viewer.resize();
 
}
function toggleExpand(on){
 enlarged=on;document.body.classList.toggle('enlarged',on);
 el('overlay').hidden=!on;html('expand',icon(on?'collapse':'expand'));
 el('expand').setAttribute('title',on?'还原预览':'放大预览');
 el('expand').setAttribute('aria-label',on?'还原预览':'放大预览');
 if(plane){zoom=1;renderPlane(report)}else viewer.setEnlarged(on);
 if(on)el('expand').focus();document.body.style.overflow=on?'hidden':'';
}
function changeZoom(factor){
 if(plane){zoom=clamp(factor,1,16);renderPlane(report)}
 else viewer.setZoom(factor);
 updateVignette(shown(),report);
}
function renderPlane(r){
 const w=plane.width/r.w*100*zoom,h=(plane.width*plane.image.naturalHeight/plane.image.naturalWidth)/r.h*100*zoom;
 Object.assign(plane.image.style,{width:w+'%',height:h+'%',top:(100-h)/2+'%',left:(100-w)/2+'%'});
 txt('zoomReset',Math.round(zoom*100)+'%');
}
let importId=0;
function swapPart(name){
 customName=name;hideTools();
 setup={...setup,tilt:0,yaw:0,x:0,y:0,focus:0,face:null};
 space=!plane;end();previous=null;comparing=false;zoom=1;
 if(!plane)html('plane','');
 $('#openFile span').textContent=name||'导入 STEP';
 el('openFile').title=name||'导入本地 STEP 工件';
 if(sheet.open)close();render();viewer.resize();
 toast(plane?'平面标尺已应用，深度检查已关闭':'已载入 '+fmt(part.width)+' × '+fmt(part.height)+' × '+fmt(part.depth)+' mm 工件');
}
async function sample(first=false){
 const id=++importId;
 try{
   const mesh=await loadSample();
   if(id!==importId)return;
   part=viewer.load(mesh);plane=null;
   if(!first)swapPart('');else render(false);
 }catch(err){if(id===importId)toast(err.message)}
}
async function readStep(file){
 if(!file)return;
 const job=++importId;
 open('导入 STEP',`<p>${safe(file.name)}</p><div class="card"><p>正在本地解析几何与检测面…</p><progress aria-label="载入中" style="width:100%;accent-color:#ff7922"></progress></div><div class="actions"><button id="cancelLoad">取消导入</button></div>`,'short','cube');
 const ac=abort=new AbortController();click('cancelLoad',close);
 try{
   const data=await importSTEP(file,ac.signal);
   if(job!==importId||ac.signal.aborted)return;
   part=viewer.load(data);abort=null;plane=null;
   swapPart(file.name);
 }catch(err){
   if(ac.signal.aborted||job!==importId)return;
   abort=null;
   open('未能导入工件',`<p>${safe(err.message)}</p><p>已保留原工件与拍摄参数。</p><div class="actions"><button id="cancelLoad">返回</button><button class="primary" id="retry">重新选择</button></div>`,'short','warning');
   click('cancelLoad',close);click('retry',()=>{close();el('step').click()});
 }
}
async function readImage(file){
 if(!file)return;
 const img=new Image(),url=URL.createObjectURL(file);
 img.src=url;
 try{await img.decode()}catch{toast('请使用 PNG、JPEG 或 WebP 图片');return}finally{URL.revokeObjectURL(url)}
 open('标定平面样图',`<form id="imageForm"><p>${safe(file.name)} · ${img.naturalWidth} × ${img.naturalHeight} px</p>
 <div class="row">${field('imageWidth','图像全宽对应的实际长度',req.w,'mm')}</div>
 <p class="row">仅核对标定平面的覆盖与采样，关闭遮挡、三维焦点及离焦判断。</p>
 <div class="actions"><button class="primary">载入样图</button></div></form>`,'short','photo');
 el('imageForm').onsubmit=e=>{e.preventDefault();importId++;plane={image:img,width:+el('imageWidth').value};el('plane').replaceChildren(img);swapPart(file.name)};
}
function files(){
 open('工件与样图',`
 ${option('import','导入 STEP 工件','支持 .stp 与 .step，最大 100 MB',false,'cube')}
 ${option('image','导入平面样图','输入图像实际宽度进行标定',false,'photo')}
 ${option('sample','查看示例端盖','194 × 134 mm · 台阶、通孔与盲孔',false,'focus')}
 ${part&&!plane?option('view','查看当前工件',safe(customName||'示例端盖')+' · '+part.faces+' 个面',false,'cube'):''}
 <hr><small>工件、样图与参数仅在当前浏览器会话内处理，刷新后恢复示例。</small>`,'short','cube');
 wireOptions(x=>{close();if(x==='view')setSpace(true);else if(x==='sample')customName?sample():part?setSpace(true):sample();else el(x==='import'?'step':'image').click()});
}
function guide(){
 open('操作说明',`
 <h3>从目标反推器材</h3>
 <p>选择「智能选型」或点击目标视野，输入宽高和采样要求。可限定器材、距离及单边偏差。查看一套推荐，点「试用推荐组合」后生效。</p>
 <h3>试配与对比</h3>
 <p>滚动两侧器材或点击当前型号打开目录。拖动转盘、滚动或点数字设置工作距离。方向键每次调整 1 mm，按住 Shift 使用 10 mm 步长。白弧表示正拍可用距离。</p>
 <p>点击图谱分区查看对应参数。橙色数字标出未满足的条件。按住空格对比调整前的机位与读数，松开恢复。</p>
 <h3>检查工件</h3>
 <p>点击取景上方的立方体展开工件。拖动旋转，滚轮缩放，按住 Shift 拖动平移。点选平面后相机沿法线对正，选择「调整机位」更改偏角或偏移。点击右侧工件表面对焦。</p>
 <h3>数据边界</h3>
 <p>器材图片仅作示意，以目录型号与参数为准。覆盖、采样与景深均为估算。模拟成像不预测实际缺陷检出率。文件仅在浏览器内处理，刷新会结束当前方案。</p>
 <div class="actions"><button id="tableDemo">查看厂表差异</button><button class="primary" id="gotIt">知道了</button></div>`,'','help');
 click('gotIt',close);click('tableDemo',sources);
}
click('guide',guide);click('manual',adjust);click('auto',requirements);click('targets',requirements);
click('source',sources);click('evidence',()=>evidence());click('range',()=>evidence('工作距离'));
click('fov',()=>evidence('视野'));click('px',()=>evidence('采样'));
click('openFile',()=>{if(!customName)el('step').click();else if(plane)files();else setSpace(!space)});
click('fileMenu',files);click('toggleSpace',()=>setSpace(!space));
click('expand',()=>toggleExpand(!enlarged));click('overlay',()=>toggleExpand(false));
click('zoomIn',()=>changeZoom(zoom*1.5));click('zoomOut',()=>changeZoom(zoom/1.5));click('zoomReset',()=>changeZoom(1));
click('sceneWd',inputWD);click('scenePose',pose);click('pose',pose);
click('finish',()=>setSpace(false));click('resetView',()=>viewer.resetView());
click('viewSelect',()=>{
 open('观察方向',Object.entries(viewNames).filter(([k])=>k!=='custom').map(([k,v])=>option(k,v,'',view===k)).join('')+(setup.face?option('clear','取消检测面','恢复工件初始机位'):'')+(!customName?option('ring','选中示例环形台阶','将拍摄相机对正该平面')+option('hole','选中示例盲孔底面','调节偏角可检查遮挡'):'') ,'short','cube');
 wireOptions(key=>{
   if(['clear','ring','hole'].includes(key))change({face:({ring:240,hole:188})[key]||null,tilt:0,yaw:0,x:0,y:0,focus:0});
   else viewer.setView(key);
   close()
 })
});
el('step').onchange=e=>{readStep(e.target.files[0]);e.target.value=''};
el('image').onchange=e=>{readImage(e.target.files[0]);e.target.value=''};
let drops=0;
window.addEventListener('dragenter',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();drops++;el('drop').hidden=false}});
window.addEventListener('dragleave',()=>{if(--drops<=0){drops=0;el('drop').hidden=true}});
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('drop',e=>{
 e.preventDefault();el('drop').hidden=true;drops=0;
 const f=e.dataTransfer.files[0];if(!f)return;
 if(sheet.open)close();if(enlarged)toggleExpand(false);
 if(/^image\/(png|jpeg|webp)$/.test(f.type))readImage(f);else readStep(f);
});
const compare=el('compare');
compare.onpointerdown=e=>{if(e.button===0){compare.setPointerCapture(e.pointerId);e.preventDefault();toggleCompare(true)}};
compare.onlostpointercapture=compare.onpointercancel=compare.onpointerup=()=>toggleCompare(false);
compare.oncontextmenu=e=>e.preventDefault();
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!e.repeat){
   if(sheet.open){e.preventDefault();close()}
   else if(enlarged)toggleExpand(false);else if(!el('dock').hidden)hideTools();else if(space)setSpace(false);
 }
 if(e.code==='Space'&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
   if(e.target.closest('input,select,textarea,[contenteditable=true]')||sheet.matches(':modal'))return;
   e.preventDefault();if(!e.repeat)toggleCompare(true);
 }
});
window.addEventListener('keyup',e=>{if(e.code==='Space')toggleCompare(false)});
window.addEventListener('blur',()=>{end();toggleCompare(false)});
document.addEventListener('visibilitychange',()=>{if(document.hidden)toggleCompare(false)});
render(false);sample(true);
