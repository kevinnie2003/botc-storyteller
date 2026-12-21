// 规则教程里能动手点的小例子：翻牌、人数配置、第一夜的唤醒顺序、算票、死人票、中毒、最后三人、小测验。
// 例子里的角色都是《暗流涌动》的（roles.ts），读不到图标时只写名字
import { useState } from 'react'
import { t } from '../i18n'
import { defaultSetup } from '../game/defaultSetup'
import { teamInk } from '../game/teams'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import type { LearnRole, RoleMap } from './roles'

const tint = (ink: string, p = 14) => `color-mix(in srgb, ${ink} ${p}%, var(--paper))`
const muted: React.CSSProperties = { color: 'var(--muted)' }

/** 例子外面那块：浅一点的底，和正文分开 */
export function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ background: 'var(--paper)', borderRadius: 18, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...rounded(13.5, 800), ...muted, display: 'flex', alignItems: 'center', gap: 6 }}><SFIcon name="sparkles" size={15} />{title}</div>
      {children}
    </div>
  )
}

export function Button({ children, onClick, main = false, on = false, style }: { children: React.ReactNode; onClick: () => void; main?: boolean; on?: boolean; style?: React.CSSProperties }) {
  const lit = main || on
  return (
    <button onClick={onClick} style={{
      ...rounded(15, 800), minHeight: 40, padding: '0 15px', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
      background: lit ? 'var(--accent)' : 'var(--panel2)', color: lit ? 'var(--accentInk)' : 'var(--ink)', ...style,
    }}>{children}</button>
  )
}

function abilityOf(r: LearnRole) {
  showAlert({ title: r.name, message: r.ability, buttons: [{ label: t('好') }] })
}

