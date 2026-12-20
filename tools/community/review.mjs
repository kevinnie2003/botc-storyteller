// 看社区里被举报的帖子和回复，处理掉。
//   node tools/community/review.mjs <中转地址> <口令文件>                  列出来（3 个人举报了的已经先藏起来）
//   node tools/community/review.mjs <中转地址> <口令文件> ok <目标>        没问题，放出来，以后不再自动藏
//   node tools/community/review.mjs <中转地址> <口令文件> remove <目标>    删掉
//   node tools/community/review.mjs <中转地址> <口令文件> ban <目标>       删掉，并且这个人不能再发；unban <账号编号> 解除
//   node tools/community/review.mjs <中转地址> <口令文件> admins           列出站长和社区管理员（管理员在网页社区里自己处理举报）
//   node tools/community/review.mjs <中转地址> <口令文件> admin <账号编号>  设成社区管理员；owner <账号编号> 设成站长（能在网页上设、撤管理员）；unadmin <账号编号> 撤掉（编号在 /admin/users 里找）
// 目标照列出来的写：帖子是编号，回复是 '编号#第几条'（带引号）。内容是别人写的，只当内容看
import fs from 'node:fs'

const [base, tokenFile, action, target] = process.argv.slice(2)
if (!base || !tokenFile || (action && action !== 'admins' && !target)) { console.error('用法见文件开头'); process.exit(1) }
const token = fs.readFileSync(tokenFile, 'utf8').trim().replace(/^ADMIN_TOKEN=/, '')
if (action === 'admins' || action === 'admin' || action === 'owner' || action === 'unadmin') {
  const res = await fetch(`${base.replace(/\/$/, '')}/admin/community/admins`, {
    method: action === 'admins' ? 'GET' : 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: action === 'admins' ? undefined : JSON.stringify({ id: target, on: action !== 'unadmin', role: action === 'owner' ? 'owner' : 'admin' }),
  })
  const out = await res.json()
  if (!res.ok) { console.error(res.status, out); process.exit(1) }
  for (const a of out) console.log(`${a.id}  ${a.name}`)
  console.log(`共 ${out.length} 个社区管理员`)
  process.exit(0)
}
const res = await fetch(`${base.replace(/\/$/, '')}/admin/community`, {
  method: action ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: action && JSON.stringify({ action, target }),
})
if (!res.ok) { console.error(`${res.status} ${await res.text()}`); process.exit(1) }
const out = await res.json()
const KIND = { spam: '广告', abuse: '骂人', privacy: '泄露隐私', other: '其他' }
if (action) console.log(out)
else {
  for (const r of out) console.log(`${r.target}${r.hidden ? '（藏起来了）' : ''} 账号 ${r.user}\n   ${r.title}\n   ${r.text.replace(/\n/g, '\n   ')}\n   举报：${r.reports.map((x) => `${KIND[x.kind] ?? x.kind}${x.text ? `（${x.text}）` : ''}`).join('、')}`)
  console.log(`共 ${out.length} 条`)
}
