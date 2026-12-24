// 账号页：用 Google 账号或邮箱登录；登录后看个人信息、同步状态和战绩（StatsView），改用户名、退出；删除账号在最下面，要输入用户名确认。
// 说书人页（设置里）和玩家页都用这一个
import { useEffect, useState } from 'react'
import { Sheet } from '../ui/Sheet'
import { alertInputValue, showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { useBackLayer } from '../ui/backLayer'
import { PlainTextArea } from '../ui/PlainTextArea'
import { rounded, STChoice, STPageHeader, STRow, STSection } from '../ui/kit'
import { accountAvailable, changeUsername, deleteAccount, logout, logoutAll, setAvatar, useAccount } from '../net/account'
import { Avatar, AvatarPicker } from './avatars'
import { syncNow, uploadOthers, useSync } from '../game/cloudSync'
import { AchievementsPage, StatsView, type OpenPlay } from './StatsView'
import { YearReviewEntry } from './YearReviewEntry'
import type { Achievement } from './achievements'
import { EmailForm, LoginOptions, useEmailOn } from './EmailLogin'
import { GoogleButton } from './GoogleButton'
import { PlayDetail } from './PlayDetail'
import { LanguagePicker } from './LanguagePicker'
import { FriendPage, FriendsSection } from './Friends'
import type { FriendInfo } from '../net/protocol'
import { isEnglish, locale, t } from '../i18n'
import { HOME, ONLINE } from '../site'
import { isStandalone } from '../net/push'

const field: React.CSSProperties = {
  ...rounded(17, 700), width: '100%', padding: '11px 14px', borderRadius: 14, border: '1px solid var(--line)',
  background: 'var(--paper)', color: 'var(--ink)', outline: 'none',
}
const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
/** 主屏幕 app 里新开标签页会弹出浏览器那一层，所以就在这里打开（那一页上有回首页的链接） */
export function PrivacyLink() {
  return <a href={`${HOME}privacy.html${isEnglish ? '#en' : ''}`} {...(isStandalone() ? {} : { target: '_blank', rel: 'noreferrer' })} style={{ color: 'inherit' }}>{t('隐私政策')}</a>
}

/** 我们存什么（账号页、主网站“我的”底下） */
export function StoredNote() {
  return <>{t('只保存你的 Google 账号、邮箱、用户名、存档和战绩，不会保存你的 AI Key。')}{isEnglish ? ' ' : ''}<PrivacyLink /></>
}

/** 说书人页进好友的房间：新开一个玩家页（说书人页留着，正在带的局不受影响）。主屏幕 app 里没有标签页，就在这里打开 */
function openPlayerRoom(code: string) {
  const url = `${ONLINE}?room=${encodeURIComponent(code)}`
  if (isStandalone()) location.href = url
  else window.open(url, '_blank')
}

/**
 * top：放在最上面的一节，玩家入座后用来放“离开座位”；settings：玩家页没有设置页，通知开关放在这里；
 * onJoin：好友列表里点“进房间”（玩家页直接进，说书人页默认新开一个玩家页）
 */
export function AccountView({ open, onClose, storyteller = false, top, settings, onJoin = openPlayerRoom, inviteCode }: { open: boolean; onClose: () => void; storyteller?: boolean; top?: React.ReactNode; settings?: React.ReactNode; onJoin?: (code: string) => void; inviteCode?: string }) {
  return (
    <Sheet open={open} onClose={onClose} width="min(calc(100vw - 48px), 640px)">
      {open ? <AccountContent onClose={onClose} storyteller={storyteller} top={top} settings={settings} onJoin={onJoin} inviteCode={inviteCode} /> : null}
    </Sheet>
  )
}

function AccountContent({ onClose, storyteller, top, settings, onJoin, inviteCode }: { onClose: () => void; storyteller: boolean; top?: React.ReactNode; settings?: React.ReactNode; onJoin: (code: string) => void; inviteCode?: string }) {
  const compact = useCompact()
  const user = useAccount((s) => s.user)
  // 战绩里点开的一局：盖在账号页上，账号页藏起来但不卸载，返回时还停在原来的位置
  const [openPlay, setOpenPlay] = useState<OpenPlay | null>(null)
  // 全部成就：也盖在账号页上
  const [achList, setAchList] = useState<Achievement[] | null>(null)
  // 点开的好友：也盖在账号页上；好友的全部成就再盖在它上面
  const [friend, setFriend] = useState<FriendInfo | null>(null)
  // 先开的好友在下面，再是他的成就、一局的详情：滑动返回一层层退
  useBackLayer(!!friend, () => setFriend(null))
  useBackLayer(!!achList, () => setAchList(null))
  useBackLayer(!!openPlay, () => setOpenPlay(null))
  const covered = !!openPlay || !!achList || !!friend
  return (
    <div style={{ flex: 1, minHeight: 0, padding: compact ? '12px 16px 0' : '28px 28px 0', display: 'flex', flexDirection: 'column', gap: compact ? 12 : 18 }}>
      {openPlay ? <PlayDetail open={openPlay} onBack={() => setOpenPlay(null)} /> : null}
      {achList && !openPlay ? <AchievementsPage list={achList} onBack={() => setAchList(null)} /> : null}
      {friend ? (
        <div style={{ display: achList ? 'none' : 'contents' }}>
          <FriendPage friend={friend} onBack={() => setFriend(null)} onJoin={onJoin} onAchievements={setAchList} />
        </div>
      ) : null}
      <div style={{ display: covered ? 'none' : 'contents' }}>
      <STPageHeader title={t('账号')} onClose={onClose} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: compact ? 20 : 26, paddingBottom: 30 }}>
        {top}
        {!accountAvailable() ? (
          <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{t('服务器还没准备好，暂时不能用账号')}</div>
        ) : user ? (
          <SignedIn storyteller={storyteller} onOpen={setOpenPlay} onAchievements={setAchList} onFriend={setFriend} onJoin={onJoin} inviteCode={inviteCode} />
        ) : (
          <STSection title={t('登录')}>
            <LoginOptions />
          </STSection>
        )}
        {settings}
        <div style={{ ...rounded(13), color: dim(55), lineHeight: 1.5 }}>
          {t('登录后，说书人的存档和 AI 复盘自动同步，当玩家时记战绩。不登录也能用。')}
          <StoredNote />
        </div>
        {/* 说书人的语言在设置里，玩家页没有设置，放在账号页靠下 */}
        {storyteller ? null : <LanguagePicker />}
        <DeleteAccount />
      </div>
      </div>
    </div>
  )
}

