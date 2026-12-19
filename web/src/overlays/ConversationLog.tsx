// 整局记录的列表，存长图时用 fixed = true 的版本
import { createContext, useContext, useMemo } from 'react'
import type { GameLogEntry } from '../game/types'
import { deathKinds, isExile, voteCount, STORYTELLER_SEAT, type DeathKind } from '../game/deaths'
import { teamIdInk } from '../game/teams'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

/** 记录里存的说书人名字是中文（数据），显示时换成当前语言 */
const shownName = (name: string) => (name === '说书人' ? t('说书人') : name) // i18n-ignore 比较的是存下来的数据

/** 字号和标签大小：大屏、存长图一套，手机小一号 */
interface LogSize { font: number; chip: number; pad: number; head: number }
const IPAD: LogSize = { font: 18, chip: 30, pad: 8, head: 20 }
const PHONE: LogSize = { font: 15, chip: 25, pad: 6, head: 17 }
const SizeCtx = createContext<LogSize>(IPAD)
const useSize = () => useContext(SizeCtx)

/** 浅底（2026-12-19 改版，和卡片上的标签一样） */
const tint = (team: number) => `color-mix(in srgb, ${teamIdInk(team)} 15%, var(--paper))`
/** 死亡写红字、复活写绿字 */
const RED = 'light-dark(#d92d20, #ff5a4e)'
const GREEN = 'light-dark(#1f9a4a, #3ad16b)'

