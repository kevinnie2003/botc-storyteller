// 战绩里点开的一局：上面是这局的输赢、玩家评选 MVP、我的表现、这局达成的成就，下面和结算页一样是“时间线”“AI 复盘”（ai/FinalReview）。
// 在账号页里打开，左上角返回账号页；不放礼炮（结算页那一下就够了）
import { useEffect, useMemo, useState } from 'react'
import { Crown } from 'lucide-react'
import type { FinalInfo, PlayRecord } from '../net/protocol'
import { fetchPlayDetail, useAccount } from '../net/account'
import { composePath } from '../net/community'
import { FinalReview } from '../ai/FinalReview'
import { PerfCard } from '../online/PerfCard'
import { MvpCard } from '../online/MvpCard'
import { gameAchievements } from './achievements'
import { GameAchievementGrid, type OpenPlay } from './StatsView'
import { useCompact } from '../ui/compact'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { locale, t } from '../i18n'

/** 同一局点开过就不再下载 */
const cache = new Map<string, FinalInfo>()

export function PlayDetail({ open, onBack }: { open: OpenPlay; onBack: () => void }) {
  const { play, plays, hosted } = open
  const compact = useCompact()
  const hideStats = useAccount((s) => !!s.user?.hideStats)
  // 这局达成的成就：按战绩算到这一局为止（和结算页一样）
  const got = useMemo(() => (hideStats ? [] : gameAchievements(plays, hosted, play.gameId)), [plays, hosted, play.gameId, hideStats])
  const [final, setFinal] = useState<FinalInfo | null>(() => cache.get(play.gameId) ?? null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (cache.has(play.gameId)) return
    let alive = true
    fetchPlayDetail(play.gameId)
      .then((f) => { cache.set(play.gameId, f); if (alive) setFinal(f) })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [play.gameId])

  const color = play.winner === 'evil' ? 'var(--demon)' : 'var(--townsfolk)'
  const date = new Date(play.endedAt).toLocaleDateString(locale, { year: 'numeric', month: 'numeric', day: 'numeric' })
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexShrink: 0 }}>
        <button
          onClick={onBack}
          style={{ ...rounded(16, 900), display: 'flex', alignItems: 'center', gap: 4, height: 38, padding: '0 14px 0 10px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)', flexShrink: 0 }}
        >
          <SFIcon name="chevron.left" size={16} weight="bold" />{t('返回')}
        </button>
        <div style={{ ...rounded(compact ? 20 : 26, 900), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {play.playName || t('无名剧本')}
        </div>
        {final ? <button onClick={() => { location.href = composePath('game', play.gameId) }} style={{ ...rounded(15, 800), height: 38, padding: '0 14px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)', flexShrink: 0 }}>{t('发到社区')}</button> : null}
      </div>
      {/* 下面整页一起滑：输赢、我的表现、时间线和 AI 复盘 */}
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 30 }}>
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '12px', borderRadius: 18, flexShrink: 0,
        background: play.win ? color : 'transparent', color: play.win ? 'var(--goodTextBg)' : 'var(--ink)', border: play.win ? 'none' : '1px solid var(--line)',
      }}>
        <span style={rounded(30, 900)}>{play.win ? t('胜利') : t('失败')}</span>
        <span style={{ ...rounded(14, 800), color: 'color-mix(in srgb, currentColor 85%, transparent)', textAlign: 'center' }}>
          {play.winner === 'evil' ? t('邪恶阵营胜利') : t('善良阵营胜利')} · {t('{n}号', { n: play.seat + 1 })} {play.role || t('未知角色')} · {date}
        </span>
      </div>
      {/* 我的表现（记战绩时算好存下的，旧战绩没有）/ 全场表现（复盘下载好了才有） */}
      <PlayMvp play={play} final={final} />
      <PerfCard mine={play.perf} role={{ name: play.role, evil: play.evil, team: play.team, icon: play.icon }} final={final} seat={play.seat} names={final?.names} />
      <GameAchievementGrid list={got} />
      {error ? (
        <div style={{ ...rounded(15, 700), color: 'var(--warningRed)', textAlign: 'center' }}>{error}</div>
      ) : !final ? (
        <div style={{ ...rounded(15, 600), opacity: 0.6, textAlign: 'center' }}>{t('正在取复盘…')}</div>
      ) : <FinalReview final={final} noRecap={t('这一局没有 AI 复盘')} />}
      </div>
    </>
  )
}

/**
 * 玩家评选 MVP：复盘里存了评选结果的（2026-12 以后的）和结算页一样画谁当选；
 * 以前的只记了我有没有当选、得了几票，就写一行
 */
function PlayMvp({ play, final }: { play: PlayRecord; final: FinalInfo | null }) {
  const mvp = final?.mvp
  if (mvp) {
    const total = mvp.counts.reduce((a, b) => a + b, 0)
    return (
      <MvpCard
        mvp={{ voted: total, total, counts: mvp.counts, winners: mvp.winners }}
        seats={mvp.counts.map((_, i) => ({ nick: final?.names?.[i] ?? '', role: final?.roles?.[i] }))}
        me={play.seat}
      />
    )
  }
  if (!play.peerMvp && !play.peerVotes) return null
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 18, flexShrink: 0,
      border: '1px solid var(--line)', background: play.peerMvp ? 'var(--ink)' : 'var(--paper)', color: play.peerMvp ? 'var(--paper)' : 'var(--ink)',
    }}>
      <Crown size={22} strokeWidth={2.4} style={{ flexShrink: 0 }} />
      <span style={{ ...rounded(17, 900), flex: 1, minWidth: 0 }}>{play.peerMvp ? t('你是本局 MVP！') : t('本局 MVP 评选')}</span>
      <span style={{ ...rounded(15, 800), flexShrink: 0, color: 'color-mix(in srgb, currentColor 80%, transparent)' }}>{t('你得了 {n} 票', { n: play.peerVotes ?? 0 })}</span>
    </div>
  )
}
