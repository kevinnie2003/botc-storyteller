// 说书人结束游戏后的“结算”：和玩家结算页看到的一样（玩家评选 MVP、全场表现），再加上这局玩家达成了哪些成就（有几个稀有的），
// 可以存成一张图分享。放在结束游戏后的复盘页里（ai/ReviewView 的 summary）。成就统计和画图的代码用到时才加载。
// 房间里结束的就是这一局时看房间里的（MVP 还能公布）；别的存档、房间已经关了，看存档里存下的（game.endSummary，net/host.ts 存的）。
// 站长后台（home/OwnerPage.tsx）也用它替说书人存图分享：owner 里是中转给的说书人看到的房间，不能公布、不发社区、不算站长自己的说书人成就
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Share2 } from 'lucide-react'
import type { GameSaveData } from '../game/types'
import type { AchievementNote, FinalInfo, MvpInfo, RoomInfo, Winner } from '../net/protocol'
import { revealRating, useHost } from '../net/host'
import { setGame, useGame } from '../game/store'
import { accountAvailable, fetchEndNotes, useAccount } from '../net/account'
import { composePath } from '../net/community'
import { HostMvp } from './HostMvp'
import { MvpCard } from './MvpCard'
import { PerfCard } from './PerfCard'
import { rolesOf } from '../game/seatRoles'
import { ImagePreview } from '../account/ShareStats'
import { Sheet } from '../ui/Sheet'
import { rounded, STChoice } from '../ui/kit'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'
import { hostedSummary } from '../net/playMetrics'
import { gameEndedAt, gameStartedAt, saveGame } from '../game/persistence'
import { clockText, dayText, lengthParts, sameDay } from './gameTime'
import { ThumbsDown, ThumbsUp } from 'lucide-react'

const AchievementStats = lazy(() => import('../account/EndStats').then((m) => ({ default: m.AchievementStats })))
const HostEndAchievements = lazy(() => import('../account/StatsView').then((m) => ({ default: m.HostEndAchievements })))

