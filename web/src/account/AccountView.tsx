// 账号页：用 Google 账号登录；登录后看同步状态和战绩，改用户名、退出、删除账号。
// 说书人页（设置里）和玩家页都用这一个
import { useEffect, useState } from 'react'
import { Sheet } from '../ui/Sheet'
import { showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { rounded, STChoice, STPageHeader, STRow, STSection } from '../ui/kit'
import { accountAvailable, changeUsername, deleteAccount, fetchPlays, logout, useAccount } from '../net/account'
import type { PlayRecord } from '../net/protocol'
import { syncNow, useSync } from '../game/cloudSync'
import { playStats, winRate } from './stats'
import { GoogleButton } from './GoogleButton'
import { PlayDetail } from './PlayDetail'
import { SFIcon } from '../ui/SFIcon'
import { isEnglish, locale, savedLang, setLang, t } from '../i18n'
import type { Lang } from '../i18n'

const field: React.CSSProperties = {
  ...rounded(17, 700), width: '100%', padding: '11px 14px', borderRadius: 14, border: '2.5px solid var(--ink)',
  background: 'var(--paper)', color: 'var(--ink)', outline: 'none',
}
const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
const privacyURL = new URL(`${import.meta.env.BASE_URL}privacy.html${isEnglish ? '#en' : ''}`, location.href).href

/** top：放在最上面的一节，玩家入座后用来放“离开座位” */
export function AccountView({ open, onClose, storyteller = false, top }: { open: boolean; onClose: () => void; storyteller?: boolean; top?: React.ReactNode }) {
  return (
    <Sheet open={open} onClose={onClose} width="min(calc(100vw - 48px), 640px)">
      {open ? <AccountContent onClose={onClose} storyteller={storyteller} top={top} /> : null}
    </Sheet>
  )
}

function AccountContent({ onClose, storyteller, top }: { onClose: () => void; storyteller: boolean; top?: React.ReactNode }) {
  const compact = useCompact()
  const user = useAccount((s) => s.user)
  // 战绩里点开的一局：盖在账号页上，账号页藏起来但不卸载，返回时还停在原来的位置
  const [openPlay, setOpenPlay] = useState<PlayRecord | null>(null)
  return (
    <div style={{ flex: 1, minHeight: 0, padding: compact ? '12px 16px 0' : '28px 28px 0', display: 'flex', flexDirection: 'column', gap: compact ? 12 : 18 }}>
      {openPlay ? <PlayDetail play={openPlay} onBack={() => setOpenPlay(null)} /> : null}
      <div style={{ display: openPlay ? 'none' : 'contents' }}>
      <STPageHeader title={t('账号')} onClose={onClose} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: compact ? 20 : 26, paddingBottom: 30 }}>
        {top}
        {!accountAvailable() ? (
          <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{t('联机服务未配置，暂时无法使用账号')}</div>
        ) : user ? (
          <SignedIn storyteller={storyteller} onOpen={setOpenPlay} />
        ) : (
          <STSection title={t('登录')}>
            <GoogleButton />
          </STSection>
        )}
        {/* 说书人的语言在设置里，玩家页没有设置，放这里 */}
        {storyteller ? null : <LanguagePicker />}
        <div style={{ ...rounded(13), color: dim(55), lineHeight: 1.5 }}>
          {t('登录后，说书人的存档和 AI 复盘自动同步，当玩家时记战绩。不登录也能用。')}
          {t('只保存 Google 账号的编号、用户名、存档和战绩，不保存邮箱，不上传 AI Key。')}<a href={privacyURL} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>{t('隐私政策')}</a>
        </div>
      </div>
      </div>
    </div>
  )
}

