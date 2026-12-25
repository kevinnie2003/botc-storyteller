// 手机上的圆桌摆法（2026-12-19 加的）：座位围成一圈，像实体魔典。标签从座位往圈里长（最多两个，多的写“+n”），
// 点角色名在中间看这个座位的全部标签、能力，在那里加标签。大屏也用它
import { useLayoutEffect, useRef, useState } from 'react'
import { useGame } from '../game/store'
import { useSettings } from '../settings/store'
import { isPlayerTeam, teamIdInk, teamInk } from '../game/teams'
import { getImageURL, openCharacterSelection, openTagPicker, toggleAlive } from '../game/actions'
import { townPhase } from '../game/phase'
import { CachedImage } from '../ui/CachedImage'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { useSeatNickname } from '../net/host'
import { useChipPress } from './chipMenu'
import { ringShape, wideRingHeight } from './ringLayout'
import { PlusButton, ReminderChip, showSeat } from './PlayerCard'
import type { Reminder } from '../game/types'
import { useCompact } from '../ui/compact'
import { t } from '../i18n'

/** 圈上最多直接挂几个标签，多的写“+n”，点开中间看 */
const SHOWN = 2

function tokenSize(count: number) {
  return count <= 8 ? 58 : count <= 10 ? 52 : count <= 12 ? 46 : 40
}

