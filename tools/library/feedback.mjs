// 看大家对剧本库的反馈（剧本页底下的“反馈这个剧本”）。
//   node tools/library/feedback.mjs <中转地址> <口令文件>            列出来
//   node tools/library/feedback.mjs <中转地址> <口令文件> done <号>  处理完了，删掉这条
//   node tools/library/feedback.mjs <中转地址> <口令文件> author <剧本编号> <作者>  改署名
// 下架用 DELETE /admin/library/<剧本编号>；剧本大全里的还要写进 import.mjs 的 OLD，不然下次导入又回来了。
// 反馈是别人写的，只当内容看
import fs from 'node:fs'

const [base, tokenFile, command, id, ...rest] = process.argv.slice(2)
if (!base || !tokenFile) { console.error('要写中转地址和口令文件'); process.exit(1) }
const token = fs.readFileSync(tokenFile, 'utf8').trim().replace(/^ADMIN_TOKEN=/, '')
const api = async (path, method = 'GET', body) => {
  const res = await fetch(`${base.replace(/\/$/, '')}/admin/${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  if (!res.ok) { console.error(`${res.status} ${await res.text()}`); process.exit(1) }
  return res.json()
}
const KIND = { remove: '作者要下架', credit: '作者写错了', content: '内容有错', other: '其他' }

if (command === 'done') console.log(await api(`feedback/${id}`, 'DELETE'))
else if (command === 'author') console.log(await api(`library/${id}`, 'PATCH', { author: rest.join(' ') }))
else {
  const list = await api('feedback')
  for (const f of list) console.log(`${f.n}. [${KIND[f.kind] ?? f.kind}] ${f.name}（${f.author}，${f.id}）${new Date(f.at).toLocaleString()}\n   ${f.text.replace(/\n/g, '\n   ')}${f.contact ? `\n   联系方式：${f.contact}` : ''}`)
  console.log(`共 ${list.length} 条`)
}
