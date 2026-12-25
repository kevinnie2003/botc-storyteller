// 旁观的人看到的说书人的夜晚顺序和记录（说书人允许旁观看魔典时，说书人那边排好、随时发过来的 LiveStory）。
// 只能看不能点；夜晚顺序和说书人屏幕上一样（他看第一晚就是第一晚），当前唤醒的那一行亮着、滚到看得见的地方。
// 玩家页用到时才加载（PlayerApp 的 WatchScreen）
import { useEffect, useRef } from 'react'
import type { LiveOrder, LiveStory } from '../net/protocol'
import type { GameLogEntry } from '../game/types'
import { isAbsentRow } from '../game/nightOrder'
import { ConversationLogView } from '../overlays/ConversationLog'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

const card: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 12px', borderRadius: 16, border: '1px solid var(--line)', background: 'var(--paper)', minWidth: 0,
}

function Row({ info, alive, opacity, awake }: { info: LiveOrder; alive: boolean; opacity: number; awake: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  // 说书人唤醒了谁，就滚到那一行
  useEffect(() => { if (awake) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [awake])
  const id = info.playerID >= 0 ? t('{n}号', { n: info.playerID + 1 }) : isAbsentRow(info.playerID) ? t('不在场') : ''
  return (
    <div ref={ref} style={{
      display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 12, opacity, transition: 'opacity .3s',
      background: awake ? 'var(--ink)' : 'var(--panel2)', color: awake ? 'var(--paper)' : 'var(--ink)',
    }}>
      <CachedImage url={info.imageURL} size={38} />
      <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
        <div style={rounded(17, 800)}>{[id, alive ? '' : t('已死亡'), info.characterName].filter(Boolean).join('  ')}</div>
        <div style={{ ...rounded(13.5, 600), opacity: 0.85 }}>{info.reminder}</div>
      </div>
    </div>
  )
}

/** 夜晚顺序：要唤醒的按顺序，下面是不需要唤醒的 */
export function SpectatorOrder({ story }: { story: LiveStory }) {
  const unassigned = new Set(story.unassigned)
  const aliveOf = (id: number) => (id >= 0 ? story.alive[id] !== false : true)
  return (
    <div style={{ ...card, gap: 2 }}>
      <div style={{ ...rounded(18, 900), padding: '2px 4px 6px' }}>{story.firstNight ? t('首夜') : t('其他夜晚')}</div>
      {story.night.map((info, i) => {
        const awake = info.playerID === story.awake
        return <Row key={`n${i}`} info={info} alive={aliveOf(info.playerID)} awake={awake} opacity={awake ? 1 : unassigned.has(info.characterName) ? 0.35 : 0.8} />
      })}
      <div style={{ height: 3, background: 'var(--ink)', margin: '8px 4px' }} />
      <div style={{ ...rounded(18, 900), padding: '0 4px 4px' }}>{t('不需要唤醒')}</div>
      {story.idle.map((info, i) => {
        const awake = info.playerID === story.awake
        return <Row key={`i${i}`} info={info} alive={aliveOf(info.playerID)} awake={awake} opacity={awake ? 1 : 0.55} />
      })}
    </div>
  )
}

/** 说书人的记录（和说书人那边的“记录”一样），新的在下面；本来就在最底下的话，有新记录跟着滚下去 */
export function SpectatorLog({ story, scroller }: { story: LiveStory; scroller: React.RefObject<HTMLDivElement | null> }) {
  const count = story.logs.length
  const atBottom = useRef(true)
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const onScroll = () => { atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [scroller])
  useEffect(() => {
    const el = scroller.current
    if (el && atBottom.current) el.scrollTop = el.scrollHeight
  }, [count, scroller])
  if (!count) return <div style={{ ...rounded(15, 600), opacity: 0.6, textAlign: 'center', padding: 20 }}>{t('还没有记录')}</div>
  return (
    <div style={{ ...card, padding: 12 }}>
      <ConversationLogView allLogs={story.logs as GameLogEntry[]} playerCount={story.alive.length} compact />
    </div>
  )
}
