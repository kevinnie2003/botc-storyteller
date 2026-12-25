// 夜晚唤醒顺序：正在叫的那行框起来，叫过的变淡打勾，底下“下一个”按顺序往下叫
import { useLayoutEffect, useRef, useState } from 'react'
import { useGame } from '../game/store'
import type { OrderInfo, Reminder } from '../game/types'
import { teamIdInk } from '../game/teams'
import { isAbsentRow, isAwakeRow, isDying, nextToWake, nightOrder, nightRowKey, skipsTonight, tonight, type NightTable } from '../game/nightOrder'
import { wake } from '../game/actions'
import { CachedImage } from '../ui/CachedImage'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { usePress } from '../ui/gestures'
import { askGoDay } from '../town/phaseSwitch'
import { SetSegments } from '../settings/SettingsKit'
import { useCompact } from '../ui/compact'
import { OrderActions } from '../online/OrderActions'
import { NightAIBar } from '../online/NightAI'
import { t } from '../i18n'

const soft = 'color-mix(in srgb, var(--ink) 50%, transparent)'

/** “4号 投毒者”，没有座位的（所有爪牙、恶魔、传奇角色）只写名字 */
const rowTitle = (info: OrderInfo) =>
  `${info.playerID >= 0 ? `${t('{n}号', { n: info.playerID + 1 })} ` : isAbsentRow(info.playerID) ? `${t('不在场')} ` : ''}${info.characterName}`

/** 这个人身上的标签（中毒、醉酒这类），给信息时一眼看到该不该给假的；“死亡”不列，名字后面已经写了 */
function RowTags({ tags }: { tags: Reminder[] }) {
  const shown = tags.filter((r) => r.effect !== '死亡' && r.effect !== 'Dead') // i18n-ignore 标签名是剧本数据
  if (!shown.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, margin: '2px 0 3px' }}>
      {shown.map((r, i) => (
        <span key={i} style={{
          ...rounded(13, 800), lineHeight: 1.25, padding: '2px 8px', borderRadius: 9, color: teamIdInk(r.team), background: `color-mix(in srgb, ${teamIdInk(r.team)} 14%, var(--paper))`,
          ...(r.isReversed ? { textDecoration: 'line-through', color: 'var(--muted)', background: 'var(--panel2)' } : {}),
        }}>{r.from ? `${r.effect} · ${r.from}` : r.effect}</span>
      ))}
    </div>
  )
}

function NightRow({ info, isAlive, dying = false, awake, done, quiet, tags = [] }: {
  info: OrderInfo
  isAlive: boolean
  /** 今晚刚死的、挂着“死亡”标签等天亮再死的 */
  dying?: boolean
  /** 这个座位身上的标签 */
  tags?: Reminder[]
  awake: boolean
  /** 今晚叫过了 */
  done: boolean
  /** 不用叫的：不在场的、今晚不唤醒的 */
  quiet?: boolean
}) {
  const compact = useCompact()
  const press = usePress({ onTap: () => wake(info, true) })
  const faded = !awake && (done || quiet)
  return (
    <div
      {...press}
      data-awake={awake ? '1' : undefined}
      style={{
        display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '7px 8px', borderRadius: 12, cursor: 'pointer',
        background: awake ? 'color-mix(in srgb, var(--accent) 12%, var(--paper))' : undefined,
        boxShadow: awake ? 'inset 4px 0 0 var(--accent)' : undefined,
      }}
    >
      <span style={{ display: 'flex', flexShrink: 0, opacity: faded ? 0.4 : 1 }}><CachedImage url={info.imageURL} size={compact ? 36 : 40} disc /></span>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', color: faded ? soft : 'var(--ink)' }}>
        <div style={{ ...rounded(compact ? 18 : 19, 800), whiteSpace: 'pre-wrap' }}>
          {rowTitle(info)}{isAlive && !dying ? null : <span style={{ ...rounded(14, 700), color: 'var(--warningRed)' }}>{`  ${dying ? t('今晚死亡') : t('已死亡')}`}</span>}
        </div>
        {quiet ? null : <RowTags tags={tags} />}
        <div style={{ ...rounded(15, 600), letterSpacing: -0.3 }}>{info.reminder}</div>
        {/* 三叉戟联机：开着房间时，发信息、让他选 */}
        {quiet ? null : <div style={{ color: 'var(--ink)' }}><OrderActions info={info} /></div>}
      </div>
      {done && !awake ? <span style={{ flexShrink: 0, color: soft, display: 'flex' }}><SFIcon name="checkmark" size={18} weight="bold" /></span> : null}
    </div>
  )
}

/** 收起来的一组：一行字，点了展开、再点收起 */
function Fold({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onToggle}
      style={{
        ...rounded(15, 800), display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
        margin: '12px 8px 0', padding: '10px 12px', borderRadius: 12, textAlign: 'left', flexShrink: 0,
        background: 'var(--panel2)', color: 'var(--muted)',
      }}
    >
      {children}
      <SFIcon name={open ? 'chevron.up' : 'chevron.down'} size={18} weight="bold" />
    </button>
  )
}

