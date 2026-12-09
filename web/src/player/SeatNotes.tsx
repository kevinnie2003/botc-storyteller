// 笔记里的玩家圆盘：座位围成一圈（和桌上一样），点一个座位给他标角色、像善良还是邪恶、写一句备注。
// 只存在这台手机上（localStorage 的 RoomSeatNotes），按房间号存，进了别的房间就是新的一份；可以清空
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { usePlayer } from '../net/player'
import type { ScriptCharacter } from '../net/protocol'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { showAlert } from '../ui/Alert'
import { PlainTextArea } from '../ui/PlainTextArea'
import { useKeyboardInset } from '../ui/keyboard'
import { t } from '../i18n'

type Side = 'good' | 'evil' | 'unsure'
interface SeatNote { role?: string; icon?: string; team?: string; side?: Side; note?: string }
interface Saved { code: string; seats: Record<number, SeatNote> }

const KEY = 'RoomSeatNotes'
function read(code: string): Record<number, SeatNote> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
    return v && v.code === code && v.seats && typeof v.seats === 'object' ? v.seats : {}
  } catch { return {} }
}
function write(code: string, seats: Record<number, SeatNote>) {
  try { localStorage.setItem(KEY, JSON.stringify({ code, seats } satisfies Saved)) } catch { /* 存不了就算了 */ }
}

const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler'] as const
const teamName: Record<string, string> = { townsfolk: t('镇民'), outsider: t('外来者'), minion: t('爪牙'), demon: t('恶魔'), traveler: t('旅行者') }
const sideColor: Record<Side, string> = { good: 'var(--townsfolk)', evil: 'var(--demon)', unsure: 'var(--ink)' }
const sideName: Record<Side, string> = { good: t('像善良'), evil: t('像邪恶'), unsure: t('看不出') }

