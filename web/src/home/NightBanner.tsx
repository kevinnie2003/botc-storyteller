// 首页最上面的夜空：月亮、星星、底下一排屋顶和钟楼。浅色、深色模式都是夜里
import { useRef, useState } from 'react'
import { CODE_LENGTH, normalizeCode } from '../net/protocol'
import { rounded } from '../ui/kit'
import { isEnglish, t } from '../i18n'
import './home.css'

/** 标题用的宋体只带了首页要用的这几个字（home.css 里的 Trident Title），改了标题要重做字体 */
export const TITLE = '"Trident Title", "Songti SC", "Noto Serif SC", ui-serif, Georgia, serif'

/** 左上角的名字：底下一行小字写是做什么的，第一次来的人才知道（2026-12-20 用户要的） */
export function SiteName({ size }: { size: number }) {
  return (
    <span style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1, minWidth: 0 }}>
      <span style={{ fontFamily: TITLE, fontWeight: 900, fontSize: size, lineHeight: 1.05, letterSpacing: isEnglish ? 0 : '.08em' }}>{t('三叉戟')}</span>
      {/* 英文长，手机上右边还有账号，放不下就折成两行，别截断 */}
      <span style={{ ...rounded(11, 700), lineHeight: 1.1, color: 'var(--muted)', overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2 }}>{t('血染钟楼万能工具')}</span>
    </span>
  )
}
export const NIGHT_INK = '#14182b'
const FAINT = 'rgba(255,255,255,.64)'

/** 固定种子，每次打开都是同一片星空 */
const STARS = (() => {
  let n = 120
  const next = () => { n = (n * 16807) % 2147483647; return n / 2147483647 }
  return Array.from({ length: 70 }, () => ({ x: next() * 100, y: next() ** 1.3 * 100, r: 0.5 + next() * 0.9, o: 0.25 + next() * 0.65 }))
})()

/** 一排屋顶：[左边、宽、墙高、屋脊再高出多少] */
const ROOFS = [
  [-30, 64, 26, 18], [40, 52, 40, 20], [98, 38, 34, 16], [142, 56, 24, 14], [204, 42, 42, 20], [252, 60, 32, 18], [318, 46, 26, 14], [370, 64, 44, 18], [440, 50, 34, 18],
  [496, 38, 24, 14], [540, 54, 44, 20], [600, 42, 34, 18], [742, 58, 28, 16], [806, 46, 44, 20], [858, 62, 34, 20], [926, 50, 26, 14], [982, 40, 40, 18], [1028, 60, 32, 18], [1094, 44, 42, 18], [1144, 70, 30, 18],
] as const
const H = 190

function Skyline({ height }: { height: number }) {
  const path = ROOFS.map(([x, w, h, r]) => `M${x} ${H}V${H - h}L${x + w / 2} ${H - h - r}L${x + w} ${H - h}V${H}Z`).join('')
  return (
    <svg aria-hidden viewBox={`0 0 1200 ${H}`} preserveAspectRatio="xMidYMax slice" style={{ position: 'absolute', left: 0, bottom: -1, width: '100%', height, pointerEvents: 'none' }}>
      <g fill="#05070f">
        <path d={path} />
        {/* 钟楼 */}
        <path d={`M664 ${H}V92H660V84H668V60L692 8L716 60V84H724V92H720V${H}Z`} />
        <rect x="691" y="-4" width="2" height="16" />
      </g>
      <circle cx="692" cy="76" r="11.5" fill="#f3cf7c" />
      <path d="M692 76V68.5M692 76L697 79" stroke="#3a2608" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <g fill="#f3cf7c" opacity=".75">
        {[[58, 160], [221, 158], [391, 156], [560, 158], [614, 168], [688, 122], [827, 156], [1112, 160]].map(([x, y]) => <rect key={x} x={x} y={y} width="7" height="9" rx="1" />)}
      </g>
    </svg>
  )
}

/** stars：星星只画在上面这么高的地方，免得落在下面的字上像脏点 */
export function NightSky({ moon, skyline, stars, children, style }: { moon: React.CSSProperties; skyline: number; stars: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{
      position: 'relative', overflow: 'hidden', isolation: 'isolate', flexShrink: 0, color: '#fff',
      background: 'radial-gradient(90% 90% at 78% 8%, rgba(74,104,178,.5), transparent 70%), linear-gradient(180deg, #080b1b 0%, #121c40 46%, #24406f 100%)', ...style,
    }}>
      <svg aria-hidden width="100%" height={stars} style={{ position: 'absolute', left: 0, top: 0, zIndex: -1 }}>
        {STARS.map((s, i) => <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} fill="#fff" opacity={s.o} />)}
      </svg>
      <div aria-hidden style={{ position: 'absolute', zIndex: -1, borderRadius: '50%', background: 'radial-gradient(circle at 38% 34%, #fbfaf0, #e6e8ea 55%, #c3cbda)', boxShadow: '0 0 70px 14px rgba(178,200,246,.32)', ...moon }} />
      <div aria-hidden style={{ position: 'absolute', inset: 0, zIndex: -1 }}><Skyline height={skyline} /></div>
      {children}
    </div>
  )
}

