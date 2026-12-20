// 站长后台（2026-12-20 用户要的）：“我的”里只有站长看得到。
// 房间：24 小时内开着的房间，说书人走了忘了点结束的，按他同步上来的存档替他结束；结束了的能补 AI 复盘。
// 对局：全站说书人同步上来的局和只记在玩家战绩里的局，点开看记录和复盘，用站长自己的 AI Key 补复盘。
// 数据：用户数、账号列表。反馈：剧本库里大家写的反馈，处理完删掉。
// 删一局、按备份恢复、改座位重算这些改不回来的不放这里，照旧用管理口令（relay/src/admin.ts）
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import type { FinalInfo, RoomInfo, Winner } from '../net/protocol'
import type { GameSaveData } from '../game/types'
import { makeLog } from '../game/log'
import { phaseText } from '../game/phase'
import { resultsOf, rolesOf } from '../game/seatRoles'
import { teamInk } from '../game/teams'
import {
  ownerFeedback, ownerFinal, ownerGame, ownerGames, ownerPlay, ownerRecap, ownerRooms, ownerStats, ownerUsers, removeFeedback,
  type Feedback, type OwnerHosted, type OwnerPlay, type OwnerRoom, type OwnerStats,
} from '../net/owner'
import { scriptLink } from '../net/library'
import { listTimeText } from '../online/gameTime'
import { SetSegments } from '../settings/SettingsKit'
import { showAlert } from '../ui/Alert'
import { HomeCard } from '../ui/HomeKit'
import { rounded } from '../ui/kit'
import { Page } from '../ui/Page'
import { PlainTextArea } from '../ui/PlainTextArea'
import { SFIcon } from '../ui/SFIcon'
import { showToast } from '../ui/Toasts'
import { t } from '../i18n'

const ReviewView = lazy(() => import('../ai/ReviewView').then((m) => ({ default: m.ReviewView })))
const FinalReview = lazy(() => import('../ai/FinalReview').then((m) => ({ default: m.FinalReview })))
const HostEndSummary = lazy(() => import('../online/HostEndSummary').then((m) => ({ default: m.HostEndSummary })))

type Tab = 'rooms' | 'games' | 'stats' | 'feedback'
const muted: React.CSSProperties = { ...rounded(13.5, 600), color: 'var(--muted)', lineHeight: 1.5 }
const pill: React.CSSProperties = { ...rounded(14, 800), height: 34, padding: '0 13px', borderRadius: 999, background: 'var(--panel2)', color: 'var(--ink)', flexShrink: 0 }
const dark: React.CSSProperties = { ...pill, background: 'var(--ink)', color: 'var(--paper)' }
const fail = (title: string) => (e: Error) => showAlert({ title, message: e.message, buttons: [{ label: t('好') }] })
const winText = (w?: string) => (w === 'evil' ? t('邪恶阵营胜利') : w === 'good' ? t('善良阵营胜利') : t('没有结束'))
const winColor = (w?: string) => (w === 'evil' ? teamInk('minion') : w === 'good' ? teamInk('townsfolk') : 'var(--muted)')
const dateText = (ms: number) => new Date(ms).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

/** 用说书人同步上来的存档替他结束：和他自己点“结束游戏”一样，记一条结束记录，按真实身份算输赢 */
function finalFrom(save: GameSaveData, winner: Winner): FinalInfo {
  const log = makeLog({
    message: t('游戏结束：{winner}', { winner: winText(winner) }), messager: 21, type: 3, characterName: t('说书人'), source: 'end',
    playerCharacters: [t('说书人')], playerTeams: [5],
  })
  const game: GameSaveData = { ...save, winner, endedAt: log.timestamp, allLogs: [...save.allLogs, log] }
  const roles = rolesOf(save)
  return { winner, results: resultsOf(roles, winner), game, recap: null, roles, endId: log.id }
}

interface Open { uid: string; gameId: string; game: GameSaveData; recap: unknown; room: RoomInfo | null }

