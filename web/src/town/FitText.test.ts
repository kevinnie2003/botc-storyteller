import { describe, expect, it } from 'vitest'
import { splitWord } from './FitText'

describe('splitWord：长单词在自然的地方断开', () => {
  it.each([
    ['Washerwoman', 'Washer', 'woman'],
    ['Undertaker', 'Under', 'taker'],
    ['Ravenkeeper', 'Raven', 'keeper'],
    ['Bureaucrat', 'Bureau', 'crat'],
    ['Sweetheart', 'Sweet', 'heart'],
    ['Chambermaid', 'Chamber', 'maid'],
    ['Mathematician', 'Mathema', 'tician'],
    ['Gambler', 'Gam', 'bler'],
  ])('%s → %s-%s', (word, a, b) => {
    expect(splitWord(word)).toEqual([a, b])
  })
  it('短词不拆', () => {
    expect(splitWord('Butler')).toBeNull()
  })
})
