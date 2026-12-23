// 选恶魔伪装（2026-12-22 用户要的，以前是一格一格点开换）：一页里选三个不在场的善良角色，点“确定”一次换好。
// 魔典的“恶魔伪装”、发恶魔信息那一页都打开它。规则在 game/bluffs.ts
import { useState } from 'react'
import type { Character } from '../game/types'
import { game, setGame, useGame } from '../game/store'
import { bluffChoices, bluffTrio, namesInPlay } from '../game/bluffs'
import { makeLog } from '../game/log'
import { registerUndo } from '../game/undo'
import { team2Int } from '../game/loadScript'
import { teamInk } from '../game/teams'
import { showAlert } from '../ui/Alert'
import { CachedImage } from '../ui/CachedImage'
import { usePress } from '../ui/gestures'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { Page, swallowTaps } from '../ui/Page'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'

/** 换上选好的三个：游戏开始后每个新换上的记一条，能撤销 */
function saveBluffs(chosen: Character[]) {
  const s = game()
  const before = bluffTrio(s.notPresentedGoodCharacters)
  const next = bluffTrio(chosen)
  const had = new Set(before.map((c) => c.name))
  if (next.every((c) => had.has(c.name)) && before.every((c) => next.some((x) => x.name === c.name))) return
  const added = s.gameState === 0 ? [] : next.filter((c) => c.name && !had.has(c.name))
    .map((c) => makeLog({ message: '', messager: 0, source: '说书人', type: 13, playerCharacters: [c.name], playerTeams: [team2Int(c.team)] })) // i18n-ignore 记录的字段是数据
  setGame({ notPresentedGoodCharacters: next, allLogs: [...s.allLogs, ...added] })
  const ids = new Set(added.map((l) => l.id))
  registerUndo(t('已换恶魔伪装'), () => {
    setGame((st) => ({ notPresentedGoodCharacters: before, allLogs: st.allLogs.filter((l) => !ids.has(l.id)) }))
  })
}

export function BluffPage() {
  const show = useGame((s) => s.showBluffs)
  return show ? <Picker /> : null
}

const tick = <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>

