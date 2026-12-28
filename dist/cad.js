// The starter part is pre-tessellated using the very same STEP reader as imports.
// Its little-endian header counts position floats, index words and face ranges.
export async function loadSample() {
  const response = await fetch(new URL('./endplate.bin', import.meta.url));
  if (!response.ok) throw new Error('示例工件加载失败，请重试');
  const buffer = await response.arrayBuffer();
  const [p, i, f] = new Uint32Array(buffer, 0, 3);
  if (!p || !i || !f || (3 + p * 2 + i + f * 2) * 4 !== buffer.byteLength) {
    throw new Error('示例网格不完整，请重新加载');
  }
  const positions = new Float32Array(buffer, 12, p);
  const normals = new Float32Array(buffer, 12 + p * 4, p);
  const indices = new Uint32Array(buffer, 12 + p * 8, i);
  const ranges = new Uint32Array(buffer, 12 + p * 8 + i * 4);
  const faces = Array.from({length:f}, (_, k) => ({ first:ranges[k*2], last:ranges[k*2+1] }));
  return {meshes:[{positions, normals, indices, faces, name:'端盖', path:'端盖'}]};
}

// One dedicated worker per import. Terminating the worker releases the entire
// OCCT heap, including if the user cancels while native code is triangulating.
export async function importSTEP(file, signal) {
  const abortError = () => new DOMException('已取消导入', 'AbortError');
  if (signal?.aborted) throw abortError();
  if (!file || !/\.(step|stp)$/i.test(file.name)) throw new Error('请选择 .step 或 .stp 文件');
  if (!file.size) throw new Error('文件为空，请选择有效的 STEP 文件');
  if (file.size > 100*1024*1024) throw new Error('文件超过 100 MB，请简化装配或单独导入零件');
  const worker = new Worker(new URL('./cad-worker.js',import.meta.url), {type:'classic'});
  let cancel;
  try {
    const result = await new Promise((resolve,reject) => {
      cancel = () => reject(abortError());
      signal?.addEventListener('abort', cancel, { once:true });
      worker.onmessage = ({data}) => data.error ? reject(new Error(data.error)) : resolve(data);
      worker.onerror = () => reject(new Error('STEP 解析器加载失败，请刷新页面重试'));
      worker.onmessageerror = () => reject(new Error('网格过大，请简化装配后重试'));
      worker.postMessage(file);
    });
    return result;
  } finally {
    signal?.removeEventListener('abort',cancel);
    worker.terminate();
  }
}
