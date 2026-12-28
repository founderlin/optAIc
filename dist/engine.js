// Geometry units: mm, native px. Sensor pitch and the public q/qMax fields are µm.
import { cams, lenses, adjacency } from './catalog.js';
export { cams, lenses };
const byCam = new Map(cams.map(c => [c.id,c]));
const byLens = new Map(lenses.map(l => [l.id,l]));
const rows = adjacency.map(ids => new Set(ids.map(i => lenses[i].id)));
const deviceSet = {
  pilot:[cams.slice(0,2), lenses.slice(0,3)],
  extended:[cams.filter(c=>c.id!=='C04540'), lenses.filter(l=>l.id!=='L00083')]
};
export function isPaired(cameraId, lensId) {
  return rows[byCam.get(cameraId)?.group]?.has(lensId) ?? false;
}

// HIKROBOT datasheets, p. 3, no extension. WD and H/V values are in mm.
// Columns after WD correspond to 1.1" and 2/3" active-area formats, respectively.
// Do not interpolate beyond a sheet or silently apply its nominal format to different geometry.
const sheets = {
  L03912: {
    url:'2023/10/27/MVL-KF1628M-12MPE_datasheet_20231012.pdf',
    data:[
      [100,105.52,77.24,63.06,52.76],[150,149.63,109.52,89.42,74.81],
      [200,193.96,141.98,115.91,96.98],[250,239.66,175.42,143.22,119.83],
      [300,282.80,207.00,169.00,141.40],[350,321.36,235.23,192.05,160.68],
      [400,361.64,264.71,216.11,180.82],[450,405.16,296.56,242.12,202.58],
      [500,456.13,333.87,272.58,228.06],[550,490.97,359.38,293.40,245.49],
      [600,535.61,392.05,320.08,267.80],[650,579.51,424.18,346.31,289.75],
      [700,622.91,455.95,372.25,311.45],[800,707.00,517.50,422.50,353.50],
      [900,794.38,581.46,474.72,397.19],[1000,883.75,646.88,528.13,441.88]
    ]
  },
  L03917: {
    url:'2023/12/7/MVL-KF2528M-12MPE_datasheet_20221022.pdf',
    data:[
      [100,63.41,46.41,37.89,31.70],[150,92.00,67.34,54.87,45.91],
      [200,120.07,87.89,71.61,59.92],[250,147.59,108.03,88.02,73.65],
      [300,177.10,129.63,105.63,88.38],[350,205.34,150.30,122.46,102.46],
      [400,232.27,170.01,138.52,115.90],[450,262.38,192.05,156.48,130.93],
      [500,289.15,211.65,172.45,144.29],[550,314.85,230.46,187.78,157.11],
      [600,343.06,251.11,204.60,171.19],[650,370.90,271.48,221.20,185.08],
      [700,399.11,292.13,238.03,199.15],[800,454.11,332.39,270.83,226.60],
      [900,524.75,384.10,312.96,261.85],[1000,566.73,414.83,338.00,282.80]
    ]
  },
  L03922: {
    url:'2023/9/19/MVL-KF3528M-12MPE_datasheet_20221022.pdf',
    data:[
      [200,78.71,57.62,46.94,39.28],[250,98.39,72.02,58.68,49.10],
      [300,119.06,87.15,71.01,59.41],[350,141.68,103.71,84.50,70.70],
      [400,161.00,117.85,96.02,80.34],[450,181.64,132.96,108.33,90.64],
      [500,205.34,150.30,122.46,102.46],[550,221.38,162.04,132.03,110.47],
      [600,244.28,178.81,145.69,121.90],[650,267.33,195.67,159.43,133.40],
      [700,283.37,207.41,169.00,141.40],[800,329.49,241.18,196.51,164.42],
      [900,372.85,272.91,222.37,186.05],[1000,416.71,305.02,248.53,207.94]
    ]
  }
};
for(const l of lenses) if (sheets[l.id]) {
  l.sheetUrl='https://www.hikrobotics.com/en2/source/vision/document/'+sheets[l.id].url+'#page=3';
}
function sheetIndex(c,l,mode) {
  if (mode==='thin' || !sheets[l.id] || c.pitch!==3.45) return 0;
  if (c.nx===4096 && c.ny===3000) return 1;
  if (c.nx===2448 && c.ny===2048) return 3;
  return 0;
}
function field(c,l,d,mode) {
  const i=sheetIndex(c,l,mode);
  if(i) {
    const table=sheets[l.id].data;
    if(d>=table[0][0] && d<=table.at(-1)[0]) {
      const index=table.findIndex(row=>row[0]>=d);
      const b=table[index], a=table[index-1] || b;
      const exact=d===b[0], t=exact ? 1 : (d-a[0])/(b[0]-a[0]);
      const w=exact ? b[i] : a[i]+t*(b[i]-a[i]);
      const h=exact ? b[i+1] : a[i+1]+t*(b[i+1]-a[i+1]);
      return {w,h,source:exact?'厂表':'厂表插值',sourceUrl:l.sheetUrl,quality:2,
        sourceDetail:'海康规格书第 3 页 · '+(i===1?'1.1″':'2/3″')+' · 无接圈 · '+(exact?d:a[0]+'–'+b[0])+' mm'};
    }
  }
  const mag=mode==='thin'?null:(l.points||l.anchors)?.find(([wd])=>wd===d)?.[1];
  const q=mag ? c.pitch/mag : c.pitch*(d-l.f)/l.f;
  return {w:c.nx*q/1000,h:c.ny*q/1000,source:mag?'标称倍率':'薄透镜估算',sourceUrl:l.url,quality:mag?1:0,
    sourceDetail:mag?'图谱标称倍率 '+mag+'× · '+d+' mm':
    (i?'超出厂表范围 · ':l.points?'非标称工况 · ':'')+'按 u ≈ WD 估算，需核对主面和机械基准'};
}

