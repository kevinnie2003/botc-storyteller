// 旁观：旁观页、旁观聊天室、旁观名单、退出旁观（2026-12-21 从 PlayerApp.tsx 拆出来）
import { useState, useRef, Suspense, useMemo, useEffect, Fragment } from 'react'
import { phaseText } from '../game/phase'
import { t } from '../i18n'
import { leaveRoom, sayToWatchers, stopWatching, usePlayer } from '../net/player'
import { rounded, STChoice } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { SpectatorOrder, SpectatorLog } from './lazyParts'
import { ExitRoomButton, EndView } from './EndView'
import { GrimoireGrid } from './messages'
import { TimerBar } from './bars'
import { StatusDot } from './bars'
import { NextRoomBar } from './bars'
import { RecordingNotice } from './bars'
import { ScriptPage } from './pages'
import { PlayersList } from './pages'
import { PlayersPage } from './pages'
import { page, headerButton, field } from './styles'
import type { WatchMessage } from '../net/protocol'
import { chatStamps, chatTimeText } from '../online/gameTime'
import { PlainTextArea } from '../ui/PlainTextArea'
import { useBackLayer } from '../ui/backLayer'
import { SendingBubbles } from '../online/SendingBubbles'
import { useDraft } from './drafts'
import { CloseButton } from './groups'
import { showAlert } from '../ui/Alert'
import { TranscriptView } from '../ai/TranscriptView'

// ——— 旁观 ———
export function WatchScreen() {
  const code = usePlayer((s) => s.code)
  const name = usePlayer((s) => s.name)
  const room = usePlayer((s) => s.room)
  const live = usePlayer((s) => s.live)
  const story = usePlayer((s) => s.story)
  const [showPlayers, setShowPlayers] = useState(false)
  const [showScript, setShowScript] = useState(false)
  const [showChat, setShowChat] = useState(false)
  const [showTalk, setShowTalk] = useState(false)
  // 录音的文字跟着“允许旁观的人看魔典”，没允许的中转不发，按钮也不放（2026-12-22）
  const hasTalk = usePlayer((s) => s.talk.length > 0 || (!!s.room?.recording && !!s.room.watchGrimoire))
  // 说书人允许后：魔典、夜晚顺序、记录（和说书人看到的一样）
  const [tab, setTab] = useState<'grimoire' | 'order' | 'log'>('grimoire')
  const scroller = useRef<HTMLDivElement>(null)
  const ended = !!room?.ended
  return (
    <div style={{ ...page, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
          <div style={{ ...rounded(18, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name ? t('旁观中 · {name}', { name }) : t('旁观中')}</div>
          <div style={{ display: 'flex', gap: '0 8px', alignItems: 'center', flexWrap: 'wrap' }}>
            {room?.phase ? <span style={{ ...rounded(13, 800), color: 'color-mix(in srgb, currentColor 80%, transparent)', whiteSpace: 'nowrap' }}>{phaseText(room.phase)}</span> : null}
            <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)', whiteSpace: 'nowrap' }}>{t('房间 {code}', { code })}</span>
            <StatusDot />
          </div>
        </div>
        {hasTalk ? <button onClick={() => setShowTalk(true)} style={{ ...rounded(14, 800), padding: '7px 12px', borderRadius: 999, background: 'var(--panel2)', flexShrink: 0 }}>{t('录音')}</button> : null}
        <WatchChatButton onClick={() => setShowChat(true)} />
        {/* 没被允许看魔典时玩家列表就在页面上，不再放按钮 */}
        {live || ended ? <button aria-label={t('玩家列表')} onClick={() => setShowPlayers(true)} style={headerButton}><SFIcon name="person.2" size={20} /></button> : null}
        <button aria-label={t('全部角色')} onClick={() => setShowScript(true)} style={headerButton}><SFIcon name="doc.on.doc" size={20} /></button>
        {ended ? <ExitRoomButton /> : <button onClick={leaveWatch} style={{ ...rounded(14, 800), padding: '7px 12px', borderRadius: 999, border: '1px solid var(--line)', flexShrink: 0 }}>{t('退出')}</button>}
      </div>
      {!ended ? <TimerBar /> : null}
      {!ended ? <Watchers onClick={() => setShowChat(true)} /> : null}
      <RecordingNotice />
      <NextRoomBar />
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {ended ? <EndView /> : live ? (
          <>
            {story ? (
              <div style={{ display: 'flex', gap: 8, flexShrink: 0, marginBottom: 10 }}>
                {([['grimoire', t('魔典')], ['order', t('夜晚顺序')], ['log', t('记录')]] as const).map(([k, label]) => (
                  <STChoice key={k} selected={tab === k} onClick={() => setTab(k)}><span style={rounded(15, 800)}>{label}</span></STChoice>
                ))}
              </div>
            ) : null}
            <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!story || tab === 'grimoire' ? <GrimoireGrid grimoire={live} /> : (
                <Suspense fallback={null}>
                  {tab === 'order' ? <SpectatorOrder story={story} /> : <SpectatorLog story={story} scroller={scroller} />}
                </Suspense>
              )}
            </div>
          </>
        ) : (
          // 说书人还没允许看魔典：先看玩家列表（谁坐哪、谁死了、有没有死人票），和玩家看到的一样（2026-12-16 用户要的）
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 14, border: '2px dashed color-mix(in srgb, var(--ink) 40%, transparent)', flexShrink: 0 }}>
              <SFIcon name="eye" size={24} />
              <span style={{ ...rounded(14, 700), color: 'color-mix(in srgb, currentColor 70%, transparent)', lineHeight: 1.35 }}>{t('说书人开启权限后，将在此显示魔典、夜晚顺序、记录及录音转写文本。')}</span>
            </div>
            <PlayersList />
          </div>
        )}
      </div>
      {showPlayers ? <PlayersPage onClose={() => setShowPlayers(false)} /> : null}
      {showScript ? <ScriptPage onClose={() => setShowScript(false)} /> : null}
      {showChat ? <WatchChatPage onClose={() => setShowChat(false)} /> : null}
      {showTalk ? <WatchTalkPage onClose={() => setShowTalk(false)} /> : null}
    </div>
  )
}

