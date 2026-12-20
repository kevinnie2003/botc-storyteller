// 复盘的时间线：按开局、第几夜、第几天排的整局记录，上面一排座位。
// 说书人的复盘页（手机布局）和三叉戟联机玩家结束游戏后看到的是同一个
import type { GameLogEntry, GameSaveData } from '../game/types'
import { deathKinds, isExile, STORYTELLER_SEAT, voteText, type DeathKind } from '../game/deaths'
import { teamColor } from '../game/teams'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { CachedImage } from '../ui/CachedImage'
import { t } from '../i18n'

/** 时间线里的一段：游戏开始前、第几夜、第几天 */
interface ReviewSegment {
  id: number
  title: string
  /** 游戏开始前那一段（标题是“开局”） */
  isStart: boolean
  isNight: boolean
  entries: GameLogEntry[]
}

export const ReviewBuilder = {
  segments(logs: GameLogEntry[]): ReviewSegment[] {
    let n = 0
    const result: ReviewSegment[] = [{ id: n++, title: t('开局'), isStart: true, isNight: false, entries: [] }]
    let day = 0
    let night = 0
    for (const entry of logs) {
      switch (entry.type) {
        case 8:
          continue
        case 9:
          night = 1
          result.push({ id: n++, title: t('第 {n} 夜', { n: 1 }), isStart: false, isNight: true, entries: [] })
          break
        case 10:
          day += 1
          result.push({ id: n++, title: t('第 {n} 天', { n: day }), isStart: false, isNight: false, entries: [] })
          break
        case 11:
          night += 1
          result.push({ id: n++, title: t('第 {n} 夜', { n: night }), isStart: false, isNight: true, entries: [] })
          break
        default:
          result[result.length - 1].entries.push(entry)
      }
    }
    return result.filter((s) => s.entries.length > 0 || !s.isStart)
  },

  /** 一条记录的显示文字，去掉原记录里的分隔线；kinds 是 deathKinds(整局记录)，用来写“被处决”“被流放” */
  text(entry: GameLogEntry, kinds?: Map<string, DeathKind>): string {
    const n = entry.playerNumbers ?? []
    const c = entry.playerCharacters ?? []
    switch (entry.type) {
      case 2: {
        const who = entry.messager > 0 ? t('{seat}号 {character}', { seat: entry.messager, character: entry.characterName }) : entry.characterName
        const detail = entry.message.trim()
        return detail === '' ? t('{who} 被唤醒', { who }) : t('{who}：{detail}', { who, detail })
      }
      case 3:
        // 记录里只有说的内容（“私信：……”“选了 3号、5号”），前面加上是谁说的
        return entry.messager >= 1 && entry.messager < STORYTELLER_SEAT
          ? t('{who}：{detail}', { who: t('{seat}号 {character}', { seat: entry.messager, character: entry.characterName }), detail: entry.message })
          : t('{who}：{detail}', { who: t('说书人'), detail: entry.message })
      case 4: {
        // 说书人（21）可以被提名，也可以提名（无神论者这类局）
        const who = (num: number, name: string) => (num >= STORYTELLER_SEAT ? t('说书人') : t('{seat}号玩家 {character}', { seat: num, character: name }))
        const traveler = isExile(entry)
        const a = who(n[0] ?? entry.messager, c[0] ?? entry.characterName)
        const b = who(n[1] ?? STORYTELLER_SEAT, c[1] ?? '')
        return traveler ? t('{a} 要流放 {b}', { a, b }) : t('{a} 提名了 {b}', { a, b })
      }
      case 5:
        // 记录自带的文字里投票是空的
        return voteText(entry)
      case 6: {
        const who = t('{seat}号玩家 {character}', { seat: entry.messager, character: entry.characterName })
        const kind = kinds?.get(entry.id)
        if (kind === '被处决') return t('{who} 被处决', { who }) // i18n-ignore DeathKind 是数据值
        if (kind === '被流放') return t('{who} 被流放', { who }) // i18n-ignore DeathKind 是数据值
        return t('{who} 死亡', { who })
      }
      default:
        return entry.logText.split('\n').filter((l) => !l.startsWith('====')).join(' ').replace(/^[ \t]+|[ \t]+$/g, '')
    }
  },

  color(entry: GameLogEntry): string {
    switch (entry.type) {
      case 6: return 'var(--demonInk)'
      case 12: return 'var(--townsfolk)'
      case 4: case 5: return 'var(--ink)'
      default: return 'color-mix(in srgb, var(--ink) 75%, transparent)'
    }
  },

  isBold(entry: GameLogEntry): boolean {
    return [4, 6, 12].includes(entry.type)
  },
}