export function OwnerPage({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('rooms')
  const [open, setOpen] = useState<Open | null>(null)
  const [play, setPlay] = useState<{ title: string; final: FinalInfo } | null>(null)
  const [stamp, setStamp] = useState(0)
  const reload = () => setStamp((n) => n + 1)

  const openGame = (uid: string, gameId: string) => {
    ownerGame(uid, gameId).then((g) => setOpen({ uid, gameId, game: g.game, recap: g.recap, room: g.room })).catch(fail(t('打不开这一局')))
  }
  /** 生成好的 AI 复盘传上去：结束了的局才传（没结束的只是看看） */
  const upload = (o: Open) => (recap: unknown) => {
    if (o.game.winner !== 'good' && o.game.winner !== 'evil') return
    ownerRecap(o.uid, o.gameId, recap).then((r) => showToast({
      id: 'owner-recap', group: 'owner', title: t('AI 复盘已传上去'),
      message: r.room ? t('房间 {code} 里的玩家都收到了，战绩里也记上了。', { code: r.room }) : t('存进了说书人的账号和 {n} 个玩家的战绩。', { n: r.plays ?? 0 }),
    })).catch(fail(t('AI 复盘没有传上去')))
  }

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
        <button onClick={onBack} style={{ ...rounded(16, 900), display: 'flex', alignItems: 'center', gap: 4, height: 38, padding: '0 14px 0 10px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)', flexShrink: 0 }}>
          <SFIcon name="chevron.left" size={16} weight="bold" />{t('返回')}
        </button>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('站长后台')}</div>
      </div>
      <SetSegments full options={[['rooms', t('房间')], ['games', t('对局')], ['stats', t('数据')], ['feedback', t('反馈')]]} value={tab} onChange={setTab} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 30 }}>
        {tab === 'rooms' ? <Rooms key={stamp} onOpen={openGame} onEnded={(o) => { reload(); setOpen(o) }} /> : null}
        {tab === 'games' ? <Games onOpen={openGame} onPlay={(p) => ownerPlay(p.gameId, p.people[0].uid).then((final) => setPlay({ title: p.playName || t('无名剧本'), final })).catch(fail(t('打不开这一局')))} /> : null}
        {tab === 'stats' ? <Stats /> : null}
        {tab === 'feedback' ? <FeedbackList /> : null}
      </div>
      {open ? (
        <Suspense fallback={null}>
          <ReviewView
            open onClose={() => setOpen(null)} gameID={open.gameId} source={{ game: open.game, recap: open.recap }} onRecap={upload(open)}
            // 结束了的局：和说书人一样的结算页，能替他存图分享
            summary={open.game.winner ? (g) => <Suspense fallback={null}><HostEndSummary game={g} owner={{ room: open.room }} /></Suspense> : undefined}
          />
        </Suspense>
      ) : null}
      {play ? (
        <Page title={play.title} onClose={() => setPlay(null)} zIndex={60}>
          <Suspense fallback={null}><FinalReview final={play.final} noRecap={t('这一局没有 AI 复盘。说书人没有登录，存档不在中转上，补不了。')} /></Suspense>
        </Page>
      ) : null}
    </>
  )
}

function Loading({ error }: { error: string }) {
  return <div style={{ ...muted, textAlign: 'center', padding: 40 }}>{error || t('正在读取…')}</div>
}

