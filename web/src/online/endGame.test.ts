// 剧本库的“最热”按结束了的局数算（net/library.ts 的 reportPlay）：测试开局、教程不算，同一个存档只算一次
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface Alert { title: string; buttons: { label: string; action?: () => void }[] }
const h = vi.hoisted(() => ({ alerts: [] as unknown[], plays: [] as unknown[][] }))
vi.mock('../net/library', () => ({ reportPlay: (c: unknown[]) => { h.plays.push(c); return Promise.resolve() } }))
vi.mock('../ui/Alert', () => ({ showAlert: (a: unknown) => { h.alerts.push(a) } }))
vi.mock('../nav', async () => ({ useNav: (await import('zustand')).create(() => ({ demo: false })) }))
vi.mock('../net/host', async () => ({
  useHost: (await import('zustand')).create(() => ({ status: 'off', room: null, messages: [] })),
  uploadFinal: () => Promise.resolve('none'), lastRoleFor: () => null, roleInfo: () => ({}), sendRoles: () => true,
}))
vi.mock('../game/persistence', async (orig) => ({ ...(await orig<object>()), archiveSave: () => Promise.resolve(), saveLastGame: () => {} }))

const { confirmEndGame } = await import('./endGame')
const { beginGame } = await import('../town/beginGame')
const { game, setGame } = await import('../game/store')

/** 点弹框里的这个按钮 */
const press = (label: string) => { (h.alerts.pop() as Alert).buttons.find((b) => b.label === label)!.action!() }
const end = async (side: string) => { confirmEndGame(); press('结束游戏'); press(side); await vi.waitFor(() => expect(game().showEndReview).toBe(true)) }
const card = (i: number) => ({ ...structuredClone(game().playersAssignedCharacters[0] ?? {}), name: `角色${i}`, ability: `能力${i}`, team: 'townsfolk' }) as never

beforeEach(() => {
  h.alerts.length = h.plays.length = 0
  const cards = Array.from({ length: 5 }, (_, i) => card(i))
  setGame({
    gameID: 'g-0120', gameState: 0, gameWinner: '', allLogs: [], showEndReview: false, playableCharacters: cards,
    playersAssignedCharacters: cards, playersStates: cards.map(() => []), playersIsAlive: cards.map(() => true),
  })
})

describe('剧本玩了几局', () => {
  it('开局不算，结束了才算一局；接着玩、又结束一次不再算', async () => {
    beginGame()
    expect(game().gameState).toBe(1)
    expect(h.plays).toEqual([])
    await end('善良阵营胜利')
    expect(h.plays).toEqual([game().playableCharacters])
    setGame({ showEndReview: false })
    await end('邪恶阵营胜利')
    expect(game().gameWinner).toBe('evil')
    expect(h.plays).toHaveLength(1)
  })

  it('新手教程不算', async () => {
    setGame({ gameID: 'demo' })
    await end('善良阵营胜利')
    expect(h.plays).toEqual([])
  })
})
