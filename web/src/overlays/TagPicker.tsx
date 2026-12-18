// 选标签，对应 SubViews/TagView.swift
// currentSelectedPlayerIDForReminder >= 0 是给座位加，-2 是全局标签
import { useState } from 'react'
import type { Character, Reminder } from '../game/types'
import { makeReminder, reminderId } from '../game/types'
import { game, setGame, useGame } from '../game/store'
import { makeLog } from '../game/log'
import { registerUndo } from '../game/undo'
import { team2Int } from '../game/loadScript'
import { teamIdColor } from '../game/teams'
import { CachedImage } from '../ui/CachedImage'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { PlainTextArea } from '../ui/PlainTextArea'
import { useCompact } from '../ui/compact'
import { MobilePage } from '../mobile/MobilePage'
import { MenuPicker, OverlayLayer, PanelHeader, panelHeight, stroke, systemBlue } from './common'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'
import { disablingTag } from '../game/sourceTags'
import { offerSourceTags } from './SourceTags'

const getImageURL = (name: string, characters: Character[]) => characters.find((c) => c.name === name)?.imageURL ?? ''

/** 把剧本里的标签对应到场上的座位（同一个角色有好几个就每个都来一份） */
function computeRemindersWithSource(): Reminder[] {
  const s = game()
  const out: Reminder[] = []
  const fabledNames = s.selectedFabledCharacters.map((c) => c.name)
  const players = s.playersAssignedCharacters
  for (const reminder of s.allReminders) {
    if (reminder.isGlobal) {
      out.push(reminder)
    } else if (reminder.playerId === -2 && fabledNames.includes(reminder.from)) {
      out.push(reminder)
    } else if (reminder.playerId === -1) {
      players.forEach((p, j) => {
        if (reminder.from === p.name) out.push({ ...reminder, playerId: j })
      })
    } else if (reminder.playerId >= 0) {
      out.push(reminder)
      players.forEach((p, j) => {
        if (reminder.from === p.name && j !== reminder.playerId) out.push({ ...reminder, playerId: j })
      })
    }
  }
  return out
}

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
  registerUndo(t('已加上全局标签“{effect}”', { effect: selected.effect }), () => {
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
    title: t('{seats} 已有“{effect}”标签', { seats: names, effect: selected.effect }),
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

/** 手机版底下的大按钮 */
const phoneButton: React.CSSProperties = {
  ...rounded(17, 800), color: 'var(--ink)', height: 48, borderRadius: 24, outline: '3px solid var(--ink)', outlineOffset: -1.5,
}

const smallButton = (size: number): React.CSSProperties => ({
  ...rounded(size, 700), color: 'var(--ink)', padding: '8px 20px', ...stroke(2, 20),
})

/** 正在叫的人的标签排在最前面，单独一组 */
function grouped(list: Reminder[]): { title: string; items: Reminder[] }[] {
  const s = game()
  const awake = s.gameState === 1 || s.gameState === 3 ? s.currentlyAwakePlayerIndex : -1
  const mine = awake >= 0 ? list.filter((r) => r.playerId === awake) : []
  if (!mine.length) return [{ title: '', items: list }]
  return [
    { title: `${t('{n}号', { n: awake + 1 })} ${s.playersAssignedCharacters[awake]?.name ?? ''}`, items: mine },
    { title: t('其他标签'), items: list.filter((r) => r.playerId !== awake) },
  ]
}
const groupTitle: React.CSSProperties = { ...rounded(15, 800), color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }

function TagView() {
  const compact = useCompact()
  const target = useGame((s) => s.currentSelectedPlayerIDForReminder)
  const characters = useGame((s) => s.characters)
  const players = useGame((s) => s.playersAssignedCharacters)
  const [groups] = useState(() => grouped(computeRemindersWithSource()))
  const [showTagEditor, setShowTagEditor] = useState(false)
  const [newTagName, setNewTagName] = useState('')
  const [newTagSource, setNewTagSource] = useState(() => game().playersAssignedCharacters.length)
  const close = () => setGame({ selectNewReminder: false })

  const addCustomTag = () => {
    if (newTagName === '') return
    const isPlayer = newTagSource >= 0 && newTagSource < players.length
    const r = makeReminder(
      isPlayer ? players[newTagSource].name : '说书人', // i18n-ignore 标签来源是数据
      newTagName,
      isPlayer ? team2Int(players[newTagSource].team) : 5,
      newTagSource >= players.length,
      isPlayer ? newTagSource : -2,
    )
    setGame((s) => ({ allReminders: [...s.allReminders, r] }))
    pick(r)
  }

  const sourceOptions = [
    ...players.map((p, i) => ({ value: i, label: `${t('{n}号', { n: i + 1 })} ${p.name}` })),
    { value: players.length, label: t('说书人') },
  ]

  if (compact) {
    // 手机版：全屏一页，点一个标签就放上
    return (
      <MobilePage title={target >= 0 ? t('给 {n}号 加标签', { n: target + 1 }) : t('加全局标签')} zIndex={112} onClose={close} scroll={false}>
        <div data-tour="tag.panel" className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '14px 12px 24px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {groups.map((g, gi) => (
            <div key={gi} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: gi ? 10 : 0 }}>
              {g.title ? <div style={groupTitle}>{g.title}</div> : null}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                {g.items.map((r, index) => <PhoneReminderChip key={index} reminder={r} imageURL={getImageURL(r.from, characters)} onTap={() => pick(r)} />)}
                {gi === groups.length - 1 ? (
                  <button
                    onClick={() => setShowTagEditor(true)}
                    style={{
                      height: 44, padding: '0 14px 0 10px', borderRadius: 22, display: 'flex', alignItems: 'center', gap: 4,
                      color: 'var(--ink)', ...rounded(15, 700), ...stroke(3, 22),
                    }}
                  >
                    <SFIcon name="plus" size={20} weight="bold" />{t('自定义')}
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        {showTagEditor ? (
          <div style={{
            position: 'fixed', inset: 0, zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
            background: 'color-mix(in srgb, var(--mainbg) 60%, transparent)', animation: 'st-fade .3s ease-in-out',
          }}>
            <div style={{
              width: '100%', maxWidth: 360, background: 'var(--paper)', padding: 18, display: 'flex',
              flexDirection: 'column', gap: 14, ...stroke(3, 20),
            }}>
              <div style={{ ...rounded(19, 900) }}>{t('新标签')}</div>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ ...rounded(15, 700) }}>{t('标签名字')}</span>
                <PlainTextArea
                  singleLine
                  autoFocus
                  value={newTagName}
                  placeholder={t('输入标签名字')}
                  onChange={setNewTagName}
                  onEnter={() => { if (newTagName !== '') addCustomTag() }}
                  style={{
                    // 16 号以上 iOS 不会自动放大
                    fontSize: 17, height: 44, lineHeight: '44px', padding: '0 12px', background: 'var(--mainbg)', color: 'var(--ink)', border: 'none', outline: 'none',
                    fontFamily: 'system-ui, -apple-system, "PingFang SC", sans-serif', ...stroke(2.5, 12),
                  }}
                />
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ ...rounded(15, 700), whiteSpace: 'nowrap' }}>{t('标签来源')}</span>
                <MenuPicker options={sourceOptions} value={newTagSource} onChange={setNewTagSource} tint={systemBlue} style={{ flex: 1, justifyContent: 'flex-end', minHeight: 44 }} />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setShowTagEditor(false)} style={{ ...phoneButton, flex: '1 1 0' }}>{t('取消')}</button>
                <button onClick={addCustomTag} disabled={newTagName === ''} style={{ ...phoneButton, flex: '1 1 0', background: 'var(--ink)', color: 'var(--paper)', opacity: newTagName === '' ? 0.4 : 1 }}>{t('确认')}</button>
              </div>
            </div>
          </div>
        ) : null}
      </MobilePage>
    )
  }

  return (
    <OverlayLayer zIndex={12} background="color-mix(in srgb, var(--mainbg) 30%, transparent)" onClose={close}>
      <div
        data-tour="tag.panel"
        style={{
          position: 'relative', width: 600, height: panelHeight, background: 'var(--mainbg)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden', ...stroke(3, 20),
        }}
      >
        <PanelHeader title={target >= 0 ? t('给 {n}号 加标签', { n: target + 1 }) : t('加全局标签')} onClose={close} />
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '16px 20px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          {groups.map((g, gi) => (
            <div key={gi} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {g.title ? <div style={groupTitle}>{g.title}</div> : null}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                {g.items.map((r, index) => <ReminderChip key={index} reminder={r} imageURL={getImageURL(r.from, characters)} onTap={() => pick(r)} />)}
                {gi === groups.length - 1 ? (
                  <button
                    aria-label={t('自定义')}
                    onClick={() => setShowTagEditor(true)}
                    style={{
                      width: 48, height: 48, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: 'var(--ink)', ...stroke(3, 25),
                    }}
                  >
                    <SFIcon name="plus" size={25} />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>

      {showTagEditor ? (
        <div style={{
          position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'color-mix(in srgb, var(--mainbg) 50%, transparent)', animation: 'st-fade .3s ease-in-out',
        }}>
          <div style={{
            width: 300, height: 300, background: 'var(--paper)', padding: '0 20px', display: 'flex',
            flexDirection: 'column', gap: 8, ...stroke(3, 20),
          }}>
            <div style={{ flex: 1 }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ ...rounded(20, 700), whiteSpace: 'nowrap' }}>{t('标签名字：')}</span>
              <PlainTextArea
                singleLine
                autoFocus
                value={newTagName}
                placeholder={t('输入标签名字')}
                onChange={setNewTagName}
                onEnter={() => { if (newTagName !== '') addCustomTag() }}
                style={{
                  flex: 1, minWidth: 0, fontSize: 17, background: 'transparent', border: 'none', outline: 'none', padding: 0,
                  fontFamily: 'system-ui, -apple-system, "PingFang SC", sans-serif',
                }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ ...rounded(20, 700), whiteSpace: 'nowrap' }}>{t('标签来源：')}</span>
              <MenuPicker options={sourceOptions} value={newTagSource} onChange={setNewTagSource} tint={systemBlue} style={{ flex: 1 }} />
            </div>
            <div style={{ flex: 1 }} />
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, paddingBottom: 10 }}>
              <button onClick={addCustomTag} style={smallButton(15)}>{t('确认')}</button>
              <button onClick={() => setShowTagEditor(false)} style={smallButton(15)}>{t('取消')}</button>
            </div>
          </div>
        </div>
      ) : null}
    </OverlayLayer>
  )
}

