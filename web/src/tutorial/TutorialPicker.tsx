// 选哪个新手教程：每个选项一张卡片，上面一幅夜空小插图（手写 SVG，和首页横幅一样永远是深色），下面写是什么、要多久
// 手机上从底部弹出，电脑上是屏幕中间的面板，卡片并排。打开方式见 ask.ts
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../i18n'
import { rounded } from '../ui/kit'
import { useBackLayer } from '../ui/backLayer'
import { SFIcon } from '../ui/SFIcon'
import { useCompact } from '../ui/compact'
import { closeTutorialPicker, openHost, openPlayerDemo, openRules, useTutorialPicker, type PickerKind } from './ask'

/** crop：手机上一行一个时插图是方的，只取中间这一块（viewBox） */
interface Option { art: React.ReactNode; crop: string; title: string; desc: string; meta?: string; badge?: string; go: () => void }

const pick = (go: () => void) => () => { closeTutorialPicker(); go() }
// openPlayerDemo、openHost 是去别的网页，不先关弹框：关掉时会退一条历史（ui/backLayer.ts），正好撞上跳转可能就去不成了

function content(kind: PickerKind): { title: string; sub?: string; options: Option[] } {
  const rules: Option = { art: <RulesArt />, crop: '44 30 140 100', title: t('血染钟楼新手规则'), desc: t('一章一章讲清规则，配能动手点的小例子，最后有小测验。'), meta: t('第一次玩看这个，大约 10 分钟'), go: pick(openRules) }
  const demo: Option = { art: <DemoArt />, crop: '78 8 138 118', title: t('怎么用三叉戟联机'), desc: t('在模拟的房间里走一遍：入座、收角色、夜里选人、私信说书人。'), meta: t('会玩了看这个，大约 3 分钟'), go: openPlayerDemo }
  if (kind === 'player') return { title: t('新手教程'), options: [rules, demo] }
  if (kind === 'any') return {
    title: t('新手教程'),
    options: [rules, { ...demo, title: t('玩家：怎么用三叉戟联机') }, {
      art: <HostArt />, crop: '50 8 140 120', title: t('说书人：学会带一局'), desc: t('在演示小镇里带一局：配版、唤醒、提名投票、结束游戏。'), meta: t('先选带局方式'),
      go: () => useTutorialPicker.setState({ kind: 'host' }),
    }],
  }
  return {
    title: t('你想怎么带局？'),
    sub: t('两种都是大家坐在一起玩，区别在夜里怎么给玩家信息。'),
    options: [
      { art: <PhoneRouteArt />, crop: '0 0 240 132', title: t('玩家用手机接收信息'), desc: t('信息直接发到玩家手机上，选人也在手机上点，不用睁眼闭眼。'), badge: t('推荐'), meta: t('大家都要连上网'), go: () => openHost('phone') },
      { art: <HoldArt />, crop: '0 0 240 132', title: t('举设备给玩家看'), desc: t('入夜后一个一个唤醒，把信息写成大字，举起手机或平板给他看。'), meta: t('不用网络'), go: () => openHost('hold') },
    ],
  }
}

