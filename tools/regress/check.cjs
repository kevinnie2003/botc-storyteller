// 回归检查：四条流程都跑一遍，存档和 baseline/ 里的比，有不一样就列出来、退出码 1。部署前 CI 也跑（.github/workflows/deploy.yml 的 regress）。
//   cd web && npx vite --port 5190 --strictPort   （另开一个开发服务器）
//   node tools/regress/check.cjs                  （比对）
//   UPDATE=1 node tools/regress/check.cjs         （故意改了存下来的内容，比如新加了记录、改了标签，确认无误后更新基准）
// ONLY=default,tags 只跑其中几条。WEB=<地址> 换开发服务器。
const { execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const FLOWS = ['default', 'setup', 'reserve', 'tags']
const only = process.env.ONLY ? process.env.ONLY.split(',') : FLOWS
const dir = path.join(__dirname, 'baseline')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'regress-'))

/** 两份 JSON 不一样的地方，最多列 limit 条 */
function diff(a, b, at = '', out = [], limit = 30) {
  if (out.length >= limit) return out
  if (JSON.stringify(a) === JSON.stringify(b)) return out
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const k of keys) diff(a[k], b[k], at + (Array.isArray(a) ? `[${k}]` : '.' + k), out, limit)
    return out
  }
  const show = (v) => (v === undefined ? '（没有）' : JSON.stringify(v).slice(0, 120))
  out.push(`${at || '（整份）'}\n    基准：${show(a)}\n    现在：${show(b)}`)
  return out
}

let failed = 0
for (const flow of only) {
  const out = path.join(tmp, flow + '.json')
  const env = { ...process.env, FLOW: flow === 'default' ? '' : flow }
  const t0 = Date.now()
  try {
    execFileSync(process.execPath, [path.join(__dirname, 'flow.cjs'), out], { env, stdio: 'inherit' })
  } catch {
    console.log(`✗ ${flow}：流程没走完（截图在 ${out.replace(/\.json$/, '')}-fail.png）`)
    failed++
    continue
  }
  const now = JSON.parse(fs.readFileSync(out, 'utf8'))
  const file = path.join(dir, flow + '.json')
  if (now.errors.length) { console.log(`✗ ${flow}：页面报错\n  ${now.errors.join('\n  ')}`); failed++; continue }
  if (process.env.UPDATE) {
    fs.writeFileSync(file, JSON.stringify(now, null, 1) + '\n')
    console.log(`↻ ${flow}：已更新基准`)
    continue
  }
  if (!fs.existsSync(file)) { console.log(`✗ ${flow}：没有基准，先用 UPDATE=1 跑一次`); failed++; continue }
  const d = diff(JSON.parse(fs.readFileSync(file, 'utf8')), now)
  if (d.length) {
    console.log(`✗ ${flow}：存档和基准不一样\n  ${d.join('\n  ')}`)
    failed++
  } else console.log(`✓ ${flow}（${Math.round((Date.now() - t0) / 1000)} 秒）`)
}
if (failed) {
  console.log(`\n${failed} 条流程没过。界面改动本来就会改变存档的话，确认无误后用 UPDATE=1 更新基准`)
  process.exit(1)
}
