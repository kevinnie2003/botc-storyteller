// 夜晚唤醒顺序，对应 iPad 版 SubViews/OrderView.swift
import { useGame } from '../game/store'
import type { OrderInfo } from '../game/types'
import { nightOrder } from '../game/nightOrder'
import { team2Int } from '../game/loadScript'
import { makeLog } from '../game/log'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { usePress } from '../ui/gestures'
import { ScrollColumn, TabCell } from './common'
import { edgeBorder } from './style'
import { useCompact } from '../ui/compact'
import { OrderActions } from '../online/OrderActions'
import { t } from '../i18n'

const ease = 'opacity .3s ease-in-out, transform .3s ease-in-out'
// 提示文字收 0.3 字距：iPad 上 15 号字的汉字约 14.7 宽（系统字体的 tracking），一行能多排一个字

function wake(info: OrderInfo) {
  const s = useGame.getState()
  // 连点了两下（大屏是双击，手机上习惯了也会连点）：最后一条已经是唤醒这一行，就不再记一条
  const last = s.allLogs.at(-1)
  if (last?.type === 2 && last.messager === info.playerID + 1 && last.characterName === info.characterName) {
    s.set({ currentlyAwakePlayerIndex: info.playerID })
    return
  }
  s.set({
    allLogs: [...s.allLogs, makeLog({
      message: info.reminder, messager: info.playerID + 1, source: '', type: 2,
      characterName: info.characterName, playerTeams: [team2Int(info.team)],
    })],
    currentlyAwakePlayerIndex: info.playerID,
  })
}

function NightRow({ info, isAlive, opacity, scale }: { info: OrderInfo; isAlive: boolean; opacity: number; scale: number }) {
  // 手机上点一下就标成当前唤醒的角色（大屏是双击）
  const compact = useCompact()
  const press = usePress(compact ? { onTap: () => wake(info) } : { onDoubleTap: () => wake(info) })
  const idText = info.playerID >= 0 ? t('{n}号', { n: info.playerID + 1 }) : info.playerID <= -4 ? t('不在场') : ''
  return (
    <div {...press} style={{ width: '100%', opacity, transform: `scale(${scale})`, transition: ease }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '5px 0' }}>
        <CachedImage url={info.imageURL} size={40} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
          <div style={{ ...rounded(20, 700), whiteSpace: 'pre-wrap' }}>{`${idText}${isAlive ? '' : `  ${t('已死亡')}`}  ${info.characterName}`}</div>
          <div style={{ ...rounded(15, 600), letterSpacing: -0.3 }}>{info.reminder}</div>
          {/* 说书人联机：开着房间时，发信息、让他选 */}
          <OrderActions info={info} />
        </div>
      </div>
    </div>
  )
}

/** “不需要唤醒”的那一段：iPad 版只把文字那一块变淡、缩小，双击也只在文字上 */
function IdleRow({ info, isAlive, awake }: { info: OrderInfo; isAlive: boolean; awake: boolean }) {
  // 手机上点一下就标成当前唤醒的角色（大屏是双击）
  const compact = useCompact()
  const press = usePress(compact ? { onTap: () => wake(info) } : { onDoubleTap: () => wake(info) })
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '5px 0' }}>
      <CachedImage url={info.imageURL} size={40} />
      <div {...press} style={{
        display: 'flex', flexDirection: 'column', alignItems: 'flex-start', minWidth: 0,
        opacity: awake ? 1 : 0.5, transform: `scale(${awake ? 1 : 0.95})`, transition: ease,
      }}>
        <div style={{ ...rounded(20, 700), whiteSpace: 'pre-wrap' }}>
          {`${info.playerID >= 0 ? `${t('{n}号', { n: info.playerID + 1 })}${isAlive ? '' : `  ${t('已死亡')}`}` : t('不在场')}  ${info.characterName}`}
        </div>
        <div style={{ ...rounded(15, 600), letterSpacing: -0.3 }}>{info.reminder}</div>
      </div>
    </div>
  )
}

const Bar = () => <div style={{ width: '100%', padding: '0 10px' }}><div style={{ height: 3, background: 'var(--ink)' }} /></div>

export function OrderView() {
  const playersAssignedCharacters = useGame((s) => s.playersAssignedCharacters)
  const playableCharacters = useGame((s) => s.playableCharacters)
  const playersIsAlive = useGame((s) => s.playersIsAlive)
  const firstNightOrder = useGame((s) => s.firstNightOrder)
  const currentlyAwakePlayerIndex = useGame((s) => s.currentlyAwakePlayerIndex)
  const set = useGame((s) => s.set)

  const { night: sortedNight, idle: sortedNightOtherCharacters, unassigned: unassignedCharacterNames } = nightOrder(playersAssignedCharacters, playableCharacters, firstNightOrder)
  const aliveOf = (id: number) => (id >= 0 ? (id < playersIsAlive.length ? playersIsAlive[id] : false) : true)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%', width: '100%', lineHeight: 1.2 }}>
      <div style={{ display: 'flex' }}>
        <TabCell
          title={t('第一晚')} font="rounded" active={firstNightOrder}
          border={edgeBorder([3, ['bottom']], [1.5, ['trailing']])}
          onTap={() => set({ currentlyAwakePlayerIndex: -666, firstNightOrder: true })}
        />
        <TabCell
          title={t('其他晚')} font="rounded" active={!firstNightOrder}
          border={edgeBorder([3, ['bottom']], [1.5, ['leading']])}
          onTap={() => set({ currentlyAwakePlayerIndex: -666, firstNightOrder: false })}
        />
      </div>
      <ScrollColumn style={{ marginBottom: 10 }}>
        {sortedNight.map((info, index) => {
          const awake = info.playerID === currentlyAwakePlayerIndex
          return (
            <NightRow
              key={index}
              info={info}
              isAlive={aliveOf(info.playerID)}
              opacity={awake ? 1 : unassignedCharacterNames.has(info.characterName) ? 0.3 : 0.65}
              scale={awake ? 1 : 0.95}
            />
          )
        })}
        <Bar />
        <div style={rounded(20, 700)}>{t('不需要唤醒')}</div>
        <Bar />
        {sortedNightOtherCharacters.map((info, index) => (
          <IdleRow key={index} info={info} isAlive={aliveOf(info.playerID)} awake={info.playerID === currentlyAwakePlayerIndex} />
        ))}
      </ScrollColumn>
    </div>
  )
}
