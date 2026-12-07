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
import { MenuPicker, OverlayLayer, panelHeight, stroke, systemBlue } from './common'
import { t } from '../i18n'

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

export function TagPicker() {
  const show = useGame((s) => s.selectNewReminder)
  return show ? <TagView /> : null
}

function confirm(remindersWithSource: Reminder[]) {
  const s = game()
  setGame({ selectNewReminder: false })
  const index = s.selectedReminderIndex
  if (index < 0 || index >= remindersWithSource.length) return
  const selected = remindersWithSource[index]
  const target = s.currentSelectedPlayerIDForReminder
  const id = reminderId(selected)
  if (target >= 0) {
    if (target >= s.playersStates.length) return
    const states = s.playersStates.map((x, i) => (i === target ? [...x, selected] : x))
    let addLog: string | null = null
    const logs = [...s.allLogs]
    if (s.gameState !== 0) {
      const ch = s.playersAssignedCharacters[target]
      const entry = makeLog({
        message: `${selected.effect}`, messager: target + 1, source: selected.from, type: 1, characterName: ch.name,
        playerNumbers: [selected.playerId], playerCharacters: [ch.name, selected.from],
        playerTeams: [team2Int(ch.team), selected.team],
      })
      logs.push(entry)
      addLog = entry.id
    }
    setGame({ playersStates: states, allLogs: logs })
    registerUndo(t('已给 {n} 号加上“{effect}”', { n: target + 1, effect: selected.effect }), () => {
      setGame((st) => {
        if (target >= st.playersStates.length) return {}
        const list = st.playersStates[target]
        let i = -1
        for (let k = list.length - 1; k >= 0; k--) if (reminderId(list[k]) === id) { i = k; break }
        if (i < 0) return {}
        return {
          playersStates: st.playersStates.map((x, n) => (n === target ? x.filter((_, k) => k !== i) : x)),
          allLogs: addLog ? st.allLogs.filter((l) => l.id !== addLog) : st.allLogs,
        }
      })
    })
  } else {
    let addLog: string | null = null
    const logs = [...s.allLogs]
    if (s.gameState !== 0) {
      const entry = makeLog({
        message: `${selected.effect}`, messager: -20, source: selected.from, type: 16, characterName: '全局', // i18n-ignore 记录的字段是数据
        playerNumbers: [selected.playerId], playerCharacters: [selected.from], playerTeams: [selected.team],
      })
      logs.push(entry)
      addLog = entry.id
    }
    setGame({ globalStates: [...s.globalStates, selected], allLogs: logs })
    registerUndo(t('已加上全局标签“{effect}”', { effect: selected.effect }), () => {
      setGame((st) => {
        let i = -1
        for (let k = st.globalStates.length - 1; k >= 0; k--) if (reminderId(st.globalStates[k]) === id) { i = k; break }
        if (i < 0) return {}
        return {
          globalStates: st.globalStates.filter((_, k) => k !== i),
          allLogs: addLog ? st.allLogs.filter((l) => l.id !== addLog) : st.allLogs,
        }
      })
    })
  }
}

/** 手机版底下的大按钮 */
const phoneButton: React.CSSProperties = {
  ...rounded(17, 800), color: 'var(--ink)', height: 48, borderRadius: 24, outline: '3px solid var(--ink)', outlineOffset: -1.5,
}

const smallButton = (size: number): React.CSSProperties => ({
  ...rounded(size, 700), color: 'var(--ink)', padding: '8px 20px', ...stroke(2, 20),
})

