// Runs offline with the bundled OCCT module. No STEP data is sent to a server.
importScripts('./occt/occt-import-js.js');

function convert(occt, bytes) {
  const output = occt.ReadStepFile(bytes, {
    linearUnit:'millimeter',
    linearDeflectionType:'bounding_box_ratio',
    linearDeflection:0.0005,
    angularDeflection:0.15,
  });
  if (!output.success || !output.meshes?.length) throw Error('没有可用实体，请检查 STEP 文件或单独导出零件');
  const paths = new Map();
  function recordPaths(node, parent) {
    if (!node) return;
    const path = [parent,node.name].filter(Boolean).join(' / ');
    for (const index of node.meshes || []) paths.set(index, path);
    for (const child of node.children || []) recordPaths(child, path);
  }
  recordPaths(output.root, '');
  // OCCT has already applied instance transforms to vertices and normals.
  const meshes = output.meshes.map((mesh, i) => {
    const positions = new Float32Array(mesh.attributes.position.array);
    const normals = mesh.attributes.normal ? new Float32Array(mesh.attributes.normal.array) : null;
    const indices = new Uint32Array(mesh.index.array);
    const faces = mesh.brep_faces.map(({first,last}) => ({first,last}));
    if (!positions.length || !indices.length || !faces.length ||
        !positions.every(Number.isFinite) || indices.some(index=>index >= positions.length/3) ||
        faces.some(({first, last},j) => first !== (j ? faces[j-1].last+1 : 0) || last<first) ||
        faces[faces.length-1].last+1 !== indices.length/3) {
      throw Error('部分实体未完整生成网格，请修复 STEP 后重试');
    }
    const name = mesh.name || ('零件 '+(i+1));
    // Instances can share their source definition's name, even when their poses differ.
    const path = (paths.get(i) || name) + ' ['+(i+1)+']';
    return {positions, normals, indices, faces, name, path, instance:i};
  });
  return {meshes};
}

self.onmessage = async ({data:file}) => {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!/ISO-10303-21\s*;/i.test(new TextDecoder().decode(bytes.subarray(0,4096)))) {
      throw Error('文件格式不符，请选择有效的 STEP 文件');
    }
    const occt = await occtimportjs({
      locateFile: filename => new URL('./occt/'+filename, self.location.href).href,
      print:()=>{}, printErr:()=>{}
    }).catch(() => { throw Error('无法加载 STEP 解析器，请检查连接后重试'); });
    const result = convert(occt, bytes);
    const transfer = result.meshes.flatMap(m => [m.positions.buffer,m.indices.buffer,m.normals?.buffer].filter(Boolean));
    self.postMessage(result, transfer);
  } catch (error) {
    const message = error?.message;
    self.postMessage({error: typeof message === 'string' && /[\u4e00-\u9fff]/.test(message)
      ? message : 'STEP 解析失败，请检查文件或简化模型后重试'});
  }
};
