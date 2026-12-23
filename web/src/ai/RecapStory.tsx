// AI 复盘长图（2026-12-21 重新设计，用户定的样子）：按夜晚、白天从上往下讲。夜里是黑底、带钟面的月亮，写玩家当时不知道的事；
// 白天是浅底、太阳，写桌上怎么说的，下面是私聊、群聊（夜里也有）、一次次提名（两个人的原话、谁投了票）；最后是谁在骗人、就差一点、双方、MVP、玩家点评。
// 票数、谁被处决从整局记录里算（recapVotes.ts），原话对过录音才有（recapData.ts）。颜色全写死成浅色主题的，不跟深色模式。
// 750 宽：手机上看时字比以前 900 宽的大一圈
import type { GameSaveData } from '../game/types'
import { phaseText } from '../game/phase'
import { tidyGame } from '../game/tidyLogs'
import { seatInText } from '../net/seatText'
import { lightVars } from '../ui/lightVars'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'
import { recapWinnerIsGood, type RecapChat, type RecapData, type RecapDuel, type RecapPhase } from './recapData'
import { recapSeats, type SeatCard } from './recapSeats'
import { nightsOf, votesByDay, type RecapVote } from './recapVotes'

export const STORY_WIDTH = 750
const SIDE = 40

const NIGHT = '#1e191a', DAY = '#efe8e6', PAPER = '#fbf7f6', INK = '#2a1f21', PALE = '#f2e9e6'
const GOOD_INK = '#1f63b5', EVIL_INK = '#741031'
/** 阵营色：[浅底上的, 黑底上的] */
const TEAM: Record<string, [string, string]> = {
  townsfolk: ['#1f63b5', '#7db2ec'], outsider: ['#1d7887', '#7fc0cb'], minion: ['#c04a12', '#f5a26e'], demon: ['#741031', '#ee6480'], traveler: ['#6a2fa0', '#bb93e6'],
}
const txt = (size: number, weight: number | string, lineHeight: number): React.CSSProperties => ({ ...rounded(size, weight), lineHeight, wordBreak: 'break-word', textWrap: 'pretty' })
/** 小标题、卡片里的句子结尾不要句号 */
const bare = (x: string) => x.replace(/[。，,.]$/, '')

/** cards：各座位当时的角色（中途换过的，前面几夜是旧的） */
interface Table { cards: SeatCard[]; icons: Record<string, string | null>; names?: string[] }

const seatName = (n: number) => t('{n}号', { n })

/** 圆头像：角色图标，一圈阵营色 */
function Face({ table, seat, size, dark = false }: { table: Table; seat: number; size: number; dark?: boolean }) {
  const c = table.cards[seat - 1]
  const src = c ? table.icons[c.imageURL] : null
  const ring = c ? TEAM[c.team]?.[dark ? 1 : 0] ?? '#b0701a' : '#8d7d7a'
  return (
    <span style={{ position: 'relative', width: size, height: size, borderRadius: '50%', flexShrink: 0, background: '#f4eeec', border: `${size > 50 ? 3 : 2.5}px solid ${ring}`, boxSizing: 'border-box', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', color: INK }}>
      {src ? <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} /> : <span style={rounded(size * 0.42, 900)}>{c ? seat : t('说')}</span>}
    </span>
  )
}

/** “4号 小恶魔”，阵营色 */
function Who({ table, seat, dark = false }: { table: Table; seat: number; dark?: boolean }) {
  const c = table.cards[seat - 1]
  if (!c) return <b style={{ fontWeight: 800 }}>{t('说书人')}</b>
  return <b style={{ fontWeight: 800, color: TEAM[c.team]?.[dark ? 1 : 0] ?? '#b0701a' }}>{t('{seat}号 {character}', { seat, character: c.was ? `${c.was}→${c.name}` : c.name })}</b>
}

/** 月亮：钟面的刻度和图标上的一样 */
function Moon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" style={{ display: 'block' }}>
      <circle cx="100" cy="100" r="98" fill={PALE} />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={i % 3 ? 98.5 : 97.5} y={i % 3 ? 14 : 12} width={i % 3 ? 3 : 5} height={i % 3 ? 9 : 15} rx="1.5" transform={`rotate(${i * 30} 100 100)`} fill={NIGHT} opacity="0.55" />
      ))}
    </svg>
  )
}

