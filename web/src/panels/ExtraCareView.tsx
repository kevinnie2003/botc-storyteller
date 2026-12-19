// 右栏中间“需要注意”的面板：相克 / 提名 / 被提 / 投票 / 处决 / 圆桌
// 分类排成一排，写着每类有几条
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useGame } from '../game/store'
import type { Character } from '../game/types'
import { isPlayerTeam, inkOf } from '../game/teams'
import { useSettings } from '../settings/store'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { needsCareForBeingNominated, needsCareForExecution, needsCareForNomination, needsCareForVoting } from './care'
import { useCompact } from '../ui/compact'
import { IconTextRow, ScrollColumn, SlideSwitch } from './common'
import { t } from '../i18n'

const fade = 'opacity .3s ease-in-out'

function JinxView() {
  const jinxList = useGame((s) => s.jinxList)
  return (
    <ScrollColumn>
      {jinxList.map((jinx, i) => (
        <IconTextRow key={`${jinx.name}-${i}`} imageURL={jinx.imageURL} showImage={jinx.type !== 0} title={jinx.name} text={jinx.description} />
      ))}
    </ScrollColumn>
  )
}

/** 提名 / 被提 / 投票 / 处决 四个列表：能力里提到这些字眼的在场角色 */
function CareList({ needsCare }: { needsCare: (c: Character) => boolean }) {
  const playersAssignedCharacters = useGame((s) => s.playersAssignedCharacters)
  const playersIsAlive = useGame((s) => s.playersIsAlive)
  return (
    <ScrollColumn>
      {playersAssignedCharacters.map((character, index) => needsCare(character) ? (
        <IconTextRow
          key={index}
          imageURL={character.imageURL}
          title={`${t('{n}号', { n: index + 1 })}   ${character.name}`}
          text={character.ability}
          style={{ opacity: index >= playersIsAlive.length ? 0.5 : (playersIsAlive[index] ? 1 : 0.5), transition: fade }}
        />
      ) : null)}
    </ScrollColumn>
  )
}


function circleBg(team: string, hideTeamColors: boolean) {
  if (hideTeamColors && isPlayerTeam(team)) return 'var(--neutralTeam)'
  switch (team) {
    case 'townsfolk': return 'var(--townsfolk)'
    case 'outsider': return 'var(--outsider)'
    case 'minion': return 'var(--minion)'
    case 'demon': return 'var(--demon)'
    case 'traveler': return 'var(--traveler)'
    default: return 'var(--ink)'
  }
}

/** 圆桌：按座位把角色图标摆成一圈，号码在内圈 */
function CircularView() {
  const playersAssignedCharacters = useGame((s) => s.playersAssignedCharacters)
  const playersIsAlive = useGame((s) => s.playersIsAlive)
  const hideTeamColors = useSettings((s) => s.hideTeamColors)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const count = playersAssignedCharacters.length
  const radius = Math.min(size.w, size.h) / 2.5
  const cx = size.w / 2
  const cy = size.h / 2
  const scale = 1 - count * 0.0125
  const move = 'left .3s ease-in-out, top .3s ease-in-out, opacity .3s ease-in-out'

  return (
    <div ref={box} style={{ position: 'relative', flex: 1, minHeight: 0, width: '100%' }}>
      {/* 量出大小之前先不画，不然打开时所有头像会从左上角飞进来 */}
      {size.w > 0 && playersAssignedCharacters.map((c, index) => {
        const angle = (2 * Math.PI / count) * index
        const x = cx + radius * Math.cos(angle)
        const y = cy + radius * Math.sin(angle)
        const xt = cx + radius * Math.cos(angle) * 0.75
        const yt = cy + radius * Math.sin(angle) * 0.75
        const alive = !!playersIsAlive[index]
        return (
          <div key={index}>
            <div style={{
              position: 'absolute', left: xt - 12.5, top: yt - 12.5, width: 25, height: 25, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              ...rounded(15, 700), lineHeight: 1, color: inkOf(circleBg(c.team, hideTeamColors)), background: `color-mix(in srgb, ${inkOf(circleBg(c.team, hideTeamColors))} 18%, var(--paper))`,
              transform: `scale(${scale})`, opacity: alive ? 1 : 0.3, transition: move,
            }}>{index + 1}</div>
            <div style={{
              position: 'absolute', left: x - 22.5, top: y - 22.5, width: 45, height: 45,
              transform: `scale(${scale})`, opacity: alive ? 1 : 0.5, transition: move,
            }}>
              <CachedImage url={c.imageURL} size={45} grayscale={hideTeamColors} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

const TABS = [t('相克##能力分类'), t('提名##能力分类'), t('被提##能力分类'), t('投票##能力分类'), t('处决##能力分类'), t('圆桌##能力分类')]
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
  const content = view === 0 ? <JinxView /> : check ? <CareList needsCare={check} /> : view === 5 ? <CircularView /> : null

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
      {view < 0 ? null : <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', paddingTop: 8 }}><SlideSwitch value={view}>{content}</SlideSwitch></div>}
    </div>
  )
}
