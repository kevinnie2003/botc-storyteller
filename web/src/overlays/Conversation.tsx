// 整局记录，对应 SubViews/conversation/ConversationView.swift；存长图对应 SaveConversation.swift 的 exportGameLog
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Character, GameLogEntry } from '../game/types'
import { game, setGame, useGame } from '../game/store'
import { makeLog } from '../game/log'
import { team2Int } from '../game/loadScript'
import { showAlert } from '../ui/Alert'
import { SFIcon } from '../ui/SFIcon'
import { PlainTextArea } from '../ui/PlainTextArea'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { HeaderButton, MobilePage } from '../mobile/MobilePage'
import { ConversationLogView } from './ConversationLog'
import { logsOfSeat } from '../game/logSeat'
import { MenuPicker, OverlayLayer, PanelHeader, panelHeight, stroke, systemGreen } from './common'
import { renderToPng, saveImages, timestampName } from './exportImage'
import { useHost } from '../net/host'
import { t } from '../i18n'

export function Conversation() {
  const show = useGame((s) => s.showConversation)
  return show ? <ConversationView /> : null
}

/** 每 40 条画一张图，宽 width */
export async function exportGameLog(width: number, playersAssignedCharacters: Character[], allLogs: GameLogEntry[]) {
  const images: { name: string; dataUrl: string }[] = []
  const stamp = timestampName(t('整局记录')).replace(/\.png$/, '')
  for (let start = 0; start < allLogs.length; start += 40) {
    const end = Math.min(start + 40, allLogs.length) - 1
    const dataUrl = await renderToPng(
      <div style={{ width, background: 'var(--mainbg)', color: 'var(--ink)', padding: '20px 24px', boxSizing: 'border-box' }}>
        <ConversationLogView allLogs={allLogs} playerCount={playersAssignedCharacters.length} start={start} end={end} fixed />
      </div>,
      width,
    )
    images.push({ name: allLogs.length > 40 ? `${stamp}-${start / 40 + 1}.png` : `${stamp}.png`, dataUrl })
  }
  if (images.length === 0) return 'empty' as const
  return saveImages(images)
}

