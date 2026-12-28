import fs from 'node:fs';
import {createViewer} from '../dist/viewer.js';
import {loadSample} from '../dist/cad.js';
const canvases=[];
globalThis.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}};
globalThis.document={createElement(){
 const canvas={style:{},ctx:new Proxy({
  createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},
  putImageData(data){this.image=data.data.slice()}
 },{get(a,n){return a[n]||(()=>{})}}),
 getContext(){return this.ctx},events:{},addEventListener(n,fn){this.events[n]=fn},
 setAttribute(){},removeEventListener(){},remove(){},setPointerCapture(){},
 getBoundingClientRect(){return {left:0,top:0,width:this.host.clientWidth,height:this.host.clientHeight}}};
 canvases.push(canvas);return canvas;
}};
let request=1;const requests=new Map();
globalThis.requestAnimationFrame=fn=>{requests.set(request,fn);return request++};
globalThis.cancelAnimationFrame=id=>requests.delete(id);
function tick(){for(const [id,fn] of requests){requests.delete(id);fn()}}
globalThis.fetch=url=>({ok:true,arrayBuffer:()=>new Uint8Array(fs.readFileSync(url)).buffer});
const sample=await loadSample();
const host=(w,h)=>({clientWidth:w,clientHeight:h,append(canvas){canvas.host=this}});
const sel=[],focal=[];
const viewer=createViewer({center:host(408,408),preview:host(381,279),onFace:i=>sel.push(i),onFocus:(n,h)=>focal.push([n,h]),onWarning:console.warn});

import assert from 'node:assert/strict';
const opts={wd:378,aperture:4,focus:0,tilt:0,yaw:0,x:0,y:0,face:240};
const r={w:220.4208,h:161.3376,nx:4096,ny:3000,near:375,far:381};
const req={feature:.22,pixels:4};
const update=(patch={})=>viewer.update({...opts,...patch},r,req);
const inspect=(patch={})=>viewer.inspect({...opts,...patch},r,req);
const at=(id,x,y)=>{const c=canvases[id],e={pointerId:1,button:0,clientX:x*c.host.clientWidth,clientY:y*c.host.clientHeight};c.events.pointerdown(e);c.events.pointerup(e)};
assert.equal(viewer.load(sample).faces,257);
const ring=update();
assert.equal(ring.occluded,0);
assert.equal(ring.clipped,0);
assert.equal(ring.inFocus,true);
assert(Math.abs(ring.px-4.088)<.001);
assert.deepEqual(ring,inspect());
const deep=inspect({face:188,tilt:15});
assert(deep.occluded>.7&&deep.occluded<.8);
assert.equal(inspect({face:188}).occluded,0);
assert.equal(inspect({face:188,x:-200}).clipped,1);
assert.equal(inspect({face:188,x:-200}).occluded,0);
assert.equal(inspect({tilt:15}).inFocus,false);
tick();
const sensorBefore=canvases[1].ctx.image.slice();
at(0,.647,.5);
assert.equal(sel.at(-1),240);
viewer.setView('top');tick();
at(0,.65,.5);
assert.equal(sel.at(-1),240);
assert.deepEqual(canvases[1].ctx.image,sensorBefore);
at(1,.71,.5);
assert.equal(focal.at(-1)[0],0);
at(1,.79,.68);
assert(Math.abs(focal.at(-1)[0]-11.8)<.1);
viewer.setEnlarged(true);
assert.equal(viewer.setZoom(9),9);tick();
viewer.setEnlarged(false);tick();
const shifted=sample.meshes[0].positions.map((v,i)=>i%3===0?v+225:v);
assert.equal(viewer.load({meshes:[...sample.meshes,{...sample.meshes[0],positions:shifted}]}).faces,514);
assert.equal(update({face:497}).occluded,0);
assert.equal(update({face:497}).visible,1);
assert.equal(update({face:497}).width.toFixed(1),'100.2');
assert.throws(()=>viewer.load({meshes:[]}));
assert.equal(update({face:497}).visible,1);
viewer.destroy();
console.log('PASS observer, exact B-rep face, native scale, tilt, occlusion, focus, crop, repeated instance and invalid replacement');
