// 好友：账号页里的“好友”一节（谁在哪个房间、能直接进去）和点开好友看他的战绩。
// 一起玩过一局的人（说书人和登录了的玩家）自动互相加上；也能把自己的好友链接发给别人（me/?friend=<随机码>，见 friendLink.ts）
import { useEffect, useState } from 'react'
import { DoorOpen, EyeOff, UserPlus } from 'lucide-react'
import type { FriendInfo, FriendRequest, FriendStats } from '../net/protocol'
import { answerFriendRequest, fetchFriendRequests, fetchFriends, fetchFriendStats, friendLink, inviteFriend, refreshAccount, removeFriend, setPrivateStats, useAccount } from '../net/account'
import { showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { LoadState } from '../ui/LoadState'
import { Section, StatsBody } from './StatsView'
import { Avatar } from './avatars'
import type { Achievement } from './achievements'
import { t } from '../i18n'

const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
const card: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 12, padding: 14, minWidth: 0,
  background: 'var(--paper)', borderRadius: 18, border: '1px solid var(--line)',
}
const pill: React.CSSProperties = {
  ...rounded(13, 800), display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 11px', borderRadius: 999,
  border: `2px solid ${dim(35)}`, color: dim(65), flexShrink: 0,
}
const joinPill: React.CSSProperties = {
  ...rounded(14, 900), padding: '6px 12px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)', flexShrink: 0,
}

const roomLine = (f: FriendInfo) => (f.room ? (f.room.role === 'host' ? t('在房间 {code} 当说书人', { code: f.room.code }) : t('在房间 {code} 里', { code: f.room.code })) : '')

/** 发好友链接：能分享就分享，不能就复制。只给链接，不带文字：带了文字就成了一段文字，iPhone 的分享面板里微信不收 */
async function shareLink() {
  // 本机记着的是以前登录时的，没有随机码：先取一次
  if (!useAccount.getState().user?.friendCode) await refreshAccount()
  const code = useAccount.getState().user?.friendCode
  if (!code) { showAlert({ title: t('网络连接失败'), buttons: [{ label: t('好') }] }); return }
  const url = friendLink(code)
  if (navigator.share) {
    void navigator.share({ url }).catch(() => { /* 取消了 */ })
    return
  }
  void navigator.clipboard?.writeText(url)
    .then(() => showAlert({ title: t('好友链接已复制'), message: t('发给对方，对方打开就能加你。'), buttons: [{ label: t('好') }] }))
    .catch(() => showAlert({ title: t('你的好友链接'), message: url, buttons: [{ label: t('好') }] }))
}

/**
 * “邀请”按钮：推送到好友开着通知的手机上，点开就进我现在在的房间。推到了写“已邀请”；
 * 他没开通知（或者没在玩家页登录过）就提示把房间号直接发给他
 */
