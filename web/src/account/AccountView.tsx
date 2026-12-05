// 账号页：用 Google 账号登录；登录后看个人信息、同步状态和战绩（StatsView），改用户名、退出；删除账号在最下面，要输入用户名确认。
// 说书人页（设置里）和玩家页都用这一个
import { useEffect, useState } from 'react'
import { Sheet } from '../ui/Sheet'
import { alertInputValue, showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { rounded, STChoice, STPageHeader, STRow, STSection } from '../ui/kit'
import { accountAvailable, changeUsername, deleteAccount, logout, useAccount } from '../net/account'
import type { PlayRecord } from '../net/protocol'
import { syncNow, useSync } from '../game/cloudSync'
import { StatsView } from './StatsView'
import { GoogleButton } from './GoogleButton'
import { PlayDetail } from './PlayDetail'
import { isEnglish, locale, savedLang, setLang, t } from '../i18n'
import type { Lang } from '../i18n'

const field: React.CSSProperties = {
  ...rounded(17, 700), width: '100%', padding: '11px 14px', borderRadius: 14, border: '2.5px solid var(--ink)',
  background: 'var(--paper)', color: 'var(--ink)', outline: 'none',
}
const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
const privacyURL = new URL(`${import.meta.env.BASE_URL}privacy.html${isEnglish ? '#en' : ''}`, location.href).href

/** top：放在最上面的一节，玩家入座后用来放“离开座位”；settings：玩家页没有设置页，通知开关放在语言上面 */
export function AccountView({ open, onClose, storyteller = false, top, settings }: { open: boolean; onClose: () => void; storyteller?: boolean; top?: React.ReactNode; settings?: React.ReactNode }) {
  return (
    <Sheet open={open} onClose={onClose} width="min(calc(100vw - 48px), 640px)">
      {open ? <AccountContent onClose={onClose} storyteller={storyteller} top={top} settings={settings} /> : null}
    </Sheet>
  )
}

function AccountContent({ onClose, storyteller, top, settings }: { onClose: () => void; storyteller: boolean; top?: React.ReactNode; settings?: React.ReactNode }) {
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
        {settings}
        {storyteller ? null : <LanguagePicker />}
        <div style={{ ...rounded(13), color: dim(55), lineHeight: 1.5 }}>
          {t('登录后，说书人的存档和 AI 复盘自动同步，当玩家时记战绩。不登录也能用。')}
          {t('只保存 Google 账号的编号、用户名、存档和战绩，不保存邮箱，不上传 AI Key。')}<a href={privacyURL} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>{t('隐私政策')}</a>
        </div>
        <DeleteAccount />
      </div>
      </div>
    </div>
  )
}

function SignedIn({ storyteller, onOpen }: { storyteller: boolean; onOpen: (p: PlayRecord) => void }) {
  return (
    <>
      <Profile storyteller={storyteller} />
      <StatsView onOpen={onOpen} />
    </>
  )
}

/** 头像（用户名第一个字）、用户名、加入时间；改用户名、退出登录。删除账号不放这里，在页面最下面（DeleteAccount） */
function Profile({ storyteller }: { storyteller: boolean }) {
  const user = useAccount((s) => s.user)!
  const [renaming, setRenaming] = useState(false)
  const joined = user.createdAt ? new Date(user.createdAt).toLocaleDateString(locale, { year: 'numeric', month: isEnglish ? 'short' : 'long' }) : ''
  const pill: React.CSSProperties = { ...rounded(14, 800), padding: '6px 12px', borderRadius: 999, border: '2px solid var(--ink)', color: 'var(--ink)' }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14, background: 'var(--paper)', borderRadius: 18, border: '3px solid var(--ink)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
        <span style={{
          width: 58, height: 58, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'var(--ink)', color: 'var(--paper)', ...rounded(27, 900),
        }}>{[...user.username][0]?.toUpperCase() ?? '?'}</span>
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
          <div style={{ ...rounded(23, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.username}</div>
          <div style={{ ...rounded(13, 700), color: dim(60) }}>{joined ? t('{date} 加入 · Google 账号', { date: joined }) : t('Google 账号')}</div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button style={pill} onClick={() => setRenaming(!renaming)}>{t('修改用户名')}</button>
        <button style={pill} onClick={() => showAlert({
          title: t('退出登录？'),
          message: storyteller ? t('本机的存档保留，不再同步。') : t('之后入座不再记战绩。'),
          buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('退出登录'), role: 'destructive', action: () => { void logout() } }],
        })}>{t('退出登录')}</button>
      </div>
      {renaming ? <ChangeUsername current={user.username} onDone={() => setRenaming(false)} /> : null}
      {storyteller ? <SyncRow /> : null}
    </div>
  )
}

/**
 * 删除账号：页面最下面一个小按钮，点了弹窗，要输入自己的用户名才删，免得误点。
 * 云端的存档、复盘、战绩全删，本机的存档留着
 */
function DeleteAccount() {
  const user = useAccount((s) => s.user)
  if (!user) return null
  const ask = () => showAlert({
    title: t('删除账号和全部数据？'),
    message: `${t('云端的存档、复盘和战绩会全部删除，无法恢复。本机的存档保留。')}
${t('输入你的用户名“{name}”确认：', { name: user.username })}`,
    input: { placeholder: user.username, value: '' },
    buttons: [
      { label: t('取消'), role: 'cancel' },
      {
        label: t('永久删除'), role: 'destructive', action: () => {
          if (alertInputValue().trim() !== user.username) {
            showAlert({ title: t('用户名不对'), message: t('没有删除。'), buttons: [{ label: t('好') }] })
            return
          }
          void deleteAccount().catch((e: Error) => showAlert({ title: t('删除失败'), message: e.message, buttons: [{ label: t('好') }] }))
        },
      },
    ],
  })
  return (
    <button onClick={ask} style={{ ...rounded(13, 800), alignSelf: 'center', padding: '5px 12px', borderRadius: 999, border: `2px solid ${dim(30)}`, color: dim(55) }}>
      {t('删除账号')}
    </button>
  )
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