export function OrderView() {
  const compact = useCompact()
  const seats = useGame((s) => s.playersAssignedCharacters)
  const playable = useGame((s) => s.playableCharacters)
  const characters = useGame((s) => s.characters)
  const fabled = useGame((s) => s.fabled)
  const selectedFabledCharacters = useGame((s) => s.selectedFabledCharacters)
  const states = useGame((s) => s.playersStates)
  const alive = useGame((s) => s.playersIsAlive)
  const firstNight = useGame((s) => s.firstNightOrder)
  const gameState = useGame((s) => s.gameState)
  const ended = useGame((s) => !!s.gameWinner)
  const awakeID = useGame((s) => s.currentlyAwakePlayerIndex)
  const allLogs = useGame((s) => s.allLogs)
  const set = useGame((s) => s.set)
  // 不在场的角色平时收着，要假装唤醒时再展开，展开后按顺序排在中间
  const [showAbsent, setShowAbsent] = useState(false)
  // 在场但夜里不用唤醒的（猎手、镇长这类）也收成一行，展开才列出来
  const [showIdle, setShowIdle] = useState(false)

  const { night, idle } = nightOrder(seats, playable, firstNight, { characters, fabled, selectedFabledCharacters })
  const { woken, died, today } = tonight(allLogs)
  // 正在看的是不是今晚该用的那一张（第一夜看“第一晚”，之后看“其他晚”）
  const isTonight = firstNight === (gameState === 1)
  const isAwake = (r: OrderInfo) => (isTonight ? isAwakeRow(r, awakeID, woken) : r.playerID === awakeID)
  const absent = (r: OrderInfo) => isAbsentRow(r.playerID)
  const absentCount = [...night, ...idle].filter(absent).length
  const shown = (r: OrderInfo) => showAbsent || !absent(r)
  const rows = night.filter(shown)
  const idlePresent = idle.filter((r) => !absent(r))
  const idleRows = idlePresent.filter((r) => showIdle || isAwake(r))
  const idleAbsent = showAbsent ? idle.filter(absent) : []
  const aliveOf = (id: number) => (id >= 0 ? !!alive[id] : true)
  const table: NightTable = { seats, states, alive, died, today }
  // 今晚刚死的、挂上“死亡”标签等天亮再死的：那一行写“今晚死亡”
  const dying = (id: number) => isTonight && isDying(id, table)
  const next = isTonight ? nextToWake(rows, awakeID, woken, (r) => skipsTonight(r, table)) : undefined

  // 正在叫的那行滚到列表上面。不用 scrollIntoView，它会带着外层一起滚
  const list = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useLayoutEffect(() => {
    const el = list.current
    const row = el?.querySelector<HTMLElement>('[data-awake]')
    if (el && row) el.scrollTo({ top: Math.max(0, row.offsetTop - 6), behavior: first.current ? 'auto' : 'smooth' })
    else if (el) el.scrollTo({ top: 0 })
    first.current = false
  }, [awakeID, firstNight])

  const bar: React.CSSProperties = {
    ...rounded(17, 900), flex: 1, minWidth: 0, minHeight: 44, padding: '8px 14px', borderRadius: 14, background: 'var(--accent)', color: 'var(--accentInk)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, lineHeight: 1.2,
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', lineHeight: 1.2 }}>
      <div style={{ flexShrink: 0, padding: compact ? '2px 4px 4px' : '4px 6px 6px' }}>
        <SetSegments full options={[[true, t('首夜')], [false, t('其他夜晚')]]} value={firstNight} onChange={(v) => set({ firstNightOrder: v })} />
        {isTonight ? <NightAIBar /> : null}
      </div>
      <div ref={list} className="scroll-hidden" style={{ position: 'relative', flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '6px 4px 14px' }}>
          {rows.map((info) => (
            <NightRow
              key={nightRowKey(info)} info={info} isAlive={aliveOf(info.playerID)} dying={dying(info.playerID)} quiet={absent(info)} tags={info.playerID >= 0 ? states[info.playerID] : undefined}
              awake={isAwake(info)} done={isTonight && woken.has(nightRowKey(info))}
            />
          ))}
          {idlePresent.length ? (
            <Fold open={showIdle} onToggle={() => setShowIdle(!showIdle)}>
              {showIdle ? t('收起不需要唤醒的角色') : t('不需要唤醒的 {n} 个角色', { n: idlePresent.length })}
            </Fold>
          ) : null}
          {idleRows.map((info) => (
            <NightRow
              key={nightRowKey(info)} info={info} isAlive={aliveOf(info.playerID)} dying={dying(info.playerID)} quiet
              awake={isAwake(info)} done={isTonight && woken.has(nightRowKey(info))}
            />
          ))}
          {absentCount ? (
            <Fold open={showAbsent} onToggle={() => setShowAbsent(!showAbsent)}>
              {showAbsent ? t('收起不在场的角色') : t('不在场的 {n} 个角色', { n: absentCount })}
            </Fold>
          ) : null}
          {idleAbsent.map((info) => (
            <NightRow
              key={nightRowKey(info)} info={info} isAlive={aliveOf(info.playerID)} dying={dying(info.playerID)} quiet
              awake={isAwake(info)} done={isTonight && woken.has(nightRowKey(info))}
            />
          ))}
        </div>
      </div>
      {gameState === 1 || gameState === 3 ? (
        <div style={{ flexShrink: 0, display: 'flex', padding: '8px 8px 10px', borderTop: '1px solid var(--line)' }}>
          {ended ? (
            <button style={bar} onClick={() => set({ showEndReview: true })}>{t('看复盘')}</button>
          ) : !isTonight ? (
            <button style={bar} onClick={() => set({ firstNightOrder: gameState === 1 })}>{t('回到今晚的顺序')}</button>
          ) : next ? (
            <button data-tour="order.next" style={bar} onClick={() => wake(next)}>
              <span style={{ flexShrink: 0, ...rounded(15, 700) }}>{woken.size ? t('下一个') : t('第一个')}</span>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rowTitle(next)}</span>
            </button>
          ) : (
            <button style={bar} onClick={askGoDay}><SFIcon name="sun.min" size={20} />{t('唤醒完毕，天亮')}</button>
          )}
        </div>
      ) : null}
    </div>
  )
}
