// 加标签的弹出页，和放标签、移标签的几个函数
// currentSelectedPlayerIDForReminder >= 0 是给座位加，-2 是全局标签
import { useState } from 'react'
import type { Reminder } from '../game/types'
import { makeReminder, reminderId } from '../game/types'
import { game, setGame, useGame } from '../game/store'
import { makeLog } from '../game/log'
import { registerUndo } from '../game/undo'
import { team2Int } from '../game/loadScript'
import { teamIdInk } from '../game/teams'
import { CachedImage } from '../ui/CachedImage'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { PlainTextArea } from '../ui/PlainTextArea'
import { useCompact } from '../ui/compact'
import { Page } from '../ui/Page'
import { SelectField } from '../ui/SelectField'
import { tagChoices } from '../game/tagChoices'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'
import { disablingTag } from '../game/sourceTags'
import { offerSourceTags } from './SourceTags'

/** 给几个座位一起放上同一个标记（夜晚顺序里玩家选好人后一键放标记），记进记录，一次撤销全部收回 */
export function addSeatReminder(targets: number[], selected: Reminder) {
  const s = game()
  const seats = targets.filter((x) => x >= 0 && x < s.playersStates.length)
  if (!seats.length) return
  const entries = s.gameState === 0 ? [] : seats.map((target) => {
    const ch = s.playersAssignedCharacters[target]
    return makeLog({
      message: `${selected.effect}`, messager: target + 1, source: selected.from, type: 1, characterName: ch.name,
      playerNumbers: [selected.playerId], playerCharacters: [ch.name, selected.from],
      playerTeams: [team2Int(ch.team), selected.team],
    })
  })
  const ids = new Set(entries.map((e) => e.id))
  const id = reminderId(selected)
  setGame({
    playersStates: s.playersStates.map((x, i) => (seats.includes(i) ? [...x, selected] : x)),
    allLogs: [...s.allLogs, ...entries],
  })
  // 挂上“死亡”“中毒”“醉酒”：他放在别人身上的标签问一下要不要移除、倒置
  if (disablingTag(selected)) seats.forEach((seat) => offerSourceTags(seat, selected))
  const names = seats.map((n) => t('{n}号', { n: n + 1 })).join(t('、'))
  registerUndo(t('已给 {seats} 加上“{effect}”', { seats: names, effect: selected.effect }), () => {
    setGame((st) => ({
      playersStates: st.playersStates.map((list, n) => {
        if (!seats.includes(n)) return list
        for (let k = list.length - 1; k >= 0; k--) if (reminderId(list[k]) === id) return list.filter((_, j) => j !== k)
        return list
      }),
      allLogs: st.allLogs.filter((l) => !ids.has(l.id)),
    }))
  })
}

/** 同一个标签（同一个人放的）已经在哪些座位上 */
function seatsWithReminder(states: Reminder[][], r: Pick<Reminder, 'from' | 'effect' | 'playerId'>): number[] {
  return states.flatMap((list, i) => (list.some((x) => x.from === r.from && x.effect === r.effect && x.playerId === r.playerId) ? [i] : []))
}

/** 还留在以前那个人身上、多半该拿掉的座位。“死亡”标签放在死了的人身上就该留着，不算 */
export function staleSeats(s: { playersStates: Reminder[][]; playersIsAlive: boolean[] }, r: Pick<Reminder, 'from' | 'effect' | 'playerId'>): number[] {
  const death = /^(死亡|Dead)$/i.test(r.effect) // i18n-ignore 比较的是剧本里的标签
  return seatsWithReminder(s.playersStates, r).filter((i) => !(death && !s.playersIsAlive[i]))
}

