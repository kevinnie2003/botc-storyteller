// 入夜、天亮按钮：先弹确认框，免得误点（开着联机房间时玩家手机会跟着弹入夜、天亮的卡片）。
// 处决台上的人还活着、有人挂着“死亡”标签还活着时，确认框多一个“顺便让他死”的选项（不自动做，说书人自己选）；
// 天亮时这样点死的，身上的“死亡”标签用完了，一起移除（规矩上天亮宣布死讯后就拿掉，留着下一夜挂到别人身上会问“移到”）。
// 开着房间时，天亮前还有人没回应“让他选”也写进确认框（不回应的那条要到下一晚才收回）；今晚还有谁没唤醒也写。
// 白天有一次提名投到一半、票还没记下时，入夜的确认框也写（入夜后那几票就没了，2026-12-22）。
// 新手教程里普通的确认不问，教程要玩家点一下就切过去；处决、“死亡”标签的提醒照样弹
import { goDay, goNight, toggleAlive } from '../game/actions'
import { game, setGame } from '../game/store'
import { markedDead, waitingExecution, withoutDeathTags } from '../game/phasePrompts'
import { notWoken } from '../game/nightOrder'
import { STORYTELLER_SEAT } from '../game/deathRules'
import { registerUndo } from '../game/undo'
import { useNav } from '../nav'
import { unansweredChoose } from '../net/host'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

const seatList = (seats: number[]) => seats.map((i) => t('{n}号', { n: i + 1 })).join(t('、'))

export function askGoNight() {
  const s = game()
  if (s.gameState !== 2) return
  const seat = waitingExecution(s.allLogs, s.playersIsAlive, s.aliveCount)
  // 新手教程里普通的确认不问；有人要处决时照样提醒，教程里也要教这个
  if (seat < 0 && useNav.getState().demo) { goNight(); return }
  const { from, to } = s.voteDraft
  const who = (i: number) => (i === STORYTELLER_SEAT ? t('说书人') : seatList([i]))
  const unsaved = from >= 0 && to >= 0 ? t('{from} 提名 {to} 的投票尚未记录，入夜后将丢失。', { from: who(from), to: who(to) }) : ''
  if (seat < 0) {
    showAlert({
      title: t('确定入夜？'),
      message: unsaved || undefined,
      buttons: [{ label: t('取消'), role: 'cancel' }, { label: unsaved ? t('仍然入夜') : t('入夜'), action: goNight }],
    })
    return
  }
  showAlert({
    title: t('确定入夜？'),
    message: [t('处决台上是 {who}，还没有处决。', { who: seatList([seat]) }), unsaved].filter(Boolean).join('\n'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('处决 {who} 并入夜', { who: seatList([seat]) }), role: 'destructive', action: () => { toggleAlive(seat); goNight() } },
      { label: t('直接入夜'), action: goNight },
    ],
  })
}

export function askGoDay() {
  const s = game()
  if (s.gameState !== 1 && s.gameState !== 3) return
  const seats = markedDead(s.playersStates, s.playersIsAlive)
  const demo = useNav.getState().demo
  const waiting = demo ? [] : unansweredChoose()
  // 今晚还没唤醒的：多了只写前几个
  const rest = demo ? [] : notWoken(s)
  const names = rest.slice(0, 5).map((r) => (r.playerID >= 0 ? `${t('{n}号', { n: r.playerID + 1 })} ${r.characterName}` : r.characterName)).join(t('、'))
  const waitLine = [
    rest.length ? (rest.length > 5 ? t('今晚还没唤醒：{who}，一共 {n} 个。', { who: names, n: rest.length }) : t('今晚还没唤醒：{who}。', { who: names })) : '',
    waiting.length ? t('{who} 还没回应“让他选”。', { who: seatList(waiting) }) : '',
  ].filter(Boolean).join('\n')
  if (!seats.length && demo) { goDay(); return }
  if (!seats.length) {
    showAlert({
      title: t('确定天亮？'),
      message: waitLine || undefined,
      buttons: [{ label: t('取消'), role: 'cancel' }, { label: waitLine ? t('仍然天亮') : t('天亮'), action: goDay }],
    })
    return
  }
  // 先点死再天亮：死亡记在夜里，算昨晚死的
  showAlert({
    title: t('确定天亮？'),
    message: [t('{who} 挂着“死亡”标记，还活着。', { who: seatList(seats) }), waitLine].filter(Boolean).join('\n'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('天亮，{who} 死亡', { who: seatList(seats) }), role: 'destructive', action: () => { dieAtDawn(seats); goDay() } },
      { label: t('只天亮'), action: goDay },
    ],
  })
}

/** 天亮时点死挂着“死亡”标签的人，移除他们的“死亡”标签；撤销时复活、标签放回去 */
function dieAtDawn(seats: number[]) {
  const before = game()
  const had = new Set(before.allLogs.map((l) => l.id))
  seats.forEach((i) => toggleAlive(i))
  const added = new Set(game().allLogs.filter((l) => !had.has(l.id)).map((l) => l.id))
  setGame((s) => ({ playersStates: withoutDeathTags(s.playersStates, seats) }))
  registerUndo(t('{who} 已死亡', { who: seatList(seats) }), () => setGame((s) => {
    const revived = seats.filter((i) => before.playersIsAlive[i] && !s.playersIsAlive[i]).length
    const back = <T,>(now: T[], was: T[]) => now.map((x, i) => (seats.includes(i) && i < was.length ? was[i] : x))
    return {
      playersIsAlive: back(s.playersIsAlive, before.playersIsAlive),
      playersHasDeathVote: back(s.playersHasDeathVote, before.playersHasDeathVote),
      playersStates: back(s.playersStates, before.playersStates),
      aliveCount: s.aliveCount + revived,
      allLogs: s.allLogs.filter((l) => !added.has(l.id)),
    }
  }))
}