/** 一个能选的角色：没选的是素净的底，选中的有阵营色底、粗框和右上角的勾（和配版选牌一样）；长按看能力 */
function Option({ character: c, on, full, icon, onTap }: { character: Character; on: boolean; full: boolean; icon: number; onTap: () => void }) {
  const ink = teamInk(c.team)
  const compact = useCompact()
  const press = usePress({
    onTap: () => { if (!full) onTap() },
    onLongPress: () => showAlert({ title: c.name, message: c.ability, buttons: [{ label: t('好'), role: 'cancel' }] }),
    longPressSeconds: 0.4,
  })
  return (
    <button
      {...press}
      aria-pressed={on}
      aria-disabled={full}
      style={{
        position: 'relative', minWidth: 0, minHeight: icon + 46, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
        padding: '8px 4px', borderRadius: 14, color: on ? ink : 'var(--ink)', touchAction: 'pan-y',
        background: on ? `color-mix(in srgb, ${ink} 16%, var(--paper))` : 'var(--paper)',
        boxShadow: on ? `inset 0 0 0 2.5px ${ink}` : undefined, opacity: full ? 0.4 : 1, transition: 'opacity .2s, background .2s',
      }}
    >
      <CachedImage url={c.imageURL} size={icon} disc />
      <span style={{ ...rounded(compact ? 13 : 15, on ? 800 : 700), lineHeight: 1.2, textAlign: 'center', wordBreak: 'break-word', maxWidth: '100%' }}>{c.name}</span>
      {on ? <span style={{ position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: '50%', background: ink, color: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{tick}</span> : null}
    </button>
  )
}

function Picker() {
  const compact = useCompact()
  // 打开时算一次：选的过程中不跳
  const [inPlay] = useState(() => { const s = game(); return namesInPlay(s.playersAssignedCharacters, s.playersStates, s.playableCharacters) })
  const [choices] = useState(() => bluffChoices(game().playableCharacters, inPlay))
  const [chosen, setChosen] = useState(() => game().notPresentedGoodCharacters.filter((c) => c?.name))
  const close = () => setGame({ showBluffs: false })
  const has = (c: Character) => chosen.some((x) => x.name === c.name)
  const toggle = (c: Character) => setChosen((list) => (list.some((x) => x.name === c.name) ? list.filter((x) => x.name !== c.name) : list.length < 3 ? [...list, c] : list))
  const short = choices.need - chosen.length
  const icon = compact ? 50 : 60
  const groups = [
    { title: t('镇民'), color: teamInk('townsfolk'), list: choices.townsfolk },
    { title: t('外来者'), color: teamInk('outsider'), list: choices.outsider },
    { title: t('已经在场，一般不选'), color: 'var(--muted)', list: choices.inPlay },
  ].filter((g) => g.list.length > 0)
  const pad = compact ? 12 : 22
  return (
    <Page title={t('选恶魔伪装')} zIndex={1001} width={820} scroll={false} onClose={close}>
      {/* 选好的三个一直在最上面，点一下移除 */}
      <div data-tour="bluffs.chosen" style={{ display: 'flex', gap: 8, padding: `12px ${pad}px`, flexShrink: 0, borderBottom: '1px solid var(--line)' }}>
        {[0, 1, 2].map((i) => {
          const c = chosen[i]
          const warn = !!c && inPlay.has(c.name)
          return (
            <button
              key={i}
              disabled={!c}
              onClick={() => toggle(c)}
              aria-label={c ? t('移除 {name}', { name: c.name }) : undefined}
              style={{
                position: 'relative', flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '10px 6px', borderRadius: 14,
                color: 'var(--ink)', background: c ? 'var(--paper)' : 'transparent',
                boxShadow: warn ? 'inset 0 0 0 2px var(--warningRed)' : c ? undefined : 'inset 0 0 0 1.5px var(--line)',
              }}
            >
              {c ? <CachedImage url={c.imageURL} size={48} disc /> : <span style={{ ...rounded(24, 800), width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)' }}>{i + 1}</span>}
              <span style={{ ...rounded(14, 800), lineHeight: 1.2, maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: warn ? 'var(--warningRed)' : c ? undefined : 'var(--muted)' }}>{c?.name ?? t('没选')}</span>
              {c ? <span style={{ position: 'absolute', top: 6, right: 6, color: 'var(--muted)', display: 'flex' }}><SFIcon name="xmark" size={13} weight="bold" /></span> : null}
            </button>
          )
        })}
      </div>
      <div className="scroll-hidden" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: `4px ${pad}px 18px` }}>
        {groups.map((g) => (
          <section key={g.title} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ ...rounded(17, 900), color: g.color, padding: '10px 4px 0', lineHeight: 1.2 }}>{g.title}</div>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 76 : 104}px, 1fr))`, gap: 8 }}>
              {g.list.map((c) => <Option key={c.name} character={c} on={has(c)} full={!has(c) && chosen.length >= 3} icon={icon} onTap={() => toggle(c)} />)}
            </div>
          </section>
        ))}
      </div>
      <div style={{ flexShrink: 0, padding: `10px ${pad}px ${compact ? 'max(12px, env(safe-area-inset-bottom))' : '18px'}`, borderTop: '1px solid var(--line)' }}>
        <button
          disabled={short > 0}
          onClick={() => { saveBluffs(chosen); if (!compact) swallowTaps(); close() }}
          style={{ ...rounded(18, 900), width: '100%', minHeight: 52, borderRadius: 16, background: 'var(--accent)', color: 'var(--accentInk)', opacity: short > 0 ? 0.4 : 1 }}
        >
          {short > 0 ? t('还差 {n} 个', { n: short }) : t('确定')}
        </button>
      </div>
    </Page>
  )
}