const num=(v,alt=0)=>v===null || v===undefined || v==='' ? alt : Number(v);
const fmt=(v,n=2)=>Number(v.toFixed(n)).toString();
const ceil=v=>Math.ceil(v-1e-9);
const floor=v=>Math.floor(v+1e-9);
const fits=(a,b)=>a+1e-10>=b;
function target(r) {
  const w=num(r.w)+2*num(r.tolX), h=num(r.h)+2*num(r.tolY);
  const maxQ=num(r.qMax,Infinity);
  const q=Math.min(maxQ, r.feature>0 && r.pixels>0 ? r.feature*1000/r.pixels : Infinity);
  return {w,h,q,qy:maxQ,min:num(r.min,1),max:num(r.max,10000),nx:num(r.nx),ny:num(r.ny),
    feature:num(r.feature),needX:Math.max(num(r.nx),ceil(1000*w/q)),
    needY:Math.max(num(r.ny),ceil(1000*h/q))};
}
function validLensDistance(l,wd) {
  return wd>=l.min && (!l.max || wd<=l.max) && (!l.points || l.points.some(p=>p[0]===wd));
}
function validAperture(l,n) {return n>=l.stops[0] && n<=l.stops.at(-1)}
function rangeFor(c,l,t,mode,offset) {
  // Solve each affine segment before snapping to 1 mm. Preserve discontinuities at
  // the endpoints of vendor data and accept isolated nominal distances individually.
  const lo=Math.max(l.min,l.min-offset,t.min), hi=Math.min(l.max??Infinity,(l.max??Infinity)-offset,t.max);
  if(lo>hi || c.nx<t.nx || c.ny<t.ny) return [];
  const maxW=t.q*c.nx/1000, maxH=t.qy*c.ny/1000;
  if(!fits(maxW,t.w) || !fits(maxH,t.h)) return [];
  const result=[];
  const add=(a,b)=>{
    a=ceil(Math.max(a,lo)); b=floor(Math.min(b,hi));
    if(a<=b) result.push([a,b]);
  };
  const point=d=>{
    if(d<lo || d>hi || !validLensDistance(l,d+offset)) return;
    const {w,h}=field(c,l,d,mode);
    if(fits(w,t.w) && fits(h,t.h) && fits(maxW,w) && fits(maxH,h)) add(d,d);
  };
  if(l.points) {
    for (const [d] of l.points) point(d);
    return result;
  }
  const i=sheetIndex(c,l,mode);
  let thinStart=lo, thinEnd=hi;
  if(i) {
    const table=sheets[l.id].data;
    for(let j=1;j<table.length;j++) {
      const a=table[j-1], b=table[j];
      if(a[0]>hi || b[0]<lo) continue;
      const dx=(b[0]-a[0])/(b[i]-a[i]), dy=(b[0]-a[0])/(b[i+1]-a[i+1]);
      add(Math.max(a[0],a[0]+(t.w-a[i])*dx,a[0]+(t.h-a[i+1])*dy),
          Math.min(b[0],a[0]+(maxW-a[i])*dx,a[0]+(maxH-a[i+1])*dy));
    }
    thinStart=Math.max(thinStart, table.at(-1)[0]+1);
  } else if (l.anchors && mode!=='thin') {
    for(const [d] of l.anchors) {
      point(d);
      if(d===l.min) thinStart=Math.max(thinStart,d+1);
      if(d===l.max) thinEnd=Math.min(thinEnd,d-1);
    }
  }
  const qMin=Math.max(1000*t.w/c.nx,1000*t.h/c.ny);
  add(Math.max(thinStart,l.f*(1+qMin/c.pitch)),Math.min(thinEnd,l.f*(1+t.q/c.pitch)));
  if(result.length<2) return result;
  const merged=[];
  for(const pair of result.sort((a,b)=>a[0]-b[0])) {
    const last=merged.at(-1);
    if(last && last[1]+1>=pair[0]) last[1]=Math.max(last[1],pair[1]);
    else merged.push(pair);
  }
  return merged;
}
function depth(c,l,setup) {
  const d=setup.wd+num(setup.focus);
  if(d<=l.f || !validAperture(l,setup.aperture)) return {near:null,far:null,dof:null,workingF:null};
  const m=(c.nx*c.pitch/1000)/field(c,l,d,setup.mode).w;
  const workingF=setup.aperture*(1+m);
  const half=workingF*c.pitch/(1000*m*m);
  const near=d/(1+half/d), far=half<d ? d/(1-half/d) : Infinity;
  return {near,far,dof:far-near,workingF};
}
function resolutionMessage(t,c) {
  const qMin=Math.max(1000*t.w/c.nx,1000*t.h/c.ny);
  return '至少需 '+t.needX+' × '+t.needY+' px。'+
    (qMin>t.q?'当前相机拍全时采样间距至少 '+fmt(qMin,3)+' μm/px，换焦段无法解决。':'请放宽分辨率限制。');
}
export function evaluate(setup,req={}) {
  const c=byCam.get(setup.cam),l=byLens.get(setup.lens);
  if(!c || !l) throw new RangeError('型号不在试点设备目录内');
  const t=target(req), wd=Number(setup.wd), offset=num(setup.focus);
  const mount=c.mount===l.mount, circle=l.circle==null ? null : fits(l.circle,c.diag);
  const paired=isPaired(c.id,l.id);
  const install=wd>=t.min && wd<=t.max;
  const focusOK=validLensDistance(l,wd) && validLensDistance(l,wd+offset);
  const apertureOK=validAperture(l,setup.aperture);
  const resolution=c.nx>=t.needX && c.ny>=t.needY;
  const locks=(!req.cam || req.cam===c.id) && (!req.lens || req.lens===l.id);
  const f=field(c,l,wd,setup.mode);
  if(wd<=l.f) { f.w=0; f.h=0; f.sourceDetail='工作距离应大于焦距'; }
  const q=f.w*1000/c.nx,qY=f.h*1000/c.ny;
  const px=t.feature>0 && q>0 ? t.feature*1000/q : null;
  const cover=fits(f.w,t.w) && fits(f.h,t.h);
  const sampling=q>0 && fits(t.q,q) && fits(t.qy,qY);
  const ranges=mount && circle!==false && locks && apertureOK && resolution ?
    rangeFor(c,l,t,setup.mode,offset) : [];
  const range=ranges.find(([a,b])=>a<=wd && b>=wd) || ranges[0] || null;
  const pass=cover && sampling && install && focusOK && apertureOK && mount && circle===true && resolution && locks && paired;
  let deficit='';
  if (!mount) deficit='卡口不匹配，请更换器材';
  else if (circle===false) deficit='像圈直径不足 '+fmt(c.diag-l.circle)+' mm';
  else if (!paired) deficit='图谱无配对记录，兼容性待核';
  else if (!locks) deficit='当前型号与限定器材不符';
  else if (!apertureOK) deficit='光圈超出镜头规格，请调至 '+l.apertureSpec;
  else if (!resolution) deficit=resolutionMessage(t,c);
  else if (!focusOK && l.points) deficit='仅支持 '+l.points.map(p=>p[0]).join('、')+' mm 标称工况';
  else if (!focusOK) deficit='超出对焦范围，请检查工作距离与焦点偏移';
  else if (!install) deficit='工作距离超出安装区间';
  else if (!cover) deficit=['宽','高'].map((s,i)=>[s,[t.w-f.w,t.h-f.h][i]]).filter(([,d])=>d>1e-10).map(([s,d])=>s+'度差 '+(d<0.01?'<0.01':fmt(d))+' mm').join('，');
  else if (!sampling) deficit=q>t.q && px!=null && req.pixels>px ? '特征采样不足 '+fmt(req.pixels-px,4)+' px':'采样间距超限';
  else if (circle===null) deficit='缺少像圈直径，需核对规格';
  if(range && (!cover || !sampling || !install || !focusOK)) {
    if(wd<range[0]) deficit+='，拉远至 '+range[0]+' mm';
    else if(wd>range[1]) deficit+='，靠近至 '+range[1]+' mm';
  }
  return {...f,...depth(c,l,setup),q,qY,px,cover,sampling,circle,mount,install,focusOK,apertureOK,paired,resolution,locks,
    range,ranges,pass,deficit,targetW:t.w,targetH:t.h,qLimit:t.q,needX:t.needX,needY:t.needY};
}