function InviteButton({ friend, code }: { friend: FriendInfo; code: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')
  const go = () => {
    setState('busy')
    inviteFriend(friend.id)
      .then(({ sent }) => {
        setState('sent')
        if (!sent) showAlert({ title: t('{name} 收不到邀请通知', { name: friend.name }), message: t('他要登录并打开通知才收得到邀请。可以把房间号 {code} 直接发给他。', { code }), buttons: [{ label: t('好') }] })
      })
      .catch((e: Error) => { setState('idle'); showAlert({ title: t('邀请失败'), message: e.message, buttons: [{ label: t('好') }] }) })
  }
  return state === 'sent'
    ? <span style={{ ...rounded(13, 800), color: dim(55), flexShrink: 0 }}>{t('已邀请')}</span>
    : <button disabled={state === 'busy'} style={{ ...joinPill, opacity: state === 'busy' ? 0.5 : 1 }} onClick={go}>{t('邀请')}</button>
}

/** 一个好友一行：头像、名字、下面一行小字；右边放按钮 */
function FriendRow({ f, first, sub, onOpen, right }: { f: FriendInfo; first: boolean; sub: React.ReactNode; onOpen?: () => void; right: React.ReactNode }) {
  const body = (
    <>
      <Avatar avatar={f.avatar} name={f.name} />
      <span style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
        <span style={{ ...rounded(16, 900), display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</span>
        <span style={{ ...rounded(12, 600), display: 'block', color: f.room ? 'var(--ink)' : dim(55), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</span>
      </span>
    </>
  )
  const inner: React.CSSProperties = { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, color: 'var(--ink)', textAlign: 'left' }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: first ? 'none' : `1.5px solid ${dim(14)}` }}>
      {onOpen ? <button onClick={onOpen} style={inner}>{body}</button> : <span style={inner}>{body}</span>}
      {right}
    </div>
  )
}

/**
 * 三叉戟联机面板里的“邀请好友”：列出好友，不在房间里的能邀请进这个房间（code）。
 * 已经在这个房间里的写着，在别的房间里的写他在哪
 */
export function InviteFriends({ code }: { code: string }) {
  const [list, setList] = useState<FriendInfo[] | null>(null)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let alive = true
    let loaded = false
    // 后来再取失败了就留着上次的列表，不换成错误
    const load = () => fetchFriends().then((l) => { if (alive) { loaded = true; setList(l); setError('') } }).catch((e: Error) => { if (alive && !loaded) setError(e.message) })
    void load()
    // 邀请的好友进来了要变成“已经在这个房间里”：前台时每 20 秒再看一次，切回来也看一次
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 20_000)
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [tries])
  const here = (f: FriendInfo) => f.room?.code === code
  // 能邀请的（不在任何房间里）排前面，再按名字
  const rank = (f: FriendInfo) => (here(f) ? 2 : f.room ? 1 : 0)
  const sorted = list ? [...list].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)) : []
  return (
    <div style={{ ...card, gap: 0, padding: sorted.length ? '4px 14px' : 14 }}>
      {!list ? <LoadState compact error={error} onRetry={() => { setError(''); setTries((n) => n + 1) }} />
        : !sorted.length ? <div style={{ ...rounded(14), color: dim(60), lineHeight: 1.5 }}>{t('还没有好友。一起玩完一局、都登录了的人会自动成为好友。')}</div>
          : sorted.map((f, i) => (
              <FriendRow key={f.id} f={f} first={!i}
                sub={here(f) ? t('已经在这个房间里') : f.room ? roomLine(f) : undefined}
                right={here(f) || f.room ? null : <InviteButton friend={f} code={code} />} />
            ))}
    </div>
  )
}

/** 好友申请（以前别人在社区里点我的名字发的，社区删了，没处理的还能同意）：同意就两边加上，忽略了不再提醒 */
function FriendRequests() {
  const [list, setList] = useState<FriendRequest[]>([])
  const [busy, setBusy] = useState('')
  useEffect(() => {
    let alive = true
    const load = () => fetchFriendRequests().then((l) => { if (alive) setList(l) }).catch(() => { /* 取不到就不显示 */ })
    void load()
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible) }
  }, [])
  if (!list.length) return null
  const answer = (r: FriendRequest, accept: boolean) => {
    setBusy(r.id)
    answerFriendRequest(r.id, accept)
      .then(() => { setList((l) => l.filter((x) => x.id !== r.id)); if (accept) window.dispatchEvent(new Event('friends-changed')) })
      .catch((e: Error) => showAlert({ title: t('处理失败'), message: e.message, buttons: [{ label: t('好') }] }))
      .finally(() => setBusy(''))
  }
  return (
    <div style={{ ...card, gap: 0, padding: '4px 14px' }}>
      {list.map((r, i) => (
        <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: i ? `1.5px solid ${dim(14)}` : 'none', opacity: busy === r.id ? 0.5 : 1 }}>
          <Avatar avatar={r.avatar} name={r.name} />
          <span style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
            <span style={{ ...rounded(16, 900), display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span>
            <span style={{ ...rounded(12, 600), display: 'block', color: dim(55) }}>{t('想加你为好友')}</span>
          </span>
          <button disabled={!!busy} onClick={() => answer(r, false)} style={{ ...rounded(14, 800), padding: '6px 10px', color: dim(60), flexShrink: 0 }}>{t('忽略')}</button>
          <button disabled={!!busy} onClick={() => answer(r, true)} style={joinPill}>{t('同意')}</button>
        </div>
      ))}
    </div>
  )
}

