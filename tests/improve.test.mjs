import assert from 'node:assert/strict';
import test from 'node:test';
import {improve} from '../dist/improve.js';
import {recommend} from '../dist/engine.js';
const req={w:220,h:160,feature:.22,pixels:4,min:100,max:1000,scope:'pilot'};
const setup={cam:'C05781',lens:'L03917',wd:400,aperture:4,focus:0,face:8,tilt:4,x:2,y:1};
function local(s,r,h=13){
  return {clipped:0,occluded:0,q:r.q,px:r.px,near:s.wd-h,far:s.wd+h,
    inFocus:r.near<=s.wd-h && r.far>=s.wd+h};
}
test('Only one real recheck for the F4 → F16 depth-of-field change',()=>{
  const p=recommend(setup,req);
  p.local=local(p.setup,p.result);p.warning='超出景深';
  let checks=0;
  const q=improve(p,req,(s,r)=>{checks++;assert.equal(r.nx,4096);return local(s,r)});
  assert.equal(checks,1);assert.equal(q.setup.aperture,16);
  assert.deepEqual(q.setup,{...p.setup,aperture:16});
  assert.equal(p.setup.aperture,4);assert.equal(p.warning,'超出景深');
  assert.equal(q.local.inFocus,true);assert.equal(q.warning,undefined);
});
test('Try a longer WD within the same feasible interval for clipping',()=>{
  const p=recommend(setup,req);
  const inspect=(s,r)=>({...local(s,r,1),clipped:s.wd<385?.1:0});
  p.local=inspect(p.setup,p.result);p.warning='出画';
  const q=improve(p,req,inspect);
  assert.equal(q.setup.wd,387);assert.equal(q.setup.lens,p.setup.lens);
});
test('Alternate focal length can pass, locked camera and lens are respected',()=>{
  const p=recommend(setup,req);
  const inspect=(s,r)=>({...local(s,r,1),occluded:s.lens==='L03922'?0:.02});
  p.local=inspect(p.setup,p.result);p.warning='遮挡';
  const q=improve(p,req,inspect);
  assert.equal(q.setup.lens,'L03922');
  assert.equal(improve(p,{...req,cam:setup.cam,lens:setup.lens},inspect),p);
});
test('Bound checks and retain warning on a failed search, missing data or no proposal',()=>{
  const p=recommend(setup,req);
  p.local={...local(p.setup,p.result,1),occluded:.1};p.warning='遮挡';
  let count=0;
  const inspect=(s,r)=>{count++;return {...local(s,r,1),occluded:.1}};
  assert.equal(improve(p,{...req,scope:'extended'},inspect),p);
  assert.ok(count<=8);
  for(const skip of [{error:'无匹配'},{...p,local:null},{...p,warning:''}]){
    assert.equal(improve(skip,req,()=>assert.fail('must not inspect')),skip);
  }
});
