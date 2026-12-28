// Millimetre scene. The observer and inspection camera share read-only triangles.
// No GPU or browser extensions required. Screen pixels are never used as sensor pixels.
const DEG = Math.PI / 180, TAU = Math.PI * 2;
const clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));
const add = (a,b) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul = (a,v) => [a[0]*v,a[1]*v,a[2]*v];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = (a) => mul(a,1/(Math.sqrt(dot(a,a))||1));
const vertex = (p,i) => [p[i],p[i+1],p[i+2]];
const X=[1,0,0],Y=[0,1,0],Z=[0,0,1];
const basis = (normal) => {
  const right = unit(cross(Math.abs(normal[2])>.7 ? Y : Z,normal));
  return {right,up:cross(normal,right),normal};
};

function prepare({meshes}) {
  let vertices=0,count=0;
  for(const m of meshes){
    if(!m.indices?.length || m.indices.length%3 || !m.positions?.length || m.positions.length%3)
      throw Error('三角网格不完整，未替换工件');
    vertices+=m.positions.length; count+=m.indices.length;
  }
  if(!count) throw Error('没有可用的三角网格');
  const vertexNormals=meshes.every(m=>m.normals?.length===m.positions.length) ? new Float32Array(vertices):null;
  const p=new Float32Array(vertices), idx=new Uint32Array(count);
  const ids=new Int32Array(count/3), normals=new Float32Array(count), areas=new Float32Array(count/3);
  const faces=[null], min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  let v=0,k=0;
  for(const m of meshes){
    p.set(m.positions,v);
    if(vertexNormals)vertexNormals.set(m.normals,v);
    for(let i=0;i<m.positions.length;i++){
      const j=i%3,n=m.positions[i];
      if(!Number.isFinite(n))throw Error('工件含无效坐标');
      if(n<min[j])min[j]=n;
      if(n>max[j])max[j]=n;
    }
    for(let i=0;i<m.indices.length;i++){
      if(m.indices[i]*3>=m.positions.length)throw Error('工件面索引越界');
      idx[k+i]=v+3*m.indices[i];
    }
    for(const f of m.faces || []){
      const first=k/3+f.first,last=k/3+f.last;
      if(first<k/3 || last>=(k+m.indices.length)/3 || last<first)continue;
      const id=faces.length;
      faces.push({id,first,last,name:m.name});
      ids.fill(id,first,last+1);
    }
    v+=m.positions.length;k+=m.indices.length;
  }
  const size=sub(max,min),mid=mul(add(min,max),.5),span=Math.hypot(...size);
  if(!(span>1e-8)) throw Error('工件几何尺寸无效');
  for(let i=0;i<p.length;i++)p[i]-=mid[i%3];
  for(let i=0;i<count;i+=3){
    const a=idx[i],b=idx[i+1],c=idx[i+2];
    const ax=p[b]-p[a],ay=p[b+1]-p[a+1],az=p[b+2]-p[a+2];
    const bx=p[c]-p[a],by=p[c+1]-p[a+1],bz=p[c+2]-p[a+2];
    const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;
    const l=Math.sqrt(x*x+y*y+z*z);
    if(l>0){
      normals[i]=x/l;normals[i+1]=y/l;normals[i+2]=z/l;
      areas[i/3]=l*.5;
    }
  }
  const whole={...basis(Z),id:0,planar:true,origin:[0,0,size[2]*.5],size};
  return {p,idx,ids,vertexNormals,normals,areas,faces,size,span,whole,tree:null};
}

// Area-weighted normal and maximum plane error over every triangle in a B-rep face.
function faceFrame(model,id) {
  const f=model.faces[id];
  if(!f)return model.whole;
  if(f.frame)return f.frame;
  const {idx,p,normals,areas,span}=model;
  let n=[0,0,0],area=0;
  for(let i=f.first;i<=f.last;i++) {
    n=add(n,mul(vertex(normals,i*3),areas[i])); area+=areas[i];
  }
  const normal=unit(n), frame=basis(normal), axes=[frame.right,frame.up,normal];
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  let consistent=dot(normal,normal)>.99;
  for(let i=f.first;i<=f.last;i++) {
    if(areas[i]>area*1e-9 && dot(normal,vertex(normals,i*3))<.99995)consistent=false;
    for(let j=i*3;j<i*3+3;j++) {
      const v=vertex(p,idx[j]);
      for(let a=0;a<3;a++) {
        const x=dot(axes[a],v);
        if(x<min[a])min[a]=x;
        if(x>max[a])max[a]=x;
      }
    }
  }
  const size=sub(max,min),planar=consistent && size[2]<Math.max(1e-5,span*1e-5);
  const origin=axes.reduce((o,axis,i)=>add(o,mul(axis,(min[i]+max[i])*.5)),[0,0,0]);
  return f.frame={...frame,origin,planar,id,size,area,first:f.first,last:f.last};
}

function shot(frame,s,r) {
  const tilt=(s.tilt||0)*DEG,yaw=(s.yaw||0)*DEG;
  const right=sub(mul(frame.right,Math.cos(yaw)),mul(frame.normal,Math.sin(yaw)));
  const forward=add(mul(frame.normal,Math.cos(yaw)),mul(frame.right,Math.sin(yaw)));
  const normal=sub(mul(forward,Math.cos(tilt)),mul(frame.up,Math.sin(tilt)));
  const up=cross(normal,right);
  const target=add(frame.origin,add(mul(frame.right,+s.x||0),mul(frame.up,+s.y||0)));
  const wd=+s.wd,eye=add(target,mul(normal,wd));
  const w=+r.w,h=+r.h,nx=+r.nx||w*1000/r.q||4096,ny=+r.ny||nx*h/w;
  return {right,up,normal,target,eye,wd,w,h,nx,ny};
}