const ink = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`

/** 座位号圆圈；说书人（21）写“说” */
function Num({ n, team, label }: { n: number; team: number; label?: string }) {
  const z = useSize()
  return (
    <span style={{
      ...rounded(z.font - 1, 800), color: teamIdInk(team), minWidth: z.chip, height: z.chip, borderRadius: z.chip / 2, flexShrink: 0,
      background: tint(team), display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: label && label.length > 2 ? '0 5px' : 0,
    }}>{label ?? (n < 21 ? n : t('说'))}</span>
  )
}

/** 一名玩家：座位号加角色合成一个标签“2 | 占卜师”。num 为空或者是说书人时只显示角色 */
function Who({ num, name, team }: { num?: number; name: string; team: number }) {
  const z = useSize()
  const hasNum = num !== undefined && num > 0 && num < 21
  return (
    <span style={{
      ...rounded(z.font, 700), color: teamIdInk(team), height: z.chip, borderRadius: 8, flexShrink: 0,
      background: tint(team), display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap',
    }}>
      {hasNum ? (
        <span style={{
          ...rounded(z.font, 800), padding: `0 ${z.pad - 1}px 0 ${z.pad}px`, alignSelf: 'stretch', display: 'flex', alignItems: 'center',
          borderRight: '1.5px solid color-mix(in srgb, currentColor 30%, transparent)',
        }}>{num}</span>
      ) : null}
      <span style={{ padding: `0 ${z.pad}px` }}>{shownName(name)}</span>
    </span>
  )
}

/** 一条记录一行：左边是谁，后面写发生了什么，放不下才折行 */
function Line({ children, right, gap = false }: { children: React.ReactNode; right?: boolean; /** 和上面隔开一点（提名、死亡这些大事） */ gap?: boolean }) {
  const z = useSize()
  return (
    <div style={{
      ...rounded(z.font, 600), lineHeight: 1.35, color: 'var(--ink)', display: 'flex', flexWrap: right ? 'nowrap' : 'wrap', alignItems: 'center',
      justifyContent: right ? 'flex-end' : 'flex-start', columnGap: 7, rowGap: 4, width: '100%', padding: gap ? '7px 0 3px' : '3px 0', overflowWrap: 'anywhere',
    }}>{children}</div>
  )
}

const strong = (text: string, color = 'var(--ink)') => <span style={{ fontWeight: 800, color }}>{text}</span>

/** “中毒（4 投毒者）”：标签写来源的阵营色，后面淡淡写是谁放的 */
function Tag({ effect, team, from, seat }: { effect: string; team: number; from: string; seat?: number }) {
  return (
    <span>
      {strong(effect, teamIdInk(team))}
      {from ? <span style={{ color: ink(60) }}>{t('（{who}）', { who: `${seat ? `${seat} ` : ''}${shownName(from)}` })}</span> : null}
    </span>
  )
}

/** 阶段的标题：两边一条细线，中间写第几夜、第几天 */
function PhaseHead({ text }: { text: string }) {
  const z = useSize()
  const line = <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 0 6px', width: '100%' }}>
      {line}<span style={rounded(z.head, 900)}>{text}</span>{line}
    </div>
  )
}

function Entry({ entry, index, allLogs, playerCount, fixed, deathKind }: {
  entry: GameLogEntry
  index: number
  allLogs: GameLogEntry[]
  playerCount: number
  fixed: boolean
  /** 死亡记录：白天被处决、被流放的写出来，其他写“死亡” */
  deathKind?: DeathKind
}) {
  const teams = entry.playerTeams ?? []
  const chars = entry.playerCharacters ?? []
  const nums = entry.playerNumbers ?? []
  const team0 = teams[0] ?? 5
  const team1 = teams[1] ?? 5
  const char0 = chars[0] ?? ''
  const char1 = chars[1] ?? ''
  // 标签是谁放的：有座位的写座位号（记录里从 0 数，-1、-2 是没有座位的）
  const source = nums.length > 0 && nums[0] >= 0 ? nums[0] + 1 : undefined

  switch (entry.type) {
    case 0:
      return <Line><Who num={entry.messager} name={char0} team={team0} /><span>{t('获得角色')}</span></Line>
    case 1:
      return <Line><Who num={entry.messager} name={char0} team={team0} /><Tag effect={entry.message} team={team1} from={char1} seat={source} /></Line>
    case 2:
      // 没有座位（所有爪牙、恶魔）就只写名字
      return (
        <Line>
          <Who num={entry.messager < 1 ? undefined : entry.messager} name={entry.characterName} team={team0} />
          <span style={{ color: ink(60) }}>{t('被唤醒了')}</span>
        </Line>
      )
    case 3: {
      // 座位号从 1 开始（说书人是 21），最后一个座位也是玩家。以前存长图时写成了 <，最后一个座位的话会显示成说书人说的
      const isPlayer = entry.messager >= 1 && entry.messager <= playerCount
      const bubble = <span style={{ minWidth: 0, padding: '5px 11px', borderRadius: 12, background: 'var(--paper)' }}>{entry.message}</span>
      return isPlayer
        ? <Line><Who num={entry.messager} name={char0} team={team0} />{bubble}</Line>
        : <Line right>{bubble}<Num n={21} team={5} /></Line>
    }
    case 4:
      return (
        <Line gap>
          <Who num={entry.messager} name={entry.characterName} team={team0} />
          {/* 被提名的是旅行者（包括挂“是学徒”这类标记的）就是要流放他 */}
          {strong(isExile(entry) ? t('要流放') : t('提名了'))}
          {/* 阵营 5 是说书人（无神论者这类局里被提名） */}
          <Who num={team1 !== 5 ? nums[1] ?? 0 : undefined} name={char1} team={team1} />
        </Line>
      )
    case 5: {
      // 谁投了票只写座位号，角色在上面都有；加票、减票（一票一条）合成“+3”“−1”，票数是加减后的
      const extra = (mark: string) => nums.filter((n, i) => n >= STORYTELLER_SEAT && chars[i] === mark).length
      const plus = extra('正'), minus = extra('负') // i18n-ignore 票的标记是数据
      const own = nums.flatMap((n, i) => (n >= STORYTELLER_SEAT && (chars[i] === '正' || chars[i] === '负') ? [] : [i])) // i18n-ignore 同上
      return (
        <Line>
          {strong(t('{n}票', { n: voteCount(entry) }))}
          {nums.length ? (
            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {own.map((i) => <Num key={i} n={nums[i]} team={teams[i] ?? 5} />)}
              {plus ? <Num n={STORYTELLER_SEAT} team={5} label={`+${plus}`} /> : null}
              {minus ? <Num n={STORYTELLER_SEAT} team={5} label={`−${minus}`} /> : null}
            </span>
          ) : null}
        </Line>
      )
    }
    case 6:
    case 12:
      return (
        <Line gap>
          <Who num={nums[0] ?? 0} name={char0} team={team0} />
          {entry.type === 6 ? strong(deathKind ? t(deathKind) : t('死亡'), RED) : strong(t('复活'), GREEN)}
        </Line>
      )
    case 7:
      return <Line><Num n={nums[0] ?? 0} team={5} /><span>{t('进入游戏')}</span></Line>
    case 8:
      return <PhaseHead text={t('游戏开始')} />
    case 9:
      return <PhaseHead text={t('第{n}夜', { n: 1 })} />
    case 10:
    case 11: {
      const n = allLogs.slice(0, index + 1).filter((l) => l.type === entry.type).length
      return <PhaseHead text={entry.type === 10 ? t('第{n}天', { n }) : t('第{n}夜', { n: n + 1 })} />
    }
    case 13:
      return <Line><span>{t('恶魔得知伪装')}</span><Who name={char0} team={team0} /></Line>
    case 14:
    case 15:
      return (
        <Line>
          <Who num={entry.messager} name={char0} team={team0} />
          <span>{entry.type === 14 ? t('移除') : t('倒置')}</span>
          {/* 这两种记录里存的是他自己的座位号，不是谁放的 */}
          <Tag effect={entry.message} team={team1} from={char1} />
        </Line>
      )
    case 16:
    case 17:
    case 18:
      // 存长图的版本没有画全局标签
      if (fixed) return null
      return (
        <Line>
          {strong(t('全局标签'))}
          {entry.type === 16 ? null : <span>{entry.type === 17 ? t('移除') : t('倒置')}</span>}
          <Tag effect={entry.message} team={team0} from={char0} seat={source} />
        </Line>
      )
    default:
      return null
  }
}

/** 连着的几条同样的记录合成一段：标题一行，下面是一个个“座位号 | 角色” */
function Together({ entries, title }: { entries: GameLogEntry[]; title: string }) {
  const z = useSize()
  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 6, padding: '4px 0' }}>
      <span style={{ ...rounded(z.font, 800), color: 'var(--ink)' }}>{title}</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {entries.map((e, i) => (
          <Who key={e.id ?? i} num={e.type === 0 ? e.messager : undefined} name={(e.playerCharacters ?? [])[0] ?? ''} team={(e.playerTeams ?? [])[0] ?? 5} />
        ))}
      </div>
    </div>
  )
}

export function ConversationLogView({ allLogs, playerCount, start = 0, end, fixed = false, compact = false, only }: {
  allLogs: GameLogEntry[]
  /** 只显示这些下标的记录（只看一个座位时，game/logSeat.ts 的 logsOfSeat） */
  only?: Set<number>
  playerCount: number
  start?: number
  end?: number
  fixed?: boolean
  /** 手机版：字小一号 */
  compact?: boolean
}) {
  const last = end ?? allLogs.length - 1
  const kinds = useMemo(() => deathKinds(allLogs), [allLogs])
  const items: React.ReactNode[] = []
  const merged = new Set<number>()
  const opening = allLogs.findIndex((l) => l.type === 8)
  for (let i = start; i <= last && i < allLogs.length; i++) {
    if (fixed && allLogs[i].type >= 16) continue
    if (only && !only.has(i)) continue
    // 开局一人一条的“获得角色”、恶魔的几个伪装，连着的合成一段
    const type = allLogs[i].type
    if (merged.has(i)) continue
    if (type === 0 || type === 13) {
      const same = [i]
      // 开局时有人带着标签（比如“是酒鬼”），标签记在他的角色后面，也跨过去找
      for (let k = i + 1; k <= last && k < allLogs.length && (allLogs[k].type === type || (type === 0 && i < opening && allLogs[k].type === 1)); k++) {
        if (allLogs[k].type === type && (!only || only.has(k))) same.push(k)
      }
      if (same.length > 1) {
        same.forEach((k) => merged.add(k))
        items.push(
          <div key={allLogs[i].id ?? i} data-log-index={i} style={{ width: '100%' }}>
            <Together entries={same.map((k) => allLogs[k])} title={type === 0 ? t('获得角色') : t('恶魔得知伪装')} />
          </div>,
        )
        continue
      }
    }
    items.push(
      <div key={allLogs[i].id ?? i} data-log-index={i} style={{ width: '100%' }}>
        <Entry entry={allLogs[i]} index={i} allLogs={allLogs} playerCount={playerCount} fixed={fixed} deathKind={kinds.get(allLogs[i].id)} />
      </div>,
    )
  }
  const list = <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>{items}</div>
  return compact ? <SizeCtx.Provider value={PHONE}>{list}</SizeCtx.Provider> : list
}
