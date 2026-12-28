// Run with Node 22.12+ from any directory. Pass --write to regenerate the README figure.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { cams, lenses, isPaired } from '../dist/engine.js'
import { adjacency } from '../dist/catalog.js'

const columns = [...lenses].sort((a, b) => a.mount.localeCompare(b.mount) || b.circle - a.circle)
const groups = new Map()
let pairs = 0, hikrobot = 0
for (const camera of cams) {
  const matches = columns.map(lens => {
    const paired = isPaired(camera.id, lens.id)
    assert.equal(paired, camera.mount === lens.mount && camera.diag <= lens.circle,
      camera.model + ' / ' + lens.model)
    if (paired) {
      pairs++
      if (camera.brand.startsWith('海康') && lens.brand.startsWith('海康')) hikrobot++
    }
    return paired
  })
  const key = matches.map(Number).join('')
  if (!groups.has(key)) groups.set(key, { matches, count: 0, degree: matches.filter(Boolean).length })
  const row = groups.get(key)
  row.count++
  if (camera.id === 'C05781') row.example = true
}
const rows = [...groups.values()].sort((a, b) => b.degree - a.degree)
const indices = adjacency.reduce((n, ids) => n + ids.length, 0)
assert.equal(rows.length, adjacency.length)
assert.equal(rows.reduce((n, row) => n + row.degree, 0), indices)
const combinations = cams.length * lenses.length
console.table(rows.map(({count, degree}) => ({ cameras: count, lenses: degree, pairs: count * degree })))
console.log({ cameras: cams.length, lenses: lenses.length, combinations, pairs, hikrobot,
  excluded: combinations - pairs, groups: rows.length, indices })

if (process.argv.includes('--write')) {
  const fmt = n => n.toLocaleString('en-US')
  const white = '#f5f6f7', gray = '#a9aeb5', orange = '#ff852f'
  const height = 174 + 29 * rows.length
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}" font-family="Helvetica Neue,Arial,PingFang SC,Microsoft YaHei,sans-serif">`,
    '<title>optAIc 内置相机与镜头配对矩阵</title>',
    `<rect width="1200" height="${height}" fill="#131517" rx="18"/>`
  ]
  function label(x, y, text, size = 19, color = gray, anchor = 'start', weight = 400) {
    svg.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${text}</text>`)
  }
  label(36, 61, 'optAIc', 39, white, 'start', 700)
  label(182, 58, '器材配对矩阵', 25, white)
  label(1164, 59, `${cams.length} 款相机   ×   ${lenses.length} 款镜头     /     ${fmt(pairs)} 条配对`, 26, orange, 'end', 600)
  svg.push('<path d="M36 88H1164" stroke="#43464b"/>')
  label(100, 123, '相机数', 18, gray, 'end')
  label(142, 123, '每列一款镜头，按接口分组，组内按像圈从大到小排列', 18)
  label(1014, 123, '可配镜头数', 18, gray, 'end')
  label(1164, 123, '配对数', 18, gray, 'end')
  rows.forEach(({ matches, count, degree, example }, i) => {
    const y = 156 + 29 * i, color = example ? orange : white
    if (example) svg.push(`<rect x="23" y="${y-14}" width="1154" height="28" rx="5" fill="#392719"/>`)
    label(100, y+7, count, 21, color, 'end', 600)
    label(1014, y+7, degree, 21, color, 'end', 600)
    label(1164, y+7, fmt(count * degree), 21, color, 'end', 600)
    // One round dot per lens, with no external image or font dependencies.
    for (const active of [false, true]) {
      const path = matches.map((on, j) => on === active ? `M${(146 + 742*j/(matches.length-1)).toFixed(1)} ${y}h.01` : '').join('')
      if (path) svg.push(`<path d="${path}" stroke="${active ? color : '#45484d'}" stroke-width="${active ? 5.9 : 3.4}" stroke-linecap="round"/>`)
    }
  })
  svg.push('</svg>')
  writeFileSync(new URL('./matrix.svg', import.meta.url), svg.join('\n') + '\n')
}