export function HostEndSummary({ game, owner }: { game: GameSaveData; owner?: { room: RoomInfo | null } }) {
  const hostEnded = useHost((s) => (s.status !== 'off' ? s.room?.ended : undefined))
  const hostSeats = useHost((s) => s.room?.seats)
  const roomEnded = owner ? owner.room?.ended ?? undefined : hostEnded
  const seats = owner ? owner.room?.seats : hostSeats
  // 房间里结束的是不是这一局（以前的中转没写 gameId，就当是）
  const ended = roomEnded && (!roomEnded.gameId || roomEnded.gameId === game.gameID) ? roomEnded : undefined
  // 存下的结算：这一局正开着就看小镇里最新的（复盘页打开时读的存档可能还没有）
  const saved = useGame((s) => (s.gameID === game.gameID ? s.endSummary : undefined)) ?? game.endSummary
  const winner: Winner = game.winner === 'evil' ? 'evil' : 'good'
  // 按打开的这一局算真实身份（以前用的是小镇里正开着的那一局，从说书记录打开别的局时对不上）
  const final = useMemo<FinalInfo>(() => ({ winner, results: [], recap: null, game, roles: rolesOf(game) }), [game, winner])
  const names = useMemo(() => (ended ? (seats ?? []).map((s) => (s.taken ? s.name : '')) : saved?.names ?? []), [ended, seats, saved])
  const snapshot = ended?.achievements?.some((l) => l !== null) ? ended.achievements : saved?.achievements
  // 中转按登录了的玩家现在的战绩重算的：有的座位换掉结束时的快照
  const playId = ended?.playId ?? saved?.playId ?? game.gameID
  const [fresh, setFresh] = useState<Record<string, AchievementNote[]> | null>(null)
  useEffect(() => {
    setFresh(null)
    if (!playId || !game.winner || !accountAvailable()) return
    let alive = true
    fetchEndNotes(playId).then((r) => { if (alive) setFresh(r.seats) }).catch(() => { /* 取不到就看快照 */ })
    return () => { alive = false }
  }, [playId, game.winner])
  const lists = useMemo(() => mergeNotes(snapshot, fresh, names.length), [snapshot, fresh, names.length])
  // 房间关了以后换掉的存回存档（分享图、没网时也是新的）；房间还开着时存档跟着房间走（net/host.ts 的 keepEndSummary）
  const loaded = useGame((s) => !owner && s.gameID === game.gameID)
  useEffect(() => {
    if (ended || !loaded || !fresh || !lists || !saved) return
    if (JSON.stringify(lists) === JSON.stringify(saved.achievements ?? null)) return
    setGame({ endSummary: { ...saved, achievements: lists } })
    saveGame()
  }, [ended, loaded, fresh, lists, saved])
  const savedMvp = useMemo<MvpInfo | undefined>(() => {
    if (!saved?.mvp) return undefined
    const total = saved.mvp.counts.reduce((a, b) => a + b, 0)
    return { voted: total, total, counts: saved.mvp.counts, winners: saved.mvp.winners }
  }, [saved])
  const mvp = ended?.mvp?.winners ? ended.mvp : savedMvp
  const rating = ended?.rating && ended.rating.up + ended.rating.down > 0 ? ended.rating : saved?.rating
  // 这局的说书人摘要（算说书人成就用）：存档里的赞踩可能还没存进去，用正在显示的
  const hostedNow = useMemo(() => game.gameID ? hostedSummary(game.gameID, gameEndedAt(game) || Date.now(), { ...game, endSummary: { names: [], ...saved, ...(rating ? { rating } : {}) } }) : null, [game, saved, rating])
  const startedAt = gameStartedAt(game), endedAt = gameEndedAt(game)
  const [busy, setBusy] = useState(false)
  const signedIn = useAccount((s) => !!s.user)
  const [image, setImage] = useState<Blob | null>(null)

  const share = async () => {
    if (busy) return
    setBusy(true)
    try {
      const { renderEndPoster } = await import('./EndPoster')
      const blob = await renderEndPoster({ playName: game.playName, winner, final, names, mvp, achievements: lists, rating, startedAt, endedAt })
      if (blob) setImage(blob)
      else throw new Error('empty')
    } catch {
      showAlert({ title: t('没有画出来'), message: t('请再试一次。'), buttons: [{ label: t('好') }] })
    }
    setBusy(false)
  }

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, flexShrink: 0 }}>
        <STChoice selected={false} onClick={() => { void share() }} disabled={busy}>
          <span style={{ ...rounded(16, 800), display: 'flex', alignItems: 'center', gap: 6 }}>
            <Share2 size={16} strokeWidth={2.4} />{busy ? t('正在画…') : t('存图分享')}
          </span>
        </STChoice>
        {!owner && signedIn && game.winner && game.gameID && game.gameID !== 'demo' ? (
          <STChoice selected={false} onClick={() => { location.href = composePath('hosted', game.gameID!) }}><span style={rounded(16, 800)}>{t('发到社区')}</span></STChoice>
        ) : null}
      </div>
      {startedAt && endedAt > startedAt ? <TimeCard start={startedAt} end={endedAt} /> : null}
      {/* 房间里还在评选（或刚公布）就用能公布的那张；房间关了、看别的存档就画存下的结果 */}
      {ended && !owner ? <HostMvp /> : ended?.mvp?.winners ? <MvpCard mvp={ended.mvp} seats={names.map((nick, i) => ({ nick, role: final.roles?.[i] }))} /> : savedMvp ? <MvpCard mvp={savedMvp} seats={names.map((nick, i) => ({ nick, role: final.roles?.[i] }))} /> : null}
      {rating ? <RatingCard rating={rating} closed={!!owner || !ended || !!ended.ratingClosed} /> : null}
      {hostedNow && !owner ? <Suspense fallback={null}><HostEndAchievements game={hostedNow} /></Suspense> : null}
      <PerfCard final={final} seat={-1} names={names} />
      {lists?.some((l) => l !== null) ? (
        <Suspense fallback={null}><AchievementStats lists={lists} names={names} /></Suspense>
      ) : null}
      <Sheet open={!!image} onClose={() => setImage(null)} width="min(calc(100vw - 48px), 560px)">
        {image ? <ImagePreview image={image} name={t('{name}结算.png', { name: game.playName || t('说书人') })} title={t('结算图')} shareTitle={t('结算')} onClose={() => setImage(null)} /> : null}
      </Sheet>
    </>
  )
}