export function TutorialPicker() {
  const kind = useTutorialPicker((s) => s.kind)
  const compact = useCompact()
  useBackLayer(!!kind, closeTutorialPicker)
  useEffect(() => {
    if (!kind) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeTutorialPicker() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [kind])
  if (!kind) return null
  const { title, sub, options } = content(kind)
  const row = compact && options.length > 2
  return createPortal(
    <div
      onPointerDown={(e) => { if (e.target === e.currentTarget) closeTutorialPicker() }}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--sheetdim)', animation: 'st-fade .2s ease-out',
        display: 'flex', alignItems: compact ? 'flex-end' : 'center', justifyContent: 'center',
      }}
    >
      <style>{`.tp-choice:focus-visible { outline: 3px solid var(--ink); outline-offset: 3px } .tp-choice:active { transform: scale(.985) } @media (hover: hover) { .tp-choice:hover .tp-go { transform: translateX(3px) } }`}</style>
      <div
        role="dialog" aria-modal="true" aria-label={title} className="st-raised"
        style={{
          background: 'var(--mainbg)', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 14,
          animation: 'st-rise .28s cubic-bezier(.2,.8,.2,1)', maxHeight: compact ? '92vh' : 'calc(100vh - 48px)', overflowY: 'auto',
          ...(compact
            ? { width: '100%', borderRadius: '28px 28px 0 0', padding: '10px 16px calc(18px + env(safe-area-inset-bottom))' }
            : { width: options.length > 2 ? 900 : 660, maxWidth: 'calc(100vw - 48px)', borderRadius: 30, padding: '22px 24px 24px', boxShadow: '0 10px 40px rgba(0,0,0,0.25)' }),
        }}
      >
        {compact ? <span aria-hidden style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, background: 'var(--line)' }} /> : null}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 4 }}>
            <span style={{ ...rounded(22, 900) }}>{title}</span>
            {sub ? <span style={{ ...rounded(14.5, 500), lineHeight: 1.5, color: 'color-mix(in srgb, currentColor 62%, transparent)' }}>{sub}</span> : null}
          </div>
          <button
            type="button" aria-label={t('关闭')} onClick={closeTutorialPicker}
            style={{ width: 34, height: 34, borderRadius: '50%', border: 'none', background: 'var(--panel2)', color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
          >
            <SFIcon name="xmark" size={14} weight="bold" />
          </button>
        </div>
        <div style={compact ? { display: 'flex', flexDirection: 'column', gap: 12 } : { display: 'grid', gridTemplateColumns: `repeat(${options.length}, 1fr)`, gap: 14 }}>
          {options.map((o) => <Choice key={o.title} option={o} row={row} tall={!compact} />)}
        </div>
      </div>
    </div>,
    document.body,
  )
}

function Choice({ option: o, row, tall }: { option: Option; row: boolean; tall: boolean }) {
  return (
    <button
      type="button" className="tp-choice" onClick={o.go}
      style={{
        border: 'none', padding: 0, margin: 0, font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer',
        background: 'var(--paper)', borderRadius: 22, overflow: 'hidden', display: 'flex', flexDirection: row ? 'row' : 'column',
        transition: 'transform .12s ease-out',
      }}
    >
      <div aria-hidden style={{
        flexShrink: 0, position: 'relative', overflow: 'hidden',
        background: 'radial-gradient(90% 110% at 80% 0%, rgba(74,104,178,.55), transparent 70%), linear-gradient(180deg, #080b1b 0%, #121c40 58%, #1f3764 100%)',
        ...(row ? { width: 120, alignSelf: 'stretch', minHeight: 112 } : { height: tall ? 150 : 124 }),
      }}>
        <svg viewBox={row ? o.crop : '0 0 240 132'} preserveAspectRatio="xMidYMid meet" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
          <Stars />
          {o.art}
        </svg>
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5, padding: row ? '12px 14px' : '13px 16px 15px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ ...rounded(17, 900), lineHeight: 1.3, flex: 1, minWidth: 0 }}>{o.title}</span>
          {o.badge ? <span style={{ ...rounded(12, 800), background: 'var(--accent)', color: 'var(--accentInk)', borderRadius: 999, padding: '3px 9px', flexShrink: 0 }}>{o.badge}</span> : null}
          <span className="tp-go" style={{ display: 'flex', transition: 'transform .15s ease-out', flexShrink: 0 }}><SFIcon name="chevron.right" size={15} weight="bold" color="color-mix(in srgb, currentColor 45%, transparent)" /></span>
        </div>
        <span style={{ ...rounded(14, 500), lineHeight: 1.55, color: 'color-mix(in srgb, currentColor 72%, transparent)' }}>{o.desc}</span>
        {o.meta ? <span style={{ ...rounded(12.5, 700), color: 'color-mix(in srgb, currentColor 50%, transparent)', marginTop: 2 }}>{o.meta}</span> : null}
      </div>
    </button>
  )
}

// ---- 插图：viewBox 240×132，深色夜空上画白、金两种颜色，和首页横幅一样不画人，玩家用座位圆圈代替 ----
const GOLD = '#f3cf7c'
const PAPER = '#f4efe6'
const DARK = '#0d1226'
const SEAT = '#1d2950'
const LINE = 'rgba(255,255,255,.86)'
const TEAM = { town: '#62a0e4', out: '#6db1bd', minion: '#f0905a', demon: '#e5456b' }

