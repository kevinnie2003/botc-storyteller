// 整局记录的列表，对应 ConversationView.swift 里的 ConversationLogView，
// 以及 SaveConversation.swift 里存长图用的 ConversationLogViewFixed（fixed = true）
import { createContext, useContext, useMemo } from 'react'
import type { GameLogEntry } from '../game/types'
import { deathKinds, isExile, type DeathKind } from '../game/deaths'
import { teamIdColor } from '../game/teams'
import { rounded } from '../ui/kit'
import { edgeBorder, stroke, systemGreen, systemRed } from './common'
import { t } from '../i18n'

/** 记录里存的说书人名字是中文（数据），显示时换成当前语言 */
const shownName = (name: string) => (name === '说书人' ? t('说书人') : name) // i18n-ignore 比较的是存下来的数据

/** 字号和圆圈大小：默认是 iPad 的，手机上整体缩小、一行放不下就换行 */
interface LogSize { font: number; circle: number; boxPad: number; boxed: number; band: number; big: number; mid: number; wrap: boolean }
const IPAD: LogSize = { font: 20, circle: 40, boxPad: 10, boxed: 50, band: 16, big: 30, mid: 25, wrap: false }
const PHONE: LogSize = { font: 16, circle: 30, boxPad: 7, boxed: 38, band: 10, big: 22, mid: 18, wrap: true }
const SizeCtx = createContext<LogSize>(IPAD)
const useSize = () => useContext(SizeCtx)

