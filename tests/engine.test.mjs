// node --test engine.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { cams, lenses, evaluate, recommend, isPaired } from '../dist/engine.js';

const req=Object.freeze({w:220,h:160,feature:0.22,pixels:4,min:100,max:1000,scope:'pilot'});
const setup=Object.freeze({cam:'C05781',lens:'L03917',wd:400,mode:'auto',aperture:4,focus:0});
const at=(wd,mode='auto')=>evaluate({...setup,wd,mode},req);
const approx=(value,expected,eps=1e-8)=>assert.ok(Math.abs(value-expected)<eps, value+' ≠ '+expected);

test('The 444 × 85 pilot has exactly 25,282 Circle edges; extras are explicit',()=>{
  const hC=cams.filter(c=>c.brand.startsWith('海康')),hL=lenses.filter(l=>l.brand.startsWith('海康'));
  assert.deepEqual([hC.length,hL.length],[444,85]);
  assert.equal(hC.reduce((n,c)=>n+hL.filter(l=>isPaired(c.id,l.id)).length,0),25282);
  for(const c of cams)for(const l of lenses) {
    assert.equal(isPaired(c.id,l.id), c.mount===l.mount && c.diag<=l.circle);
  }
});
test('T01 1280 × 1024 target must fit BOTH axes; exact theoretical minimum is 75 × 60',()=>{
  const c=cams.find(c=>c.nx===1280 && c.ny===1024);
  const wd=25*(1+60000/(1024*c.pitch));
  const input={...setup,cam:c.id,wd,mode:'thin'};
  const t={w:70,h:60,qMax:60};
  const r=evaluate(input,t);
  approx(r.w,75);approx(r.h,60);
  assert.equal(r.cover,true);
  const tooShort=evaluate({...input,wd:wd-1},t);
  assert.ok(tooShort.w>70 && tooShort.h<60 && !tooShort.cover);
});
test('T02 414 fails, 415–423 pass, 424 fails despite apparently rounded 4.00 px',()=>{
  for(let d=414; d<=424; d++){
    const r=at(d,'thin');
    assert.deepEqual(r.range,[415,423]);
    assert.equal(r.pass,d>=415&&d<=423);
  }
  assert.equal(at(424,'thin').px.toFixed(2),'4.00');
  assert.ok(at(424,'thin').px<4);
  assert.equal(recommend({...setup,mode:'thin'},req).setup.wd,415);
});
test('T03 compare SQLite K57813917037, nominal table and interpolation',()=>{
  const thin=at(400,'thin');
  approx(thin.w,211.968);approx(thin.h,155.25);approx(thin.q,51.75);
  approx(thin.near,396.71519815924148);approx(thin.far,403.33965232121966);
  approx(thin.workingF,4.2666666667);approx(thin.dof,6.6244541619782194);
  assert.ok(!thin.cover && thin.sampling && thin.deficit.includes('拉远'));
  const table=at(400);
  assert.ok(table.cover && !table.sampling && table.deficit.includes('靠近'));
  assert.equal(table.source,'厂表');assert.match(table.sourceUrl,/20221022.pdf#page=3/);
  approx(table.w,232.27);approx(table.h,170.01);
  assert.equal(at(415).source,'厂表插值');approx(at(415).w,241.303);approx(at(415).h,176.622);
  assert.equal(at(415).px.toFixed(2),'3.73');
  for(let wd=377;wd<=388;wd++) {
    assert.deepEqual(at(wd).range,[378,387]);
    assert.equal(at(wd).pass,wd>=378 && wd<=387);
  }
  const rec=recommend(setup,req);
  assert.deepEqual(rec.setup,{...setup,wd:378});
  approx(rec.result.w,220.4208);approx(rec.result.h,161.3376);
  assert.equal(rec.result.px.toFixed(2),'4.09');
  assert.equal(at(1001).source,'薄透镜估算');
  assert.ok(!at(99).focusOK);
});
test('T05 no edge, independently verify circle and recommend C04540 + L00083',()=>{
  const testSetup={...setup,cam:'C04540'};
  const r=evaluate(testSetup,req);
  assert.ok(!r.paired && !r.circle && !r.pass);
  assert.match(r.deficit,/像圈/);
  for(const scope of ['pilot','extended']) {
    for(const cam of [null,'C04540']){
      const rec=recommend(testSetup,{...req,cam,scope});
      assert.equal(rec.setup.cam,'C04540');
      assert.equal(rec.setup.lens,'L00083');
      assert.equal(rec.setup.wd,458);
      assert.ok(rec.result.paired && rec.result.circle && rec.result.pass);
    }
  }
  assert.match(recommend(setup,{...req,cam:'C04540',lens:'L03917'}).error,/像圈/);
});
test('Camera resolution lower bound and minimum mechanical relaxation',()=>{
  const low={...setup,cam:'C06027'};
  assert.match(recommend(low,{...req,cam:low.cam}).error,/4000 × 2910/);
  assert.equal(recommend(low,req).setup.cam,'C05781');
  assert.match(recommend(setup,{...req,lens:setup.lens,max:370}).error,/378/);
  assert.match(recommend(setup,{...req,lens:setup.lens,min:398}).error,/387/);
  const spacing={...req,feature:null,pixels:null,qMax:55,tolX:0.25};
  const ans=recommend(setup,spacing);
  assert.equal(ans.setup.wd,379);
  assert.equal(ans.result.px,null);
  assert.equal(ans.result.targetW,220.5);
});
test('Nominal-only lens cannot introduce fictitious intermediate working distances',()=>{
  const s={...setup,lens:'L03763',wd:153};
  const t={w:10,h:10,qMax:150};
  const r=evaluate(s,t);
  assert.equal(r.focusOK,false);
  assert.deepEqual(r.ranges,[[52,52],[152,152],[546,546]]);
  assert.equal(evaluate({...s,wd:152},t).source,'标称倍率');
});
test('F-number and focus-offset geometry remain independent of field of view',()=>{
  const a=evaluate(setup,req), b=evaluate({...setup,aperture:8},req), c=evaluate({...setup,focus:10},req);
  assert.equal(a.w,b.w);assert.equal(a.h,c.h);assert.equal(a.px,c.px);
  assert.ok(b.dof>a.dof && c.near>a.near && c.far>a.far);
});
test('Full 2 × 3 interval solution agrees with exhaustive per-mm evaluation across inputs',()=>{
  for(const c of cams.slice(0,2))for(const l of lenses.slice(0,3))for(const mode of ['thin','auto']) {
    for(const t of [req,{w:60,h:45,qMax:40,min:80,max:1120},{w:192,h:120,feature:.5,pixels:5,tolY:1,min:85,max:1120},
        {w:415,h:291,feature:.55,pixels:3,min:700,max:1230}]) {
      const s={...setup,cam:c.id,lens:l.id,mode};
      const intervals=evaluate(s,t).ranges;
      let first=null;
      for(let d=t.min;d<=t.max;d++) {
        const r=evaluate({...s,wd:d},t);
        assert.equal(intervals.some(([lo,hi])=>lo<=d && d<=hi),r.pass,c.id+' '+l.id+' '+d+' '+mode);
        if(r.pass && first===null) first=d;
      }
      const ans=recommend(s,{...t,cam:c.id,lens:l.id});
      assert.equal(ans.setup?.wd??null,first);
    }
  }
});