const STAR_AT = [[14, 16, 0.9], [38, 34, 0.6], [62, 12, 0.7], [180, 22, 0.6], [206, 10, 0.9], [226, 40, 0.5], [22, 62, 0.4], [214, 74, 0.45], [96, 8, 0.5], [148, 14, 0.55]]
const Stars = () => <g fill="#fff">{STAR_AT.map(([x, y, o]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={o > 0.7 ? 1.3 : 0.9} opacity={o} />)}</g>

/** 一个座位：闭眼是两道弯，睁眼是两个点 */
function Seat({ x, y, r = 11, awake = false, ring = 'rgba(255,255,255,.42)' }: { x: number; y: number; r?: number; awake?: boolean; ring?: string }) {
  const e = r * 0.36
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={SEAT} stroke={awake ? GOLD : ring} strokeWidth={awake ? 2.4 : 1.6} />
      {awake
        ? <g fill={LINE}><circle cx={x - e} cy={y - 1} r={1.6} /><circle cx={x + e} cy={y - 1} r={1.6} /></g>
        : <path d={`M${x - e - 2.4} ${y - 1}q2.4 2.6 4.8 0M${x + e - 2.4} ${y - 1}q2.4 2.6 4.8 0`} stroke={LINE} strokeWidth={1.4} fill="none" strokeLinecap="round" />}
    </g>
  )
}

function Phone({ x, y, w, h, rot = 0, children }: { x: number; y: number; w: number; h: number; rot?: number; children?: React.ReactNode }) {
  return (
    <g transform={`rotate(${rot} ${x} ${y})`}>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={w * 0.2} fill={DARK} stroke={LINE} strokeWidth={Math.max(1.6, w / 22)} />
      {children}
    </g>
  )
}

/** 新手规则：一本打开的书，左页一枚角色牌，右页几行字 */
function RulesArt() {
  return (
    <g>
      <circle cx="198" cy="30" r="13" fill={GOLD} opacity=".95" />
      <circle cx="204" cy="25" r="11" fill="#101836" />
      <ellipse cx="120" cy="116" rx="70" ry="6" fill="#000" opacity=".35" />
      <path d="M120 50C102 40 74 40 54 48V108C74 100 102 100 120 110Z" fill={PAPER} />
      <path d="M120 50C138 40 166 40 186 48V108C166 100 138 100 120 110Z" fill="#e9e1d2" />
      <path d="M120 50V110" stroke="#c9bda8" strokeWidth="1.5" />
      <circle cx="87" cy="74" r="16" fill="#efe4cf" stroke={GOLD} strokeWidth="3" />
      <path d="M87 63V85M80 68V74C80 78 83 80 87 80C91 80 94 78 94 74V68" stroke="#741031" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <g stroke="#a99c86" strokeWidth="3" strokeLinecap="round">
        <path d="M134 62H172M134 72H168M134 82H172M134 92H158" />
      </g>
      <path d="M40 42l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill={GOLD} />
      <path d="M200 86l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5z" fill={GOLD} opacity=".8" />
    </g>
  )
}

/** 怎么用联机：一部手机收到角色和信息，旁边一个对话泡 */
function DemoArt() {
  return (
    <g>
      <ellipse cx="120" cy="120" rx="44" ry="5" fill="#000" opacity=".35" />
      <Phone x={118} y={68} w={56} h={98} rot={-7}>
        <rect x="104" y="23" width="28" height="4" rx="2" fill="rgba(255,255,255,.3)" />
        <circle cx="118" cy="58" r="17" fill="#142047" stroke={GOLD} strokeWidth="2.6" />
        <path d="M118 47V69M111 52V58C111 62 114 64 118 64C122 64 125 62 125 58V52" stroke={TEAM.town} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="100" y="84" width="36" height="5" rx="2.5" fill={LINE} />
        <rect x="106" y="94" width="24" height="4" rx="2" fill="rgba(255,255,255,.45)" />
      </Phone>
      <path d="M160 40h44a8 8 0 0 1 8 8v14a8 8 0 0 1-8 8h-30l-9 8v-8h-5a8 8 0 0 1-8-8V48a8 8 0 0 1 8-8z" fill={PAPER} />
      <g fill="#8a7f70"><circle cx="171" cy="55" r="2.6" /><circle cx="182" cy="55" r="2.6" /><circle cx="193" cy="55" r="2.6" /></g>
      <path d="M52 44a26 26 0 0 1 0 40M42 50a17 17 0 0 1 0 28" stroke={GOLD} strokeWidth="2.6" fill="none" strokeLinecap="round" transform="rotate(180 52 64)" opacity=".85" />
    </g>
  )
}