/** 结束时的快照和重算过的合起来：重算过的座位用新的，其他照旧。都没有是 undefined */
function mergeNotes(snapshot: (AchievementNote[] | null)[] | undefined, fresh: Record<string, AchievementNote[]> | null, seats: number): (AchievementNote[] | null)[] | undefined {
  if (!fresh || !Object.keys(fresh).length) return snapshot
  const n = Math.max(seats, snapshot?.length ?? 0, ...Object.keys(fresh).map((k) => Number(k) + 1))
  return Array.from({ length: n }, (_, i) => fresh[i] ?? snapshot?.[i] ?? null)
}

/** 这局几点开始、几点结束、玩了多久 */
function TimeCard({ start, end }: { start: number; end: number }) {
  // 每格至少和内容一样宽，多的地方平分（iPhone 的字体比别的宽，按比例分会截掉“钟”）；实在放不下时长换到下一行
  const item = (name: string, value: React.ReactNode, sub?: string, fit = false) => (
    <div style={{ flex: '1 0 auto', minWidth: 'max-content', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, padding: fit ? '8px 12px' : '8px 4px', borderRadius: 14, border: '1px solid var(--line)' }}>
      <span style={{ ...rounded(12.5, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{name}</span>
      <span style={{ ...rounded(19, 900), textAlign: 'center', lineHeight: 1.15, whiteSpace: 'nowrap' }}>{value}</span>
      {sub ? <span style={{ ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)', whiteSpace: 'nowrap' }}>{sub}</span> : null}
    </div>
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 18, border: '1px solid var(--line)', background: 'var(--paper)', flexShrink: 0, animation: 'st-rise .4s cubic-bezier(.2,.8,.2,1)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ ...rounded(18, 900), flex: 1 }}>{t('游戏时间')}</span>
        <span style={{ ...rounded(12.5, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{dayText(start)}</span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {item(t('开始'), clockText(start))}
        {item(t('结束'), clockText(end), sameDay(start, end) ? undefined : dayText(end))}
        {item(t('时长'), <LengthValue ms={end - start} />, undefined, true)}
      </div>
    </div>
  )
}

/** 时长：数字大、单位小，“2小时22分钟”，不换行 */
function LengthValue({ ms }: { ms: number }) {
  const { h, m } = lengthParts(ms)
  // 单位用颜色变淡，不用 opacity：iPhone 的 Safari 给带 opacity 的行内文字单独画一层，按字宽裁掉，
  // 加粗的苹方最后一个字笔画超出字宽一点（“钟”右边那一竖）就被裁掉了
  const unit = (s: string) => <span style={{ ...rounded(11.5, 800), letterSpacing: 0, paddingRight: 1, color: 'color-mix(in srgb, var(--ink) 75%, transparent)' }}>{s}</span>
  return <>{h > 0 ? <>{h}{unit(t('小时##时长'))}{m}{unit(t('分钟##时长'))}</> : <>{m}{unit(t('分钟##时长'))}</>}</>
}

/** 玩家给说书人点的赞、踩（匿名，只有数量） */
function RatingCard({ rating, closed }: { rating: { up: number; down: number }; closed: boolean }) {
  const item = (up: boolean, n: number) => {
    const Icon = up ? ThumbsUp : ThumbsDown
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px 0', borderRadius: 14, border: '1px solid var(--line)' }}>
        <Icon size={22} strokeWidth={2.4} /><span style={rounded(24, 900)}>{n}</span>
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 18, border: '1px solid var(--line)', background: 'var(--paper)', flexShrink: 0, animation: 'st-rise .4s cubic-bezier(.2,.8,.2,1)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ ...rounded(18, 900), flex: 1 }}>{t('玩家评价')}</span>
        <span style={{ ...rounded(12.5, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{t('匿名')}</span>
      </div>
      <div style={{ display: 'flex', gap: 10 }}>{item(true, rating.up)}{item(false, rating.down)}</div>
      {/* 说书人不公布的话，都评完了、或者结束 1 小时后中转自动公布 */}
      {closed ? null : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)', flex: 1 }}>{t('都评完，或者结束 1 小时后自动公布')}</span>
          <STChoice selected onClick={revealRating}><span style={rounded(15, 800)}>{t('公布')}</span></STChoice>
        </div>
      )}
    </div>
  )
}