function compareRank(a,b) {
  for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]<b[i] ? -1 : 1;
  return 0;
}
function nearestStop(l,n) {
  if(validAperture(l,n)) return n;
  return l.stops.reduce((a,b)=>Math.abs(b-n)<Math.abs(a-n)?b:a);
}
const separation=(range,t)=>Math.max(0,range[0]-t.max,t.min-range[1]);
export function recommend(setup,req={}) {
  const t=target(req);
  if(!(t.w>0 && t.h>0 && t.q>0 && t.min>=0 && t.max>=t.min))
    return {error:'请检查视野、采样要求和安装距离上下限。'};
  if((req.cam && !byCam.has(req.cam)) || (req.lens && !byLens.has(req.lens)))
    return {error:'限定型号不在本次检索范围内，请重新选择。'};
  const [poolC,poolL]=deviceSet[req.scope] || deviceSet.pilot;
  const current=byCam.get(setup.cam);
  const cameraList=req.cam?[byCam.get(req.cam)]:[...poolC];
  if (!req.cam && current?.id==='C04540') cameraList.push(current);
  // Collapse identical sensor/mount/adjacency profiles, preferring the selected camera.
  const unique=new Map();
  for(const c of cameraList) {
    const key=[c.nx,c.ny,c.pitch,c.mount,c.group].join('/');
    const prev=unique.get(key);
    if(!prev || c===current || (prev!==current && c.id<prev.id)) unique.set(key,c);
  }
  const offset=num(setup.focus);
  let resolutionAvailable=false, compatible=false, closest=null, best=null;
  let nearest=Infinity, easiest=null;
  for(const c of unique.values()) {
    const qMin=Math.max(1000*t.w/c.nx,1000*t.h/c.ny);
    const qDelta=Math.max(qMin/t.q,t.nx/c.nx,t.ny/c.ny);
    if(qDelta<nearest) { nearest=qDelta; easiest=c; }
    if(c.nx<t.needX || c.ny<t.needY) continue;
    resolutionAvailable=true;
    const candidates=req.lens?[byLens.get(req.lens)]:c.id==='C04540'?[...poolL,byLens.get('L00083')]:poolL;
    for(const l of candidates) {
      if(c.mount!==l.mount || l.circle==null || !fits(l.circle,c.diag) || !isPaired(c.id,l.id)) continue;
      compatible=true;
      const aperture=nearestStop(l,num(setup.aperture,4));
      const all=rangeFor(c,l,t,setup.mode,offset);
      if(!all.length) {
        if(!best) {
          const unrestricted=rangeFor(c,l,{...t,min:1,max:Infinity},setup.mode,offset);
          for(const range of unrestricted) {
            const dist=separation(range,t);
            if(!closest || dist<closest.dist) closest={range,dist};
          }
        }
        continue;
      }
      for(const [wd,end] of all) {
        const f=field(c,l,wd,setup.mode);
        const rank=[Number(c!==current),-f.quality,Number(l.id!==setup.lens),
          Number(c.id==='C04540' && l.id!=='L00083'),f.w*f.h,-(end-wd),c.nx*c.ny,c.id,l.id];
        if(best && compareRank(rank,best.rank)>=0) continue;
        const trial={...setup,cam:c.id,lens:l.id,wd,aperture};
        const result=evaluate(trial,req);
        if(result.pass) best={setup:trial,result,rank};
      }
    }
  }
  if(best) {
    const candidate=best.setup, r=best.result;
    const cameraChanged=setup.cam!==candidate.cam, lensChanged=setup.lens!==candidate.lens;
    let reason='';
    if(cameraChanged && current && (current.nx<t.needX || current.ny<t.needY))
      reason='当前分辨率不足，至少需 '+t.needX+' × '+t.needY+' px。';
    else if(lensChanged && current && !cameraChanged && byLens.get(setup.lens)?.circle<current.diag)
      reason='原镜头像圈不足，建议换用 '+byLens.get(candidate.lens).circle+' mm 像圈。';
    else if(!cameraChanged && !lensChanged) reason='保留当前相机和镜头。';
    else if(!cameraChanged) reason='保留当前相机，按安装区间换镜头。';
    const dx=r.w-t.w,dy=r.h-t.h;
    reason+=r.source+'，'+(dx<=dy?'横向':'纵向')+'总余量 '+fmt(Math.max(0,Math.min(dx,dy)),3)+' mm，请试拍复核。';
    return {setup:candidate,result:r,reason};
  }
  if(!resolutionAvailable) return {error:resolutionMessage(t,easiest)};
  if(!compatible) {
    if(req.cam && req.lens) {
      const c=byCam.get(req.cam), l=byLens.get(req.lens);
      if(c.mount!==l.mount) return {error:'限定器材卡口不匹配，请换用 '+c.mount+' 口镜头。'};
      if(l.circle<c.diag) return {error:'像圈不足，需直径至少 '+fmt(Math.ceil(c.diag*1000)/1000,3)+' mm 的镜头。'};
    }
    return {error:'满足分辨率的相机未找到兼容配对，请放宽器材限制或扩大目录。'};
  }
  if(closest) {
    const [a,b]=closest.range;
    return {error:'安装距离受限，'+(a>t.max?'上限至少增至 '+a:'下限需降至 '+b)+' mm。'};
  }
  return {error:'可选工况内没有同时满足覆盖和采样的整毫米位置，请检查焦点偏移、镜头行程与采样要求。'};
}
