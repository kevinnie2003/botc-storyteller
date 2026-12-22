// 滑动返回只退一层（ui/backLayer.ts）。用一份假的浏览器历史：go 和真的一样是过一会儿才到
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { backLayers } from './backLayer'

function browser(path: string, list: { path: string; state: unknown }[] = [{ path, state: null }]) {
  const on: (() => void)[] = []
  let i = list.length - 1
  const w = {
    location: { get pathname() { return list[i].path }, get href() { return 'https://x' + list[i].path } },
    history: {
      get state() { return list[i].state },
      pushState(state: unknown, _: string, url: string) { list = [...list.slice(0, i + 1), { path: url.replace('https://x', ''), state }]; i++ },
      go(n: number) { setTimeout(() => { i = Math.max(0, Math.min(list.length - 1, i + n)); on.forEach((f) => f()) }, 5) },
      back() { this.go(-1) },
    },
    addEventListener: (_: string, f: () => void) => { on.push(f) },
    setTimeout: (f: () => void) => setTimeout(f),
  }
  return { win: w as unknown as Window, at: () => `${list[i].path}#${i}`, length: () => list.length, settle: () => vi.advanceTimersByTime(100) }
}

/** 一层：开着、关着 */
function layer(b: ReturnType<typeof backLayers>) {
  let remove: (() => void) | null = null
  const l = { get open() { return !!remove }, show() { remove = b.add(() => l.hide()) }, hide() { remove?.(); remove = null } }
  return l
}

const HOME = { path: '/', state: null }, LIB = { path: '/library/', state: null }
beforeEach(() => { vi.useFakeTimers() })

describe('滑动返回', () => {
  it('剧本库里点开剧本，滑回去是剧本库，再滑才是首页', () => {
    const w = browser('', [HOME, LIB]), b = backLayers(w.win), script = layer(b)
    script.show(); w.settle()
    w.win.history.back(); w.settle()
    expect([script.open, w.at()]).toEqual([false, '/library/#1'])
    w.win.history.back(); w.settle()
    expect(w.at()).toBe('/#0')
  })

  it('点左上角返回关掉的，历史也退掉，不会多滑一下', () => {
    const w = browser('', [HOME, LIB]), b = backLayers(w.win), script = layer(b)
    script.show(); w.settle(); script.hide(); w.settle()
    expect(w.at()).toBe('/library/#1')
    w.win.history.back(); w.settle()
    expect(w.at()).toBe('/#0')
  })

  it('两层：一次只关上面那层；换成另一层时历史不变多', () => {
    const w = browser('', [HOME, LIB]), b = backLayers(w.win), pick = layer(b), script = layer(b), other = layer(b)
    pick.show(); w.settle(); script.show(); w.settle()
    w.win.history.back(); w.settle()
    expect([pick.open, script.open]).toEqual([true, false])
    pick.hide(); other.show(); w.settle()
    expect(w.at()).toBe('/library/#2')
    w.win.history.back(); w.settle()
    expect([other.open, w.at()]).toEqual([false, '/library/#1'])
  })

  it('开着剧本换到“我的”，滑回来剧本还开着；点标签栏回来的，滑一下是关剧本', () => {
    const w = browser('', [HOME, LIB]), b = backLayers(w.win), script = layer(b)
    script.show(); w.settle()
    w.win.history.pushState(null, '', 'https://x/me/'); b.sync(); w.settle()
    w.win.history.back(); w.settle()
    expect([script.open, w.at()]).toEqual([true, '/library/#2'])
    w.win.history.pushState(null, '', 'https://x/me/'); b.sync(); w.settle()
    w.win.history.pushState(null, '', 'https://x/library/'); b.sync(); w.settle()
    w.win.history.back(); w.settle()
    expect([script.open, w.at()]).toEqual([false, '/library/#4'])
  })

  it('开着剧本时刷新了，剧本关了：滑一下直接回首页，不会没反应', () => {
    const w = browser('', [HOME, LIB, { path: '/library/', state: { layers: 1 } }]), b = backLayers(w.win), script = layer(b)
    w.win.history.back(); w.settle()
    expect(w.at()).toBe('/#0')
    // 刷新后又点开一份：接着用那条历史
    const w2 = browser('', [HOME, LIB, { path: '/library/', state: { layers: 1 } }]), b2 = backLayers(w2.win), s2 = layer(b2)
    s2.show(); w2.settle()
    expect([script.open, w2.length()]).toEqual([false, 3])
    w2.win.history.back(); w2.settle()
    expect([s2.open, w2.at()]).toEqual([false, '/library/#1'])
  })

  it('关掉的剧本，往前滑不会停在一条空的历史上', () => {
    const w = browser('', [HOME, LIB]), b = backLayers(w.win), script = layer(b)
    script.show(); w.settle(); w.win.history.back(); w.settle()
    w.win.history.go(1); w.settle()
    expect(w.at()).toBe('/library/#1')
  })

  it('剧本还没取回来就滑回了首页：首页上不多出一条，再点“剧本”它开着', () => {
    const w = browser('', [HOME, LIB]), b = backLayers(w.win)
    w.win.history.back(); w.settle()
    let open = true
    const remove = b.add(() => { open = false; remove() }, undefined, '/library/'); w.settle()
    expect(w.at()).toBe('/#0')
    w.win.history.pushState(null, '', 'https://x/library/'); b.sync(); w.settle()
    expect([open, w.at()]).toEqual([true, '/library/#2'])
    w.win.history.back(); w.settle()
    expect([open, w.at()]).toEqual([false, '/library/#1'])
  })

  it('滑的时候先问要不要关、没关：还停在这一层，下次滑再问', () => {
    const w = browser('', [HOME, LIB]), b = backLayers(w.win)
    let asked = 0
    b.add(() => { asked++ }); w.settle()
    w.win.history.back(); w.settle(); w.win.history.back(); w.settle()
    expect([asked, w.at()]).toEqual([2, '/library/#2'])
  })
})
