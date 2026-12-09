// 默认头像：一批血染夜里的小插画，玩家在账号页挑一个。每个都和血染有关：多数暗示一个角色（水晶球是占卜师、乌鸦是守鸦人、
// 晾衣绳是洗衣妇、酒杯是酒鬼、礼帽是男爵、草叉是小恶魔……），但不照着官方角色图标画、不画人；
// 以前的里头只留了暗示角色的（狼是半兽人、蜘蛛是寡妇、钟面是钟表匠）。以前有几个和血染关系不大的（hidden），不再给挑。
// 画风特意和成就徽章（黑底、单色剪影）分开：渐变的天空、有颜色的小物件、亮着的灯。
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
  rose: { top: '#3a1d48', bottom: '#e7929a', sil: '#1d0f26', glow: '#ffe1a0', moon: '#fff0dc' },
  deep: { top: '#03101c', bottom: '#0f4a66', sil: '#020a12', glow: '#9ff3ff', moon: '#e6f6ff' },
  aurora: { top: '#050f1c', bottom: '#173f4a', sil: '#03080f', glow: '#ffe08a', moon: '#eaf6f0' },
} satisfies Record<string, Sky>

const WAX = '#efe3c8', GOLD = '#e0b04a', BRONZE = '#c8913c', WOOD = '#7a4a24', RED = '#c8352e'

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
/** 举手投票的一只胳膊：x 是胳膊底下，deg 往哪边歪，len 多长 */
const Arm = ({ fill, x, deg, len }: { fill: string; x: number; deg: number; len: number }) => (
  <g transform={`translate(${x} 104) rotate(${deg})`} fill={fill}>
    <rect x={-3.5} y={-len} width={7} height={len} rx={3} />
    <rect x={-5.5} y={-len - 10} width={11} height={12} rx={3.5} />
    {[-5.2, -2.5, 0.2, 2.9].map((fx, i) => <rect key={i} x={fx} y={-len - (i === 1 || i === 2 ? 19 : 17)} width={2.4} height={10} rx={1.2} />)}
    <rect x={-9.5} y={-len - 6} width={2.4} height={8} rx={1.2} transform={`rotate(-35 -8.3 ${-len - 2})`} />
  </g>
)