/** 私聊（录音）或者群聊：一块里一次聊天一行，群聊下面引一句原话。夜里是黑底的 */
function Chats({ table, chats, dark = false }: { table: Table; chats: RecapChat[]; dark?: boolean }) {
  if (!chats.length) return null
  const group = !!chats[0].group
  return (
    <div style={{ background: dark ? '#322a37' : '#e4dcea', borderRadius: 22, padding: '18px 22px 20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ ...rounded(19, 900), color: dark ? '#bfa9ee' : '#6b4fae', display: 'flex', alignItems: 'center', gap: 8 }}>
        <SFIcon name={group ? 'bubble.left.and.bubble.right' : 'mic'} size={19} />{group ? t('群聊') : t('私聊')}
      </div>
      {chats.map((c, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            <span style={{ display: 'flex', flexShrink: 0 }}>
              {[...c.seats, ...(c.storyteller ? [0] : [])].slice(0, 4).map((n, k) => <span key={n} style={{ marginLeft: k ? -14 : 0, display: 'flex' }}><Face table={table} seat={n} size={46} dark={dark} /></span>)}
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={rounded(17, 800)}>{[...c.seats.map(seatName), ...(c.storyteller ? [t('说书人')] : [])].join(t('、'))}</div>
              <div style={{ ...txt(20, 600, 1.5), marginTop: 2 }}>{c.text}</div>
            </div>
          </div>
          {c.quote ? (
            <div style={{ alignSelf: 'flex-start', background: dark ? '#463b4d' : PAPER, borderRadius: '6px 20px 20px 20px', padding: '10px 18px 12px' }}>
              <div style={{ ...rounded(15, 700), marginBottom: 2 }}><Who table={table} seat={c.by ?? 0} dark={dark} /></div>
              <div style={txt(20, 700, 1.45)}>{bare(c.quote)}</div>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  )
}

/** “1号 提名 8号”；seats 是一共几个座位，再大的是说书人 */
function voteTitle(v: RecapVote, seats: number): string {
  const who = (n: number) => (n > seats ? t('说书人') : seatName(n))
  if (v.from === v.to) return t('{from} 提名自己', { from: who(v.from) })
  return v.exile ? t('{from} 要流放 {to}', { from: who(v.from), to: who(v.to) }) : t('{from} 提名 {to}', { from: who(v.from), to: who(v.to) })
}

function voteEnd(v: RecapVote): string {
  if (v.virgin) return t('{from} 当场被处决', { from: seatName(v.from) })
  if (v.end === 'executed') return t('{n} 票，被处决', { n: v.votes })
  if (v.end === 'exiled') return t('{n} 票，被流放', { n: v.votes })
  if (v.end === 'alive') return t('{n} 票，没有死', { n: v.votes })
  return v.votes <= 0 ? t('没有人投') : t('{n} 票，差 {more} 票', { n: v.votes, more: v.need - v.votes })
}

function Bubble({ table, seat, words, right = false }: { table: Table; seat: number; words: string; right?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: right ? 'row-reverse' : 'row', gap: 14, alignItems: 'flex-start', padding: right ? '0 0 0 44px' : '0 44px 0 0' }}>
      <Face table={table} seat={seat} size={50} />
      <div style={{ background: right ? INK : DAY, color: right ? PAPER : INK, borderRadius: right ? '22px 6px 22px 22px' : '6px 22px 22px 22px', padding: '12px 18px 15px', minWidth: 0 }}>
        <div style={{ ...rounded(16, 700), marginBottom: 4 }}><Who table={table} seat={seat} dark={right} /></div>
        <div style={txt(21, 700, 1.5)}>{bare(words)}</div>
      </div>
    </div>
  )
}

/** 一次提名。legend：整张图第一次出现时解释投票那排颜色 */
function Duel({ table, vote, duel, legend }: { table: Table; vote: RecapVote; duel: RecapDuel; legend: boolean }) {
  const seats = table.cards
  const evil = (n: number) => !!seats[n - 1]?.evil
  const shown = seats.map((_, i) => i + 1).filter((n) => !vote.dead.includes(n) || vote.voters.includes(n))
  const ghost = vote.voters.some((n) => vote.dead.includes(n))
  const gone = vote.end === 'executed' || vote.end === 'exiled'
  const speech = duel.speech && !gone // 只是想说两句，结果真被处决了的，照样写票数
  const notes = [
    vote.exile ? t('流放要 {n} 票', { n: vote.need }) : t('要 {n} 票', { n: vote.need }),
    vote.extra ? t('另有 {n} 票不是座位投的', { n: vote.extra }) : '',
    legend ? t('填色的投了票，蓝是善良，红是邪恶') : '', ghost ? t('虚线是死人票') : '',
  ].filter(Boolean)
  return (
    <div style={{ background: PAPER, borderRadius: 24, padding: '22px 24px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        {duel.attack || duel.defense || vote.from === vote.to ? <span style={rounded(23, 900)}>{voteTitle(vote, seats.length)}</span> : (
          // 没录音的局没有原话，标题里就写上角色
          <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 10px', ...rounded(20, 700), minWidth: 0 }}>
            <Face table={table} seat={vote.from} size={46} /><Who table={table} seat={vote.from} />
            <span style={{ color: '#6d5d5b' }}>{vote.exile ? t('要流放') : t('提名了')}</span>
            <Face table={table} seat={vote.to} size={46} /><Who table={table} seat={vote.to} />
          </span>
        )}
        <span style={{ ...rounded(18, 800), padding: '6px 15px', borderRadius: 99, whiteSpace: 'nowrap', flexShrink: 0, background: gone ? INK : '#e7dddb', color: gone ? PAPER : '#5d4e4c' }}>{speech ? t('为了发言，{n} 票', { n: vote.votes }) : voteEnd(vote)}</span>
      </div>
      {duel.attack ? <Bubble table={table} seat={vote.from} words={duel.attack} /> : null}
      {duel.defense ? <Bubble table={table} seat={vote.to} words={duel.defense} right /> : null}
      {speech || vote.virgin ? null : <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          {shown.map((n) => {
            const on = vote.voters.includes(n), dead = on && vote.dead.includes(n)
            const ink = evil(n) ? EVIL_INK : seats[n - 1]?.team === 'traveler' ? '#6a2fa0' : GOOD_INK
            return (
              <span key={n} style={{
                width: 34, height: 34, borderRadius: '50%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', ...rounded(17, 800), // 15 个人排得下一行
                background: dead ? PAPER : on ? ink : DAY, color: dead ? ink : on ? PAPER : '#a3938f', border: dead ? `2.5px dashed ${ink}` : 'none',
              }}>{n}</span>
            )
          })}
        </div>
        <div style={{ ...txt(16, 600, 1.4), color: '#7f6f6d' }}>{notes.join(t('，'))}</div>
      </div>}
      {duel.truth ? <div style={{ ...txt(20, 600, 1.55), color: '#5d4e4c', borderTop: '1px solid #ddd1ce', paddingTop: 15 }}>{duel.truth}</div> : null}
    </div>
  )
}

function Night({ table, phase, first }: { table: Table; phase: RecapPhase; first: boolean }) {
  return (
    <Section dark when={phaseText(`第${phase.n}夜`)} title={phase.title} orb={ // i18n-ignore 阶段名是数据，phaseText 翻
      <div style={{ position: 'absolute', right: SIDE, top: first ? 32 : -70 }}><Moon size={first ? 124 : 164} /></div>
    }>
      {phase.text ? <div style={{ ...txt(21, 500, 1.65), color: '#d9ccc8' }}>{phase.text}</div> : null}
      {phase.events.map((e, i) => (
        <div key={i} style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          <Face table={table} seat={e.seat} size={52} dark />
          <div style={{ minWidth: 0 }}>
            <div style={txt(21, 700, 1.4)}><Who table={table} seat={e.seat} dark /> {e.did}</div>
            {e.note ? <div style={{ ...txt(19, 500, 1.45), color: '#b9aaa6', marginTop: 2 }}>{e.note}</div> : null}
          </div>
        </div>
      ))}
      <Chats table={table} chats={phase.chats} dark />
    </Section>
  )
}

function Section({ dark = false, when, title, orb, children }: { dark?: boolean; when: string; title: string; orb: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ position: 'relative', overflow: 'hidden', background: dark ? NIGHT : DAY, color: dark ? PALE : INK, padding: `43px ${SIDE}px 46px`, marginTop: -1 /* 两段中间不露缝 */, display: 'flex', flexDirection: 'column', gap: 20 }}>
      {orb}
      <div style={{ paddingRight: 180, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ ...rounded(42, 900), lineHeight: 1 }}>{when}</div>
        {title ? <div style={{ ...txt(25, 800, 1.3), color: dark ? '#c9bab6' : '#6d5d5b' }}>{bare(title)}</div> : null}
      </div>
      {children}
    </div>
  )
}

/** 一天的提名：AI 觉得值得讲的、有人被处决或流放的画成卡片，别的（随口一提、几乎没人投的）合成一行 */
function splitVotes(votes: RecapVote[], duels: RecapDuel[]) {
  const left = [...duels]
  const cards: { vote: RecapVote; duel: RecapDuel }[] = [], rest: RecapVote[] = []
  for (const vote of votes) {
    const i = left.findIndex((d) => d.from === vote.from && d.to === vote.to)
    if (i >= 0) cards.push({ vote, duel: left.splice(i, 1)[0] })
    else if (vote.end === 'executed' || vote.end === 'exiled') cards.push({ vote, duel: { day: 0, from: vote.from, to: vote.to, attack: '', defense: '', truth: '' } })
    else rest.push(vote)
  }
  return { cards, rest }
}

const H = ({ children }: { children: React.ReactNode }) => <div style={{ ...rounded(31, 900), marginBottom: 18 }}>{children}</div>

function Mvp({ table, title, player, reason, dark = false }: { table: Table; title: string; player: string; reason: string; dark?: boolean }) {
  const seat = seatInText(player), c = table.cards[seat - 1]
  return (
    <div style={{ flex: 1, minWidth: 0, borderRadius: 24, padding: '22px 24px 26px', background: dark ? INK : DAY, color: dark ? PAPER : INK, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...rounded(18, 800), color: dark ? '#c9bab6' : '#6d5d5b' }}>{title}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
        {c ? <Face table={table} seat={seat} size={56} dark={dark} /> : null}
        <div style={{ minWidth: 0 }}>
          <div style={txt(24, 900, 1.2)}>{c ? t('{seat}号 {character}', { seat, character: c.name }) : player}</div>
          {table.names?.[seat - 1] ? <div style={{ ...rounded(16, 700), color: dark ? '#a3938f' : '#8d7d7a', marginTop: 2 }}>{table.names[seat - 1]}</div> : null}
        </div>
      </div>
      <div style={txt(19, 500, 1.6)}>{reason}</div>
    </div>
  )
}

function Side({ good, text }: { good: boolean; text: string }) {
  return (
    <div style={{ borderRadius: 24, padding: '22px 24px 26px', background: good ? '#dce4ee' : '#eed9dc' }}>
      <div style={{ ...rounded(23, 900), color: good ? GOOD_INK : EVIL_INK, marginBottom: 8 }}>{good ? t('善良方') : t('邪恶方')}</div>
      <div style={txt(20, 500, 1.65)}>{text}</div>
    </div>
  )
}

/** names：联机时各座位的昵称，不开房间的局没有 */
export function RecapStory({ game, recap, icons, names }: Omit<Table, 'cards'> & { game: GameSaveData; recap: RecapData }) {
  const then = recapSeats(game)
  const table: Table = { cards: then.last, icons, names }
  const seats = then.last
  const good = recapWinnerIsGood(recap.winner)
  // 整理过的记录和死活：最后一天没点死亡的处决也算上，和座位、时间线一致
  const { logs, alive = game.playersIsAlive } = tidyGame(game)
  const aliveCount = seats.filter((_, i) => alive[i] !== false).length
  const days = votesByDay(logs, aliveCount, seats.length)
  const columns = seats.length <= 9 ? Math.max(seats.length, 1) : Math.ceil(seats.length / 2)
  const firstDay = days.findIndex((votes, i) => splitVotes(votes, recap.duels.filter((d) => d.day === i + 1)).cards.length > 0)
  // AI 漏写了的夜晚、白天：有提名的白天照样画，别的跳过
  const phases = [...recap.phases]
  days.forEach((votes, i) => {
    if (votes.length && !phases.some((p) => !p.night && p.n === i + 1)) phases.push({ night: false, n: i + 1, title: '', text: '', events: [], chats: [] })
  })
  phases.sort((a, b) => a.n - b.n || Number(b.night) - Number(a.night))
  const known = Math.max(nightsOf(logs), days.length) // 记录里有几夜几天，AI 多写的不要
  const shown = phases.filter((p) => !known || p.n <= known)
  return (
    <div style={{ ...lightVars, width: STORY_WIDTH, color: INK, boxSizing: 'border-box', fontFamily: 'var(--font-rounded)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ background: NIGHT, color: PALE, padding: `44px ${SIDE}px 38px`, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
          <span style={{ ...txt(19, 700, 1.35), color: '#a3938f', flex: 1, minWidth: 0 }}>{game.playName === '' ? t('无名剧本') : game.playName}{t('，')}{t('{players} 人局 · {days} 天 · 存活 {alive} 人', { players: seats.length, days: days.length, alive: aliveCount })}</span>
          <span style={{ ...rounded(21, 900), padding: '9px 20px', borderRadius: 99, background: PALE, whiteSpace: 'nowrap', flexShrink: 0, color: good === null ? INK : good ? GOOD_INK : EVIL_INK }}>{good === null ? t('胜负未定') : good ? t('善良获胜') : t('邪恶获胜')}</span>
        </div>
        <div style={{ ...rounded(50, 900), lineHeight: 1.25, wordBreak: 'break-word', textWrap: 'balance' }}>
          {/* 有逗号就在逗号那里换行，免得一个词断成两行 */}
          {bare(recap.headline).split(/(?<=[，,：:！!？?])/).map((x, i) => <span key={i} style={{ display: 'inline-block', maxWidth: '100%' }}>{x}</span>)}
        </div>
        {recap.opening ? <div style={{ ...txt(21, 500, 1.65), color: '#d9ccc8' }}>{recap.opening}</div> : null}
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: '18px 4px', marginTop: 8 }}>
          {seats.map((c, i) => {
            return (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, minWidth: 0 }}>
                <span style={{ position: 'relative', display: 'flex', opacity: alive[i] !== false ? 1 : 0.5 }}><Face table={table} seat={i + 1} size={60} dark /></span>
                <span style={{ ...txt(c.name.length > 5 ? 13.5 : 16, 800, 1.2), color: TEAM[c.team]?.[1] ?? '#ffa648', maxWidth: '100%', textAlign: 'center' }}>{c.name}</span>
                <span style={{ ...rounded(14, 700), color: '#a3938f', maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: -3 }}>{seatName(i + 1)}{names?.[i] ? ` ${names[i]}` : ''}</span>
              </div>
            )
          })}
        </div>
      </div>

      {shown.map((p, i) => {
        const now = { ...table, cards: then.at(p.night, p.n) }
        if (p.night) return <Night key={i} table={now} phase={p} first={i === 0} />
        const { cards, rest } = splitVotes(days[p.n - 1] ?? [], recap.duels.filter((d) => d.day === p.n))
        return (
          <Section key={i} when={phaseText(`第${p.n}天`)} title={p.title} orb={ // i18n-ignore 阶段名是数据，phaseText 翻
            <div style={{ position: 'absolute', right: SIDE, top: -70, width: 164, height: 164, borderRadius: '50%', background: '#f2b45a' }} />
          }>
            {p.text ? <div style={txt(21, 500, 1.7)}>{p.text}</div> : null}
            <Chats table={now} chats={p.chats.filter((c) => !c.group)} />
            <Chats table={now} chats={p.chats.filter((c) => c.group)} />
            {cards.map((c, k) => <Duel key={k} table={now} {...c} legend={firstDay === p.n - 1 && k === 0} />)}
            {rest.length ? (
              <div style={{ ...txt(18, 600, 1.6), color: '#6d5d5b' }}>
                {(cards.length ? t('其他提名：') : t('提名：')) + rest.map((v) => voteTitle(v, seats.length) + t('，') + voteEnd(v)).join(t('；'))}
              </div>
            ) : null}
          </Section>
        )
      })}

      {/* 底色写在这里：最外层的背景会被 snapshotBlob 的 backgroundColor 换掉 */}
      <div style={{ background: PAPER, padding: `46px ${SIDE}px 36px`, display: 'flex', flexDirection: 'column', gap: 42 }}>
        {recap.liars.length ? (
          <div><H>{t('谁在骗人')}</H>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {recap.liars.map((l, i) => (
                <div key={i} style={{ display: 'flex', gap: 16 }}>
                  <Face table={table} seat={l.seat} size={56} />
                  <div style={{ minWidth: 0 }}>
                    <div style={txt(21, 500, 1.5)}><Who table={table} seat={l.seat} /> {l.said}</div>
                    {l.caught ? <div style={{ ...txt(20, 700, 1.5), color: EVIL_INK, marginTop: 2 }}>{l.caught}</div> : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
        {recap.almost.length ? (
          <div><H>{t('就差一点')}</H>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {recap.almost.map((a, i) => (
                <div key={i} style={txt(21, 700, 1.55)}>{bare(a.if)}{t('，')}<span style={{ color: '#7f6f6d', fontWeight: 600 }}>{a.then}</span></div>
              ))}
            </div>
          </div>
        ) : null}
        {/* 赢的一方在前面；胜负未定时善良在前 */}
        <div style={{ display: 'flex', flexDirection: good === false ? 'column-reverse' : 'column', gap: 16 }}>
          {recap.good ? <Side good text={recap.good} /> : null}
          {recap.evil ? <Side good={false} text={recap.evil} /> : null}
        </div>
        {recap.mvpWinPlayer || recap.mvpLosePlayer ? (
          <div style={{ display: 'flex', alignItems: 'stretch', gap: 16 }}>
            {recap.mvpWinPlayer ? <Mvp table={table} title={good === null ? t('善良方 MVP') : t('胜方 MVP')} player={recap.mvpWinPlayer} reason={recap.mvpWinReason} dark /> : null}
            {recap.mvpLosePlayer ? <Mvp table={table} title={good === null ? t('邪恶方 MVP') : t('败方 MVP')} player={recap.mvpLosePlayer} reason={recap.mvpLoseReason} /> : null}
          </div>
        ) : null}
        {recap.players.length ? (
          <div><H>{t('玩家点评')}</H>
            {recap.players.filter((p) => seats[p.seat - 1]).map((p, i) => (
              <div key={p.seat} style={{ display: 'flex', gap: 15, alignItems: 'center', padding: '13px 0', borderTop: i ? '1px solid #e9dfdc' : 'none' }}>
                <Face table={table} seat={p.seat} size={50} />
                <span style={{ width: 128, flexShrink: 0 }}>
                  <span style={{ ...txt(19, 800, 1.3), display: 'block' }}><Who table={table} seat={p.seat} /></span>
                  {names?.[p.seat - 1] ? <span style={{ ...rounded(15, 700), color: '#8d7d7a', display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{names[p.seat - 1]}</span> : null}
                </span>
                <span style={{ ...txt(20, 500, 1.55), flex: 1, minWidth: 0 }}>{p.line}</span>
              </div>
            ))}
          </div>
        ) : null}
        <div style={{ ...rounded(15, 600), color: '#a3938f', textAlign: 'center' }}>{t('三叉戟魔典 · AI 复盘')}</div>
      </div>
    </div>
  )
}