/** 账号页里的好友一节。onOpen：点开一个好友；onJoin：进他在的房间；inviteCode：我现在在的房间（玩家页），不在房间里的好友能邀请进来 */
export function FriendsSection({ onOpen, onJoin, inviteCode }: { onOpen: (f: FriendInfo) => void; onJoin: (code: string) => void; inviteCode?: string }) {
  const [list, setList] = useState<FriendInfo[] | null>(null)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let alive = true
    // 每分钟再取一次的失败了，照旧显示上次的列表
    const load = () => fetchFriends().then((l) => { if (alive) { setList(l); setError('') } }).catch((e: Error) => { if (alive) setError(e.message) })
    void load()
    window.addEventListener('friends-changed', load)
    // 好友进出房间：开着账号页时过一会儿再看一次
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 60_000)
    return () => { alive = false; window.removeEventListener('friends-changed', load); window.clearInterval(timer) }
  }, [tries])
  // 在房间里的排前面，再按名字
  const sorted = list ? [...list].sort((a, b) => Number(!!b.room) - Number(!!a.room) || a.name.localeCompare(b.name)) : []
  // 默认只列前几个（在房间里的排在前面），免得好友多了把下面的战绩挤到很远；点“全部好友”展开
  const [all, setAll] = useState(false)
  const FEW = 3
  const shown = all ? sorted : sorted.slice(0, FEW)
  const more = sorted.length - FEW
  const add = <button style={pill} onClick={() => void shareLink()}><UserPlus size={14} strokeWidth={2.4} />{t('加好友')}</button>
  return (
    <Section title={list?.length ? t('好友 {n}', { n: list.length }) : t('好友')} action={add}>
      <FriendRequests />
      <div style={{ ...card, gap: 0, padding: sorted.length ? '4px 14px' : 14 }}>
        {!list ? <LoadState compact error={error} onRetry={() => { setError(''); setTries((n) => n + 1) }} />
          : !sorted.length ? (
              <div style={{ ...rounded(14), color: dim(60), lineHeight: 1.5 }}>
                {t('一起玩完一局、都登录了的人会自动成为好友。也可以点“加好友”把好友链接发给别人。')}
              </div>
            ) : shown.map((f, i) => (
              <FriendRow key={f.id} f={f} first={!i} onOpen={() => onOpen(f)}
                sub={f.room ? roomLine(f) : f.privateStats ? t('没有公开战绩') : t('看战绩')}
                right={f.room?.code === inviteCode ? null
                  : f.room ? <button style={joinPill} onClick={() => onJoin(f.room!.code)}>{t('进房间')}</button>
                    : inviteCode ? <InviteButton friend={f} code={inviteCode} />
                      : <SFIcon name="chevron.right" size={16} weight="bold" style={{ color: dim(45), flexShrink: 0 }} />} />
            ))}
        {more > 0 ? (
          <button onClick={() => setAll(!all)} style={{
            ...rounded(14, 800), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, padding: '10px 0',
            borderTop: `1.5px solid ${dim(14)}`, color: dim(70),
          }}>
            {all ? t('收起') : t('全部好友（还有 {n} 位）', { n: more })}
            <SFIcon name={all ? 'chevron.up' : 'chevron.down'} size={13} weight="bold" />
          </button>
        ) : null}
      </div>
      <PrivacyRow />
    </Section>
  )
}

