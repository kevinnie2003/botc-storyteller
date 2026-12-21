// 账号：用 Google 账号或邮箱验证码登录（account/GoogleButton.tsx、EmailLogin.tsx），登录口令存在这台设备的 localStorage（说书人页和玩家页是同一个网址，登录一次两边都算）。
// 接口在中转上，见 relay/src/accountRoutes.ts
import { create } from 'zustand'
import { relayURL } from './relay'
import { playerPushEndpoint } from './push'
import { lang, t } from '../i18n'
import type { AccountUser, AchievementNote, AuthResult, PlayRecord, FinalInfo, FriendInfo, FriendRequest, FriendStats, HostedGame } from './protocol'
import { HOME, shareURL } from '../site'

const TOKEN_KEY = 'AccountToken'
const USER_KEY = 'AccountUser'

interface AccountState {
  token: string
  user: AccountUser | null
}

function readSession(): AccountState {
  try {
    const token = localStorage.getItem(TOKEN_KEY) ?? ''
    const user = JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as AccountUser | null
    return token && user ? { token, user } : { token: '', user: null }
  } catch {
    return { token: '', user: null }
  }
}

export const useAccount = create<AccountState>(() => readSession())

function saveSession(token: string, user: AccountUser | null) {
  try {
    if (token && user) {
      localStorage.setItem(TOKEN_KEY, token)
      localStorage.setItem(USER_KEY, JSON.stringify(user))
    } else {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
    }
  } catch { /* 存不了就算了 */ }
  useAccount.setState({ token: token && user ? token : '', user: token && user ? user : null })
}

/** 只在这台设备上退出（口令过期了） */
function clearSession() { saveSession('', null) }

export const accountToken = () => useAccount.getState().token
export const accountAvailable = () => !!relayURL()

