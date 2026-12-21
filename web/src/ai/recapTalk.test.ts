import { describe, expect, it } from 'vitest'
import { AIError } from './client'
import { isTooLong } from './recapTalk'

describe('AI 放不下时认得出来', () => {
  it('各家“内容太长”的报错都算', () => {
    expect(isTooLong(new AIError('http', 'prompt is too long: 250000 tokens > 200000 maximum', 400))).toBe(true)
    expect(isTooLong(new AIError('http', "This model's maximum context length is 128000 tokens. However, your messages resulted in 150000 tokens.", 400))).toBe(true)
    expect(isTooLong(new AIError('http', 'Input length exceeds the maximum', 400))).toBe(true)
    expect(isTooLong(new AIError('http', '输入内容超出模型上下文长度', 400))).toBe(true)
    expect(isTooLong(new AIError('http', 'Request too large', 413))).toBe(false)
  })
  it('Key 不对、额度不够、断网这些不算，不去总结', () => {
    expect(isTooLong(new AIError('http', 'token limit reached for your plan', 429))).toBe(false)
    expect(isTooLong(new AIError('http', 'invalid x-api-key', 401))).toBe(false)
    expect(isTooLong(new AIError('network', 'context'))).toBe(false)
    expect(isTooLong(new Error('context length'))).toBe(false)
  })
})