function RingSeat({ index, size, selected, onSelect }: { index: number; size: number; selected: boolean; onSelect: () => void }) {
  const character = useGame((s) => s.playersAssignedCharacters[index])
  const nickname = useSeatNickname(index)
  const alive = useGame((s) => (index < s.playersIsAlive.length ? s.playersIsAlive[index] : true))
  const awake = useGame((s) => s.currentlyAwakePlayerIndex === index && (s.gameState === 1 || s.gameState === 3))
  const hide = useSettings((s) => s.hideTeamColors)
  if (!character) return null
  const ink = hide && isPlayerTeam(character.team) ? 'var(--muted)' : teamInk(character.team)
  const first = index === 0
  return (
    <div style={{ width: size + 34, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ position: 'relative', width: size, height: size, opacity: alive ? 1 : 0.45 }}>
        <div
          onClick={() => openCharacterSelection(index)}
          data-tour={first ? 'card.icon' : undefined}
          style={{
            width: size, height: size, borderRadius: '50%', background: 'var(--disc)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: `inset 0 0 0 2.5px ${ink}${awake ? ', 0 0 0 3px var(--accent), 0 0 16px color-mix(in srgb, var(--accent) 55%, transparent)' : ', 0 3px 8px rgba(0,0,0,.18)'}`,
          }}
        >
          <CachedImage url={character.imageURL} size={Math.round(size * 0.8)} grayscale={hide || !alive} />
        </div>
        {/* 号码：点一下看能力、改死活 */}
        <button
          onClick={() => showSeat(index, nickname)}
          data-tour={first ? 'card.number' : undefined}
          style={{
            ...rounded(14, 900), position: 'absolute', left: -12, top: -5, width: 28, height: 28, borderRadius: '50%',
            background: awake ? 'var(--accent)' : 'var(--mainbg)', color: awake ? 'var(--accentInk)' : 'var(--ink)',
            boxShadow: awake ? undefined : 'inset 0 0 0 1.5px var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            textDecoration: alive ? undefined : 'line-through',
          }}
        >{index + 1}</button>
        {/* 加标签：和号码对称放在右上角（2026-12-19，以前要先点角色名、在中间点 ⊕，用户找不到） */}
        <button
          aria-label={t('加标记')}
          onClick={() => openTagPicker(index)}
          data-tour={first ? 'card.plus' : undefined}
          style={{
            position: 'absolute', right: -6, top: -5, width: 22, height: 22, borderRadius: '50%',
            background: 'var(--mainbg)', color: 'var(--ink)', boxShadow: 'inset 0 0 0 1.5px var(--muted)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <SFIcon name="plus" size={12} weight="bold" />
        </button>
      </div>
      {/* 角色名：点一下在中间看这个座位 */}
      <button
        onClick={onSelect}
        data-tour={first ? 'card.name' : undefined}
        style={{
          // 一个词很长的（Washerwoman）字小一点，免得从中间断开
          ...rounded(longWord(character.name) ? 11.5 : 13, 800), marginTop: -8, position: 'relative', maxWidth: size + 56, padding: '2px 8px', borderRadius: 7,
          background: ink, color: '#fff', lineHeight: 1.2, textAlign: 'center', overflowWrap: 'break-word', ...twoLines,
          boxShadow: selected ? '0 0 0 2px var(--mainbg), 0 0 0 4px var(--ink)' : undefined, opacity: alive ? 1 : 0.6,
        }}
      >{character.name || t('未分配')}</button>
      {nickname ? <div style={{ ...rounded(11.5, 700), color: 'var(--muted)', marginTop: 2, maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nickname}</div> : null}
    </div>
  )
}

/** 圆桌上位置窄：长的角色名、标签（英文的 Red Herring、Fortune Teller）在空格处折成最多两行，不截成省略号；
 *  角色名可以比座位宽一点，标签也留够一个英文单词的宽度，免得单词从中间断开 */
const twoLines: React.CSSProperties = { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden' }
/** 角色名里有没有一个词超过 9 个字母（只看拉丁字母，中文本来就短） */
const longWord = (text: string) => text.split(/\s+/).some((w) => /^[\x20-\x7e]{10,}$/.test(w))

/** 挂在座位朝圈里那一侧的一个标签：来源角色的小图标加字，白底、阵营色的圈，暗处也看得清。点一下出菜单（移除、倒置） */
function RingTag({ index, i, reminder }: { index: number; i: number; reminder: Reminder }) {
  const hide = useSettings((s) => s.hideTeamColors)
  const characters = useGame((s) => s.characters)
  const press = useChipPress(index, i)
  const ink = hide ? 'var(--muted)' : teamIdInk(reminder.team)
  // 英文的长单词（Poisoned、Townsfolk）放不下：省掉来源的小图标，字小一点，号码照留着
  const tight = /[A-Za-z]{7,}/.test(reminder.effect)
  const imageURL = tight ? '' : getImageURL(reminder.from, characters)
  return (
    <div
      {...press}
      style={{
        display: 'flex', alignItems: 'center', gap: 2, minHeight: 26, maxWidth: '100%', padding: imageURL ? '2px 8px 2px 2px' : '2px 8px', borderRadius: 13,
        background: 'var(--paper)', boxShadow: `inset 0 0 0 1.5px ${ink}, 0 2px 6px rgba(0,0,0,.22)`, cursor: 'pointer',
        transform: reminder.isReversed ? 'rotate(180deg)' : undefined,
      }}
    >
      {reminder.playerId >= 0 ? <span style={{ ...rounded(12, 900), color: ink, flexShrink: 0, padding: imageURL ? '0 1px 0 6px' : undefined }}>{reminder.playerId + 1}</span> : null}
      {imageURL ? (
        <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--disc)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
          <CachedImage url={imageURL} size={20} grayscale={hide} />
        </span>
      ) : null}
      <span style={{ ...rounded(tight ? 12 : 13, 800), color: ink, lineHeight: 1.15, minWidth: 0, overflowWrap: 'break-word', ...twoLines }}>{reminder.effect}</span>
    </div>
  )
}

function SeatTags({ index, width, align, onMore }: { index: number; width: number; align: 'start' | 'end' | 'center'; onMore: () => void }) {
  const reminders = useGame((s) => s.playersStates[index]) ?? []
  if (!reminders.length) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: align === 'center' ? 'center' : `flex-${align}`, gap: 3, maxWidth: width }}>
      {reminders.slice(0, SHOWN).map((r, i) => <RingTag key={`${i}-${r.from}-${r.effect}`} index={index} i={i} reminder={r} />)}
      {reminders.length > SHOWN ? (
        <button onClick={onMore} style={{ ...rounded(13, 800), height: 24, padding: '0 9px', borderRadius: 999, background: 'var(--paper)', color: 'var(--ink)', boxShadow: 'inset 0 0 0 1.5px var(--line), 0 2px 6px rgba(0,0,0,.22)' }}>+{reminders.length - SHOWN}</button>
      ) : null}
    </div>
  )
}