/** 旁观的人看录音转出来的文字：公聊和玩家录的私聊，中转转好就发过来（2026-12-21 用户要的），说书人允许看魔典才有 */
function WatchTalkPage({ onClose }: { onClose: () => void }) {
  useBackLayer(true, onClose)
  const talk = usePlayer((s) => s.talk)
  const scroller = useRef<HTMLDivElement>(null)
  // 新的一段来了滑到最下面
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [talk.length])
  return (
    <div style={{ ...page, zIndex: 40, gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('录音')}</div>
        <CloseButton onClick={onClose} />
      </div>
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {talk.length ? (
          <TranscriptView lines={talk} note={t('将录制的公聊与私聊每 30 秒自动转写为文字，可能存在识别误差。')} />
        ) : (
          <div style={{ ...rounded(15, 700), opacity: 0.6, textAlign: 'center', padding: '40px 0' }}>{t('说书人正在录音，转写文本将实时更新于此。')}</div>
        )}
      </div>
    </div>
  )
}
// ——— 旁观聊天室：旁观的人和说书人聊，玩家看不到（2026-12-13） ———
/** 看到了旁观聊天室的哪一条（时间），按房间号存，算有没有新消息 */
export const WATCH_READ_KEY = 'RoomWatchRead'
export const WATCH_SEEN_EVENT = 'watch-seen'
export function readWatchSeen(code: string): number {
  try {
    const v = JSON.parse(localStorage.getItem(WATCH_READ_KEY) ?? 'null') as { code: string; at: number } | null
    return v && v.code === code ? v.at : 0
  } catch { return 0 }
}
export function markWatchSeen(code: string, at: number) {
  if (readWatchSeen(code) >= at) return
  try { localStorage.setItem(WATCH_READ_KEY, JSON.stringify({ code, at })) } catch { /* 存不了就算了 */ }
  window.dispatchEvent(new Event(WATCH_SEEN_EVENT))
}
/** 旁观页顶上的聊天按钮：别人发了新消息，右上角一个红点 */
export function WatchChatButton({ onClick }: { onClick: () => void }) {
  const code = usePlayer((s) => s.code)
  const me = usePlayer((s) => s.watchId)
  const chat = usePlayer((s) => s.watchChat)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const bump = () => setTick((n) => n + 1)
    window.addEventListener(WATCH_SEEN_EVENT, bump)
    return () => window.removeEventListener(WATCH_SEEN_EVENT, bump)
  }, [])
  // tick：看过以后重新算
  const fresh = useMemo(() => {
    const seen = readWatchSeen(code)
    return chat.some((m) => m.from !== me && m.at > seen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat, code, me, tick])
  return (
    <button aria-label={fresh ? t('旁观聊天，有新消息') : t('旁观聊天')} onClick={onClick} style={{ ...headerButton, position: 'relative' }}>
      <SFIcon name="bubble.left.and.bubble.right" size={20} />
      {fresh ? <span style={{ position: 'absolute', top: 4, right: 4, width: 9, height: 9, borderRadius: '50%', background: 'var(--warningRed)' }} /> : null}
    </button>
  )
}
/**
 * 观众名单：谁在旁观、在不在线（2026-12-18 用户要的）。在线的排前面，不在线的变淡。
 * 旁观页顶上是能左右滑的一行，点开聊天，只有自己一个人时不显示；聊天页里换行列出全部
 */