/** 记录顶上一排：全部、1、2、3……点一个只看和这个座位有关的记录，再点一次回到全部 */
function SeatFilter({ count, seat, onPick, compact = false }: { count: number; seat: number; onPick: (seat: number) => void; compact?: boolean }) {
  const size = compact ? 34 : 38
  const chip = (on: boolean): React.CSSProperties => ({
    ...rounded(compact ? 15 : 17, 800), flexShrink: 0, minWidth: size, height: size, padding: '0 10px', borderRadius: size / 2,
    border: '2px solid var(--ink)', background: on ? 'var(--ink)' : 'transparent', color: on ? 'var(--mainbg)' : 'var(--ink)',
  })
  return (
    <div className="scroll-hidden" style={{ flexShrink: 0, overflowX: 'auto', borderBottom: '2px solid color-mix(in srgb, var(--ink) 25%, transparent)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: compact ? '8px 10px' : '4px 24px 10px', width: 'max-content' }}>
        <button aria-pressed={seat < 0} onClick={() => onPick(-1)} style={chip(seat < 0)}>{t('全部')}</button>
        {Array.from({ length: count }, (_, i) => (
          <button key={i} aria-pressed={seat === i} aria-label={t('只看 {n}号', { n: i + 1 })} onClick={() => onPick(seat === i ? -1 : i)} style={{ ...chip(seat === i), padding: 0 }}>{i + 1}</button>
        ))}
      </div>
    </div>
  )
}

function Empty() {
  return <div style={{ ...rounded(15, 700), color: 'color-mix(in srgb, var(--ink) 55%, transparent)', textAlign: 'center', padding: '30px 0' }}>{t('还没有和这个座位有关的记录')}</div>
}

function ConversationView() {
  const players = useGame((s) => s.playersAssignedCharacters)
  const allLogs = useGame((s) => s.allLogs)
  const compact = useCompact()
  const roomOpen = useHost((s) => !!s.code)
  // 默认是最后一项“说书人”
  const [currentSelection, setCurrentSelection] = useState(() => game().playersAssignedCharacters.length)
  const [inputText, setInputText] = useState('')
  const [exportedMessage, setExportedMessage] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  // 只看一个座位（从 0 数），-1 是全部
  const [seat, setSeat] = useState(-1)
  const only = useMemo(() => (seat >= 0 ? logsOfSeat(allLogs, seat) : undefined), [allLogs, seat])

  const scrollToBottom = (smooth: boolean) => {
    const el = scroller.current
    // iPad 是 scrollTo(最后一条, anchor: .bottom)：最后一条贴着底边，下面那 20 的留白不露出来
    if (el) el.scrollTo({ top: Math.max(0, el.scrollHeight - el.clientHeight - 20), behavior: smooth ? 'smooth' : 'auto' })
  }
  // 换成手机或大屏布局时也滚到底
  useLayoutEffect(() => { scrollToBottom(false) }, [compact])
  useEffect(() => { scrollToBottom(true) }, [allLogs.length])
  useLayoutEffect(() => { scrollToBottom(false) }, [seat])

  useEffect(() => {
    if (!exportedMessage) return
    const id = window.setTimeout(() => setExportedMessage(''), 3000)
    return () => window.clearTimeout(id)
  }, [exportedMessage])

  const askExport = () => showAlert({
    title: t('把整局记录存成长图吗？'),
    message: t('把全部记录画成一张长图，存进相册。'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      {
        label: t('保存'),
        action: () => {
          const s = game()
          exportGameLog(1000, s.playersAssignedCharacters, s.allLogs)
            .then((r) => {
              if (r === 'shared') setExportedMessage(t('已存进相册'))
              else if (r === 'downloaded') setExportedMessage(t('已下载'))
            })
            .catch(() => setExportedMessage(''))
        },
      },
    ],
  })

  const send = () => {
    if (inputText === '') return
    // 开着联机房间只能记说书人自己的话：玩家的话从手机发过来，自动记进去
    const isPlayer = !roomOpen && currentSelection < players.length
    const name = isPlayer ? players[currentSelection].name : '说书人' // i18n-ignore 记录的字段是数据
    setGame((s) => ({
      allLogs: [...s.allLogs, makeLog({
        message: inputText, messager: isPlayer ? currentSelection + 1 : 21, source: '', type: 3, characterName: name,
        playerCharacters: [name], playerTeams: [isPlayer ? team2Int(players[currentSelection].team) : 5],
      })],
    }))
    setInputText('')
  }

  const options = [
    ...players.map((p, i) => ({ value: i, label: `${t('{n}号', { n: i + 1 })} ${p.name}` })),
    { value: players.length, label: t('说书人') },
  ]
  // 底栏只是把谁说了什么记进记录，不发给任何人。开着联机房间时只能记说书人自己的话（不选是谁说的，
  // 免得当成私信、替玩家说话），玩家的私信、回复、发出的信息本来就会自动记进去
  const placeholder = roomOpen ? t('记一句说书人的话（不发给玩家）') : t('记一句话')
  const showPicker = !roomOpen

  if (compact) {
    return (
      <MobilePage
        title={t('整局记录')}
        zIndex={114}
        scroll={false}
        onClose={() => setGame({ showConversation: false })}
        right={<span data-tour="log.export" style={{ display: 'flex' }}><HeaderButton icon="square.and.arrow.down" label={t('长图')} onClick={askExport} /></span>}
      >
        <div data-tour="log.panel" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
          {exportedMessage ? (
            <div style={{
              position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 1, whiteSpace: 'nowrap',
              ...rounded(15, 700), color: systemGreen, background: 'var(--mainbg)', padding: '6px 14px', borderRadius: 16,
              outline: `2.5px solid ${systemGreen}`, outlineOffset: -1.25, animation: 'st-fade .2s ease-out',
            }}>{exportedMessage}</div>
          ) : null}
          <SeatFilter count={players.length} seat={seat} onPick={setSeat} compact />
          <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
            <div style={{ padding: '12px 10px 20px' }}>
              <ConversationLogView allLogs={allLogs} playerCount={players.length} compact only={only} />
              {only && only.size === 0 ? <Empty /> : null}
            </div>
          </div>
          {/* 底栏：谁说的、说了什么、记下（只记进记录） */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderTop: '3px solid var(--ink)', flexShrink: 0 }}>
            {showPicker ? <div style={{ flexShrink: 0, maxWidth: '38%', height: 44, display: 'flex', alignItems: 'center', padding: '0 4px', ...stroke(2.5, 12) }}>
              <MenuPicker options={options} value={currentSelection} onChange={setCurrentSelection} tint="var(--ink)" style={{ width: '100%' }} />
            </div> : null}
            <PlainTextArea
              singleLine
              value={inputText}
              placeholder={placeholder}
              enterKeyHint="done"
              onChange={setInputText}
              onEnter={send}
              style={{
                ...rounded(16, 600), color: 'var(--ink)', flex: 1, minWidth: 0, height: 44, lineHeight: '44px', padding: '0 12px',
                background: 'transparent', border: 'none', ...stroke(2.5, 12),
              }}
            />
            <button
              onClick={send}
              disabled={inputText === ''}
              style={{
                height: 44, padding: '0 14px', borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 5,
                ...rounded(16, 900), border: '2.5px solid var(--ink)', color: 'var(--ink)', opacity: inputText === '' ? 0.35 : 1,
              }}
            >
              <SFIcon name="pencil" size={16} weight="bold" />
              {t('记下')}
            </button>
          </div>
        </div>
      </MobilePage>
    )
  }

  return (
    <OverlayLayer zIndex={14} background="var(--mainbg)" onClose={() => setGame({ showConversation: false })}>
      <div
        data-tour="log.panel"
        style={{
          position: 'relative', width: 800, height: panelHeight, display: 'flex', flexDirection: 'column', gap: 8,
          overflow: 'hidden', ...stroke(3, 20),
        }}
      >
        {/* 顶栏：整局记录存成长图 */}
        <PanelHeader title={t('整局记录')} onClose={() => setGame({ showConversation: false })}>
          {exportedMessage ? <div style={{ ...rounded(16, 600), color: systemGreen }}>{exportedMessage}</div> : null}
          <button
            data-tour="log.export"
            onClick={askExport}
            style={{
              ...rounded(18, 700), color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 6,
              padding: '8px 14px', ...stroke(2, 10),
            }}
          >
            <SFIcon name="square.and.arrow.down" size={19} weight="bold" />
            <span>{t('存成长图')}</span>
          </button>
        </PanelHeader>

        <SeatFilter count={players.length} seat={seat} onPick={setSeat} />
        <div style={{ flex: 1, minHeight: 0, padding: '0 10px' }}>
          <div ref={scroller} style={{ height: '100%', overflowY: 'auto', overflowX: 'hidden' }}>
            <div style={{ padding: '12px 14px 20px' }}>
              <ConversationLogView allLogs={allLogs} playerCount={players.length} only={only} />
              {only && only.size === 0 ? <Empty /> : null}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 5px' }}>
          {showPicker ? <div style={{ width: 150, flexShrink: 0, padding: '5px 5px', ...stroke(2, 10) }}>
            <MenuPicker options={options} value={currentSelection} onChange={setCurrentSelection} tint="var(--ink)" />
          </div> : null}
          <PlainTextArea
            singleLine
            value={inputText}
            placeholder={placeholder}
            onChange={setInputText}
            onEnter={() => (document.activeElement as HTMLElement | null)?.blur()}
            style={{
              ...rounded(20, 600), color: 'var(--ink)', width: showPicker ? 520 : 678, flexShrink: 0, padding: 10,
              background: 'transparent', border: 'none', ...stroke(2, 10),
            }}
          />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'center', padding: '0 5px', ...stroke(2, 5) }}>
            <button onClick={send} style={{ ...rounded(20, 700), color: 'var(--ink)', padding: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <SFIcon name="pencil" size={18} weight="bold" />
              {t('记下')}
            </button>
          </div>
        </div>
      </div>
    </OverlayLayer>
  )
}
