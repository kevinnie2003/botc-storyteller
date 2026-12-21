// 玩家的新手教程：在演示房间（net/playerDemo.ts）里，跟着说明卡片把三叉戟联机真的点一遍。
// 卡片和遮罩用说书人教程的 TourOverlay；说书人那边做什么由每一步的 prepare 推着演示房间走，“帮我做”时下一步的 prepare 替玩家做完上一步。
// 演示里的东西都不连网、不留下（localStorage 是内存里的一份）
import { useMemo } from 'react'
import { TourOverlay, type TourStep } from '../tutorial/TourOverlay'
import { ackMessage, claimSeat, respondMessage, sendWhisper, usePlayer, voteMvp } from '../net/player'
import { demoHost } from '../net/playerDemo'
import type { RoomMessage } from '../net/protocol'
import { HOME } from '../site'
import { CLOSE_PHASE_BANNER } from './PhaseBanner'
import { t } from '../i18n'

const state = () => usePlayer.getState()
const last = (kind: RoomMessage['kind']) => [...state().inbox].reverse().find((m) => m.kind === kind)
const shown = (id: string) => !!document.querySelector(`[data-tour="${id}"]`)
const later = (fn: () => void, ms = 400) => { window.setTimeout(fn, ms) }

/** 没坐下就替他坐第一个空座位 */
function ensureSeated() {
  const s = state()
  if (s.seat >= 0) return
  const open = s.room?.seats.findIndex((x) => !x.taken) ?? -1
  let name = ''
  try { name = localStorage.getItem('RoomPlayerName')?.trim() ?? '' } catch { /* 用默认的 */ }
  if (open >= 0) claimSeat(open, name || t('我'))
}
function ensureRole() {
  ensureSeated()
  later(() => {
    const role = last('role')
    if (!role) demoHost()?.sendRole()
  }, 200)
}
function ackRole() {
  const role = last('role')
  if (role && !role.readAt) ackMessage(role.id)
}
/** 替他选两个人：左右两边的邻座 */
function answerChoose() {
  const m = last('choose')
  const seat = state().seat
  if (m && !m.readAt) respondMessage(m.id, [(seat + 1) % 8, (seat + 7) % 8])
}
/** 卡片弹出来过、又关掉了（刚换阶段时卡片还没弹出来，不能算关掉了） */
let sawBanner = false
function bannerClosed() {
  if (shown('phase-banner')) sawBanner = true
  return sawBanner && !shown('phase-banner')
}
function closeBanner() { window.dispatchEvent(new Event(CLOSE_PHASE_BANNER)) }
function infoAfterChoose() { const c = last('choose'), m = last('text'); return c && m && m.sentAt >= c.sentAt ? m : undefined }

