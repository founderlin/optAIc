// Bounded, explicit second pass for a selected planar face. A failed probe is
// not proof that the whole catalog is infeasible. Preserve the original warning.
import { cams, lenses, evaluate, isPaired } from './engine.js';

const camMap=new Map(cams.map(c=>[c.id,c]));
const lensMap=new Map(lenses.map(l=>[l.id,l]));
function visibleEnough(g,req){
  if(!g || g.clipped!==0 || g.occluded!==0) return false;
  if(req.feature>0 && req.pixels>0 && !(g.px>=req.pixels-1e-9)) return false;
  if(req.qMax>0 && !((g.qWorst??g.q)<=req.qMax+1e-9)) return false;
  return true;
}
export function improve(p,req,inspect){
  if(!p?.setup || !p.warning || !p.local || typeof inspect!=='function') return p;
  const s=p.setup,g=p.local;
  const cam=camMap.get(s.cam),lens=lensMap.get(s.lens);
  if(!cam || !lens || !Number.isFinite(g.near) || !Number.isFinite(g.far)) return p;
  let probes=0, combinations=0;
  const tried=new Set();
  // For a fixed orientation and aim, depth bounds translate by exactly ΔWD.
  // Aperture changes depth limits but leaves coverage, projection and occlusion intact.
  function tryDistance(c,l,wd,aperture){
    const key=[c.nx,c.ny,c.pitch,l.id,wd].join('/');
    if(tried.has(key) || probes>=8) return;
    tried.add(key);
    const a=g.near+wd-s.wd,b=g.far+wd-s.wd;
    const stops=[aperture,...l.stops.filter(n=>n>aperture)];
    for(const n of stops){
      const setup={...s,cam:c.id,lens:l.id,wd,aperture:n};
      const result=evaluate(setup,req);
      if(!result.pass || result.near==null || result.far==null) return;
      if(result.near>a+1e-8 || result.far<b-1e-8) continue;
      probes++;
      const local=inspect(setup,{...result,nx:c.nx,ny:c.ny},req);
      if(!visibleEnough(local,req) || local.inFocus!==true) return;
      const how=c.id!==s.cam?'换用相机后':l.id!==s.lens?'换用镜头后':wd!==s.wd?'调整工作距离后':'收小光圈后';
      return {setup,result,local,reason:how+'，检测面在景深估算范围内，采样满足要求。未发现出画或遮挡，请实拍复核。'};
    }
  }
  if(visibleEnough(g,req) && g.inFocus===false){
    const hit=tryDistance(cam,lens,s.wd,s.aperture);
    if(hit) return hit;
  }
  const extended=req.scope==='extended';
  const cameraList=[cam],lensList=[lens];
  const keys=new Set([cam.nx+'/'+cam.ny+'/'+cam.pitch+'/'+cam.group]);
  if(!req.cam){
    const pool=(extended?cams:cams.slice(0,2)).filter(c=>c.id!=='C04540' && c.nx>=p.result.needX && c.ny>=p.result.needY);
    // For local undersampling try greater pixel counts first, without changing the pose.
    pool.sort((a,b)=>b.nx-a.nx || b.ny-a.ny);
    for(const c of pool){
      const id=c.nx+'/'+c.ny+'/'+c.pitch+'/'+c.group;
      if(keys.has(id)) continue;
      keys.add(id);cameraList.push(c);
    }
  }
  if(!req.lens){
    if(cam.id==='C04540' && lens.id!=='L00083') lensList.push(lensMap.get('L00083'));
    const other=(extended?lenses:lenses.slice(0,3)).filter(l=>l!==lens && l.id!=='L00083');
    // Explore the two other sheet-backed pilot lenses before equivalent catalog variants.
    other.sort((a,b)=>Number(!!b.sheetUrl)-Number(!!a.sheetUrl) || b.f-a.f);
    lensList.push(...other);
  }
  const geometryProblem=g.clipped>0 || g.occluded>0;
  for(const c of cameraList){
    let cameraTries=0;
    for(const l of lensList){
      if(probes>=8 || combinations>=120) return p;
      if(!isPaired(c.id,l.id) || (l.id==='L00083' && c.id!=='C04540' && !req.lens)) continue;
      if(cameraTries>=12 || (c===cam && probes>=5)) break;
      cameraTries++;combinations++;
      const n=l.stops.includes(s.aperture)?s.aperture:l.stops.find(v=>v>=s.aperture)??l.stops.at(-1);
      const base=evaluate({...s,cam:c.id,lens:l.id,aperture:n},req);
      for(const [lo,hi] of base.ranges){
        const mid=Math.floor((lo+hi)/2);
        const candidates=geometryProblem?[hi,mid,lo]:[lo,mid,hi];
        for(const wd of candidates){
          if(wd===s.wd && l===lens && c===cam) continue;
          const hit=tryDistance(c,l,wd,n);
          if(hit) return hit;
          if(probes>=8) return p;
        }
      }
    }
  }
  return p;
}
