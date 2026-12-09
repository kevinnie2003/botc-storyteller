// 默认头像：一批血染夜里的小插画，玩家在账号页挑一个。动物（猫、猫头鹰、蝙蝠、狼、飞蛾、蜘蛛）、
// 小物件（蜡烛、提灯、钟面、沙漏、钟、钥匙、羽毛笔、南瓜灯、蘑菇、小幽灵）、天象（弯月、日食、流星、湖上小船），
// 再加几处小镇景色（钟楼、教堂、墓地、风车）。
// 画风特意和成就徽章（黑底、单色剪影）分开：渐变的天空、有颜色的小物件、亮着的灯。不画角色，免得和游戏里的身份混在一起。
// 全是这里手写的 SVG，没用外面的图。
// 中转只存编号（users.avatar），这里的编号不要改，改了别人挑过的头像就认不出了；要加就往后加
import { useId } from 'react'
import { rounded } from '../ui/kit'

/** 天色：上下两个颜色，剪影、亮光、月亮的颜色 */
interface Sky { top: string; bottom: string; sil: string; glow: string; moon: string }
const SKIES = {
  midnight: { top: '#0e1838', bottom: '#2e4478', sil: '#080d1c', glow: '#ffd27a', moon: '#f4ecd6' },
  dusk: { top: '#2d1a45', bottom: '#d0705a', sil: '#170c1f', glow: '#ffcf6e', moon: '#fbe3b0' },
  blood: { top: '#1c060c', bottom: '#7d1b27', sil: '#0d0306', glow: '#ffb070', moon: '#e2483f' },
  dawn: { top: '#4b5f9c', bottom: '#f3b77d', sil: '#2b2442', glow: '#fff0b8', moon: '#fff3d0' },
  fog: { top: '#16343a', bottom: '#7aa39b', sil: '#0c1f22', glow: '#f6e08a', moon: '#eef3e6' },
  violet: { top: '#1d1240', bottom: '#7350a8', sil: '#0f0824', glow: '#ffd98a', moon: '#efe6ff' },
  ember: { top: '#2a120b', bottom: '#c8612a', sil: '#140805', glow: '#ffe08a', moon: '#ffd9a0' },
  storm: { top: '#1e232c', bottom: '#68717f', sil: '#0d1015', glow: '#ffd27a', moon: '#e6e9ee' },
} satisfies Record<string, Sky>

const WAX = '#efe3c8', GOLD = '#e0b04a', BRONZE = '#c8913c', WOOD = '#7a4a24'

/** 圆月，带一圈淡光 */
const Moon = ({ p, x, y, r }: { p: Sky; x: number; y: number; r: number }) => (
  <>
    <circle cx={x} cy={y} r={r * 1.6} fill={p.moon} opacity={0.16} />
    <circle cx={x} cy={y} r={r} fill={p.moon} />
  </>
)
/** 弯月（开口朝右） */
const Crescent = ({ p, x, y, r }: { p: Sky; x: number; y: number; r: number }) => (
  <>
    <circle cx={x} cy={y} r={r * 1.6} fill={p.moon} opacity={0.14} />
    <path fill={p.moon} d={`M${x} ${y - r} A${r} ${r} 0 0 0 ${x} ${y + r} A${r * 0.55} ${r} 0 0 1 ${x} ${y - r}Z`} />
  </>
)
const STARS: [number, number, number][] = [[14, 18, 1.1], [30, 10, 0.8], [44, 22, 0.9], [62, 12, 1.1], [86, 38, 0.8], [20, 36, 0.7], [70, 30, 0.7], [90, 16, 0.9]]
const Stars = ({ list = STARS }: { list?: [number, number, number][] }) => <>{list.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#fff" opacity={0.75} />)}</>
/** 亮着的灯：一圈淡光加一个亮点 */
const Lamp = ({ p, x, y, r = 2.6 }: { p: Sky; x: number; y: number; r?: number }) => (
  <>
    <circle cx={x} cy={y} r={r * 3.2} fill={p.glow} opacity={0.2} />
    <circle cx={x} cy={y} r={r} fill={p.glow} />
  </>
)

/** 墙角的蜘蛛网：从左上角放射出去的几根线，加几圈 */
function webPath(): string {
  const angles = [4, 24, 45, 66, 86].map((d) => (d * Math.PI) / 180)
  const pt = (a: number, r: number) => `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`
  let d = angles.map((a) => `M0 0 L${pt(a, 50)}`).join(' ')
  for (const r of [14, 26, 38]) {
    d += ` M${pt(angles[0], r)}`
    for (let i = 1; i < angles.length; i++) {
      const mid = (angles[i - 1] + angles[i]) / 2
      d += ` Q${pt(mid, r * 0.86)} ${pt(angles[i], r)}`
    }
  }
  return d
}
const WEB = webPath()

/** 钟面的 12 个刻度 */
const TICKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * 2 * Math.PI
  const r1 = i % 3 ? 26 : 23, r2 = 29
  return `M${(50 + r1 * Math.sin(a)).toFixed(1)} ${(50 - r1 * Math.cos(a)).toFixed(1)} L${(50 + r2 * Math.sin(a)).toFixed(1)} ${(50 - r2 * Math.cos(a)).toFixed(1)}`
}).join(' ')

