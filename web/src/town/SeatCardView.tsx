// 魔典卡片的样子（不碰 store）：说书人手机上的卡片（PlayerCard.tsx 的 CompactPlayerCard）和旁观的人、间谍看的魔典
// （player/PlayerApp.tsx 的 GrimoireGrid）用同一份，两边长得一样（2026-12-13 用户要的）
import type React from 'react'
import { isPlayerTeam, teamShortName } from '../game/teams'
import { CachedImage } from '../ui/CachedImage'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { FitText } from './FitText'

export const mainColor = (team: string, hide: boolean) => {
  if (hide && isPlayerTeam(team)) return 'var(--neutralTeam)'
  switch (team) {
    case 'minion': return 'var(--minion)'
    case 'demon': return 'var(--demon)'
    case 'townsfolk': return 'var(--townsfolk)'
    case 'outsider': return 'var(--outsider)'
    case 'traveler': return 'var(--traveler)'
    default: return 'var(--mainbg)'
  }
}

export const secondaryColor = (team: string) => {
  switch (team) {
    case 'minion': case 'demon': return 'var(--evilTextBg)'
    case 'townsfolk': case 'outsider': case 'traveler': return 'var(--goodTextBg)'
    default: return 'var(--ink)'
  }
}

/** 卡片下方的一个标签的样子（说书人那边再套上点一下出菜单） */
export function ReminderChipView({ effect, imageURL, color, number, reversed, fontScale, compact = false, grayscale = false, ...rest }: {
  effect: string
  imageURL: string
  /** 标签底色（来源角色的类型） */
  color: string
  /** 标签上的座位号（从 0 开始），没有是 -1 */
  number: number
  reversed: boolean
  fontScale: number
  /** 手机版的小标签 */
  compact?: boolean
  grayscale?: boolean
} & React.HTMLAttributes<HTMLDivElement>) {
  const fs = (b: number) => Math.round(b * fontScale)
  const hasNumber = number >= 0
  // 手机版：高 30，图标 26
  const h = compact ? 30 : 42
  const inner = compact ? 26 : 36
  const icon = compact ? 25 : 35
  const font = compact ? fs(14) : fs(18)
  return (
    <div
      {...rest}
      style={{
        display: 'flex', alignItems: 'center', minWidth: compact ? 34 : 50, height: h, padding: compact ? '0 2px' : '0 3px', maxWidth: '100%',
        background: color, borderRadius: h / 2, cursor: rest.onClick || rest.onPointerDown ? 'pointer' : undefined,
        transform: reversed ? 'rotate(180deg)' : undefined, transition: 'transform .3s ease-in-out',
      }}
    >
      <div style={{
        display: 'flex', alignItems: 'center', flexShrink: 0, paddingLeft: hasNumber ? (compact ? 2 : 3) : 0,
        marginRight: hasNumber || imageURL ? 2 : 0, background: 'var(--goodTextBg)', borderRadius: h / 2,
      }}>
        {hasNumber ? (
          <div style={{ ...rounded(font, 900), lineHeight: `${inner}px`, height: inner, minWidth: compact ? 16 : 24, textAlign: 'center', color }}>
            {number + 1}
          </div>
        ) : null}
        {imageURL ? (
          <div style={{ width: icon, height: icon, borderRadius: '50%', background: 'var(--goodTextBg)' }}>
            <CachedImage url={imageURL} size={icon} grayscale={grayscale} />
          </div>
        ) : <div style={{ width: 0, height: inner }} />}
      </div>
      <div style={{
        ...rounded(font, 700), color: 'var(--goodTextBg)', padding: compact ? '0 4px' : '0 5px', whiteSpace: 'nowrap',
        overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.2, flex: '1 1 auto', minWidth: 0, textAlign: 'center',
      }}>{effect}</div>
    </div>
  )
}

