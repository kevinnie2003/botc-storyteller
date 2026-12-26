// 游戏结束：胜负、玩家评选 MVP、给说书人打分、我的表现和复盘、退出房间（2026-12-21 从 PlayerApp.tsx 拆出来）
import { useState, Suspense } from 'react'
import { ThumbsDown, ThumbsUp } from 'lucide-react'
import { ConfirmButton } from '../online/MvpCard'
import { inkOf } from '../game/teams'
import { t } from '../i18n'
import { usePlayer, voteMvp, sendAchievements, leaveRoom, rateHost } from '../net/player'
import { PLAYER_DEMO_CODE } from '../net/playerDemo'
import { MvpCard } from '../online/MvpCard'
import { showAlert } from '../ui/Alert'
import { Confetti } from '../ui/Confetti'
import { rounded } from '../ui/kit'
import { AccountLine } from './bars'
import { PerfFromFinal, PerfCard, RateScript, EndAchievements, FinalReview, PlayerRecapMaker } from './lazyParts'

/** 断网时点了没发出去：说一声。选的还留着，连上后再点一次。发出去了返回 true，按钮上写“发送中…” */
const sent = (ok: boolean) => {
  if (!ok) showAlert({ title: t('连接失败'), message: t('发送失败，请等待重新连接后再试。'), buttons: [{ label: t('好') }] })
  return ok
}
const winnerText = (w: string) => (w === 'evil' ? t('邪恶阵营胜利') : t('善良阵营胜利'))
/** 游戏结束：赢了放礼炮、显示胜利，输了显示失败；下面是复盘（时间线和 AI 复盘） */
export function EndView() {
  const ended = usePlayer((s) => s.room?.ended)
  // 按结束时坐的算：结束后换了座位的还是原来那个，结束后才坐下的没打这局，只看结果，不投票、不写输赢
  const seat = usePlayer((s) => (s.seat < 0 ? -1 : s.endSeat ?? s.seat))
  const final = usePlayer((s) => s.final)
  const code = usePlayer((s) => s.code)
  const linked = usePlayer((s) => s.accountName)
  const seats = usePlayer((s) => s.room?.seats)
  const mine = usePlayer((s) => s.mvpPick)
  // 录音转的文字：结束后中转发过来（公聊和玩家录的私聊）
  const talk = usePlayer((s) => s.talk)
  const [replay, setReplay] = useState(0)
  const characters = (final?.game as { playableCharacters?: unknown[] } | null | undefined)?.playableCharacters

  if (!ended) return null
  // 和中转记战绩用的编号一样（relay 的 recordPlays）
  const gameID = (final?.game as { gameID?: unknown } | null | undefined)?.gameID
  // 手里的复盘是不是这一局的：断线时说书人开了新的一局又结束了，没收到中间那次“没结束”，旧复盘还在，新的还在路上。
  // 这时不按旧复盘算成就发给说书人（会把上一局的成就当成这局的）
  const fresh = !ended.gameId || ended.gameId === (typeof gameID === 'string' ? gameID.slice(0, 64) : '')
  const gameId = ended.playId || (typeof gameID === 'string' && gameID ? gameID.slice(0, 64) : `${code}-${ended.version}`)
  // 结束那一刻各座位的昵称：之后有人离座、换人，还是写这一局的人（以前的中转没发，按现在坐的）
  const frozen = ended.names ?? (fresh ? final?.names : undefined)
  const names = (seats ?? []).map((s, i) => frozen?.[i] || s.name)
  const won = seat >= 0 && seat < ended.results.length ? ended.results[seat] : null
  const color = ended.winner === 'evil' ? 'var(--demon)' : 'var(--townsfolk)'

  return (
    // 整页一起往下滑：输赢、MVP、我的表现、成就，下面是时间线和 AI 复盘
    <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 8 }}>
      {won ? <Confetti replay={replay} /> : null}
      <button
        onClick={() => { if (won) setReplay((r) => r + 1) }}
        style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '18px 12px', borderRadius: 20, flexShrink: 0,
          // 2026-12-19 改版：赢了是浅浅的阵营色底、阵营色粗框和字，不再是整块饱和色
          background: won ? `color-mix(in srgb, ${inkOf(color)} 14%, var(--paper))` : 'transparent', color: won ? inkOf(color) : 'var(--ink)',
          border: won ? 'none' : '1px solid var(--line)', boxShadow: won ? `inset 0 0 0 2.5px ${inkOf(color)}` : undefined, animation: 'st-rise .4s cubic-bezier(.2,.8,.2,1)',
        }}
      >
        <span style={rounded(won === null ? 30 : 44, 900)}>{won === null ? winnerText(ended.winner) : won ? <HangingMark text={t('胜利！')} /> : t('失败')}</span>
        <span style={{ ...rounded(16, 800), color: 'color-mix(in srgb, currentColor 85%, transparent)' }}>{won === null ? t('游戏结束') : winnerText(ended.winner)}</span>
      </button>
      {/* 玩家评选 MVP：入座的人投票，公布后显示结果；和给说书人打分一起放在最上面，结束后第一眼就看到 */}
      {ended.mvp && (ended.mvp.total > 0 || ended.mvp.winners) ? (<div data-tour="mvp">
        <MvpCard
          mvp={ended.mvp}
          seats={names.map((nick, i) => ({ nick, role: final?.roles?.[i] }))}
          mine={mine}
          me={seat}
          onPick={seat >= 0 && !ended.mvp.winners ? (i) => sent(voteMvp(i)) : undefined}
        />
      </div>) : null}
      {/* 给说书人点赞、点踩（匿名）：入座的人才有 */}
      {seat >= 0 ? <RateHost /> : null}
      {/* 给剧本打星：登录了、剧本库里有这份才显示 */}
      {seat >= 0 && fresh && characters && code !== PLAYER_DEMO_CODE ? <Suspense fallback={null}><RateScript characters={characters} /></Suspense> : null}
      {seat >= 0 ? <AccountLine when="end" /> : null}
      {/* 我的表现 / 全场表现：提名、投票、怎么死的（从复盘里算，和记战绩的算法一样）；旁观的人只有全场 */}
      {seat >= 0 && final?.game ? <Suspense fallback={null}><PerfFromFinal final={final} seat={seat} names={names} /></Suspense> : null}
      {seat < 0 && final?.game ? <Suspense fallback={null}><PerfCard final={final} seat={-1} names={names} /></Suspense> : null}
      {/* 这局达成的成就：游戏结束了、这个座位登录了账号、复盘到了才算；MVP 公布了再算一遍。算好了告诉说书人（他那边做成就统计） */}
      {seat >= 0 && linked && final?.game && fresh ? <Suspense fallback={null}><EndAchievements gameId={gameId} version={ended.version * 2 + (ended.mvp?.winners ? 1 : 0)} onList={sendAchievements} /></Suspense> : null}
      {!final?.game ? (code === PLAYER_DEMO_CODE ? null :
        <div style={{ ...rounded(15, 600), opacity: 0.6, textAlign: 'center' }}>{t('正在读取复盘…')}</div>
      ) : <Suspense fallback={<div style={{ ...rounded(15, 600), opacity: 0.6, textAlign: 'center' }}>{t('正在读取复盘…')}</div>}><FinalReview final={final} talk={talk} maker={seat >= 0 ? <Suspense fallback={null}><PlayerRecapMaker final={final} /></Suspense> : undefined} /></Suspense>}
    </div>
  )
}
/** 游戏结束后右上角一个“退出房间”：以前要到账号页里点“离开座位”，不好找（2026-12-12 用户要的） */
export function ExitRoomButton() {
  const seated = usePlayer((s) => s.seat >= 0)
  return (
    <button style={{ ...rounded(15, 900), padding: '9px 14px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)', border: '1px solid var(--line)', flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => showAlert({
      title: t('退出房间？'), message: seated ? t('座位会空出来，回到首页。') : t('会回到首页。'),
      buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('退出'), role: 'destructive', action: () => leaveRoom(true) }],
    })}>{t('退出房间')}</button>
  )
}
/** 结尾的感叹号挂在外面，不占居中的宽度：“胜利！”的“胜利”和下面一行对齐（全角“！”右边还空着半个字） */
function HangingMark({ text }: { text: string }) {
  const m = /^(.*?)([！!]+)$/.exec(text)
  if (!m) return <>{text}</>
  return <span style={{ position: 'relative' }}>{m[1]}<span style={{ position: 'absolute', left: '100%' }}>{m[2]}</span></span>
}