// Balanced triangle index, built lazily only for actual face checks.
// A segment ends just before its target, which prevents self-intersections.
function makeTree({p,idx}) {
  const order=new Uint32Array(idx.length/3),centroids=new Float32Array(idx.length);
  for(let j=0;j<order.length;j++){
    order[j]=j;
    const i=j*3;
    for(let d=0;d<3;d++)centroids[i+d]=(p[idx[i]+d]+p[idx[i+1]+d]+p[idx[i+2]+d])/3;
  }
  function build(first,last,level) {
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
    for(let j=first;j<last;j++) {
      const b=order[j]*3;
      for(let i=b;i<b+3;i++){
        const k=idx[i],x=p[k],y=p[k+1],z=p[k+2];
        if(x<x0)x0=x;if(y<y0)y0=y;if(z<z0)z0=z;
        if(x>x1)x1=x;if(y>y1)y1=y;if(z>z1)z1=z;
      }
    }
    const node={x0,y0,z0,x1,y1,z1,first,last,left:null,right:null};
    if(last-first>14 && level<36){
      const axis=x1-x0>=y1-y0?(x1-x0>=z1-z0?0:2):(y1-y0>=z1-z0?1:2);
      const median=(first+last)>>1;
      let lo=first,hi=last-1;
      while(lo<hi) {
        const pivot=centroids[order[(lo+hi)>>1]*3+axis];
        let a=lo,b=hi;
        while(a<=b) {
          while(centroids[order[a]*3+axis]<pivot)a++;
          while(centroids[order[b]*3+axis]>pivot)b--;
          if(a<=b){const t=order[b];order[b--]=order[a];order[a++]=t;}
        }
        if(median<=b)hi=b;
        else if(median>=a)lo=a;
        else break;
      }
      node.left=build(first,median,level+1);
      node.right=build(median,last,level+1);
    }
    return node;
  }
  return {order,root:build(0,order.length,0)};
}

function blocked(model,origin,point,id) {
  const {p,idx,ids,tree}=model,{order,root}=tree;
  const [ox,oy,oz]=origin,dx=point[0]-ox,dy=point[1]-oy,dz=point[2]-oz;
  const rx=1/(dx||1e-30),ry=1/(dy||1e-30),rz=1/(dz||1e-30);
  function hit(n){
    const a=(n.x0-ox)*rx,b=(n.x1-ox)*rx,c=(n.y0-oy)*ry,d=(n.y1-oy)*ry,e=(n.z0-oz)*rz,f=(n.z1-oz)*rz;
    const lo=Math.max(0,Math.min(a,b),Math.min(c,d),Math.min(e,f));
    if(lo>Math.min(.9999999,Math.max(a,b),Math.max(c,d),Math.max(e,f)))return false;
    if(n.left)return hit(n.left)||hit(n.right);
    for(let l=n.first;l<n.last;l++){
      const tr=order[l];if(ids[tr]===id)continue;
      const ia=idx[tr*3],ib=idx[tr*3+1],ic=idx[tr*3+2];
      const ax=p[ia],ay=p[ia+1],az=p[ia+2];
      const bx=p[ib]-ax,by=p[ib+1]-ay,bz=p[ib+2]-az;
      const cx=p[ic]-ax,cy=p[ic+1]-ay,cz=p[ic+2]-az;
      const ux=dy*cz-dz*cy,uy=dz*cx-dx*cz,uz=dx*cy-dy*cx;
      const det=bx*ux+by*uy+bz*uz;
      if(Math.abs(det)<1e-16)continue;
      const vx=ox-ax,vy=oy-ay,vz=oz-az;
      const g=(vx*ux+vy*uy+vz*uz)/det;
      if(g<0||g>1)continue;
      const qx=vy*bz-vz*by,qy=vz*bx-vx*bz,qz=vx*by-vy*bx;
      const h=(dx*qx+dy*qy+dz*qz)/det;
      if(h<0||g+h>1)continue;
      const t=(cx*qx+cy*qy+cz*qz)/det;
      if(t>1e-8 && t<.9999999)return true;
    }
    return false;
  }
  return hit(root);
}

// Deterministic equal-area samples over triangulated material, including holes.
function samples(model,frame) {
  if(model.sampledFace===frame.id)return model.sampledPoints;
  const {p,idx,areas}=model;
  const count=1536,points=[];
  let i=frame.first,acc=areas[i];
  for(let k=0;k<count;k++){
    const u=frame.area*(k+.5)/count;
    while(acc<u&&i<frame.last)acc+=areas[++i];
    const a=vertex(p,idx[i*3]),b=vertex(p,idx[i*3+1]),c=vertex(p,idx[i*3+2]);
    const t=Math.sqrt(((k+1)*.7548776662466927)%1),s=((k+1)*.5698402909980532)%1;
    points.push(add(mul(a,1-t),add(mul(b,t*(1-s)),mul(c,t*s))));
  }
  model.sampledFace=frame.id;
  return model.sampledPoints=points;
}