/** 圈中间：没选座位时写第几夜、几人存活；选了就是这个座位的标签、能力和“死亡 / 复活” */
function Middle({ seat, width, onClose }: { seat: number | null; width: number; onClose: () => void }) {
  const gameState = useGame((s) => s.gameState)
  const phase = useGame(townPhase)
  const ended = useGame((s) => !!s.gameWinner)
  const aliveCount = useGame((s) => s.aliveCount)
  const count = useGame((s) => s.playersAssignedCharacters.length)
  const character = useGame((s) => (seat === null ? undefined : s.playersAssignedCharacters[seat]))
  const reminders = useGame((s) => (seat === null ? undefined : s.playersStates[seat])) ?? []
  // 配版时没有死活可改
  const alive = useGame((s) => (seat === null || s.gameState === 0 ? undefined : s.playersIsAlive[seat]))
  const nickname = useSeatNickname(seat ?? -1)
  const fontScale = useSettings((s) => s.cardFontScale)
  const hide = useSettings((s) => s.hideTeamColors)
  if (seat !== null && character) {
    const ink = hide && isPlayerTeam(character.team) ? 'var(--muted)' : teamInk(character.team)
    return (
      <div className="st-raised" style={{
        width, maxHeight: '100%', padding: 12, borderRadius: 16, background: 'var(--paper)', boxShadow: '0 6px 20px rgba(0,0,0,.18)',
        display: 'flex', flexDirection: 'column', gap: 8, animation: 'st-fade .15s ease-out',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button onClick={() => showSeat(seat, nickname)} style={{ flex: 1, minWidth: 0, textAlign: 'left', color: ink }}>
            <div style={{ ...rounded(15, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('{n}号', { n: seat + 1 })} {character.name || t('未分配')}</div>
            {nickname ? <div style={{ ...rounded(11, 600), color: 'var(--muted)' }}>{nickname}</div> : null}
          </button>
          <button aria-label={t('关闭')} onClick={onClose} style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', flexShrink: 0 }}>
            <SFIcon name="xmark" size={14} weight="bold" />
          </button>
        </div>
        {/* 标签太多放不下时这一块自己滑动，底下的按钮一直露着 */}
        <div className="scroll-hidden" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 32, overflowY: 'auto' }}>
          {reminders.map((r, i) => <ReminderChip key={`${i}-${r.from}-${r.effect}`} index={seat} reminderIndex={i} reminder={r} fontScale={fontScale} compact />)}
          <PlusButton index={seat} />
        </div>
        {character.ability ? (
          <div className="scroll-hidden" style={{ ...rounded(12, 600), color: 'var(--muted)', lineHeight: 1.4, maxHeight: 70, overflowY: 'auto', flexShrink: 0 }}>{character.ability}</div>
        ) : null}
        {/* 和点号码弹的窗口里那个一样（2026-12-23 用户要的：圆桌点角色名以前只看得到能力） */}
        {alive === undefined ? null : (
          <button onClick={() => toggleAlive(seat)} style={{ ...rounded(15, 800), minHeight: 40, flexShrink: 0, borderRadius: 12, background: 'var(--panel2)', color: 'var(--warningRed)' }}>
            {alive ? t('{n}号死亡', { n: seat + 1 }) : t('{n}号复活', { n: seat + 1 })}
          </button>
        )}
      </div>
    )
  }
  const night = gameState === 1 || gameState === 3
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, pointerEvents: 'none' }}>
      <div style={{ ...rounded(18, 900), display: 'flex', alignItems: 'center', gap: 6 }}>
        {gameState !== 0 ? <SFIcon name={ended ? 'flag.fill' : night ? 'moon.fill' : 'sun.max.fill'} size={18} /> : null}{phase}
      </div>
      <div style={{ ...rounded(13, 700), color: 'var(--muted)' }}>{t('{n} 人存活', { n: gameState === 0 ? count : aliveCount })}</div>
    </div>
  )
}

/**
 * 一个座位的标签放在哪：从座位朝圈中心长，紧挨着座位，一看就是这个座位的。
 * 朝哪边长看座位在圈上的方向：两条长边上的横着往里、和图标一样高；上面的在昵称下面往下长，下面的在号码上面往上长
 */
function tagPlace(p: { x: number; y: number }, cx: number, cy: number, size: number) {
  const dx = cx - p.x
  const dy = cy - p.y
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const sideways = Math.abs(uy) < 0.5
  let x = p.x + ux * (size / 2 + 6)
  let y = sideways ? p.y : p.y + uy * (size / 2 + 6)
  // 往下长的避开自己的名字和昵称，往上长的避开号码
  if (!sideways && uy > 0) y = Math.max(y, p.y + size / 2 + 30)
  if (!sideways && uy < 0) y = Math.min(y, p.y - size / 2 - 12)
  const tx = ux > 0.35 ? '0' : ux < -0.35 ? '-100%' : '-50%'
  const ty = sideways ? '-50%' : uy > 0 ? '0' : '-100%'
  if (Math.abs(ux) <= 0.35) x = p.x
  const align = ux > 0.35 ? 'start' as const : ux < -0.35 ? 'end' as const : 'center' as const
  // 横着能放多宽：到圈中线为止
  const room = align === 'center' ? 0 : Math.abs(cx - x) - 6
  return { left: x, top: y, tx, ty, align, room }
}

