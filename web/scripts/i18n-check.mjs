// 检查英文翻译：
// 1. 代码里 t('中文') 的每一句，en/*.ts 里都要有英文
// 2. 列出还没包 t() 的中文字符串（注释不算）
// 用法：node scripts/i18n-check.mjs [--quiet] [目录或文件...]   不带参数就查整个 src；--quiet 只报缺英文（npm test 用）
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../src')
const han = /[\u4e00-\u9fff]/
/** t() \u7684\u952e\u91cc\u6709\u6c49\u5b57\u6216\u5168\u89d2\u6807\u70b9\uff08'{label}\uff1a{text}' \u8fd9\u79cd\uff09\u5c31\u8981\u6709\u82f1\u6587 */
const needsEnglish = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/

// 这些文件里的中文是故意不翻的：AI 提示词（让 AI 用英文回答）、内置的中文角色数据、角色专属成就表（键是认角色用的中文名）
const SKIP = new Set([
  'ai/prompts.ts', 'ai/knowledge.ts', 'maker/prompts.ts', 'game/builtins.ts', 'net/roleFeats.ts',
].map((p) => path.join(root, p)))

function walk(p, out = []) {
  const st = fs.statSync(p)
  if (st.isDirectory()) { for (const f of fs.readdirSync(p)) walk(path.join(p, f), out) }
  else if (/\.(ts|tsx)$/.test(p) && !/\.test\.ts$/.test(p) && !p.includes(`${path.sep}i18n${path.sep}en${path.sep}`)) out.push(p)
  return out
}

/** 去掉注释（保留字符串），按行返回 */
function stripComments(src) {
  let out = ''
  let i = 0
  let mode = 'code' // code | line | block | ' | " | `
  while (i < src.length) {
    const c = src[i], n = src[i + 1]
    if (mode === 'code') {
      if (c === '/' && n === '/') { mode = 'line'; i += 2; continue }
      if (c === '/' && n === '*') { mode = 'block'; i += 2; continue }
      if (c === "'" || c === '"' || c === '`') mode = c
      out += c; i++; continue
    }
    if (mode === 'line') { if (c === '\n') { mode = 'code'; out += c } i++; continue }
    if (mode === 'block') { if (c === '*' && n === '/') { mode = 'code'; i += 2; continue } if (c === '\n') out += c; i++; continue }
    // 字符串里
    if (c === '\\') { out += c + (n ?? ''); i += 2; continue }
    if (c === mode) mode = 'code'
    out += c; i++
  }
  return out
}

// JSX 里的 {/* */} 注释去掉后剩下 {}，没关系
const dictDir = path.join(root, 'i18n/en')
const dict = {}
for (const f of fs.existsSync(dictDir) ? fs.readdirSync(dictDir) : []) {
  const text = fs.readFileSync(path.join(dictDir, f), 'utf8')
  // 字典文件格式：'中文': 'English',
  for (const m of text.matchAll(/^\s*(['"])((?:\\.|(?!\1).)*)\1\s*:\s*(['"`])((?:\\.|(?!\3).)*)\3\s*,?\s*$/gm)) {
    const key = m[2].replace(/\\(['"\\])/g, '$1')
    if (key in dict) console.log(`重复的键（${f}）：${key}`)
    dict[key] = m[4]
  }
}

const quiet = process.argv.includes('--quiet')
const targets = process.argv.slice(2).filter((a) => a !== '--quiet').map((p) => path.resolve(p))
const files = (targets.length ? targets : [root]).flatMap((p) => walk(p)).filter((f) => !SKIP.has(f))
let missing = 0, raw = 0
const ROLE_CALL = /\b(?:seatIs|cardIs|isRoleName|marked|is)\((?:[^()]|\([^()]*\))*?(['"])[一-鿿]+\1\)/g
const keyRe =/\bt(?:In)?\(\s*(?:[a-zA-Z_.]+\s*,\s*)?(['"`])((?:\\.|(?!\1).)*?)\1/g
for (const f of files) {
  const original = fs.readFileSync(f, 'utf8')
  const originalLines = original.split('\n')
  const code = stripComments(original)
  const rel = path.relative(root, f)
  for (const m of code.matchAll(keyRe)) {
    const key = m[2].replace(/\\(['"\\`])/g, '$1')
    if (m[1] === '`' && key.includes('${')) { console.log(`${rel}: t() 里不要用 \${}，改成 {变量}：${key}`); missing++; continue }
    if (needsEnglish.test(key) && !(key in dict)) { console.log(`${rel}: 缺英文：${key}`); missing++ }
  }
  // 没包 t() 的中文：先把 t('...') 整个去掉，再找含中文的行
  // 规则里按中文名认角色的调用（seatIs(c, states, '疯子') 这种）不算没翻
  const rest = code.replace(keyRe, 't()').replace(ROLE_CALL, 'role()')
  rest.split('\n').forEach((line, i) => {
    // 行尾写 // i18n-ignore 表示这行的中文是故意的（比如认中文剧本里的角色名）
    if (han.test(line) && !/i18n-ignore/.test(originalLines[i] ?? '')) { if (!quiet) console.log(`${rel}:${i + 1}: 没翻：${line.trim().slice(0, 100)}`); raw++ }
  })
}
if (!quiet || missing) console.log(`\n缺英文 ${missing} 处，没包 t() 的中文 ${raw} 行，字典 ${Object.keys(dict).length} 条`)
process.exitCode = missing ? 1 : 0