export function SeatNotes() {
  const code = usePlayer((s) => s.code)
  const room = usePlayer((s) => s.room)
  const mySeat = usePlayer((s) => s.seat)
  const script = usePlayer((s) => s.script)
  const [notes, setNotes] = useState(() => read(code))
  const [editing, setEditing] = useState(-1)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setSize(Math.min(el.clientWidth, el.clientHeight))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => { setNotes(read(code)) }, [code])

  const seats = room?.seats ?? []
  const n = seats.length
  const update = (i: number, note: SeatNote | null) => {
    const next = { ...notes }
    if (note && (note.role || note.side || note.note)) next[i] = note
    else delete next[i]
    setNotes(next)
    write(code, next)
  }
  // 座位从正上方开始顺时针排；座位多就小一点
  const r = size * 0.39
  const token = n ? Math.min(size * 0.2, (2 * Math.PI * r / n) * 0.78) : 0
  const alive = seats.filter((_, i) => room?.alive?.[i] !== false).length
  const marked = Object.keys(notes).length

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div ref={box} style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        {size > 0 && n > 0 ? (
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: size, height: size, transform: 'translate(-50%, -50%)' }}>
            <div style={{ position: 'absolute', inset: '30%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 2 }}>
              <span style={rounded(13, 700)}>{t('场上活着')}</span>
              <span style={rounded(24, 900)}>{alive} / {n}</span>
              <span style={{ ...rounded(12, 600), color: 'color-mix(in srgb, currentColor 55%, transparent)', lineHeight: 1.3 }}>{t('点座位做标记')}</span>
            </div>
            {seats.map((s, i) => {
              const a = (i / n) * 2 * Math.PI
              const x = size / 2 + r * Math.sin(a), y = size / 2 - r * Math.cos(a)
              const note = notes[i]
              const dead = room?.alive?.[i] === false
              const side = note?.side
              const label = note?.role || s.name || ''
              return (
                <button
                  key={i}
                  aria-label={t('{n}号', { n: i + 1 })}
                  onClick={() => setEditing(i)}
                  style={{ position: 'absolute', left: x - token / 2, top: y - token / 2, width: token, height: token, padding: 0 }}
                >
                  <span style={{
                    position: 'absolute', inset: 0, borderRadius: '50%', background: 'var(--paper)', overflow: 'hidden',
                    border: `${i === mySeat ? 4 : 3}px ${side === 'unsure' ? 'dashed' : 'solid'} ${side ? sideColor[side] : 'color-mix(in srgb, var(--ink) 45%, transparent)'}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: dead ? 0.5 : 1,
                  }}>
                    {note?.icon ? <CachedImage url={note.icon} size={token * 0.8} grayscale={dead} /> : <span style={rounded(Math.max(13, token * 0.38), 900)}>{i + 1}</span>}
                  </span>
                  {note?.icon ? (
                    <span style={{
                      position: 'absolute', left: -2, top: -2, minWidth: 20, height: 20, borderRadius: 10, padding: '0 4px',
                      background: 'var(--ink)', color: 'var(--mainbg)', ...rounded(12, 900), display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>{i + 1}</span>
                  ) : null}
                  {note?.note ? <span style={{ position: 'absolute', right: 0, top: 0, width: 10, height: 10, borderRadius: '50%', background: 'var(--ink)', border: '2px solid var(--paper)' }} /> : null}
                  <span style={{
                    position: 'absolute', left: '50%', top: token - 2, transform: 'translateX(-50%)', width: token * 1.5, textAlign: 'center',
                    ...rounded(11.5, 800), lineHeight: 1.15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    textDecoration: dead ? 'line-through' : undefined, opacity: dead ? 0.6 : 0.85,
                  }}>{label}</span>
                </button>
              )
            })}
          </div>
        ) : null}
      </div>
      <button
        disabled={!marked}
        onClick={() => showAlert({
          title: t('清空圆盘上的标记？'), message: t('清空后找不回来。'),
          buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('清空'), role: 'destructive', action: () => { setNotes({}); write(code, {}) } }],
        })}
        style={{ ...rounded(15, 800), alignSelf: 'center', padding: '6px 16px', borderRadius: 999, border: '2.5px solid var(--ink)', opacity: marked ? 1 : 0.35, flexShrink: 0 }}
      >{t('清空标记')}</button>
      {editing >= 0 && editing < n ? (
        <SeatEditor
          seat={editing}
          name={seats[editing].name}
          note={notes[editing] ?? {}}
          script={[...(script?.characters ?? []), ...(script?.travelers ?? [])]}
          onChange={(v) => update(editing, v)}
          onClose={() => setEditing(-1)}
        />
      ) : null}
    </div>
  )
}

/** 给一个座位做标记：像善良还是邪恶、一句备注、他是什么角色（从剧本里挑，再点一下取消） */
function SeatEditor({ seat, name, note, script, onChange, onClose }: {
  seat: number; name: string; note: SeatNote; script: ScriptCharacter[]
  onChange: (v: SeatNote | null) => void; onClose: () => void
}) {
  // 键盘弹出来时整个面板往上让，备注框不被挡住
  const keyboard = useKeyboardInset(true)
  const groups = useMemo(() => TEAMS.map((team) => [team, script.filter((c) => c.team === team && c.name)] as const).filter(([, list]) => list.length), [script])
  const pick = (c: ScriptCharacter) => onChange(note.role === c.name
    ? { ...note, role: undefined, icon: undefined, team: undefined }
    : { ...note, role: c.name, icon: c.imageURL, team: c.team })
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 45, background: 'var(--sheetdim)', display: 'flex', alignItems: 'flex-end', animation: 'st-fade .15s ease-out', paddingTop: keyboard.top, paddingBottom: keyboard.bottom }}>
      <div
        role="dialog"
        onClick={(e) => e.stopPropagation()}
        className="scroll-hidden"
        style={{
          width: '100%', maxHeight: '82%', overflowY: 'auto', background: 'var(--mainbg)', color: 'var(--ink)', borderRadius: '22px 22px 0 0',
          padding: '16px 16px max(16px, env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ ...rounded(20, 900), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {t('{n}号', { n: seat + 1 })}{name ? ` · ${name}` : ''}
          </div>
          <button onClick={onClose} style={{ ...rounded(15, 900), padding: '7px 16px', borderRadius: 999, background: 'var(--ink)', color: 'var(--mainbg)' }}>{t('完成')}</button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['good', 'evil', 'unsure'] as const).map((side) => {
            const on = note.side === side
            return (
              <button key={side} onClick={() => onChange({ ...note, side: on ? undefined : side })} style={{
                flex: 1, padding: '9px 0', borderRadius: 12, ...rounded(15, 800),
                border: `2.5px ${side === 'unsure' ? 'dashed' : 'solid'} ${sideColor[side]}`,
                background: on ? sideColor[side] : 'transparent', color: on ? 'var(--mainbg)' : side === 'unsure' ? 'var(--ink)' : sideColor[side],
              }}>{sideName[side]}</button>
            )
          })}
        </div>
        {/* 不用 <input>：iPhone 会在键盘上方放“自动填充联系人”，把中文输入法的候选词挤掉 */}
        <PlainTextArea
          singleLine
          value={note.note ?? ''}
          onChange={(v) => onChange({ ...note, note: v })}
          onEnter={() => (document.activeElement as HTMLElement | null)?.blur?.()}
          maxLength={200}
          enterKeyHint="done"
          placeholder={t('备注，比如“报了洗衣妇，说 3 号是镇民”')}
          // 单行框是 overflow: hidden，在能滑动的竖排里会被压扁（角色多的时候），所以不让它缩
          style={{ ...rounded(16, 700), lineHeight: 1.4, minHeight: 46, flexShrink: 0, width: '100%', padding: '10px 12px', borderRadius: 12, border: '2.5px solid var(--ink)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
        />
        {groups.length ? groups.map(([team, list]) => (
          <div key={team} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ ...rounded(13, 800), opacity: 0.6 }}>{teamName[team]}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 6 }}>
              {list.map((c) => {
                const on = note.role === c.name
                return (
                  <button key={c.id || c.name} onClick={() => pick(c)} style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '6px 2px', borderRadius: 12, minWidth: 0,
                    border: on ? '3px solid var(--ink)' : '2px solid color-mix(in srgb, var(--ink) 15%, transparent)', background: on ? 'var(--paper)' : 'transparent',
                  }}>
                    <CachedImage url={c.imageURL} size={40} />
                    <span style={{ ...rounded(12, 800), width: '100%', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )) : <div style={{ ...rounded(14, 600), opacity: 0.6 }}>{t('说书人还没发剧本，角色列表要等一会儿')}</div>}
        <button
          onClick={() => { onChange(null); onClose() }}
          style={{ ...rounded(15, 800), alignSelf: 'center', padding: '6px 16px', borderRadius: 999, border: '2.5px solid var(--warningRed)', color: 'var(--warningRed)' }}
        >{t('清除这个座位的标记')}</button>
      </div>
    </div>
  )
}
