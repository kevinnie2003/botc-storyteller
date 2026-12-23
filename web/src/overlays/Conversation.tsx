// 整局记录：顶上按座位筛，中间是记录，底下记一句话（只记进记录，不发给任何人），能存成长图。
// 录过音、正在录时多一个“录音”分页（2026-12-22 用户要的：游戏中就能看），转出一段多一段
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
import { HeaderButton } from '../mobile/MobilePage'
import { Page } from '../ui/Page'
import { SelectField } from '../ui/SelectField'
import { ConversationLogView } from './ConversationLog'
import { logsOfSeat } from '../game/logSeat'
import { renderToPng, saveImages, timestampName } from './exportImage'
import { useHost } from '../net/host'
import { RecordStatus } from '../online/RecordButton'
import { useRecorder, useTalkCount } from '../online/recorder'
import { TranscriptView } from '../ai/TranscriptView'
import { SetSegments } from '../settings/SettingsKit'
import type { TranscriptLine } from '../game/transcript'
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
function SeatFilter({ count, seat, onPick }: { count: number; seat: number; onPick: (seat: number) => void }) {
  const size = 36
  const chip = (on: boolean): React.CSSProperties => ({
    ...rounded(16, 800), flexShrink: 0, minWidth: size, height: size, padding: '0 10px', borderRadius: size / 2,
    background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
  })
  return (
    <div className="scroll-hidden" style={{ flexShrink: 0, overflowX: 'auto', borderBottom: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', width: 'max-content' }}>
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

const NONE: TranscriptLine[] = []

/** 录下来转成的文字：打开时在最后一段，来了新的接着往下滚；往上翻着看以前的时不动 */
function TalkPage({ compact }: { compact: boolean }) {
  const lines = useGame((s) => s.transcript) ?? NONE
  const { count } = useTalkCount()
  const scroller = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && atEnd.current) el.scrollTop = el.scrollHeight
  }, [lines])
  return (
    <div
      ref={scroller}
      className="scroll-hidden"
      onScroll={(e) => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }}
      style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: compact ? '12px 12px calc(20px + env(safe-area-inset-bottom))' : '14px 22px 20px' }}
    >
      {count.total ? <div style={{ marginBottom: 10, padding: '2px 6px 2px 12px', borderRadius: 12, background: 'var(--paper)' }}><RecordStatus /></div> : null}
      {lines.length ? <TranscriptView lines={lines} note="" /> : (
        <div style={{ ...rounded(15, 700), color: 'color-mix(in srgb, var(--ink) 55%, transparent)', textAlign: 'center', padding: '30px 0', lineHeight: 1.5 }}>
          {t('正在录音，转好的文字会出现在这里，大约半分钟一段。')}
        </div>
      )}
    </div>
  )
}

