// 给座位换角色的弹出页（currentSelectedPlayerID 是座位）。恶魔伪装在 BluffPage.tsx
import { useState } from 'react'
import type { Character } from '../game/types'
import { game, setGame, useGame } from '../game/store'
import { makeLog } from '../game/log'
import { registerUndo } from '../game/undo'
import { team2Int } from '../game/loadScript'
import { evilReminder, goodReminder } from '../game/builtins'
import { showAlert } from '../ui/Alert'
import { addSeatReminder } from './TagPicker'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { Page } from '../ui/Page'
import { teamInk } from '../game/teams'
import { t } from '../i18n'

const sameCharacter = (a: Character, b: Character) =>
  (Object.keys(a) as (keyof Character)[]).every((k) => a[k] === b[k])

/** 换角色并写记录，登记撤销（恢复原来的角色，去掉这次的记录） */
function assignWithUndo(character: Character) {
  const s = game()
  const slot = s.currentSelectedPlayerID
  const previous: Character | undefined = s.playersAssignedCharacters[slot]
  if (!previous) { setGame({ selectNewCharacter: false }); return }
  const same = sameCharacter(previous, character)
  const players = [...s.playersAssignedCharacters]
  players[slot] = character

  // 不是配版阶段才记录；选回原来那个角色不记（战绩会算成换了角色）
  let added: string | null = null
  const logs = [...s.allLogs]
  if (s.gameState !== 0 && !same) {
    const entry = makeLog({ message: `获得角色：${character.name}`, messager: slot + 1, source: '说书人', type: 0, playerCharacters: [character.name], playerTeams: [team2Int(character.team)] }) // i18n-ignore 记录的字段是数据
    logs.push(entry)
    added = entry.id
  }
  setGame({ playersAssignedCharacters: players, allLogs: logs, selectNewCharacter: false })
  if (same) return
  if (character.team === 'traveler') askTravelerTeam(slot, character.name)

  registerUndo(t('已把 {n}号 换成 {name}', { n: slot + 1, name: character.name }), () => {
    setGame((st) => {
      const next: Partial<typeof st> = {}
      if (slot < st.playersAssignedCharacters.length) {
        const p = [...st.playersAssignedCharacters]
        p[slot] = previous
        next.playersAssignedCharacters = p
      }
      if (added) next.allLogs = st.allLogs.filter((l) => l.id !== added)
      return next
    })
  })
}

/**
 * 座位换成旅行者时问阵营，选了就挂“善良”或“邪恶”标签（旅行者的阵营由说书人定，忘了挂结算会算成善良）。
 * 已经挂着阵营标签的不问；“稍后再定”什么都不做
 */
function askTravelerTeam(slot: number, name: string) {
  const states = game().playersStates[slot] ?? []
  const good = t(goodReminder.effect), evil = t(evilReminder.effect)
  if (states.some((r) => !r.isReversed && (r.effect === good || r.effect === evil))) return
  const tag = (r: typeof goodReminder) => () => addSeatReminder([slot], { ...r, from: t(r.from), effect: t(r.effect) })
  showAlert({
    title: t('{n}号 {name} 是哪个阵营？', { n: slot + 1, name }),
    message: t('选了会给他加上对应的阵营标记。'),
    buttons: [
      { label: t('善良'), action: tag(goodReminder) },
      { label: t('邪恶'), action: tag(evilReminder) },
      { label: t('稍后再定'), role: 'cancel' },
    ],
  })
}

export function CharacterSelection() {
  const show = useGame((s) => s.selectNewCharacter)
  return show ? <CharacterPage /> : null
}

/** 每类一组，组名用那一类的颜色；剧本里的旅行者和剧本外的官方旅行者分开 */
function groupsOf(): { title: string; color: string; characters: Character[] }[] {
  const s = game()
  const playable = s.playableCharacters
  const inScript = new Set(s.travelers.map((c) => c.name))
  const of = (team: string) => playable.filter((c) => c.team === team)
  return [
    { title: t('镇民'), color: teamInk('townsfolk'), characters: of('townsfolk') },
    { title: t('外来者'), color: teamInk('outsider'), characters: of('outsider') },
    { title: t('爪牙'), color: teamInk('minion'), characters: of('minion') },
    { title: t('恶魔'), color: teamInk('demon'), characters: of('demon') },
    { title: t('剧本旅行者'), color: teamInk('traveler'), characters: s.travelers },
    { title: t('官方旅行者'), color: teamInk('traveler'), characters: of('traveler').filter((c) => !inScript.has(c.name)) },
  ].filter((g) => g.characters.length > 0)
}

/** 全部角色按类型分组排成格子，点一个就换上；场上已经有人拿着的框起来 */
function CharacterPage() {
  const slot = useGame((s) => s.currentSelectedPlayerID)
  const compact = useCompact()
  // 打开时算一次，换了角色列表也不跳
  const [groups] = useState(groupsOf)
  const [taken] = useState(() => new Set(game().playersAssignedCharacters.map((c) => c.name)))
  const icon = compact ? 50 : 60
  return (
    <Page
      title={t('为{n}号选角色', { n: slot + 1 })}
      zIndex={111}
      width={820}
      onClose={() => setGame({ selectNewCharacter: false })}
      bodyStyle={{ padding: compact ? '6px 12px calc(20px + env(safe-area-inset-bottom))' : '8px 22px 22px', gap: 6 }}
    >
      {groups.map((g) => (
        <section key={g.title} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ ...rounded(19, 900), color: g.color, padding: '10px 4px 0', lineHeight: 1.2 }}>{g.title}</div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 76 : 104}px, 1fr))`, gap: 8 }}>
            {g.characters.map((c) => (
              <button
                key={c.id}
                onClick={() => assignWithUndo(c)}
                style={{
                  minWidth: 0, minHeight: icon + 46, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start',
                  gap: 4, padding: '8px 4px', borderRadius: 12, color: 'var(--ink)',
                  background: `color-mix(in srgb, ${g.color} 14%, transparent)`,
                  outline: taken.has(c.name) ? '3px solid var(--ink)' : 'none', outlineOffset: -1.5,
                }}
              >
                <CachedImage url={c.imageURL} size={icon} style={{ borderRadius: '50%', overflow: 'hidden' }} />
                <span style={{ ...rounded(compact ? 13 : 15, 700), lineHeight: 1.2, textAlign: 'center', wordBreak: 'break-word', maxWidth: '100%' }}>{c.name}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </Page>
  )
}