function SignedIn({ storyteller, onOpen, onAchievements, onFriend, onJoin, inviteCode }: {
  storyteller: boolean
  onOpen: (o: OpenPlay) => void
  onAchievements: (list: Achievement[]) => void
  onFriend: (f: FriendInfo) => void
  onJoin: (code: string) => void
  inviteCode?: string
}) {
  return (
    <>
      <Profile storyteller={storyteller} />
      <YearReviewEntry />
      <FriendsSection onOpen={onFriend} onJoin={onJoin} inviteCode={inviteCode} />
      <StatsView onOpen={onOpen} onAchievements={onAchievements} />
    </>
  )
}

/** 退出所有设备。没送到服务器时别的设备还登录着，要说清楚，让他再试 */
async function leaveEverywhere() {
  try { await logoutAll() } catch (e) {
    // 登录本来就失效了（这台已经退出），不用再试
    if (!useAccount.getState().user) return
    showAlert({
      title: t('退出其他设备失败'),
      message: t('{reason}。当前设备及其他设备仍保持登录状态。', { reason: (e as Error).message.replace(/[。.]$/, '') }),
      buttons: [
        { label: t('取消'), role: 'cancel' },
        { label: t('仅退出当前设备'), action: () => { void logout() } },
        { label: t('再试一次'), action: () => { void leaveEverywhere() } },
      ],
    })
  }
}