type Draw = (p: Sky) => React.ReactNode
export const AVATARS: { id: string; sky: keyof typeof SKIES; draw: Draw }[] = [
  // ——— 小镇 ———
  { id: 'tower', sky: 'midnight', draw: (p) => (
    <>
      <Stars /><Crescent p={p} x={78} y={22} r={9} />
      <g fill={p.sil}>
        <path d="M0 82 Q30 76 55 80 T100 78 V100 H0Z" />
        <rect x={42} y={36} width={16} height={46} />
        <path d="M39 37 L50 15 L61 37Z" />
        <path d="M50 15 V8" stroke={p.sil} strokeWidth={2} />
        <circle cx={50} cy={46} r={5.5} fill={p.glow} />
        <path d="M50 46 V42.5 M50 46 H53" stroke={p.sil} strokeWidth={1.4} strokeLinecap="round" />
        <path d="M47.5 68 V62 A2.5 2.5 0 0 1 52.5 62 V68Z" fill={p.glow} />
      </g>
    </>
  ) },
  { id: 'church', sky: 'violet', draw: (p) => (
    <>
      <Stars /><Crescent p={p} x={78} y={24} r={9} />
      <g fill={p.sil}>
        <path d="M0 86 Q50 74 100 86 V100 H0Z" />
        <path d="M44 84 V58 L60 46 L76 58 V84Z" />
        <rect x={28} y={44} width={16} height={40} />
        <path d="M26 45 L36 18 L46 45Z" />
        <path d="M36 18 V8 M32.5 11.5 H39.5" stroke={p.sil} strokeWidth={1.8} />
        <circle cx={60} cy={62} r={4.5} fill={p.glow} />
        <path d="M33 62 V56 A3 3 0 0 1 39 56 V62Z" fill={p.glow} />
      </g>
    </>
  ) },
  { id: 'graveyard', sky: 'fog', draw: (p) => (
    <>
      <Moon p={p} x={72} y={28} r={11} />
      <g fill={p.sil}>
        <path d="M0 78 Q50 68 100 80 V100 H0Z" />
        <path d="M16 88 V70 A8 8 0 0 1 32 70 V88Z" />
        <rect x={42} y={56} width={4.5} height={28} />
        <rect x={36} y={62} width={16.5} height={4.5} />
        <path d="M56 86 V73 A6 6 0 0 1 68 73 V86Z" />
        <path d="M75 90 V81 A4.5 4.5 0 0 1 84 81 V90Z" />
      </g>
      <Lamp p={p} x={24} y={80} r={1.6} />
    </>
  ) },
  { id: 'windmill', sky: 'dusk', draw: (p) => (
    <>
      <Moon p={p} x={18} y={20} r={8} />
      <g fill={p.sil}>
        <path d="M0 86 Q40 76 100 84 V100 H0Z" />
        <path d="M43 86 L45 52 H55 L57 86Z" />
        <path d="M42 53 Q50 42 58 53Z" />
        <g transform="rotate(22 50 48)">
          <rect x={48.5} y={18} width={3} height={60} />
          <rect x={20} y={46.5} width={60} height={3} />
          <rect x={51.5} y={21} width={6} height={22} opacity={0.85} />
          <rect x={42.5} y={53} width={6} height={22} opacity={0.85} />
          <rect x={23} y={40.5} width={22} height={6} opacity={0.85} />
          <rect x={55} y={49.5} width={22} height={6} opacity={0.85} />
        </g>
        <circle cx={50} cy={48} r={3} fill={p.glow} />
        <rect x={48} y={64} width={4} height={6} fill={p.glow} />
      </g>
    </>
  ) },
  // ——— 动物 ———
  { id: 'cat', sky: 'dawn', draw: (p) => (
    <>
      <Moon p={p} x={56} y={42} r={24} />
      <g fill={p.sil}>
        <path d="M0 100 V78 L100 66 V100Z" />
        <rect x={78} y={52} width={9} height={18} />
        <ellipse cx={40} cy={64} rx={8} ry={10} />
        <circle cx={40} cy={50} r={6} />
        <path d="M34.6 48 L35.2 40 L39.6 45.5Z M45.4 48 L44.8 40 L40.4 45.5Z" />
        <path d="M47 71 Q59 72 55 60" fill="none" stroke={p.sil} strokeWidth={3} strokeLinecap="round" />
        <circle cx={37.8} cy={50} r={0.9} fill={p.glow} />
        <circle cx={42.2} cy={50} r={0.9} fill={p.glow} />
      </g>
    </>
  ) },
  { id: 'owl', sky: 'violet', draw: (p) => (
    <>
      <Stars list={[[14, 22, 1], [84, 20, 1.1], [24, 10, 0.8], [76, 36, 0.8]]} />
      <path d="M0 80 Q50 74 100 82" fill="none" stroke={p.sil} strokeWidth={5} strokeLinecap="round" />
      <g fill={p.sil}>
        <ellipse cx={50} cy={58} rx={17} ry={21} />
        <path d="M35 44 L36 27 L46 38Z M65 44 L64 27 L54 38Z" />
      </g>
      <circle cx={43} cy={50} r={6.5} fill={p.glow} />
      <circle cx={57} cy={50} r={6.5} fill={p.glow} />
      <circle cx={43} cy={50.5} r={2.8} fill={p.sil} />
      <circle cx={57} cy={50.5} r={2.8} fill={p.sil} />
      <path d="M48.3 57 L50 62 L51.7 57Z" fill={p.glow} />
      <path d="M42 66 Q50 70 58 66 M44 71 Q50 74 56 71" fill="none" stroke={p.moon} strokeWidth={1} opacity={0.35} />
    </>
  ) },
  { id: 'bat', sky: 'blood', draw: (p) => (
    <>
      <Moon p={p} x={50} y={48} r={28} />
      <g fill={p.sil}>
        <ellipse cx={50} cy={51} rx={4} ry={7} />
        <circle cx={50} cy={43} r={3.6} />
        <path d="M47 41 L47.4 36 L49.4 40Z M53 41 L52.6 36 L50.6 40Z" />
        <path d="M47 47 Q36 38 21 42 Q26 46 25 51 Q30 48 33 53 Q36 49 40 54 Q43 50 47 53Z" />
        <path d="M53 47 Q64 38 79 42 Q74 46 75 51 Q70 48 67 53 Q64 49 60 54 Q57 50 53 53Z" />
        <path d="M20 22 Q23 19 25 22 Q27 19 30 22 Q27 21 25 24 Q23 21 20 22Z M74 80 Q76.5 77.5 78 80 Q79.5 77.5 82 80 Q79.5 79 78 81.5 Q76.5 79 74 80Z" />
        <path d="M0 100 V88 Q20 82 34 88 Q50 80 66 88 Q82 82 100 88 V100Z" />
      </g>
    </>
  ) },
  { id: 'wolf', sky: 'storm', draw: (p) => (
    <>
      <Stars list={[[50, 14, 1], [36, 24, 0.8], [90, 46, 0.8], [58, 30, 0.7]]} />
      <Moon p={p} x={74} y={26} r={14} />
      <g fill={p.sil}>
        <path d="M60 100 Q80 86 100 90 V100Z" opacity={0.6} />
        <path d="M0 100 V68 H54 L64 82 L68 100Z" />
        <path d="M22 68 Q15 56 24 46 L30 36 L29 27 L34 32 L41 25 L42 29 L38 35 Q43 42 40 50 L43 66 L47 68Z" />
        <path d="M24 64 Q11 66 9 57" fill="none" stroke={p.sil} strokeWidth={4.5} strokeLinecap="round" />
      </g>
    </>
  ) },
  { id: 'moth', sky: 'dusk', draw: (p) => (
    <>
      <circle cx={50} cy={50} r={40} fill={p.glow} opacity={0.12} />
      <g fill={p.moon} opacity={0.95}>
        <path d="M50 46 Q30 24 17 35 Q13 48 30 54 Q42 56 50 52Z" />
        <path d="M50 46 Q70 24 83 35 Q87 48 70 54 Q58 56 50 52Z" />
        <path d="M50 54 Q34 59 31 72 Q40 79 50 62Z" />
        <path d="M50 54 Q66 59 69 72 Q60 79 50 62Z" />
      </g>
      <circle cx={31} cy={42} r={4.5} fill={p.sil} opacity={0.75} />
      <circle cx={69} cy={42} r={4.5} fill={p.sil} opacity={0.75} />
      <circle cx={31} cy={42} r={1.8} fill={p.glow} />
      <circle cx={69} cy={42} r={1.8} fill={p.glow} />
      <ellipse cx={50} cy={53} rx={3.5} ry={13} fill={p.sil} />
      <path d="M48.5 41 Q44 31 39 28 M51.5 41 Q56 31 61 28" fill="none" stroke={p.sil} strokeWidth={1.4} strokeLinecap="round" />
    </>
  ) },
  { id: 'spider', sky: 'fog', draw: (p) => (
    <>
      <Moon p={p} x={80} y={74} r={10} />
      <path d={WEB} fill="none" stroke={p.moon} strokeWidth={0.9} opacity={0.55} />
      <path d="M62 0 V50" stroke={p.moon} strokeWidth={0.8} opacity={0.7} />
      <g fill={p.sil}>
        <circle cx={62} cy={60} r={7} />
        <circle cx={62} cy={51} r={4} />
        <path d="M57 56 Q47 48 42 54 M56 60 Q45 57 41 63 M56 63 Q47 66 45 73 M58 66 Q52 72 52 79 M67 56 Q77 48 82 54 M68 60 Q79 57 83 63 M68 63 Q77 66 79 73 M66 66 Q72 72 72 79" fill="none" stroke={p.sil} strokeWidth={2} strokeLinecap="round" />
      </g>
      <circle cx={60.5} cy={50} r={0.9} fill={p.glow} />
      <circle cx={63.5} cy={50} r={0.9} fill={p.glow} />
    </>
  ) },
  // ——— 小物件 ———
  { id: 'candle', sky: 'midnight', draw: (p) => (
    <>
      <circle cx={50} cy={40} r={26} fill={p.glow} opacity={0.16} />
      <rect x={0} y={86} width={100} height={14} fill={p.sil} />
      <ellipse cx={50} cy={85} rx={19} ry={4.5} fill={BRONZE} />
      <path d="M42 84 V52 Q42 50 44 50 H56 Q58 50 58 52 V84Z" fill={WAX} />
      <path d="M42 53 Q43 62 45.5 58 Q47 64 49 56 Q50 52 50 50 H44 Q42 50 42 53Z" fill="#fff" opacity={0.55} />
      <path d="M50 50 V45" stroke={p.sil} strokeWidth={1.4} />
      <path d="M50 27 Q57 38 50 46 Q43 38 50 27Z" fill={p.glow} />
      <path d="M50 35 Q53.5 41 50 45 Q46.5 41 50 35Z" fill="#fff6d8" />
    </>
  ) },
  { id: 'lantern', sky: 'ember', draw: (p) => (
    <>
      <circle cx={50} cy={52} r={30} fill={p.glow} opacity={0.2} />
      <circle cx={50} cy={19} r={5} fill="none" stroke={p.sil} strokeWidth={2.5} />
      <path d="M37 34 L50 24 L63 34Z" fill={p.sil} />
      <rect x={39} y={34} width={22} height={31} rx={2} fill={p.glow} />
      <path d="M50 43 Q55 50 50 58 Q45 50 50 43Z" fill="#fff6d8" />
      <rect x={38} y={34} width={3.5} height={31} fill={p.sil} />
      <rect x={58.5} y={34} width={3.5} height={31} fill={p.sil} />
      <rect x={36} y={64} width={28} height={5.5} rx={1.5} fill={p.sil} />
      <rect x={36} y={32.5} width={28} height={3} fill={p.sil} />
    </>
  ) },
  { id: 'clock', sky: 'storm', draw: (p) => (
    <>
      <circle cx={50} cy={50} r={33} fill={p.moon} stroke={BRONZE} strokeWidth={4} />
      <path d={TICKS} stroke={p.sil} strokeWidth={2.2} strokeLinecap="round" />
      <path d="M50 50 L50 33 M50 50 L63 57" stroke={p.sil} strokeWidth={3} strokeLinecap="round" />
      <circle cx={50} cy={50} r={2.6} fill={BRONZE} />
    </>
  ) },
  { id: 'hourglass', sky: 'dawn', draw: (p) => (
    <>
      <path d="M38 23 H62 Q62 38 52.5 48 Q62 58 62 77 H38 Q38 58 47.5 48 Q38 38 38 23Z" fill="#fff" opacity={0.28} stroke={p.moon} strokeWidth={1} />
      <path d="M42 31 H58 Q56 40 50 46 Q44 40 42 31Z" fill={GOLD} />
      <path d="M40 77 Q42 66 50 63 Q58 66 60 77Z" fill={GOLD} />
      <path d="M50 46 V63" stroke={GOLD} strokeWidth={1.2} />
      <rect x={30} y={17} width={40} height={6} rx={2} fill={WOOD} />
      <rect x={30} y={77} width={40} height={6} rx={2} fill={WOOD} />
      <rect x={33} y={23} width={3.5} height={54} fill={WOOD} />
      <rect x={63.5} y={23} width={3.5} height={54} fill={WOOD} />
    </>
  ) },
  { id: 'bell', sky: 'storm', draw: (p) => (
    <>
      <path d="M15 46 Q10 56 15 66 M85 46 Q90 56 85 66 M22 50 Q19 56 22 62 M78 50 Q81 56 78 62" fill="none" stroke={p.moon} strokeWidth={2} strokeLinecap="round" opacity={0.6} />
      <rect x={45} y={13} width={10} height={9} rx={2.5} fill="#a8742c" />
      <path d="M50 19 Q34 21 33 44 Q32 62 24 70 H76 Q68 62 67 44 Q66 21 50 19Z" fill={BRONZE} />
      <path d="M41 30 Q38 44 38 60" fill="none" stroke="#f3d08a" strokeWidth={3} strokeLinecap="round" opacity={0.7} />
      <rect x={22} y={68} width={56} height={6} rx={3} fill="#a8742c" />
      <circle cx={50} cy={79} r={5} fill="#6b4a1c" />
    </>
  ) },
  { id: 'key', sky: 'violet', draw: () => (
    <>
      <Stars list={[[22, 20, 1.2], [80, 24, 1], [74, 80, 1.1], [18, 74, 0.8]]} />
      <g transform="rotate(-35 50 50)">
        <circle cx={28} cy={50} r={12} fill="none" stroke={GOLD} strokeWidth={6} />
        <circle cx={28} cy={50} r={3.5} fill={GOLD} />
        <rect x={39} y={47} width={44} height={6} rx={1.5} fill={GOLD} />
        <path d="M70 53 V65 H75 V59 H78 V65 H83 V53Z" fill={GOLD} />
        <path d="M41 50 H80" stroke="#fff3c4" strokeWidth={1.2} opacity={0.7} />
      </g>
    </>
  ) },
  { id: 'quill', sky: 'dawn', draw: (p) => (
    <>
      <path d="M53 60 Q60 30 86 10 Q80 36 57 60Z" fill="#fff" />
      <path d="M53 62 Q66 34 86 10" fill="none" stroke={p.sil} strokeWidth={1} opacity={0.6} />
      <path d="M62 44 L58 40 M67 36 L63 32 M73 28 L69 25 M64 46 L70 44 M70 38 L76 35" stroke={p.sil} strokeWidth={0.8} opacity={0.35} />
      <path d="M32 86 V70 Q32 63 39 63 H61 Q68 63 68 70 V86Z" fill={p.sil} />
      <rect x={42} y={56} width={16} height={8} rx={1.5} fill={p.sil} />
      <path d="M40 72 Q42 70 44 72" stroke={p.moon} strokeWidth={1.5} fill="none" opacity={0.5} />
      <rect x={0} y={86} width={100} height={14} fill={WOOD} />
    </>
  ) },
  { id: 'pumpkin', sky: 'ember', draw: (p) => (
    <>
      <rect x={0} y={84} width={100} height={16} fill={p.sil} />
      <rect x={47} y={30} width={6} height={10} rx={2} fill="#4a6a2a" />
      <ellipse cx={36} cy={62} rx={15} ry={20} fill="#c85f1c" />
      <ellipse cx={64} cy={62} rx={15} ry={20} fill="#c85f1c" />
      <ellipse cx={50} cy={62} rx={17} ry={22} fill="#e07a24" />
      <path d="M50 40 V84 M41 42 Q36 62 41 82 M59 42 Q64 62 59 82" fill="none" stroke="#b85a14" strokeWidth={1.2} />
      <path d="M37 56 L43 48 L46 57Z M63 56 L57 48 L54 57Z" fill={p.glow} />
      <path d="M35 66 L41 70 L45 66 L50 71 L55 66 L59 70 L65 66 Q59 79 50 79 Q41 79 35 66Z" fill={p.glow} />
    </>
  ) },
  { id: 'mushrooms', sky: 'fog', draw: (p) => (
    <>
      <rect x={0} y={84} width={100} height={16} fill={p.sil} />
      <path d="M44 85 Q46 68 46 58 H56 Q56 68 58 85Z" fill={WAX} />
      <path d="M28 60 Q30 36 51 36 Q72 36 74 60Z" fill="#c8352e" />
      <circle cx={42} cy={46} r={3} fill="#fff" />
      <circle cx={56} cy={43} r={2.5} fill="#fff" />
      <circle cx={64} cy={52} r={2.8} fill="#fff" />
      <circle cx={36} cy={55} r={2} fill="#fff" />
      <rect x={72} y={73} width={5} height={12} rx={1.5} fill={WAX} />
      <path d="M65 75 Q67 64 74.5 64 Q82 64 84 75Z" fill="#c8352e" />
      <circle cx={72} cy={69} r={1.6} fill="#fff" />
      <rect x={21} y={77} width={4} height={8} rx={1} fill={WAX} />
      <path d="M16 78 Q17 70 23 70 Q29 70 30 78Z" fill="#c8352e" />
      <Lamp p={p} x={80} y={30} r={1.3} />
      <Lamp p={p} x={22} y={26} r={1.1} />
      <Lamp p={p} x={88} y={52} r={1} />
    </>
  ) },
  { id: 'ghost', sky: 'blood', draw: (p) => (
    <>
      <Crescent p={p} x={78} y={22} r={8} />
      <circle cx={50} cy={52} r={30} fill="#fff" opacity={0.08} />
      <path d="M32 80 V46 Q32 24 50 24 Q68 24 68 46 V80 L62 74 L56 80 L50 74 L44 80 L38 74Z" fill="#f4f1ea" />
      <ellipse cx={44} cy={46} rx={3} ry={4.5} fill={p.sil} />
      <ellipse cx={56} cy={46} rx={3} ry={4.5} fill={p.sil} />
      <ellipse cx={50} cy={57} rx={3} ry={4} fill={p.sil} />
    </>
  ) },
  // ——— 天象 ———
  { id: 'crescent', sky: 'midnight', draw: (p) => (
    <>
      <Stars list={[...STARS, [74, 70, 1], [84, 58, 1.2], [62, 84, 0.8], [30, 80, 0.9], [88, 80, 0.7]]} />
      <Crescent p={p} x={46} y={50} r={28} />
    </>
  ) },
  { id: 'eclipse', sky: 'blood', draw: (p) => (
    <>
      <Stars list={[[16, 20, 1], [84, 18, 1.1], [80, 82, 0.9], [20, 80, 0.8]]} />
      <circle cx={50} cy={50} r={31} fill={p.glow} opacity={0.14} />
      <circle cx={50} cy={50} r={25} fill={p.glow} opacity={0.35} />
      <circle cx={50} cy={50} r={21.5} fill="none" stroke={p.glow} strokeWidth={1.6} />
      <circle cx={50} cy={50} r={20.5} fill={p.sil} />
    </>
  ) },
  { id: 'comet', sky: 'dusk', draw: (p) => (
    <>
      <Stars />
      <path d="M14 22 L52 44 M40 14 L70 32 M10 46 L32 58" stroke={p.moon} strokeWidth={2} strokeLinecap="round" opacity={0.55} />
      <circle cx={52} cy={44} r={2.8} fill={p.moon} />
      <circle cx={70} cy={32} r={2.2} fill={p.moon} />
      <circle cx={32} cy={58} r={1.8} fill={p.moon} />
      <path d="M0 100 V78 L18 64 L32 76 L50 58 L66 74 L80 62 L100 78 V100Z" fill={p.sil} />
    </>
  ) },
  { id: 'boat', sky: 'midnight', draw: (p) => (
    <>
      <Stars />
      <Moon p={p} x={50} y={34} r={13} />
      <rect x={0} y={62} width={100} height={38} fill={p.sil} opacity={0.6} />
      <path d="M0 62 Q30 58 60 62 T100 60 V63.5 H0Z" fill={p.sil} />
      <path d="M44 70 H56 M40 76 H60 M45 82 H55" stroke={p.moon} strokeWidth={1.4} strokeLinecap="round" opacity={0.55} />
      <g fill={p.sil}>
        <path d="M33 70 H67 L61 77 H39Z" />
        <path d="M50 70 V46" stroke={p.sil} strokeWidth={1.6} />
        <path d="M51.5 48 L64 68 H51.5Z" />
      </g>
    </>
  ) },
]
const byId = new Map(AVATARS.map((a) => [a.id, a]))

