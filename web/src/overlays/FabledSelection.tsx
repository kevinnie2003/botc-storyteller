// 加传奇角色：剧本自带的在前，剧本外的官方传奇角色在后，一行一个写着能力；已经加上的打勾、不能再点
import { useState } from 'react'
import type { Character } from '../game/types'
import { game, setGame, useGame } from '../game/store'
import { CachedImage } from '../ui/CachedImage'
import { mono, rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { Page } from '../ui/Page'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'

export function FabledSelection() {
  const show = useGame((s) => s.showFabledCharactersSelection)
  return show ? <FabledPage /> : null
}

function FabledRow({ character, added, onPick }: { character: Character; added: boolean; onPick: () => void }) {
  const compact = useCompact()
  return (
    <button
      onClick={onPick}
      disabled={added}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 12, width: '100%', padding: compact ? '10px 12px' : '14px 18px', textAlign: 'left',
        color: 'var(--ink)', borderRadius: 14, background: 'color-mix(in srgb, var(--fabled) 14%, transparent)',
        outline: added ? '3px solid var(--ink)' : 'none', outlineOffset: -1.5,
      }}
    >
      <CachedImage url={character.imageURL} size={compact ? 48 : 60} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ ...mono(compact ? 17 : 20, 700), flex: 1, minWidth: 0 }}>{character.name}</span>
          {added ? (
            <span style={{ ...rounded(13, 800), display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
              <SFIcon name="checkmark" size={14} weight="bold" />{t('已加上')}
            </span>
          ) : null}
        </span>
        <span style={{ ...rounded(compact ? 14 : 16, 600), lineHeight: 1.4 }}>{character.ability}</span>
      </span>
    </button>
  )
}

function FabledPage() {
  const inScript = useGame((s) => s.fabled)
  // 打开时算一次：已经加上的、剧本外的官方传奇角色
  const [{ added, official }] = useState(() => {
    const s = game()
    const scriptNames = new Set(s.fabled.map((c) => c.name))
    return {
      added: new Set(s.selectedFabledCharacters.map((c) => c.name)),
      official: s.characters.filter((c) => c.team === 'fabled' && !scriptNames.has(c.name)),
    }
  })
  const close = () => setGame({ showFabledCharactersSelection: false })
  const pick = (c: Character) => {
    if (added.has(c.name)) return
    setGame((s) => ({ selectedFabledCharacters: [...s.selectedFabledCharacters, c], showFabledCharactersSelection: false }))
  }
  const heading = (text: string) => <div style={{ ...mono(18, 700), padding: '14px 4px 4px' }}>{text}</div>
  const row = (c: Character) => <FabledRow key={c.id} character={c} added={added.has(c.name)} onPick={() => pick(c)} />
  return (
    <Page title={t('选择传奇角色')} zIndex={116} onClose={close} bodyStyle={{ padding: '4px 14px calc(20px + env(safe-area-inset-bottom))', gap: 8 }}>
      {heading(t('剧本传奇角色'))}
      {inScript.length === 0 ? <div style={{ ...rounded(14, 600), color: 'color-mix(in srgb, currentColor 55%, transparent)', padding: '0 4px' }}>{t('这个剧本没有传奇角色')}</div> : null}
      {inScript.map(row)}
      {heading(t('官方传奇角色'))}
      {official.map(row)}
    </Page>
  )
}