function evaluateProjection(model,frame,cam,req) {
  const {wd,target,eye,right,up,normal,w,h,nx,ny}=cam;
  const {p,idx}=model;
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,min=Infinity,max=-Infinity;
  let minScale=Infinity,minVertical=Infinity,worst=Infinity;
  const xx=dot(right,frame.right),xy=dot(up,frame.right),xz=dot(normal,frame.right);
  const yx=dot(right,frame.up),yy=dot(up,frame.up),yz=dot(normal,frame.up);
  const begin=frame.id?frame.first*3:0, end=frame.id?(frame.last+1)*3:p.length;
  for(let i=begin;i<end;i+=frame.id?1:3) {
    const j=frame.id?idx[i]:i;
    const x=p[j]-target[0],y=p[j+1]-target[1],z=p[j+2]-target[2];
    const d=wd-(x*normal[0]+y*normal[1]+z*normal[2]);
    if(d<min)min=d;if(d>max)max=d;
    if(d<=0)continue;
    const a=(x*right[0]+y*right[1]+z*right[2])/d,b=(x*up[0]+y*up[1]+z*up[2])/d;
    if(a<x0)x0=a;if(a>x1)x1=a;if(b<y0)y0=b;if(b>y1)y1=b;
    const sx=(xx+a*xz)*nx*wd/(w*d),sy=(xy+b*xz)*ny*wd/(h*d);
    const tx=(yx+a*yz)*nx*wd/(w*d),ty=(yy+b*yz)*ny*wd/(h*d);
    const along=sx*sx+sy*sy,across=tx*tx+ty*ty,coupling=sx*tx+sy*ty;
    minScale=Math.min(minScale,along);
    minVertical=Math.min(minVertical,across);
    // Minimum singular value of the projective differential over all directions.
    const disc=Math.sqrt((along-across)*(along-across)+4*coupling*coupling);
    worst=Math.min(worst,(along+across-disc)*.5);
  }
  let clipped=0,occluded=0;
  const halfX=w/(2*wd),halfY=h/(2*wd);
  const outside=min<=0||x0< -halfX-1e-10||x1>halfX+1e-10||y0< -halfY-1e-10||y1>halfY+1e-10;
  if(frame.id) {
    model.tree ||= makeTree(model);
    const points=samples(model,frame);
    let misses=0,blockedCount=0;
    for(const point of points) {
      const v=sub(point,target),d=wd-dot(v,normal);
      if(d<=0 || Math.abs(dot(v,right))>halfX*d || Math.abs(dot(v,up))>halfY*d)misses++;
      else if(blocked(model,eye,point,frame.id))blockedCount++;
    }
    clipped=misses/points.length;
    occluded=blockedCount/points.length;
  } else if(outside) {
    const sx=Math.max(0,Math.min(x1,halfX)-Math.max(x0,-halfX))/Math.max(1e-12,x1-x0);
    const sy=Math.max(0,Math.min(y1,halfY)-Math.max(y0,-halfY))/Math.max(1e-12,y1-y0);
    clipped=1-clamp(sx*sy,0,1);
  }
  if(outside&&clipped===0)clipped=Math.min(1-occluded,.0001);
  const scale=Number.isFinite(minScale)?Math.sqrt(minScale):0;
  return {faceName:frame.id?'面 '+frame.id:'整体',face:frame.id||null,planar:frame.planar,
    width:frame.size[0],height:frame.size[1],depth:frame.size[2],near:min,far:max,
    clipped,occluded,visible:Math.max(0,1-clipped-occluded),samples:frame.id?1536:0,
    px:req.feature>0 ? scale*req.feature:null,q:scale>0 ? 1000/scale:Infinity,
    qY:minVertical>0 && Number.isFinite(minVertical)?1000/Math.sqrt(minVertical):Infinity,
    qWorst:worst>0 && Number.isFinite(worst)?1000/Math.sqrt(worst):Infinity};
}

