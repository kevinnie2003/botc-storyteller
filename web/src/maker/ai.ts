// 剧本工坊里的 AI：照能力写夜晚提示和提醒标记；用 OpenAI 画角色图标和 logo，没有 OpenAI 的 Key 就给提示词让作者自己去画
import { t } from '../i18n'
import { aiRequestJSON, isObject, str, strings } from '../ai/common'
import { AIError } from '../ai/client'
import { runAIJob } from '../ai/jobs'
import { aiProviders, AISettings } from '../ai/providers'
import { shrinkImage } from '../game/shrinkIcons'
import { shrinkLogo } from '../game/shrinkLogo'
import { updateDraft } from './store'
import { endOfNight, type Draft, type DraftRole } from './draft'
import { teamTitle } from './roleNames'
import { fillSystem } from './prompts'

/** 同一个剧本同时只跑一个“补全角色”（一个角色的和全部的是同一个名字，免得两个一起改） */
export const fillJobName = (draftId: string) => `maker-fill-${draftId}`
export const imageJobName = (draftId: string, target: string) => `maker-image-${draftId}-${target}`


function fillUser(draft: Draft, roles: DraftRole[]): string {
  const others = draft.roles.filter((r) => !roles.includes(r) && r.name.trim()).map((r) => `${r.name.trim()}（${teamTitle(r.team)}）：${r.ability.trim()}`)
  return [
    `剧本：${draft.name.trim() || '未命名'}`, // i18n-ignore 发给 AI 的话
    others.length ? `剧本里的其他角色（参考，不用写）：\n${others.join('\n')}` : '', // i18n-ignore 发给 AI 的话
    `要补全的角色：\n${roles.map((r) => `${r.name.trim()}（${teamTitle(r.team)}）：${r.ability.trim()}`).join('\n')}`, // i18n-ignore 发给 AI 的话
  ].filter(Boolean).join('\n\n')
}

/** 哪些角色可以让 AI 补：写了名字和能力的 */
export const fillable = (r: DraftRole) => r.name.trim() !== '' && r.ability.trim() !== ''

/**
 * 让 AI 补全几个角色：只填空着的提示和标记，作者自己写了的不动；AI 说要唤醒、还没开的打开（排在这一晚最后）。
 * 返回补了几个角色，没成是 undefined（错误在任务状态里）
 */
export function aiFillRoles(draft: Draft, keys: string[]): Promise<number | undefined> {
  const roles = draft.roles.filter((r) => keys.includes(r.key) && fillable(r))
  if (!roles.length) return Promise.resolve(0)
  return runAIJob(fillJobName(draft.id), draft.id, { title: t('AI 补全角色') }, async (io) => {
    const object = await aiRequestJSON(fillSystem, fillUser(draft, roles), t('正在写提示和标记…'), io, 'medium')
    const items = Array.isArray(object.roles) ? object.roles.filter(isObject) : []
    const byName = new Map(items.map((x) => [str(x.name).trim(), x]))
    let filled = 0
    updateDraft(draft.id, (d) => ({
      ...d,
      // 一个一个往后排：前面刚补上的也算进去，不然几个角色的位置一样，之后拖不动
      roles: d.roles.reduce<DraftRole[]>((now, r, i) => {
        const x = roles.some((o) => o.key === r.key) ? byName.get(r.name.trim()) : undefined
        if (!x) return now
        filled++
        const next = { ...r }
        if (x.firstNight === true && next.firstAt === null) next.firstAt = endOfNight(now, true)
        if (x.otherNight === true && next.otherAt === null) next.otherAt = endOfNight(now, false)
        if (!next.firstNightReminder.trim()) next.firstNightReminder = str(x.firstNightReminder).trim()
        if (!next.otherNightReminder.trim()) next.otherNightReminder = str(x.otherNightReminder).trim()
        if (!next.reminders.length) next.reminders = strings(x.reminders).map((s) => s.trim()).filter(Boolean).slice(0, 8)
        if (!next.remindersGlobal.length) next.remindersGlobal = strings(x.remindersGlobal).map((s) => s.trim()).filter(Boolean).slice(0, 4)
        if (x.setup === true) next.setup = true
        return now.map((o, k) => (k === i ? next : o))
      }, d.roles),
    }))
    if (!filled) throw new AIError('badFormat', t('没有认出要补的角色，请再试一次'))
    return filled
  })
}

