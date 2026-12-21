// 右栏中间“需要注意”的面板：相克 / 提名 / 被提 / 投票 / 处决 / 圆桌
// 分类排成一排，写着每类有几条
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useGame } from '../game/store'
import type { Character } from '../game/types'
import { isPlayerTeam, teamInk } from '../game/teams'
import { useSettings } from '../settings/store'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { needsCareForBeingNominated, needsCareForExecution, needsCareForNomination, needsCareForVoting } from './care'
import { useCompact } from '../ui/compact'
import { ringSeats } from '../town/ringLayout'
import { t } from '../i18n'

/** 一行：图标、标题、说明。死了的座位淡一点 */
function Row({ icon, title, text, dim }: { icon?: string; title: string; text: string; dim?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 12px', opacity: dim ? 0.5 : 1, transition: 'opacity .3s' }}>
      {icon ? <CachedImage url={icon} size={38} /> : <div style={{ width: 38, flexShrink: 0 }} />}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ ...rounded(17, 800), whiteSpace: 'pre-wrap' }}>{title}</div>
        <div style={{ ...rounded(14, 600), color: 'var(--muted)', whiteSpace: 'pre-line', lineHeight: 1.4 }}>{text}</div>
      </div>
    </div>
  )
}

const listStyle: React.CSSProperties = { flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', paddingBottom: 8 }

/** 相克规则和剧本的特殊规则 */
function JinxList() {
  const jinxes = useGame((s) => s.jinxList)
  return (
    <div className="scroll-hidden" style={listStyle}>
      {jinxes.map((j, i) => <Row key={`${j.name}-${i}`} icon={j.type !== 0 ? j.imageURL : undefined} title={j.name} text={j.description} />)}
    </div>
  )
}

/** 场上能力和提名、被提名、投票、处决有关的座位 */
function SeatList({ match }: { match: (c: Character) => boolean }) {
  const seats = useGame((s) => s.playersAssignedCharacters)
  const alive = useGame((s) => s.playersIsAlive)
  return (
    <div className="scroll-hidden" style={listStyle}>
      {seats.map((c, i) => (match(c)
        ? <Row key={i} icon={c.imageURL} title={`${t('{n}号', { n: i + 1 })}  ${c.name}`} text={c.ability} dim={!alive[i]} />
        : null))}
    </div>
  )
}

/** 小圆桌：按座位把角色图标摆成一圈，1 号在正上方，号码写在图标右下角 */
function MiniRing() {
  const seats = useGame((s) => s.playersAssignedCharacters)
  const alive = useGame((s) => s.playersIsAlive)
  const hide = useSettings((s) => s.hideTeamColors)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const icon = seats.length > 12 ? 36 : 42
  const r = Math.max(0, Math.min(size.w, size.h) / 2 - icon / 2 - 6)
  const spots = ringSeats(seats.length, size.w / 2, size.h / 2, r, r)
  return (
    <div ref={box} style={{ position: 'relative', flex: 1, minHeight: 0 }}>
      {/* 量出大小之前先不画，不然打开时图标会从左上角飞进来 */}
      {size.w > 0 ? seats.map((c, i) => {
        const ink = hide && isPlayerTeam(c.team) ? 'var(--muted)' : teamInk(c.team)
        return (
          <div key={i} style={{
            position: 'absolute', left: spots[i].x - icon / 2, top: spots[i].y - icon / 2, width: icon, height: icon,
            opacity: alive[i] ? 1 : 0.4, transition: 'left .3s, top .3s, opacity .3s',
          }}>
            <CachedImage url={c.imageURL} size={icon} grayscale={hide} />
            <span style={{
              position: 'absolute', right: -6, bottom: -4, minWidth: 18, height: 18, borderRadius: 9, padding: '0 3px',
              display: 'flex', alignItems: 'center', justifyContent: 'center', ...rounded(11, 900), lineHeight: 1,
              color: ink, background: `color-mix(in srgb, ${ink} 18%, var(--paper))`,
            }}>{i + 1}</span>
          </div>
        )
      }) : null}
    </div>
  )
}

const TABS = [t('相克##能力分类'), t('提名##能力分类'), t('被提名##能力分类'), t('投票##能力分类'), t('处决##能力分类'), t('座位图##能力分类')]
const CHECKS = [null, needsCareForNomination, needsCareForBeingNominated, needsCareForVoting, needsCareForExecution] as const

/** 现在这个阶段最该看的一页：入夜、天亮、提名、投票、处决时跟着换（按 gameState、nominationPhase、votingPhase 的顺序，后面的说了算） */
type Phase = { gameState: number; nominationPhase: number; votingPhase: number }
/** 刚打开时：白天按提名、投票走到哪一步，夜里看相克 */
const startView = (n: Phase) => (n.gameState !== 2 ? 0 : n.votingPhase === 1 ? 3 : n.votingPhase === 2 ? 4 : n.nominationPhase === 0 ? 1 : 2)
function phaseView(p: Phase, n: Phase) {
  let next: number | null = null
  if (p.gameState !== n.gameState) next = n.gameState === 2 ? 1 : 0
  if (p.nominationPhase !== n.nominationPhase) next = n.nominationPhase === 0 ? 1 : 2
  if (p.votingPhase !== n.votingPhase) next = n.votingPhase === 1 ? 3 : n.votingPhase === 2 ? 4 : n.nominationPhase === 0 ? 1 : 2
  return next
}

export function ExtraCareView({ style }: { style?: React.CSSProperties }) {
  const compact = useCompact()
  const votingPhase = useGame((s) => s.votingPhase)
  const nominationPhase = useGame((s) => s.nominationPhase)
  const gameState = useGame((s) => s.gameState)
  const seats = useGame((s) => s.playersAssignedCharacters)
  const jinxes = useGame((s) => s.jinxList.length)
  // 每一页有几条：0 相克 1 提名 2 被提 3 投票 4 处决 5 圆桌（圆桌按座位数）
  const counts = [jinxes, ...CHECKS.slice(1).map((check) => seats.filter((c) => c && check!(c)).length), seats.length]
  // 点了哪一页，或者阶段换到了哪一页。没有内容的页不选，换成相克；大屏上相克也没有就收起来，只留一排分类，高度让给下面的夜晚顺序、投票；
  // 手机的信息页是专门打开来看的，就选第一个有内容的
  const [picked, setPicked] = useState(() => startView({ gameState, nominationPhase, votingPhase }))
  // 大屏上平时只留一排分类，点了哪一类才展开内容，再点一次收起：右下角的夜晚顺序、投票才是最常看的，高度都给它
  const [open, setOpen] = useState(false)
  const fallback = counts[0] > 0 ? 0 : compact ? counts.slice(0, 5).findIndex((n) => n > 0) : -1
  const view = !compact && !open ? -1 : counts[picked] > 0 ? picked : fallback

  const prev = useRef({ gameState, nominationPhase, votingPhase })
  useEffect(() => {
    const next = phaseView(prev.current, { gameState, nominationPhase, votingPhase })
    prev.current = { gameState, nominationPhase, votingPhase }
    if (next !== null) setPicked(next)
  }, [gameState, nominationPhase, votingPhase])

  const check = view > 0 && view < 5 ? CHECKS[view] : null
  const content = view === 0 ? <JinxList /> : check ? <SeatList match={check} /> : view === 5 ? <MiniRing /> : null

  return (
    <div data-tour="extraCare" style={{
      display: 'flex', flexDirection: 'column', width: '100%', lineHeight: 1.2, background: 'var(--paper)',
      borderRadius: compact ? 16 : 18, overflow: 'hidden',
      // 大屏上展开时最多占 260 高
      ...(view < 0 ? { flex: '0 0 auto' } : compact ? { height: 420, flexShrink: 0 } : { flex: '0 1 260px', minHeight: 120 }),
      ...style,
    }}>
      {/* 一排分类，旁边写有几条；没有的变淡、点不了 */}
      <div style={{
        display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6, padding: compact ? 10 : 8, flexShrink: 0,
        borderBottom: view < 0 ? undefined : '1px solid var(--line)',
      }}>
        {TABS.map((label, i) => {
          const on = i === view
          const none = counts[i] === 0
          return (
            <button
              key={i}
              disabled={none}
              aria-pressed={on}
              onClick={() => {
                if (!compact) setOpen(!(open && i === view))
                setPicked(i)
              }}
              style={{
                ...rounded(compact ? 15 : 14, 800), display: 'flex', alignItems: 'center', gap: 4, padding: compact ? '6px 12px' : '5px 10px', borderRadius: 16,
                background: on ? 'var(--ink)' : none ? 'transparent' : 'var(--panel2)', color: on ? 'var(--paper)' : none ? 'color-mix(in srgb, var(--muted) 60%, transparent)' : 'var(--ink)',
              }}
            >
              {label}
              {i < 5 && !none ? <span style={{ ...rounded(compact ? 13 : 12, 900), color: on ? 'color-mix(in srgb, var(--paper) 75%, transparent)' : 'var(--muted)' }}>{counts[i]}</span> : null}
            </button>
          )
        })}
      </div>
      {/* 换一页时淡入 */}
      {view < 0 ? null : <div key={view} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', paddingTop: 4, animation: 'st-fade .2s ease-out' }}>{content}</div>}
    </div>
  )
}
