// 白天的提名、投票、处决记录，对应 iPad 版 SubViews/voting/VotingView.swift
// 一步一步来：点提名者、点被提名者（点了就到下一步）、点投票的人，底下一个大按钮记下来。
// 正在进行的那次在 store 的 voteDraft 里（存进存档），记下了的从整局记录里算（game/voting.ts），刷新、换设备都不丢
import { useMemo } from 'react'
import { deathVotesAfterVote, isTravelerSeat } from '../game/traveler'
import { dayState, draftCount, noDraft, type DayState, type DayVote } from '../game/voting'
import { useGame } from '../game/store'
import { team2Int } from '../game/loadScript'
import { makeLog } from '../game/log'
import { isPlayerTeam } from '../game/teams'
import { useSettings } from '../settings/store'
import { mono, rounded } from '../ui/kit'
import { barButton } from '../setup/mobileStyles'
import { needsCareForBeingNominated, needsCareForNomination } from './care'
import { ScrollColumn, TabCell } from './common'
import { circleStroke, edgeBorder } from './style'
import { isEnglish, t } from '../i18n'
import { showAlert } from '../ui/Alert'
import { SFIcon } from '../ui/SFIcon'

/** 说书人在提名里用 21，特殊票：21 说书人，22–24 正票，25–27 负票 */
const STORYTELLER = 21

/** 特殊票的圆圈：21 说书人票，22～24 加一票，25～27 负票。“负”不用 t()：同一个键在战绩里是“负（输了）” */
const specialVoteLabel = (v: number) => (v === 21 ? t('说') : v < 25 ? t('票') : isEnglish ? '-1' : '负') // i18n-ignore 见上
const ease = 'opacity .3s ease-in-out, transform .3s ease-in-out'

function bgColor(team: string, hideTeamColors: boolean) {
  if (hideTeamColors && isPlayerTeam(team)) return 'var(--neutralTeam)'
  switch (team) {
    case 'townsfolk': return 'var(--townsfolk)'
    case 'outsider': return 'var(--outsider)'
    case 'minion': return 'var(--minion)'
    case 'demon': return 'var(--demon)'
    case 'traveler': return 'var(--traveler)'
    default: return 'var(--mainbg)'
  }
}

function fgColor(team: string) {
  switch (team) {
    case 'townsfolk': case 'outsider': case 'traveler': return 'var(--goodTextBg)'
    case 'minion': case 'demon': return 'var(--evilTextBg)'
    default: return 'var(--ink)'
  }
}

const gridStyle: React.CSSProperties = {
  display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', columnGap: 10, rowGap: 16,
  width: '100%', padding: '6px 5px',
}

/** 圆形号码（40×40），外面一层负责缩放、透明度和点击 */
function Seat({ label, bg, fg, outlined, scale, opacity = 1, rings, onTap }: {
  label: string
  bg?: string
  fg?: string
  outlined?: boolean
  scale: number
  opacity?: number
  /** 提名相关角色外面扩散的波纹颜色 */
  rings?: string
  onTap: () => void
}) {
  return (
    <div
      onClick={onTap}
      style={{
        display: 'flex', justifyContent: 'center', cursor: 'pointer',
        transform: `scale(${scale})`, opacity, transition: ease,
      }}
    >
      <div style={{
        position: 'relative', width: 40, height: 40, borderRadius: '50%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        ...mono(20, 700), lineHeight: 1,
        background: bg, color: fg ?? 'var(--ink)',
        boxShadow: outlined ? circleStroke(2) : undefined,
      }}>
        {label}
        {rings ? [0, 1, 2].map((ring) => (
          <div key={ring} style={{
            position: 'absolute', inset: 0, borderRadius: '50%', pointerEvents: 'none',
            boxShadow: circleStroke(4, rings),
            animation: `st-nominate-ring 2s ease-out ${ring * 0.5}s infinite backwards`,
          }} />
        )) : null}
      </div>
    </div>
  )
}

/** 座位的写法：几号，说书人写“说书人” */
const seatName = (i: number) => (i === STORYTELLER ? t('说书人') : t('{n}号', { n: i + 1 }))
const voteTitle = (from: number, to: number, exile: boolean) =>
  exile ? t('{a} 要流放 {b}', { a: seatName(from), b: seatName(to) }) : t('{a} 提名 {b}', { a: seatName(from), b: seatName(to) })

