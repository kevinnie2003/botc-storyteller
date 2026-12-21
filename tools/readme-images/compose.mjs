// 把截图排成 README 用的图：白底、大标题、小字说明、下面是设备
import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// 截图在 shots/ 里（shots.mjs 拍的）；用 file:// 地址，Windows 路径也能用
// README_LANG=en 排英文版：截图用 shots-en/，输出到 docs/images/en/
const EN = process.env.README_LANG === 'en'
const dir = pathToFileURL(resolve(EN ? 'shots-en' : 'shots')).href
const out = process.env.OUT || resolve(EN ? '../../docs/images/en' : '../../docs/images') + '/'
mkdirSync(out, { recursive: true })
const ipad = (src, w = 1080) => `<div class="ipad"><img src="${dir}/${src}" style="width:${w}px"></div>`
const phone = (src, w = 380) => `<div class="phone"><img src="${dir}/${src}" style="width:${w}px"></div>`
// 电脑上的浏览器：深色框，顶上一条带三个圆点的标题栏
const mac = (src, w = 1100) => `<div class="mac"><div class="bar"><i></i><i></i><i></i></div><img src="${dir}/${src}" style="width:${w}px"></div>`
// 剧本图：没有设备框，纸张带阴影
const sheet = (src, w = 470) => `<div class="sheet"><img src="${dir}/${src}" style="width:${w}px"></div>`

// 英文版的标题和说明，按文件名对上
const english = {
  'home.jpg': ['Trident', 'Grimoire, phone play, script library and maker, tutorials and community'],
  'library.jpg': ['Script library', 'Over a thousand scripts to search and filter; open one to see every character, and upload your own'],
  'maker.jpg': ['Script maker', 'Pick characters, write your own, arrange the night order, and watch the sheet update on the right'],
  'sheets.jpg': ['Script sheets', 'Classic style in seven colours and nine title styles, from any script JSON'],
  'community.jpg': ['Community', 'Set up a game night, share games and scripts, and talk rules'],
  'learn.jpg': ['Beginner rules', 'Nine short chapters with small examples to tap through, and a quiz at the end'],
  'tutorial.jpg': ['Try it first', 'Pick a tutorial, then walk through a pretend room on the real player screens'],
  'grimoire.jpg': ['Grimoire on your phone', 'Run the whole game one-handed; seats as cards, a round table or a list'],
  'start.jpg': ['Start a game', 'Tap Start on the home page, pick a script, choose the characters and pass the phone around to draw'],
  'night.jpg': ['Night order', 'Only characters in play; tap a row to wake them, then send their info to their phone'],
  'tablet.jpg': ['Tablet and computer', 'On a big screen the seats, night order and voting sit side by side'],
  'online.jpg': ['Trident Online', 'Open a room and players join on their phones with the room code'],
  'choose.jpg': ['Night choices', 'Set what they may choose, and players pick players and characters on their phone'],
  'whisper.jpg': ['Messages', 'Every seat\'s messages and group chats, with word blocks to build a line'],
  'record.jpg': ['Record the day', 'Tap the mic during the day and the talk turns into text, for you and for the AI recap'],
  'player-night.jpg': ['Receiving info', 'Choose players, read info and hold to see your character, no eyes closed'],
  'player-day.jpg': ['Notes', 'Jot down claims or mark them on the seat circle, lock your character, check every ability'],
  'ending.jpg': ['End and recap', 'Confetti for the winners, an MVP vote and a Storyteller rating, and the recap on every phone'],
  'perf.jpg': ['Who did what', 'Night by night and day by day: picks, info received, nominations and votes, with everyone on one chart'],
  'stats.jpg': ['My stats', 'Sign in and every game is recorded: win rate, votes, MVPs and achievements'],
  'me.jpg': ['Me', 'Avatar, stats, friends and notifications, plus how to add the site to your home screen'],
}
// 主网站在前（首页、剧本库、工坊、社区、新手），后面是说书人和玩家；手机说书是主力，说书人这边几乎都拍手机，平板只留一张
const slides = [
  ['home.jpg', '三叉戟', '血染钟楼万能工具：说书人魔典、玩家手机联机、剧本库、剧本工坊、新手教程和社区', mac('home-wide.png', 1060) + phone('home-phone.png', 330)],
  ['library.jpg', '剧本库', '上千份剧本，能搜能筛，点开先看全部角色，登录后也能上传自己的', phone('lib-list.png') + phone('lib-script.png') + phone('lib-script-2.png')],
  ['maker.jpg', '剧本工坊', '挑角色、写原创角色、排夜晚顺序，右边的剧本图跟着变', mac('maker-wide.png', 1320)],
  ['sheets.jpg', '剧本图', '经典样式，七种配色、九种标题，手上只有剧本 JSON 也能直接生成', sheet('sheet-a.png') + sheet('sheet-b.png') + sheet('sheet-c.png')],
  ['community.jpg', '社区', '约人开局、分享对局和剧本、聊规则', phone('com-list.png') + phone('com-meet.png') + phone('com-meet-2.png')],
  ['learn.jpg', '新手规则', '九章规则，每章配能动手点的小例子，最后有小测验', mac('rules-wide.png', 1060) + phone('rules-phone.png', 330)],
  ['tutorial.jpg', '先试一遍', '选一个教程，在模拟的房间里把真界面点一遍', phone('tut-picker.png') + phone('tour-05.png') + phone('tour-06.png')],
  ['grimoire.jpg', '手机就是魔典', '一只手就能带完一局，座位摆成卡片、圆桌还是名册随你选', phone('phone-cards.png') + phone('phone-ring.png') + phone('phone-ledger.png')],
  ['start.jpg', '开局', '首页点“开始说书”，挑一份剧本，选好角色，把手机递给玩家抽', phone('lib-start.png') + phone('phone-setup.png')],
  ['night.jpg', '夜晚顺序', '只列在场角色，点一行就唤醒；首夜信息按场上情况写好，发到玩家手机上', phone('phone-mark.png') + phone('phone-draft.png')],
  ['tablet.jpg', '平板和电脑', '大屏上座位、夜晚顺序和投票摆在一屏', ipad('ipad-night.png')],
  ['online.jpg', '三叉戟联机', '开一个房间，玩家用手机输入房间号入座，夜里的信息直接发到手机上', phone('phone-room.png') + phone('p-seat.png')],
  ['choose.jpg', '夜里选人', '设好能选什么，玩家在手机上选人、选角色', phone('phone-choose.png') + phone('p-choose-role.png')],
  ['whisper.jpg', '私信', '私信列表里有群聊，点词块拼一句话发过去', phone('phone-whispers.png') + phone('phone-chat.png')],
  ['record.jpg', '录公聊', '白天点一下麦克风，公聊自动转成文字，复盘时能翻，AI 复盘也会参考', phone('phone-record.png') + phone('phone-talk.png')],
  ['player-night.jpg', '玩家收信息', '夜里看手机选人、收信息、长按看身份，不用闭眼，也不怕场外', phone('p-choose.png') + phone('p-info.png') + phone('p-role.png')],
  ['player-day.jpg', '记笔记', '随手记谁报了什么身份，也能在座位圆盘上标，身份可以上锁防误触，全部角色能力随时查', phone('p-day-locked.png', 310) + phone('p-notes.png', 310) + phone('p-notes-circle.png', 310) + phone('p-script.png', 310)],
  ['ending.jpg', '结束和复盘', '胜利方放礼炮，大家评 MVP、给说书人打分，复盘推到每个人的手机上', phone('phone-review.png') + phone('p-win.png') + phone('p-lose.png')],
  ['perf.jpg', '看表现', '每一夜选了谁、收到什么信息，每一天提名投票，全场一张图看完', phone('p-perf-mine.png') + phone('p-perf-all.png')],
  ['stats.jpg', '查战绩', '登录后每局自动记战绩，胜率、提名投票、MVP 一目了然，还能解锁成就', phone('p-stats.png') + phone('p-badges.png') + phone('p-end-badges.png')],
  ['me.jpg', '我的', '头像、战绩、好友和通知都在这里，还教你把网站加到主屏幕', phone('me-phone.png') + phone('install.png')],
]

