import { beforeEach, describe, expect, it, vi } from 'vitest'
import { favoriteChanges, favorites, favoritesSynced, recentScripts, toggleFavorite, usedScript } from './libraryShelf'

beforeEach(() => {
  const m = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } })
})

describe('剧本库的收藏和最近用过', () => {
  it('收藏：新的在前，再点一次取消', () => {
    toggleFavorite('a'); toggleFavorite('b')
    expect(favorites()).toEqual(['b', 'a'])
    expect(toggleFavorite('a')).toEqual(['b'])
    expect(favoriteChanges()).toEqual([['b', true], ['a', false]])
  })
  it('和账号同步：没登录时收藏的并进去，别的设备上取消的这台也没了', () => {
    toggleFavorite('a')
    expect(favoritesSynced(favoriteChanges(), ['a', 'x', 'y'])).toEqual(['a', 'x', 'y'])
    expect(favoriteChanges()).toEqual([])
    expect(favoritesSynced([], ['a', 'y'])).toEqual(['a', 'y'])
  })
  it('等回音时又点的不丢', () => {
    toggleFavorite('a')
    const sent = favoriteChanges()
    toggleFavorite('b'); toggleFavorite('a')
    expect(favoritesSynced(sent, ['a', 'x'])).toEqual(['b', 'x'])
    expect(favoriteChanges()).toEqual([['b', true], ['a', false]])
  })
  it('最近用过：再用一次排到最前，不重复，最多 12 份', () => {
    for (let i = 0; i < 14; i++) usedScript(`s${i}`)
    usedScript('s5')
    expect(recentScripts()).toHaveLength(12)
    expect(recentScripts().slice(0, 3)).toEqual(['s5', 's13', 's12'])
  })
  it('存的东西坏了当没有', () => {
    localStorage.setItem('LibraryFavorites', '{bad'); localStorage.setItem('LibraryFavoriteChanges', '[["a"],3]')
    expect(favorites()).toEqual([])
    expect(favoriteChanges()).toEqual([])
  })
})