/** 不给好友看我的战绩 */
function PrivacyRow() {
  const priv = useAccount((s) => !!s.user?.privateStats)
  const [busy, setBusy] = useState(false)
  const toggle = () => {
    setBusy(true)
    setPrivateStats(!priv)
      .catch((e: Error) => showAlert({ title: t('修改失败'), message: e.message, buttons: [{ label: t('好') }] }))
      .finally(() => setBusy(false))
  }
  return (
    <button disabled={busy} onClick={toggle} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '2px 4px', color: 'var(--ink)', textAlign: 'left' }}>
      <span style={{
        width: 22, height: 22, borderRadius: 7, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: priv ? 'var(--ink)' : 'var(--panel2)', color: 'var(--paper)',
      }}>{priv ? <SFIcon name="checkmark" size={13} weight="bold" /> : null}</span>
      <span style={{ ...rounded(14, 700), color: dim(75) }}>{t('不给好友看我的战绩')}</span>
    </button>
  )
}

/** 点开一个好友：在哪个房间、他的战绩（他没公开就不显示）、删除好友。盖在账号页上，左上角返回 */
export function FriendPage({ friend, onBack, onJoin, onAchievements }: {
  friend: FriendInfo
  onBack: () => void
  onJoin: (code: string) => void
  onAchievements: (list: Achievement[]) => void
}) {
  const compact = useCompact()
  const [stats, setStats] = useState<FriendStats | null>(null)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  useEffect(() => {
    if (friend.privateStats) return
    let alive = true
    fetchFriendStats(friend.id).then((s) => { if (alive) setStats(s) }).catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [friend.id, friend.privateStats, tries])
  const remove = () => showAlert({
    title: t('删除好友 {name}？', { name: friend.name }),
    message: t('双方都会从好友里删除，之后一起玩也不会再自动加回来。想再加可以发好友链接。'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      {
        label: t('删除'), role: 'destructive', action: () => {
          removeFriend(friend.id)
            .then(() => { window.dispatchEvent(new Event('friends-changed')); onBack() })
            .catch((e: Error) => showAlert({ title: t('没有删除'), message: e.message, buttons: [{ label: t('好') }] }))
        },
      },
    ],
  })
  const note = (icon: React.ReactNode, text: string) => (
    <div style={{ ...card, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      {icon}
      <div style={{ ...rounded(15, 700), color: dim(65), lineHeight: 1.4 }}>{text}</div>
    </div>
  )
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexShrink: 0 }}>
        <button
          onClick={onBack}
          style={{ ...rounded(16, 900), display: 'flex', alignItems: 'center', gap: 4, height: 38, padding: '0 14px 0 10px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)', flexShrink: 0 }}
        >
          <SFIcon name="chevron.left" size={16} weight="bold" />{t('返回')}
        </button>
        <Avatar avatar={friend.avatar} name={friend.name} size={34} />
        <div style={{ ...rounded(compact ? 20 : 26, 900), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{friend.name}</div>
        <button style={pill} onClick={remove}>{t('删除好友')}</button>
      </div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: compact ? 20 : 26, paddingBottom: 30 }}>
        {friend.room ? (
          <div style={{ ...card, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <DoorOpen size={26} strokeWidth={2.2} style={{ flexShrink: 0 }} />
            <div style={{ ...rounded(16, 900), flex: 1, minWidth: 0 }}>{roomLine(friend)}</div>
            <button style={joinPill} onClick={() => onJoin(friend.room!.code)}>{t('进房间')}</button>
          </div>
        ) : null}
        {friend.privateStats ? note(<EyeOff size={28} strokeWidth={2.2} style={{ flexShrink: 0, color: dim(55) }} />, t('对方没有公开战绩'))
          : error ? <div style={card}><LoadState compact error={error} onRetry={() => { setError(''); setTries((n) => n + 1) }} /></div>
            : !stats ? <div style={{ ...rounded(15), color: dim(55) }}>{t('正在读取…')}</div>
              : (
                <StatsBody
                  friend plays={stats.plays} hosted={stats.hosted} title={t('战绩')} onAchievements={onAchievements}
                  empty={<Section title={t('战绩')}><div style={card}><div style={{ ...rounded(15), color: dim(60) }}>{t('还没有战绩')}</div></div></Section>}
                />
              )}
      </div>
    </>
  )
}
