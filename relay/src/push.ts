// Web Push：给玩家手机推一条通知（RFC 8291 加密 + RFC 8292 VAPID），只用 WebCrypto。
// iOS、安卓 App 收的是 Firebase Cloud Messaging（FCM 替我们转给苹果的 APNs；Workers 的 fetch 发不了 APNs 要的 HTTP/2）：
// 订阅是 { endpoint: 'fcm:<token>', fcm: token }，发的时候用服务账号（secret FCM_SERVICE_ACCOUNT，Firebase 后台下载的 JSON）换访问口令
import type { PushSub } from '../../web/src/net/protocol'

const enc = new TextEncoder()

/** 只往这几家浏览器的推送服务发，别的地址一律不发 */
const PUSH_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com']

/** App 的 FCM 订阅：token 是 Firebase 给这台设备的 */
const isFcm = (sub: PushSub): sub is PushSub & { fcm: string } => typeof sub.fcm === 'string'

export function pushAllowed(sub: PushSub): boolean {
  if (isFcm(sub)) return /^[\w:.-]{20,4096}$/.test(sub.fcm) && sub.endpoint === `fcm:${sub.fcm}`
  try {
    const url = new URL(sub.endpoint)
    if (url.protocol !== 'https:' || sub.endpoint.length > 1000) return false
    if (!PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) return false
    return typeof sub.keys?.p256dh === 'string' && typeof sub.keys?.auth === 'string'
      && sub.keys.p256dh.length < 200 && sub.keys.auth.length < 100
  } catch {
    return false
  }
}

function b64u(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function unb64u(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) { out.set(p, i); i += p.length }
  return out
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** aes128gcm 加密（RFC 8291） */
export async function encryptPayload(sub: PushSub, payload: Uint8Array): Promise<Uint8Array> {
  const uaPublic = unb64u(sub.keys.p256dh)
  const auth = unb64u(sub.keys.auth)
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey) as ArrayBuffer)
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as unknown as SubtleCryptoDeriveKeyAlgorithm, local.privateKey, 256))
  const ikm = await hkdf(auth, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, new Uint8Array([2]))))
  const header = new Uint8Array(16 + 4 + 1 + asPublic.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = asPublic.length
  header.set(asPublic, 21)
  return concat(header, cipher)
}

async function vapid(endpoint: string, publicKey: string, privateJwk: string): Promise<string> {
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64u(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 3600,
    sub: 'https://tridentbotc.com/',
  })))
  const key = await crypto.subtle.importKey('jwk', JSON.parse(privateJwk) as JsonWebKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${claims}`))
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${publicKey}`
}

/** FCM 服务账号（Firebase 后台“服务账号”下载的 JSON 里要的几项） */
interface ServiceAccount { project_id: string; client_email: string; private_key: string }
let fcmAccount: ServiceAccount | null = null
let fcmToken: { value: string; until: number } | null = null

/** 每个入口（Worker、各个 Durable Object）拿到 env 时调用一次：有 FCM_SERVICE_ACCOUNT 才能给 App 推送 */
export function configureFcm(json: string | undefined) {
  if (!json || fcmAccount) return
  try {
    const a = JSON.parse(json) as ServiceAccount
    if (a.project_id && a.client_email && a.private_key) fcmAccount = a
  } catch { console.error('FCM_SERVICE_ACCOUNT 不是 JSON') }
}

const pemBytes = (pem: string) => unb64u(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '').replace(/\+/g, '-').replace(/\//g, '_'))

/** 用服务账号换 Google 的访问口令（OAuth 2.0 JWT bearer），一小时有效，提前 5 分钟换 */
async function fcmAccessToken(a: ServiceAccount): Promise<string> {
  if (fcmToken && fcmToken.until > Date.now()) return fcmToken.value
  const now = Math.floor(Date.now() / 1000)
  const head = b64u(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })))
  const claims = b64u(enc.encode(JSON.stringify({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })))
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(a.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${head}.${claims}`))
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${head}.${claims}.${b64u(sig)}`,
  })
  if (!res.ok) throw new Error(`FCM 口令 ${res.status}`)
  const r = await res.json() as { access_token: string; expires_in?: number }
  fcmToken = { value: r.access_token, until: Date.now() + ((r.expires_in ?? 3600) - 300) * 1000 }
  return r.access_token
}

/** FCM HTTP v1 要发的内容：系统通知（标题、正文），点开时 App 按 data.url 打开对应的页面 */
export function fcmMessage(token: string, message: { title: string; body: string; url?: string; tag?: string }) {
  return {
    message: {
      token,
      notification: { title: message.title, ...(message.body ? { body: message.body } : {}) },
      data: { ...(message.url ? { url: message.url } : {}), ...(message.tag ? { tag: message.tag } : {}) },
      android: { priority: 'high', notification: { ...(message.tag ? { tag: message.tag } : {}), sound: 'default' } },
      apns: { headers: { 'apns-priority': '10' }, payload: { aps: { sound: 'default', ...(message.tag ? { 'thread-id': message.tag } : {}) } } },
    },
  }
}

async function sendFcm(token: string, message: { title: string; body: string; url?: string; tag?: string }): Promise<boolean> {
  const a = fcmAccount
  if (!a) return false
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${a.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await fcmAccessToken(a)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(fcmMessage(token, message)),
  })
  if (res.ok) return false
  const text = await res.text().catch(() => '')
  console.log('fcm status', res.status, text.slice(0, 300))
  // 设备卸载了 App、换了 token：UNREGISTERED（404）。token 本身不对：INVALID_ARGUMENT 里说 registration token
  return res.status === 404 || /UNREGISTERED/.test(text) || (res.status === 400 && /registration token/i.test(text))
}

/** 发一条推送。返回 true 表示这个订阅已经失效（该删了） */
export async function sendPush(sub: PushSub, message: { title: string; body: string; url?: string; tag?: string }, publicKey: string, privateJwk: string): Promise<boolean> {
  if (isFcm(sub)) return sendFcm(sub.fcm, message)
  const body = await encryptPayload(sub, enc.encode(JSON.stringify(message)))
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapid(sub.endpoint, publicKey, privateJwk),
      TTL: '600',
      Urgency: 'high',
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
    },
    body,
  })
  if (!res.ok) console.log('push status', res.status, await res.text().catch(() => ''))
  return res.status === 404 || res.status === 410
}
