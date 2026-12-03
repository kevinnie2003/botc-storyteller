// 账号：用户名加密码，登录口令存在这台设备的 localStorage（说书人页和玩家页是同一个网址，登录一次两边都算）。
// 接口在中转上，见 relay/src/accountRoutes.ts
import { create } from 'zustand'
import { relayURL } from './relay'
import type { AccountUser, AuthResult, PlayRecord } from './protocol'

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
export async function accountAPI<T>(path: string, init: { method?: string; body?: unknown; raw?: string } = {}): Promise<T> {
  const base = relayURL()
  if (!base) throw new Error('联机服务未配置，暂时无法使用账号')
  const token = accountToken()
  let res: Response
  try {
    res = await fetch(`${base}${path}`, {
      method: init.method ?? (init.body !== undefined || init.raw !== undefined ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
    })
  } catch {
    throw new Error('网络连接失败，请稍后再试')
  }
  if (res.status === 401 && path.startsWith('/me')) {
    clearSession()
    throw new Error('登录过期了，请重新登录')
  }
  const text = await res.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error || `出错了（${res.status}）`)
  return data as T
}

async function signIn(path: string, body: Record<string, string>): Promise<AuthResult> {
  const r = await accountAPI<AuthResult>(path, { body })
  saveSession(r.token, r.user)
  return r
}

export const register = (username: string, password: string) => signIn('/auth/register', { username, password })
export const login = (username: string, password: string) => signIn('/auth/login', { username, password })
/** 忘了密码：用恢复码重设，返回新的恢复码 */
export const resetPassword = (username: string, recoveryCode: string, password: string) => signIn('/auth/reset', { username, recoveryCode, password })

export async function logout() {
  try { await accountAPI('/auth/logout', { method: 'POST' }) } catch { /* 退不掉也照样清掉本机的 */ }
  clearSession()
}

export async function changePassword(oldPassword: string, password: string) {
  const r = await accountAPI<AuthResult>('/me/password', { body: { oldPassword, password } })
  saveSession(r.token, r.user)
}

/** 改用户名：之后登录用新的名字 */
export async function changeUsername(username: string) {
  const user = await accountAPI<AccountUser>('/me/username', { body: { username } })
  saveSession(accountToken(), user)
}

export async function deleteAccount(password: string) {
  await accountAPI('/me/delete', { body: { password } })
  clearSession()
}

export const fetchPlays = () => accountAPI<PlayRecord[]>('/me/plays')

/** 打开页面时确认一下登录还有效（换了用户名之类的也跟着更新） */
export async function refreshAccount() {
  if (!accountToken()) return
  try {
    const user = await accountAPI<AccountUser>('/me')
    saveSession(accountToken(), user)
  } catch { /* 没网就先用本机记着的 */ }
}
