import { describe, expect, it } from 'vitest'
import { iconFor, iconFull, iconThumb } from './iconThumb'

describe('图标小图', () => {
  it('集石的两个网站换成小图，能换回原图；别的不动', () => {
    const wiki = 'https://clocktower-wiki.gstonegames.com/images/7/78/Vortox.png', oss = 'https://oss.gstonegames.com/data_file/clocktower/role_icon/vortox.png'
    expect(iconThumb(wiki)).toBe('https://clocktower-wiki.gstonegames.com/images/thumb/7/78/Vortox.png/150px-Vortox.png')
    expect(iconThumb(oss)).toBe(`${oss}?x-oss-process=image/resize,w_160/format,webp`)
    for (const u of [wiki, oss]) { expect(iconFull(iconThumb(u))).toBe(u); expect(iconThumb(iconThumb(u))).toBe(iconThumb(u)) }
    // 画得大的用原图
    expect([iconFor(oss, 60), iconFor(oss, 300)]).toEqual([iconThumb(oss), oss])
    for (const u of ['https://i.postimg.cc/fWtV5d4k/diy.png', 'data:image/png;base64,AAAA', '', `${oss}?a=1`]) { expect(iconThumb(u)).toBe(u); expect(iconFull(u)).toBe(u) }
  })
})