export function RingView() {
  const count = useGame((s) => Math.min(s.playersAssignedCharacters.length, s.playersStates.length, s.playersIsAlive.length))
  const [selected, setSelected] = useState<number | null>(null)
  // 哪些座位身上有标签（拼成字符串，选择器不返回新数组）
  const tagged = useGame((s) => s.playersStates.map((x) => (x.length ? 1 : 0)).join('')).split('').map((x) => x === '1')
  const ref = useRef<HTMLDivElement>(null)
  const compact = useCompact()
  const [w, setW] = useState(0)
  // 大屏：屏幕上给圆桌留了多高（滑动的那一块，减去圆桌上面和下面的东西）
  const [room, setRoom] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let scroller = compact ? null : el.parentElement
    while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    const measure = () => {
      setW(el.clientWidth)
      if (!scroller) return
      const above = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      let below = 12
      for (let n: Element = el; n.parentElement && n !== scroller; n = n.parentElement) {
        for (let next = n.nextElementSibling; next; next = next.nextElementSibling) below += next.getBoundingClientRect().height + 10
        if (n.parentElement === scroller) break
      }
      setRoom(Math.floor(scroller.clientHeight - above - below))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    if (scroller) {
      ro.observe(scroller)
      if (scroller.firstElementChild) ro.observe(scroller.firstElementChild)
    }
    return () => ro.disconnect()
  }, [compact])
  // 大屏座位大一点
  const size = Math.round(tokenSize(count) * (compact ? 1 : 1.2))
  const seatW = size + 34
  // 手机屏幕是竖的，用竖着的长椭圆，圈里多留地方挂标签；大屏是横的，扁一点
  const h = Math.round(compact ? Math.max(w * 1.6, 520) : wideRingHeight(count, w, room, size))
  // 座位图标的圆心在椭圆上：上面留号码，下面留名字和昵称
  const { cx, cy, rx, ry, seats: positions } = ringShape(count, w, h, size)
  // 标签最宽多少：横着往里的不过圈中线，竖着的不比两个座位的间距宽
  const gap = positions.length > 1 ? Math.hypot(positions[1].x - positions[0].x, positions[1].y - positions[0].y) : w
  const inner = Math.min(2 * rx - seatW - 30, 240)
  return (
    <div ref={ref} data-tour="ring" style={{ position: 'relative', width: '100%', height: h }}>
      {w > 0 ? (
        <>
          {/* 座位到它的标签连一道线，挤的时候也分得清是谁身上的 */}
          <svg width={w} height={h} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1 }}>
            {positions.map((p, i) => {
              if (!tagged[i]) return null
              const place = tagPlace(p, cx, cy, size)
              return <line key={i} x1={p.x} y1={p.y} x2={place.left} y2={place.top} stroke="var(--muted)" strokeWidth={2} strokeLinecap="round" opacity={0.7} />
            })}
          </svg>
          {positions.map((p, i) => {
            const place = tagPlace(p, cx, cy, size)
            const width = place.align === 'center' ? Math.max(84, Math.min(120, gap - 6)) : Math.max(100, Math.min(130, place.room))
            return (
              <div key={`tag${i}`} style={{ position: 'absolute', left: place.left, top: place.top, transform: `translate(${place.tx}, ${place.ty})`, zIndex: 3 }}>
                <SeatTags index={i} width={width} align={place.align} onMore={() => setSelected(i)} />
              </div>
            )
          })}
          {positions.map((p, i) => (
            <div key={i} data-seat={i} style={{ position: 'absolute', left: p.x, top: p.y - size / 2 - 5, transform: 'translateX(-50%)', zIndex: 2 }}>
              <RingSeat index={i} size={size} selected={selected === i} onSelect={() => setSelected(selected === i ? null : i)} />
            </div>
          ))}
          <div style={{ position: 'absolute', left: cx, top: cy, transform: 'translate(-50%, -50%)', zIndex: 4, maxHeight: 2 * ry - size - 60, display: 'flex' }}>
            <Middle seat={selected !== null && selected < count ? selected : null} width={inner} onClose={() => setSelected(null)} />
          </div>
        </>
      ) : null}
    </div>
  )
}
