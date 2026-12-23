// 说书人发来的：信息、角色、魔典（间谍、寡妇看一次的，旁观的人一直看的）（2026-12-21 从 PlayerApp.tsx 拆出来）
import { useState, useEffect, useRef, useMemo } from 'react'
import { t } from '../i18n'
import { usePlayer, seenMessage, ackMessage, replyMessage } from '../net/player'
import type { GrimoireReminder, GrimoireInfo, RoomMessage } from '../net/protocol'
import { rounded } from '../ui/kit'
import { PlainTextArea } from '../ui/PlainTextArea'
import { ChooseMessage, LeaveButton } from './choose'
import { bigButton, field, teamName, teamColor, page } from './styles'
import { inkOf, teamIdColor } from '../game/teams'
import { CachedImage } from '../ui/CachedImage'
import { preloadIcon } from '../ui/iconThumb'
import { SFIcon } from '../ui/SFIcon'
import { useRoleLock, setRoleLocked } from './roleLock'
import { ReminderChipView, CompactSeatCard, secondaryColor } from '../town/SeatCardView'
import { showAlert } from '../ui/Alert'

/** 一条要处理的：信息、选人、角色、发动能力 */
export function PendingMessage({ message: m, onLeave }: { message: RoomMessage; onLeave: () => void }) {
  const room = usePlayer((s) => s.room)
  // 之前已经发过角色：这是换了的新角色（比如舞蛇人换了恶魔）
  const renewed = usePlayer((s) => s.inbox.some((x) => x.kind === 'role' && x.id !== m.id && !x.cancelled && x.sentAt <= m.sentAt))
  const seats = room?.seats.length ?? 0
  const seatNames = (room?.seats ?? []).map((x) => x.name)
  const alive = room?.alive ?? []
  const mySeat = usePlayer((s) => s.seat)
  const [reply, setReply] = useState('')
  // 显示在手机上了：告诉说书人他收到了、在看（页面在前台才算，免得手机揣在兜里也显示“在看”）
  useEffect(() => {
    if (m.seenAt || m.readAt) return
    const mark = () => { if (document.visibilityState === 'visible') seenMessage(m.id) }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => document.removeEventListener('visibilitychange', mark)
  }, [m.id, m.seenAt, m.readAt])

  if (m.kind === 'choose') return <ChooseMessage m={m} seats={seats} seatNames={seatNames} alive={alive} mySeat={mySeat} onLeave={onLeave} />

  if (m.kind === 'role' && m.role) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16, justifyContent: 'center' }}>
        <div style={{ ...rounded(24, 900), textAlign: 'center' }}>{renewed ? t('你的角色变了') : t('说书人发来了你的角色')}</div>
        {renewed ? <div style={{ ...rounded(16, 800), textAlign: 'center' }}>{t('说书人发来了你现在的角色，以这个为准')}</div> : null}
        <div style={{ ...rounded(15, 600), textAlign: 'center', opacity: 0.65, lineHeight: 1.4 }}>{t('长按按钮，进度条满后显示，松手就藏起来。别让旁边的人看到')}</div>
        <RoleHold role={m.role} />
        <OffTableNote />
        <button style={bigButton()} onClick={() => ackMessage(m.id)}>{t('记住了')}</button>
      </div>
    )
  }

  if (m.kind === 'grimoire' && m.grimoire) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16, justifyContent: 'center' }}>
        <div style={{ ...rounded(24, 900), textAlign: 'center' }}>{t('说书人给你看魔典')}</div>
        <div style={{ ...rounded(15, 600), textAlign: 'center', opacity: 0.65, lineHeight: 1.4 }}>
          {t('别让旁边的人看到屏幕。只能看一次，点“看完了”就收回')}
        </div>
        <GrimoireOnce id={m.id} grimoire={m.grimoire} />
        <OffTableNote />
      </div>
    )
  }

  if (m.kind === 'ask') {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ ...rounded(26, 900), textAlign: 'center', marginTop: 8 }}>{t('说书人请你发动能力')}</div>
        {m.text ? <div style={{ ...rounded(17, 700), textAlign: 'center', lineHeight: 1.4 }}>{m.text}</div> : null}
        <div style={{ ...rounded(14, 600), opacity: 0.6, textAlign: 'center' }}>{t('只有说书人能看到，打字时注意遮挡屏幕')}</div>
        <PlainTextArea
          value={reply}
          onChange={setReply}
          maxLength={500}
          placeholder={t('写下你的选择，比如：我猜 3号 是小恶魔')}
          style={{ ...field, lineHeight: 1.4, flexShrink: 0, minHeight: 120, maxHeight: 220 }}
        />
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <LeaveButton onClick={onLeave} />
          <button style={{ ...bigButton(true, !reply.trim()), width: 'auto', flex: 1 }} disabled={!reply.trim()} onClick={() => replyMessage(m.id, reply.trim())}>{t('发给说书人')}</button>
        </div>
        <button style={bigButton(false)} onClick={() => replyMessage(m.id, '')}>{t('这次不发动')}</button>
      </div>
    )
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ ...rounded(16, 800), textAlign: 'center', opacity: 0.6, marginTop: 6 }}>{t('说书人给你的信息')}</div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ ...rounded(m.text.length > 40 ? 26 : m.text.length > 16 ? 34 : 46, 900), textAlign: 'center', lineHeight: 1.3, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {m.text}
        </div>
      </div>
      <OffTableNote />
      <button style={bigButton()} onClick={() => ackMessage(m.id)}>{t('知道了')}</button>
    </div>
  )
}
/**
 * 别截图、别给别人看（2026-12-13 用户要的）：手机上的角色和信息拿给别人看，线下对局做不到，算场外；
 * 提线木偶、疯子、双生花这类板子，恶魔、爪牙的信息截图一给就是铁证。所有人看到的都一样，免得旁边的人从提醒的样子猜出谁是邪恶
 */