/** 一个角色：图标和名字，名字用角色类型的颜色；点了看能力 */
export function RoleChip({ id, roles, size = 30 }: { id: string; roles: RoleMap; size?: number }) {
  const r = roles[id]
  if (!r) return null
  return (
    <button onClick={() => abilityOf(r)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px 3px 4px', borderRadius: 999, background: tint(teamInk(r.team), 10), color: teamInk(r.team), ...rounded(14, 800) }}>
      <CachedImage url={r.image} size={size} />{r.name}
    </button>
  )
}

/** 围成一圈的座位，从正上方开始顺时针排 */
interface RingSeat { label: string; ink?: string; fill?: boolean; dead?: boolean; image?: string; note?: string; onClick?: () => void; dim?: boolean }
export function Ring({ seats, size = 260, center }: { seats: RingSeat[]; size?: number; center?: React.ReactNode }) {
  const n = seats.length, r = size / 2 - 28, d = Math.min(52, Math.max(40, (2 * Math.PI * r) / n - 8))
  return (
    <div style={{ position: 'relative', width: size, height: size, margin: '0 auto', flexShrink: 0 }}>
      {center ? <div style={{ position: 'absolute', inset: d, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>{center}</div> : null}
      {seats.map((s, i) => {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2
        const ink = s.ink ?? 'var(--muted)'
        const Tag = s.onClick ? 'button' : 'div'
        return (
          <Tag key={i} onClick={s.onClick} style={{
            position: 'absolute', left: size / 2 + Math.cos(a) * r - d / 2, top: size / 2 + Math.sin(a) * r - d / 2, width: d, height: d, borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'background .25s, border-color .25s, opacity .25s',
            background: s.dead ? 'var(--panel2)' : s.fill ? tint(ink, 22) : 'var(--paper)', border: `2px ${s.dead ? 'dashed' : 'solid'} ${s.dead ? 'var(--line)' : ink}`,
            opacity: s.dim ? 0.4 : 1, color: 'var(--ink)', padding: 0,
          }}>
            {s.image ? <CachedImage url={s.image} size={d - 10} style={s.dead ? { filter: 'grayscale(1)', opacity: 0.55 } : undefined} /> : <span style={rounded(15, 900)}>{s.label}</span>}
            {s.image ? <span style={{ position: 'absolute', top: -4, left: -4, ...rounded(11, 900), background: 'var(--ink)', color: 'var(--paper)', borderRadius: 999, minWidth: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{s.label}</span> : null}
            {s.note ? <span style={{ position: 'absolute', bottom: -9, left: '50%', transform: 'translateX(-50%)', ...rounded(10.5, 900), whiteSpace: 'nowrap', padding: '1px 6px', borderRadius: 999, background: 'var(--ink)', color: 'var(--paper)' }}>{s.note}</span> : null}
          </Tag>
        )
      })}
    </div>
  )
}

// ——— 1 这是什么游戏：翻开 8 个人的牌 ———
const EIGHT = ['washerwoman', 'empath', 'imp', 'chef', 'fortuneteller', 'poisoner', 'butler', 'monk']
export function RevealDemo({ roles }: { roles: RoleMap }) {
  const [open, setOpen] = useState(false)
  const seats = EIGHT.map((id, i) => {
    const r = roles[id]
    return open && r ? { label: String(i + 1), image: r.image, ink: teamInk(r.team), fill: true, onClick: () => abilityOf(r) } : { label: String(i + 1), ink: 'var(--line)' }
  })
  const center = open
    ? <div style={{ ...rounded(13, 700), lineHeight: 1.5 }}><span style={{ color: 'var(--inkTownsfolk)' }}>{t('6 个善良')}</span><br /><span style={{ color: 'var(--inkDemon)' }}>{t('2 个邪恶')}</span></div>
    : <div style={{ ...rounded(13, 700), ...muted, lineHeight: 1.5 }}>{t('谁是恶魔？')}</div>
  return (
    <Box title={t('试一试')}>
      <Ring seats={seats} center={center} />
      <Button main={!open} onClick={() => setOpen(!open)}>{open ? t('盖上') : t('翻开所有人的牌')}</Button>
      {open ? <div style={{ ...rounded(13.5, 600), ...muted, lineHeight: 1.5 }}>{t('3 号是恶魔，6 号是爪牙。游戏里你只看得到自己的牌，点图标看能力。')}</div> : null}
    </Box>
  )
}

// ——— 2 角色和阵营：几个人几个什么 ———
export function SetupDemo() {
  const [n, setN] = useState(8)
  const counts = defaultSetup(n) ?? [0, 0, 0, 0]
  const teams: [string, string][] = [['townsfolk', t('镇民')], ['outsider', t('外来者')], ['minion', t('爪牙')], ['demon', t('恶魔')]]
  return (
    <Box title={t('拖一拖')}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={rounded(28, 900)}>{t('{n} 人', { n })}</span>
        <span style={{ ...rounded(13.5, 600), ...muted }}>{t('不算说书人')}</span>
      </div>
      <input type="range" min={5} max={15} value={n} onChange={(e) => setN(Number(e.target.value))} aria-label={t('人数')} style={{ width: '100%', accentColor: 'var(--ink)' }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
        {teams.map(([team, name], i) => (
          <div key={team} style={{ background: tint(teamInk(team)), borderTop: `3px solid ${teamInk(team)}`, borderRadius: 12, padding: '8px 4px', textAlign: 'center' }}>
            <div style={{ ...rounded(24, 900), color: teamInk(team) }}>{counts[i]}</div>
            <div style={{ ...rounded(12.5, 800), color: teamInk(team) }}>{name}</div>
          </div>
        ))}
      </div>
      <div style={{ ...rounded(13.5, 600), ...muted, lineHeight: 1.5 }}>{t('恶魔永远只有一个。有的角色会改变这个数，比如男爵在场时多两个外来者，镇民少两个。')}</div>
    </Box>
  )
}

// ——— 3 夜晚：第一夜一个一个唤醒 ———
export function NightDemo({ roles }: { roles: RoleMap }) {
  const steps: { id: string; who: string; text: string }[] = [
    { id: 'poisoner', who: '6', text: t('爪牙睁眼，说书人指给他看：3 号是恶魔。') },
    { id: 'imp', who: '3', text: t('恶魔睁眼，说书人指给他看：6 号是爪牙。再给他看 3 个不在场的善良角色，白天可以假装是其中一个。') },
    { id: 'poisoner', who: '6', text: t('投毒者指了 5 号：5 号今晚和明天白天中毒，能力不起作用，他自己不知道。') },
    { id: 'washerwoman', who: '1', text: t('洗衣妇看到：2 号和 4 号，其中一人是共情者。') },
    { id: 'chef', who: '4', text: t('厨师看到：0。没有邪恶玩家挨着坐（3 号和 6 号离得远）。') },
    { id: 'empath', who: '2', text: t('共情者看到：1。左右两个邻座里有 1 个邪恶。') },
    { id: 'fortuneteller', who: '5', text: t('占卜师指了 3 号和 7 号，看到：没有恶魔。他中毒了，所以这条信息是假的。') },
    { id: 'butler', who: '7', text: t('管家指了 1 号当主人：明天 1 号投票时，他才能投票。') },
  ]
  const [i, setI] = useState(0)
  const s = steps[i], r = roles[s.id]
  const title = i === 0 ? t('爪牙信息') : i === 1 ? t('恶魔信息') : r?.name ?? ''
  return (
    <Box title={t('点“下一个”')}>
      <div style={{ display: 'flex', gap: 4 }}>
        {steps.map((_, k) => <span key={k} style={{ flex: 1, height: 4, borderRadius: 2, background: k <= i ? 'var(--ink)' : 'var(--line)' }} />)}
      </div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minHeight: 112 }}>
        <div style={{ width: 58, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
          {r ? <CachedImage url={r.image} size={54} /> : <SFIcon name="moon.fill" size={40} />}
          <span style={{ ...rounded(12, 800), ...muted }}>{t('{n}号', { n: s.who })}</span>
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ ...rounded(17, 900), color: r ? teamInk(i < 2 ? (i === 1 ? 'demon' : 'minion') : r.team) : undefined }}>{title}</span>
          <span style={{ ...rounded(14.5, 600), lineHeight: 1.55 }}>{s.text}</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button onClick={() => setI(Math.max(0, i - 1))} style={{ flex: 1 }}>{t('上一个')}</Button>
        {i < steps.length - 1
          ? <Button main onClick={() => setI(i + 1)} style={{ flex: 2 }}>{t('下一个')}</Button>
          : <Button main onClick={() => setI(0)} style={{ flex: 2 }}>{t('天亮了，再看一遍')}</Button>}
      </div>
    </Box>
  )
}

// ——— 5 提名和投票：自己数票 ———
// 8 个座位：6 号死了还有死人票，8 号死了、死人票用过了。3 号被提名，从 4 号开始顺时针数，最后数 3 号
const ALIVE = [true, true, true, true, true, false, true, false]
const GHOST = [false, false, false, false, false, true, false, false]
export function VoteDemo() {
  const [hands, setHands] = useState<boolean[]>(() => ALIVE.map(() => false))
  const [block, setBlock] = useState(false)
  const alive = ALIVE.filter(Boolean).length
  const need = Math.ceil(alive / 2)
  const votes = hands.filter(Boolean).length
  const onBlock = 4
  const order = [3, 4, 5, 6, 7, 0, 1, 2] // 从被提名者（3 号，下标 2）的下一位数起
  const canVote = (i: number) => ALIVE[i] || GHOST[i]
  const result = votes < need
    ? (block ? t('{v} 票不够 {need} 票，5 号还在台上。', { v: votes, need }) : t('{v} 票，不够 {need} 票，3 号没有上台。', { v: votes, need }))
    : block && votes === onBlock ? t('和台上的 5 号一样多（{v} 票），两个人都下台，今天没人被处决。', { v: votes })
      : block && votes < onBlock ? t('{v} 票够了 {need} 票，但比 5 号的 {b} 票少，5 号还在台上。', { v: votes, need, b: onBlock })
        : t('{v} 票，3 号上了处决台。没有人超过他的话，今天结束时他被处决。', { v: votes })
  return (
    <Box title={t('点座位举手')}>
      <div style={{ display: 'flex', gap: 6 }}>
        <Button on={!block} onClick={() => setBlock(false)} style={{ flex: 1, ...rounded(13.5, 800) }}>{t('今天第一次提名')}</Button>
        <Button on={block} onClick={() => setBlock(true)} style={{ flex: 1, ...rounded(13.5, 800) }}>{t('5 号已经 4 票在台上')}</Button>
      </div>
      <Ring seats={ALIVE.map((a, i) => ({
        label: String(i + 1), dead: !a && !hands[i], ink: i === 2 ? 'var(--inkDemon)' : hands[i] ? 'var(--ink)' : 'var(--line)', fill: hands[i],
        note: hands[i] ? (a ? t('举手') : t('用死人票')) : i === 2 ? t('被提名') : !a ? (GHOST[i] ? t('有死人票') : t('票已用过')) : undefined,
        onClick: canVote(i) ? () => setHands((h) => h.map((x, k) => (k === i ? !x : x))) : undefined,
      }))} center={<div><div style={rounded(30, 900)}>{votes}<span style={{ ...rounded(16, 800), ...muted }}> / {need}</span></div><div style={{ ...rounded(12, 700), ...muted }}>{t('{n} 人活着', { n: alive })}</div></div>} />
      <div style={{ ...rounded(14.5, 700), lineHeight: 1.55, minHeight: 44 }}>{result}</div>
      <div style={{ ...rounded(13, 600), ...muted, lineHeight: 1.5 }}>{t('数票的顺序：{list}。', { list: order.map((k) => t('{n}号', { n: k + 1 })).join(' → ') })}</div>
    </Box>
  )
}

// ——— 6 死了以后：死人票 ———
export function GhostDemo() {
  const [step, setStep] = useState(0) // 0 活着，1 死了有票，2 票用了
  const labels = [t('我死了'), t('用掉死人票'), t('重来')]
  const text = [
    t('你活着：能用能力、能提名，每次提名都能投票。'),
    t('你死了：不能再用能力、不能提名，但还能说话、讨论。你有一张死人票，整局只能用一次。'),
    t('死人票用掉了。这局你不能再投票，但还能说话，你的阵营赢了你也赢。'),
  ]
  return (
    <Box title={t('试一试')}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ position: 'relative', width: 76, height: 76, flexShrink: 0, borderRadius: '50%', border: `2px ${step ? 'dashed' : 'solid'} ${step ? 'var(--line)' : 'var(--inkTownsfolk)'}`, background: step ? 'var(--panel2)' : tint('var(--inkTownsfolk)', 22), display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all .25s' }}>
          <span style={{ ...rounded(26, 900), color: step ? 'var(--muted)' : 'var(--ink)' }}>{t('我')}</span>
          {step === 1 ? <span style={{ position: 'absolute', right: -6, bottom: -4, width: 28, height: 28, borderRadius: '50%', background: 'var(--ink)', color: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center', ...rounded(11, 900) }}>{t('票')}</span> : null}
        </div>
        <div style={{ ...rounded(14.5, 600), lineHeight: 1.55, flex: 1 }}>{text[step]}</div>
      </div>
      <Button main onClick={() => setStep((step + 1) % 3)}>{labels[step]}</Button>
    </Box>
  )
}

// ——— 7 信息可能是假的：中毒的占卜师 ———
export function PoisonDemo({ roles }: { roles: RoleMap }) {
  const [truth, setTruth] = useState(false)
  const ft = roles.fortuneteller, imp = roles.imp, ww = roles.washerwoman
  return (
    <Box title={t('试一试')}>
      <div style={{ background: 'var(--mainbg)', borderRadius: 14, padding: 12, display: 'flex', gap: 10, alignItems: 'center' }}>
        {ft ? <CachedImage url={ft.image} size={44} /> : null}
        <div style={{ ...rounded(14.5, 700), lineHeight: 1.5 }}>{t('你是占卜师。昨晚你选了 2 号和 6 号，说书人告诉你：')}<b>{t('没有恶魔')}</b></div>
      </div>
      {truth ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ ...rounded(13.5, 800), padding: '4px 10px', borderRadius: 999, background: tint('var(--inkMinion)'), color: 'var(--inkMinion)' }}>{t('你中毒了')}</span>
            {imp ? <span style={{ ...rounded(13.5, 800), padding: '4px 10px', borderRadius: 999, background: tint('var(--inkDemon)'), color: 'var(--inkDemon)', display: 'inline-flex', alignItems: 'center', gap: 4 }}><CachedImage url={imp.image} size={18} />{t('6 号其实是 {name}', { name: imp.name })}</span> : null}
          </div>
          <div style={{ ...rounded(14.5, 600), lineHeight: 1.55 }}>{t('投毒者昨晚毒了你，说书人就给了你假信息，你自己完全不知道。6 号白天说他是{role}，你没法从这条信息看出他在撒谎。', { role: ww?.name ?? t('洗衣妇') })}</div>
        </div>
      ) : null}
      <Button main={!truth} onClick={() => setTruth(!truth)}>{truth ? t('盖上') : t('看看真相')}</Button>
    </Box>
  )
}

// ——— 8 怎么赢：最后三个人 ———
/**
 * 最后三人：一局 7 人局的残局，所有人报过的身份和信息摆在一起，自己盘出恶魔。
 * 真相：1 洗衣妇、2 厨师、3 共情者、4 小恶魔（伪装成没人报的士兵）、5 红唇女郎（第一天被处决）、6 送葬者、7 占卜师。
 * 第1天处决 5，第2夜杀 1，第2天处决 2，第3夜杀 6（送葬者第2夜看到了 5，第3夜已经死了）
 * 关键：爪牙已经处决了，死了的人都是好人；没有投毒者、没有男爵（就没有酒鬼），好人的信息都是真的；厨师的 1 对邪恶只能是 4、5
 */
const final = (): { id: string; claim: string; alive: boolean; how?: string; says: string }[] => [
  { id: 'washerwoman', claim: 'washerwoman', alive: false, how: t('第2夜死亡'), says: t('2 号或 7 号是占卜师。') },
  { id: 'chef', claim: 'chef', alive: false, how: t('第2天被处决'), says: t('有 1 对邪恶玩家挨着坐。') },
  { id: 'empath', claim: 'empath', alive: true, says: t('昨晚我两边的 4 号和 7 号里有 1 个邪恶。') },
  { id: 'imp', claim: 'soldier', alive: true, says: t('恶魔杀不了我，所以我一直活着。') },
  { id: 'scarletwoman', claim: 'monk', alive: false, how: t('第1天被处决'), says: t('我是僧侣，今晚我来保护大家。') },
  { id: 'undertaker', claim: 'undertaker', alive: false, how: t('第3夜死亡'), says: t('第1天处决的 5 号是红唇女郎。') },
  { id: 'fortuneteller', claim: 'fortuneteller', alive: true, says: t('昨晚我验了 3 号和 4 号：有恶魔。') },
]
export function FinalDemo({ roles }: { roles: RoleMap }) {
  const [pick, setPick] = useState(-1)
  const shown = pick >= 0
  const name = (id: string) => roles[id]?.name ?? id
  return (
    <Box title={t('你来决定处决谁')}>
      <div style={{ ...rounded(14, 600), lineHeight: 1.55 }}>{t('7 人局到了第3天，只剩 3 个人活着。今天处决错了，就只剩 2 个人活着，邪恶当场获胜。下面是整局大家说过的话，盘一盘谁是恶魔，再点他处决。')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {final().map((x, i) => {
          const truth = roles[x.id], claimed = roles[x.claim]
          const lie = x.id !== x.claim
          return (
            <button key={i} onClick={() => setPick(i)} disabled={shown || !x.alive} style={{
              display: 'flex', alignItems: 'flex-start', gap: 10, padding: '9px 10px', borderRadius: 14, textAlign: 'left', color: 'var(--ink)',
              background: shown && truth ? tint(teamInk(truth.team), truth.team === 'demon' || truth.team === 'minion' ? 20 : 10) : 'var(--mainbg)',
              outline: pick === i ? '2px solid var(--ink)' : 'none', cursor: x.alive && !shown ? 'pointer' : 'default',
            }}>
              <span style={{
                width: 30, height: 30, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', ...rounded(14, 900),
                background: x.alive ? 'var(--ink)' : 'transparent', color: x.alive ? 'var(--paper)' : 'var(--muted)', border: x.alive ? 'none' : '1.5px dashed var(--muted)',
              }}>{i + 1}</span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ ...rounded(14.5, 800), color: claimed ? teamInk(claimed.team) : undefined }}>
                    {t('说自己是{role}', { role: name(x.claim) })}
                  </span>
                  <span style={{ ...rounded(12, 700), ...muted }}>{x.alive ? t('活着') : x.how}</span>
                </span>
                <span style={{ ...rounded(13.5, 600), lineHeight: 1.45, color: x.alive ? 'var(--ink)' : 'color-mix(in srgb, currentColor 72%, transparent)' }}>{x.says}</span>
                {shown && truth ? (
                  <span style={{ ...rounded(12.5, 800), color: teamInk(truth.team) }}>{lie ? t('其实是{role}', { role: truth.name }) : t('真的是{role}', { role: truth.name })}</span>
                ) : null}
              </span>
              {shown && truth ? <CachedImage url={truth.image} size={34} /> : pick === i ? <span style={{ ...rounded(12.5, 900), flexShrink: 0 }}>{t('处决')}</span> : null}
            </button>
          )
        })}
      </div>
      {shown ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ ...rounded(15, 900), lineHeight: 1.5 }}>{pick === 3 ? t('处决了恶魔，善良获胜！') : t('处决错了，只剩 2 个人活着，邪恶当场获胜。恶魔是 4 号。')}</div>
          <div style={{ ...rounded(13.5, 700), ...muted }}>{t('可以这样盘：')}</div>
          {[
            t('送葬者说 5 号是红唇女郎，所以 5 号说自己是僧侣是在撒谎。7 人局只有 1 个爪牙，已经处决了，剩下的邪恶只有恶魔，而恶魔还活着，所以死了的 1、2、6 号都是好人，他们的话可信。'),
            t('爪牙是红唇女郎，不是投毒者，所以没人被下毒；也不是男爵，7 人局默认没有外来者，只有男爵在场才会多出两个，所以也没有酒鬼。好人的信息都是真的。'),
            t('厨师说有 1 对邪恶挨着坐。5 号是邪恶，他旁边是 4 号和 6 号，6 号是好人，所以 4 号是恶魔。'),
            t('再对一对：洗衣妇说 2 号或 7 号是占卜师，2 号是好人、说自己是厨师，所以 7 号是真的占卜师，他说 3、4 里有恶魔；共情者说 4、7 里有 1 个邪恶。两条都指向 4 号。占卜师的“有恶魔”也可能是干扰项，所以单看这一条不够，要和别的信息一起看。'),
            t('4 号报的士兵没人和他抢，正因为他挑了一个不在场的角色。邪恶一般不和好人撞身份，要靠信息之间对不对得上来抓他。'),
          ].map((line, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, ...rounded(13.5, 600), lineHeight: 1.55 }}>
              <span style={{ ...rounded(13.5, 900), flexShrink: 0 }}>{i + 1}.</span><span>{line}</span>
            </div>
          ))}
          <Button onClick={() => setPick(-1)} style={{ alignSelf: 'flex-start' }}>{t('重来')}</Button>
        </div>
      ) : null}
    </Box>
  )
}