const page = (title, sub, devices) => `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; width: 1600px; height: 1200px; background: #fff; font-family: '.SF NS Rounded', 'Yuanti SC', 'Arial Rounded MT Bold', 'YouYuan', 'Nowar Rounded CN', sans-serif; color: #111;
    display: flex; flex-direction: column; align-items: center; }
  h1 { font-size: 92px; font-weight: 700; margin: 80px 0 18px; letter-spacing: 2px; }
  p { font-size: 32px; color: #6b6b6b; margin: 0 0 56px; font-weight: 400; }
  .row { display: flex; gap: 44px; align-items: center; }
  .ipad { background: #1d1d1f; border-radius: 46px; padding: 24px; box-shadow: 0 30px 70px rgba(0,0,0,.16); }
  .ipad img { display: block; border-radius: 20px; }
  .phone { background: #1d1d1f; border-radius: 54px; padding: 13px; box-shadow: 0 30px 70px rgba(0,0,0,.16); }
  .phone img { display: block; border-radius: 42px; }
  .mac { background: #1d1d1f; border-radius: 22px; padding: 0 12px 12px; box-shadow: 0 30px 70px rgba(0,0,0,.16); }
  .mac .bar { height: 34px; display: flex; align-items: center; gap: 9px; padding-left: 6px; }
  .mac .bar i { width: 12px; height: 12px; border-radius: 50%; background: #5a5a5e; }
  .mac img { display: block; border-radius: 8px; }
  .sheet img { display: block; border-radius: 10px; box-shadow: 0 24px 60px rgba(0,0,0,.2); }
</style></head><body><h1>${title}</h1><p>${sub}</p><div class="row">${devices}</div></body></html>`

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true })
const p = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1 })
// node compose.mjs start.jpg 只出这一张
const only = process.argv.slice(2)
for (const [name, zhTitle, zhSub, devices] of slides.filter(([n]) => only.length === 0 || only.includes(n))) {
  const [title, sub] = EN ? english[name] : [zhTitle, zhSub]
  const file = resolve(`slide-${EN ? 'en-' : ''}${name}.html`)
  writeFileSync(file, page(title, sub, devices))
  await p.goto(pathToFileURL(file).href)
  await p.waitForTimeout(300)
  await p.screenshot({ path: out + name, type: 'jpeg', quality: 82 })
  console.log('ok', name)
}
await browser.close()
