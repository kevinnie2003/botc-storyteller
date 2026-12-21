// AI 提供商、设置和密钥存储
//
// 存在浏览器的 localStorage 里。键名：
//   ai.providerID        当前选的提供商 id，默认 "anthropic"
//   ai.model.<id>        这个提供商选的模型 ID，空就用默认模型列表的第一个
//   ai.baseURL.<id>      这个提供商的接口地址，空就用默认地址
//   ai.apiKey.<id>       这个提供商的 API Key（只存在这个浏览器里，请求直接从浏览器发给提供商）
//   ai.voice.engine      录公聊转文字用谁：relay（联机服务，Cloudflare，免费）或 gpt（OpenAI，用 ai.apiKey.openai）；
//                        没选过时填了 OpenAI 的 Key 就是 gpt（2026-12-21 先上线的是这样，免得改了以后突然不用 GPT 了）
//   ai.lastBadReply      最近一次解析失败的模型原文，方便排查（对应 iPad 的 ai-last-bad-reply.txt）
// 值都是原样的字符串，不是 JSON。
import { create } from 'zustand'
import { t } from '../i18n'

export type AIAPIStyle = 'anthropic' | 'openAI'

export interface AIProvider {
  id: string
  name: string
  style: AIAPIStyle
  defaultBaseURL: string
  defaultModels: string[]
  usesMaxCompletionTokens?: boolean
  /** 在哪个网页创建 Key */
  keyURL?: string
  note?: string
}

export const aiProviders: AIProvider[] = [
  {
    id: 'anthropic', name: 'Claude (Anthropic)', style: 'anthropic',
    defaultBaseURL: 'https://api.anthropic.com',
    defaultModels: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'],
    keyURL: 'https://platform.claude.com/settings/keys',
  },
  {
    id: 'deepseek', name: 'DeepSeek', style: 'openAI',
    defaultBaseURL: 'https://api.deepseek.com',
    defaultModels: ['deepseek-v4-pro', 'deepseek-flash'],
    keyURL: 'https://platform.deepseek.com/api_keys',
  },
  {
    id: 'openai', name: 'OpenAI', style: 'openAI',
    defaultBaseURL: 'https://api.openai.com/v1',
    defaultModels: [], usesMaxCompletionTokens: true,
    keyURL: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'gemini', name: 'Gemini (Google)', style: 'openAI',
    defaultBaseURL: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModels: [],
    keyURL: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'qwen', name: t('通义千问 (阿里云百炼)'), style: 'openAI',
    defaultBaseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModels: [],
    keyURL: 'https://bailian.console.aliyun.com',
  },
  {
    id: 'moonshot', name: t('Kimi (月之暗面)'), style: 'openAI',
    defaultBaseURL: 'https://api.moonshot.cn/v1',
    defaultModels: [],
    keyURL: 'https://platform.moonshot.cn/console/api-keys',
  },
  {
    id: 'zhipu', name: t('智谱 GLM'), style: 'openAI',
    defaultBaseURL: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModels: [],
    keyURL: 'https://open.bigmodel.cn',
  },
  {
    id: 'openrouter', name: 'OpenRouter', style: 'openAI',
    defaultBaseURL: 'https://openrouter.ai/api/v1',
    defaultModels: [],
    keyURL: 'https://openrouter.ai/keys',
    note: t('可以用一个 Key 访问多家模型。'),
  },
  {
    id: 'custom', name: t('自定义 (OpenAI 兼容)'), style: 'openAI',
    defaultBaseURL: '',
    defaultModels: [],
    note: t('任何兼容 OpenAI Chat Completions 的服务，自己填接口地址和模型 ID。'),
  },
]

export interface AIConfig {
  provider: AIProvider
  baseURL: string
  apiKey: string
  model: string
}

function readKey(key: string): string {
  try { return localStorage.getItem(key) ?? '' } catch { return '' }
}

function writeKey(key: string, value: string): boolean {
  try {
    if (value === '') localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

interface AISettingsState {
  providerID: string
  /** 每次改了模型、地址、Key 就加一，让用到的界面重画 */
  version: number
  setProviderID: (id: string) => void
}

export const useAISettings = create<AISettingsState>((set) => ({
  providerID: readKey('ai.providerID') || 'anthropic',
  version: 0,
  setProviderID: (id) => {
    writeKey('ai.providerID', id)
    set((s) => ({ providerID: id, version: s.version + 1 }))
  },
}))

const bump = () => useAISettings.setState((s) => ({ version: s.version + 1 }))

/** 录公聊转文字用谁（和上面写复盘、配版的 AI 分开设，2026-12-21 用户要的） */
export type VoiceEngine = 'relay' | 'gpt'
export const openAIProvider = () => aiProviders.find((p) => p.id === 'openai')!
export const VoiceSettings = {
  get engine(): VoiceEngine {
    const v = readKey('ai.voice.engine')
    return v === 'gpt' || v === 'relay' ? v : readKey('ai.apiKey.openai') !== '' ? 'gpt' : 'relay'
  },
  setEngine(v: VoiceEngine) {
    writeKey('ai.voice.engine', v)
    bump()
  },
  /** 选了 GPT 而且填了 OpenAI 的 Key */
  get usesGPT(): boolean {
    return this.engine === 'gpt' && readKey('ai.apiKey.openai') !== ''
  },
}

/** 全站共用的一份 AI 设置 */
export const AISettings = {
  get providerID() { return useAISettings.getState().providerID },
  set providerID(id: string) { useAISettings.getState().setProviderID(id) },

  get provider(): AIProvider {
    const id = useAISettings.getState().providerID
    return aiProviders.find((p) => p.id === id) ?? aiProviders[0]
  },

  model(p: AIProvider): string {
    const saved = readKey(`ai.model.${p.id}`)
    return saved === '' ? (p.defaultModels[0] ?? '') : saved
  },
  setModel(value: string, p: AIProvider) {
    writeKey(`ai.model.${p.id}`, value.trim())
    bump()
  },

  baseURL(p: AIProvider): string {
    const saved = readKey(`ai.baseURL.${p.id}`)
    return saved === '' ? p.defaultBaseURL : saved
  },
  setBaseURL(value: string, p: AIProvider) {
    writeKey(`ai.baseURL.${p.id}`, value.trim())
    bump()
  },

  apiKey(p: AIProvider): string {
    return readKey(`ai.apiKey.${p.id}`)
  },
  setAPIKey(value: string, p: AIProvider): boolean {
    const ok = writeKey(`ai.apiKey.${p.id}`, value.trim())
    bump()
    return ok
  },

  get config(): AIConfig {
    const p = this.provider
    return { provider: p, baseURL: this.baseURL(p), apiKey: this.apiKey(p), model: this.model(p) }
  },

  get isConfigured(): boolean {
    const c = this.config
    return c.apiKey !== '' && c.model !== '' && c.baseURL !== ''
  },
}

/** 把最近一次解析失败的原文存下来 */
export function aiSaveFailedReply(reply: string) {
  writeKey('ai.lastBadReply', reply)
}