/** 从几个座位上拿掉同一个标签，记进记录，一次撤销全部放回 */
export function takeSeatReminder(seats: number[], r: Pick<Reminder, 'from' | 'effect' | 'playerId'>) {
  const s = game()
  const same = (x: Reminder) => x.from === r.from && x.effect === r.effect && x.playerId === r.playerId
  const before = s.playersStates
  const targets = seats.filter((i) => before[i]?.some(same))
  if (!targets.length) return
  const entries = s.gameState === 0 ? [] : targets.map((i) => {
    const ch = s.playersAssignedCharacters[i]
    const x = before[i].find(same)!
    return makeLog({
      message: `${x.effect}`, messager: i + 1, source: x.from, type: 14, characterName: ch.name,
      playerNumbers: [i + 1], playerCharacters: [ch.name, x.from], playerTeams: [team2Int(ch.team), x.team],
    })
  })
  const ids = new Set(entries.map((e) => e.id))
  const taken = new Map(targets.map((i) => [i, before[i].find(same)!]))
  setGame({
    playersStates: before.map((list, i) => (targets.includes(i) ? list.filter((x) => x !== taken.get(i)) : list)),
    allLogs: [...s.allLogs, ...entries],
  })
  const names = targets.map((n) => t('{n}号', { n: n + 1 })).join(t('、'))
  registerUndo(t('已移除 {seats} 的“{effect}”', { seats: names, effect: r.effect }), () => {
    setGame((st) => ({
      playersStates: st.playersStates.map((list, i) => (taken.has(i) ? [...list, taken.get(i)!] : list)),
      allLogs: st.allLogs.filter((l) => !ids.has(l.id)),
    }))
  })
}

export function TagPicker() {
  const show = useGame((s) => s.selectNewReminder)
  return show ? <TagView /> : null
}

function addGlobalReminder(selected: Reminder) {
  const s = game()
  const id = reminderId(selected)
  const entry = s.gameState === 0 ? null : makeLog({
    message: `${selected.effect}`, messager: -20, source: selected.from, type: 16, characterName: '全局', // i18n-ignore 记录的字段是数据
    playerNumbers: [selected.playerId], playerCharacters: [selected.from], playerTeams: [selected.team],
  })
  setGame({ globalStates: [...s.globalStates, selected], allLogs: entry ? [...s.allLogs, entry] : s.allLogs })
  registerUndo(t('已加上全局标记“{effect}”', { effect: selected.effect }), () => {
    setGame((st) => {
      const i = st.globalStates.findLastIndex((x) => reminderId(x) === id)
      if (i < 0) return {}
      return {
        globalStates: st.globalStates.filter((_, k) => k !== i),
        allLogs: entry ? st.allLogs.filter((l) => l.id !== entry.id) : st.allLogs,
      }
    })
  })
}

/** 点了一个标签：马上放上，关掉这一页 */
function pick(selected: Reminder) {
  const s = game()
  const target = s.currentSelectedPlayerIDForReminder
  const place = () => {
    setGame({ selectNewReminder: false })
    if (target >= 0) addSeatReminder([target], selected)
    else addGlobalReminder(selected)
  }
  // 剧本里只有一枚的标签（投毒者的“中毒”）还在上一个人身上：多半是换了人，问一下要不要挪过来
  const copies = s.allReminders.filter((r) => r.from === selected.from && r.effect === selected.effect).length
  const old = target >= 0 && selected.playerId >= 0 && copies <= 1 ? staleSeats(s, selected).filter((i) => i !== target) : []
  if (!old.length) { place(); return }
  const names = old.map((n) => t('{n}号', { n: n + 1 })).join(t('、'))
  showAlert({
    title: t('{seats} 已有“{effect}”标记', { seats: names, effect: selected.effect }),
    buttons: [
      {
        label: t('移到 {n}号', { n: target + 1 }),
        action: () => {
          setGame({ selectNewReminder: false })
          moveSeatReminder(old, target, selected)
        },
      },
      { label: t('两个都保留'), action: place },
      { label: t('取消'), role: 'cancel' },
    ],
  })
}

