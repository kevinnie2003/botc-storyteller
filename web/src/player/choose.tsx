// 说书人让你选人、选角色、打字回答的页面，和先退出时顶上那一条（2026-12-21 从 PlayerApp.tsx 拆出来）
import { useState, useRef } from 'react'
import { t } from '../i18n'
import { CHOOSE_TEAMS, isTextChoose, chooseWhat, chooseTeamLabel } from '../net/choose'
import { usePlayer, respondMessage } from '../net/player'
import type { RoomMessage } from '../net/protocol'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { PlainTextArea } from '../ui/PlainTextArea'
import { field, bigButton } from './styles'

/** 选座位、选角色时点的顺序：选满了再点别的，挤掉最早点的 */
export function togglePick<T>(list: T[], x: T, max: number): T[] {
  return list.includes(x) ? list.filter((y) => y !== x) : list.length >= max ? [...list.slice(1), x] : [...list, x]
}
/** 说书人让你选：几个座位、几个角色（从剧本里选），可能不能选自己、死人，可能能不发动、附带一句话 */
export function ChooseMessage({ m, seats, seatNames, alive, mySeat, onLeave }: { m: RoomMessage; seats: number; seatNames: string[]; alive: boolean[]; mySeat: number | null; onLeave: () => void }) {
  const script = usePlayer((s) => s.script)
  const count = m.count ?? 1
  const roleCount = m.roles ?? 0
  const [picks, setPicks] = useState<number[]>([])
  const [rolePicks, setRolePicks] = useState<string[]>([])
  const [note, setNote] = useState('')
  const blocked = (i: number) => (!!m.notSelf && i === mySeat) || (!!m.aliveOnly && alive[i] === false)
    || (!!m.deadOnly && alive.length > 0 && alive[i] !== false) || !!m.notSeats?.includes(i)
  // 只列镇民、外来者、爪牙、恶魔（剧本里混着的旅行者不算），按种类分组
  const teams: readonly string[] = CHOOSE_TEAMS.filter((x) => !m.roleTeams || m.roleTeams.includes(x))
  const roleList = roleCount ? (script?.characters ?? []).filter((c) => teams.includes(c.team)) : []
  // 没收到剧本：只能打字写角色
  const typeRole = roleCount > 0 && roleList.length === 0
  const showNote = !!m.withNote || typeRole
  // 还差哪一样：要选玩家和角色时只选了一样，按钮上写清楚差什么，点了滑到那里（以前写着“确认 圣杯”却是灰的，像卡住了）
  // 没写“最多”的要选满；能选的不够多（比如只剩两个死人）就选完能选的
  const open = Array.from({ length: seats }, (_, i) => i).filter((i) => !blocked(i)).length
  const needPicks = Math.min(m.fewer ? 1 : count, count, Math.max(1, open))
  const needRoles = Math.min(m.fewer ? 1 : roleCount, roleCount, Math.max(1, m.oneEach ? new Set(roleList.map((c) => c.team)).size : roleList.length))
  const missing = picks.length < needPicks ? 'players' : rolePicks.length < needRoles && !(typeRole && note.trim()) ? 'roles' : null
  const ready = !missing
  const [nudged, setNudged] = useState<'players' | 'roles' | null>(null)
  const playersRef = useRef<HTMLDivElement>(null)
  const rolesRef = useRef<HTMLDivElement>(null)
  const nudge = () => {
    if (!missing) return
    setNudged(missing)
    ;(missing === 'players' ? playersRef : rolesRef).current?.scrollIntoView({ block: 'start' })
  }
  const chosen = [...picks.map((p) => `${t('{n}号', { n: p + 1 })}${seatNames[p] ? ` ${seatNames[p]}` : ''}`), ...rolePicks]
  // 点座位：人选满了、角色还没选，就滑到选角色那一段（人多时那一段在屏幕外面，不滑过去以为没有）
  const pickSeat = (i: number) => {
    const next = togglePick(picks, i, count)
    setPicks(next)
    if (next.length >= count && roleCount && rolePicks.length < needRoles) window.setTimeout(() => rolesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
  }
  // 每种类型只能选一个（萨满）：再点同类型的，换掉前一个
  const pickRole = (name: string) => {
    const teamOf = (x: string) => roleList.find((c) => c.name === x)?.team
    setRolePicks((p) => togglePick(m.oneEach && !p.includes(name) ? p.filter((x) => teamOf(x) !== teamOf(name)) : p, name, roleCount))
  }
  // 一个能选的座位都没有（比如只能选死了的、还没人死）：说清楚，免得以为坏了
  const noSeat = count > 0 && Array.from({ length: seats }, (_, i) => i).every(blocked)
  const badge: React.CSSProperties = {
    position: 'absolute', top: 4, left: 6, ...rounded(13, 900), lineHeight: 1, padding: '2px 5px', borderRadius: 999,
    background: 'var(--mainbg)', color: 'var(--ink)',
  }
  const label = (part: 'players' | 'roles', text: string) => (
    <div ref={part === 'players' ? playersRef : rolesRef} style={{ ...rounded(16, 900), marginTop: 4, color: nudged === part && missing === part ? 'var(--warningRed)' : undefined }}>{text}</div>
  )
  // 人和角色都不选：只打字回答（以前的“要他发动”）
  if (isTextChoose(m)) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ ...rounded(26, 900), textAlign: 'center', marginTop: 8 }}>{t('说书人请你发动能力')}</div>
        {m.text ? <div style={{ ...rounded(17, 700), textAlign: 'center', lineHeight: 1.4 }}>{m.text}</div> : null}
        <div style={{ ...rounded(14, 600), opacity: 0.6, textAlign: 'center' }}>{t('只有说书人能看到，打字时注意遮挡屏幕')}</div>
        <PlainTextArea
          value={note}
          onChange={setNote}
          maxLength={500}
          placeholder={t('写下你的选择，比如：我猜 3号 是小恶魔')}
          style={{ ...field, lineHeight: 1.4, flexShrink: 0, minHeight: 120, maxHeight: 220 }}
        />
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <LeaveButton onClick={onLeave} />
          <button style={{ ...bigButton(true, !note.trim()), width: 'auto', flex: 1 }} disabled={!note.trim()} onClick={() => respondMessage(m.id, [], { note: note.trim() })}>{t('发给说书人')}</button>
        </div>
        {m.canSkip ? <button style={bigButton(false)} onClick={() => respondMessage(m.id, [], { skip: true })}>{t('这次不发动')}</button> : null}
      </div>
    )
  }
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...rounded(26, 900), textAlign: 'center', marginTop: 8 }}>{t('请选 {what}', { what: chooseWhat(m) })}</div>
      {m.text ? <div style={{ ...rounded(16, 600), opacity: 0.75, textAlign: 'center', lineHeight: 1.4 }}>{m.text}</div> : null}
      {m.oneEach ? <div style={{ ...rounded(16, 600), color: 'color-mix(in srgb, currentColor 75%, transparent)', textAlign: 'center', lineHeight: 1.4 }}>{t('每种类型只能选一个')}</div> : null}
      {/* 四周留 5 像素：自己座位的虚线框画在格子外面，最左一列、最上一行会被滑动的边裁掉 */}
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, margin: '0 -5px', padding: 5 }}>
        {count && roleCount ? label('players', t('选玩家')) : null}
        {noSeat ? <div style={{ ...rounded(15, 700), textAlign: 'center', lineHeight: 1.4 }}>{t('现在没有能选的座位，可以先退出，和说书人说一声')}</div> : null}
        {count ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))', gap: 10 }}>
            {Array.from({ length: seats }, (_, i) => {
              const on = picks.includes(i)
              const off = blocked(i)
              return (
                <button
                  key={i}
                  disabled={off}
                  onClick={() => pickSeat(i)}
                  style={{
                    position: 'relative',
                    height: 70, borderRadius: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1,
                    background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
                    outline: i === mySeat ? '1.5px dashed var(--muted)' : 'none', outlineOffset: 3,
                    opacity: off ? 0.2 : alive[i] === false && !on ? 0.55 : 1,
                  }}
                >
                  <span style={rounded(22, 900)}>{i + 1}</span>
                  <span style={{ ...rounded(12, 700), maxWidth: '92%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {seatNames[i] || ' '}{alive[i] === false ? t('（死）') : ''}
                  </span>
                  {/* 选多人时标出第几个点的：顺序会原样发给说书人 */}
                  {on && count > 1 ? <span style={badge}>{picks.indexOf(i) + 1}</span> : null}
                </button>
              )
            })}
          </div>
        ) : null}
        {count && roleCount ? label('roles', t('选角色')) : null}
        {/* 和“全部角色”页一样按镇民、外来者、爪牙、恶魔分组，标题用阵营颜色 */}
        {teams.map((team) => {
          const list = roleList.filter((c) => c.team === team)
          if (!list.length) return null
          return (
            <div key={team} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ ...rounded(15, 900), color: `var(--${team})` }}>{chooseTeamLabel(team)}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8 }}>
                {list.map((c) => {
                  const on = rolePicks.includes(c.name)
                  return (
                    <button
                      key={c.id || c.name}
                      onClick={() => pickRole(c.name)}
                      style={{
                        position: 'relative', minHeight: 86, padding: '6px 4px', borderRadius: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
                        background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
                      }}
                    >
                      {c.imageURL ? <CachedImage url={c.imageURL} size={44} /> : null}
                      <span style={{ ...rounded(13, 800), lineHeight: 1.15, textAlign: 'center', overflowWrap: 'anywhere' }}>{c.name}</span>
                      {on && roleCount > 1 ? <span style={badge}>{rolePicks.indexOf(c.name) + 1}</span> : null}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
        {showNote ? (
          <PlainTextArea
            value={note}
            onChange={setNote}
            maxLength={500}
            placeholder={typeRole ? t('写下你选的角色') : t('想对说书人说的话（可以不写）')}
            style={{ ...field, lineHeight: 1.4, flexShrink: 0, minHeight: 70, maxHeight: 160, marginTop: 4 }}
          />
        ) : null}
      </div>
      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
      <LeaveButton onClick={onLeave} />
      <button
        style={{ ...bigButton(true, !ready), flex: 1, minWidth: 0, ...(missing && chosen.length ? { opacity: 0.75 } : {}) }}
        aria-disabled={!ready}
        // 按玩家点的顺序发（很多能力里顺序有用），不排序
        onClick={() => (ready ? respondMessage(m.id, picks, { roles: rolePicks, note: note.trim() }) : nudge())}
      >
        {ready ? (chosen.length ? t('确认 {picks}', { picks: chosen.join(t('、')) }) : t('确认'))
          : chosen.length ? (missing === 'players' ? (picks.length ? t('还要选 {n} 名玩家', { n: needPicks - picks.length }) : t('还要选玩家'))
            : typeRole ? t('还要写下角色') : rolePicks.length ? t('还要选 {n} 个角色', { n: needRoles - rolePicks.length }) : t('还要选角色'))
          : count ? t('先点座位号') : t('先点角色')}
      </button>
      </div>
      {m.canSkip ? <button style={bigButton(false)} onClick={() => respondMessage(m.id, [], { skip: true })}>{t('这次不发动')}</button> : null}
    </div>
  )
}
/** 先退出：不回答，回到平时的页面（能私信、记笔记），顶上留一条，点了接着选 */
export function LeaveButton({ onClick }: { onClick: () => void }) {
  return <button style={{ ...bigButton(false), width: 'auto', padding: '15px 18px' }} onClick={onClick}>{t('退出')}</button>
}
/** 退出来还没选的：写着要选什么，点了回去接着选 */
export function ParkedBar({ m, onOpen }: { m: RoomMessage; onOpen: () => void }) {
  const what = m.kind === 'choose' && !isTextChoose(m) ? t('说书人在等你选 {what}', { what: chooseWhat(m) }) : t('说书人在等你回答')
  return (
    <button onClick={onOpen} style={{
      display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 14px', borderRadius: 14, flexShrink: 0, textAlign: 'left',
      background: 'var(--ink)', color: 'var(--paper)',
    }}>
      <span style={{ ...rounded(16, 800), flex: 1, minWidth: 0, lineHeight: 1.3 }}>{what}</span>
      <span style={{ ...rounded(15, 900), flexShrink: 0 }}>{t('接着选')}</span>
    </button>
  )
}