/** 现在处决台上是谁，一句话 */
function blockText(d: DayState): string {
  if (d.block >= 0) return t('处决台上是 {who}，{n} 票', { who: seatName(d.votes[d.block].to), n: d.votes[d.block].votes })
  if (d.tied.length) return t('{who} 平票，都不处决', { who: d.tied.map((i) => seatName(d.votes[i].to)).join(t('、')) })
  if (d.executed >= 0) return t('今天处决了 {who}', { who: seatName(d.executed) })
  return d.votes.length ? t('处决台上没有人') : t('今天还没有人提名')
}

/** 今天的提名和处决台，手机流程面板的标题栏也写（mobile/MobileTown.tsx） */
export function useDayState(): DayState {
  const logs = useGame((s) => s.allLogs)
  const alive = useGame((s) => s.aliveCount)
  const players = useGame((s) => s.playersAssignedCharacters.length)
  return useMemo(() => dayState(logs, alive, players), [logs, alive, players])
}
export const useBlockText = () => blockText(useDayState())

/** 点到第几票时会怎样：还差几票过半、能不能上处决台 */
function verdict(n: number, need: number, exile: boolean, d: DayState): string {
  if (n < need) return t('还差 {n} 票过半', { n: need - n })
  if (exile) return t('过半了，流放')
  if (n > d.top) return t('过半了，上处决台')
  if (n < d.top) return t('没超过前面的 {n} 票', { n: d.top })
  return d.block >= 0 ? t('和 {who} 平票，都不处决', { who: seatName(d.votes[d.block].to) }) : t('还是平票，都不处决')
}

const title: React.CSSProperties = { ...rounded(22, 900), paddingTop: 8, textAlign: 'center', textWrap: 'balance' }
const hint: React.CSSProperties = { ...rounded(15, 700), color: 'color-mix(in srgb, var(--ink) 65%, transparent)', textAlign: 'center' }
const groupTitle: React.CSSProperties = { ...rounded(14, 800), color: 'color-mix(in srgb, var(--ink) 60%, transparent)', alignSelf: 'flex-start', padding: '4px 10px 0' }

/** 底下固定的一栏：一句现在的情况，和这一步要点的大按钮 */
function Footer({ status, children }: { status?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 8px 10px', borderTop: '2px solid color-mix(in srgb, var(--ink) 18%, transparent)' }}>
      {status ? <div style={{ ...rounded(16, 800), textAlign: 'center' }}>{status}</div> : null}
      <div style={{ display: 'flex', gap: 8 }}>{children}</div>
    </div>
  )
}