const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`

/** names：结束那一刻各座位的昵称（有就写在角色名下面） */
export function ReviewTimeline({ game, names }: { game: GameSaveData; names?: string[] }) {
  const kinds = deathKinds(game.allLogs)
  return (
    <>
      {/* 座位一行左右滑 */}
      <div className="scroll-hidden" style={{ overflowX: 'auto', background: 'var(--paper)', borderRadius: 14, border: '1px solid var(--line)', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 4, padding: 8, width: 'max-content' }}>
          {game.playersAssignedCharacters.map((c, i) => {
            const isAlive = i < game.playersIsAlive.length ? game.playersIsAlive[i] : true
            return (
              <div key={i} style={{ width: 52, position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                <CachedImage url={c.imageURL} size={34} style={{ opacity: isAlive ? 1 : 0.4 }} />
                <div style={rounded(13, 900)}>{i + 1}</div>
                <div style={{
                  ...rounded(13, 600), color: teamColor(c.team), maxWidth: '100%',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>{c.name}</div>
                {names?.[i] ? (
                  <div style={{
                    ...rounded(11, 600), color: dim(55), maxWidth: '100%', marginTop: -2,
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  }}>{names[i]}</div>
                ) : null}
                {!isAlive ? (
                  <div style={{ position: 'absolute', top: 0, right: 0, color: 'var(--demonInk)' }}>
                    <SFIcon name="xmark" size={13} weight="black" />
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      </div>
      <div style={{ background: 'var(--paper)', borderRadius: 16, border: '1px solid var(--line)', flexShrink: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: 13, alignItems: 'flex-start' }}>
          {ReviewBuilder.segments(game.allLogs).map((segment) => (
            <div key={segment.id} style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'flex-start', width: '100%' }}>
              <div style={{
                ...rounded(17, 900), display: 'flex', alignItems: 'center', gap: 6,
                color: segment.isNight ? 'var(--paper)' : 'var(--ink)', background: segment.isNight ? 'var(--ink)' : 'var(--paper)',
                padding: '4px 11px', borderRadius: 999, border: '1px solid var(--line)',
              }}>
                <SFIcon name={segment.isNight ? 'moon.fill' : segment.isStart ? 'flag.fill' : 'sun.max.fill'} size={17} weight="black" />
                <span>{segment.title}</span>
              </div>
              {segment.entries.length === 0 ? (
                <div style={{ ...rounded(14), color: dim(40), paddingLeft: 8 }}>{t('没有记录')}</div>
              ) : null}
              {segment.entries.map((entry: GameLogEntry) => (
                <div
                  key={entry.id}
                  className="ai-select-text"
                  style={{
                    ...rounded(15, ReviewBuilder.isBold(entry) ? 700 : 400), color: ReviewBuilder.color(entry),
                    paddingLeft: 8, width: '100%', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                  }}
                >{ReviewBuilder.text(entry, kinds)}</div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

/** 说书人点过“结束游戏”的局：标出已结束和胜利方 */
export function EndedBadge({ winner, size = 14 }: { winner?: string; size?: number }) {
  if (winner !== 'good' && winner !== 'evil') return null
  return (
    <span style={{
      ...rounded(size, 900), display: 'inline-flex', alignItems: 'center', gap: 4, alignSelf: 'flex-start', whiteSpace: 'nowrap',
      padding: '2px 10px', borderRadius: 999, color: winner === 'evil' ? 'var(--inkDemon)' : 'var(--inkTownsfolk)',
      background: `color-mix(in srgb, ${winner === 'evil' ? 'var(--inkDemon)' : 'var(--inkTownsfolk)'} 15%, var(--paper))`,
    }}>
      <SFIcon name="flag.fill" size={size - 1} weight="black" />
      {winner === 'evil' ? t('已结束 · 邪恶阵营胜利') : t('已结束 · 善良阵营胜利')}
    </span>
  )
}
