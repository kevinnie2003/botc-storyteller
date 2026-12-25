// 说书人白天录的公聊转成文字（网页 web/src/online/recorder.ts 每 30 秒传一段）。
// 用 Cloudflare 自带的 Whisper（wrangler.jsonc 的 ai 绑定），音频转完就扔，不存。
// 每天有免费额度（大约 214 分钟，UTC 零点重置），全站自己限到 200 分钟（留一点余量），谁用都算，用完就停，不会扣钱；不单独限哪个说书人（2026-12-21 用户定的）。
// 认人：开着房间的带房间号和说书人口令，没开房间的带登录口令；两样都没有的不给转（免得谁都能来用光额度）
import type { Env } from './index'
import { cors } from './index'
import { viewerOf } from './accountRoutes'

export const ASR_MODEL = '@cf/openai/whisper-large-v3-turbo'
/** 全站、每个说书人一天最多转几秒 */
export const ASR_LIMITS = { all: 200 * 60 }
/** 一段最长几秒、最大多少字（base64）：30 秒的 16k 单声道 WAV 大约 130 万字 */
const MAX_SECONDS = 40
const MAX_AUDIO = 2_000_000

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } })

interface Body { room?: unknown; audio?: unknown; seconds?: unknown; lang?: unknown; prompt?: unknown }

/** 给 Whisper 的提示：告诉它是简体中文的桌游发言，带上这局的角色名，认得准一些 */
function promptOf(lang: string, words: string): string {
  const head = lang === 'en'
    ? 'Players discussing a game of Blood on the Clocktower.'
    : '以下是简体中文的《血染钟楼》对局发言，玩家在讨论谁是恶魔。'
  return (words ? `${head} ${words}` : head).slice(0, 600)
}

export async function handleTranscribe(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ error: '不支持' }, 405)
  const text = await request.text()
  if (text.length > MAX_AUDIO + 4000) return json({ error: '音频片段过长' }, 413)
  let b: Body
  try { b = JSON.parse(text) as Body } catch { return json({ error: '格式不正确' }, 400) }
  const audio = typeof b.audio === 'string' ? b.audio : ''
  if (!audio || audio.length > MAX_AUDIO || !/^[A-Za-z0-9+/=]+$/.test(audio.slice(0, 200))) return json({ error: '格式不正确' }, 400)

  // 认人
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const room = typeof b.room === 'string' ? b.room.trim().toUpperCase().slice(0, 8) : ''
  let key = ''
  if (room && token && await env.ROOM.get(env.ROOM.idFromName(room)).isHost(token)) key = `r:${room}`
  else {
    const user = await viewerOf(request, env)
    if (user) key = `u:${user.id}`
  }
  if (!key) return json({ error: '请先开房间或登录后再使用转写' }, 401)

  const seconds = Math.ceil(Math.max(1, Math.min(MAX_SECONDS, typeof b.seconds === 'number' && Number.isFinite(b.seconds) ? b.seconds : MAX_SECONDS)))
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  const left = await accounts.asrUse(key, seconds, ASR_LIMITS)
  if (left === null) return json({ error: '今日转写额度已用完，请明天再试', code: 'quota' }, 429)

  const lang = b.lang === 'en' ? 'en' : 'zh'
  const prompt = promptOf(lang, typeof b.prompt === 'string' ? b.prompt.slice(0, 400) : '')
  try {
    let out: { text?: string }
    if (env.ASR_FAKE) out = { text: `转好了 ${seconds} 秒` }
    else if (!env.AI) throw new Error('没有 AI 绑定')
    else out = await env.AI.run(ASR_MODEL, {
      audio, language: lang, initial_prompt: prompt,
      // 不过人声检测：离得远、小声的人会被它当成没人说话（2026-12-23）。听到安静时编的话由 cleanTranscript 删。
      // 不接着上一段的文字写，免得一句幻觉一直重复下去
      vad_filter: false, condition_on_previous_text: false,
    }) as { text?: string }
    return json({ text: String(out.text ?? '').trim(), left: Math.floor(left / 60) })
  } catch (e) {
    await accounts.asrUse(key, -seconds, ASR_LIMITS)
    console.error('transcribe', String(e))
    // 认不出格式的、AI 暂时不能用的都在这里：网页换成 WAV 再试一次，还不行就跳过这一段
    return json({ error: '该段转写失败', code: 'ai' }, 502)
  }
}

// ——— 房间里录的（说书人的公聊、玩家的私聊）：中转统一转（index.ts 的 runTalk）———

/** OpenAI 转文字的模型（网页 online/recorder.ts 也用它）。gpt-4o-transcribe 这一代 2027-02-26 下线 */
export const GPT_MODEL = 'gpt-transcribe'
/** OpenAI 多久没回就算这次没成：不然一直等着，后面的录音全堵住 */
const GPT_TIMEOUT_MS = 90_000

