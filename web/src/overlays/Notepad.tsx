// 记事本：举设备给玩家看的大字板。上面是大字，下面是常用词（点一下接到句子后面），可以收起来只剩大字。
// 记事本不往玩家手机发东西，发文字用联机面板里的私信
import { useEffect, useState } from 'react'
import { game, setGame, useGame } from '../game/store'
import { NUMBER_WORDS, settings, useSettings } from '../settings/store'
import { mono, rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
// 不用 <textarea>：iPhone 的 Safari 会在上面弹“自动填充联系人”。可编辑的 div 自己跟着字数长高
import { PlainTextArea } from '../ui/PlainTextArea'
import { registerUndo } from '../game/undo'
import { absentNames } from '../game/teams'
import { Page } from '../ui/Page'
import { t } from '../i18n'

export function Notepad() {
  const show = useGame((s) => s.showNotepad)
  return show ? <NotepadView /> : null
}

/** 撤销关闭时，把字带回重新打开的记事本 */
let restored = ''

/** 打开记事本，里面先写好这段字（举设备的局，首夜的爪牙、恶魔信息） */
export function openNotepadWith(text: string) {
  restored = text
  // 已经开着的先关掉，重新打开才会换成这段字
  setGame({ showNotepad: false, selectNewReminder: false, showConversation: false })
  window.setTimeout(() => setGame({ showNotepad: true }), 0)
}

/** 常用词分几组：座位号和他的角色、数字、伪装、不在场的角色、自己存的词 */
function useWordGroups(): string[][] {
  const players = useGame((s) => s.playersAssignedCharacters)
  const playable = useGame((s) => s.playableCharacters)
  const bluffs = useGame((s) => s.notPresentedGoodCharacters)
  const saved = useGame((s) => s.predefinedTags)
  // 座位号后面紧跟他的角色（1号 投毒者 2号 小恶魔……），写的时候看得出谁是谁（2026-12-12 用户要的）
  const seats = players.flatMap((p, i) => [t('{n}号', { n: i + 1 }), p.name])
  const inPlay = new Set(players.map((p) => p.name))
  const absent = absentNames(playable, inPlay)
  return [seats, NUMBER_WORDS, bluffs.map((c) => c.name), absent, saved]
    .map((g) => g.filter((w) => w !== ''))
    .filter((g) => g.length > 0)
}

function NotepadView() {
  const compact = useCompact()
  const groups = useWordGroups()
  const notepadTags = useSettings((s) => s.notepadTags)
  const [wordsOpen, setWordsOpen] = useState(true)
  const [text, setText] = useState(() => { const x = restored; restored = ''; return x })
  const close = () => setGame({ showNotepad: false })
  // 点外面关掉可能是误点：写了字的给一个“撤销”，点了连字一起打开
  const closeByAccident = () => {
    close()
    if (text.trim()) registerUndo(t('记事本已关闭'), () => { restored = text; setGame({ showNotepad: true }) })
  }

  // 词块一开始就是设置里的常用词
  useEffect(() => {
    if (game().predefinedTags.length === 0 && notepadTags.length > 0) setGame({ predefinedTags: [...notepadTags] })
  }, [notepadTags])

  const add = (w: string) => setText((s) => `${s}${w} `)
  // 存成常用词，也记到设置里，下一局还在
  const save = () => {
    const tags = [...game().predefinedTags, text]
    setGame({ predefinedTags: tags })
    if (JSON.stringify(tags) !== JSON.stringify(settings().notepadTags)) settings().set('notepadTags', tags)
  }

  const chip: React.CSSProperties = {
    ...mono(compact ? 18 : 20, 600), color: 'var(--ink)', background: 'var(--panel2)', borderRadius: 10,
    padding: '0 12px', minHeight: compact ? 40 : 44, maxWidth: '100%', overflowWrap: 'anywhere',
  }
  const barButton: React.CSSProperties = {
    ...rounded(17, 700), flex: '1 1 0', minWidth: 0, height: 46, borderRadius: 14, whiteSpace: 'nowrap',
    color: 'var(--ink)', background: 'var(--panel2)',
  }

  return (
    <Page title={t('记事本')} zIndex={113} width={860} scroll={false} onClose={close} onBackdrop={closeByAccident}>
      <div data-tour="notepad.panel" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {/* 大字，写多了自己滚 */}
        <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', padding: '12px 16px' }}>
          <PlainTextArea
            value={text}
            placeholder={t('输入信息')}
            onChange={setText}
            style={{
              ...rounded(compact ? 36 : 50, 700), textAlign: 'center', width: '100%', margin: 'auto 0', color: 'var(--ink)',
              border: 'none', outline: 'none', background: 'transparent', padding: 0, overflow: 'visible', lineHeight: 1.2, flexShrink: 0,
            }}
          />
        </div>
        {/* 常用词，可以收起 */}
        <div style={{
          height: wordsOpen ? '42%' : 0, flexShrink: 0, overflow: 'hidden', transition: 'height .3s ease-in-out',
          borderTop: wordsOpen ? '1px solid var(--line)' : 'none',
        }}>
          <div className="scroll-hidden" style={{ height: '100%', overflowY: 'auto', overflowX: 'hidden', padding: '2px 0 8px' }}>
            {groups.map((g, gi) => (
              <div key={gi} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '10px 12px', borderTop: gi > 0 ? '1px solid var(--line)' : 'none' }}>
                {g.map((w, i) => <button key={i} onClick={() => add(w)} style={chip}>{w}</button>)}
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, padding: '10px 12px calc(10px + env(safe-area-inset-bottom))', flexShrink: 0 }}>
          <button style={barButton} onClick={() => setWordsOpen((v) => !v)}>{wordsOpen ? t('收起') : t('词块')}</button>
          <button style={barButton} onClick={() => setText('')}>{t('清空')}</button>
          <button style={barButton} onClick={save}>{t('保存')}</button>
        </div>
      </div>
    </Page>
  )
}