export function Watchers({ onClick }: { onClick?: () => void }) {
  const me = usePlayer((s) => s.watchId)
  const all = usePlayer((s) => s.room?.spectators)
  if (!all || (onClick && all.length < 2)) return null
  // sort 是稳定的：同样在线的照进来的先后
  const list = [...all].sort((a, b) => Number(!!b.online) - Number(!!a.online))
  const chips = (
    <>
      <span style={{ ...rounded(13, 800), color: 'color-mix(in srgb, currentColor 60%, transparent)', flexShrink: 0 }}>{t('旁观 {n}/{all} 在线', { n: list.filter((x) => x.online).length, all: list.length })}</span>
      {list.map((x) => {
        const name = x.name || t('旁观的人')
        return (
          <span key={x.id} title={x.online ? t('在线') : t('不在线')} style={{
            ...rounded(13, 800), display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 999, background: 'var(--paper)', flexShrink: 0, maxWidth: 180,
            color: x.online ? 'var(--ink)' : 'color-mix(in srgb, var(--ink) 50%, transparent)',
          }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box', ...(x.online ? { background: '#34c759' } : { border: '1.5px solid currentColor' }) }} />
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.id === me ? t('{name}（我）', { name }) : name}</span>
          </span>
        )
      })}
    </>
  )
  const row = { display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 } as const
  return onClick
    ? <button aria-label={t('旁观名单')} onClick={onClick} className="scroll-hidden" style={{ ...row, overflowX: 'auto', width: '100%', color: 'var(--ink)' }}>{chips}</button>
    : <div style={{ ...row, flexWrap: 'wrap' }}>{chips}</div>
}
/** 旁观聊天室：上面是还有谁在旁观，下面和说书人、其他旁观的人聊 */
export function WatchChatPage({ onClose }: { onClose: () => void }) {
  useBackLayer(true, onClose)
  const code = usePlayer((s) => s.code)
  const me = usePlayer((s) => s.watchId)
  const chat = usePlayer((s) => s.watchChat)
  const [text, setText] = useDraft('watch')
  const saying = usePlayer((s) => s.saying)
  const sending = saying.filter((m) => !m.group)
  const scroller = useRef<HTMLDivElement>(null)
  const last = chat.at(-1)?.at ?? 0
  // 打开着就算看过了；新消息来了滑到最下面
  useEffect(() => {
    markWatchSeen(code, last)
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [code, last, sending.length])
  const who = (m: WatchMessage) => (m.from === 'host' ? t('说书人') : m.name || t('旁观的人'))
  const stamps = chatStamps(chat.map((m) => m.at))
  const send = () => {
    const body = text.trim()
    if (!body) return
    // 没连上也先记着，连上后自动发出（气泡下面写“发送中”）
    setText('')
    sayToWatchers(body)
  }
  return (
    <div style={{ ...page, zIndex: 40, gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('旁观聊天')}</div>
        <CloseButton onClick={onClose} />
      </div>
      <div style={{ ...rounded(13, 700), opacity: 0.6, lineHeight: 1.45 }}>
        {t('说书人也在，玩家看不到这里。')}
      </div>
      <Watchers />
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {chat.length + sending.length === 0 ? <div style={{ ...rounded(15, 600), opacity: 0.6 }}>{t('暂无消息')}</div> : null}
        {chat.map((m, i) => {
          const mine = m.from === me
          const stamp = stamps[i]
          const named = !mine && (stamp || chat[i - 1]?.from !== m.from)
          return (
            <Fragment key={m.id}>
              {stamp ? <div style={{ ...rounded(12, 700), alignSelf: 'center', color: 'color-mix(in srgb, currentColor 55%, transparent)', paddingTop: 4 }}>{chatTimeText(m.at)}</div> : null}
              <div style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', display: 'flex', flexDirection: 'column', gap: 2, alignItems: mine ? 'flex-end' : 'flex-start' }}>
                {named ? <span style={{ ...rounded(12, 800), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{who(m)}</span> : null}
                <span className="selectable-text" style={{
                  ...rounded(16, 700), padding: '8px 12px', borderRadius: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.35,
                  background: mine ? 'var(--ink)' : m.from === 'host' ? 'var(--paper)' : 'transparent', color: mine ? 'var(--paper)' : 'var(--ink)', border: '1px solid var(--line)',
                }}>{m.text}</span>
              </div>
            </Fragment>
          )
        })}
        <SendingBubbles list={sending} />
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexShrink: 0 }}>
        <PlainTextArea value={text} onChange={setText} maxLength={500} placeholder={t('说点什么')} style={{ ...field, flex: 1, minHeight: 48, maxHeight: 140, lineHeight: 1.4 }} />
        <button disabled={!text.trim()} onClick={send} style={{ ...rounded(17, 900), padding: '0 16px', height: 48, borderRadius: 14, background: 'var(--ink)', color: 'var(--paper)', opacity: text.trim() ? 1 : 0.35, flexShrink: 0 }}>{t('发送')}</button>
      </div>
    </div>
  )
}
/** 旁观页右上角的“退出”：直接退出房间，或者改成入座（以前只有“入座”，想走要先入座再退出房间，2026-12-19 用户要的） */
export function leaveWatch() {
  showAlert({
    title: t('退出旁观？'),
    message: t('退出房间将返回首页；选择入座则前往选座参加本局。'),
    sheet: true,
    buttons: [
      { label: t('退出房间'), role: 'destructive', action: () => leaveRoom(true) },
      { label: t('入座'), action: stopWatching },
      { label: t('取消'), role: 'cancel' },
    ],
  })
}