/** 挪标签：从旧的座位拿掉、放到新的座位上，一次撤销两步一起退回 */
function moveSeatReminder(from: number[], to: number, r: Reminder) {
  const { playersStates, allLogs } = game()
  takeSeatReminder(from, r)
  addSeatReminder([to], r)
  const added = new Set(game().allLogs.slice(allLogs.length).map((l) => l.id))
  const touched = new Set([...from, to])
  registerUndo(t('已将“{effect}”移到 {n}号', { effect: r.effect, n: to + 1 }), () => {
    setGame((st) => ({
      playersStates: st.playersStates.map((list, i) => (touched.has(i) ? playersStates[i] ?? list : list)),
      allLogs: st.allLogs.filter((l) => !added.has(l.id)),
    }))
  })
}

/** 正在唤醒的人的标签排在最前面，单独一组 */
function grouped(list: Reminder[]): { title: string; items: Reminder[] }[] {
  const s = game()
  const awake = s.gameState === 1 || s.gameState === 3 ? s.currentlyAwakePlayerIndex : -1
  const mine = awake >= 0 ? list.filter((r) => r.playerId === awake) : []
  if (!mine.length) return [{ title: '', items: list }]
  return [
    { title: `${t('{n}号', { n: awake + 1 })} ${s.playersAssignedCharacters[awake]?.name ?? ''}`, items: mine },
    { title: t('其他标记'), items: list.filter((r) => r.playerId !== awake) },
  ]
}
const groupTitle: React.CSSProperties = { ...rounded(15, 800), color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }
const bigButton = (primary = false): React.CSSProperties => ({
  ...rounded(17, 800), flex: '1 1 0', height: 48, borderRadius: 14,
  background: primary ? 'var(--accent)' : 'var(--panel2)', color: primary ? 'var(--accentInk)' : 'var(--ink)',
})

/** 自定义一个标签：写名字、选是谁放的（某个座位或说书人） */
function CustomTag({ onDone, onCancel }: { onDone: (r: Reminder) => void; onCancel: () => void }) {
  const players = useGame((s) => s.playersAssignedCharacters)
  const [name, setName] = useState('')
  // 默认是说书人放的（全局）
  const [source, setSource] = useState(players.length)
  const done = () => {
    if (!name) return
    const seat = source >= 0 && source < players.length ? source : -1
    onDone(makeReminder(
      seat >= 0 ? players[seat].name : '说书人', // i18n-ignore 标签来源是数据
      name,
      seat >= 0 ? team2Int(players[seat].team) : 5,
      seat < 0,
      seat >= 0 ? seat : -2,
    ))
  }
  const sources = [
    ...players.map((p, i) => ({ value: i, label: `${t('{n}号', { n: i + 1 })} ${p.name}` })),
    { value: players.length, label: t('说书人') },
  ]
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      background: 'var(--sheetdim)', animation: 'st-fade .25s ease-in-out',
    }}>
      <div className="st-raised" style={{ width: '100%', maxWidth: 380, background: 'var(--paper)', borderRadius: 20, padding: 18, display: 'flex', flexDirection: 'column', gap: 14, boxShadow: '0 10px 40px rgba(0,0,0,.2)' }}>
        <div style={rounded(19, 900)}>{t('新标记')}</div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={rounded(15, 700)}>{t('标记名字')}</span>
          <PlainTextArea
            singleLine
            autoFocus
            value={name}
            placeholder={t('输入标记名字')}
            onChange={setName}
            onEnter={done}
            style={{
              // 16 号以上 iOS 不会自动放大
              fontSize: 17, height: 44, lineHeight: '44px', padding: '0 12px', background: 'var(--panel2)', color: 'var(--ink)', border: 'none', outline: 'none', borderRadius: 12,
              fontFamily: 'system-ui, -apple-system, "PingFang SC", sans-serif',
            }}
          />
        </label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={rounded(15, 700)}>{t('标记来源')}</span>
          <SelectField options={sources} value={source} onChange={setSource} />
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onCancel} style={bigButton()}>{t('取消')}</button>
          <button onClick={done} disabled={!name} style={{ ...bigButton(true), opacity: name ? 1 : 0.4 }}>{t('确认')}</button>
        </div>
      </div>
    </div>
  )
}

