// 某个座位死亡、挂上“死亡”、中毒、醉酒时，问说书人他放在别人身上的标签要不要移除或倒置（2026-12-18 用户要的）。
// 一个标签一行，各自选保留、移除、倒置；默认死了的移除，中毒醉酒的倒置（好了以后再翻回来）
import { useState } from 'react'
import type { GameLogEntry, Reminder } from '../game/types'
import { game, setGame } from '../game/store'
import { makeLog } from '../game/log'
import { registerUndo } from '../game/undo'
import { team2Int } from '../game/loadScript'
import { disablingTag, placedBy, type PlacedTag } from '../game/sourceTags'
import { useNav } from '../nav'
import { showAlert } from '../ui/Alert'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

type Choice = 'keep' | 'remove' | 'reverse'

/** 已经问过的标签，同一局同一个座位同一种情况不再问 */
const asked = new Map<string, WeakSet<Reminder>>()

/**
 * 座位（从 0 数）刚死亡，或刚挂上 trigger（“死亡”“中毒”“醉酒”）：他放的标签还有生效的就问一下。
 * 配版时、新手教程里不问
 */
export function offerSourceTags(seat: number, trigger?: Reminder) {
  const s = game()
  if (s.gameState === 0 || useNav.getState().demo) return
  // 挂“死亡”时问过、选了保留的，天亮真死了不再问；中毒醉酒和死亡分开记
  const kind = trigger && disablingTag(trigger) === 'impaired' ? 'impaired' : 'death'
  const key = `${s.gameID}:${seat}:${kind}`
  const seen = asked.get(key) ?? new WeakSet<Reminder>()
  asked.set(key, seen)
  const tags = placedBy(s, seat, trigger).filter((x) => !seen.has(x.reminder))
  if (!tags.length) return
  tags.forEach((x) => seen.add(x.reminder))
  const choices: Choice[] = tags.map(() => (kind === 'impaired' ? 'reverse' : 'remove'))
  const who = seatName(seat)
  showAlert({
    title: trigger ? t('{who} 挂上了“{effect}”', { who, effect: trigger.effect }) : t('{who} 死亡了', { who }),
    message: t('是否移除或倒置 {who} 放置的以下标记？', { who }),
    content: <TagChoices tags={tags} initial={choices} onChange={(k, c) => { choices[k] = c }} />,
    buttons: [
      { label: t('保持不变'), role: 'cancel' },
      { label: t('确定'), action: () => applyChoices(seat, tags, choices) },
    ],
  })
}

/** “2号 占卜师”：座位号带上魔典上的角色名 */
function seatName(seat: number): string {
  const name = game().playersAssignedCharacters[seat]?.name
  return name ? t('{n}号 {name}', { n: seat + 1, name }) : t('{n}号', { n: seat + 1 })
}

function TagChoices({ tags, initial, onChange }: { tags: PlacedTag[]; initial: Choice[]; onChange: (k: number, c: Choice) => void }) {
  const [chosen, setChosen] = useState(initial)
  const options: [Choice, string][] = [['keep', t('保留')], ['remove', t('移除')], ['reverse', t('倒置')]]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
      {tags.map((tag, k) => (
        <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ ...rounded(16, 800), overflowWrap: 'anywhere' }}>
            {tag.place === 'global'
              ? t('全局标记“{effect}”', { effect: tag.reminder.effect })
              : t('{who} 的“{effect}”', { who: seatName(tag.place), effect: tag.reminder.effect })}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {options.map(([c, label]) => {
              const on = chosen[k] === c
              return (
                <button key={c} onClick={() => { setChosen((x) => x.map((y, i) => (i === k ? c : y))); onChange(k, c) }} style={{
                  ...rounded(15, 800), flex: 1, padding: '6px 0', borderRadius: 12, border: '1px solid var(--line)',
                  background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
                }}>{label}</button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

/** 按选的移除、倒置，写进记录，一次撤销全部放回 */
function applyChoices(seat: number, tags: PlacedTag[], choices: Choice[]) {
  const s = game()
  const states = s.playersStates.map((l) => [...l])
  let globals = [...s.globalStates]
  const entries: GameLogEntry[] = []
  const touched = new Set<number>()
  let touchedGlobal = false
  tags.forEach((tag, k) => {
    const c = choices[k]
    if (c === 'keep') return
    const r = tag.reminder
    const list = tag.place === 'global' ? globals : states[tag.place]
    const at = list?.indexOf(r) ?? -1
    if (at < 0) return
    const next = c === 'remove' ? list.filter((_, i) => i !== at) : list.map((x, i) => (i === at ? { ...x, isReversed: true } : x))
    if (tag.place === 'global') {
      globals = next
      touchedGlobal = true
      entries.push(makeLog({
        message: r.effect, messager: -10, source: r.from, type: c === 'remove' ? 17 : 18, characterName: '全局', // i18n-ignore 记录的字段是数据
        playerNumbers: [r.playerId], playerCharacters: [r.from], playerTeams: [r.team],
      }))
    } else {
      states[tag.place] = next
      touched.add(tag.place)
      const ch = s.playersAssignedCharacters[tag.place]
      entries.push(makeLog({
        message: r.effect, messager: tag.place + 1, source: r.from, type: c === 'remove' ? 14 : 15, characterName: ch?.name ?? '',
        playerNumbers: [tag.place + 1], playerCharacters: [ch?.name ?? '', r.from], playerTeams: [team2Int(ch?.team ?? ''), r.team],
      }))
    }
  })
  if (!entries.length) return
  const ids = new Set(entries.map((e) => e.id))
  setGame({ playersStates: states, globalStates: globals, allLogs: [...s.allLogs, ...entries] })
  registerUndo(t('已处理 {who} 放的标记', { who: seatName(seat) }), () => {
    setGame((st) => ({
      playersStates: st.playersStates.map((list, i) => (touched.has(i) ? s.playersStates[i] ?? list : list)),
      globalStates: touchedGlobal ? s.globalStates : st.globalStates,
      allLogs: st.allLogs.filter((l) => !ids.has(l.id)),
    }))
  })
}
