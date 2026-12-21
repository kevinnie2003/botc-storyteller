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
  if (text.length > MAX_AUDIO + 4000) return json({ error: '这一段太长了' }, 413)
  let b: Body
  try { b = JSON.parse(text) as Body } catch { return json({ error: '格式不对' }, 400) }
  const audio = typeof b.audio === 'string' ? b.audio : ''
  if (!audio || audio.length > MAX_AUDIO || !/^[A-Za-z0-9+/=]+$/.test(audio.slice(0, 200))) return json({ error: '格式不对' }, 400)

  // 认人
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const room = typeof b.room === 'string' ? b.room.trim().toUpperCase().slice(0, 8) : ''
  let key = ''
  if (room && token && await env.ROOM.get(env.ROOM.idFromName(room)).isHost(token)) key = `r:${room}`
  else {
    const user = await viewerOf(request, env)
    if (user) key = `u:${user.id}`
  }
  if (!key) return json({ error: '开房间或登录后才能转文字' }, 401)

  const seconds = Math.ceil(Math.max(1, Math.min(MAX_SECONDS, typeof b.seconds === 'number' && Number.isFinite(b.seconds) ? b.seconds : MAX_SECONDS)))
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  const left = await accounts.asrUse(key, seconds, ASR_LIMITS)
  if (left === null) return json({ error: '今天的转文字额度用完了，明天再试', code: 'quota' }, 429)

  const lang = b.lang === 'en' ? 'en' : 'zh'
  const prompt = promptOf(lang, typeof b.prompt === 'string' ? b.prompt.slice(0, 400) : '')
  try {
    let out: { text?: string }
    if (env.ASR_FAKE) out = { text: `转好了 ${seconds} 秒` }
    else if (!env.AI) throw new Error('没有 AI 绑定')
    else out = await env.AI.run(ASR_MODEL, {
      audio, language: lang, initial_prompt: prompt,
      // 先过一遍人声检测，安静的地方不转；不接着上一段的文字写，免得一句幻觉一直重复下去
      vad_filter: true, condition_on_previous_text: false,
    }) as { text?: string }
    return json({ text: String(out.text ?? '').trim(), left: Math.floor(left / 60) })
  } catch (e) {
    await accounts.asrUse(key, -seconds, ASR_LIMITS)
    console.error('transcribe', String(e))
    // 认不出格式的、AI 暂时不能用的都在这里：网页换成 WAV 再试一次，还不行就跳过这一段
    return json({ error: '这一段没转出来', code: 'ai' }, 502)
  }
}