/** 说书人：一圈角色牌围着钟楼 */
function HostArt() {
  const colors = [TEAM.town, TEAM.town, TEAM.out, TEAM.town, TEAM.minion, TEAM.town, TEAM.demon, TEAM.town]
  return (
    <g>
      <ellipse cx="120" cy="68" rx="56" ry="44" fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="1.5" />
      {colors.map((c, i) => {
        const a = (i / colors.length) * Math.PI * 2 - Math.PI / 2
        return <circle key={i} cx={120 + Math.cos(a) * 56} cy={68 + Math.sin(a) * 44} r="10" fill={SEAT} stroke={c} strokeWidth="2.6" />
      })}
      <path d="M108 102V64H105V58H110V44L120 26L130 44V58H135V64H132V102Z" fill="#05070f" stroke="rgba(255,255,255,.35)" strokeWidth="1" />
      <circle cx="120" cy="52" r="6.5" fill={GOLD} />
      <path d="M120 52V47.5M120 52L123 54" stroke="#3a2608" strokeWidth="1.4" strokeLinecap="round" />
    </g>
  )
}

/** 用手机接收：中间是魔典，虚线连到几部手机，每个座位都睁着眼 */
function PhoneRouteArt() {
  const phones = [[44, 36, -8], [196, 36, 8], [40, 100, 6], [200, 100, -6]] as const
  return (
    <g>
      {phones.map(([x, y]) => <path key={`${x}-${y}`} d={`M120 66L${x} ${y}`} stroke={GOLD} strokeWidth="1.8" strokeDasharray="3 5" strokeLinecap="round" opacity=".75" />)}
      <circle cx="120" cy="66" r="30" fill="#142047" stroke={GOLD} strokeWidth="2.6" />
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2
        return <circle key={i} cx={120 + Math.cos(a) * 18} cy={66 + Math.sin(a) * 18} r="4.6" fill={[TEAM.town, TEAM.out, TEAM.town, TEAM.minion, TEAM.town, TEAM.demon][i]} />
      })}
      <circle cx="120" cy="66" r="5" fill={PAPER} />
      {phones.map(([x, y, r]) => (
        <Phone key={`${x}-${y}`} x={x} y={y} w={22} h={36} rot={r}>
          <circle cx={x} cy={y - 3} r="5.5" fill="none" stroke={GOLD} strokeWidth="1.8" />
          <rect x={x - 6} y={y + 7} width="12" height="2.6" rx="1.3" fill={LINE} />
        </Phone>
      ))}
    </g>
  )
}

/** 举设备给玩家看：举起一块亮着的屏幕写着大字，底下一排座位闭着眼，只有被唤醒的那位睁着 */
function HoldArt() {
  const seats = [[46, 112], [83, 118], [120, 120], [157, 118], [194, 112]] as const
  return (
    <g>
      <path d="M120 96L120 112" stroke="rgba(255,255,255,.25)" strokeWidth="2" strokeDasharray="2 4" />
      <rect x="74" y="16" width="92" height="66" rx="9" fill={DARK} stroke={LINE} strokeWidth="2.2" />
      <rect x="80" y="22" width="80" height="54" rx="5" fill={PAPER} />
      <circle cx="98" cy="49" r="11" fill="#efe4cf" stroke={TEAM.town} strokeWidth="2.6" />
      <rect x="114" y="38" width="38" height="8" rx="4" fill="#231d1f" />
      <rect x="114" y="52" width="28" height="7" rx="3.5" fill="#8a7f70" />
      <path d="M66 74c-6 4-8 10-6 16M174 74c6 4 8 10 6 16" stroke="rgba(255,255,255,.35)" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="202" cy="30" r="10" fill={GOLD} />
      <circle cx="207" cy="26" r="8.5" fill="#101836" />
      {seats.map(([x, y], i) => <Seat key={x} x={x} y={y} awake={i === 2} />)}
    </g>
  )
}