/** 一张小插画：圆形，天是渐变 */
function Scene({ a, size }: { a: (typeof AVATARS)[number]; size: number }) {
  // 一页上有很多个头像，渐变、裁剪的编号要各不相同
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const p = SKIES[a.sky]
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ flexShrink: 0, display: 'block' }} aria-hidden>
      <defs>
        <linearGradient id={`s${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.top} />
          <stop offset="1" stopColor={p.bottom} />
        </linearGradient>
        <clipPath id={`c${uid}`}><circle cx={50} cy={50} r={50} /></clipPath>
      </defs>
      <g clipPath={`url(#c${uid})`}>
        <rect width={100} height={100} fill={`url(#s${uid})`} />
        {a.draw(p)}
      </g>
    </svg>
  )
}

/** 头像：挑了默认头像的画小插画，没挑的是名字第一个字（和以前一样） */
export function Avatar({ avatar, name, size = 38, filled = false }: { avatar?: string | null; name: string; size?: number; filled?: boolean }) {
  const a = avatar ? byId.get(avatar) : undefined
  if (a) return <Scene a={a} size={size} />
  return (
    <span style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box',
      ...(filled ? { background: 'var(--ink)', color: 'var(--paper)' } : { border: `${size >= 50 ? 3 : 2.5}px solid var(--ink)`, color: 'var(--ink)' }),
      ...rounded(size * 0.45, 900),
    }}>{[...name][0]?.toUpperCase() ?? '?'}</span>
  )
}

/** 挑头像：第一个是“用名字第一个字”，后面是全部默认头像 */
export function AvatarPicker({ value, name, onPick, busy }: { value?: string; name: string; onPick: (id: string | null) => void; busy?: boolean }) {
  const cell = (id: string | null, node: React.ReactNode) => {
    const on = (value ?? null) === id
    return (
      <button key={id ?? 'none'} disabled={busy} onClick={() => onPick(id)} style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 3, borderRadius: '50%', aspectRatio: '1',
        border: `3px solid ${on ? 'var(--ink)' : 'transparent'}`,
      }}>{node}</button>
    )
  }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(60px, 1fr))', gap: 4 }}>
      {cell(null, <Avatar name={name} size={52} filled />)}
      {AVATARS.map((a) => cell(a.id, <Avatar avatar={a.id} name={name} size={52} />))}
    </div>
  )
}