/** 调账号接口；出错时抛出可以直接给用户看的错误 */
/** 中转回了一个错误（status 是 HTTP 状态）；连不上中转的是普通的 Error */
export class AccountError extends Error {
  readonly status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

export async function accountAPI<T>(path: string, init: { method?: string; body?: unknown; raw?: string } = {}): Promise<T> {
  const base = relayURL()
  if (!base) throw new Error(t('联机服务未配置，暂时无法使用账号'))
  const token = accountToken()
  let res: Response
  try {
    res = await fetch(`${base}${path}`, {
      method: init.method ?? (init.body !== undefined || init.raw !== undefined ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
    })
  } catch {
    throw new Error(t('网络连接失败，请稍后再试'))
  }
  if (res.status === 401 && path.startsWith('/me')) {
    clearSession()
    throw new AccountError(t('登录过期了，请重新登录'), 401)
  }
  const text = await res.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const error = (data as { error?: string } | null)?.error
    throw new AccountError(error ? t(error) : t('出错了（{status}）', { status: res.status }), res.status)
  }
  return data as T
}

/** “用 Google 账号登录”的客户端 ID（Google Cloud 项目 storyteller-login，公开的，不是密钥；中转那边在 relay/wrangler.jsonc 里也有一份） */
export const GOOGLE_CLIENT_ID = '714189807838-ffha35a6tflfl7a9emhq8hu3hr6849i9.apps.googleusercontent.com'

/** Google 登录拿到的凭证交给中转，换成我们自己的登录口令。第一次登录会新建账号（newUser） */
export async function googleSignIn(credential: string): Promise<AuthResult & { newUser?: boolean }> {
  const r = await accountAPI<AuthResult & { newUser?: boolean }>('/auth/google', { body: { credential } })
  saveSession(r.token, r.user)
  return r
}

/** 通过 Apple 登录（iOS App）：和 Google 一样换成我们自己的登录口令。name 是 Apple 第一次登录时给的名字 */
export async function appleSignIn(credential: string, name?: string): Promise<AuthResult & { newUser?: boolean }> {
  const r = await accountAPI<AuthResult & { newUser?: boolean }>('/auth/apple', { body: { credential, name } })
  saveSession(r.token, r.user)
  return r
}

/** 已有的账号绑定 Apple，以后在 iPhone 上点“通过 Apple 登录”进的也是它 */
export async function linkApple(credential: string) {
  const user = await accountAPI<AccountUser>('/me/apple', { body: { credential } })
  saveSession(accountToken(), user)
}

/** 用邮箱登录的账号绑定 Google，以后两种都能登录 */
export async function linkGoogle(credential: string) {
  const user = await accountAPI<AccountUser>('/me/google', { body: { credential } })
  saveSession(accountToken(), user)
}

let emailOn: Promise<boolean> | null = null
/** 中转能不能发登录验证码（没设发邮件的密钥、旧版中转都不能）。问到了就记着，没网下次再问 */
export function emailAvailable(): Promise<boolean> {
  emailOn ??= accountAPI<{ on?: boolean }>('/auth/email').then((r) => r?.on === true, (e) => { if (!(e instanceof AccountError)) emailOn = null; return false })
  return emailOn
}

/** 发验证码到这个邮箱，返回验证时要带的编号。bind：给登录着的账号绑定邮箱 */
export async function sendEmailCode(email: string, bind: boolean): Promise<string> {
  return (await accountAPI<{ id: string }>(bind ? '/me/email' : '/auth/email', { body: { email, lang } })).id
}

/** 验证码对了就登录（或绑定）。返回是不是刚新建的账号 */
export async function verifyEmailCode(id: string, code: string, bind: boolean): Promise<boolean> {
  if (bind) {
    saveSession(accountToken(), await accountAPI<AccountUser>('/me/email/verify', { body: { id, code } }))
    return false
  }
  const r = await accountAPI<AuthResult & { newUser?: boolean }>('/auth/email/verify', { body: { id, code } })
  saveSession(r.token, r.user)
  return !!r.newUser
}

export async function logout() {
  try { await accountAPI('/auth/logout', { body: { endpoint: await playerPushEndpoint() } }) } catch { /* 退不掉也照样清掉本机的 */ }
  clearSession()
}

/** 退出所有设备（丢了手机时用）：别的设备上的登录也失效 */
export async function logoutAll() {
  await accountAPI('/auth/logout-all', { method: 'POST' })
  clearSession()
}

/** 改用户名 */
export async function changeUsername(username: string) {
  const user = await accountAPI<AccountUser>('/me/username', { body: { username } })
  saveSession(accountToken(), user)
}

/** 隐藏或显示自己的战绩（记在账号上，换设备也一样；战绩照样记） */
export async function setHideStats(hide: boolean) {
  const user = await accountAPI<AccountUser>('/me/prefs', { body: { hideStats: hide } })
  saveSession(accountToken(), user)
}

/** 不给好友看我的战绩 */
export async function setPrivateStats(hide: boolean) {
  const user = await accountAPI<AccountUser>('/me/prefs', { body: { privateStats: hide } })
  saveSession(accountToken(), user)
}

/** 换头像（null：不用头像，显示名字第一个字） */
export async function setAvatar(avatar: string | null) {
  const user = await accountAPI<AccountUser>('/me/prefs', { body: { avatar } })
  saveSession(accountToken(), user)
}

/** 好友：一起玩过一局的自动互相加上（说书人和登录了的玩家），也能打开别人的好友链接加 */
export const fetchFriends = () => accountAPI<FriendInfo[]>('/me/friends')
export const addFriend = (id: string) => accountAPI<FriendInfo>('/me/friends', { body: { id } })
/** 别人在社区里点我的名字发的好友申请；同意了两边加上，忽略了不再提醒 */
export const fetchFriendRequests = () => accountAPI<FriendRequest[]>('/me/friends/requests')
export const answerFriendRequest = (id: string, accept: boolean) => accountAPI<{ ok: true }>(`/me/friends/requests/${encodeURIComponent(id)}/${accept ? 'accept' : 'ignore'}`, { method: 'POST' })
/** 邀请好友进我现在在的房间：推送到他开着通知的手机上，sent 是推到了几台（0 是他没开通知） */
export const inviteFriend = (id: string) => accountAPI<{ sent: number }>(`/me/friends/${encodeURIComponent(id)}/invite`, { method: 'POST' })
export const removeFriend = (id: string) => accountAPI<{ ok: true }>(`/me/friends/${encodeURIComponent(id)}/remove`, { method: 'POST' })
export const fetchFriendStats = (id: string) => accountAPI<FriendStats>(`/me/friends/${encodeURIComponent(id)}/plays`)
/** 好友链接打开时显示是谁 */
export const lookupUser = (id: string) => accountAPI<{ id: string; name: string }>(`/me/users/${encodeURIComponent(id)}`)
/** 我的好友链接：别人打开（登录了）就能加我为好友 */
export const friendLink = (id: string) => shareURL(`${HOME}me/?friend=${encodeURIComponent(id)}`)

export async function deleteAccount() {
  await accountAPI('/me/delete', { method: 'POST' })
  clearSession()
}

export const fetchPlays = () => accountAPI<PlayRecord[]>('/me/plays')
/** 战绩里一局的复盘：和结算页一样的时间线和 AI 复盘 */
/** 说书人战绩：同步上来的每一局的摘要 */
export const fetchHosted = () => accountAPI<HostedGame[]>('/me/hosted')
/** 算说书人战绩的统计、成就用的：去掉设了不计入的局 */
export const counted = <T extends { hidden?: boolean }>(list: T[]): T[] => list.filter((x) => !x.hidden)
/** 不计入（或恢复计入）说书人战绩里的一局；改完发 plays-changed，账号页重新读 */
export const setHostedHidden = (id: string, hidden: boolean) => accountAPI<{ ok: true }>(`/me/hosted/${encodeURIComponent(id)}/hidden`, { body: { hidden } })
export const fetchPlayDetail = (gameId: string) => accountAPI<FinalInfo>(`/me/plays/${encodeURIComponent(gameId)}`)
/** 一局里登录了的各座位按现在的规则新达成的成就（中转按他们的战绩现算，不用登录）：座位从 0 开始 */
// 带上这台设备的时差：早鸟、夜猫子这类按本地时间算（中转在 UTC）
export const fetchEndNotes = (gameId: string) => accountAPI<{ seats: Record<string, AchievementNote[]> }>(`/plays/${encodeURIComponent(gameId)}/achievements?tz=${new Date().getTimezoneOffset()}`)

/** 打开页面时确认一下登录还有效（换了用户名之类的也跟着更新） */
export async function refreshAccount() {
  if (!accountToken()) return
  try {
    const user = await accountAPI<AccountUser>('/me')
    saveSession(accountToken(), user)
  } catch { /* 没网就先用本机记着的 */ }
}