// ——— 小测验 ———
interface Question { q: string; options: string[]; answer: number; why: string }
export function Quiz({ questions }: { questions: Question[] }) {
  const [picks, setPicks] = useState<number[]>(() => questions.map(() => -1))
  const right = picks.filter((p, i) => p === questions[i].answer).length
  const done = picks.every((p) => p >= 0)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {questions.map((x, i) => {
        const p = picks[i]
        return (
          <div key={i} style={{ background: 'var(--paper)', borderRadius: 18, padding: 14, display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div style={{ ...rounded(15.5, 800), lineHeight: 1.5 }}>{i + 1}. {x.q}</div>
            {x.options.map((o, k) => {
              const good = p >= 0 && k === x.answer, bad = p === k && k !== x.answer
              return (
                <button key={k} disabled={p >= 0} onClick={() => setPicks((l) => l.map((v, j) => (j === i ? k : v)))} style={{
                  ...rounded(14.5, 700), textAlign: 'left', padding: '10px 12px', borderRadius: 12, display: 'flex', alignItems: 'center', gap: 8, lineHeight: 1.4,
                  background: good ? tint('var(--inkTownsfolk)', 22) : bad ? tint('var(--inkDemon)', 18) : 'var(--mainbg)', color: 'var(--ink)',
                }}>
                  <span style={{ flex: 1 }}>{o}</span>
                  {good ? <SFIcon name="checkmark" size={16} weight="bold" color="var(--inkTownsfolk)" /> : bad ? <SFIcon name="xmark" size={15} weight="bold" color="var(--inkDemon)" /> : null}
                </button>
              )
            })}
            {p >= 0 ? <div style={{ ...rounded(13.5, 600), ...muted, lineHeight: 1.5 }}>{x.why}</div> : null}
          </div>
        )
      })}
      {done ? (
        <div style={{ background: 'var(--paper)', borderRadius: 18, padding: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={rounded(30, 900)}>{right}/{questions.length}</span>
          <span style={{ ...rounded(14.5, 700), lineHeight: 1.5, flex: 1 }}>{right === questions.length ? t('全对！可以上桌了。') : t('错的那几题，回去翻翻对应的章节。')}</span>
          <Button onClick={() => setPicks(questions.map(() => -1))}>{t('重做')}</Button>
        </div>
      ) : null}
    </div>
  )
}
