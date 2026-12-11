// 本地联机机器人：node tools/local-room/bots.mjs <房间号> [座位数，默认 8]。1 号留给真人，机器人坐其余座位，收到就显示已读，选人随机选，问话回“好的”，断线自动重连
import WebSocket from '../readme-images/node_modules/ws/wrapper.mjs'
const code = process.argv[2]
const total = Number(process.argv[3] ?? 8)
const seats = [...Array(total).keys()].slice(1)
const names = ['', '小明', '阿花', '老王', '图图', '可乐', '大熊', '静香', '胖虎', '小夫', '哆啦', '樱桃', '小丸', '花轮', '野比']
const roles = ['洗衣妇', '占卜师', '管家', '投毒者', '共情者', '小恶魔', '送葬者', '僧侣']
const done = new Set()
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1])
for (const s of seats) {
  const connect = () => {
    const ws = new WebSocket(`ws://localhost:8787/rooms/${code}/ws`)
    ws.on('open', () => { ws.send(JSON.stringify({ type: 'hello' })); ws.send(JSON.stringify({ type: 'claim', seat: s, name: names[s] ?? `机器人${s + 1}` })) })
    ws.on('message', (d) => {
      const m = JSON.parse(d)
      if (m.type !== 'inbox') return
      for (const x of m.messages) {
        if (done.has(x.id) || x.cancelled) continue
        if (x.kind === 'choose' && x.picks) continue
        done.add(x.id)
        setTimeout(() => ws.send(JSON.stringify({ type: 'seen', id: x.id })), 400)
        if (x.kind === 'role') console.log(`${s + 1}号 收到角色：${x.role?.name}`)
        else console.log(`${s + 1}号 收到 ${x.kind}：${x.text || ''}`)
        if (x.kind === 'choose') {
          const n = x.fewer ? Math.min(x.count ?? 0, 3) : x.count ?? 0
          const ok = shuffle([...Array(total).keys()].filter((i) => !(x.notSelf && i === s) && !(x.notSeats ?? []).includes(i)))
          const picks = ok.slice(0, n)
          const rp = x.roles ? shuffle(roles).slice(0, x.roles) : undefined
          const isText = !n && !x.roles
          setTimeout(() => ws.send(JSON.stringify({ type: 'respond', id: x.id, picks: isText ? [] : picks, ...(rp ? { roles: rp } : {}), ...(isText || x.withNote ? { note: '好的' } : {}) })), 3000)
        } else if (x.kind === 'ask') {
          setTimeout(() => ws.send(JSON.stringify({ type: 'reply', id: x.id, text: '好的' })), 3000)
        } else {
          setTimeout(() => ws.send(JSON.stringify({ type: 'ack', id: x.id })), 1200)
        }
      }
    })
    ws.on('close', () => setTimeout(connect, 2000))
    ws.on('error', () => {})
  }
  connect()
}
console.log(`机器人入座房间 ${code}：${seats.map((s) => s + 1).join('、')}号`)
setInterval(() => {}, 1 << 30)