// A small software rasterizer keeps a 32-bit depth buffer and a triangle ID per
// pixel. The view uses parallel projection. Inspection uses perspective-correct
// reciprocal depth on the measured field rectangle, independent of CSS dimensions.
function panel(host,observer) {
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-label',observer?'三维工件观察与检测面选择':'模拟取景，点击表面对焦');
  canvas.style.cssText='display:block;width:100%;height:100%;min-width:0;min-height:0;max-width:100%;max-height:100%;object-fit:contain;touch-action:none;user-select:none;cursor:'+(observer?'grab':'crosshair');
  host.append(canvas);
  return {host,observer,canvas,ctx:canvas.getContext('2d'),width:0,height:0,pw:0,ph:0};
}
function sizePanel(view,aspect,refine) {
  const {host,canvas}=view,boxW=host.clientWidth,boxH=host.clientHeight;
  if(!boxW||!boxH||!(aspect>0))return false;
  const pw=Math.min(boxW,boxH*aspect),ph=pw/aspect;
  const scale=refine?Math.min(2.5,Math.max(1.65,window.devicePixelRatio||1),1450/Math.max(pw,ph)):
    Math.min(1.1,720/Math.max(pw,ph));
  const width=Math.max(1,Math.round(pw*scale)),height=Math.max(1,Math.round(ph*scale));
  view.pw=pw;view.ph=ph;view.ratio=width/pw;
  if(view.width!==width || view.height!==height){
    view.width=canvas.width=width;view.height=canvas.height=height;
    view.luma=new Float32Array(width*height);
    view.depth=new Float32Array(width*height);view.tris=new Int32Array(width*height);
    view.buffer=view.ctx.createImageData(width,height);
    view.blur=null;
  }
  return true;
}
function light(view,model,cam){
  const {right,up,normal}=cam;
  const ns=model.vertexNormals||model.normals;
  if(view.tones?.length!==ns.length/3)view.tones=new Float32Array(ns.length/3);
  const tones=view.tones;
  // Studio strips reflected in the metal. Interpolate vertex normals' lighting
  // across a patch while preserving the original crisp machined edges.
  for(let i=0;i<ns.length;i+=3){
    const x=ns[i],y=ns[i+1],z=ns[i+2];
    let rx=x*right[0]+y*right[1]+z*right[2],ry=x*up[0]+y*up[1]+z*up[2],rz=x*normal[0]+y*normal[1]+z*normal[2];
    if(rz<0){rx=-rx;ry=-ry;rz=-rz;}
    const spec=band((rx-.22*ry+.45)*6)*78+band((rx-.22*ry-.78)*5)*75+band((ry+.75)*7)*49;
    const face=rz*rz;
    tones[i/3]=67+106*face+21*rz+53*ry-18*rx+spec-36*band((rx-.34)*5)*(1-face);
  }
}
function raster(view,model,cam,scaleX,scaleY,panX,panY) {
  const {width:W,height:H,observer,depth,tris,luma}=view;
  const {p,idx}=model,{right,up,normal,wd,target}=cam;
  const cx=W*(.5+panX),cy=H*(.5+panY);
  const sx=scaleX,sy=scaleY;
  Object.assign(view,{cx,cy,sx,sy,cam});
  if(view.proj?.length!==p.length+6)view.proj=new Float32Array(p.length+6);
  const out=view.proj;
  const near=wd*.0001;
  for(let i=0;i<p.length;i+=3) {
    const x=p[i]-target[0],y=p[i+1]-target[1],z=p[i+2]-target[2];
    const depthValue=wd-x*normal[0]-y*normal[1]-z*normal[2];
    const k=observer?1:wd/(depthValue||1e-12);
    out[i]=cx+sx*k*(x*right[0]+y*right[1]+z*right[2]);
    out[i+1]=cy-sy*k*(x*up[0]+y*up[1]+z*up[2]);
    out[i+2]=observer?-depthValue:1/(depthValue||1e-12);
  }
  depth.fill(-Infinity);
  tris.fill(-1);
  light(view,model,cam);
  const {tones}=view;
  const perVertex=Boolean(model.vertexNormals);
  function triangle(id,a,b,c,la,lb,lc){
    const ax=out[a],ay=out[a+1],bx=out[b],by=out[b+1],cx=out[c],cy=out[c+1];
    const za=out[a+2],zb=out[b+2],zc=out[c+2];
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),x1=Math.min(W-1,Math.floor(Math.max(ax,bx,cx)-.5));
    const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),y1=Math.min(H-1,Math.floor(Math.max(ay,by,cy)-.5));
    if(x0>x1||y0>y1)return;
    const ux=bx-ax,uy=by-ay,vx=cx-ax,vy=cy-ay,det=ux*vy-uy*vx;
    if(Math.abs(det)<1e-9)return;
    const dx0=vy/det,dy0=-vx/det,dx1=-uy/det,dy1=ux/det;
    const oz=zb-za,pz=zc-za;
    const base=observer?la:la*za,lq=(observer?lb:lb*zb)-base,lr=(observer?lc:lc*zc)-base;
    for(let y=y0;y<=y1;y++){
      const yy=y+.5-ay,xx=x0+.5-ax;
      let q=xx*dx0+yy*dy0,r=xx*dx1+yy*dy1,k=y*W+x0;
      for(let x=x0;x<=x1;x++,k++,q+=dx0,r+=dx1){
        if(q< -1e-7||r< -1e-7||q+r>1.0000001)continue;
        const z=za+oz*q+pz*r;
        if(z>depth[k]){
          depth[k]=z;tris[k]=id;
          luma[k]=(base+lq*q+lr*r)/(observer?1:z);
        }
      }
    }
  }
  // Clip crossing triangles, including oversized parts close to the camera.
  function clippedTriangle(id,verts,lights){
    let offset=p.length;
    const clipped=[],lit=[];
    for(let i=0;i<3;i++){
      const j=(i+1)%3,a=verts[i],b=verts[j],za=1/out[a+2],zb=1/out[b+2];
      if(za>=near){clipped.push(a);lit.push(lights[i]);}
      if((za>=near)===(zb>=near))continue;
      const frac=(near-za)/(zb-za);
      const aWeight=(1-frac)*za/near,bWeight=frac*zb/near;
      out[offset]=out[a]*aWeight+out[b]*bWeight;
      out[offset+1]=out[a+1]*aWeight+out[b+1]*bWeight;
      out[offset+2]=1/near;
      clipped.push(offset);lit.push(lights[i]+(lights[j]-lights[i])*frac);offset+=3;
    }
    for(let i=2;i<clipped.length;i++)
      triangle(id,clipped[0],clipped[i-1],clipped[i],lit[0],lit[i-1],lit[i]);
  }
  const maxInv=1/near;
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i],b=idx[i+1],c=idx[i+2],id=i/3;
    const la=tones[perVertex?a/3:id],lb=tones[perVertex?b/3:id],lc=tones[perVertex?c/3:id];
    if(!observer){
      const za=out[a+2],zb=out[b+2],zc=out[c+2];
      const oa=za<0||za>maxInv,ob=zb<0||zb>maxInv,oc=zc<0||zc>maxInv;
      if(oa&&ob&&oc)continue;
      if(oa||ob||oc){clippedTriangle(id,[a,b,c],[la,lb,lc]);continue;}
    }
    triangle(id,a,b,c,la,lb,lc);
  }
  for(let k=0;k<depth.length;k++)depth[k]=tris[k]===-1?Infinity:(observer?-depth[k]:1/depth[k]);
}

