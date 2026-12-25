// 笔记里的玩家圆盘：座位围成一圈（和桌上一样），点一个座位给他标角色、像善良还是邪恶、写一句备注。
// 只存在这台手机上（localStorage 的 RoomSeatNotes），按房间号存，进了别的房间就是新的一份，每局开始游戏时清空（roleLock.ts 的 autoClearNotes）；可以清空。
// 圆盘能转（转一格、我在最下面），转到哪也按房间号存（RoomSeatNotesTurn）
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { usePlayer } from '../net/player'
import type { ScriptCharacter } from '../net/protocol'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { useBackLayer } from '../ui/backLayer'
import { showAlert } from '../ui/Alert'
import { PlainTextArea } from '../ui/PlainTextArea'
import { useKeyboardInset } from '../ui/keyboard'
import { t } from '../i18n'
import { teamColor } from '../game/teams'
import { ringPoint, seatRing } from './seatRing'
import { noteEdited } from './roleLock'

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
  noteEdited(usePlayer.getState().clockOffset, code)
}

/**
 * 转圆盘的小动画：座位沿着圆弧滑过去（不是走直线），走近的那个方向，0.35 秒。系统设了“减少动态效果”就直接跳过去
 */
function useSpin(spin: number, n: number): number {
  const [shown, setShown] = useState(spin)
  const cur = useRef(spin)
  useEffect(() => {
    let d = n ? (((spin - cur.current) % n) + n) % n : 0
    if (d > n / 2) d -= n
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!d || reduce) { cur.current = spin; setShown(spin); return }
    const from = cur.current, t0 = performance.now(), ms = 350
    let raf = 0
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms)
      const e = 1 - (1 - k) ** 3
      cur.current = k < 1 ? from + d * e : spin
      setShown(cur.current)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [spin, n])
  return shown
}

/** 圆盘转了多少（按座位数算，可以是小数）：0 是 1号在正上方。也按房间号存 */
const TURN_KEY = 'RoomSeatNotesTurn'
function readTurn(code: string): number {
  try {
    const v = JSON.parse(localStorage.getItem(TURN_KEY) ?? 'null') as { code: string; turn: number } | null
    return v && v.code === code && Number.isFinite(v.turn) ? v.turn : 0
  } catch { return 0 }
}
function writeTurn(code: string, turn: number) {
  try { localStorage.setItem(TURN_KEY, JSON.stringify({ code, turn })) } catch { /* 存不了就算了 */ }
}

const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler'] as const
const teamName: Record<string, string> = { townsfolk: t('镇民'), outsider: t('外来者'), minion: t('爪牙'), demon: t('恶魔'), traveler: t('旅行者') }
// 像邪恶用恶魔的酒红（写字用的那个，深色下会变亮）：橙色是爪牙，不能拿来当邪恶
const sideColor: Record<Side, string> = { good: 'var(--townsfolk)', evil: 'var(--inkDemon)', unsure: 'var(--ink)' }
const sideName: Record<Side, string> = { good: t('像善良'), evil: t('像邪恶'), unsure: t('看不出') }