/**
 * 游戏结束后给说书人点赞、点踩：先点一个，再点“确认”，评了就不能改（2026-12-12 用户定的）。
 * 匿名，只有几个赞、几个踩：说书人公布以后大家都看得到数量，在按钮下面写一行小字，不放大（2026-12-12 用户要的）
 */
function RateHost() {
  const pick = usePlayer((s) => s.ratePick)
  const closed = usePlayer((s) => !!s.room?.ended?.ratingClosed)
  const rating = usePlayer((s) => (s.room?.ended?.ratingClosed ? s.room.ended.rating : undefined))
  const [draft, setDraft] = useState<boolean | null>(null)
  const done = pick !== null
  const button = (up: boolean) => {
    const on = (done ? pick : draft) === up
    const Icon = up ? ThumbsUp : ThumbsDown
    return (
      <button
        aria-label={up ? t('点赞') : t('点踩')}
        disabled={closed || done}
        onClick={() => { setDraft(on ? null : up) }}
        style={{
          opacity: (closed || done) && !on ? 0.4 : 1,
          flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 14,
          background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
        }}
      >
        <Icon size={20} strokeWidth={2.4} /><span style={rounded(16, 800)}>{up ? t('赞') : t('踩')}</span>
      </button>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 18, border: '1px solid var(--line)', background: 'var(--paper)', flexShrink: 0 }}>
      <div style={rounded(18, 900)}>{t('给说书人点赞或点踩')}</div>
      {closed ? (done ? <div style={{ ...rounded(14, 700), opacity: 0.7, marginTop: -4 }}>{pick ? t('你匿名给说书人点了赞') : t('你匿名给说书人点了踩')}</div> : null)
        : done ? <div style={{ ...rounded(14, 700), opacity: 0.7, marginTop: -4 }}>{pick ? t('你匿名给说书人点了赞') : t('你匿名给说书人点了踩')}</div>
        : <div style={{ ...rounded(14, 700), opacity: 0.65, marginTop: -4 }}>{t('匿名的，确认后不能再改')}</div>}
      <div style={{ display: 'flex', gap: 10 }}>{button(true)}{button(false)}</div>
      {!closed && !done ? (
        <ConfirmButton disabled={draft === null} onClick={() => (draft !== null ? sent(rateHost(draft)) : false)}>
          {draft === null ? t('先选赞或踩') : draft ? t('确认点赞') : t('确认点踩')}
        </ConfirmButton>
      ) : null}
      {rating ? <div style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{rating.up + rating.down ? t('说书人这局得到 {up} 个赞、{down} 个踩', { up: rating.up, down: rating.down }) : t('没有人评价')}</div> : null}
    </div>
  )
}
