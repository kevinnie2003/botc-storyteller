// 玩家评选 MVP 的卡片（和 AI 复盘的 MVP 分开）：玩家结算页上投票，说书人在复盘页、联机面板里看进度、公布。
// 只管画，不连中转（玩家页和说书人页都用）。规则见 net/protocol.ts 的 MvpInfo
import { useEffect, useState } from 'react'
import { Crown } from 'lucide-react'
import type { MvpInfo, SeatRole } from '../net/protocol'
import { CachedImage } from '../ui/CachedImage'
import { rounded, STChoice } from '../ui/kit'
import { isEnglish, t } from '../i18n'

const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
const card: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 12, padding: 14, minWidth: 0, flexShrink: 0,
  background: 'var(--paper)', borderRadius: 18, border: '1px solid var(--line)',
}

export interface MvpSeat {
  /** 昵称（没有就只写几号） */
  nick: string
  role?: SeatRole
}

const seatName = (i: number, s?: MvpSeat) => (s?.nick ? t('{n}号 {name}', { n: i + 1, name: s.nick }) : t('{n}号', { n: i + 1 }))

/**
 * mine：我投了谁；onPick 有就能投（入座的玩家，公布前）：先点一个人，再点“确认”才投出去，投了就不能改（2026-12-12 用户定的）；
 * onReveal 有就显示“公布结果”（说书人）。me：我的座位，当选了写“你是本局 MVP”
 */
export function MvpCard({ mvp, seats, mine = null, me = -1, onPick, onReveal }: {
  mvp: MvpInfo
  seats: MvpSeat[]
  mine?: number | null
  me?: number
  /** 返回 true 是发出去了，等中转回音 */
  onPick?: (seat: number) => boolean | void
  onReveal?: () => void
}) {
  const revealed = !!mvp.winners
  const [draft, setDraft] = useState<number | null>(null)
  const voting = !!onPick && mine === null
  return (
    <div style={{ ...card, animation: 'st-rise .4s cubic-bezier(.2,.8,.2,1)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Crown size={22} strokeWidth={2.4} style={{ flexShrink: 0 }} />
        <div style={{ ...rounded(18, 900), flex: 1, minWidth: 0 }}>{revealed ? t('本局 MVP') : t('评选本局 MVP')}</div>
        {!revealed ? <div style={{ ...rounded(14, 800), color: dim(60), flexShrink: 0 }}>{t('已投 {voted}/{total}', { voted: mvp.voted, total: mvp.total })}</div> : null}
      </div>
      {revealed ? <Result mvp={mvp} seats={seats} me={me} /> : (
        <>
          {onPick ? null : <div style={{ ...rounded(13), color: dim(60), lineHeight: 1.45 }}>{t('玩家在手机上投票，都投完，或者结束 1 小时后自动公布，也可以提前公布。')}</div>}
          {voting ? (
            <>
              <div style={{ ...rounded(14, 700), color: dim(65), marginTop: -4 }}>{t('选一名玩家，确认后不能再改，可以投自己')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 }}>
                {seats.map((s, i) => <SeatChip key={i} i={i} s={s} selected={draft === i} onClick={() => setDraft(draft === i ? null : i)} />)}
              </div>
              <ConfirmButton disabled={draft === null} onClick={() => (draft !== null ? onPick(draft) : false)}>
                {draft === null ? t('先选一名玩家') : t('确认投给 {seat}', { seat: seatName(draft, seats[draft]) })}
              </ConfirmButton>
            </>
          ) : null}
          {onPick && mine !== null ? <div style={{ ...rounded(16, 800) }}>{t('你投给了 {seat}，都投完、说书人公布，或者结束 1 小时后公布', { seat: seatName(mine, seats[mine]) })}</div> : null}
          {onReveal ? (
            <div style={{ display: 'flex' }}>
              <STChoice selected onClick={onReveal}><span style={rounded(16, 800)}>{t('公布结果')}</span></STChoice>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

/**
 * 大的“确认”按钮：MVP 投票、给说书人打分都用。onClick 返回 true（发出去了）时写“发送中…”，中转回了这个按钮就不显示了；
 * 6 秒还没回（网卡住，页面以为连着）变回原样，可以再点一次，重复的中转不会算两次
 */
export function ConfirmButton({ disabled, onClick, children }: { disabled?: boolean; onClick: () => boolean | void; children: React.ReactNode }) {
  const [sending, setSending] = useState(false)
  useEffect(() => {
    if (!sending) return
    const timer = window.setTimeout(() => setSending(false), 6000)
    return () => window.clearTimeout(timer)
  }, [sending])
  return (
    <button disabled={disabled || sending} onClick={() => { if (onClick() === true) setSending(true) }} style={{
      ...rounded(17, 900), width: '100%', minHeight: 50, padding: '10px 14px', borderRadius: 14, border: '1px solid var(--line)',
      background: disabled || sending ? 'var(--panel2)' : 'var(--ink)', color: disabled || sending ? dim(sending ? 70 : 45) : 'var(--paper)',
      borderColor: disabled || sending ? dim(30) : 'var(--ink)',
    }}>{sending ? t('发送中…') : children}</button>
  )
}

function SeatChip({ i, s, selected, onClick }: { i: number; s: MvpSeat; selected: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{
      display: 'flex', alignItems: 'center', gap: 8, padding: '7px 9px', borderRadius: 14, minWidth: 0, textAlign: 'left',
      background: selected ? 'var(--ink)' : 'var(--panel2)', color: selected ? 'var(--paper)' : 'var(--ink)',
    }}>
      <span style={{ ...rounded(16, 900), width: 22, textAlign: 'center', flexShrink: 0 }}>{i + 1}</span>
      {s.role?.icon ? <CachedImage url={s.role.icon} size={28} /> : null}
      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.2 }}>
        <span style={{ ...rounded(15, 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.nick || t('{n}号', { n: i + 1 })}</span>
        {s.role?.name ? <span style={{ ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 65%, transparent)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.role.name}</span> : null}
      </span>
    </button>
  )
}

function Result({ mvp, seats, me }: { mvp: MvpInfo; seats: MvpSeat[]; me: number }) {
  const winners = mvp.winners ?? []
  const counts = mvp.counts ?? []
  if (!winners.length) return <div style={{ ...rounded(15), color: dim(60) }}>{t('没有人投票')}</div>
  const others = counts.map((c, i) => ({ c, i })).filter(({ c, i }) => c > 0 && !winners.includes(i)).sort((a, b) => b.c - a.c)
  return (
    <>
      {winners.map((i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          {seats[i]?.role?.icon ? <CachedImage url={seats[i].role!.icon!} size={52} /> : null}
          <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
            <div style={{ ...rounded(21, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{seatName(i, seats[i])}</div>
            <div style={{ ...rounded(14, 700), color: dim(60) }}>
              {[seats[i]?.role?.name, t('{n} 票', { n: counts[i] ?? 0 }), winners.length > 1 ? t('并列') : ''].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>
      ))}
      {winners.includes(me) ? <div style={{ ...rounded(16, 900) }}>{t('你是本局 MVP！')}</div> : null}
      {others.length ? (
        <div style={{ ...rounded(13, 700), color: dim(60), lineHeight: 1.5 }}>
          {others.map(({ c, i }) => t('{seat} {n} 票', { seat: seatName(i, seats[i]), n: c })).join(isEnglish ? ', ' : '，')}
        </div>
      ) : null}
    </>
  )
}
