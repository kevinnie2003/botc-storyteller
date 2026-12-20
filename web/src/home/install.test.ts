import { expect, it, vi } from 'vitest'

vi.stubGlobal('window', { addEventListener: () => {}, dispatchEvent: () => {} })
const { installWay } = await import('./install')
const iphone = (rest: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${rest}`

it('每种浏览器该怎么加到主屏幕', () => {
  const way = (ua: string, ios = /iPhone/.test(ua), standalone = false, prompt = false) => installWay(ua, ios, standalone, prompt)
  expect(way(iphone('Version/26.0 Mobile/15E148 Safari/604.1'))).toBe('safari-26')
  expect(way(iphone('Version/18.6 Mobile/15E148 Safari/604.1'))).toBe('safari')
  expect(way(iphone('CriOS/140.0 Mobile/15E148 Safari/604.1'))).toBe('ios-other')
  expect(way(iphone('Mobile/15E148 MicroMessenger/8.0.60'))).toBe('in-app')
  // iPad 的 Safari 报自己是 Mac
  expect(way('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15', true)).toBe('safari')
  const android = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36'
  expect(way(android, false, false, true)).toBe('prompt')
  expect(way(android)).toBe('android')
  expect(way(android + ' MicroMessenger/8.0', false, false, true)).toBe('in-app')
  // 电脑：只有 Chrome 说能装才算
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140.0.0.0 Safari/537.36'
  expect(way(mac)).toBeNull()
  expect(way(mac, false, false, true)).toBe('prompt')
  expect(way(iphone('Version/26.0 Safari/604.1'), true, true)).toBeNull()
})