export function OffTableNote() {
  return (
    <div style={{
      ...rounded(13, 800), lineHeight: 1.4, textAlign: 'center', padding: '7px 12px', borderRadius: 12, flexShrink: 0,
      border: '2px dashed var(--warningRed)', color: 'var(--warningRed)',
    }}>
      {t('请勿截图，也不要把屏幕或聊天记录展示给其他玩家，这属于场外信息。')}
    </div>
  )
}
export function RoleCard({ role }: { role: NonNullable<RoomMessage['role']> }) {
  // 2026-12-19 改版：浅浅的阵营色底，一圈阵营色细框，角色名用阵营色
  const ink = inkOf(teamColor[role.team] ?? 'var(--neutralTeam)')
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '20px 16px', borderRadius: 22,
      background: `color-mix(in srgb, ${ink} 12%, var(--paper))`, boxShadow: `inset 0 0 0 2px ${ink}`, color: 'var(--ink)',
    }}>
      <div style={{ width: 100, height: 100, borderRadius: '50%', background: 'var(--disc)', boxShadow: `inset 0 0 0 2px ${ink}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CachedImage url={role.imageURL} size={90} />
      </div>
      <div style={{ ...rounded(30, 900), color: ink }}>{role.name}</div>
      <div style={{ ...rounded(14, 800), color: ink }}>{teamName[role.team] ?? ''}</div>
      <div style={{ ...rounded(16, 600), lineHeight: 1.4, textAlign: 'center' }}>{role.ability}</div>
    </div>
  )
}
export const HOLD_MS = 800
/** 长按满进度条才显示自己的角色，松手就藏起来；碰一下不会显示 */
export function RoleHold({ role, label = t('长按查看我的角色'), lockable = false }: { role: NonNullable<RoomMessage['role']>; label?: string; lockable?: boolean }) {
  const [holding, setHolding] = useState(false)
  const [show, setShow] = useState(false)
  const locked = useRoleLock((s) => s.locked)
  const isLocked = lockable && locked
  const timer = useRef(0)
  const start = (e: React.PointerEvent) => {
    if (isLocked) return
    // 手指稍微挪一下也不算松手
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* 有的浏览器不支持 */ }
    setHolding(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setShow(true), HOLD_MS)
  }
  const stop = () => {
    window.clearTimeout(timer.current)
    setHolding(false)
    setShow(false)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  // 先把角色图标下载好，长按显示时不会空着
  useEffect(() => { preloadIcon(role.imageURL, 96) }, [role.imageURL])
  return (
    <div data-tour="role-hold" style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
      <button
        disabled={isLocked}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          ...bigButton(false, isLocked), flex: 1, position: 'relative', overflow: 'hidden', touchAction: 'none',
          userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none',
        }}
      >
        {/* 进度条：按住时从左往右涨满，松手立刻清零 */}
        <span style={{
          position: 'absolute', left: 0, top: 0, bottom: 0, width: holding ? '100%' : '0%', background: 'var(--ink)', opacity: 0.2,
          transition: holding ? `width ${HOLD_MS}ms linear` : 'none',
        }} />
        <span style={{ position: 'relative' }}>{isLocked ? t('身份已锁住') : holding ? t('继续按住…') : label}</span>
      </button>
      {lockable ? (
        <button
          aria-label={locked ? t('解锁身份') : t('锁住身份')}
          onClick={() => setRoleLocked(!locked)}
          style={{
            width: 58, flexShrink: 0, borderRadius: 16, border: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: locked ? 'var(--ink)' : 'var(--panel2)', color: locked ? 'var(--paper)' : 'var(--ink)',
          }}
        >
          <SFIcon name={locked ? 'lock' : 'lock.open'} size={24} weight="bold" />
        </button>
      ) : null}
      {show ? (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'var(--mainbg)', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14, padding: 20, pointerEvents: 'none' }}>
          <RoleCard role={role} />
          <div style={{ ...rounded(15, 700), opacity: 0.6, textAlign: 'center' }}>{t('松手就会藏起来')}</div>
        </div>
      ) : null}
    </div>
  )
}
/** 打开过的魔典（刷新页面后也记得，不能靠刷新再看一遍） */
export const GRIMOIRE_OPENED_KEY = 'RoomGrimoireOpened'
/**
 * 魔典只能看一次：点“查看魔典”全屏打开（能上下滑），点“看完了”就告诉中转看完了，中转会删掉内容。
 * 打开后刷新页面也算看完了。说书人允不允许截图是线下自己说的，这里不管
 */
export function GrimoireOnce({ id, grimoire }: { id: string; grimoire: GrimoireInfo }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    try { if (localStorage.getItem(GRIMOIRE_OPENED_KEY) === id) ackMessage(id) } catch { /* 存不了就算了 */ }
  }, [id])
  // 先把图标下载好，打开时不会空着
  useEffect(() => {
    for (const r of [...grimoire.seats.map((s) => s.role), ...grimoire.bluffs]) preloadIcon(r.imageURL)
  }, [grimoire])
  const open = () => {
    try { localStorage.setItem(GRIMOIRE_OPENED_KEY, id) } catch { /* 存不了就算了 */ }
    setShow(true)
  }
  const done = () => {
    setShow(false)
    ackMessage(id)
  }
  return (
    <>
      <button style={bigButton()} onClick={open}>{t('查看魔典')}</button>
      {show ? <GrimoireView grimoire={grimoire} onClose={done} /> : null}
    </>
  )
}
/** 魔典：每个座位的号码、昵称、角色、死活和标记，下面是恶魔伪装和全局标记。格子按内容高矮排，放不下就上下滑 */
function GrimoireView({ grimoire, onClose }: { grimoire: GrimoireInfo; onClose: () => void }) {
  return (
    <div style={{ ...page, zIndex: 50, gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
        <div style={{ flex: 1, lineHeight: 1.2 }}>
          <div style={rounded(22, 900)}>{t('魔典')}</div>
          <div style={{ ...rounded(12, 700), opacity: 0.6 }}>{t('只能看一次，点“看完了”后不能再看')}</div>
        </div>
        <button onClick={onClose} style={{ ...rounded(16, 900), padding: '8px 16px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)' }}>{t('看完了')}</button>
      </div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <GrimoireGrid grimoire={grimoire} />
      </div>
    </div>
  )
}
/** 魔典的内容（间谍、寡妇看一次的，和旁观的人一直看的）：卡片和说书人手机上的一样（town/SeatCardView.tsx），点角色名看能力 */
export function GrimoireGrid({ grimoire }: { grimoire: GrimoireInfo }) {
  // 只取座位列表本身（在 store 里取新数组会让页面不停重画）
  const roomSeats = usePlayer((s) => s.room?.seats)
  const script = usePlayer((s) => s.script)
  const roles = useMemo(() => new Map([...(script?.characters ?? []), ...(script?.travelers ?? []), ...(script?.fabled ?? [])].map((c) => [c.name, c])), [script])
  const names = (roomSeats ?? []).map((x) => x.name)
  /** 标签：底色按来源角色的类型（旧版说书人没发，就按剧本里那个角色的），图标是来源角色的 */
  const chip = (r: GrimoireReminder, key: string) => {
    const src = roles.get(r.from)
    const team = r.team ?? (src ? ['townsfolk', 'outsider', 'minion', 'demon', 'traveler'].indexOf(src.team) : -1)
    return (
      <ReminderChipView key={key} effect={r.effect} imageURL={src?.imageURL ?? ''} color={teamIdColor(team)} number={r.seat ?? -1} reversed={!!r.reversed} fontScale={1} compact />
    )
  }
  const showAbility = (i: number, name: string) => {
    if (!name) return
    showAlert({ title: `${t('{n}号', { n: i + 1 })}${names[i] ? ` ${names[i]}` : ''} ${name}`, message: roles.get(name)?.ability || t('这个角色没有能力描述'), buttons: [{ label: t('知道了') }] })
  }
  return (
    <>
      {grimoire.globals.length ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, justifyContent: 'center' }}>{grimoire.globals.map((r, i) => chip(r, `g${i}`))}</div>
      ) : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', alignItems: 'start', gap: 8 }}>
        {grimoire.seats.map((s, i) => (
          <div key={i} style={{ display: 'flex', minWidth: 0 }}>
            <CompactSeatCard
              index={i} name={s.role.name} nickname={names[i] ?? ''} team={s.role.team} imageURL={s.role.imageURL} alive={s.alive} fontScale={1}
              onName={() => showAbility(i, s.role.name)}
              below={!s.alive && !s.deadVote ? <div style={{ ...rounded(10, 800), color: secondaryColor(s.role.team), opacity: 0.75, padding: '0 1px' }}>{t('没有死人票')}</div> : null}
              chips={s.reminders.map((r, k) => chip(r, `${k}-${r.from}-${r.effect}`))}
            />
          </div>
        ))}
      </div>
      {grimoire.bluffs.length ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={rounded(15, 900)}>{t('恶魔伪装')}</span>
          {grimoire.bluffs.map((b, i) => (
            <button key={i} onClick={() => showAlert({ title: b.name, message: roles.get(b.name)?.ability || t('这个角色没有能力描述'), buttons: [{ label: t('知道了') }] })}
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 10px 3px 3px', borderRadius: 999, background: teamColor[b.team] ?? 'var(--neutralTeam)', color: secondaryColor(b.team) }}>
              <span style={{ width: 28, height: 28, borderRadius: '50%', background: secondaryColor(b.team), overflow: 'hidden', flexShrink: 0 }}><CachedImage url={b.imageURL} size={28} /></span>
              <span style={rounded(15, 800)}>{b.name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </>
  )
}