function ConversationView() {
  const players = useGame((s) => s.playersAssignedCharacters)
  const allLogs = useGame((s) => s.allLogs)
  const compact = useCompact()
  const roomOpen = useHost((s) => !!s.code)
  // 谁说的：默认最后一项“说书人”
  const [speaker, setSpeaker] = useState(() => game().playersAssignedCharacters.length)
  const [text, setText] = useState('')
  const [notice, setNotice] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  // 只看一个座位（从 0 数），-1 是全部
  const [seat, setSeat] = useState(-1)
  const hasTalk = useGame((s) => !!s.transcript?.length)
  const recording = useRecorder((s) => s.on)
  const [tab, setTab] = useState<'log' | 'talk'>(() => (useRecorder.getState().read ? 'talk' : 'log'))
  useEffect(() => () => useRecorder.setState({ read: false }), [])
  const recorded = useTalkCount().count.total > 0
  const showTalk = hasTalk || recording || recorded
  const talk = showTalk && tab === 'talk'
  const only = useMemo(() => (seat >= 0 ? logsOfSeat(allLogs, seat) : undefined), [allLogs, seat])
  const close = () => setGame({ showConversation: false })

  // 打开、换座位、有新记录时滚到最后一条
  const scrollToEnd = (smooth: boolean) => {
    const el = scroller.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }
  useLayoutEffect(() => { scrollToEnd(false) }, [compact, seat, talk])
  useEffect(() => { scrollToEnd(true) }, [allLogs.length])

  useEffect(() => {
    if (!notice) return
    const id = window.setTimeout(() => setNotice(''), 3000)
    return () => window.clearTimeout(id)
  }, [notice])

  const askExport = () => showAlert({
    title: t('把整局记录存成长图吗？'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      {
        label: t('保存'),
        action: () => {
          const s = game()
          exportGameLog(1000, s.playersAssignedCharacters, s.allLogs)
            .then((r) => {
              if (r === 'shared') setNotice(t('已存进相册'))
              else if (r === 'downloaded') setNotice(t('已下载'))
            })
            .catch(() => setNotice(''))
        },
      },
    ],
  })

  const record = () => {
    if (text === '') return
    // 开着联机房间只能记说书人自己的话：玩家的话从手机发过来，自动记进去
    const player = roomOpen ? undefined : players[speaker]
    const name = player ? player.name : '说书人' // i18n-ignore 记录的字段是数据
    setGame((s) => ({
      allLogs: [...s.allLogs, makeLog({
        message: text, messager: player ? speaker + 1 : 21, source: '', type: 3, characterName: name,
        playerCharacters: [name], playerTeams: [player ? team2Int(player.team) : 5],
      })],
    }))
    setText('')
  }

  const speakers = [
    ...players.map((p, i) => ({ value: i, label: `${t('{n}号', { n: i + 1 })} ${p.name}` })),
    { value: players.length, label: t('说书人') },
  ]

  return (
    <Page
      title={t('整局记录')}
      zIndex={114}
      width={860}
      scroll={false}
      onClose={close}
      right={talk ? undefined : <span data-tour="log.export" style={{ display: 'flex' }}><HeaderButton icon="square.and.arrow.down" label={compact ? t('长图') : t('存成长图')} onClick={askExport} /></span>}
    >
      <div data-tour="log.panel" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
        {notice ? (
          <div style={{
            position: 'absolute', top: 58, left: '50%', transform: 'translateX(-50%)', zIndex: 1, whiteSpace: 'nowrap',
            ...rounded(15, 700), color: 'var(--accentInk)', background: 'var(--accent)', padding: '7px 16px', borderRadius: 18,
            boxShadow: '0 6px 20px rgba(0,0,0,.18)', animation: 'st-fade .2s ease-out',
          }}>{notice}</div>
        ) : null}
        {showTalk ? (
          <div style={{ flexShrink: 0, padding: '8px 12px 4px' }}>
            <SetSegments<'log' | 'talk'> full options={[['log', t('记录')], ['talk', t('录音')]]} value={talk ? 'talk' : 'log'} onChange={setTab} />
          </div>
        ) : null}
        {talk ? <TalkPage compact={compact} /> : <>
        <SeatFilter count={players.length} seat={seat} onPick={setSeat} />
        <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
          <div style={{ padding: compact ? '12px 10px 20px' : '14px 22px 20px' }}>
            <ConversationLogView allLogs={allLogs} playerCount={players.length} compact={compact} only={only} />
            {only && only.size === 0 ? <Empty /> : null}
          </div>
        </div>
        {/* 底栏只是把谁说了什么记进记录，不发给任何人。开着联机房间时只能记说书人自己的话（不选是谁说的，
            免得当成私信、替玩家说话），玩家的私信、回复、发出的信息本来就会自动记进去 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px calc(8px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--line)', flexShrink: 0 }}>
          {roomOpen ? null : <SelectField options={speakers} value={speaker} onChange={setSpeaker} style={{ flexShrink: 0, maxWidth: compact ? '38%' : 200 }} />}
          <PlainTextArea
            singleLine
            value={text}
            placeholder={roomOpen ? t('记一句说书人的话（不发给玩家）') : t('记一句话')}
            enterKeyHint="done"
            onChange={setText}
            onEnter={record}
            style={{
              ...rounded(16, 600), color: 'var(--ink)', flex: 1, minWidth: 0, height: 44, lineHeight: '44px', padding: '0 12px',
              background: 'var(--paper)', border: 'none', borderRadius: 12,
            }}
          />
          <button
            onClick={record}
            disabled={text === ''}
            style={{
              height: 44, padding: '0 16px', borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 5,
              ...rounded(16, 800), background: 'var(--accent)', color: 'var(--accentInk)', opacity: text === '' ? 0.35 : 1,
            }}
          >
            <SFIcon name="pencil" size={16} weight="bold" />
            {t('记下')}
          </button>
        </div>
        </>}
      </div>
    </Page>
  )
}