function TagView() {
  const compact = useCompact()
  const target = useGame((s) => s.currentSelectedPlayerIDForReminder)
  const selectedReminderIndex = useGame((s) => s.selectedReminderIndex)
  const characters = useGame((s) => s.characters)
  const players = useGame((s) => s.playersAssignedCharacters)
  const [remindersWithSource, setRemindersWithSource] = useState(computeRemindersWithSource)
  const [showTagEditor, setShowTagEditor] = useState(false)
  const [newTagName, setNewTagName] = useState('')
  const [newTagSource, setNewTagSource] = useState(() => game().playersAssignedCharacters.length)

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
    const next = [...remindersWithSource, r]
    setRemindersWithSource(next)
    setShowTagEditor(false)
    setNewTagName('')
    setNewTagSource(players.length)
    setGame({ selectedReminderIndex: next.length - 1 })
  }

  const sourceOptions = [
    ...players.map((p, i) => ({ value: i, label: `${t('{n}号', { n: i + 1 })} ${p.name}` })),
    { value: players.length, label: t('说书人') },
  ]

  if (compact) {
    // 手机版：全屏一页，标签可以滚，确认、返回固定在底下
    const close = () => setGame({ selectNewReminder: false })
    return (
      <MobilePage title={target >= 0 ? t('为{n}号玩家选择标记', { n: target + 1 }) : t('为全局添加标记')} zIndex={112} onClose={close} scroll={false}>
        <div data-tour="tag.panel" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '14px 12px' }}>
              {remindersWithSource.map((r, index) => (
                <PhoneReminderChip
                  key={index}
                  reminder={r}
                  imageURL={getImageURL(r.from, characters)}
                  selected={selectedReminderIndex === index}
                  onTap={() => setGame({ selectedReminderIndex: index })}
                />
              ))}
              <button
                onClick={() => setShowTagEditor(true)}
                style={{
                  height: 44, padding: '0 14px 0 10px', borderRadius: 22, display: 'flex', alignItems: 'center', gap: 4,
                  color: 'var(--ink)', ...rounded(15, 700), ...stroke(3, 22),
                }}
              >
                <SFIcon name="plus" size={20} weight="bold" />{t('自定义')}
              </button>
            </div>
          </div>
          <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px 12px', borderTop: '3px solid var(--ink)' }}>
            <div style={{ ...rounded(13, 600), opacity: 0.6, textAlign: 'center' }}>
              {selectedReminderIndex >= 0 && selectedReminderIndex < remindersWithSource.length
                ? t('已选：{effect}', { effect: remindersWithSource[selectedReminderIndex].effect })
                : t('点一个标签选中，再点确认')}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={close} style={{ ...phoneButton, flex: '1 1 0' }}>{t('返回')}</button>
              <button onClick={() => confirm(remindersWithSource)} style={{ ...phoneButton, flex: '2 1 0', background: 'var(--ink)', color: 'var(--mainbg)' }}>{t('确认')}</button>
            </div>
          </div>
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
    <OverlayLayer
      zIndex={12}
      background="color-mix(in srgb, var(--mainbg) 30%, transparent)"
      onDoubleTapBackground={() => setGame({ selectNewReminder: false })}
    >
      <div
        data-tour="tag.panel"
        style={{
          position: 'relative', width: 600, height: panelHeight, background: 'var(--mainbg)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden', ...stroke(3, 20),
        }}
      >
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
          <div style={{ ...rounded(25, 700), paddingTop: 25, textAlign: 'center', width: '100%' }}>
            {target >= 0 ? t('为{n}号玩家选择标记', { n: target + 1 }) : t('为全局添加标记')}
          </div>
          <div style={{
            display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 15, rowGap: 8,
            padding: '8px 20px 0',
          }}>
            {remindersWithSource.map((r, index) => (
              <ReminderChip
                key={index}
                reminder={r}
                imageURL={getImageURL(r.from, characters)}
                selected={selectedReminderIndex === index}
                onTap={() => setGame({ selectedReminderIndex: index })}
              />
            ))}
            <button
              onClick={() => setShowTagEditor(true)}
              style={{
                width: 50, height: 50, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--ink)', ...stroke(3, 25), transform: 'scale(0.9)',
              }}
            >
              <SFIcon name="plus" size={25} />
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
          <div style={{ padding: '20px 30px' }}>
            <button onClick={() => confirm(remindersWithSource)} style={smallButton(20)}>{t('确认')}</button>
          </div>
          <div style={{ padding: '20px 30px' }}>
            <button onClick={() => setGame({ selectNewReminder: false })} style={smallButton(20)}>{t('返回')}</button>
          </div>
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

function ReminderChip({ reminder, imageURL, selected, onTap }: {
  reminder: Reminder
  imageURL: string
  selected: boolean
  onTap: () => void
}) {
  const color = teamIdColor(reminder.team)
  const hasSeat = reminder.playerId >= 0
  return (
    <div
      onClick={onTap}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 80, height: 55,
        padding: '0 5px', borderRadius: 40, background: color, cursor: 'pointer',
        transform: `scale(${selected ? 1.05 : 0.93})`, transition: 'transform .3s ease-in-out',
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

/** 手机版的标签：比 iPad 小一号，太长的字截断，选中的多一圈描边 */
function PhoneReminderChip({ reminder, imageURL, selected, onTap }: {
  reminder: Reminder
  imageURL: string
  selected: boolean
  onTap: () => void
}) {
  const color = teamIdColor(reminder.team)
  const hasSeat = reminder.playerId >= 0
  return (
    <button
      onClick={onTap}
      style={{
        display: 'flex', alignItems: 'center', maxWidth: '100%', height: 44, padding: '0 4px', borderRadius: 22, background: color,
        outline: selected ? '3px solid var(--ink)' : 'none', outlineOffset: 1.5,
        transform: `scale(${selected ? 1.04 : 1})`, transition: 'transform .2s ease-in-out',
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