/** 角色名下面的玩家昵称（开着说书人联机、这个座位有人入座才显示） */
export function Nickname({ name, color, size }: { name: string; color: string; size: number }) {
  if (!name) return null
  return (
    <div style={{ ...rounded(size, 700), color, opacity: 0.75, padding: '0 5px', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
      {name}
    </div>
  )
}

/**
 * 手机版卡片的样子：一行座位号、角色名、图标（说书人那边后面还有 ⊕），有标签才多一行。
 * 点哪里做什么由外面给：说书人能切死活、换角色、加标签，旁观的人只能点角色名看能力
 */
export function CompactSeatCard({ index, name, nickname, team, imageURL, alive, aliveKnown = true, hide = false, fontScale, chips, first = false, onNumber, onName, onIcon, extra, below }: {
  index: number
  name: string
  nickname: string
  team: string
  imageURL: string
  alive: boolean
  aliveKnown?: boolean
  hide?: boolean
  fontScale: number
  /** 标签（已经画好的） */
  chips: React.ReactNode[]
  /** 第一张卡片：新手教程要圈的地方 */
  first?: boolean
  onNumber?: () => void
  onName?: () => void
  onIcon?: () => void
  /** 图标后面再放的东西（说书人的 ⊕） */
  extra?: React.ReactNode
  /** 名字下面再写一行（旁观看的：死人票） */
  below?: React.ReactNode
}) {
  const main = mainColor(team, hide)
  const secondary = secondaryColor(team)
  const size = 32
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', borderRadius: 14, overflow: 'hidden' }} data-tour={first ? 'card' : undefined}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 3, height: 48, padding: extra ? '0 4px 0 6px' : '0 6px', background: main,
        opacity: !aliveKnown ? 0 : alive ? 1 : 0.5, transition: 'opacity .3s ease-in-out, background .3s ease-in-out',
      }}>
        <div
          onClick={onNumber}
          data-tour={first ? 'card.number' : undefined}
          style={{
            position: 'relative', width: size, height: size, flexShrink: 0, borderRadius: '50%',
            background: secondary, color: main, display: 'flex', alignItems: 'center', justifyContent: 'center',
            ...rounded(18, 900), cursor: onNumber ? 'pointer' : undefined,
          }}
        >
          {index + 1}
          <div style={{
            position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
            opacity: !aliveKnown ? 0 : alive ? 0 : 1, transition: 'opacity .3s ease-in-out', pointerEvents: 'none',
          }}>
            <SFIcon name="xmark" size={28} weight="black" color="var(--demon)" />
          </div>
        </div>
        {/* 手机上卡片不写能力，点角色名弹出来看 */}
        <div
          data-tour={first ? 'card.name' : undefined}
          onClick={onName}
          style={{ flex: 1, minWidth: 0, alignSelf: 'stretch', display: 'flex', flexDirection: 'column', justifyContent: 'center', cursor: onName && name ? 'pointer' : undefined }}
        >
          <FitText
            text={name}
            fontSize={Math.round(17 * fontScale)}
            minScale={0.5}
            style={{ ...rounded(Math.round(17 * fontScale), 700), color: secondary, padding: '0 1px', lineHeight: 1.2 }}
          />
          <Nickname name={nickname} color={secondary} size={11} />
          {below}
        </div>
        {hide && isPlayerTeam(team) ? (
          <div style={{ ...rounded(13, 700), width: 13, flexShrink: 0, textAlign: 'center', color: `color-mix(in srgb, ${secondary} 60%, transparent)` }}>
            {teamShortName(team)}
          </div>
        ) : null}
        <div
          onClick={onIcon}
          data-tour={first ? 'card.icon' : undefined}
          style={{ width: size, height: size, flexShrink: 0, borderRadius: '50%', background: secondary, cursor: onIcon ? 'pointer' : undefined }}
        >
          <CachedImage url={imageURL} size={size} grayscale={hide || (!onIcon && !alive)} />
        </div>
        {extra}
      </div>
      {chips.length ? (
        <div
          data-tour={first ? 'card.tags' : undefined}
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '6px 4px', background: 'var(--mainbg)' }}
        >
          {chips}
        </div>
      ) : null}
    </div>
  )
}