export function SeatNotes() {
  const code = usePlayer((s) => s.code)
  const room = usePlayer((s) => s.room)
  const mySeat = usePlayer((s) => s.seat)
  const script = usePlayer((s) => s.script)
  const [notes, setNotes] = useState(() => read(code))
  const [editing, setEditing] = useState(-1)
  useBackLayer(editing >= 0, () => setEditing(-1))
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => { setNotes(read(code)) }, [code])
  // 旋转：有人想让自己在最下面（和坐在桌边看的方向一样）
  const [turn, setTurnState] = useState(() => readTurn(code))
  useEffect(() => { setTurnState(readTurn(code)) }, [code])
  const setTurn = (v: number) => { setTurnState(v); writeTurn(code, v) }

  const seats = room?.seats ?? []
  const n = seats.length
  const update = (i: number, note: SeatNote | null) => {
    const next = { ...notes }
    if (note && (note.role || note.side || note.note)) next[i] = note
    else delete next[i]
    setNotes(next)
    write(code, next)
  }
  // 座位从正上方开始顺时针排（转过的从转到的位置开始），排成椭圆，名字不被旁边的座位盖住（seatRing.ts）
  const ring = useMemo(() => seatRing(size.w, size.h, n), [size.w, size.h, n])
  const pointAt = useMemo(() => ringPoint(ring), [ring])
  const token = ring.token
  const spin = n ? ((turn % n) + n) % n : 0
  // 我在最下面：我的座位转到正下方（半圈的位置）
  const meBottom = n > 0 && mySeat >= 0 ? ((n / 2 - mySeat) % n + n) % n : null
  const atBottom = meBottom !== null && Math.abs(spin - meBottom) < 1e-6
  const shown = useSpin(spin, n)
  const alive = seats.filter((_, i) => room?.alive?.[i] !== false).length
  const marked = Object.keys(notes).length

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div ref={box} style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        {size.w > 0 && size.h > 0 && n > 0 ? (
          <div style={{ position: 'absolute', inset: 0, isolation: 'isolate' }}>
            <div style={{ position: 'absolute', left: ring.cx, top: ring.cy, transform: 'translate(-50%, -50%)', whiteSpace: 'nowrap', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 2 }}>
              <span style={rounded(13, 700)}>{t('场上活着')}</span>
              <span style={rounded(24, 900)}>{alive} / {n}</span>
              <span style={{ ...rounded(12, 600), color: 'color-mix(in srgb, currentColor 55%, transparent)', lineHeight: 1.3 }}>{t('点座位做标记')}</span>
            </div>
            {seats.map((s, i) => {
              const p = pointAt((i + shown) / n)
              const x = ring.cx + p.x, y = ring.cy + p.y
              const note = notes[i]
              const dead = room?.alive?.[i] === false
              const side = note?.side
              // 猜的角色和昵称分开写：昵称照旧，猜的角色在下面一行，用这类角色的颜色加底色（没有角色图标的原创剧本也分得清）
              const guess = note?.role
              const guessColor = note?.team ? teamColor(note.team) : 'var(--ink)'
              // 字掺一点墨色：外来者的浅蓝、恶魔的深红直接做字看不清
              const guessInk = `color-mix(in srgb, ${guessColor} 70%, var(--ink))`
              return (
                <button
                  key={i}
                  aria-label={t('{n}号', { n: i + 1 })}
                  onClick={() => setEditing(i)}
                  style={{ position: 'absolute', left: x - token / 2, top: y - token / 2, width: token, height: token, padding: 0 }}
                >
                  <span style={{
                    position: 'absolute', inset: 0, borderRadius: '50%', overflow: 'hidden',
                    // 标了像善良、像邪恶：圈加粗、底色也带一点阵营色
                    background: side && side !== 'unsure' ? `color-mix(in srgb, ${sideColor[side]} 16%, var(--paper))` : 'var(--paper)',
                    border: side ? `${i === mySeat ? 6 : 5}px ${side === 'unsure' ? 'dashed' : 'solid'} ${sideColor[side]}` : `${i === mySeat ? 4 : 3}px solid color-mix(in srgb, var(--ink) 45%, transparent)`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: dead ? 0.5 : 1,
                  }}>
                    {note?.icon ? <CachedImage url={note.icon} size={token * 0.8} grayscale={dead} /> : <span style={rounded(Math.max(13, token * 0.38), 900)}>{i + 1}</span>}
                  </span>
                  {note?.icon ? (
                    <span style={{
                      position: 'absolute', left: -2, top: -2, minWidth: 20, height: 20, borderRadius: 10, padding: '0 4px',
                      background: 'var(--ink)', color: 'var(--paper)', ...rounded(12, 900), display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>{i + 1}</span>
                  ) : null}
                  {note?.note ? <span style={{ position: 'absolute', right: 0, top: 0, width: 10, height: 10, borderRadius: '50%', background: 'var(--ink)', border: '2px solid var(--paper)' }} /> : null}
                  <span style={{
                    position: 'absolute', left: '50%', top: token - 2, transform: 'translateX(-50%)', width: ring.label, zIndex: 1,
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, opacity: dead ? 0.6 : 1,
                  }}>
                    {s.name ? (
                      <span style={{
                        ...rounded(11.5, 800), lineHeight: 1.15, maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        textDecoration: dead ? 'line-through' : undefined, color: 'color-mix(in srgb, var(--ink) 85%, transparent)',
                      }}>{s.name}</span>
                    ) : null}
                    {guess ? (
                      <span style={{
                        // 换成宋体（衬线）：和昵称的圆体分开。手机上没有宋体就退回圆体，靠颜色和底色区分
                        ...rounded(12, 900), fontFamily: 'ui-serif, "Songti SC", STSong, "Noto Serif SC", "Source Han Serif SC", serif',
                        lineHeight: 1.2, maxWidth: '100%', padding: '0 4px', borderRadius: 5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        background: `color-mix(in srgb, ${guessColor} 20%, transparent)`, color: guessInk,
                      }}>{guess}</span>
                    ) : null}
                  </span>
                </button>
              )
            })}
          </div>
        ) : null}
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
      {/* 转一格：顺时针转一个座位；我在最下面：一下转到自己在正下方，再点回到 1号在上面 */}
      <button aria-label={t('转一格')} onClick={() => setTurn(spin + 1)} style={{ ...rounded(15, 800), display: 'flex', alignItems: 'center', gap: 5, padding: '6px 14px', borderRadius: 999, border: '1px solid var(--line)' }}>
        <RotateCw size={16} strokeWidth={2.6} />{t('转一格')}
      </button>
      {meBottom !== null ? (
        <button onClick={() => setTurn(atBottom ? 0 : meBottom)} style={{
          ...rounded(15, 800), padding: '6px 14px', borderRadius: 999, border: '1px solid var(--line)',
          background: atBottom ? 'var(--ink)' : 'var(--panel2)', color: atBottom ? 'var(--paper)' : 'var(--ink)',
        }}>{t('我在最下面')}</button>
      ) : null}
      <button
        disabled={!marked}
        onClick={() => showAlert({
          title: t('清空圆盘上的标记？'), message: t('清空后无法恢复。'),
          buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('清空'), role: 'destructive', action: () => { setNotes({}); write(code, {}) } }],
        })}
        style={{ ...rounded(15, 800), padding: '6px 14px', borderRadius: 999, border: '1px solid var(--line)', opacity: marked ? 1 : 0.35 }}
      >{t('清空标记')}</button>
      </div>
      {editing >= 0 && editing < n ? (
        <SeatEditor
          seat={editing}
          name={seats[editing].name}
          note={notes[editing] ?? {}}
          // characters 里已经有剧本的旅行者，合起来去掉重名的
          script={[...(script?.characters ?? []), ...(script?.travelers ?? [])].filter((c, i, all) => all.findIndex((x) => x.name === c.name) === i)}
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
        className="scroll-hidden st-raised"
        style={{
          width: '100%', maxHeight: '82%', overflowY: 'auto', background: 'var(--mainbg)', color: 'var(--ink)', borderRadius: '22px 22px 0 0',
          padding: '16px 16px max(16px, env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ ...rounded(20, 900), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {t('{n}号', { n: seat + 1 })}{name ? ` · ${name}` : ''}
          </div>
          <button onClick={onClose} style={{ ...rounded(15, 900), padding: '7px 16px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)' }}>{t('完成')}</button>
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
          style={{ ...rounded(16, 700), lineHeight: 1.4, minHeight: 46, flexShrink: 0, width: '100%', padding: '10px 12px', borderRadius: 12, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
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
        )) : <div style={{ ...rounded(14, 600), opacity: 0.6 }}>{t('说书人尚未发送剧本，角色列表暂不可用。')}</div>}
        <button
          onClick={() => { onChange(null); onClose() }}
          style={{ ...rounded(15, 800), alignSelf: 'center', padding: '6px 16px', borderRadius: 999, background: 'var(--panel2)', color: 'var(--warningRed)' }}
        >{t('清除这个座位的标记')}</button>
      </div>
    </div>
  )
}
