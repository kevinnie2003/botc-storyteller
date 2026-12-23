// 说书人录音和房间里“正在录音”的同步（online/recorder.ts）：断线、刷新后要改回对的，不然玩家手机上一直写着在录、或者录着却没写
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoomInfo } from '../net/protocol'

const h = vi.hoisted(() => ({ sent: [] as boolean[] }))
vi.mock('../net/host', async () => {
  const { create } = await import('zustand')
  return {
    useHost: create(() => ({ status: 'off', room: null, talkStat: null, talkError: '' })),
    hostRoomAuth: () => null,
    setRoomRecording: (on: boolean) => { h.sent.push(on); return true },
  }
})

const { useHost } = await import('../net/host')
const { useRecorder } = await import('./recorder')
const room = (recording: boolean) => ({ code: 'ABCD', recording }) as unknown as RoomInfo
const host = (s: { status?: string; room?: RoomInfo | null }) => useHost.setState(s as never)

beforeEach(() => {
  useRecorder.setState({ on: false })
  host({ status: 'off', room: null })
  h.sent.length = 0
})

describe('房间里的“说书人正在录音”', () => {
  it('没开房间时开始、停止录音，什么都不用告诉', () => {
    useRecorder.setState({ on: true })
    useRecorder.setState({ on: false })
    expect(h.sent).toEqual([])
  })

  it('刷新了页面，房间里还写着在录：改回来，只改一次', () => {
    host({ status: 'online' })
    host({ room: room(true) })
    host({ room: room(true) })
    expect(h.sent).toEqual([false])
  })

  it('断线时停的：连上后等房间的新信息到了再看，改回来', () => {
    host({ status: 'online', room: room(false) })
    host({ room: room(false) })
    host({ status: 'offline' })
    // 刚连上时手里还是断线前的房间信息（没在录），新的才写着在录
    host({ status: 'online' })
    expect(h.sent).toEqual([])
    host({ room: room(true) })
    expect(h.sent).toEqual([false])
  })

  it('断线时开始录的、先录音后开房间的：连上后告诉房间', () => {
    useRecorder.setState({ on: true })
    host({ status: 'online' })
    host({ room: room(false) })
    expect(h.sent).toEqual([true])
    host({ room: room(true) })
    expect(h.sent).toEqual([true])
  })
})