function band(t) { const a=1+t*t; return 1/(a*a); }
function grain(i) {
  const n=Math.imul(i|0,0x27d4eb2d),h=Math.imul(n^(n>>>15),0x85ebca6b);
  return ((h^(h>>>12))&65535)/65535-.5;
}
function latheFlags(model){
  const {p,idx,faces}=model,flags=new Uint8Array(faces.length);
  for(let j=1;j<faces.length;j++){
    const face=faces[j];
    if(face.last-face.first<20)continue;
    let lo=Infinity,hi=0,quad=0;
    for(let t=face.first*3;t<(face.last+1)*3;t++) {
      const off=idx[t],x=p[off],y=p[off+1],r=x*x+y*y;
      if(r<lo)lo=r;if(r>hi)hi=r;
      quad|=1<<((x>0?1:0)+(y>0?2:0));
    }
    if(lo>hi*.25 && quad===15)flags[j]=1;
  }
  return flags;
}

function shade(view,model,selected,hover,quality) {
  const {width:W,height:H,depth,tris,buffer,cam,cx,cy,sx,sy,observer}=view;
  const {normals,ids,span,lathed}=model;
  const {right,up,normal,wd,target}=cam;
  const out=buffer.data;
  const {luma}=view;
  const step=Math.max(1,Math.round(Math.min(W,H)/185)),dy=step*W;
  const far=Math.max(step+1,Math.round(step*2.8)),fy=far*W;
  const edgeUnit=span/240,inv=1/edgeUnit;
  const texScale=380/span;
  const line=Math.max(1,Math.round(view.ratio*1.25));
  const blurEdge=Math.max(1.9/sx,.15*edgeUnit);
  for(let j=0,k=0;j<H;j++) {
    const yy=(cy-j-.5)/sy;
    for(let i=0;i<W;i++,k++) {
      const t=tris[k],o=k*4;
      if(t<0){out[o+3]=0;continue;}
      const id=ids[t],d=depth[k];
      const xx=(i+.5-cx)/sx,e=observer?1:d/wd,dist=wd-d;
      const wx=target[0]+(right[0]*xx+up[0]*yy)*e+dist*normal[0];
      const wy=target[1]+(right[1]*xx+up[1]*yy)*e+dist*normal[1];
      const wz=target[2]+(right[2]*xx+up[2]*yy)*e+dist*normal[2];
      const x=wx*texScale,y=wy*texScale,z=wz*texScale;
      const gloss=x+normal[0]*105+.2*y;
      const bottom=(wz-model.size[2]*.5)*inv;
      let tone=luma[k];
      const nz=Math.abs(normals[t*3+2]);
      if(nz>.97 && lathed[id]){
        const r=Math.sqrt(x*x+y*y)||1,a=x/r,b=y/r,spot=a+.22*b+.22*normal[0];
        tone+=47*band((spot-.22)*4)+38*band((spot+.65)*4.2)+30*band((spot-.78)*6)
          +68*a*b*(a*a-b*b)-10+grain(r*4)*14+grain(r*1.2)*8;
        if(normal[2]>.45)tone+=Math.max(-100,Math.min(3,bottom*6));
      }else{
        tone+=23*band((gloss+76)/31)+37*band((gloss-91)/40)+25*band((gloss+7)/20)
           -20*band((gloss+37)/20)-9;
        if(nz>.97) {
          tone+=grain(y*2.3+x*.04+824)*10+grain(y*5.1+x*.025+732)*7;
          if(normal[2]>.45)tone+=Math.max(-66,Math.min(0,(bottom+3)*3.6));
        } else tone+=grain(z*2.5+y*.015+911)*10+grain(z*.81+310)*7;
      }
      // Multiscale contact shadows and a narrow polished lip along depth breaks.
      if(i>0&&j>0&&i<W-1&&j<H-1){
        const n=depth[k-W],s=depth[k+W],a=depth[k-1],b=depth[k+1];
        const high=Math.max(n,s,a,b)-d,low=d-Math.min(n,s,a,b);
        if(high>blurEdge)tone+=Math.min(39,high*inv*12);
        if(low>blurEdge)tone-=Math.min(36,low*inv*12);
      }
      if(quality && i>=far && j>=far && i<W-far && j<H-far){
        const occ=Math.max(0,d-depth[k-step]-step/sx)+Math.max(0,d-depth[k+step]-step/sx)
          +Math.max(0,d-depth[k-dy]-step/sx)+Math.max(0,d-depth[k+dy]-step/sx);
        const outer=Math.max(0,d-depth[k-far]-far/sx)+Math.max(0,d-depth[k+far]-far/sx)
          +Math.max(0,d-depth[k-fy]-far/sx)+Math.max(0,d-depth[k+fy]-far/sx);
        tone-=24*occ/(occ+1.5*edgeUnit)+30*outer/(outer+4*edgeUnit);
      }
      tone=clamp(tone+grain(k)*4,25,253);
      let red=tone-1,green=tone,blue=tone+Math.min(4,.025*tone);
      if(id&&(id===selected||id===hover)){
        const edge=ids[tris[k-line]]!==id||ids[tris[k+line]]!==id||
          ids[tris[k-W*line]]!==id||ids[tris[k+W*line]]!==id;
        if(id===selected){
          red=edge?255:170+.34*tone;green=edge?114:52+.51*tone;blue=edge?13:.42*tone;
        } else {
          red=edge?255:86+.68*tone;green=edge?184:62+.69*tone;blue=edge?104:44+.69*tone;
        }
      }
      out[o]=red;out[o+1]=green;out[o+2]=blue;out[o+3]=255;
    }
  }
}