/** badKey Key 不对，noMoney OpenAI 的余额用完了，quota 今天的免费额度用完了，format 这段录音它认不出来，other 别的（连不上、太忙），过一会儿再试 */
/** why 是 OpenAI 的原话（Key 打了码），记进站长后台的“出错”，不然只知道“没转出来”，查不出为什么 */
export type TalkResult = { text: string } | { error: 'badKey' | 'noMoney' | 'quota' | 'format' | 'other'; why?: string }

/** OpenAI 回的错是哪一种 */
export function gptError(status: number, body: string): 'badKey' | 'noMoney' | 'format' | 'other' {
  if (/insufficient_quota|billing_hard_limit|billing_not_active/.test(body)) return 'noMoney'
  // 403 里有一种是中转这台机器所在的地区不给用，不是 Key 的错
  if (status === 401 || (status === 403 && !/unsupported_country/.test(body))) return 'badKey'
  return status === 400 || status === 413 || status === 415 ? 'format' : 'other'
}

/** 一段录音交给 OpenAI 转 */
export async function gptTranscribe(env: Env, gpt: { key: string; languages: string[]; keywords: string[]; prompt: string }, audio: string, type: string, seconds: number): Promise<TalkResult> {
  if (env.ASR_FAKE) {
    const fake = ({ bad: 'badKey', broke: 'noMoney', down: 'other', fmt: 'format' } as const)[gpt.key.split('-')[0]]
    return fake ? { error: fake, why: '400 假的错' } : { text: `GPT 转好了 ${seconds} 秒` }
  }
  let bin: Uint8Array
  try { bin = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0)) } catch { return { error: 'format' } }
  const ext = type.includes('mp4') ? 'mp4' : type.includes('ogg') ? 'ogg' : type.includes('wav') ? 'wav' : 'webm'
  const form = new FormData()
  form.append('file', new Blob([bin], { type }), `talk.${ext}`)
  form.append('model', GPT_MODEL)
  form.append('response_format', 'json')
  for (const l of gpt.languages) form.append('languages[]', l)
  for (const k of gpt.keywords) form.append('keywords[]', k)
  if (gpt.prompt) form.append('prompt', gpt.prompt)
  try {
    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${gpt.key}` }, body: form, signal: AbortSignal.timeout(GPT_TIMEOUT_MS) })
    if (!res.ok) {
      const text = await res.text()
      console.error('talk gpt', res.status, text.slice(0, 300))
      const said = /"message":\s*"((?:[^"\\]|\\.)*)"/.exec(text)?.[1] ?? text
      return { error: gptError(res.status, text), why: `${res.status} ${said.replace(/sk-[\w*-]+/g, 'sk-***').slice(0, 200)}` }
    }
    const out = await res.json() as { text?: unknown }
    return { text: String(out.text ?? '').trim() }
  } catch (e) {
    console.error('talk gpt', String(e))
    return { error: 'other', why: String(e).replace(/sk-[\w*-]+/g, 'sk-***').slice(0, 200) }
  }
}

/** 说书人没给 GPT Key：用 Cloudflare 的 Whisper 转，占全站每天的免费额度（录音是网页换好的 16k WAV）。额度用完返回 quota */
export async function whisperTranscribe(env: Env, key: string, setup: { languages: string[]; keywords: string[] }, audio: string, type: string, seconds: number): Promise<TalkResult> {
  const sec = Math.ceil(Math.max(1, Math.min(MAX_SECONDS, seconds)))
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  try {
    if (await accounts.asrUse(key, sec, ASR_LIMITS) === null) return { error: 'quota' }
  } catch (e) {
    // 记额度的那边正在重启：当临时出错，过一会再试
    console.error('asrUse', String(e))
    return { error: 'other' }
  }
  const lang = setup.languages[0] === 'en' ? 'en' : 'zh'
  try {
    if (env.ASR_FAKE && !type.includes('wav')) throw new Error('认不出格式')
    if (env.ASR_FAKE) return { text: `转好了 ${sec} 秒` }
    if (!env.AI) throw new Error('没有 AI 绑定')
    const out = await env.AI.run(ASR_MODEL, {
      audio, language: lang, initial_prompt: promptOf(lang, setup.keywords.join('、').slice(0, 400)),
      // 同上，不过人声检测
      vad_filter: false, condition_on_previous_text: false,
    }) as { text?: string }
    return { text: String(out.text ?? '').trim() }
  } catch (e) {
    try { await accounts.asrUse(key, -sec, ASR_LIMITS) } catch { /* 退不回去就算了 */ }
    console.error('talk whisper', String(e))
    // 不是 WAV 的（用 GPT 时录的，后来改成了免费的）多半是认不出格式
    return { error: type.includes('wav') ? 'other' : 'format' }
  }
}