function SignedIn({ storyteller, onOpen }: { storyteller: boolean; onOpen: (p: PlayRecord) => void }) {
  const user = useAccount((s) => s.user)!
  const [renaming, setRenaming] = useState(false)
  return (
    <>
      <STSection title={t('已登录：{name}', { name: user.username })}>
        {storyteller ? <SyncRow /> : null}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <STChoice selected={false} onClick={() => setRenaming(!renaming)}><span style={rounded(16, 800)}>{t('修改用户名')}</span></STChoice>
          <STChoice selected={false} onClick={() => showAlert({
            title: t('退出登录？'),
            message: storyteller ? t('本机的存档保留，不再同步。') : t('之后入座不再记战绩。'),
            buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('退出登录'), role: 'destructive', action: () => { void logout() } }],
          })}><span style={rounded(16, 800)}>{t('退出登录')}</span></STChoice>
          <STChoice selected={false} onClick={confirmDelete} style={{ borderColor: 'var(--warningRed)', color: 'var(--warningRed)' }}>
            <span style={rounded(16, 800)}>{t('删除账号')}</span>
          </STChoice>
        </div>
        {renaming ? <ChangeUsername current={user.username} onDone={() => setRenaming(false)} /> : null}
      </STSection>
      <Stats onOpen={onOpen} />
    </>
  )
}

function confirmDelete() {
  showAlert({
    title: t('删除账号和全部数据？'),
    message: t('云端的存档、复盘和战绩会全部删除，无法恢复。本机的存档保留。'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      {
        label: t('删除'), role: 'destructive', action: () => {
          void deleteAccount().catch((e: Error) => showAlert({ title: t('删除失败'), message: t(e.message), buttons: [{ label: t('好') }] }))
        },
      },
    ],
  })
}

function SyncRow() {
  const { syncing, lastSync, error } = useSync()
  const time = lastSync ? new Date(lastSync).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : ''
  const hint = syncing ? t('正在同步…') : error ? t('同步失败：{error}', { error: t(error) }) : lastSync ? t('{time} 已同步', { time }) : t('还没同步')
  return (
    <STRow title={t('存档同步')} hint={hint}>
      <div style={{ display: 'flex' }}>
        <STChoice selected={false} disabled={syncing} onClick={() => { void syncNow() }}><span style={rounded(16, 800)}>{t('立即同步')}</span></STChoice>
      </div>
    </STRow>
  )
}

function ChangeUsername({ current, onDone }: { current: string; onDone: () => void }) {
  const [name, setName] = useState(current)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setName(current) }, [current])
  const submit = async () => {
    setBusy(true); setError('')
    try {
      await changeUsername(name)
      onDone()
    } catch (e) { setError(t((e as Error).message)) }
    setBusy(false)
  }
  const ready = name.trim() !== '' && name.trim() !== current
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void submit() }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 不让浏览器当成登录框（不然会弹出钥匙串里存的账号） */}
      <input value={name} onChange={(e) => setName(e.target.value.slice(0, 20))} placeholder={t('新用户名')} autoComplete="off" autoCapitalize="off" spellCheck={false} name="st-display-name" style={field} />
      <div style={{ ...rounded(13), color: dim(60) }}>{t('2 到 20 个字，别人看到的是这个名字。')}</div>
      {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
      <div style={{ display: 'flex' }}>
        <STChoice selected disabled={busy || !ready} onClick={() => { void submit() }}><span style={rounded(16, 800)}>{busy ? t('请稍等…') : t('保存用户名')}</span></STChoice>
      </div>
    </form>
  )
}