function ReminderChip({ reminder, imageURL, onTap }: {
  reminder: Reminder
  imageURL: string
  onTap: () => void
}) {
  const color = teamIdColor(reminder.team)
  const hasSeat = reminder.playerId >= 0
  return (
    <div
      onClick={onTap}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 80, height: 52,
        padding: '0 5px', borderRadius: 40, background: color, cursor: 'pointer',
      }}
    >
      <div style={{
        display: 'flex', alignItems: 'center', paddingLeft: hasSeat ? 5 : 0, borderRadius: 30,
        background: 'var(--goodTextBg)', marginRight: hasSeat || imageURL ? 10 : 0,
      }}>
        {hasSeat ? (
          <span style={{
            ...rounded(18, 900), color, minWidth: 30, height: 45, display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>{reminder.playerId + 1}</span>
        ) : null}
        {imageURL ? (
          <CachedImage url={imageURL} size={43} style={{ borderRadius: '50%', background: 'var(--goodTextBg)' }} />
        ) : (
          <span style={{ width: 0, height: 45 }} />
        )}
      </div>
      <span style={{ ...rounded(18, 700), color: 'var(--goodTextBg)', padding: 5, whiteSpace: 'nowrap' }}>{reminder.effect}</span>
    </div>
  )
}

/** 手机版的标签：比 iPad 小一号，太长的字截断 */
function PhoneReminderChip({ reminder, imageURL, onTap }: {
  reminder: Reminder
  imageURL: string
  onTap: () => void
}) {
  const color = teamIdColor(reminder.team)
  const hasSeat = reminder.playerId >= 0
  return (
    <button
      onClick={onTap}
      style={{
        display: 'flex', alignItems: 'center', maxWidth: '100%', height: 44, padding: '0 4px', borderRadius: 22, background: color,
      }}
    >
      {hasSeat || imageURL ? (
        <span style={{ display: 'flex', alignItems: 'center', flexShrink: 0, paddingLeft: hasSeat ? 4 : 0, borderRadius: 20, background: 'var(--goodTextBg)' }}>
          {hasSeat ? (
            <span style={{ ...rounded(15, 900), color, minWidth: 22, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{reminder.playerId + 1}</span>
          ) : null}
          {imageURL ? (
            <CachedImage url={imageURL} size={36} style={{ borderRadius: '50%', background: 'var(--goodTextBg)' }} />
          ) : (
            <span style={{ width: 4, height: 36 }} />
          )}
        </span>
      ) : null}
      <span style={{
        ...rounded(15, 700), color: 'var(--goodTextBg)', padding: '0 8px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0,
      }}>{reminder.effect}</span>
    </button>
  )
}
