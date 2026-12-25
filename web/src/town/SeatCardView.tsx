// 魔典卡片的样子（不碰 store）：说书人手机上的卡片（PlayerCard.tsx 的 CompactPlayerCard）和旁观的人、间谍看的魔典
// （player/PlayerApp.tsx 的 GrimoireGrid）用同一份，两边长得一样（2026-12-13 用户要的）
import type React from 'react'
import { inkOf, isPlayerTeam, teamInk, teamShortName } from '../game/teams'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'
import { FitText } from './FitText'

/** 设置里“卡片上的字”调过以后实际多大：取到半个像素，不能取整，不然调一格 5% 常常看不出变化 */
export const cardFont = (base: number, scale: number) => Math.round(base * scale * 2) / 2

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
export function ReminderChipView({ effect, imageURL, color, number, reversed, fontScale, compact: _compact, grayscale = false, ...rest }: {
  effect: string
  imageURL: string
  /** 标签底色（来源角色的类型） */
  color: string
  /** 标签上的座位号（从 0 开始），没有是 -1 */
  number: number
  reversed: boolean
  fontScale: number
  /** 以前大屏和手机两种样子，2026-12-19 起统一成一种，留着参数免得改调用的地方 */
  compact?: boolean
  grayscale?: boolean
} & React.HTMLAttributes<HTMLDivElement>) {
  const fs = (b: number) => cardFont(b, fontScale)
  // 字调得很大时，胶囊和图标跟着变高
  const grow = Math.max(1, fontScale / 1.15), icon = Math.round(22 * grow)
  const hasNumber = number >= 0
  // 2026-12-19 改版：浅底的小胶囊，图标、来源座位号、字都用阵营色
  const ink = inkOf(color)
  return (
    <div
      {...rest}
      style={{
        display: 'flex', alignItems: 'center', gap: 3, height: Math.round(26 * grow), maxWidth: '100%', padding: imageURL ? '0 8px 0 2px' : '0 8px',
        background: `color-mix(in srgb, ${ink} 14%, var(--paper))`, color: ink, borderRadius: Math.round(13 * grow),
        cursor: rest.onClick || rest.onPointerDown ? 'pointer' : undefined,
        transform: reversed ? 'rotate(180deg)' : undefined, transition: 'transform .3s ease-in-out',
      }}
    >
      {/* 和以前一样：放标签的人坐几号写在最前面，再是图标、字 */}
      {hasNumber ? <span style={{ ...rounded(fs(12), 900), flexShrink: 0, padding: imageURL ? '0 1px 0 6px' : undefined }}>{number + 1}</span> : null}
      {imageURL ? (
        <div style={{ width: icon, height: icon, borderRadius: '50%', background: 'var(--disc)', flexShrink: 0 }}>
          <CachedImage url={imageURL} size={icon} grayscale={grayscale} />
        </div>
      ) : null}
      <span style={{ ...rounded(fs(13), 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, lineHeight: 1.2 }}>{effect}</span>
    </div>
  )
}

/** 卡片上 ⊕ 的样子（魔典上外面套按钮，设置页的示例卡片直接用） */
export function PlusMark({ size = 26 }: { size?: number }) {
  return (
    <span style={{
      width: size, height: size, borderRadius: '50%', color: 'var(--muted)', boxShadow: 'inset 0 0 0 1.5px var(--line)', flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <SFIcon name="plus" size={Math.round(size * 0.55)} weight="bold" />
    </span>
  )
}

/** 角色名下面的玩家昵称（开着三叉戟联机、这个座位有人入座才显示） */
export function Nickname({ name, color, size }: { name: string; color: string; size: number }) {
  if (!name) return null
  return (
    <div style={{ ...rounded(size, 700), color, opacity: 0.75, padding: '0 5px', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
      {name}
    </div>
  )
}

/**
 * 手机版卡片的样子（2026-12-19 改版）：浅底卡片，顶上一道阵营色的线；一行角色图标、号码、角色名和昵称，有标签时下面一行标签，
 * 没有标签时 ⊕ 放在第一行右边（卡片高度和以前一样）。
 * 点哪里做什么由外面给：说书人能切死活、换角色、加标签，旁观的人只能点角色名看能力
 */
export function CompactSeatCard({ index, name, nickname, team, imageURL, alive, aliveKnown = true, hide = false, fontScale, chips, first = false, awake = false, onNumber, onName, onIcon, extra, below, ability, big = false }: {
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
  /** 夜里正在唤醒他：框起来 */
  awake?: boolean
  onNumber?: () => void
  onName?: () => void
  onIcon?: () => void
  /** 标签后面再放的东西（说书人的 ⊕） */
  extra?: React.ReactNode
  /** 名字下面再写一行（旁观看的：死人票） */
  below?: React.ReactNode
  /** 大屏：卡片大一号，能力写在卡片上，⊕ 一直放在标签那一行 */
  big?: boolean
  ability?: string
}) {
  const ink = hide && isPlayerTeam(team) ? 'var(--muted)' : teamInk(team)
  const token = big ? 48 : 36
  const dead = aliveKnown && !alive
  // 字调大以后 ⊕ 也放到下面一行，不然没标签的卡片名字被它挤小，和旁边的不一样大
  const plusBelow = big || fontScale > 1.15
  return (
    <div
      data-tour={first ? 'card' : undefined}
      style={{
        position: 'relative', display: 'flex', flexDirection: 'column', gap: big ? 8 : 6, width: '100%', padding: big ? '11px 10px 10px' : '6px 6px 6px 7px', borderRadius: big ? 18 : 14,
        background: awake ? 'color-mix(in srgb, var(--accent) 9%, var(--paper))' : 'var(--paper)',
        boxShadow: awake ? '0 0 0 2.5px var(--accent)' : undefined, transition: 'box-shadow .2s, background .2s',
      }}
    >
      <div style={{ position: 'absolute', left: 12, right: 12, top: 0, height: 3, borderRadius: '0 0 3px 3px', background: ink, opacity: dead ? 0.4 : 1 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: token }}>
        {/* 号码是最左边的一个大按钮（弹出能力和“死亡 / 复活”），点得到的地方一直到卡片边上（2026-12-22，以前是一个小灰字，说书人点不到、也看不出能点） */}
        {onNumber ? (
          <button
            aria-label={t('{n}号', { n: index + 1 })}
            onClick={onNumber}
            data-tour={first ? 'card.number' : undefined}
            style={{ flexShrink: 0, alignSelf: 'stretch', display: 'flex', alignItems: 'center', margin: big ? '-11px -4px -4px -10px' : '-6px -3px -3px -7px', padding: big ? '11px 4px 4px 10px' : '6px 3px 3px 7px' }}
          >
            <span style={{
              ...rounded(big ? 21 : 17, 900), width: big ? 40 : 30, height: token, borderRadius: big ? 12 : 10, display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: dead ? 'transparent' : 'var(--panel2)', boxShadow: dead ? 'inset 0 0 0 1.5px var(--line)' : undefined,
              color: dead ? 'var(--muted)' : 'var(--ink)', textDecoration: dead ? 'line-through' : undefined,
            }}>{index + 1}</span>
          </button>
        ) : null}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6, opacity: !aliveKnown ? 0 : dead ? 0.45 : 1, transition: 'opacity .3s ease-in-out' }}>
        <div
          onClick={onIcon}
          data-tour={first ? 'card.icon' : undefined}
          style={{
            width: token, height: token, flexShrink: 0, borderRadius: '50%', background: 'var(--disc)', boxShadow: `inset 0 0 0 ${big ? 3 : 2.5}px ${ink}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: onIcon ? 'pointer' : undefined,
          }}
        >
          <CachedImage url={imageURL} size={Math.round(token * 0.83)} grayscale={hide || dead} />
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center' }}>
          {onNumber ? null : <div style={{ ...rounded(big ? 19 : 15, 800), color: 'var(--muted)', padding: '0 5px 0 2px', minWidth: 20, textDecoration: dead ? 'line-through' : undefined }}>{index + 1}</div>}
          <div
            data-tour={first ? 'card.name' : undefined}
            onClick={onName}
            style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', cursor: onName && name ? 'pointer' : undefined }}
          >
            <FitText
              text={name || t('未分配')}
              fontSize={cardFont(big ? 20 : 16, fontScale)}
              minScale={0.55}
              style={{ ...rounded(cardFont(big ? 20 : 16, fontScale), 800), color: name ? ink : 'var(--muted)', lineHeight: 1.15 }}
            />
            {nickname || dead ? (
              // 放不下时截昵称，“已死亡”一直写全
              <div style={{ ...rounded(cardFont(big ? 13 : 11, fontScale), 600), color: 'var(--muted)', lineHeight: 1.25, whiteSpace: 'nowrap', display: 'flex', gap: 4 }}>
                {nickname ? <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{nickname}</span> : null}
                {dead ? <span style={{ flexShrink: 0 }}>{t('已死亡')}</span> : null}
              </div>
            ) : null}
            {below}
          </div>
          {hide && isPlayerTeam(team) ? (
            <div style={{ ...rounded(13, 700), flexShrink: 0, color: 'var(--muted)' }}>{teamShortName(team)}</div>
          ) : null}
        </div>
        </div>
        {/* 没有标签时 ⊕ 放在这一行右边，卡片只有一行高 */}
        {chips.length || plusBelow ? null : extra ? <div data-tour={first ? 'card.tags' : undefined} style={{ flexShrink: 0, display: 'flex' }}>{extra}</div> : null}
      </div>
      {big && ability ? (
        <div style={{
          ...rounded(cardFont(14, fontScale), 600), color: 'var(--muted)', lineHeight: 1.35, flex: '1 0 auto',
          whiteSpace: 'pre-wrap', wordBreak: 'break-word', opacity: dead ? 0.6 : 1,
        }}>{ability}</div>
      ) : null}
      {chips.length || (plusBelow && extra) ? (
        <div data-tour={first ? 'card.tags' : undefined} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5 }}>
          {chips}
          {extra}
        </div>
      ) : null}
    </div>
  )
}