/** 我的战绩：当玩家时入座登录记下的 */
/** 战绩：统计、玩过的角色、对局列表（存了复盘的可以点开，onOpen） */
function Stats({ onOpen }: { onOpen: (p: PlayRecord) => void }) {
  const [plays, setPlays] = useState<PlayRecord[] | null>(null)
  const [all, setAll] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    fetchPlays().then((p) => { if (alive) setPlays(p) }).catch((e: Error) => { if (alive) setError(t(e.message)) })
    return () => { alive = false }
  }, [])
  if (error) return <STSection title={t('我的战绩')}><div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div></STSection>
  if (!plays) return <STSection title={t('我的战绩')}><div style={{ ...rounded(15), color: dim(55) }}>{t('正在读取…')}</div></STSection>
  if (!plays.length) {
    return (
      <STSection title={t('我的战绩')}>
        <div style={{ ...rounded(15), color: dim(60), lineHeight: 1.5 }}>{t('还没有战绩。登录后入座，游戏结束时会记下你的角色和输赢。')}</div>
      </STSection>
    )
  }
  const s = playStats(plays)
  const big = (label: string, value: string, sub?: string) => (
    <div style={{ flex: '1 1 calc(50% - 8px)', minWidth: 110, padding: '10px 12px', borderRadius: 14, border: '2.5px solid var(--ink)', background: 'var(--paper)' }}>
      <div style={{ ...rounded(13, 700), color: dim(60) }}>{label}</div>
      <div style={rounded(24, 900)}>{value}</div>
      {sub ? <div style={{ ...rounded(12, 600), color: dim(60) }}>{sub}</div> : null}
    </div>
  )
  return (
    <>
      <STSection title={t('我的战绩')}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {big(t('总场次'), String(s.games), t('赢了 {n} 局', { n: s.wins }))}
          {big(t('胜率'), `${winRate(s)}%`, t('{n} 个剧本', { n: s.scripts }))}
          {big(t('善良'), `${winRate(s.good)}%`, t('{n} 局', { n: s.good.games }))}
          {big(t('邪恶'), `${winRate(s.evil)}%`, t('{n} 局', { n: s.evil.games }))}
        </div>
      </STSection>
      <STSection title={t('玩过的角色')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {s.roles.slice(0, 12).map((r) => (
            <div key={r.role} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ ...rounded(16, 800), flex: 1, color: r.evil ? 'var(--demonInk)' : 'var(--ink)' }}>{r.role}</span>
              <span style={{ ...rounded(14, 700), color: dim(65) }}>{t('{n} 局 · 赢 {w}', { n: r.games, w: r.wins })}</span>
            </div>
          ))}
        </div>
      </STSection>
      <STSection title={t('对局')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {(all ? plays : plays.slice(0, 15)).map((p) => {
            const row = (
              <>
                <span style={{ ...rounded(14, 900), width: 28, textAlign: 'center', flexShrink: 0, color: p.win ? 'var(--townsfolk)' : 'var(--demonInk)' }}>{p.win ? t('胜') : t('负')}</span>
                <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3, textAlign: 'left' }}>
                  <div style={{ ...rounded(15, 800), color: p.evil ? 'var(--demonInk)' : 'var(--ink)' }}>{p.role || t('未知角色')}</div>
                  <div style={{ ...rounded(12, 600), color: dim(60), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {p.playName || t('无名剧本')} · {t('{n} 人', { n: p.playerCount })} · {new Date(p.endedAt).toLocaleDateString(locale, { month: 'numeric', day: 'numeric' })}
                  </div>
                </div>
              </>
            )
            const line: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0', width: '100%', color: 'var(--ink)' }
            // 存了复盘的（以前记的没有）可以点开
            return p.detail ? (
              <button key={p.gameId} onClick={() => onOpen(p)} style={line}>
                {row}
                <SFIcon name="chevron.right" size={16} weight="bold" style={{ color: dim(50), flexShrink: 0 }} />
              </button>
            ) : <div key={p.gameId} style={line}>{row}</div>
          })}
          {!all && plays.length > 15 ? (
            <div style={{ display: 'flex', marginTop: 6 }}>
              <STChoice selected={false} onClick={() => setAll(true)}><span style={rounded(15, 800)}>{t('显示全部 {n} 局', { n: plays.length })}</span></STChoice>
            </div>
          ) : null}
        </div>
      </STSection>
    </>
  )
}

/** 语言：跟随系统、中文、English。标题中英都写，看不懂当前语言的人也找得到。说书人页放在设置里，玩家页放在账号页里 */
export function LanguagePicker() {
  const [current] = useState<Lang | null>(() => savedLang())
  const option = (value: Lang | null, label: string) => (
    <STChoice selected={current === value} onClick={() => { if (current !== value) setLang(value) }}>
      <span style={rounded(16, 800)}>{label}</span>
    </STChoice>
  )
  return (
    <STSection title="语言 · Language"> {/* i18n-ignore */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {option(null, t('跟随系统'))}
        {option('zh', '中文')} {/* i18n-ignore */}
        {option('en', 'English')}
      </div>
    </STSection>
  )
}
