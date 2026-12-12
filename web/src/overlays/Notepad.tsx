// 记事本，对应 SubViews/notepad/NotepadView.swift：左边是常用词，点一下加到中间的大字里，给玩家看。
// “收起”把常用词收起来，只剩大字，直接拿给玩家看。记事本不往玩家手机发东西，发文字用联机面板里的私信
import { useEffect, useState } from 'react'
import { game, setGame, useGame } from '../game/store'
import { NUMBER_WORDS, settings, useSettings } from '../settings/store'
import { mono, rounded } from '../ui/kit'
import { HFlow } from '../setup/cards'
import { useCompact } from '../ui/compact'
// 不用 <textarea>：iPhone 的 Safari 会在上面弹“自动填充联系人”。可编辑的 div 自己跟着字数长高
import { PlainTextArea } from '../ui/PlainTextArea'
import { registerUndo } from '../game/undo'
import { CloseButton, MobilePage } from '../mobile/MobilePage'
import { OverlayLayer, edgeBorder, panelHeight, stroke } from './common'
import { t } from '../i18n'

export function Notepad() {
  const show = useGame((s) => s.showNotepad)
  return show ? <NotepadView /> : null
}

function WordGroup({ words, onAdd }: { words: string[]; onAdd: (w: string) => void }) {
  return (
    // HFlow 只包住最宽的一行，在这一栏里居中（只有几个词时整块在中间）
    <HFlow style={{ padding: '20px 10px' }}>
      {words.map((w, i) => (
        <button
          key={i}
          onClick={() => onAdd(w)}
          style={{ ...mono(25, 600), color: 'var(--ink)', padding: '4px 8px', minHeight: 20, ...stroke(2, 10) }}
        >{w}</button>
      ))}
    </HFlow>
  )
}

const divider = <div style={{ height: 3, background: 'var(--ink)', flexShrink: 0 }} />

/** 撤销关闭时，把字带回重新打开的记事本 */
let restored = ''

/** 打开记事本，里面先写好这段字（举设备的局，首夜的爪牙、恶魔信息） */
export function openNotepadWith(text: string) {
  restored = text
  // 已经开着的先关掉，重新打开才会换成这段字
  setGame({ showNotepad: false, selectNewReminder: false, showConversation: false })
  window.setTimeout(() => setGame({ showNotepad: true }), 0)
}

