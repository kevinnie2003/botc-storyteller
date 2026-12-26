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
        t('当前为离线演示房间，说书人及其他 7 名玩家均为模拟数据，操作不会发送给他人。'),
        t('按提示完成流程，约需 3 分钟。'),
      ],
    },
    {
      targets: ['seat-name', 'seat-grid'], interactive: true, phoneCard: 'bottom', skipLabel: t('帮我坐下'),
      title: t('入座'),
      lines: [t('填写昵称后，点击对应座位号。'), t('正式对局中请按实际座次选择，确保与说书人魔典一致。')],
      done: () => state().seat >= 0,
    },
    {
      targets: ['player-tabs'], prepare: ensureSeated,
      title: t('顶部导航'),
      lines: [
        t('玩家：查看座位分布、存活状态及死人票。'),
        t('角色：浏览剧本全部角色与能力，支持生成剧本图。'),
        t('账号：登录后记录战绩，并支持换座或离座。'),
      ],
    },
    {
      targets: ['player-main'], interactive: true, prepare: ensureRole,
      title: t('收到角色'),
      lines: [t('说书人已发送角色。长按按钮至进度条满后显示，松手隐藏，请注意遮挡屏幕。'), t('查看后点击“记住了”。')],
      done: () => !!last('role')?.readAt,
    },
    {
      targets: ['phase-banner', 'role-hold'], interactive: true, skipLabel: t('下一步'), prepare: () => { sawBanner = false; ackRole(); demoHost()?.startNight() },
      title: t('进入夜晚'),
      lines: [
        t('对局开始入夜后页面自动切换深色，请保持开启以维持屏幕常亮。'),
        t('底部按钮可随时长按查看角色；开局后自动锁定，点击右侧锁图标解锁。'),
        t('点击“知道了”继续。'),
      ],
      done: () => state().room?.night === true && bannerClosed(),
    },
    {
      targets: ['player-main'], interactive: true, phoneCard: 'top', prepare: () => { demoHost()?.startNight(); closeBanner(); later(() => demoHost()?.sendChoose()) },
      title: t('说书人唤醒你'),
      lines: [t('你是占卜师：每晚选两名玩家，得知他们之中有没有恶魔。'), t('选择两名玩家后，点击底部按钮确认。')],
      done: () => !!last('choose')?.readAt,
    },
    {
      targets: ['player-main'], interactive: true, prepare: () => { answerChoose(); later(() => demoHost()?.sendInfo(), 700) },
      title: t('收到信息'),
      lines: [t('说书人回复将以大字展示，查看后点击“知道了”。'), t('收到的信息可能为假：中毒或醉酒状态下能力失效，且本人不知情。')],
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
        t('昼夜切换时将提示昨晚死亡与当日处决结果（首日“说书人吊死在钟楼上”为开场文案）。'),
        t('点击“知道了”关闭。白天讨论、提名与投票在线下进行。'),
        t('血染钟楼以发言与逻辑推理为核心，请勿根据他人看手机的行为进行场外推断。'),
      ],
      done: () => state().room?.phase === '第1天' && bannerClosed(), // i18n-ignore 阶段名是数据
    },
    {
      targets: ['whisper-button'], interactive: true, prepare: () => demoHost()?.dawn(),
      title: t('私信说书人'),
      lines: [t('有规则疑问、能力申请或私聊需求时，可在此发送仅说书人可见的消息。'), t('点击打开。')],
      done: () => shown('whisper-page'),
    },
    {
      targets: ['whisper-input'], interactive: true,
      title: t('写一句'),
      lines: [t('输入任意内容后点击“发送”。'), t('往来信息与每晚的选择记录均汇总于此。')],
      done: () => state().sent.length > 0,
    },
    {
      targets: ['whisper-page'], interactive: true, phoneCard: 'bottom',
      prepare: () => { if (!state().sent.length) sendWhisper('text', t('你好，请多关照')) },
      title: t('说书人回复了'),
      lines: [t('回复将显示于此处，查看后点击右上角 ✕ 关闭。')],
      done: () => !shown('whisper-page'),
    },
    {
      targets: ['notes-button'],
      title: t('笔记'),
      lines: [
        t('点击圆环上的座位可标记阵营倾向与推测角色，亦可记录文字笔记。'),
        t('笔记仅保存在当前设备，每局开局时自动清空。'),
      ],
    },
    {
      targets: ['phase-banner', 'player-tabs'], interactive: true, phoneCard: 'bottom', prepare: () => demoHost()?.secondDay(),
      title: t('玩家死亡'),
      lines: [t('进入第二天，玩家列表已更新处决与死亡状态，点击“玩家”查看。')],
      done: () => shown('players-page'),
    },
    {
      targets: ['players-page'], interactive: true, phoneCard: 'bottom',
      title: t('死亡后的权限'),
      lines: [t('死亡玩家仍可发言，并保留一次死人票；所属阵营获胜时计入胜场。'), t('查看后点击右上角 ✕ 关闭。')],
      done: () => !shown('players-page'),
    },
    {
      targets: ['mvp'], interactive: true, prepare: () => demoHost()?.end(),
      title: t('游戏结束'),
      lines: [t('说书人结算后，页面将显示本方胜负。'), t('投票评选本局 MVP（可投自己）：选择一名玩家并确认，提交后无法修改。')],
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
        t('全员投票完成后公布 MVP；下方可匿名评价说书人。'),
        t('已登录账号将自动记录本局角色、胜负与成就，并支持查看复盘。'),
      ],
    },
    {
      title: t('演示结束'),
      lines: [
        t('正式对局中，向说书人获取四位房间号，在首页“我是玩家”中输入即可加入。'),
        t('如需了解基础规则，可前往首页查看“新手规则”。'),
      ],
    },
  ]
}

export function PlayerTour() {
  const list = useMemo(() => steps(), [])
  return <TourOverlay steps={list} onFinish={() => location.replace(HOME)} />
}