/** 24 小时内开着房间的说书人 */
function Rooms({ onOpen, onEnded }: { onOpen: (uid: string, gameId: string) => void; onEnded: (o: Open) => void }) {
  const [rooms, setRooms] = useState<OwnerRoom[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { ownerRooms().then(setRooms, (e: Error) => setError(e.message)) }, [])
  const end = async (r: OwnerRoom) => {
    let g: { savedAt: number; game: GameSaveData }
    try { g = await ownerGame(r.uid, r.gameId) } catch (e) { fail(t('读不到他的存档'))(e as Error); return }
    const send = (winner: Winner) => {
      const final = finalFrom(g.game, winner)
      ownerFinal(r.uid, r.gameId, final).then(() => {
        showToast({ id: 'owner-final', group: 'owner', title: t('已替 {name} 结束这一局', { name: r.host }), message: t('玩家进了结算，战绩也记上了。可以接着补 AI 复盘。') })
        // 刚结束：房间里的 MVP、赞踩还没有，结算页先按存档画；之后再从“对局”点开就是房间里的
        onEnded({ uid: r.uid, gameId: r.gameId, game: final.game as GameSaveData, recap: null, room: null })
      }).catch(fail(t('没有结束成')))
    }
    // 他的设备上已经点了结束、只是没送到：直接按存档里的胜利方补上
    const had = g.game.winner === 'good' || g.game.winner === 'evil' ? g.game.winner : null
    showAlert({
      title: t('替 {name} 结束这一局？', { name: r.host }),
      message: had
        ? t('他的存档里已经结束了（{winner}），只是结果没送到。按这个补上结算。', { winner: winText(had) })
        : t('按他 {time} 同步上来的存档结算，之后在魔典上的操作不算。所有玩家会进结算页、记战绩，不能撤销。', { time: listTimeText(g.savedAt) }),
      sheet: !had,
      buttons: had
        ? [{ label: t('取消'), role: 'cancel' }, { label: t('补上结算'), action: () => send(had) }]
        : [{ label: t('善良阵营胜利'), action: () => send('good') }, { label: t('邪恶阵营胜利'), action: () => send('evil') }, { label: t('取消'), role: 'cancel' }],
    })
  }
  if (!rooms) return <Loading error={error} />
  if (!rooms.length) return <HomeCard style={{ ...muted, padding: 22, textAlign: 'center' }}>{t('24 小时内没有登录了的说书人开着房间。')}</HomeCard>
  return (<>
    <div style={{ ...muted, padding: '0 4px' }}>{t('说书人走了忘了点结束，可以替他结束；结束了的局可以用你自己的 AI Key 补复盘。只列登录了账号的说书人。')}</div>
    {rooms.map((r) => (
      <HomeCard key={`${r.code}-${r.uid}`} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span style={{ ...rounded(16, 900), flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('{name} 的房间 {code}', { name: r.host, code: r.code })}</span>
          <span style={{ ...rounded(12.5, 800), color: r.ended ? winColor(r.ended.winner) : r.online ? 'var(--ai-green)' : 'var(--muted)', flexShrink: 0 }}>
            {r.ended ? winText(r.ended.winner) : r.online ? t('说书人在线') : t('说书人不在线')}
          </span>
        </div>
        <div style={muted}>{[r.phase ? phaseText(r.phase) : '', t('最后一次动静：{time}', { time: listTimeText(r.updatedAt) })].filter(Boolean).join(' · ')}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', ...rounded(13.5, 600), lineHeight: 1.5 }}>
          {r.seats.map((s, i) => (
            <span key={i} style={{ whiteSpace: 'nowrap', color: s.length ? 'var(--ink)' : 'var(--muted)' }}>
              <span style={{ color: 'var(--muted)', marginRight: 4 }}>{i + 1}</span>{s.map((p) => p.name).join('、') || t('空')}
            </span>
          ))}
        </div>
        {r.leavers.length ? <div style={muted}>{t('中途离开：{names}', { names: r.leavers.map((l) => `${l.seat + 1}. ${l.name}`).join('、') })}</div> : null}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 2 }}>
          <button style={pill} onClick={() => onOpen(r.uid, r.gameId)}>{r.ended ? t('看记录和复盘') : t('看记录')}</button>
          {r.ended ? null : <button style={dark} onClick={() => { void end(r) }}>{t('替他结束')}</button>}
        </div>
      </HomeCard>
    ))}
  </>)
}

