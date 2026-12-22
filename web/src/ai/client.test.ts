// 发给 Claude 的请求：不认“思考强度”的旧型号不能带上，带上整个请求报错
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
const { buildAnthropicRequest } = await import('./client')

const effort = (model: string, stream: boolean) => {
  const cfg = { provider: 'anthropic', baseURL: 'https://api.anthropic.com', apiKey: 'k', model } as unknown as Parameters<typeof buildAnthropicRequest>[0]
  const r = buildAnthropicRequest(cfg, { system: '', messages: [], stream, effort: 'high', thorough: true } as unknown as Parameters<typeof buildAnthropicRequest>[1]) as unknown as { body: unknown }
  const body = (typeof r.body === 'string' ? JSON.parse(r.body) : r.body) as { output_config?: { effort: string } }
  return body.output_config?.effort
}

describe('思考强度', () => {
  it('新的型号带上，Haiku 4.5、Sonnet 4.5 和更早的不带', () => {
    for (const stream of [true, false]) {
      expect(['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-opus-4-5', 'claude-sonnet-4-6'].map((m) => effort(m, stream))).toEqual(Array(5).fill('high'))
      expect(['claude-haiku-4-5', 'claude-sonnet-4-5', 'claude-sonnet-4-20250514', 'claude-opus-4-1'].map((m) => effort(m, stream))).toEqual(Array(4).fill(undefined))
    }
  })
})