function NotepadView() {
  const players = useGame((s) => s.playersAssignedCharacters)
  const playable = useGame((s) => s.playableCharacters)
  const bluffs = useGame((s) => s.notPresentedGoodCharacters)
  const predefinedTags = useGame((s) => s.predefinedTags)
  const notepadTags = useSettings((s) => s.notepadTags)
  const [showPredefinedTags, setShowPredefinedTags] = useState(true)
  const [noteText, setNoteText] = useState(() => { const x = restored; restored = ''; return x })
  const close = () => setGame({ showNotepad: false })
  // 点外面关掉可能是误点：写了字的给一个“撤销”，点了连字一起打开
  const closeByAccident = () => {
    close()
    if (noteText.trim()) registerUndo(t('记事本已关闭'), () => { restored = noteText; setGame({ showNotepad: true }) })
  }
  const compact = useCompact()

  // iPad 版的 predefinedTags 一开始就是设置里的常用词
  useEffect(() => {
    if (game().predefinedTags.length === 0 && notepadTags.length > 0) setGame({ predefinedTags: [...notepadTags] })
  }, [notepadTags])

  const seatWords = players.map((_, i) => t('{n}号', { n: i + 1 }))
  const inPlay = players.map((p) => p.name).filter((n) => n !== '')
  const assigned = new Set(players.map((p) => p.name))
  const withCharacterInfo = playable.map((c) => c.name).filter((n) => !assigned.has(n))
  const add = (w: string) => setNoteText((text) => `${text}${w} `)

  const save = () => {
    const tags = [...game().predefinedTags, noteText]
    setGame({ predefinedTags: tags })
    // 记事本里新加的常用词也记到设置里（StoryTellerView 的 onChange(of: predefinedTags)）
    if (JSON.stringify(tags) !== JSON.stringify(settings().notepadTags)) settings().set('notepadTags', tags)
  }

  const bottomButton = (label: string, onClick: () => void, edges: ('leading' | 'trailing')[]) => (
    <button
      onClick={onClick}
      style={{
        ...rounded(20, 600), color: 'var(--ink)', padding: 16, flex: 1,
        boxShadow: [edgeBorder(3, ['top']), edgeBorder(1.5, edges)].join(', '),
      }}
    >{label}</button>
  )

  if (compact) {
    const groups = [seatWords, NUMBER_WORDS, inPlay, bluffs.map((c) => c.name).filter((n) => n !== ''), withCharacterInfo, predefinedTags]
    const btn = (): React.CSSProperties => ({
      ...rounded(17, 700), flex: '1 1 0', minWidth: 0, height: 46, borderRadius: 14, display: 'flex', alignItems: 'center',
      justifyContent: 'center', gap: 5, whiteSpace: 'nowrap',
      color: 'var(--ink)', background: 'transparent', ...stroke(2.5, 14),
    })
    return (
      <MobilePage title={t('记事本')} zIndex={113} scroll={false} onClose={() => setGame({ showNotepad: false })}>
        <div data-tour="notepad.panel" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {/* 上面是大字，字多了自己滚 */}
          <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', padding: '12px 16px' }}>
            <PlainTextArea
              value={noteText}
              placeholder={t('输入信息')}
              onChange={setNoteText}
              style={{
                ...rounded(36, 700), textAlign: 'center', width: '100%', margin: 'auto 0', color: 'var(--ink)',
                border: 'none', outline: 'none', background: 'transparent', padding: 0, overflow: 'visible', lineHeight: 1.2, flexShrink: 0,
              }}
            />
          </div>
          {/* 预设词：点一下接到句子后面，可以收起 */}
          <div style={{
            height: showPredefinedTags ? '42%' : 0, flexShrink: 0, overflow: 'hidden', transition: 'height .3s ease-in-out',
            boxShadow: showPredefinedTags ? edgeBorder(3, ['top']) : 'none',
          }}>
            <div className="scroll-hidden" style={{ height: '100%', overflowY: 'auto', overflowX: 'hidden', padding: '3px 0 8px' }}>
              {groups.filter((g) => g.length > 0).map((g, gi) => (
                <div key={gi}>
                  {gi > 0 ? <div style={{ height: 2, margin: '0 12px', background: 'var(--ink)', opacity: 0.25 }} /> : null}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '10px 12px' }}>
                    {g.map((w, i) => (
                      <button
                        key={i}
                        onClick={() => add(w)}
                        style={{
                          ...mono(18, 600), color: 'var(--ink)', padding: '0 11px', minHeight: 40, maxWidth: '100%',
                          overflowWrap: 'anywhere', ...stroke(2, 10),
                        }}
                      >{w}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, padding: '10px 12px', flexShrink: 0 }}>
            <button style={btn()} onClick={() => setShowPredefinedTags((v) => !v)}>{showPredefinedTags ? t('收起') : t('预设')}</button>
            <button style={btn()} onClick={() => setNoteText('')}>{t('清空')}</button>
            <button style={btn()} onClick={save}>{t('保存')}</button>
          </div>
        </div>
      </MobilePage>
    )
  }

  return (
    <OverlayLayer zIndex={13} background="var(--mainbg)" onClose={closeByAccident}>
      <div
        data-tour="notepad.panel"
        style={{
          position: 'relative', width: 800, height: `min(800px, ${panelHeight})`, background: 'var(--mainbg)',
          display: 'flex', overflow: 'hidden', ...stroke(3, 20),
        }}
      >
        <div style={{ position: 'absolute', top: 14, right: 14, zIndex: 1 }}><CloseButton onClick={close} /></div>
        <div style={{
          width: showPredefinedTags ? 200 : 0, flexShrink: 0, overflow: 'hidden',
          transition: 'width .5s ease-in-out',
        }}>
          <div style={{
            width: 200, height: '100%', boxShadow: edgeBorder(3, ['trailing']),
            transform: showPredefinedTags ? 'none' : 'translateX(-100%)', transition: 'transform .5s ease-in-out',
          }}>
            <div className="scroll-hidden" style={{ height: '100%', overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <WordGroup words={seatWords} onAdd={add} />
              {divider}
              <WordGroup words={NUMBER_WORDS} onAdd={add} />
              {divider}
              <WordGroup words={inPlay} onAdd={add} />
              {divider}
              <WordGroup words={bluffs.map((c) => c.name).filter((n) => n !== '')} onAdd={add} />
              {divider}
              <WordGroup words={withCharacterInfo} onAdd={add} />
              {divider}
              <WordGroup words={predefinedTags} onAdd={add} />
            </div>
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '56px 10px 0' }}>
            <div style={{ flex: 1 }} />
            <PlainTextArea
              value={noteText}
              placeholder={t('输入信息')}
              onChange={setNoteText}
              style={{
                ...rounded(50, 700), textAlign: 'center', width: '100%', maxHeight: '100%',
                border: 'none', outline: 'none', background: 'transparent', padding: 0, overflowY: 'auto',
                lineHeight: 1.2, flexShrink: 0,
              }}
            />
            <div style={{ flex: 1 }} />
          </div>
          <div style={{ display: 'flex' }}>
            {bottomButton(showPredefinedTags ? t('收起') : t('预设'), () => setShowPredefinedTags((v) => !v), ['trailing'])}
            {bottomButton(t('清空'), () => setNoteText(''), ['leading', 'trailing'])}
            {bottomButton(t('保存'), save, ['leading'])}
          </div>
        </div>
      </div>
    </OverlayLayer>
  )
}