function steps(): TourStep[] {
  return [
    {
      title: t('玩家新手教程'),
      lines: [
        t('这是一个演示房间：说书人和另外 7 个玩家都是模拟的，不连网，你点的东西不会发给任何人。'),
        t('跟着提示点一遍，大约三分钟。'),
      ],
    },
    {
      targets: ['seat-name', 'seat-grid'], interactive: true, phoneCard: 'bottom', skipLabel: t('帮我坐下'),
      title: t('入座'),
      lines: [t('先填昵称，再点你坐的座位号。'), t('真的房间里，按你在桌上实际坐的位置选，座位号要和说书人的魔典对上。')],
      done: () => state().seat >= 0,
    },
    {
      targets: ['player-tabs'], prepare: ensureSeated,
      title: t('上面一排'),
      lines: [
        t('玩家：谁坐几号、谁死了、谁还有死人票。'),
        t('角色：这个剧本的全部角色和能力，还能生成剧本图。'),
        t('账号：登录后记战绩；换座位、离开座位也在这里。'),
      ],
    },
    {
      targets: ['player-main'], interactive: true, prepare: ensureRole,
      title: t('收到角色'),
      lines: [t('说书人发来了你的角色。长按按钮，进度条满了才显示，松手就藏起来，别让旁边的人看到。'), t('看完点“记住了”。')],
      done: () => !!last('role')?.readAt,
    },
    {
      targets: ['phase-banner', 'role-hold'], interactive: true, skipLabel: t('下一步'), prepare: () => { sawBanner = false; ackRole(); demoHost()?.startNight() },
      title: t('天黑了'),
      lines: [
        t('说书人开始游戏，入夜后手机变成深色。夜里请把页面开着，屏幕会一直亮着。'),
        t('底下随时能长按再看一次角色。开始游戏时自动锁住，点右边的锁解开。'),
        t('点“知道了”继续。'),
      ],
      done: () => state().room?.night === true && bannerClosed(),
    },
    {
      targets: ['player-main'], interactive: true, phoneCard: 'top', prepare: () => { demoHost()?.startNight(); closeBanner(); later(() => demoHost()?.sendChoose()) },
      title: t('说书人唤醒你'),
      lines: [t('你是占卜师：每晚选两名玩家，得知他们之中有没有恶魔。'), t('点两个座位，再点底下的按钮确认。')],
      done: () => !!last('choose')?.readAt,
    },
    {
      targets: ['player-main'], interactive: true, prepare: () => { answerChoose(); later(() => demoHost()?.sendInfo(), 700) },
      title: t('收到信息'),
      lines: [t('说书人的回答用大字显示，看完点“知道了”。'), t('信息可能是假的：你中毒、醉酒时，说书人会给你错误的信息，你自己不知道。')],
      done: () => !!infoAfterChoose()?.readAt,
    },
    {
      targets: ['phase-banner'], interactive: true, skipLabel: t('下一步'),
      prepare: () => {
        sawBanner = false
        answerChoose()
        later(() => { const m = infoAfterChoose(); if (m && !m.readAt) ackMessage(m.id); demoHost()?.dawn() }, 300)
      },
      title: t('天亮了'),
      lines: [
        t('入夜、天亮时会弹一张卡片，写昨晚谁死了、今天谁被处决。第一个白天写的“说书人吊死在钟楼上”是个玩笑。'),
        t('点“知道了”关闭。白天的讨论、提名和投票都在桌上当面进行。'),
        t('血染钟楼是逻辑游戏，只盘大家说的话。每个人都要看手机收信息、写笔记，谁在看手机说明不了什么。'),
      ],
      done: () => state().room?.phase === '第1天' && bannerClosed(), // i18n-ignore 阶段名是数据
    },
    {
      targets: ['whisper-button'], interactive: true, prepare: () => demoHost()?.dawn(),
      title: t('私信说书人'),
      lines: [t('不懂的规则、想发动能力、想私聊，都可以点这里写给说书人，只有说书人看得到。'), t('点开试试。')],
      done: () => shown('whisper-page'),
    },
    {
      targets: ['whisper-input'], interactive: true,
      title: t('写一句'),
      lines: [t('随便写一句，点“发送”。'), t('说书人发给你的信息、你每晚选了谁，也都记在这一页。')],
      done: () => state().sent.length > 0,
    },
    {
      targets: ['whisper-page'], interactive: true, phoneCard: 'bottom',
      prepare: () => { if (!state().sent.length) sendWhisper('text', t('你好，第一次玩，请多关照')) },
      title: t('说书人回复了'),
      lines: [t('说书人的回复出现在这里。看完点右上角的 ✕ 关闭。')],
      done: () => !shown('whisper-page'),
    },
    {
      targets: ['notes-button'],
      title: t('笔记'),
      lines: [
        t('座位围成一圈，点座位标他像善良还是邪恶、猜他是什么角色；也能随手写文字。'),
        t('笔记只存在这台手机上，每局开始游戏时自动清空。'),
      ],
    },
    {
      targets: ['phase-banner', 'player-tabs'], interactive: true, phoneCard: 'bottom', prepare: () => demoHost()?.secondDay(),
      title: t('有人死了'),
      lines: [t('到了第二天。玩家列表里写着谁被处决、谁死了。点“玩家”看看。')],
      done: () => shown('players-page'),
    },
    {
      targets: ['players-page'], interactive: true, phoneCard: 'bottom',
      title: t('死了也还在游戏里'),
      lines: [t('死了的人还能说话，整局还能投一次票（死人票），阵营赢了也算赢。'), t('看完点右上角的 ✕ 关闭。')],
      done: () => !shown('players-page'),
    },
    {
      targets: ['mvp'], interactive: true, prepare: () => demoHost()?.end(),
      title: t('游戏结束'),
      lines: [t('说书人宣布结果后，手机上显示你这一方赢了没有。'), t('大家投一票选全场 MVP，可以投自己：点一个人，再点确认，投了就不能改。')],
      done: () => state().mvpPick !== null,
    },
    {
      targets: ['player-main'], interactive: true,
      prepare: () => {
        demoHost()?.end()
        later(() => { if (state().mvpPick === null) voteMvp((state().seat + 3) % 8); later(() => demoHost()?.revealMvp(), 500) }, 200)
      },
      title: t('公布结果'),
      lines: [
        t('所有人投完就公布 MVP。下面还能给说书人点赞或点踩，是匿名的。'),
        t('登录了账号的话，这局的角色、输赢和成就都会记进战绩，还能看整局的复盘。'),
      ],
    },
    {
      title: t('演示结束'),
      lines: [
        t('真的房间里，说书人会告诉你四位房间号，在三叉戟首页“我是玩家”里输入就能进。'),
        t('第一次玩血染钟楼的话，先看看首页的“新手规则”。'),
      ],
    },
  ]
}

export function PlayerTour() {
  const list = useMemo(() => steps(), [])
  return <TourOverlay steps={list} onFinish={() => location.replace(HOME)} />
}