export function VotingView() {
  const playersAssignedCharacters = useGame((s) => s.playersAssignedCharacters)
  const playerCount = useGame((s) => s.playerCount)
  const aliveCount = useGame((s) => s.aliveCount)
  const playersIsAlive = useGame((s) => s.playersIsAlive)
  const playersHasDeathVote = useGame((s) => s.playersHasDeathVote)
  const votingPhase = useGame((s) => s.votingPhase)
  const draft = useGame((s) => s.voteDraft)
  const set = useGame((s) => s.set)
  const hideTeamColors = useSettings((s) => s.hideTeamColors)
  const day = useDayState()
  // 被提名的是旅行者（牌是旅行者，或者挂着“是某某（旅行者）”标记的）就是流放
  const exile = useGame((s) => s.voteDraft.to >= 0 && s.voteDraft.to < s.playerCount && isTravelerSeat(s, s.voteDraft.to))

  const teamOf = (i: number) => playersAssignedCharacters[i]?.team ?? ''
  const seats = Array.from({ length: playerCount }, (_, i) => i)

  // 换到哪一步。votingPhase、nominationPhase 照旧跟着变：旁边“相克和提示”的页签、教程看它们
  const pickNominator = () => set({ voteDraft: noDraft, nominationPhase: 0, votingPhase: 0 })
  const pickNominee = (from: number) => set({ voteDraft: { from, to: -1, votes: [] }, nominationPhase: 1, votingPhase: 0 })
  const startVote = (to: number) => set({ voteDraft: { from: draft.from, to, votes: [] }, nominationPhase: 0, votingPhase: 1 })
  const toggleVote = (v: number) => set((s) => ({
    voteDraft: { ...s.voteDraft, votes: s.voteDraft.votes.includes(v) ? s.voteDraft.votes.filter((x) => x !== v) : [...s.voteDraft.votes, v] },
  }))

  // ——— 提名：第一步点提名者，第二步点被提名者，点了就到下一步 ———
  const second = draft.from >= 0
  const nominationGrid = (indices: number[]) => (
    <div style={gridStyle}>
      {indices.map((index) => {
        const tap = () => (second ? startVote(index) : pickNominee(index))
        if (index === STORYTELLER) return <Seat key={index} label={t('说')} outlined scale={1} onTap={tap} />
        const character = playersAssignedCharacters[index]
        const team = character?.team ?? ''
        const bg = bgColor(team, hideTeamColors)
        const care = character && (second ? needsCareForBeingNominated(character) : needsCareForNomination(character))
        return (
          <Seat
            key={index} label={`${index + 1}`} bg={bg} fg={fgColor(team)}
            scale={1} opacity={playersIsAlive[index] ? 1 : 0.5}
            rings={care ? bg : undefined} onTap={tap}
          />
        )
      })}
    </div>
  )

  // ——— 投票 ———
  const voteSeat = (index: number) => {
    const team = teamOf(index)
    const selected = draft.votes.includes(index)
    return (
      <Seat
        key={index} label={`${index + 1}`} bg={bgColor(team, hideTeamColors)} fg={fgColor(team)}
        scale={selected ? 1.2 : 1} opacity={selected ? 1 : 0.5} onTap={() => toggleVote(index)}
      />
    )
  }

  const submitVote = () => {
    const s = useGame.getState()
    const { from, to, votes } = s.voteDraft
    const pc = s.playerCount
    const chars = s.playersAssignedCharacters
    const num = (i: number) => (i < pc ? i + 1 : 21)
    const team = (i: number) => (i < pc ? team2Int(chars[i]?.team ?? '') : 5)
    const name = (i: number) => (i < pc ? chars[i]?.name ?? '' : t('说书人'))
    const toTraveler = to < chars.length && isTravelerSeat(s, to)
    // 死人投了票就用掉死人票；流放旅行者不消耗死人的票
    const deathVotes = deathVotesAfterVote(s.playersHasDeathVote, s.playersIsAlive, votes, toTraveler)
    const logs = [
      makeLog({
        message: '', messager: num(from), source: '', type: 4, characterName: name(from),
        playerNumbers: [num(from), num(to)], playerCharacters: [name(from), name(to)], playerTeams: [team(from), team(to)], exile: toTraveler,
      }),
      makeLog({
        message: '', messager: num(from), source: '', type: 5, characterName: name(from),
        playerNumbers: votes.map(num),
        playerCharacters: votes.map((v) => (v < pc ? name(v) : v === 21 ? '说' : v < 25 ? '正' : '负')), // i18n-ignore 记录里票的标记是数据（deaths.ts 认它
        playerTeams: votes.map(team),
        alive: s.aliveCount, players: pc, ghosts: deathVotes.flatMap((has, i) => (s.playersHasDeathVote[i] && !has ? [i] : [])),
      }),
    ]
    set({ allLogs: [...s.allLogs, ...logs], playersHasDeathVote: deathVotes, voteDraft: noDraft, nominationPhase: 0, votingPhase: 2 })
  }

  /** 撤销一次投票（点错了、多点了一票）：删掉它的提名、投票两条记录，这次用掉的死人票还回去，可以重新来一次 */
  const askUndo = (v: DayVote) => showAlert({
    title: t('撤销这次投票？'),
    message: t('{text}的提名和投票记录会删掉，用掉的死人票还回去，可以重新提名、投票。', { text: voteTitle(v.from, v.to, v.exile) }),
    buttons: [{ label: t('取消'), role: 'cancel' }, {
      label: t('撤销'), role: 'destructive', action: () => set((s) => ({
        allLogs: s.allLogs.filter((l) => !v.ids.includes(l.id)),
        playersHasDeathVote: s.playersHasDeathVote.map((has, i) => has || v.ghosts.includes(i)),
      })),
    }],
  })

  let body: React.ReactNode
  if (votingPhase === 2) {
    body = (
      <>
        <ScrollColumn style={{ padding: '0 5px' }}>
          <div style={title}>{blockText(day)}</div>
          {day.votes.map((v, i) => {
            const on = i === day.block
            return (
              <div key={v.ids[0]} style={{
                width: '100%', borderRadius: 12, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8,
                border: '2px solid var(--ink)', background: on ? 'var(--ink)' : 'transparent', color: on ? 'var(--mainbg)' : 'var(--ink)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
                    <div style={rounded(17, 900)}>{voteTitle(v.from, v.to, v.exile)}</div>
                    <div style={{ ...rounded(14, 700), color: 'color-mix(in srgb, currentColor 70%, transparent)' }}>
                      {v.votes >= v.need ? t('{n} 票，过半', { n: v.votes }) : t('{n} 票，{m} 票过半', { n: v.votes, m: v.need })}
                    </div>
                  </div>
                  <button
                    aria-label={t('撤销')}
                    onClick={() => askUndo(v)}
                    style={{ width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: circleStroke(2, 'currentColor'), color: 'inherit', flexShrink: 0 }}
                  ><SFIcon name="arrow.uturn.backward" size={16} /></button>
                </div>
                {v.voters.length ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {v.voters.map((x, k) => (
                      <div key={k} style={{
                        width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        ...mono(14, 700), lineHeight: 1, boxShadow: circleStroke(1.5, 'currentColor'),
                      }}>{x.seat === STORYTELLER ? specialVoteLabel(x.mark === '说' ? 21 : x.mark === '负' ? 25 : 22) : x.seat + 1}</div> // i18n-ignore 记录里票的标记是数据
                    ))}
                  </div>
                ) : null}
              </div>
            )
          })}
        </ScrollColumn>
        <Footer>
          <button style={barButton(true)} onClick={pickNominator}>{day.votes.length ? t('下一个提名') : t('开始提名')}</button>
        </Footer>
      </>
    )
  } else if (second && draft.to >= 0) {
    const need = Math.ceil((exile ? playersAssignedCharacters.length : aliveCount) / 2)
    const count = draftCount(draft.votes)
    const groups: [string, number[]][] = exile ? [['', seats]] : [
      ['', seats.filter((i) => playersIsAlive[i])],
      [t('死了，还有一票'), seats.filter((i) => !playersIsAlive[i] && playersHasDeathVote[i])],
      [t('死了，票用掉了'), seats.filter((i) => !playersIsAlive[i] && !playersHasDeathVote[i])],
    ]
    body = (
      <>
        <ScrollColumn>
          <div style={title}>{voteTitle(draft.from, draft.to, exile)}</div>
          {draft.to < playerCount ? (
            // 投票从被提名者顺时针的下一位开始
            <div style={hint}>{t('从 {n}号 开始，点举手的人', { n: (draft.to + 1) % playerCount + 1 })}</div>
          ) : null}
          {groups.map(([name, list]) => (list.length ? (
            <div key={name} style={{ display: 'contents' }}>
              {name ? <div style={groupTitle}>{name}</div> : null}
              <div style={gridStyle}>{list.map(voteSeat)}</div>
            </div>
          ) : null))}
          {exile ? null : (
            <>
              <div style={groupTitle}>{t('说书人的票，加票，减票')}</div>
              <div style={{ ...gridStyle, paddingBottom: 14 }}>
                {Array.from({ length: 7 }, (_, i) => 21 + i).map((v) => {
                  const selected = draft.votes.includes(v)
                  return (
                    <Seat
                      key={v} label={specialVoteLabel(v)} outlined
                      scale={selected ? 1.2 : 1} opacity={selected ? 1 : 0.5} onTap={() => toggleVote(v)}
                    />
                  )
                })}
              </div>
            </>
          )}
        </ScrollColumn>
        <Footer status={verdict(count, need, exile, day)}>
          <button style={{ ...barButton(), flex: '0 0 84px' }} onClick={() => pickNominee(draft.from)}>{t('返回')}</button>
          <button style={barButton(true)} onClick={submitVote}>{t('记下 {n} 票', { n: count })}</button>
        </Footer>
      </>
    )
  } else {
    const done = day.votes.map((v) => (second ? v.to : v.from))
    const used = seats.filter((i) => done.includes(i))
    body = (
      <>
        <ScrollColumn>
          <div style={title}>{second ? t('{who} 提名谁？', { who: seatName(draft.from) }) : t('谁提名？')}</div>
          {nominationGrid([...seats.filter((i) => !done.includes(i)), STORYTELLER])}
          {used.length ? (
            <>
              <div style={groupTitle}>{second ? t('今天被提名过') : t('今天提名过')}</div>
              {nominationGrid(used)}
            </>
          ) : null}
          <div style={{ height: 8, flexShrink: 0 }} />
        </ScrollColumn>
        {second ? <Footer><button style={barButton()} onClick={pickNominator}>{t('返回')}</button></Footer> : null}
      </>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', lineHeight: 1.2 }}>
      <div style={{ display: 'flex', flexShrink: 0 }}>
        <TabCell
          title={t('提名')} font="rounded" active={votingPhase !== 2} border={edgeBorder([3, ['bottom']], [1.5, ['trailing']])}
          onTap={() => set({ votingPhase: second && draft.to >= 0 ? 1 : 0 })}
        />
        <TabCell
          title={day.votes.length ? `${t('处决')} ${day.votes.length}` : t('处决')} font="rounded" active={votingPhase === 2} border={edgeBorder([3, ['bottom']], [1.5, ['leading']])}
          onTap={() => set({ votingPhase: 2 })}
        />
      </div>
      {body}
    </div>
  )
}