/** 全站对局：说书人同步上来的，和只记在玩家战绩里的 */
function Games({ onOpen, onPlay }: { onOpen: (uid: string, gameId: string) => void; onPlay: (p: OwnerPlay) => void }) {
  const [data, setData] = useState<{ hosted: OwnerHosted[]; plays: OwnerPlay[] } | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [which, setWhich] = useState<'hosted' | 'plays'>('hosted')
  useEffect(() => { ownerGames().then(setData, (e: Error) => setError(e.message)) }, [])
  const word = q.trim().toLowerCase()
  const hosted = useMemo(() => (data?.hosted ?? []).filter((g) => !word || `${g.playName} ${g.host}`.toLowerCase().includes(word)), [data, word])
  const plays = useMemo(() => (data?.plays ?? []).filter((p) => !word || `${p.playName} ${p.people.map((x) => x.name).join(' ')}`.toLowerCase().includes(word)), [data, word])
  if (!data) return <Loading error={error} />
  const row = (key: string, title: string, sub: string, winner: string | undefined, onClick: () => void, first: boolean) => (
    <button key={key} onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', textAlign: 'left', color: 'var(--ink)', boxShadow: first ? undefined : 'inset 0 1px 0 var(--line)' }}>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ ...rounded(15, 800), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        <span style={{ ...rounded(12.5, 600), color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</span>
      </span>
      <span style={{ ...rounded(12.5, 800), color: winColor(winner), flexShrink: 0 }}>{winner === 'evil' ? t('邪恶胜') : winner === 'good' ? t('善良胜') : t('没结束')}</span>
      <SFIcon name="chevron.right" size={14} color="var(--muted)" />
    </button>
  )
  return (<>
    <div style={{ background: 'var(--paper)', borderRadius: 14, padding: '9px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
      <SFIcon name="magnifyingglass" size={16} color="var(--muted)" />
      <PlainTextArea singleLine value={q} onChange={setQ} placeholder={t('搜剧本名、说书人、玩家')} style={{ flex: 1, ...rounded(15, 600) }} />
    </div>
    <SetSegments full options={[['hosted', t('说书人同步的 {n}', { n: hosted.length })], ['plays', t('只有玩家战绩 {n}', { n: plays.length })]]} value={which} onChange={setWhich} />
    <div style={{ ...muted, padding: '0 4px' }}>
      {which === 'hosted' ? t('说书人登录了账号、存档同步到中转的局：能看完整记录，结束了的能补 AI 复盘。') : t('说书人没登录、只记在玩家战绩里的局：只有精简的记录。')}
    </div>
    <div style={{ background: 'var(--paper)', borderRadius: 16, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {which === 'hosted'
        ? (hosted.length ? hosted.map((g, i) => row(`${g.uid}-${g.id}`, g.playName || t('无名剧本'), [g.host, dateText(g.savedAt), t('{n} 人', { n: g.players })].join(' · '), g.winner, () => onOpen(g.uid, g.id), i === 0)) : <div style={{ ...muted, padding: 20, textAlign: 'center' }}>{t('没有找到。')}</div>)
        : (plays.length ? plays.map((p, i) => row(p.gameId, p.playName || t('无名剧本'), [dateText(p.endedAt), p.people.map((x) => `${x.seat + 1}. ${x.name}`).join('、')].join(' · '), p.winner, () => onPlay(p), i === 0)) : <div style={{ ...muted, padding: 20, textAlign: 'center' }}>{t('没有找到。')}</div>)}
    </div>
  </>)
}

function Stats() {
  const [stats, setStats] = useState<OwnerStats | null>(null)
  const [users, setUsers] = useState<{ id: string; name: string }[] | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => { ownerStats().then(setStats, (e: Error) => setError(e.message)) }, [])
  if (!stats) return <Loading error={error} />
  const cell = (n: number, label: string) => (
    <HomeCard style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '14px 16px' }}>
      <span style={rounded(26, 900)}>{n}</span><span style={muted}>{label}</span>
    </HomeCard>
  )
  const word = q.trim().toLowerCase()
  return (<>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
      {cell(stats.users, t('账号'))}{cell(stats.newUsers7d, t('最近 7 天新注册'))}
      {cell(stats.activeSessions7d, t('最近 7 天登录过'))}{cell(stats.plays, t('记过的局'))}
      {cell(stats.hosting, t('24 小时内开着房间'))}
    </div>
    <div style={{ ...muted, padding: '0 4px', color: stats.backupUsage?.blocked ? 'var(--warningRed)' : 'var(--muted)' }}>
      {!stats.backup ? t('没有设置备份。') : stats.backupUsage?.blocked ? t('备份停了：{reason}', { reason: stats.backupUsage.blocked }) : t('每天自动备份正常。')}
    </div>
    {users ? (<>
      <div style={{ background: 'var(--paper)', borderRadius: 14, padding: '9px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
        <SFIcon name="magnifyingglass" size={16} color="var(--muted)" />
        <PlainTextArea singleLine value={q} onChange={setQ} placeholder={t('搜名字')} style={{ flex: 1, ...rounded(15, 600) }} />
      </div>
      <div style={{ background: 'var(--paper)', borderRadius: 16, padding: '4px 14px' }}>
        {users.filter((u) => !word || u.name.toLowerCase().includes(word)).slice(0, 200).map((u, i) => (
          <div key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderTop: i ? '1px solid var(--line)' : undefined }}>
            <span style={{ ...rounded(14.5, 800), flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name}</span>
            <span className="selectable-text" style={{ ...rounded(12, 600), color: 'var(--muted)', fontFamily: 'ui-monospace, monospace' }}>{u.id}</span>
          </div>
        ))}
      </div>
    </>) : <button style={{ ...pill, alignSelf: 'flex-start' }} onClick={() => ownerUsers().then(setUsers).catch(fail(t('读不到账号列表')))}>{t('看全部账号')}</button>}
  </>)
}

const KIND: Record<string, string> = { remove: t('作者想下架'), credit: t('作者写错了'), content: t('角色或能力有错'), other: t('其他问题') }

function FeedbackList() {
  const [list, setList] = useState<Feedback[] | null>(null)
  const [error, setError] = useState('')
  const load = () => ownerFeedback().then(setList, (e: Error) => setError(e.message))
  useEffect(() => { void load() }, [])
  if (!list) return <Loading error={error} />
  if (!list.length) return <HomeCard style={{ ...muted, padding: 22, textAlign: 'center' }}>{t('没有待处理的反馈。')}</HomeCard>
  const done = (f: Feedback) => showAlert({
    title: t('删掉这条反馈？'), message: t('处理完了再删。剧本要下架、改署名，照旧用命令行。'),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('删除'), role: 'destructive', action: () => { removeFeedback(f.n).then(() => { void load() }).catch(fail(t('没有删除'))) } }],
  })
  return (<>
    {[...list].reverse().map((f) => (
      <HomeCard key={f.n} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span style={{ ...rounded(15.5, 900), flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name || t('无名剧本')}</span>
          <span style={{ ...rounded(12, 800), padding: '3px 8px', borderRadius: 8, background: 'var(--panel2)', flexShrink: 0 }}>{KIND[f.kind] ?? f.kind}</span>
        </div>
        <div style={muted}>{[f.author, listTimeText(f.at)].filter(Boolean).join(' · ')}</div>
        {f.text ? <div className="selectable-text" style={{ ...rounded(15, 500), lineHeight: 1.55, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{f.text}</div> : null}
        {f.contact ? <div className="selectable-text" style={{ ...rounded(13.5, 700), overflowWrap: 'anywhere' }}>{t('联系方式：{contact}', { contact: f.contact })}</div> : null}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button style={pill} onClick={() => { location.href = scriptLink(f.id) }}>{t('看剧本')}</button>
          <button style={pill} onClick={() => done(f)}>{t('处理完了')}</button>
        </div>
      </HomeCard>
    ))}
  </>)
}