function PlayerNumberCircle({ playerNumber, playerTeam }: { playerNumber: number; playerTeam: number }) {
  const z = useSize()
  const isPlayer = playerNumber < 21
  return (
    <span style={{ padding: '0 2px', flexShrink: 0 }}>
      <span style={{
        ...rounded(z.font, 600), color: 'var(--goodTextBg)', width: z.circle, height: z.circle, borderRadius: '50%',
        background: teamIdColor(playerTeam), display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>{isPlayer ? playerNumber : t('说')}</span>
    </span>
  )
}

function PlayerCharacterBox({ playerCharacter, playerTeam }: { playerCharacter: string; playerTeam: number }) {
  const z = useSize()
  return (
    <span style={{ padding: '0 2px', flexShrink: 0 }}>
      <span style={{
        ...rounded(z.font, 600), color: 'var(--goodTextBg)', padding: `0 ${z.boxPad}px`, height: z.circle, borderRadius: 10,
        background: teamIdColor(playerTeam), display: 'flex', alignItems: 'center', whiteSpace: 'nowrap',
      }}>{shownName(playerCharacter)}</span>
    </span>
  )
}

/**
 * 一名玩家：座位号加角色合成一个标签“2 | 占卜师”，比原版分开的号码圈加角色框省地方。
 * num 为空或者是说书人时只显示角色
 */
function Who({ num, name, team }: { num?: number; name: string; team: number }) {
  const z = useSize()
  const hasNum = num !== undefined && num < 21
  if (!hasNum) return <PlayerCharacterBox playerCharacter={name} playerTeam={team} />
  return (
    <span style={{ padding: '0 2px', flexShrink: 0 }}>
      <span style={{
        ...rounded(z.font, 600), color: 'var(--goodTextBg)', height: z.circle, borderRadius: 10,
        background: teamIdColor(team), display: 'flex', alignItems: 'center', whiteSpace: 'nowrap',
      }}>
        <span style={{
          ...rounded(z.font, 800), padding: `0 ${z.boxPad - 1}px 0 ${z.boxPad + 1}px`, alignSelf: 'stretch', display: 'flex', alignItems: 'center',
          borderRight: '1.5px solid color-mix(in srgb, var(--goodTextBg) 55%, transparent)',
        }}>{num}</span>
        <span style={{ padding: `0 ${z.boxPad + 1}px 0 ${z.boxPad - 1}px` }}>{shownName(name)}</span>
      </span>
    </span>
  )
}

/** HStack + .frame(maxWidth: .infinity, alignment: ...)；手机上放不下就换行 */
const row = (z: LogSize, justify: 'flex-start' | 'center' | 'flex-end', extra?: React.CSSProperties): React.CSSProperties => ({
  display: 'flex', alignItems: 'center', justifyContent: justify, gap: 8, width: '100%',
  ...(z.wrap ? { flexWrap: 'wrap', rowGap: 4 } : null), ...extra,
})

/** 带框的一段：.padding(.horizontal, 10).frame(minHeight: 50).overlay(RoundedRectangle(10).stroke(lineWidth: 2)) */
const boxed = (z: LogSize, minHeight = z.boxed): React.CSSProperties => ({
  display: 'flex', alignItems: 'center', gap: 2, padding: z.wrap ? '4px 8px' : '0 10px', minHeight, minWidth: 0, ...stroke(2, 10),
  ...(z.wrap ? { flexWrap: 'wrap', rowGap: 4, overflowWrap: 'anywhere' } : null),
})

/** 上下两条线的一行：.padding().frame(maxWidth: .infinity).border(top, bottom).padding(.vertical, v) */
function Banded({ children, line, inner, outer, wrap }: {
  children: React.ReactNode
  line: number
  inner: string | number
  outer: number
  wrap?: boolean
}) {
  const z = useSize()
  // 手机上一律可以换行
  const w = wrap || z.wrap
  return (
    <div style={{ padding: `${outer}px 0`, width: '100%' }}>
      <div style={{ padding: inner, boxShadow: edgeBorder(line, ['top', 'bottom']), display: 'flex', justifyContent: 'center' }}>
        <div style={{
          display: w ? 'inline-flex' : 'flex', flexWrap: w ? 'wrap' : 'nowrap', alignItems: 'center',
          justifyContent: z.wrap ? 'center' : undefined, columnGap: w ? 2 : 4, rowGap: 8, maxWidth: '100%', minWidth: 0,
        }}>
          {children}
        </div>
      </div>
    </div>
  )
}

function Word({ text, weight = 700, color = 'var(--ink)' }: { text: string; weight?: number; color?: string }) {
  const z = useSize()
  return <span style={{ ...rounded(z.font, weight), color, padding: z.wrap ? 3 : 5, whiteSpace: 'pre' /* 保留结尾的空格，和 SwiftUI 的 Text 一样 */ }}>{text}</span>
}
const word = (text: string, weight = 700, color = 'var(--ink)'): React.ReactNode => <Word text={text} weight={weight} color={color} />

/** "获得标签: " + 标签（来源阵营色）+ "，来源为：" */
function TagText({ prefix, message, team }: { prefix: string; message: string; team: number }) {
  const z = useSize()
  return (
    <span style={{ ...rounded(z.font, 600), color: 'var(--ink)' }}>
      {prefix}<span style={{ color: teamIdColor(team) }}>{message}</span>{t('，来源为：')}
    </span>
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
  const z = useSize()
  const t20 = (weight: number, color = 'var(--ink)'): React.CSSProperties => ({ ...rounded(z.font, weight), color })
  const teams = entry.playerTeams ?? []
  const chars = entry.playerCharacters ?? []
  const nums = entry.playerNumbers ?? []
  const team0 = teams[0] ?? 5
  const team1 = teams[1] ?? 5
  const char0 = chars[0] ?? ''
  const char1 = chars[1] ?? ''

  switch (entry.type) {
    case 0:
      return (
        <div style={row(z, 'flex-start', { padding: '3px 0' })}>
          {/* 和提名一行一样，座位号和角色连成一个标签 */}
          <Who num={entry.messager} name={char0} team={team0} />
          <div style={boxed(z)}>
            <span style={{ ...t20(600), whiteSpace: 'pre' }}>{t('获得角色')}</span>
          </div>
        </div>
      )
    case 1:
      return (
        <div style={row(z, 'flex-start', { padding: '3px 0' })}>
          <Who num={entry.messager} name={char0} team={team0} />
          <div style={boxed(z)}>
            <TagText prefix={`${t('获得标签:')} `} message={entry.message} team={team1} />
            <Who num={nums.length > 0 && nums[0] >= 0 ? nums[0] + 1 : undefined} name={char1} team={team1} />
          </div>
        </div>
      )
    case 2:
      return (
        <Banded line={2} inner={z.band} outer={entry.messager < 1 ? 5 : 10}>
          {/* 和提名一行一样，座位号和角色连成一个标签；没有座位（比如全局唤醒）就只写角色 */}
          <Who num={entry.messager < 1 ? undefined : entry.messager} name={entry.characterName} team={team0} />
          {word(t('被唤醒了'))}
        </Banded>
      )
    case 3: {
      // 座位号从 1 开始（说书人是 21），最后一个座位也是玩家。原版存长图时写成了 <，最后一个座位的话会显示成说书人说的
      const isPlayer = entry.messager >= 1 && entry.messager <= playerCount
      const bubble = (
        <span style={{ ...t20(600), ...boxed(z), display: 'flex' }}>{entry.message}</span>
      )
      // 说话这一行不换行，让气泡自己变窄折行
      return isPlayer ? (
        <div style={row(z, 'flex-start', { padding: '3px 0', flexWrap: 'nowrap' })}>
          <Who num={entry.messager} name={char0} team={team0} />
          {bubble}
        </div>
      ) : (
        <div style={row(z, 'flex-end', { padding: '3px 0', flexWrap: 'nowrap' })}>
          {bubble}
          <PlayerNumberCircle playerNumber={21} playerTeam={5} />
        </div>
      )
    }
    case 4:
      return (
        <Banded line={2} inner={z.band} outer={5} wrap>
          <Who num={entry.messager} name={entry.characterName} team={team0} />
          {/* 被提名的是旅行者（包括挂“是学徒”这类标记的）就是要流放他 */}
          {word(isExile(entry) ? t('要流放') : t('提名了'))}
          {/* 阵营 5 是说书人（无神论者这类局里被提名） */}
          <Who num={team1 !== 5 ? nums[1] ?? 0 : undefined} name={char1} team={team1} />
        </Banded>
      )
    case 5:
      return (
        <Banded line={2} inner={z.band} outer={5} wrap>
          {word(`${t('投票结果:')} `)}
          {nums.map((n, i) => (
            <span key={i} style={{ display: 'contents' }}>
              <Who num={n} name={chars[i] ?? ''} team={teams[i] ?? 5} />
              {i < nums.length - 1 ? word(', ') : null}
            </span>
          ))}
        </Banded>
      )
    case 6:
    case 12:
      return (
        <Banded line={2} inner={z.band} outer={5}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Who num={nums[0] ?? 0} name={char0} team={team0} />
            {entry.type === 6 ? word(deathKind ? t(deathKind) : t('死亡'), 700, systemRed) : word(t('复活'), 700, systemGreen)}
          </span>
        </Banded>
      )
    case 7:
      return (
        <div style={row(z, 'flex-start', { padding: '5px 0' })}>
          <span style={{ padding: '0 2px' }}>
            <span style={{
              ...t20(600), width: z.circle, height: z.circle, display: 'flex', alignItems: 'center', justifyContent: 'center',
              ...stroke(2, 20),
            }}>{nums[0] ?? ''}</span>
          </span>
          <div style={{ display: 'flex', gap: 2 }}>
            <span style={{ ...t20(700), ...boxed(z, z.circle), display: 'flex' }}>{t('进入游戏')}</span>
          </div>
        </div>
      )
    case 8:
    case 9:
    case 10:
    case 11: {
      let text = t('游戏开始')
      if (entry.type === 9) text = t('进入第{n}个夜晚', { n: 1 })
      if (entry.type === 10) text = t('进入第{n}个白天', { n: allLogs.slice(0, index + 1).filter((l) => l.type === 10).length })
      if (entry.type === 11) text = t('进入第{n}个夜晚', { n: allLogs.slice(0, index + 1).filter((l) => l.type === 11).length + 1 })
      return (
        <Banded line={3} inner={0} outer={15}>
          <span style={{ ...rounded(z.big, 900), padding: '10px 2px' }}>{text}</span>
        </Banded>
      )
    }
    case 13:
      return (
        <Banded line={3} inner={0} outer={10}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <span style={{ ...rounded(z.mid, 700), padding: '10px 2px', whiteSpace: 'pre' }}>{t('恶魔得知伪装:')} </span>
            <PlayerCharacterBox playerCharacter={char0} playerTeam={team0} />
          </span>
        </Banded>
      )
    case 14:
    case 15:
      return (
        <div style={row(z, 'flex-start', { padding: '3px 0' })}>
          <Who num={entry.messager} name={char0} team={team0} />
          <div style={boxed(z)}>
            <TagText prefix={`${entry.type === 14 ? t('失去标签:') : t('倒置标签:')} `} message={entry.message} team={team1} />
            <PlayerCharacterBox playerCharacter={char1} playerTeam={team1} />
          </div>
        </div>
      )
    case 16:
    case 17:
    case 18: {
      // 存长图的版本没有画全局标签
      if (fixed) return null
      const prefix = `${entry.type === 16 ? t('全局获得标签:') : entry.type === 17 ? t('全局失去标签:') : t('全局倒置标签:')} `
      return (
        <Banded line={3} inner="5px 0" outer={15}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, ...(z.wrap ? { flexWrap: 'wrap', justifyContent: 'center' } : null) }}>
            <TagText prefix={prefix} message={entry.message} team={team0} />
            <Who num={nums.length > 0 && nums[0] >= 0 ? nums[0] + 1 : undefined} name={char0} team={team0} />
          </span>
        </Banded>
      )
    }
    default:
      return null
  }
}

/** 连着的几条同样的记录合成一段：标题一行，下面是一个个“座位号 | 角色” */
function Together({ entries, title }: { entries: GameLogEntry[]; title: string }) {
  const z = useSize()
  return (
    <div style={{ ...boxed(z), width: '100%', flexDirection: 'column', alignItems: 'flex-start', gap: 6, padding: '8px 10px', margin: '3px 0', boxSizing: 'border-box' }}>
      <span style={{ ...rounded(z.font, 800), color: 'var(--ink)' }}>{title}</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {entries.map((e, i) => (
          <Who key={e.id ?? i} num={e.type === 0 ? e.messager : undefined} name={(e.playerCharacters ?? [])[0] ?? ''} team={(e.playerTeams ?? [])[0] ?? 5} />
        ))}
      </div>
    </div>
  )
}

export function ConversationLogView({ allLogs, playerCount, start = 0, end, fixed = false, compact = false }: {
  allLogs: GameLogEntry[]
  playerCount: number
  start?: number
  end?: number
  fixed?: boolean
  /** 手机版：字小一号，放不下就换行 */
  compact?: boolean
}) {
  const last = end ?? allLogs.length - 1
  const kinds = useMemo(() => deathKinds(allLogs), [allLogs])
  const items: React.ReactNode[] = []
  const merged = new Set<number>()
  const opening = allLogs.findIndex((l) => l.type === 8)
  for (let i = start; i <= last && i < allLogs.length; i++) {
    if (fixed && allLogs[i].type >= 16) continue
    // 开局一人一条的“获得角色”、恶魔的几个伪装，连着的合成一段
    const type = allLogs[i].type
    if (merged.has(i)) continue
    if (type === 0 || type === 13) {
      const same = [i]
      // 开局时有人带着标签（比如“是酒鬼”），标签记在他的角色后面，也跨过去找
      for (let k = i + 1; k <= last && k < allLogs.length && (allLogs[k].type === type || (type === 0 && i < opening && allLogs[k].type === 1)); k++) {
        if (allLogs[k].type === type) same.push(k)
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
  const list = <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 5 }}>{items}</div>
  return compact ? <SizeCtx.Provider value={PHONE}>{list}</SizeCtx.Provider> : list
}