/** 头像（默认头像里挑的，没挑是用户名第一个字）、用户名、加入时间；换头像、改用户名、退出登录。删除账号不放这里，在页面最下面（DeleteAccount） */
export function Profile({ storyteller }: { storyteller: boolean }) {
  const user = useAccount((s) => s.user)!
  const [renaming, setRenaming] = useState(false)
  const [picking, setPicking] = useState(false)
  const [binding, setBinding] = useState<'email' | 'google' | null>(null)
  const emailOn = useEmailOn()
  // 旧版中转不说绑没绑 Google：没有邮箱的就是用 Google 登录的
  const google = user.google || !user.email
  const [savingAvatar, setSavingAvatar] = useState(false)
  const pickAvatar = (id: string | null) => {
    setSavingAvatar(true)
    setAvatar(id)
      .then(() => setPicking(false))
      .catch((e: Error) => showAlert({ title: t('修改失败'), message: e.message, buttons: [{ label: t('好') }] }))
      .finally(() => setSavingAvatar(false))
  }
  const joined = user.createdAt ? new Date(user.createdAt).toLocaleDateString(locale, { year: 'numeric', month: isEnglish ? 'short' : 'long' }) : ''
  const pill: React.CSSProperties = { ...rounded(14, 800), padding: '6px 12px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)' }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14, background: 'var(--paper)', borderRadius: 18, border: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
        <button aria-label={t('换头像')} onClick={() => setPicking(!picking)} style={{ borderRadius: '50%', flexShrink: 0, padding: 0 }}>
          <Avatar avatar={user.avatar} name={user.username} size={58} filled />
        </button>
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
          <div style={{ ...rounded(23, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.username}</div>
          <div style={{ ...rounded(13, 700), color: dim(60) }}>{[joined ? t('{date} 加入', { date: joined }) : '', google ? t('Google 账号') : ''].filter(Boolean).join(' · ')}</div>
          {user.email ? <div style={{ ...rounded(13, 700), color: dim(60), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</div> : null}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button style={pill} onClick={() => setPicking(!picking)}>{t('换头像')}</button>
        <button style={pill} onClick={() => setRenaming(!renaming)}>{t('修改用户名')}</button>
        {emailOn ? <button style={pill} onClick={() => setBinding(binding === 'email' ? null : 'email')}>{user.email ? t('换邮箱') : t('绑定邮箱')}</button> : null}
        {google ? null : <button style={pill} onClick={() => setBinding(binding === 'google' ? null : 'google')}>{t('绑定 Google')}</button>}
        <button style={pill} onClick={() => showAlert({
          title: t('退出登录？'),
          message: storyteller ? t('这台设备上的存档还在，之后不再同步。') : t('之后入座不再记战绩。'),
          buttons: [
            { label: t('取消'), role: 'cancel' },
            { label: t('退出登录'), role: 'destructive', action: () => { void logout() } },
            // 丢了手机、在别人设备上登录过时用；登录 90 天没用过也会自动失效
            { label: t('退出所有设备'), role: 'destructive', action: () => { void leaveEverywhere() } },
          ],
        })}>{t('退出登录')}</button>
      </div>
      {picking ? <AvatarPicker value={user.avatar} name={user.username} onPick={pickAvatar} busy={savingAvatar} /> : null}
      {renaming ? <ChangeUsername current={user.username} onDone={() => setRenaming(false)} /> : null}
      {binding === 'email' && emailOn ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 400 }}>
          <div style={{ ...rounded(13.5, 600), color: dim(60), lineHeight: 1.5 }}>{user.email ? t('换成新的邮箱后，旧的就不能用来登录了。') : t('绑定后也能用邮箱验证码登录这个账号。邮箱只有你自己看得到。')}</div>
          <EmailForm bind onDone={() => setBinding(null)} />
        </div>
      ) : null}
      {binding === 'google' ? <GoogleButton bind onDone={() => setBinding(null)} /> : null}
      {storyteller ? <SyncRow /> : null}
    </div>
  )
}

/**
 * 删除账号：页面最下面一个小按钮，点了弹窗，要输入自己的用户名才删，免得误点。
 * 云端的存档、复盘、战绩全删，本机的存档留着
 */
export function DeleteAccount() {
  const user = useAccount((s) => s.user)
  if (!user) return null
  const ask = () => showAlert({
    title: t('删除账号和全部数据？'),
    message: `${t('云端的存档、复盘、战绩和上传到剧本库的剧本会全部删除，无法恢复。本机的存档保留。')}
${t('输入你的用户名“{name}”确认：', { name: user.username })}`,
    input: { placeholder: user.username, value: '' },
    buttons: [
      { label: t('取消'), role: 'cancel' },
      {
        label: t('永久删除'), role: 'destructive', action: () => {
          if (alertInputValue().trim() !== user.username) {
            showAlert({ title: t('用户名不对'), message: t('账号未删除。'), buttons: [{ label: t('好') }] })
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
  const { syncing, lastSync, error, skipped, held } = useSync()
  const time = lastSync ? new Date(lastSync).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : ''
  const hint = syncing ? t('正在同步…') : error ? t('同步失败：{error}', { error: t(error) }) : skipped ? skipped : lastSync ? t('{time} 已同步', { time }) : t('还没同步')
  return (
    <>
      <STRow title={t('存档同步')} hint={hint}>
        <div style={{ display: 'flex' }}>
          <STChoice selected={false} disabled={syncing} onClick={() => { void syncNow() }}><span style={rounded(16, 800)}>{t('立即同步')}</span></STChoice>
        </div>
      </STRow>
      {held ? (
        <STRow title={t('另一个账号的对局')} hint={t('本机有 {n} 局对局未同步到此账号', { n: held })}>
          <div style={{ display: 'flex' }}>
            <STChoice selected={false} disabled={syncing} onClick={() => uploadOthers()}><span style={rounded(16, 800)}>{t('同步到此账号')}</span></STChoice>
          </div>
        </STRow>
      ) : null}
    </>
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
      {/* 不用 <input>：不让浏览器当成登录框弹出钥匙串，也不挡中文输入法的候选词 */}
      <PlainTextArea singleLine value={name} onChange={setName} maxLength={20} enterKeyHint="done" onEnter={() => { if (ready && !busy) void submit() }} placeholder={t('新用户名')} style={field} />
      <div style={{ ...rounded(13), color: dim(60) }}>{t('2 到 20 个字，别人看到的是这个名字。')}</div>
      {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
      <div style={{ display: 'flex' }}>
        <STChoice selected disabled={busy || !ready} onClick={() => { void submit() }}><span style={rounded(16, 800)}>{busy ? t('请稍等…') : t('保存用户名')}</span></STChoice>
      </div>
    </form>
  )
}