// Thin-lens circle of confusion in native pixels, normalized to a one-pixel
// disc at the reported near limit. Gather only neighbours on the same layer.
const disk=Array.from({length:26},(_,i)=>{
  const r=Math.sqrt((i+.5)/26),a=i*2.399963229728653;
  return [Math.cos(a)*r,Math.sin(a)*r];
});
function defocus(view,s,r,zoom) {
  const near=+r.near,focus=+s.wd+(+s.focus||0),{width:W,height:H,depth,buffer,cam}=view;
  if(!(near>0 && focus>near))return;
  const scale=.5*near/(focus-near)*W*zoom/cam.nx;
  const rgba=buffer.data;
  if(!view.blur)view.blur=new Uint8ClampedArray(rgba.length);
  view.blur.set(rgba);
  const src=view.blur;
  for(let y=0,k=0;y<H;y++){
    for(let x=0;x<W;x++,k++){
      const d=depth[k];
      if(!Number.isFinite(d))continue;
      const radius=Math.min(18,scale*Math.abs(d-focus)/d);
      if(radius<.55)continue;
      let sum=src[k*4],count=1,opacity=1;
      const countLimit=radius<2?12:26;
      for(let j=0;j<countLimit;j++) {
        const u=x+Math.round(radius*disk[j][0]*(countLimit===12?1.42:1));
        const v=y+Math.round(radius*disk[j][1]*(countLimit===12?1.42:1));
        if(u<0||u>=W||v<0||v>=H)continue;
        const sample=v*W+u;
        if(depth[sample]===Infinity){count++;continue;}
        if(depth[sample]<d-2*radius/view.sx)continue;
        sum+=src[sample*4];count++;opacity++;
      }
      const c=sum/opacity,o=k*4;
      rgba[o]=c;rgba[o+1]=c+1;rgba[o+2]=c+4;rgba[o+3]=255*opacity/count;
    }
  }
}

function guide(view,cam,selected) {
  const {ctx,ratio,pw:W,ph:H,cam:obs}=view;
  const span=Math.min(W,H);
  ctx.save();ctx.scale(ratio,ratio);
  ctx.lineCap='round';ctx.lineJoin='round';
  const line=(x1,y1,x2,y2,color,width)=>{
    ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  };
  const circle=(x,y,r,c)=>{ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=c;ctx.fill();};
  // The observer's miniature axis follows the mesh, not the inspection camera.
  const originX=.17*W,originY=.69*H,arm=clamp(.045*span,13,24);
  ctx.font='10px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.shadowBlur=4;ctx.shadowColor='#000';
  for(const [axis,name,color] of [[X,'X','#e8e9ec'],[Y,'Y','#c2c5cd'],[Z,'Z','#ff850f']]){
    const x=dot(axis,obs.right)*arm,y=-dot(axis,obs.up)*arm;
    if(x*x+y*y<18)continue;
    line(originX,originY,originX+x,originY+y,color,1.25);
    circle(originX+x,originY+y,1.75,color);
    ctx.fillStyle=color;ctx.fillText(name,originX+1.45*x,originY+1.45*y);
  }
  circle(originX,originY,2.3,'white');
  if(!selected||!cam){ctx.restore();return;}
  const q=sub(cam.target,obs.target);
  const tx=(view.cx+dot(q,obs.right)*view.sx)/ratio,ty=(view.cy-dot(q,obs.up)*view.sy)/ratio;
  const dx=dot(cam.normal,obs.right),dy=-dot(cam.normal,obs.up),dist=Math.sqrt(dx*dx+dy*dy);
  if(dist>.09){
    const len=Math.min(span*.385,span*.61*dist);
    const ex=tx+dx/dist*len,ey=ty+dy/dist*len;
    line(tx,ty,ex,ey,'#150f08b0',2);
    ctx.setLineDash([4,4]);line(tx,ty,ex,ey,'#ff9d45',1.5);ctx.setLineDash([]);
    ctx.save();ctx.translate(ex,ey);ctx.rotate(Math.atan2(dy,dx));ctx.scale(span/440,span/440);
    ctx.shadowBlur=7;
    const poly=(p,c)=>{
      ctx.beginPath();p.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      ctx.closePath();ctx.fillStyle=c;ctx.fill();ctx.strokeStyle='#d2d4d7';ctx.lineWidth=.7;ctx.stroke();
    };
    poly([[-8,-10],[12,-10],[18,-5],[-2,-5]],'#4c5055');
    poly([[-2,-5],[18,-5],[18,11],[-2,11]],'#24272b');
    poly([[-8,-10],[-2,-5],[-2,11],[-8,6]],'#33383e');
    line(4,-1,12,-1,'#95989a',.8);line(4,3,12,3,'#95989a',.8);
    circle(12,7,1.35,'#ff851d');
    ctx.fillStyle='#262729';ctx.fillRect(-16,-5,10,12);
    for(const ox of [-15,-11,-8]){
      ctx.beginPath();ctx.ellipse(ox,1,3,6,0,0,TAU);ctx.strokeStyle=ox===-15?'#ff791b':'#a4a4a4';ctx.lineWidth=1.3;ctx.stroke();
    }
    ctx.restore();
  }
  circle(tx,ty,5.7,'#ffffffe6');circle(tx,ty,4.7,'#202020');circle(tx,ty,2.65,'#ff781a');
  ctx.restore();
}

const views={iso:[-43,40,35],top:[0,0],front:[0,90],right:[90,90],left:[-90,90],back:[180,90],bottom:[0,180]};
function observation(model,view) {
  const a=view.az*DEG,b=view.polar*DEG,roll=view.roll*DEG;
  const horizontal=[Math.cos(a),Math.sin(a),0],normal=[Math.sin(a)*Math.sin(b),-Math.cos(a)*Math.sin(b),Math.cos(b)];
  const right=add(mul(horizontal,Math.cos(roll)),mul(cross(normal,horizontal),Math.sin(roll)));
  return {right,normal,up:cross(normal,right),target:[0,0,0],wd:model.span*3};
}

