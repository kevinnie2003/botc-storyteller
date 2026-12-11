// 导入剧本时缩小嵌着的大图（真正画图要浏览器，这里只测挑哪些、怎么换）
import { describe, expect, it, vi } from 'vitest'
import { shrinkIcons } from './shrinkIcons'

const img = (n: number, c = 'A') => `data:image/png;base64,${c.repeat(n)}`

describe('导入时缩小嵌图', () => {
  it('只缩太大的嵌图；网址、小图、没有图的不动；同一张图只缩一次；原来那份不改', async () => {
    const shrink = vi.fn(async () => img(5000, 'S'))
    const items = [
      { id: '_meta', name: '剧本' }, { id: 'a', image: img(90_000) }, { id: 'b', image: ['', img(90_000)] },
      { id: 'c', image: img(6000) }, { id: 'd', image: 'https://x/d.png' }, { id: 'e', image: 'data:image/svg+xml;utf8,<svg/>' },
    ]
    const out = await shrinkIcons(items, shrink)
    expect(out.map((x) => x.image)).toEqual([undefined, img(5000, 'S'), img(5000, 'S'), img(6000), 'https://x/d.png', img(5000, 'S')])
    expect(shrink).toHaveBeenCalledTimes(2)
    expect(items[1].image).toBe(img(90_000))
  })
  it('没有要缩的原样返回；缩不了的留着原图', async () => {
    const items = [{ id: 'a', image: img(6000) }]
    expect(await shrinkIcons(items, async () => '')).toBe(items)
    const big = [{ id: 'a', image: img(90_000) }]
    expect((await shrinkIcons(big, async () => ''))[0].image).toBe(img(90_000))
    expect((await shrinkIcons(big, async () => { throw new Error('坏图') }))[0].image).toBe(img(90_000))
  })
})