/** 骰子上的点：九宫格里的位置 */
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
}
const Die = ({ x, y, deg, n, s = 1 }: { x: number; y: number; deg: number; n: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${deg}) scale(${s})`}>
    <rect x={-11} y={-11} width={22} height={22} rx={4.5} fill="#f4efe2" />
    <rect x={-11} y={6} width={22} height={5} rx={2.5} fill="#000" opacity={0.12} />
    {PIPS[n].map(([i, j], k) => <circle key={k} cx={i * 6} cy={j * 6} r={n === 1 ? 3.6 : 2.2} fill={n === 1 || n === 4 ? RED : '#1d1a22'} />)}
  </g>
)

/** 捕梦网中间的网：圆上 8 个点隔 3 个连一笔 */
const DREAM = (() => {
  const pt = (i: number) => {
    const a = (i * Math.PI) / 4 - Math.PI / 2
    return `${(50 + 16 * Math.cos(a)).toFixed(1)} ${(40 + 16 * Math.sin(a)).toFixed(1)}`
  }
  return `M${pt(0)} ` + Array.from({ length: 8 }, (_, k) => `L${pt(((k + 1) * 3) % 8)}`).join(' ')
})()

const TICKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * 2 * Math.PI
  const r1 = i % 3 ? 26 : 23, r2 = 29
  return `M${(50 + r1 * Math.sin(a)).toFixed(1)} ${(50 - r1 * Math.cos(a)).toFixed(1)} L${(50 + r2 * Math.sin(a)).toFixed(1)} ${(50 - r2 * Math.cos(a)).toFixed(1)}`
}).join(' ')

type Draw = (p: Sky) => React.ReactNode
/** hidden：以前有、和血染关系不大的，不再给挑，挑过的人照样显示 */
export const AVATARS: { id: string; sky: keyof typeof SKIES; draw: Draw; hidden?: boolean }[] = [
  // ——— 血染里的东西：暗示某个角色或者游戏里的事，但不照着官方角色图标画 ———
  // 占卜师
  { id: 'crystalball', sky: 'violet', draw: (p) => (
    <>
      <Stars list={[[16, 18, 1], [84, 20, 1.1], [24, 40, 0.7], [80, 44, 0.8]]} />
      <rect x={0} y={82} width={100} height={18} fill="#3a1f4a" />
      <circle cx={50} cy={52} r={31} fill="#c9b6ff" opacity={0.16} />
      <path d="M34 84 L39 73 H61 L66 84Z" fill={BRONZE} />
      <rect x={32} y={82} width={36} height={4} rx={2} fill="#a8742c" />
      <circle cx={50} cy={52} r={21} fill="#5a3fb0" opacity={0.85} />
      <circle cx={46} cy={48} r={15} fill="#b9a6ff" opacity={0.55} />
      <path d="M36 58 Q42 46 50 53 T64 48 M40 64 Q48 58 56 62" fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" opacity={0.6} />
      <path d="M38 40 Q42 35 48 34" fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" opacity={0.7} />
      <Lamp p={p} x={58} y={46} r={1.4} />
    </>
  ) },
  // 守鸦人
  { id: 'raven', sky: 'blood', draw: (p) => (
    <>
      <Moon p={p} x={60} y={40} r={24} />
      <g fill={p.sil}>
        <path d="M0 100 V86 Q50 80 100 86 V100Z" />
        <rect x={0} y={74} width={100} height={4} />
        <rect x={41} y={64} width={10} height={36} />
        <path d="M30 70 Q35 56 47 53 Q55 51 60 45 Q64 41.5 68 44 L76 45.5 L68 47.5 Q66 55 60 60 Q54 65 46 65 L29 73Z" />
        <path d="M44 64 L43 68 M49 64 L50 68" stroke={p.sil} strokeWidth={1.4} />
      </g>
      <circle cx={65} cy={45} r={1.1} fill={p.glow} />
    </>
  ) },
  // 洗衣妇
  { id: 'laundry', sky: 'fog', draw: (p) => (
    <>
      <Crescent p={p} x={76} y={16} r={7} />
      <rect x={0} y={88} width={100} height={12} fill={p.sil} />
      <rect x={8} y={30} width={3} height={60} fill={p.sil} />
      <rect x={89} y={30} width={3} height={60} fill={p.sil} />
      <path d="M10 34 Q50 44 90 34" fill="none" stroke={p.moon} strokeWidth={1} />
      <path d="M22 38 L17 44 L20.5 47.5 L24 45 V61 H36 V45 L39.5 47.5 L43 44 L38 38 Q30 41 22 38Z" fill="#ece7dc" />
      <path d="M51 39 H61 L60 46 L66 65 H46 L52 46Z" fill="#c9705a" />
      <rect x={72} y={37} width={9} height={13} rx={1} fill="#7aa0c8" />
      <path d="M24 36 V40 M36 36.5 V40.5 M53 37.5 V41.5 M59 37.5 V41.5 M74 35.5 V39.5 M79 35 V39" stroke={WOOD} strokeWidth={1.6} />
    </>
  ) },
  // 图书管理员
  { id: 'book', sky: 'midnight', draw: (p) => (
    <>
      <Stars />
      <circle cx={50} cy={58} r={32} fill={p.glow} opacity={0.12} />
      <rect x={0} y={82} width={100} height={18} fill={WOOD} />
      <path d="M15 52 Q33 45 50 50 Q67 45 85 52 V81 Q67 74 50 79 Q33 74 15 81Z" fill="#8a2a2a" />
      <path d="M18 50 Q34 44 50 48 V76 Q34 71 18 77Z" fill={WAX} />
      <path d="M82 50 Q66 44 50 48 V76 Q66 71 82 77Z" fill="#f6eedc" />
      <path d="M23 55 Q34 51 45 54 M23 61 Q34 57 45 60 M23 67 Q34 63 45 66 M55 54 Q66 51 77 55 M55 60 Q66 57 77 61 M55 66 Q66 63 72 65" fill="none" stroke={p.sil} strokeWidth={1.1} opacity={0.3} />
      <path d="M58 77 V90 L61 87 L64 90 V76Z" fill={RED} />
      <path d="M58 22 L60 26 L64 27 L60.5 29 L61 33 L58 30.5 L55 33 L55.5 29 L52 27 L56 26Z" fill={p.glow} opacity={0.8} />
    </>
  ) },
  // 调查员
  { id: 'magnifier', sky: 'storm', draw: (p) => (
    <>
      {[[18, 88], [26, 82], [68, 92], [78, 86], [88, 92]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx={2.4} ry={3.6} fill={p.sil} opacity={0.6} transform={`rotate(-20 ${x} ${y})`} />)}
      <path d="M58 58 L78 78" stroke={WOOD} strokeWidth={8} strokeLinecap="round" />
      <circle cx={44} cy={44} r={19} fill="#cfe6ff" opacity={0.22} />
      <ellipse cx={43} cy={49} rx={5.5} ry={8.5} fill={p.sil} opacity={0.75} transform="rotate(-20 43 49)" />
      <circle cx={47.5} cy={36.5} r={4.5} fill={p.sil} opacity={0.75} />
      <circle cx={44} cy={44} r={19} fill="none" stroke={BRONZE} strokeWidth={5} />
      <path d="M31 38 Q34 30 42 28" fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" opacity={0.6} />
    </>
  ) },
  // 厨师
  { id: 'pie', sky: 'dusk', draw: (p) => (
    <>
      <Moon p={p} x={78} y={22} r={8} />
      <rect x={0} y={74} width={100} height={26} fill={p.sil} />
      <rect x={-2} y={70} width={104} height={6} rx={2} fill={WOOD} />
      <path d="M44 48 Q40 40 46 34 T44 22 M56 48 Q52 40 58 34 T56 22" fill="none" stroke={p.moon} strokeWidth={1.8} strokeLinecap="round" opacity={0.55} />
      <ellipse cx={50} cy={69} rx={24} ry={5} fill="#c8c2b8" />
      <path d="M29 68 Q29 53 50 53 Q71 53 71 68Z" fill="#d9a05a" />
      <path d="M36 66 L44 55 M46 67 L56 54 M56 67 L64 57 M34 60 H66 M31 65 H69" fill="none" stroke="#a86e30" strokeWidth={1.4} />
      <path d="M29 68 Q50 72 71 68" fill="none" stroke="#b07838" strokeWidth={2.4} strokeLinecap="round" />
    </>
  ) },
  // 猎手
  { id: 'bow', sky: 'dawn', draw: (p) => (
    <>
      <Moon p={p} x={76} y={24} r={9} />
      <path d="M0 100 V84 Q50 76 100 84 V100Z" fill={p.sil} />
      <g transform="rotate(-32 50 50)">
        <path d="M38 18 L28 50 L38 82" fill="none" stroke={p.moon} strokeWidth={1} />
        <path d="M38 18 Q64 50 38 82" fill="none" stroke={WOOD} strokeWidth={4.5} strokeLinecap="round" />
        <path d="M28 50 H82" stroke="#e8e2d4" strokeWidth={2} />
        <path d="M81 45.5 L90 50 L81 54.5Z" fill="#cfd3da" />
        <path d="M28 50 L22 45 H27 L33 50 L27 55 H22Z" fill={RED} />
      </g>
    </>
  ) },
  // 士兵
  { id: 'shield', sky: 'storm', draw: () => (
    <>
      <path d="M18 18 L82 82 M82 18 L18 82" stroke="#cfd3da" strokeWidth={3.2} />
      <path d="M14 22 L22 14 M78 14 L86 22 M14 78 L22 86 M78 86 L86 78" stroke={GOLD} strokeWidth={3} strokeLinecap="round" />
      <path d="M30 24 H70 V50 Q70 72 50 83 Q30 72 30 50Z" fill="#2e4a7a" stroke={BRONZE} strokeWidth={3} />
      <path d="M50 26 V80" stroke={GOLD} strokeWidth={3} opacity={0.7} />
      <path d="M50 36 L54 45 L63 46 L56.5 52 L58.5 61 L50 56.5 L41.5 61 L43.5 52 L37 46 L46 45Z" fill={GOLD} />
    </>
  ) },
  // 酒鬼
  { id: 'mug', sky: 'ember', draw: (p) => (
    <>
      <circle cx={86} cy={16} r={14} fill={p.glow} opacity={0.18} />
      <rect x={0} y={80} width={100} height={20} fill={WOOD} />
      <path d="M62 50 Q77 50 77 62 Q77 73 62 73" fill="none" stroke="#9a6530" strokeWidth={5} />
      <rect x={34} y={42} width={29} height={39} rx={3} fill="#b87a3a" />
      <path d="M34 50 H63 M34 72 H63" stroke="#7a4e22" strokeWidth={2.4} />
      <path d="M38 46 V76" stroke="#fff" strokeWidth={2} strokeLinecap="round" opacity={0.25} />
      <path d="M31 45 Q30 35 39 36 Q43 29 50 33 Q57 29 61 36 Q68 35 66 45Z" fill="#fbf4e2" />
      <path d="M40 44 V53 Q42.5 55.5 45 53 V44Z M56 44 V49 Q57.5 51 59 49 V44Z" fill="#fbf4e2" />
      <circle cx={70} cy={84} r={2.4} fill="#fbf4e2" opacity={0.7} />
    </>
  ) },
  // 投毒者
  { id: 'potion', sky: 'aurora', draw: (p) => (
    <>
      <Stars list={[[14, 20, 1], [86, 16, 1.1], [80, 40, 0.8], [18, 44, 0.8]]} />
      <rect x={0} y={84} width={100} height={16} fill={p.sil} />
      <circle cx={50} cy={60} r={30} fill="#5fd16a" opacity={0.14} />
      <circle cx={50} cy={62} r={21} fill="#fff" opacity={0.14} />
      <path d="M29.1 60 A21 21 0 1 0 70.9 60Z" fill="#5fd16a" opacity={0.9} />
      <circle cx={50} cy={62} r={21} fill="none" stroke={p.moon} strokeWidth={1.5} />
      <rect x={44.5} y={28} width={11} height={15} fill="#fff" opacity={0.14} stroke={p.moon} strokeWidth={1.5} />
      <rect x={43} y={21} width={14} height={8} rx={2} fill={WOOD} />
      <circle cx={44} cy={70} r={2.4} fill="#c8ffc8" opacity={0.8} />
      <circle cx={56} cy={67} r={1.6} fill="#c8ffc8" opacity={0.8} />
      <circle cx={50} cy={50} r={1.8} fill="#5fd16a" opacity={0.8} />
      <circle cx={47} cy={16} r={1.4} fill="#5fd16a" opacity={0.7} />
      <path d="M36 52 Q38 46 43 44" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" opacity={0.5} />
    </>
  ) },
  // 男爵
  { id: 'tophat', sky: 'violet', draw: (p) => (
    <>
      <Stars list={[[16, 18, 1], [84, 14, 1.1], [80, 36, 0.8], [20, 40, 0.8]]} />
      <rect x={0} y={74} width={100} height={26} fill={WOOD} />
      <ellipse cx={46} cy={74} rx={27} ry={5.5} fill="#231a2c" />
      <path d="M30 32 H62 L60 74 H32Z" fill="#231a2c" />
      <ellipse cx={46} cy={32} rx={16} ry={3.5} fill="#34293f" />
      <path d="M31.4 62 H60.6 L60.3 68 H31.7Z" fill={RED} />
      <path d="M36 36 V60" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" opacity={0.18} />
      <path d="M58 66 Q72 66 74 78" fill="none" stroke={GOLD} strokeWidth={1.2} />
      <circle cx={76} cy={84} r={6.5} fill="#fff" opacity={0.2} stroke={GOLD} strokeWidth={2} />
      <path d="M73 81 Q75 79 78 80" fill="none" stroke="#fff" strokeWidth={1.2} opacity={0.7} />
      <Lamp p={p} x={86} y={60} r={1} />
    </>
  ) },
  // 红唇女郎（也像卖花女孩）
  { id: 'rose', sky: 'storm', draw: () => (
    <>
      <path d="M50 52 Q45 70 50 94" fill="none" stroke="#3f6a3a" strokeWidth={3} />
      <path d="M48.5 66 L44.5 64 L47.6 69Z M50.2 80 L54 78.5 L50.8 83Z" fill="#3f6a3a" />
      <ellipse cx={40} cy={74} rx={8} ry={3.6} fill="#4f7a43" transform="rotate(-30 40 74)" />
      <ellipse cx={59} cy={66} rx={8} ry={3.6} fill="#4f7a43" transform="rotate(25 59 66)" />
      <path d="M34 40 Q32 56 50 58 Q68 56 66 40 Q58 46 50 44 Q42 46 34 40Z" fill="#8f1224" />
      <circle cx={50} cy={38} r={13} fill="#b0182a" />
      <path d="M50 34 Q55 34 55 39 Q55 44 49 44 Q43 44 43 38 Q43 30 51 29 Q60 29 61 37" fill="none" stroke="#6f0c18" strokeWidth={1.6} strokeLinecap="round" />
      <path d="M38 33 Q40 26 48 25" fill="none" stroke="#fff" strokeWidth={1.4} strokeLinecap="round" opacity={0.3} />
      <path d="M70 88 Q76 84 80 88 Q76 92 70 88Z" fill="#b0182a" />
    </>
  ) },
  // 小恶魔
  { id: 'pitchfork', sky: 'blood', draw: (p) => (
    <>
      <Moon p={p} x={50} y={36} r={22} />
      <circle cx={50} cy={92} r={30} fill="#ff7a2a" opacity={0.2} />
      <path d="M50 38 V96" stroke={p.sil} strokeWidth={4} />
      <path d="M36 14 V30 Q36 38 50 38 Q64 38 64 30 V14 M50 10 V38" fill="none" stroke={p.sil} strokeWidth={3.4} />
      <path d="M33 16 L36 8 L39 16Z M47 12 L50 4 L53 12Z M61 16 L64 8 L67 16Z" fill={p.sil} />
      <path d="M14 100 Q12 86 20 80 Q20 88 26 88 Q24 76 34 70 Q34 82 42 84 Q42 76 48 74 Q54 80 52 88 Q58 84 60 76 Q68 82 66 90 Q72 86 74 80 Q84 86 84 100Z" fill="#e8772a" />
      <path d="M26 100 Q26 92 32 88 Q34 94 40 94 Q42 86 50 84 Q56 90 58 96 Q64 92 66 88 Q74 94 72 100Z" fill={p.glow} />
    </>
  ) },
  // 刺客
  { id: 'dagger', sky: 'midnight', draw: (p) => (
    <>
      <Stars />
      <Crescent p={p} x={80} y={22} r={8} />
      <rect x={0} y={72} width={100} height={28} fill={WOOD} />
      <path d="M0 72 H100" stroke="#a06a38" strokeWidth={2} />
      <path d="M20 84 H44 M58 92 H86 M8 94 H28" stroke="#5e3818" strokeWidth={1.2} />
      <path d="M46 34 H54 L53 73 H47Z" fill="#d8dde4" />
      <path d="M50 34 V73" stroke="#9aa2ad" strokeWidth={1} />
      <rect x={36} y={29} width={28} height={5} rx={2.5} fill={GOLD} />
      <rect x={46.5} y={13} width={7} height={16} rx={2} fill="#4a2a1a" />
      <circle cx={50} cy={11} r={4} fill={GOLD} />
      <path d="M44 40 L45 64" stroke="#fff" strokeWidth={1} opacity={0.5} />
      <path d="M62 80 Q62 76 64.5 72.5 Q67 76 67 80 Q67 83 64.5 83 Q62 83 62 80Z" fill={RED} />
      <ellipse cx={56} cy={74} rx={5} ry={1.4} fill={RED} opacity={0.85} />
    </>
  ) },
  // 提名、举手投票
  { id: 'vote', sky: 'rose', draw: (p) => (
    <>
      <g fill={p.sil} opacity={0.55}>
        <rect x={44} y={30} width={12} height={60} />
        <path d="M42 31 L50 14 L58 31Z" />
      </g>
      <circle cx={50} cy={40} r={4} fill={p.glow} opacity={0.8} />
      <Arm fill={p.sil} x={20} deg={-8} len={42} />
      <Arm fill={p.sil} x={38} deg={4} len={52} />
      <Arm fill={p.sil} x={64} deg={-4} len={48} />
      <Arm fill={p.sil} x={82} deg={10} len={38} />
    </>
  ) },
  // 茶艺师
  { id: 'tea', sky: 'fog', draw: (p) => (
    <>
      <rect x={0} y={80} width={100} height={20} fill={WOOD} />
      <path d="M44 46 Q40 38 46 32 T44 20 M56 46 Q52 38 58 32 T56 20" fill="none" stroke={p.moon} strokeWidth={1.8} strokeLinecap="round" opacity={0.55} />
      <ellipse cx={50} cy={79} rx={27} ry={5} fill="#e3ddd0" />
      <path d="M66 56 Q78 56 76 65 Q74 72 63 70" fill="none" stroke="#f2ede4" strokeWidth={3.5} />
      <path d="M31 52 H69 Q67 75 50 77 Q33 75 31 52Z" fill="#f2ede4" />
      <path d="M33 60 Q50 64 67 60" fill="none" stroke="#5a7ab0" strokeWidth={2.2} />
      <ellipse cx={50} cy={52} rx={19} ry={3.6} fill="#a8652a" />
      <Lamp p={p} x={84} y={22} r={1.2} />
    </>
  ) },
  // 赌徒
  { id: 'dice', sky: 'violet', draw: (p) => (
    <>
      <Stars list={[[14, 16, 1], [84, 14, 1.1], [80, 36, 0.8], [22, 40, 0.8]]} />
      <rect x={0} y={74} width={100} height={26} fill="#2f5a3a" />
      <path d="M0 74 H100" stroke="#1e3d27" strokeWidth={2} />
      <ellipse cx={38} cy={80} rx={14} ry={3} fill="#000" opacity={0.25} />
      <Die x={38} y={64} deg={-12} n={4} s={1.1} />
      <Die x={64} y={42} deg={24} n={1} />
      <path d="M58 60 Q60 66 56 70" fill="none" stroke={p.moon} strokeWidth={1} strokeDasharray="2 3" opacity={0.6} />
    </>
  ) },
  // 气球驾驶员
  { id: 'balloon', sky: 'dawn', draw: (p) => (
    <>
      <path d="M0 100 V88 L10 82 L16 86 V78 H22 V86 L30 84 L36 88 L44 80 L52 88 H100 V100Z" fill={p.sil} />
      <path d="M14 30 Q18 26 24 28 Q28 24 32 28 Q36 28 36 31 H14Z M72 58 Q75 55 80 57 Q83 54 86 57 Q89 57 89 60 H72Z" fill="#fff" opacity={0.5} />
      <path d="M50 14 Q73 14 73 38 Q73 54 57 63 H43 Q27 54 27 38 Q27 14 50 14Z" fill={RED} />
      <path d="M50 14 Q40 30 43 63 M50 14 Q60 30 57 63" fill="none" stroke="#e8c060" strokeWidth={4} />
      <path d="M43 63 L45.5 71 M57 63 L54.5 71" stroke={p.sil} strokeWidth={1} />
      <circle cx={50} cy={66} r={2.2} fill={p.glow} />
      <rect x={45} y={70} width={10} height={8} rx={1.5} fill={WOOD} />
      <path d="M34 28 Q37 22 43 20" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" opacity={0.35} />
    </>
  ) },
  // 舞蛇人
  { id: 'snake', sky: 'ember', draw: (p) => (
    <>
      <Stars list={[[14, 18, 1], [86, 16, 1.1], [80, 40, 0.8], [18, 46, 0.8]]} />
      <rect x={0} y={88} width={100} height={12} fill={p.sil} />
      <path d="M50 78 Q36 66 48 55 Q60 45 51 36" fill="none" stroke="#5f8a3a" strokeWidth={8} strokeLinecap="round" />
      <path d="M50 78 Q36 66 48 55 Q60 45 51 36" fill="none" stroke="#a8c86a" strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" />
      <ellipse cx={51} cy={31} rx={9} ry={7} fill="#4f7a30" />
      <ellipse cx={51} cy={29} rx={6} ry={5} fill="#5f8a3a" />
      <circle cx={48.5} cy={28} r={1.1} fill={p.glow} />
      <circle cx={53.5} cy={28} r={1.1} fill={p.glow} />
      <path d="M51 34 V39 L49 41.5 M51 39 L53 41.5" fill="none" stroke={RED} strokeWidth={1} strokeLinecap="round" />
      <path d="M31 74 H69 L65 94 H35Z" fill="#b0803a" />
      <path d="M32 80 H68 M33.5 86 H66.5 M40 74 L39 94 M50 74 V94 M60 74 L61 94" stroke="#7e5824" strokeWidth={1.2} />
      <rect x={29} y={72} width={42} height={4} rx={2} fill="#8e6428" />
    </>
  ) },
  // 间谍
  { id: 'keyhole', sky: 'dusk', draw: (p) => (
    <>
      <rect x={16} y={6} width={68} height={100} rx={4} fill={WOOD} />
      <path d="M33 6 V100 M50 6 V100 M67 6 V100" stroke="#5e3818" strokeWidth={1.4} />
      <circle cx={50} cy={50} r={26} fill={p.glow} opacity={0.12} />
      <rect x={36} y={30} width={28} height={44} rx={14} fill={GOLD} />
      <circle cx={50} cy={46} r={8.5} fill="#120c08" />
      <path d="M45.5 50 H54.5 L57 66 H43Z" fill="#120c08" />
      <ellipse cx={50} cy={46} rx={6.6} ry={4} fill="#f4f1ea" />
      <circle cx={50} cy={46} r={3} fill="#5a8ac8" />
      <circle cx={50} cy={46} r={1.4} fill="#120c08" />
      <circle cx={51} cy={45} r={0.6} fill="#fff" />
    </>
  ) },
  // 女巫
  { id: 'cauldron', sky: 'aurora', draw: (p) => (
    <>
      <Stars list={[[14, 18, 1], [86, 16, 1.1], [80, 36, 0.8], [20, 36, 0.8]]} />
      <circle cx={50} cy={50} r={28} fill="#7be07a" opacity={0.12} />
      <rect x={0} y={90} width={100} height={10} fill={p.sil} />
      <path d="M34 92 Q36 82 42 80 Q42 86 46 86 Q46 78 52 76 Q54 84 58 84 Q60 80 64 80 Q66 86 66 92Z" fill="#e8772a" />
      <path d="M33 80 L30 90 M67 80 L70 90" stroke="#1a1a1f" strokeWidth={3} strokeLinecap="round" />
      <path d="M27 52 H73 Q77 80 50 82 Q23 80 27 52Z" fill="#1d1d24" />
      <ellipse cx={50} cy={52} rx={25} ry={5.5} fill="#2c2c34" />
      <ellipse cx={50} cy={52} rx={21.5} ry={3.8} fill="#7be07a" />
      <circle cx={42} cy={47} r={3} fill="#7be07a" />
      <circle cx={56} cy={44} r={2.2} fill="#7be07a" />
      <circle cx={50} cy={36} r={1.6} fill="#7be07a" opacity={0.8} />
      <path d="M44 32 Q40 24 46 20 Q52 16 48 10" fill="none" stroke="#7be07a" strokeWidth={2} strokeLinecap="round" opacity={0.4} />
      <path d="M33 60 Q36 70 44 74" fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" opacity={0.18} />
    </>
  ) },
  // 灯神
  { id: 'oillamp', sky: 'deep', draw: (p) => (
    <>
      <Stars list={[[14, 18, 1], [30, 10, 0.8], [20, 40, 0.8], [40, 26, 0.7]]} />
      <path d="M83 55 Q93 44 82 36 Q70 28 79 18 Q84 12 78 6" fill="none" stroke="#c9b6ff" strokeWidth={6} strokeLinecap="round" opacity={0.45} />
      <path d="M68 18 L69.5 21.5 L73 23 L69.5 24.5 L68 28 L66.5 24.5 L63 23 L66.5 21.5Z M88 26 L89 28.5 L91.5 29.5 L89 30.5 L88 33 L87 30.5 L84.5 29.5 L87 28.5Z" fill={p.glow} />
      <rect x={0} y={84} width={100} height={16} fill={p.sil} />
      <ellipse cx={48} cy={81} rx={11} ry={3.4} fill={BRONZE} />
      <path d="M28 66 Q16 62 21 53 Q25 50 30 58" fill="none" stroke={GOLD} strokeWidth={3} />
      <path d="M26 70 Q28 58 48 58 Q64 58 69 63 L84 54 Q87 56 83 60 L72 72 Q64 78 48 78 Q32 78 26 70Z" fill={GOLD} />
      <path d="M40 58 Q48 45 56 58Z" fill="#c99838" />
      <circle cx={48} cy={48} r={2.2} fill={GOLD} />
      <path d="M33 66 Q40 62 50 62" fill="none" stroke="#fff3c4" strokeWidth={1.6} strokeLinecap="round" opacity={0.6} />
    </>
  ) },
  // 女裁缝
  { id: 'sewing', sky: 'rose', draw: (p) => (
    <>
      <Stars list={[[14, 16, 1], [86, 14, 1.1], [82, 44, 0.8], [16, 48, 0.8]]} />
      <rect x={0} y={84} width={100} height={16} fill={p.sil} />
      <path d="M57 50 Q74 64 81 34" fill="none" stroke={RED} strokeWidth={1.3} />
      <path d="M64 82 L84 26" stroke="#d8dde4" strokeWidth={2.4} strokeLinecap="round" />
      <ellipse cx={82} cy={32} rx={1} ry={2.4} fill={p.sil} transform="rotate(20 82 32)" />
      <rect x={34} y={36} width={22} height={38} fill={RED} />
      <path d="M34 42 H56 M34 48 H56 M34 54 H56 M34 60 H56 M34 66 H56" stroke="#8f1224" strokeWidth={1} />
      <path d="M38 38 V72" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" opacity={0.25} />
      <rect x={29} y={30} width={32} height={6} rx={2} fill={WOOD} />
      <rect x={29} y={74} width={32} height={6} rx={2} fill={WOOD} />
    </>
  ) },
  // 送葬者
  { id: 'shovel', sky: 'fog', draw: (p) => (
    <>
      <Moon p={p} x={24} y={24} r={10} />
      <rect x={0} y={88} width={100} height={12} fill={p.sil} />
      <g transform="rotate(14 51 60)">
        <path d="M51 18 V64" stroke={WOOD} strokeWidth={4} strokeLinecap="round" />
        <path d="M44 18 H58" stroke={WOOD} strokeWidth={4} strokeLinecap="round" />
        <path d="M44 62 H58 V72 Q51 81 44 72Z" fill="#9aa2ad" />
        <path d="M46.5 64 V71" stroke="#fff" strokeWidth={1.2} opacity={0.5} />
      </g>
      <path d="M10 92 Q50 64 90 92Z" fill="#5a3a22" />
      <path d="M30 84 Q36 80 42 82 M58 80 Q64 78 70 82" fill="none" stroke="#3e2614" strokeWidth={1.2} />
    </>
  ) },
  // 贞洁者
  { id: 'lily', sky: 'midnight', draw: () => (
    <>
      <Stars />
      <circle cx={50} cy={42} r={28} fill="#fff" opacity={0.08} />
      <path d="M50 48 Q46 74 52 100" fill="none" stroke="#3f6a3a" strokeWidth={3} />
      <ellipse cx={40} cy={78} rx={11} ry={3.4} fill="#4f7a43" transform="rotate(-38 40 78)" />
      <ellipse cx={60} cy={86} rx={11} ry={3.4} fill="#4f7a43" transform="rotate(32 60 86)" />
      {[0, 60, 120, 180, 240, 300].map((d) => <ellipse key={d} cx={50} cy={29} rx={5.2} ry={13} fill="#fbf8ef" transform={`rotate(${d} 50 42)`} />)}
      <path d="M50 42 L50 30 M50 42 L60 36 M50 42 L60 48 M50 42 L40 48 M50 42 L40 36" stroke="#c9a040" strokeWidth={1} />
      {[[50, 30], [60, 36], [60, 48], [40, 48], [40, 36]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx={1.6} ry={1} fill="#d9701a" />)}
      <circle cx={50} cy={42} r={2.6} fill="#e8d07a" />
    </>
  ) },
  // 水手
  { id: 'anchor', sky: 'deep', draw: (p) => (
    <>
      <path d="M30 0 L20 100 H34 L40 0Z M64 0 L62 100 H76 L72 0Z" fill={p.glow} opacity={0.06} />
      <path d="M0 100 V90 Q30 84 56 90 T100 88 V100Z" fill={p.sil} />
      <circle cx={78} cy={30} r={2.2} fill="none" stroke={p.moon} strokeWidth={1} opacity={0.6} />
      <circle cx={84} cy={20} r={1.5} fill="none" stroke={p.moon} strokeWidth={1} opacity={0.6} />
      <g fill="#b8c0cc" stroke="#b8c0cc">
        <circle cx={50} cy={20} r={5} fill="none" strokeWidth={3} />
        <rect x={47.5} y={25} width={5} height={52} stroke="none" />
        <rect x={35} y={31} width={30} height={5} rx={2} stroke="none" />
        <path d="M26 62 Q29 80 50 80 Q71 80 74 62" fill="none" strokeWidth={5} />
        <path d="M21 65 L25.5 55 L32 66Z M79 65 L74.5 55 L68 66Z" stroke="none" />
      </g>
      <path d="M50 15 Q38 22 46 32 Q56 40 46 48 Q38 56 50 62" fill="none" stroke="#c8a060" strokeWidth={2.4} strokeLinecap="round" />
    </>
  ) },
  // 筑梦师
  { id: 'dreamcatcher', sky: 'violet', draw: (p) => (
    <>
      <Stars list={[[14, 16, 1], [86, 14, 1.1], [84, 62, 0.8], [16, 62, 0.8]]} />
      <path d="M50 22 V8" stroke={WOOD} strokeWidth={1.4} />
      <path d={DREAM} fill="none" stroke={p.moon} strokeWidth={0.9} opacity={0.8} />
      <circle cx={50} cy={40} r={18} fill="none" stroke={WOOD} strokeWidth={3.2} />
      <circle cx={50} cy={40} r={2} fill={RED} />
      <path d="M38 53 V72 M50 58 V78 M62 53 V72" stroke={p.moon} strokeWidth={0.9} opacity={0.8} />
      <circle cx={38} cy={62} r={1.8} fill={RED} />
      <circle cx={50} cy={66} r={1.8} fill={GOLD} />
      <circle cx={62} cy={62} r={1.8} fill={RED} />
      {[[38, 80], [50, 86], [62, 80]].map(([x, y], i) => (
        <g key={i}>
          <ellipse cx={x} cy={y} rx={3.6} ry={9} fill="#ece2cf" />
          <path d={`M${x} ${y - 9} V${y + 9}`} stroke="#a89878" strokeWidth={0.8} />
        </g>
      ))}
    </>
  ) },
  // 理发师
  { id: 'barberpole', sky: 'dusk', draw: (p) => (
    <>
      <Moon p={p} x={80} y={20} r={8} />
      <rect x={0} y={0} width={24} height={100} fill={p.sil} />
      <path d="M24 40 H36 M24 62 H36" stroke={GOLD} strokeWidth={2.4} />
      <rect x={40} y={22} width={20} height={54} rx={3} fill="#f4f1ea" />
      {[32, 46, 60].map((y) => <path key={y} d={`M40 ${y} L60 ${y - 10} V${y - 5} L40 ${y + 5}Z`} fill={RED} />)}
      {[39, 53, 67].map((y) => <path key={y} d={`M40 ${y} L60 ${y - 10} V${y - 5} L40 ${y + 5}Z`} fill="#2e5a9a" />)}
      <path d="M43 26 V72" stroke="#fff" strokeWidth={2} strokeLinecap="round" opacity={0.4} />
      <path d="M38 23 Q50 11 62 23Z" fill={GOLD} />
      <circle cx={50} cy={11.5} r={2.6} fill={GOLD} />
      <rect x={37} y={75} width={26} height={6} rx={2} fill={GOLD} />
      <Lamp p={p} x={12} y={30} r={2} />
    </>
  ) },
  // 艺术家
  { id: 'palette', sky: 'rose', draw: () => (
    <>
      <Stars list={[[14, 16, 1], [86, 14, 1.1], [86, 40, 0.8], [12, 40, 0.8]]} />
      <path d="M22 52 Q22 28 50 28 Q80 28 80 52 Q80 72 61 72 Q54 72 54 65 Q54 58 47 58 Q41 58 39 67 Q35 74 29 70 Q22 64 22 52Z" fill="#d9b07a" />
      <circle cx={34} cy={44} r={5} fill={RED} />
      <circle cx={47} cy={36} r={5} fill={GOLD} />
      <circle cx={62} cy={37} r={5} fill="#3f6ab0" />
      <circle cx={71} cy={50} r={5} fill="#4f9a4a" />
      <circle cx={33} cy={58} r={4} fill="#f4f1ea" />
      <path d="M58 94 L82 58" stroke={WOOD} strokeWidth={3.4} strokeLinecap="round" />
      <path d="M80 61 L84.5 54.5" stroke="#c0c4cc" strokeWidth={4} />
      <path d="M83.5 55 Q88 48 90 46 Q88 52 85.5 57Z" fill={RED} />
    </>
  ) },
  // 杂耍艺人
  { id: 'juggling', sky: 'ember', draw: (p) => (
    <>
      <path d="M0 0 H20 Q12 40 22 100 H0Z M100 0 H80 Q88 40 78 100 H100Z" fill="#8a1a24" />
      <path d="M8 0 Q4 50 12 100 M92 0 Q96 50 88 100" stroke="#5e0f16" strokeWidth={1.4} fill="none" />
      <path d="M0 0 H100 V8 Q75 14 50 8 Q25 14 0 8Z" fill="#a8222e" />
      <path d="M32 72 Q50 4 68 72" fill="none" stroke={p.moon} strokeWidth={1.2} strokeDasharray="3 4" opacity={0.6} />
      {[[34, 56, RED], [50, 28, GOLD], [66, 56, '#3f6ab0']].map(([x, y, c]) => (
        <g key={String(c)}>
          <circle cx={Number(x)} cy={Number(y)} r={7.5} fill={String(c)} />
          <circle cx={Number(x) - 2.5} cy={Number(y) - 2.5} r={2.2} fill="#fff" opacity={0.45} />
        </g>
      ))}
      <ellipse cx={50} cy={92} rx={30} ry={5} fill={p.glow} opacity={0.18} />
    </>
  ) },
  // 数学家
  { id: 'abacus', sky: 'storm', draw: () => (
    <>
      <path d="M30 28 V72 M40 28 V72 M50 28 V72 M60 28 V72 M70 28 V72" stroke="#c9b48a" strokeWidth={1.4} />
      {[[30, 33], [40, 40], [50, 33], [60, 40], [70, 33]].map(([x, y]) => <ellipse key={`u${x}`} cx={x} cy={y} rx={4.6} ry={3} fill={RED} />)}
      {[[30, [50, 56]], [40, [50, 62, 68]], [50, [56, 62, 68]], [60, [50]], [70, [50, 56, 62]]].map(([x, ys]) => (ys as number[]).map((y) => <ellipse key={`${x}-${y}`} cx={x as number} cy={y} rx={4.6} ry={3} fill={GOLD} />))}
      <rect x={20} y={44} width={60} height={3.2} fill={WOOD} />
      <rect x={20} y={25} width={60} height={50} rx={3} fill="none" stroke={WOOD} strokeWidth={5} />
      <path d="M24 82 L28 75 M76 82 L72 75" stroke={WOOD} strokeWidth={4} strokeLinecap="round" />
    </>
  ) },
  // 替罪羊
  { id: 'goat', sky: 'dawn', draw: (p) => (
    <>
      <circle cx={30} cy={58} r={14} fill="#ffe08a" opacity={0.85} />
      <g fill={p.sil}>
        <path d="M0 100 V82 Q50 72 100 84 V100Z" />
        <ellipse cx={48} cy={64} rx={15} ry={8} />
        <rect x={36} y={66} width={3} height={14} />
        <rect x={41} y={67} width={3} height={13} />
        <rect x={53} y={67} width={3} height={13} />
        <rect x={58} y={66} width={3} height={14} />
        <path d="M56 61 L61 50 L67 53 L63 66Z" />
        <path d="M60 50 L66 43 L75 48 L73 53 L66 55Z" />
        <path d="M69 53 L70 62 L66 55Z" />
        <path d="M34 60 L30 55 L35 58Z" />
        <path d="M63 47 L58 47 L62 49Z" />
      </g>
      <path d="M65 44 Q62 34 55 37" fill="none" stroke={p.sil} strokeWidth={2.6} strokeLinecap="round" />
      <path d="M68 45 Q68 35 61 35" fill="none" stroke={p.sil} strokeWidth={2.2} strokeLinecap="round" />
    </>
  ) },
  // 傻瓜
  { id: 'jester', sky: 'blood', draw: (p) => (
    <>
      <Stars list={[[16, 16, 1], [84, 14, 1.1], [80, 80, 0.8], [20, 82, 0.8]]} />
      <circle cx={50} cy={56} r={30} fill={p.glow} opacity={0.1} />
      <path d="M29 64 Q19 46 11 40 Q30 40 43 60Z" fill={RED} />
      <path d="M71 64 Q81 46 89 40 Q70 40 57 60Z" fill={RED} />
      <path d="M41 63 Q45 36 50 21 Q55 36 59 63Z" fill="#5a3fb0" />
      <path d="M27 62 Q50 70 73 62 V71 Q50 79 27 71Z" fill={GOLD} />
      <path d="M33 66 V72 M41 68 V75 M50 69 V76 M59 68 V75 M67 66 V72" stroke="#b8862a" strokeWidth={1.2} />
      <circle cx={11} cy={40} r={4.2} fill={GOLD} />
      <circle cx={50} cy={20} r={4.2} fill={GOLD} />
      <circle cx={89} cy={40} r={4.2} fill={GOLD} />
    </>
  ) },
  // 祖母
  { id: 'yarn', sky: 'fog', draw: (p) => (
    <>
      <rect x={0} y={84} width={100} height={16} fill={WOOD} />
      <path d="M40 74 Q26 88 10 86" fill="none" stroke="#c8607a" strokeWidth={2} />
      <path d="M28 26 L70 84 M72 26 L30 84" stroke="#d8c49a" strokeWidth={2.6} strokeLinecap="round" />
      <circle cx={28} cy={26} r={3} fill={RED} />
      <circle cx={72} cy={26} r={3} fill={RED} />
      <circle cx={50} cy={60} r={19} fill="#c8607a" />
      <path d="M34 50 Q50 46 66 56 M32 60 Q50 54 68 64 M36 70 Q50 64 64 72 M44 42 Q36 58 42 78 M56 42 Q64 58 58 78" fill="none" stroke="#9a3d58" strokeWidth={1.6} />
      <path d="M38 50 Q42 45 48 44" fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" opacity={0.35} />
      <Lamp p={p} x={82} y={24} r={1.2} />
    </>
  ) },
  // 和平主义者
  { id: 'dove', sky: 'midnight', draw: (p) => (
    <>
      <Stars />
      <Moon p={p} x={24} y={76} r={9} />
      <path d="M44 48 Q36 22 18 18 Q26 34 32 52Z" fill="#dcd8cf" />
      <path d="M38 56 L22 64 L26 56 L22 49Z" fill="#f6f3ec" />
      <ellipse cx={50} cy={53} rx={17} ry={9} fill="#f6f3ec" transform="rotate(-15 50 53)" />
      <circle cx={65} cy={45} r={6.5} fill="#f6f3ec" />
      <path d="M71 43.5 L77 45.5 L71 47.5Z" fill="#e0902a" />
      <circle cx={66} cy={43.5} r={1} fill={p.sil} />
      <path d="M50 50 Q46 26 30 16 Q40 32 40 52Z" fill="#ffffff" />
      <path d="M75 46 Q82 52 88 50" fill="none" stroke="#4f7a43" strokeWidth={1.4} />
      <ellipse cx={81} cy={48} rx={3} ry={1.3} fill="#6a9a4a" transform="rotate(-20 81 48)" />
      <ellipse cx={85} cy={52} rx={3} ry={1.3} fill="#6a9a4a" transform="rotate(30 85 52)" />
      <ellipse cx={88} cy={48} rx={2.6} ry={1.2} fill="#6a9a4a" transform="rotate(-30 88 48)" />
    </>
  ) },
  // ——— 钟楼小镇和夜里 ———
  // ——— 小镇 ———
  { id: 'tower', hidden: true, sky: 'midnight', draw: (p) => (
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
  { id: 'church', hidden: true, sky: 'violet', draw: (p) => (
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
  { id: 'graveyard', hidden: true, sky: 'fog', draw: (p) => (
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
  { id: 'windmill', hidden: true, sky: 'dusk', draw: (p) => (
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
  { id: 'cat', hidden: true, sky: 'dawn', draw: (p) => (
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
  { id: 'owl', hidden: true, sky: 'violet', draw: (p) => (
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
  { id: 'bat', hidden: true, sky: 'blood', draw: (p) => (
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
  { id: 'moth', hidden: true, sky: 'dusk', draw: (p) => (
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
  { id: 'candle', hidden: true, sky: 'midnight', draw: (p) => (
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
  { id: 'lantern', hidden: true, sky: 'ember', draw: (p) => (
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
  { id: 'hourglass', hidden: true, sky: 'dawn', draw: (p) => (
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
  { id: 'bell', hidden: true, sky: 'storm', draw: (p) => (
    <>
      <path d="M15 46 Q10 56 15 66 M85 46 Q90 56 85 66 M22 50 Q19 56 22 62 M78 50 Q81 56 78 62" fill="none" stroke={p.moon} strokeWidth={2} strokeLinecap="round" opacity={0.6} />
      <rect x={45} y={13} width={10} height={9} rx={2.5} fill="#a8742c" />
      <path d="M50 19 Q34 21 33 44 Q32 62 24 70 H76 Q68 62 67 44 Q66 21 50 19Z" fill={BRONZE} />
      <path d="M41 30 Q38 44 38 60" fill="none" stroke="#f3d08a" strokeWidth={3} strokeLinecap="round" opacity={0.7} />
      <rect x={22} y={68} width={56} height={6} rx={3} fill="#a8742c" />
      <circle cx={50} cy={79} r={5} fill="#6b4a1c" />
    </>
  ) },
  { id: 'key', hidden: true, sky: 'violet', draw: () => (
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
  { id: 'quill', hidden: true, sky: 'dawn', draw: (p) => (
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
  { id: 'pumpkin', hidden: true, sky: 'ember', draw: (p) => (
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
  { id: 'mushrooms', hidden: true, sky: 'fog', draw: (p) => (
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
  { id: 'ghost', hidden: true, sky: 'blood', draw: (p) => (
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
  { id: 'crescent', hidden: true, sky: 'midnight', draw: (p) => (
    <>
      <Stars list={[...STARS, [74, 70, 1], [84, 58, 1.2], [62, 84, 0.8], [30, 80, 0.9], [88, 80, 0.7]]} />
      <Crescent p={p} x={46} y={50} r={28} />
    </>
  ) },
  { id: 'eclipse', hidden: true, sky: 'blood', draw: (p) => (
    <>
      <Stars list={[[16, 20, 1], [84, 18, 1.1], [80, 82, 0.9], [20, 80, 0.8]]} />
      <circle cx={50} cy={50} r={31} fill={p.glow} opacity={0.14} />
      <circle cx={50} cy={50} r={25} fill={p.glow} opacity={0.35} />
      <circle cx={50} cy={50} r={21.5} fill="none" stroke={p.glow} strokeWidth={1.6} />
      <circle cx={50} cy={50} r={20.5} fill={p.sil} />
    </>
  ) },
  { id: 'comet', hidden: true, sky: 'dusk', draw: (p) => (
    <>
      <Stars />
      <path d="M14 22 L52 44 M40 14 L70 32 M10 46 L32 58" stroke={p.moon} strokeWidth={2} strokeLinecap="round" opacity={0.55} />
      <circle cx={52} cy={44} r={2.8} fill={p.moon} />
      <circle cx={70} cy={32} r={2.2} fill={p.moon} />
      <circle cx={32} cy={58} r={1.8} fill={p.moon} />
      <path d="M0 100 V78 L18 64 L32 76 L50 58 L66 74 L80 62 L100 78 V100Z" fill={p.sil} />
    </>
  ) },
  { id: 'boat', hidden: true, sky: 'midnight', draw: (p) => (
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

/** 挑头像：第一个是“用名字第一个字”，后面是全部默认头像（不再给挑的不列，除非他现在用的就是） */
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
      {AVATARS.filter((a) => !a.hidden || a.id === value).map((a) => cell(a.id, <Avatar avatar={a.id} name={name} size={52} />))}
    </div>
  )
}