export function createViewer({center,preview,onFace=()=>{},onFocus=()=>{},onView=()=>{},onWarning=()=>{},onZoom=()=>{}}) {
  const scene=panel(center,true),sensor=panel(preview,false);
  let model=null,frame=null,cam=null,metrics=null,s=null,r=null;
  let enlarged=false,hover=0,drag=null,focusDrag=null,dead=false;
  let view={az:views.iso[0],polar:views.iso[1],zoom:1,x:0,y:0};
  let crop={zoom:1,x:0,y:0};
  let projectionKey='',clipKey='',sceneKey='',lastSize='';
  const cleanups=[];
  function listen(el,name,fn,options){
    el.addEventListener(name,fn,options);
    cleanups.push(()=>el.removeEventListener(name,fn,options));
  }
  function drawCenter(quality) {
    if(!model||!sizePanel(scene,center.clientWidth/center.clientHeight,quality))return;
    const obs=observation(model,view);
    const scale=.755*Math.min(scene.width,scene.height)/model.span*view.zoom;
    raster(scene,model,obs,scale,scale,view.x,view.y);
    shade(scene,model,frame?.id,hover,quality);
    scene.ctx.putImageData(scene.buffer,0,0);
    guide(scene,cam,frame?.id);
  }
  function drawPreview(quality) {
    if(!model||!cam||!(cam.w>0&&cam.h>0&&cam.wd>0)||!sizePanel(sensor,cam.nx/cam.ny,quality))return;
    raster(sensor,model,cam,sensor.width*crop.zoom/cam.w,sensor.height*crop.zoom/cam.h,crop.x,crop.y);
    shade(sensor,model,0,0,quality);
    if(quality)defocus(sensor,s,r,crop.zoom);
    sensor.ctx.putImageData(sensor.buffer,0,0);
  }
  // Coalesce rapid wheel/drag events. High-quality shading runs once at rest.
  function redraw(panel,full=false){
    if(dead)return;
    const paint=panel.observer?drawCenter:drawPreview;
    clearTimeout(panel.timer);
    if(full){
      cancelAnimationFrame(panel.raf||0);panel.raf=0;
      paint(true);return;
    }
    if(!panel.raf)panel.raf=requestAnimationFrame(()=>{panel.raf=0;paint(false);});
    panel.timer=setTimeout(()=>{if(!dead)redraw(panel,true);},95);
  }
  function resize(){
    const key=[center.clientWidth,center.clientHeight,preview.clientWidth,preview.clientHeight,window.devicePixelRatio].join(',');
    if(key===lastSize||!model)return;
    lastSize=key;
    redraw(scene);redraw(sensor);
  }
  function setView(name='iso'){
    const [az,polar,roll=0]=views[name]||views.iso;
    view={az,polar,roll,zoom:1,x:0,y:0};
    hover=0;redraw(scene);onView(name);
  }
  function zoom(factor){
    view.zoom=clamp(view.zoom*factor,.25,12);redraw(scene);onView('custom');
  }
  function limitCrop(){
    const bound=(crop.zoom-1)*.5;
    crop.x=clamp(crop.x,-bound,bound);crop.y=clamp(crop.y,-bound,bound);
    sensor.canvas.style.cursor=crop.zoom>1?'grab':'crosshair';
  }
  function setZoom(factor,pivotX=0,pivotY=0) {
    const zoom=clamp(+factor||1,1,16),ratio=zoom/crop.zoom;
    crop={zoom,x:pivotX+(crop.x-pivotX)*ratio,y:pivotY+(crop.y-pivotY)*ratio};
    limitCrop();redraw(sensor);onZoom(zoom);
    return zoom;
  }
  function setEnlarged(value) {
    enlarged=!!value;
    if(!enlarged)setZoom(1);
    resize();
  }
  function load(data){
    const next=prepare(data);
    next.lathed=latheFlags(next);
    model=next;frame=model.whole;cam=null;metrics=null;
    projectionKey=clipKey=sceneKey=lastSize='';
    crop={zoom:1,x:0,y:0};limitCrop();
    scene.tris?.fill(-1);sensor.tris?.fill(-1);
    drag=focusDrag=null;setView('iso');resize();
    sensor.ctx.clearRect(0,0,sensor.width,sensor.height);
    const [width,height,depth]=model.size;
    if(model.faces.length<2)onWarning('该网格没有原始曲面索引，仅可整体查看');
    return {width,height,depth,faces:model.faces.length-1};
  }
  function inspect(setup,result,req={}) {
    if(!model)return null;
    const face=faceFrame(model,setup.face);
    const projection=shot(face,setup,result);
    if(!face.planar||!(projection.w>0&&projection.h>0&&projection.wd>0&&projection.nx>0&&projection.ny>0))return null;
    const info=evaluateProjection(model,face,projection,req);
    const inFocus=result.near>0&&result.far>0?info.near>=result.near-1e-8 && info.far<=result.far+1e-8:null;
    return {...info,inFocus};
  }
  function update(setup,result,req={}) {
    if(!model)return null;
    s={...setup};r={...result};
    frame=faceFrame(model,s.face);
    if(!frame.planar)frame=model.whole;
    cam=shot(frame,s,r);
    const key=[frame.id,s.tilt,s.yaw,s.x,s.y];
    const sceneID=key.join('|');
    if(sceneID!==sceneKey){sceneKey=sceneID;redraw(scene);}
    if(!(cam.w>0&&cam.h>0&&cam.wd>0&&cam.nx>0&&cam.ny>0)){
      sensor.ctx.clearRect(0,0,sensor.width,sensor.height);
      projectionKey=clipKey='';metrics=null;cam=null;
      return null;
    }
    const projection=key.concat(cam.wd,cam.w,cam.h,cam.nx,cam.ny);
    const clipID=projection.concat(req.feature).join('|');
    if(clipID!==clipKey){
      clipKey=clipID;
      metrics=evaluateProjection(model,frame,cam,req);
    }
    const imageID=projection.concat(s.aperture,s.focus,r.near,r.far).join('|');
    if(imageID!==projectionKey){projectionKey=imageID;redraw(sensor);}
    const inFocus=r.near>0&&r.far>0?metrics.near>=r.near-1e-8 && metrics.far<=r.far+1e-8:null;
    return {...metrics,inFocus};
  }
  function point(el,e){
    const box=el.canvas.getBoundingClientRect();
    return [(e.clientX-box.left-box.width*.5)/el.pw,(e.clientY-box.top-box.height*.5)/el.ph];
  }
  function pick(el,e){
    if(!model||!el.tris||!el.pw||!el.ph)return null;
    const [x,y]=point(el,e);
    if(x<-.5||x>=.5||y<-.5||y>=.5)return null;
    const index=Math.floor((y+.5)*el.height)*el.width+Math.floor((x+.5)*el.width);
    const triangle=el.tris[index];
    return triangle<0?null:{face:model.ids[triangle],depth:el.depth[index],x:x+.5,y:y+.5};
  }
  const observer=scene.canvas;
  listen(observer,'contextmenu',e=>e.preventDefault());
  listen(observer,'pointerdown',e=>{
    if(!model||drag)return;
    observer.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,initial:{...view},pan:e.button!==0||e.shiftKey,moved:false};
    observer.style.cursor='grabbing';hover=0;
  });
  listen(observer,'pointermove',e=>{
    if(!drag){
      const candidate=pick(scene,e)?.face||0;
      if(candidate!==hover){
        hover=candidate;observer.style.cursor=hover?'pointer':'grab';
        if(scene.buffer&&model&&scene.cam){
          shade(scene,model,frame?.id,hover,true);scene.ctx.putImageData(scene.buffer,0,0);guide(scene,cam,frame?.id);
        }
      }
      return;
    }
    if(drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&dx*dx+dy*dy<12)return;
    drag.moved=true;
    if(drag.pan){view.x=drag.initial.x+dx/scene.pw;view.y=drag.initial.y+dy/scene.ph;}
    else {view.az=drag.initial.az-dx*.46;view.polar=drag.initial.polar-dy*.46;}
    redraw(scene);onView('custom');
  });
  listen(observer,'pointerleave',()=>{if(!drag&&hover){hover=0;redraw(scene,true);}});
  listen(observer,'pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const click=!drag.pan&&!drag.moved;drag=null;
    observer.style.cursor='grab';
    if(!click)return;
    const hit=pick(scene,e);
    if(!hit?.face)return;
    const f=faceFrame(model,hit.face);
    if(!f.planar){onWarning('曲面没有唯一法线，请点选相邻平面');return;}
    hover=0;onFace(hit.face);
  });
  listen(observer,'pointercancel',()=>{drag=null;observer.style.cursor='grab';});
  listen(observer,'wheel',e=>{
    e.preventDefault();e.stopPropagation();
    zoom(Math.exp(-clamp(e.deltaY,-200,200)*.0019));
  },{passive:false});
  listen(sensor.canvas,'pointerdown',e=>{
    if(!model||!cam||e.button!==0)return;
    sensor.canvas.setPointerCapture(e.pointerId);
    focusDrag={id:e.pointerId,x:e.clientX,y:e.clientY,initial:{...crop},moved:false};
  });
  listen(sensor.canvas,'pointermove',e=>{
    if(!focusDrag||focusDrag.id!==e.pointerId)return;
    const dx=e.clientX-focusDrag.x,dy=e.clientY-focusDrag.y;
    if(!focusDrag.moved&&dx*dx+dy*dy<12)return;
    focusDrag.moved=true;
    if(crop.zoom>1){
      crop.x=focusDrag.initial.x+dx/sensor.pw;crop.y=focusDrag.initial.y+dy/sensor.ph;
      limitCrop();sensor.canvas.style.cursor='grabbing';redraw(sensor);
    }
  });
  listen(sensor.canvas,'pointerup',e=>{
    if(!focusDrag||focusDrag.id!==e.pointerId)return;
    const click=!focusDrag.moved;focusDrag=null;limitCrop();
    if(!click||!cam)return;
    if(sensor.raf)redraw(sensor,true);
    const hit=pick(sensor,e);
    if(!hit){onWarning('请点击工件实体表面对焦');return;}
    onFocus(Math.round((hit.depth-cam.wd)*1000)/1000,hit);
  });
  listen(sensor.canvas,'pointercancel',()=>{focusDrag=null;limitCrop();});
  listen(sensor.canvas,'wheel',e=>{
    if(!enlarged)return;
    e.preventDefault();e.stopPropagation();
    setZoom(crop.zoom*Math.exp(-clamp(e.deltaY,-220,220)*.0025),...point(sensor,e));
  },{passive:false});
  if(typeof ResizeObserver!=='undefined'){
    const ro=new ResizeObserver(resize);ro.observe(center);ro.observe(preview);
    cleanups.push(()=>ro.disconnect());
  } else listen(window,'resize',resize);
  function destroy(){
    dead=true;cleanups.forEach(fn=>fn());
    for(const v of [scene,sensor]){cancelAnimationFrame(v.raf||0);clearTimeout(v.timer);v.canvas.remove();}
    model=null;cam=null;metrics=null;
  }
  return {load,update,inspect,resize,setView,resetView:()=>setView('iso'),zoom,setZoom,setEnlarged,destroy};
}
