// 经典风格的剧本图（照 botc-script-sheet 的 classic 风格）：1024×1384 的一页，米色纸面、两侧深色窄条和一道红线、
// 底部一块墨迹写“*代表非首个夜晚”，左边窄条是首个夜晚、右边是其他夜晚的唤醒顺序。
// 正文按类型分段、两栏排，字号整体按 --s 缩放到刚好放得下。画图时永远是这一套颜色，不跟深色模式
import { useLayoutEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { nightSteps, MAKER_TEAMS, type Draft, type DraftRole } from './draft'
import './sheetFonts'
import { useTrimmedLogo } from './trimLogo'

export const SHEET_W = 1024
export const SHEET_H = 1384

/** 配色：窄条、红线、标题的强调色 */
export const SHEET_THEMES: Record<string, { band: string; line: string; accent: string }> = {
  olive: { band: '#1f282d', line: '#ac3735', accent: '#8f9840' },
  crimson: { band: '#2a1c1e', line: '#a8302c', accent: '#b8332e' },
  navy: { band: '#18243a', line: '#3f6f9c', accent: '#2f5c93' },
  autumn: { band: '#2a2320', line: '#b0452c', accent: '#b06a2c' },
  forest: { band: '#18281f', line: '#5c7a3a', accent: '#4f7a3a' },
  plum: { band: '#261f2c', line: '#8c3a6a', accent: '#80608f' },
  ink: { band: '#1e1e20', line: '#7a2a28', accent: '#b23a32' },
}
/** 标题字体：跟着网页下载（sheetFonts.ts），iPhone 上没有宋体、楷体，只用系统的三种看不出区别 */
export const SHEET_FONTS: Record<string, string> = {
  serif: '"Noto Serif SC", "Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", serif',
  kai: '"LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", serif',
  sans: '"Noto Sans SC", "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif',
}

const PAPER = '#e8decd'
const GOOD = '#1f6f9c', EVIL = '#8c2a26', TEXT = '#26221f', KW_GOOD = '#1f5f8c', KW_EVIL = '#9c2f2a', GOLD = '#a8851f'
const SERIF = SHEET_FONTS.serif
/** 能力这些小字用系统字体（字多，下载网页字体太慢） */
const SANS = '"PingFang SC", "Noto Sans CJK SC", "Source Han Sans SC", "Microsoft YaHei", sans-serif'
const MAIN = { x: 72, y: 116, w: 880, h: 1180 }
const STRIP = { y: 236, w: 54, h: 1030 }

const KEYWORDS: [string[], string][] = [
  [['镇民', '外来者', '善良'].flatMap((b) => ['角色', '玩家', '阵营'].map((s) => b + s)).concat(['善良的', '善良', '镇民', '外来者', '存活', '不会死亡', '正确', '魔典', '复活']), KW_GOOD], // i18n-ignore 认中文能力里的词
  [['爪牙', '恶魔', '邪恶'].flatMap((b) => ['角色', '玩家', '阵营'].map((s) => b + s)).concat(['邪恶的', '邪恶', '恶魔', '爪牙', '死亡', '处决', '醉酒', '中毒', '起死回生', '落败', '错误信息', '错误']), KW_EVIL], // i18n-ignore 认中文能力里的词
  [['说书人', '失去能力', '审判日'], GOLD], // i18n-ignore 认中文能力里的词
  [['疯狂'], '#7b3fa0'], // i18n-ignore 认中文能力里的词
]

/** 底部的名词解释（博物馆的官方剧本都有）：能力里出现这些词才放。标题、认哪些词、解释、标题颜色 */
const GLOSSARY: [string, string[], string, string][] = [
  ['疯狂', ['疯狂'], '当你“疯狂”地证明某件事时，你要尽力让其他玩家相信它是真的。如果说书人认为你没有这么做，可能会受到惩罚。', '#7b3fa0'], // i18n-ignore 中文剧本图的固定说明
  ['复活 / 起死回生', ['起死回生', '复活'], '已死亡的玩家再次变为存活玩家。他视为重新进场，会重新获得能力。', GOOD], // i18n-ignore 中文剧本图的固定说明
  ['可能', ['可能'], '某件事“可能”发生，代表由说书人来决定它是否发生。', EVIL], // i18n-ignore 中文剧本图的固定说明
  ['中毒 / 醉酒', ['中毒', '醉酒'], '中毒或醉酒的玩家会失去能力，但他自己不会得知，说书人会让他以为能力仍在生效。他因能力得到的信息可能是错误信息。', EVIL], // i18n-ignore 中文剧本图的固定说明
]
/** 放哪几条：疯狂、复活、可能里最靠前的一条，再加中毒/醉酒，最多两条 */
function glossaryOf(roles: DraftRole[]) {
  const text = roles.map((r) => r.ability).join(' ')
  const terms = GLOSSARY.filter(([, words]) => words.some((w) => text.includes(w)))
  if (!terms.length) return []
  const poison = GLOSSARY[3]
  return terms[0] === poison ? [poison] : [terms[0], ...(terms.includes(poison) ? [poison] : [])]
}

const kindOf = (team: string) => (team === 'townsfolk' || team === 'outsider' ? 'good' : team === 'minion' || team === 'demon' ? 'evil' : team)
const nameColor = (team: string) => ({ good: GOOD, evil: EVIL, traveler: '#6b4a8f', fabled: GOLD, loric: '#2f7d4f' } as Record<string, string>)[kindOf(team)] ?? TEXT
const sectionTitle = (team: string) => ({
  townsfolk: t('善良阵营·镇民'), outsider: t('善良阵营·外来者'), minion: t('邪恶阵营·爪牙'), demon: t('邪恶阵营·恶魔'),
  traveler: t('旅行者'), fabled: t('传奇角色·说书人'), loric: t('奇遇角色'),
} as Record<string, string>)[team] ?? team

/** 能力文字上色：关键词、剧本里的角色名；括号里的斜体，方括号加灰底 */
function Colored({ text, roles }: { text: string; roles: DraftRole[] }) {
  const color = new Map<string, string>()
  for (const [words, c] of KEYWORDS) for (const w of words) color.set(w, c)
  for (const r of roles) {
    const n = r.name.trim()
    const k = kindOf(r.team)
    if (n.length >= 2 && (k === 'good' || k === 'evil') && !color.has(n)) color.set(n, k === 'good' ? KW_GOOD : KW_EVIL)
  }
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const words = [...color.keys()].sort((a, b) => b.length - a.length).map(esc)
  const rx = new RegExp(`（[^（）]*）|\\([^()]*\\)|\\[[^\\[\\]]*\\]${words.length ? `|${words.join('|')}` : ''}`, 'g')
  const out: React.ReactNode[] = []
  let pos = 0
  for (const m of text.matchAll(rx)) {
    const s = m[0], at = m.index ?? 0
    if (at > pos) out.push(text.slice(pos, at))
    if (s.startsWith('[')) out.push(<span key={at} style={{ background: 'rgba(110,102,90,.22)', borderRadius: 2, padding: '0 .15em', whiteSpace: s.length <= 12 ? 'nowrap' : undefined }}>{s}</span>)
    else if (s.startsWith('（') || s.startsWith('(')) out.push(<i key={at}>{s}</i>)
    else out.push(<b key={at} style={{ color: color.get(s), fontWeight: 700 }}>{s}</b>)
    pos = at + s.length
  }
  if (pos < text.length) out.push(text.slice(pos))
  return <>{out}</>
}

function Icon({ role, src, size, gray = false }: { role: DraftRole; src: string; size: string; gray?: boolean }) {
  if (src) return <img src={src} alt="" style={{ width: size, height: size, flex: 'none', objectFit: 'contain', filter: gray ? 'grayscale(1)' : undefined, opacity: gray ? 0.85 : 1 }} />
  return (
    <span style={{ width: size, height: size, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', border: '1.5px dashed #9a8f7c', color: '#9a8f7c', fontFamily: SERIF, fontWeight: 700, fontSize: `calc(${size} * .4)` }}>
      {[...role.name.trim()][0] ?? '?'}
    </span>
  )
}

const MOON = (
  <svg viewBox="0 0 48 48" width="100%" height="100%"><circle cx="24" cy="24" r="21" fill="#131c3a" stroke="#d9b65e" strokeWidth="2.5" />
    <path d="M30 12 A13 13 0 1 0 36 30 A10.5 10.5 0 1 1 30 12 Z" fill="#f4e3a6" /><circle cx="33" cy="15" r="1.3" fill="#f4e3a6" /></svg>
)
const SUN = (
  <svg viewBox="0 0 48 48" width="100%" height="100%"><circle cx="24" cy="24" r="21" fill="#3a2408" stroke="#d9b65e" strokeWidth="2.5" />
    <g stroke="#f6c54a" strokeWidth="2.6" strokeLinecap="round">{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <path key={a} d="M24 24 m0 -17 v5" transform={`rotate(${a} 24 24)`} />)}</g>
    <circle cx="24" cy="24" r="8" fill="#f6c54a" /></svg>
)

/** 一侧的夜晚条：两列竖排的标题，下面一个个图标（月亮开头、太阳结尾），图标多了就缩小 */
function Strip({ x, label, items }: { x: number; label: [string, string]; items: React.ReactNode[] }) {
  const n = items.length
  const size = Math.max(16, Math.min(44, Math.floor((STRIP.h - 60) / Math.max(1, n)) - 7))
  return (
    <div style={{ position: 'absolute', left: x, top: STRIP.y, width: STRIP.w, height: STRIP.h, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      {label.some((l) => [...l].length > 2) ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', fontFamily: SANS, fontWeight: 900, fontSize: 12, lineHeight: 1.15, color: '#fff', paddingBottom: 10, whiteSpace: 'nowrap' }}>
          <span>{label[0]}</span><span>{label[1]}</span>
        </div>
      ) : (
        // 两列竖排，两列挨着：左“首个”右“夜晚”
        <div style={{ display: 'flex', gap: 3, fontFamily: SANS, fontWeight: 900, fontSize: 17, lineHeight: 1.1, color: '#fff', paddingBottom: 10 }}>
          {label.map((l, i) => <span key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>{[...l].map((ch, j) => <span key={j}>{ch}</span>)}</span>)}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: Math.min(7, size / 4) }}>
        {items.map((it, i) => <div key={i} style={{ width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.6))' }}>{it}</div>)}
      </div>
    </div>
  )
}

/** 爪牙、恶魔信息的小圆牌 */
const Token = ({ ch }: { ch: string }) => (
  <span style={{ width: '90%', height: '90%', borderRadius: '50%', border: '1.6px solid rgba(255,255,255,.85)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: SERIF, fontWeight: 700, fontSize: '0.95em' }}>{ch}</span>
)

/** 窄条顶上的标题分两半：中文“首个夜晚”是“首个”“夜晚”两列竖排，英文按空格分成两行 */
const twoParts = (s: string): [string, string] => {
  const i = s.indexOf(' ')
  if (i > 0) return [s.slice(0, i), s.slice(i + 1)]
  const c = [...s], half = Math.ceil(c.length / 2)
  return [c.slice(0, half).join(''), c.slice(half).join('')]
}

export function ClassicSheet({ draft, icons }: {
  draft: Draft
  /** 角色图标网址 → 画图用的地址（存图时换成下载好的 data URL）；没有的用原网址 */
  icons?: Record<string, string | null>
}) {
  const theme = SHEET_THEMES[draft.sheet.theme] ?? SHEET_THEMES.olive
  const titleFont = SHEET_FONTS[draft.sheet.font] ?? SERIF
  const [badLogo, setBadLogo] = useState('')
  const src = (url: string) => (url ? (icons ? icons[url] ?? (url.startsWith('data:') ? url : '') : url) : '')
  const logo = useTrimmedLogo(src(draft.logo))
  const main = useRef<HTMLDivElement>(null)
  const fit = useRef<HTMLDivElement>(null)
  const roles = draft.roles.filter((r) => r.name.trim())
  // 缩放到刚好放得下；还有余高的话平均加到各段之间
  useLayoutEffect(() => {
    const m = main.current, f = fit.current
    if (!m || !f) return
    const secs = [...f.querySelectorAll<HTMLElement>('[data-sec]')]
    secs.forEach((el) => { el.style.marginBottom = '' })
    const gloss = f.querySelector<HTMLElement>('[data-gloss]')
    if (gloss) gloss.style.display = ''
    // 底部留出墨迹的位置：墨迹的顶伸进正文区 8 像素，再空一点，最后一个框才不会被裁掉、贴着墨迹
    const room = () => m.clientHeight - 24
    let s = 1.1
    const set = (v: number) => m.style.setProperty('--s', v.toFixed(3))
    const shrink = () => { s = 1.1; set(s); while (f.scrollHeight > room() && s > 0.5) { s -= 0.005; set(s) } }
    shrink()
    // 名词解释框挤得正文要缩小时，不要它
    if (gloss && s < 0.99) { gloss.style.display = 'none'; shrink() }
    // 还有余高：平均加在各段之间，不让下面空一大截（每处最多加 70）
    const shown = secs.filter((el) => el.style.display !== 'none')
    const spare = room() - f.scrollHeight
    if (spare > 0 && shown.length > 1) shown.slice(0, -1).forEach((el) => { el.style.marginBottom = `${5 * s + Math.min(spare / (shown.length - 1), 70 * s)}px` })
  })

  const v = (px: number) => `calc(${px}px * var(--s))`
  const first = nightSteps(roles, true), other = nightSteps(roles, false)
  const stripItems = (steps: ReturnType<typeof nightSteps>) => [
    MOON,
    ...steps.map((st) => (st.kind === 'role' ? <Icon key={st.role.key} role={st.role} src={src(st.role.image)} size="100%" /> : <Token key={st.kind} ch={st.kind === 'minion' ? t('爪') : t('魔')} />)),
    SUN,
  ]
  const byName = new Map(roles.map((r) => [r.name.trim(), r]))
  const gloss = glossaryOf(roles)
  const players = (draft.sheet.players ?? '7-15').trim()
  const fx = 512, fy = 1350, H = SHEET_H, bw = 58
  // 有 logo 时标题区加高（横着的 logo 在 94 高里太小），下面的正文整体往下挪，多出来的由自动缩放消化
  const hasLogo = !!logo && logo !== badLogo
  const head = hasLogo ? 136 : 94, drop = head - 94

  return (
    <div style={{ position: 'relative', width: SHEET_W, height: SHEET_H, overflow: 'hidden', background: PAPER, color: TEXT, fontFamily: SANS, WebkitFontSmoothing: 'antialiased' }}>
      <svg viewBox={`0 0 ${SHEET_W} ${SHEET_H}`} width={SHEET_W} height={SHEET_H} style={{ position: 'absolute', left: 0, top: 0 }}>
        <path d={edge(0, bw, H, 11)} fill={theme.band} />
        <path d={edge(SHEET_W, SHEET_W - bw, H, 29)} fill={theme.band} />
        <path d={`M${fx - 118} ${H + 14} C${fx - 126} ${fy - 6} ${fx - 92} ${fy - 44} ${fx - 40} ${fy - 46} C${fx - 10} ${fy - 62} ${fx + 22} ${fy - 40} ${fx + 52} ${fy - 44} C${fx + 100} ${fy - 40} ${fx + 128} ${fy - 4} ${fx + 118} ${H + 14} Z`} fill={theme.band} />
        <rect x={bw + 1.5} y={0} width={5} height={H} fill={theme.line} />
        <rect x={SHEET_W - bw - 6.5} y={0} width={5} height={H} fill={theme.line} />
      </svg>

      {/* 标题：有 logo 用 logo（取不到就换回文字），没有写剧本名，第一个字用强调色 */}
      <div style={{ position: 'absolute', left: 200, top: 8, width: 624, height: head, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {/* 小图也放大到填满（剧本库里有的 logo 原图只有一两百像素宽） */}
        {hasLogo ? <img src={logo} alt="" referrerPolicy="no-referrer" onError={() => setBadLogo(logo)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : (
          <span style={{ fontFamily: titleFont, fontWeight: 900, fontSize: titleSize(draft.name), letterSpacing: '.04em', color: theme.band, whiteSpace: 'nowrap', textShadow: '0 2px 0 rgba(255,255,255,.35)' }}>
            {[...(draft.name.trim() || t('未命名剧本'))].map((c, i) => <span key={i} style={{ color: i === 0 ? theme.accent : undefined }}>{c}</span>)}
          </span>
        )}
      </div>
      {/* 剧本作者写在标题右下 */}
      {draft.author.trim() ? <div style={{ position: 'absolute', left: 690, top: 106 + drop, transform: 'translate(-50%, -50%)', whiteSpace: 'nowrap', fontFamily: SANS, fontWeight: 500, fontSize: 13, letterSpacing: '.06em', color: '#2a2522' }}>{t('剧本作者：{name}', { name: draft.author.trim() })}</div> : null}

      <div ref={main} style={{ position: 'absolute', left: MAIN.x, top: MAIN.y + drop, width: MAIN.w, height: MAIN.h - drop, overflow: 'hidden', ['--s' as string]: 1 }}>
        <div ref={fit}>
          {MAKER_TEAMS.filter((team) => roles.some((r) => r.team === team)).map((team, index) => {
            const list = roles.filter((r) => r.team === team)
            const kind = kindOf(team)
            return (
              <div key={team} data-sec style={{ marginBottom: v(5) }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: v(7), margin: `${v(3)} 0 ${v(5)}`, fontFamily: SERIF, fontWeight: 900, fontSize: v(21), letterSpacing: '.06em', lineHeight: 1.15, color: kind === 'good' ? GOOD : kind === 'evil' ? EVIL : nameColor(team) }}>
                  {sectionTitle(team)}
                  <i style={{ flex: 1, height: 0, borderTop: `${v(1.2)} solid #3a3632`, opacity: 0.5, marginLeft: v(4) }} />
                  {index === 0 && players ? <em style={{ fontStyle: 'normal', fontFamily: SANS, fontWeight: 700, fontSize: v(15), color: TEXT, letterSpacing: '.08em', marginLeft: v(6) }}>{t('支持{n}人', { n: players })}</em> : null}
                </div>
                <div style={{ columnCount: list.length === 1 ? 1 : 2, columnGap: v(26), width: list.length === 1 ? '72%' : undefined, margin: list.length === 1 ? '0 auto' : undefined }}>
                  {list.map((r) => {
                    const jinxes = draft.jinxes.filter((j) => j.a === r.name.trim() && byName.has(j.b) && j.text.trim())
                    return (
                      <div key={r.key} style={{ display: 'flex', gap: v(9), breakInside: 'avoid', padding: `${v(2.5)} ${v(5)} ${v(4.5)} ${v(8)}` }}>
                        <Icon role={r} src={src(r.image)} size={v(54)} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontFamily: SERIF, fontWeight: 900, fontSize: v(18.5), letterSpacing: '.03em', lineHeight: 1.2, color: nameColor(r.team) }}>{r.name.trim()}</div>
                          <div style={{ fontWeight: 500, fontSize: v(13.5), lineHeight: 1.22, letterSpacing: '.04em', marginTop: v(1.5), textAlign: 'justify', wordBreak: 'break-all' }}><Colored text={r.ability.trim()} roles={roles} /></div>
                          {jinxes.map((j) => (
                            <div key={j.b} style={{ display: 'flex', alignItems: 'center', gap: v(7), marginTop: v(4), padding: `${v(3.5)} ${v(10)}`, background: 'rgba(110,102,90,.26)', borderRadius: v(7), fontSize: v(10), lineHeight: 1.35, fontWeight: 700, fontStyle: 'italic', color: '#2f2a25' }}>
                              <Icon role={byName.get(j.b)!} src={src(byName.get(j.b)!.image)} size={v(21)} gray />
                              <span>{t('（相克规则：{text}）', { text: j.text.trim() })}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
          {draft.rules.some((r) => r.text.trim()) ? (
            <div data-sec style={{ margin: `${v(8)} ${v(60)} 0`, padding: `${v(8)} ${v(16)}`, border: `${v(2)} solid #6d665c`, borderRadius: v(10), background: 'rgba(120,112,100,.30)' }}>
              <div style={{ fontFamily: SERIF, fontWeight: 900, fontSize: v(15), textAlign: 'center', letterSpacing: '.2em', margin: `${v(3)} 0 ${v(2)}` }}>{t('特殊规则')}</div>
              {draft.rules.filter((r) => r.text.trim()).map((r, i) => (
                <p key={i} style={{ margin: `0 0 ${v(3)}`, fontSize: v(12.2), lineHeight: 1.45 }}>
                  {r.name.trim() ? <b style={{ color: EVIL, fontFamily: SERIF, fontWeight: 900 }}>{r.name.trim()}：</b> : null}{r.text.trim()}
                </p>
              ))}
            </div>
          ) : null}
          {gloss.length ? (
            <div data-sec data-gloss style={{ margin: `${v(10)} ${v(70)} 0`, padding: `${v(6)} ${v(16)} ${v(7)}`, border: `${v(2)} solid #6d665c`, borderRadius: v(10), background: 'rgba(120,112,100,.30)' }}>
              {gloss.map(([title, , text, color]) => (
                <div key={title}>
                  <div style={{ margin: `${v(2)} 0 0`, fontFamily: SERIF, fontWeight: 900, fontSize: v(15), lineHeight: 1.2, color }}>{title}</div>
                  <p style={{ margin: `0 0 ${v(2)}`, fontWeight: 500, fontSize: v(11.4), lineHeight: 1.3, letterSpacing: '.04em' }}><Colored text={text} roles={[]} /></p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <Strip x={3} label={twoParts(t('首个夜晚'))} items={stripItems(first)} />
      <Strip x={SHEET_W - 3 - STRIP.w} label={twoParts(t('其他夜晚'))} items={stripItems(other)} />

      <div style={{ position: 'absolute', left: fx, top: fy, transform: 'translate(-50%, -50%)', textAlign: 'center', whiteSpace: 'nowrap', fontFamily: SANS, fontWeight: 900, fontSize: 16, lineHeight: 1.25, color: '#fff' }}>
        <div>{t('*代表')}</div><div>{t('非首个夜晚')}</div>
      </div>
    </div>
  )
}

/** 剧本名越长字越小 */
const titleSize = (name: string) => { const n = [...(name.trim() || t('未命名剧本'))].length; return Math.max(40, Math.min(76, Math.floor(560 / Math.max(1, n)))) }

/** 窄条的边：有一点手绘的起伏（固定的随机数，每次画都一样） */
function edge(outer: number, inner: number, h: number, seed: number): string {
  let x = seed
  const rand = () => { x = (x * 9301 + 49297) % 233280; return x / 233280 }
  const pts: string[] = []
  for (let y = -14; y < h + 14; y += 46) pts.push(`${(inner + (rand() - 0.5) * 3.2).toFixed(1)} ${y}`)
  // 最后一点要到底边以下，不然底角斜着收过去，露出一块纸色的三角
  pts.push(`${(inner + (rand() - 0.5) * 3.2).toFixed(1)} ${h + 14}`)
  return `M${outer} -14 L${pts.join(' L')} L${outer} ${h + 14} Z`
}