// —— 画图 ——

const openAI = () => aiProviders.find((p) => p.id === 'openai')!
/** 填了 OpenAI 的 Key 才能直接画（别的服务商的 Key 画不了图） */
export const canDraw = () => AISettings.apiKey(openAI()) !== ''
/** OpenAI 的画图模型 */
const IMAGE_MODEL = 'gpt-image-2'

const goodTeams = ['townsfolk', 'outsider']
const palette = (team: string) =>
  goodTeams.includes(team) ? 'deep blue and teal ink tones'
    : team === 'minion' || team === 'demon' ? 'deep crimson and black ink tones'
      : team === 'traveler' ? 'half blue, half crimson ink tones'
        : 'muted gold and sepia ink tones'

/** 角色图标的提示词：英文写，各家画图工具都认 */
export function iconPrompt(role: DraftRole): string {
  return [
    `Icon for a character in a social deduction board game set in a gothic medieval village. Character name: "${role.name.trim()}".`,
    role.ability.trim() ? `What the character does: ${role.ability.trim()}` : '',
    `Draw one single symbolic object or creature that hints at this ability, centered, filling most of the frame. Hand-drawn ink illustration with light watercolor, ${palette(role.team)}, clean silhouette that stays readable at 48 pixels.`,
    'Transparent background. No text, no letters, no frame, no circle token border, no human portrait.',
  ].filter(Boolean).join('\n')
}

/** 剧本 logo 的提示词 */
export function logoPrompt(draft: Draft): string {
  const name = draft.name.trim() || 'Untitled'
  const demons = draft.roles.filter((r) => r.team === 'demon' && r.name.trim()).map((r) => r.name.trim())
  return [
    `Title logo for a board game script called "${name}". Render the title text exactly as written: "${name}" (keep the original language and characters).`,
    'Decorative gothic lettering with ink and gold leaf details, wide horizontal layout, the text is the main element, a small ornament may sit behind it.',
    demons.length ? `Mood hint: the villains are ${demons.join(', ')}.` : '',
    'Transparent background. No other words.',
  ].filter(Boolean).join('\n')
}

/** 用 OpenAI 画一张；返回缩小好的 data: 网址 */
export function aiDraw(draftId: string, target: string, prompt: string, logo: boolean): Promise<string | undefined> {
  return runAIJob(imageJobName(draftId, target), prompt, { title: logo ? t('AI 画 logo') : t('AI 画图标') }, async (io) => {
    io.progress(t('正在画…'))
    const p = openAI()
    const base = AISettings.baseURL(p).replace(/\/+$/, '')
    let response: Response
    try {
      response = await fetch(`${base}/images/generations`, {
        method: 'POST',
        signal: io.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AISettings.apiKey(p)}` },
        body: JSON.stringify({ model: IMAGE_MODEL, prompt, n: 1, size: logo ? '1536x1024' : '1024x1024', background: 'transparent', output_format: 'png', quality: 'medium' }),
      })
    } catch (e) {
      if (io.signal.aborted) throw e
      throw new AIError('network', t('连接 OpenAI 失败，请检查网络'))
    }
    const raw = await response.text()
    let json: unknown = null
    try { json = JSON.parse(raw) } catch { /* 下面按出错处理 */ }
    if (!response.ok) {
      const err = isObject(json) && isObject(json.error) ? str(json.error.message) : raw.slice(0, 200)
      throw new AIError('http', err, response.status)
    }
    const data = isObject(json) && Array.isArray(json.data) ? json.data.filter(isObject) : []
    const b64 = data.length ? str(data[0].b64_json) : ''
    if (!b64) throw new AIError('empty')
    io.progress(t('正在缩小…'))
    const url = `data:image/png;base64,${b64}`
    const small = logo ? await shrinkLogo(url) : await shrinkImage(url).catch(() => '')
    if (!small) throw new AIError('badFormat', t('图片读不出来'))
    return small
  })
}

/** 复制提示词 */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}