/** 选标签页：剧本里的标签一枚一枚排开，点一枚就放上；最后一个“自定义” */
function TagView() {
  const target = useGame((s) => s.currentSelectedPlayerIDForReminder)
  const characters = useGame((s) => s.characters)
  const compact = useCompact()
  // 打开时算一次
  const [groups] = useState(() => { const s = game(); return grouped(tagChoices(s.allReminders, s.playersAssignedCharacters, s.selectedFabledCharacters)) })
  const [custom, setCustom] = useState(false)
  const iconOf = (name: string) => characters.find((c) => c.name === name)?.imageURL ?? ''
  const addCustom = (r: Reminder) => {
    setGame((s) => ({ allReminders: [...s.allReminders, r] }))
    pick(r)
  }
  return (
    <Page title={target >= 0 ? t('给 {n}号 加标记', { n: target + 1 }) : t('加全局标记')} zIndex={112} width={640} onClose={() => setGame({ selectNewReminder: false })} scroll={false}>
      <div data-tour="tag.panel" className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: compact ? '14px 12px 24px' : '18px 22px 28px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {groups.map((g, gi) => (
          <div key={gi} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: gi ? 10 : 0 }}>
            {g.title ? <div style={groupTitle}>{g.title}</div> : null}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: compact ? 8 : 10 }}>
              {g.items.map((r, i) => <PickChip big={!compact} key={i} reminder={r} imageURL={iconOf(r.from)} onTap={() => pick(r)} />)}
              {gi === groups.length - 1 ? (
                <button
                  onClick={() => setCustom(true)}
                  style={{ height: compact ? 44 : 50, padding: '0 14px 0 10px', borderRadius: 25, display: 'flex', alignItems: 'center', gap: 4, color: 'var(--ink)', background: 'var(--panel2)', ...rounded(15, 700) }}
                >
                  <SFIcon name="plus" size={20} weight="bold" />{t('自定义')}
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
      {custom ? <CustomTag onDone={addCustom} onCancel={() => setCustom(false)} /> : null}
    </Page>
  )
}
/** 选标签页的一枚标签（2026-12-19 改版，和卡片上的一样）：浅底，来源座位号、图标、字都用阵营色 */
function PickChip({ reminder, imageURL, onTap, big }: {
  reminder: Reminder
  imageURL: string
  onTap: () => void
  big: boolean
}) {
  const ink = teamIdInk(reminder.team)
  const hasSeat = reminder.playerId >= 0
  const h = big ? 50 : 44
  const icon = big ? 38 : 32
  return (
    <button
      onClick={onTap}
      style={{
        display: 'flex', alignItems: 'center', gap: 5, maxWidth: '100%', height: h, padding: imageURL ? `0 14px 0 ${hasSeat ? 4 : 5}px` : '0 14px',
        borderRadius: h / 2, background: `color-mix(in srgb, ${ink} 15%, var(--paper))`, color: ink, cursor: 'pointer',
      }}
    >
      {hasSeat ? <span style={{ ...rounded(big ? 17 : 15, 900), flexShrink: 0, padding: imageURL ? '0 1px 0 8px' : undefined }}>{reminder.playerId + 1}</span> : null}
      {imageURL ? (
        <span style={{ width: icon, height: icon, borderRadius: '50%', background: 'var(--disc)', flexShrink: 0 }}>
          <CachedImage url={imageURL} size={icon} />
        </span>
      ) : null}
      <span style={{ ...rounded(big ? 18 : 15.5, 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{reminder.effect}</span>
    </button>
  )
}
