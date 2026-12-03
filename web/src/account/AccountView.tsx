// 账号页：登录、注册、用恢复码重设密码；登录后看同步状态和战绩，改密码、退出、删除账号。
// 说书人页（设置里）和玩家页都用这一个
import { useEffect, useState } from 'react'
import { Sheet } from '../ui/Sheet'
import { showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { rounded, STChoice, STChoiceRow, STPageHeader, STRow, STSection } from '../ui/kit'
import { accountAvailable, changePassword, changeUsername, deleteAccount, fetchPlays, login, logout, register, resetPassword, useAccount } from '../net/account'
import type { PlayRecord } from '../net/protocol'
import { syncNow, useSync } from '../game/cloudSync'
import { playStats, winRate } from './stats'

const field: React.CSSProperties = {
  ...rounded(17, 700), width: '100%', padding: '11px 14px', borderRadius: 14, border: '2.5px solid var(--ink)',
  background: 'var(--paper)', color: 'var(--ink)', outline: 'none',
}
const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`

export function AccountView({ open, onClose, storyteller = false }: { open: boolean; onClose: () => void; storyteller?: boolean }) {
  return (
    <Sheet open={open} onClose={onClose} width="min(calc(100vw - 48px), 640px)">
      {open ? <AccountContent onClose={onClose} storyteller={storyteller} /> : null}
    </Sheet>
  )
}

/** 注册、重设密码后给的恢复码：只显示这一次 */
function showRecovery(code: string) {
  showAlert({
    title: '记下你的恢复码',
    message: `${code}\n\n忘记密码时用它重设。只显示这一次，请截图或抄下来。`,
    buttons: [
      { label: '复制恢复码', action: () => { void navigator.clipboard?.writeText(code).catch(() => {}) } },
      { label: '我记下了', role: 'cancel' },
    ],
  })
}

function AccountContent({ onClose, storyteller }: { onClose: () => void; storyteller: boolean }) {
  const compact = useCompact()
  const user = useAccount((s) => s.user)
  return (
    <div style={{ flex: 1, minHeight: 0, padding: compact ? '12px 16px 0' : '28px 28px 0', display: 'flex', flexDirection: 'column', gap: compact ? 12 : 18 }}>
      <STPageHeader title="账号" onClose={onClose} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: compact ? 20 : 26, paddingBottom: 30 }}>
        {!accountAvailable() ? (
          <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>联机服务未配置，暂时无法使用账号</div>
        ) : user ? (
          <SignedIn storyteller={storyteller} />
        ) : (
          <SignInForm />
        )}
        <div style={{ ...rounded(13), color: dim(55), lineHeight: 1.5 }}>
          登录后，说书人的存档和 AI 复盘自动同步，当玩家时记战绩。不登录也能用。
          账号只存用户名、加密后的密码、存档和战绩，不上传 AI Key。
        </div>
      </div>
    </div>
  )
}

function SignInForm() {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login')
  const [username, setUsername] = useState(() => { try { return localStorage.getItem('RoomPlayerName') ?? '' } catch { return '' } })
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setError('') }, [mode])

  const submit = async () => {
    if (mode !== 'login' && password !== password2) { setError('两次输入的密码不一样'); return }
    setBusy(true)
    setError('')
    try {
      if (mode === 'login') await login(username, password)
      else if (mode === 'register') showRecovery((await register(username, password)).recoveryCode ?? '')
      else showRecovery((await resetPassword(username, code, password)).recoveryCode ?? '')
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }
  const ready = username.trim() !== '' && password !== '' && (mode === 'login' || password2 !== '') && (mode !== 'reset' || code.trim() !== '')

  return (
    <STSection title={mode === 'login' ? '登录' : mode === 'register' ? '注册新账号' : '用恢复码重设密码'}>
      <STChoiceRow options={[['login', '登录'], ['register', '注册'], ['reset', '忘了密码']]} value={mode} onChange={setMode} />
      <form
        onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void submit() }}
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <input value={username} onChange={(e) => setUsername(e.target.value.slice(0, 20))} placeholder="用户名" autoComplete="username" autoCapitalize="off" spellCheck={false} style={field} />
        {mode === 'reset' ? (
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="恢复码（注册时给的 16 位）" autoComplete="off" autoCapitalize="characters" spellCheck={false} style={field} />
        ) : null}
        <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'reset' ? '新密码（至少 6 位）' : mode === 'register' ? '密码（至少 6 位）' : '密码'} type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} style={field} />
        {mode !== 'login' ? (
          <input value={password2} onChange={(e) => setPassword2(e.target.value)} placeholder="再输一次密码" type="password" autoComplete="new-password" style={field} />
        ) : null}
        {mode === 'register' ? <div style={{ ...rounded(13), color: dim(60) }}>用户名 2 到 20 个字，以后可以改。</div> : null}
        {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
        <div style={{ display: 'flex' }}>
          <STChoice selected disabled={!ready || busy} onClick={() => { void submit() }}>
            <span style={rounded(17, 800)}>{busy ? '请稍等…' : mode === 'login' ? '登录' : mode === 'register' ? '注册' : '重设密码'}</span>
          </STChoice>
        </div>
        {/* 回车提交 */}
        <button type="submit" style={{ display: 'none' }} />
      </form>
    </STSection>
  )
}

function SignedIn({ storyteller }: { storyteller: boolean }) {
  const user = useAccount((s) => s.user)!
  const [changing, setChanging] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  return (
    <>
      <STSection title={`已登录：${user.username}`}>
        {storyteller ? <SyncRow /> : null}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <STChoice selected={false} onClick={() => { setRenaming(!renaming); setChanging(false); setDeleting(false) }}><span style={rounded(16, 800)}>修改用户名</span></STChoice>
          <STChoice selected={false} onClick={() => { setChanging(!changing); setRenaming(false); setDeleting(false) }}><span style={rounded(16, 800)}>修改密码</span></STChoice>
          <STChoice selected={false} onClick={() => showAlert({
            title: '退出登录？',
            message: storyteller ? '本机的存档保留，不再同步。' : '之后入座不再记战绩。',
            buttons: [{ label: '取消', role: 'cancel' }, { label: '退出', role: 'destructive', action: () => { void logout() } }],
          })}><span style={rounded(16, 800)}>退出登录</span></STChoice>
          <STChoice selected={false} onClick={() => { setDeleting(!deleting); setChanging(false); setRenaming(false) }} style={{ borderColor: 'var(--warningRed)', color: 'var(--warningRed)' }}>
            <span style={rounded(16, 800)}>删除账号</span>
          </STChoice>
        </div>
        {renaming ? <ChangeUsername current={user.username} onDone={() => setRenaming(false)} /> : null}
        {changing ? <ChangePassword onDone={() => setChanging(false)} /> : null}
        {deleting ? <DeleteAccount /> : null}
      </STSection>
      <Stats />
    </>
  )
}

function SyncRow() {
  const { syncing, lastSync, error } = useSync()
  const time = lastSync ? new Date(lastSync).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : ''
  const hint = syncing ? '正在同步…' : error ? `同步失败：${error}` : lastSync ? `${time} 已同步` : '还没同步'
  return (
    <STRow title="存档同步" hint={hint}>
      <div style={{ display: 'flex' }}>
        <STChoice selected={false} disabled={syncing} onClick={() => { void syncNow() }}><span style={rounded(16, 800)}>立即同步</span></STChoice>
      </div>
    </STRow>
  )
}

function ChangeUsername({ current, onDone }: { current: string; onDone: () => void }) {
  const [name, setName] = useState(current)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async () => {
    setBusy(true); setError('')
    try {
      await changeUsername(name)
      onDone()
    } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  const ready = name.trim() !== '' && name.trim() !== current
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void submit() }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <input value={name} onChange={(e) => setName(e.target.value.slice(0, 20))} placeholder="新用户名" autoComplete="username" autoCapitalize="off" spellCheck={false} style={field} />
      <div style={{ ...rounded(13), color: dim(60) }}>2 到 20 个字。改完后用新用户名登录。</div>
      {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
      <div style={{ display: 'flex' }}>
        <STChoice selected disabled={busy || !ready} onClick={() => { void submit() }}><span style={rounded(16, 800)}>{busy ? '请稍等…' : '保存用户名'}</span></STChoice>
      </div>
    </form>
  )
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const [old, setOld] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async () => {
    setBusy(true); setError('')
    try {
      await changePassword(old, next)
      onDone()
      showAlert({ title: '密码已修改', message: '其他设备需要用新密码重新登录。', buttons: [{ label: '好' }] })
    } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit() }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <input value={old} onChange={(e) => setOld(e.target.value)} placeholder="原来的密码" type="password" autoComplete="current-password" style={field} />
      <input value={next} onChange={(e) => setNext(e.target.value)} placeholder="新密码（至少 6 位）" type="password" autoComplete="new-password" style={field} />
      {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
      <div style={{ display: 'flex' }}>
        <STChoice selected disabled={busy || !old || !next} onClick={() => { void submit() }}><span style={rounded(16, 800)}>{busy ? '请稍等…' : '改密码'}</span></STChoice>
      </div>
    </form>
  )
}

function DeleteAccount() {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = () => showAlert({
    title: '删除账号和全部数据？',
    message: '云端的存档、复盘和战绩会全部删除，无法恢复。本机的存档保留。',
    buttons: [
      { label: '取消', role: 'cancel' },
      {
        label: '删除', role: 'destructive', action: () => {
          setBusy(true); setError('')
          void deleteAccount(password).catch((e: Error) => setError(e.message)).finally(() => setBusy(false))
        },
      },
    ],
  })
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit() }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="输入密码确认" type="password" autoComplete="current-password" style={field} />
      {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
      <div style={{ display: 'flex' }}>
        <STChoice selected={false} disabled={busy || !password} onClick={submit} style={{ borderColor: 'var(--warningRed)', color: 'var(--warningRed)' }}>
          <span style={rounded(16, 800)}>{busy ? '请稍等…' : '永久删除'}</span>
        </STChoice>
      </div>
    </form>
  )
}

/** 我的战绩：当玩家时入座登录记下的 */
export function Stats() {
  const [plays, setPlays] = useState<PlayRecord[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    fetchPlays().then((p) => { if (alive) setPlays(p) }).catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [])
  if (error) return <STSection title="我的战绩"><div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div></STSection>
  if (!plays) return <STSection title="我的战绩"><div style={{ ...rounded(15), color: dim(55) }}>正在读取…</div></STSection>
  if (!plays.length) {
    return (
      <STSection title="我的战绩">
        <div style={{ ...rounded(15), color: dim(60), lineHeight: 1.5 }}>还没有战绩。登录后入座，游戏结束时会记下你的角色和输赢。</div>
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
      <STSection title="我的战绩">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {big('总场次', String(s.games), `赢了 ${s.wins} 局`)}
          {big('胜率', `${winRate(s)}%`, `${s.scripts} 个剧本`)}
          {big('善良', `${winRate(s.good)}%`, `${s.good.games} 局`)}
          {big('邪恶', `${winRate(s.evil)}%`, `${s.evil.games} 局`)}
        </div>
      </STSection>
      <STSection title="玩过的角色">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {s.roles.slice(0, 12).map((r) => (
            <div key={r.role} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ ...rounded(16, 800), flex: 1, color: r.evil ? 'var(--demonInk)' : 'var(--ink)' }}>{r.role}</span>
              <span style={{ ...rounded(14, 700), color: dim(65) }}>{r.games} 局 · 赢 {r.wins}</span>
            </div>
          ))}
        </div>
      </STSection>
      <STSection title="最近的对局">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {plays.slice(0, 15).map((p) => (
            <div key={p.gameId} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ ...rounded(14, 900), width: 28, textAlign: 'center', color: p.win ? 'var(--townsfolk)' : 'var(--demonInk)' }}>{p.win ? '胜' : '负'}</span>
              <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
                <div style={{ ...rounded(15, 800), color: p.evil ? 'var(--demonInk)' : 'var(--ink)' }}>{p.role || '未知角色'}</div>
                <div style={{ ...rounded(12, 600), color: dim(60), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {p.playName || '无名剧本'} · {p.playerCount} 人 · {new Date(p.endedAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}
                </div>
              </div>
            </div>
          ))}
        </div>
      </STSection>
    </>
  )
}