/** 白底的主要按钮、半透明的次要按钮 */
export function NightButton({ children, href, onClick, ghost = false, small = false, style }: { children: React.ReactNode; href?: string; onClick?: () => void; ghost?: boolean; small?: boolean; style?: React.CSSProperties }) {
  const look: React.CSSProperties = {
    ...rounded(small ? 14 : 16, 800), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, textDecoration: 'none', whiteSpace: 'nowrap',
    height: small ? 32 : 48, padding: small ? '0 13px' : '0 22px', borderRadius: small ? 10 : 14,
    ...(ghost ? { color: '#fff', background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.2)' } : { color: NIGHT_INK, background: '#fff' }), ...style,
  }
  return href ? <a href={href} draggable={false} style={look}>{children}</a> : <button onClick={onClick} style={look}>{children}</button>
}

/** 四格房间号：看得见的是四个格子，真正输入的是盖在上面的一个透明的框。没填满时点“进房间”回到框里 */
export function CodeBoxes({ button, onJoin }: { button: string; onJoin: (code: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)
  // 中文输入法拼字时先不整理，选完字再整理
  const [composing, setComposing] = useState(false)
  const value = normalizeCode(text)
  // 拼音键盘上四个字母还没选定（拼字没结束）也能直接点按钮
  const go = () => { if (value.length === CODE_LENGTH) onJoin(value); else ref.current?.focus() }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: `repeat(${CODE_LENGTH}, 1fr)`, gap: 8 }}>
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <span key={i} aria-hidden style={{
            ...rounded(25, 900), height: 54, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,.1)',
            border: `1px solid ${focused && i === Math.min(value.length, CODE_LENGTH - 1) ? '#fff' : 'rgba(255,255,255,.2)'}`, color: value[i] ? '#fff' : 'rgba(255,255,255,.32)',
          }}>{value[i] ?? (focused ? '' : <span style={{ width: 14, height: 3, borderRadius: 2, background: 'rgba(255,255,255,.22)' }} />)}</span>
        ))}
        <input
          ref={ref} aria-label={t('4位房间号')} className="code-boxes-input"
          value={composing ? text : value}
          onChange={(e) => setText(e.target.value)}
          onCompositionStart={() => { setText(value); setComposing(true) }}
          onCompositionEnd={(e) => { setComposing(false); setText(e.currentTarget.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) go() }}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} inputMode="text"
        />
      </div>
      <NightButton onClick={go}>{button}</NightButton>
    </div>
  )
}

/** 夜空里的一行：左边头像，两行字，右边小按钮 */
export function NightRow({ left, title, sub, button, onClick }: { left?: React.ReactNode; title: React.ReactNode; sub: string; button: string; onClick: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '11px 0', borderTop: '1px solid rgba(255,255,255,.14)' }}>
      {left}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ ...rounded(15, 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
        <div style={{ ...rounded(12.5, 500), color: FAINT, marginTop: 1 }}>{sub}</div>
      </div>
      <NightButton small onClick={onClick}>{button}</NightButton>
    </div>
  )
}

export const NightLabel = ({ children }: { children: React.ReactNode }) => <div style={{ ...rounded(13, 600), color: FAINT, paddingBottom: 6 }}>{children}</div>
export const nightFaint = FAINT

/** 夜空上的一块：说书人、玩家各一块，一样大小、一样分量（2026-12-19 用户要的：以前“打开魔典”比“进房间”不显眼） */
export function NightCard({ title, sub, right, narrow, children }: { title: string; sub: string; right?: React.ReactNode; narrow: boolean; children: React.ReactNode }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: narrow ? 12 : 14, padding: narrow ? 16 : '20px 22px 22px', borderRadius: narrow ? 20 : 24,
      background: 'rgba(120,146,206,.16)', border: '1px solid rgba(255,255,255,.16)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={rounded(19, 900)}>{title}</div>
          <div style={{ ...rounded(13.5, 500), color: FAINT, marginTop: 3 }}>{sub}</div>
        </div>
        {right}
      </div>
      {children}
    </div>
  )
}
