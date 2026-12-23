// 白天的提名、投票、处决记录
// 一步一步来：点提名者、点被提名者（点了就到下一步）、点投票的人，底下一个大按钮记下来。
// 正在进行的那次在 store 的 voteDraft 里（存进存档），记下了的从整局记录里算（game/voting.ts），刷新、换设备都不丢
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { isTravelerSeat } from '../game/traveler'
import { recordVote } from '../game/voteRecord'
import { dayState, draftCount, draftExtra, noDraft, type DayState, type DayVote } from '../game/voting'
import { useGame } from '../game/store'
import { isPlayerTeam, teamInk } from '../game/teams'
import { useSettings } from '../settings/store'
import { mono, rounded } from '../ui/kit'
import { barButton } from '../setup/styles'
import { askGoNight } from '../town/phaseSwitch'
import { requestExecute } from '../game/actions'
import { needsCareForBeingNominated, needsCareForNomination } from './care'
import { SetSegments } from '../settings/SettingsKit'
import { t } from '../i18n'
import './panels.css'
import { showAlert } from '../ui/Alert'
import { SFIcon } from '../ui/SFIcon'
import { RecordButton, RecordingBar } from '../online/RecordButton'
import { setMobileUI } from '../mobile/uiStore'

/** 说书人在提名里用 21，特殊票：21 说书人，22–24 正票，25–27 负票 */
const STORYTELLER = 21

/** 特殊票的圆圈：21 说书人票，22～24 加一票，25～27 负票。“负”不用 t()：同一个键在战绩里是“负（输了）” */
const ease = 'opacity .3s ease-in-out, transform .3s ease-in-out'

/** 座位号的颜色：阵营的字色；关了阵营颜色时玩家一律中性 */
function inkColor(team: string, hideTeamColors: boolean) {
  if (hideTeamColors && isPlayerTeam(team)) return 'var(--muted)'
  return teamInk(team)
}
/** 圆圈底色：阵营色淡淡铺一层，外面一道阵营色的细圈 */
const tint = (ink: string) => `color-mix(in srgb, ${ink} 16%, var(--paper))`

/** 座位号六个一排、排得紧，十几个人也一屏看得全（2026-12-23 用户要的，以前五个一排，最后几个和死人票被挡在下面） */
const PER_ROW = 6
const gridStyle: React.CSSProperties = {
  display: 'grid', gridTemplateColumns: `repeat(${PER_ROW}, minmax(0, 1fr))`, columnGap: 4, rowGap: 9, width: '100%', padding: '4px 0', alignItems: 'center',
}

/** 一组座位号，组名写在最左边那一格，不另占一行（名字要短，四个字以内） */
function SeatGroup({ name, count, children }: { name?: string; count: number; children: React.ReactNode }) {
  return (
    <div style={gridStyle}>
      {name ? (
        <div style={{ ...rounded(13, 800), color: 'color-mix(in srgb, var(--ink) 60%, transparent)', gridColumn: 1, gridRow: `1 / span ${Math.ceil(count / (PER_ROW - 1))}`, textAlign: 'center', textWrap: 'balance' }}>{name}</div>
      ) : null}
      {children}
    </div>
  )
}

/** 一个座位号的圆点：阵营色的字、浅底、细圈；选中的放大，没选的淡一点。
 *  能力和提名有关的座位外面一圈圈往外扩散（提醒说书人留意） */
function SeatDot({ label, ink, scale = 1, opacity = 1, pulse, onTap }: {
  label: string
  /** 阵营的字色；不传就是说书人的圈 */
  ink?: string
  scale?: number
  opacity?: number
  pulse?: boolean
  onTap: () => void
}) {
  const color = ink ?? 'var(--ink)'
  return (
    <button
      onClick={onTap}
      style={{ justifySelf: 'center', padding: 0, transform: `scale(${scale})`, opacity, transition: ease }}
    >
      <span style={{
        position: 'relative', width: 40, height: 40, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        ...mono(20, 700), lineHeight: 1, color,
        background: ink ? tint(ink) : 'transparent',
        boxShadow: `inset 0 0 0 ${ink ? 2 : 1.5}px ${ink ?? 'var(--muted)'}`,
      }}>
        {label}
        {pulse ? [0, 0.6, 1.2].map((delay) => (
          <span key={delay} style={{
            position: 'absolute', inset: -1, borderRadius: '50%', border: `2px solid ${color}`, pointerEvents: 'none',
            animation: `st-nominate-ring 1.8s ease-out ${delay}s infinite backwards`,
          }} />
        )) : null}
      </span>
    </button>
  )
}

/**
 * 手机上投票时，面板至少要多高才看得到所有人：标题栏 52，面板里固定的几块（分段按钮、录音条、底下的按钮），加上座位号这一段。
 * 量好交给 mobile/MobileTown.tsx 的 PhaseSheet 拉高，投完票归零
 */
function useSheetNeed(on: boolean) {
  const seats = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = seats.current
    const box = el?.closest<HTMLElement>('[data-vote-scroll]')
    if (!on || !el || !box?.parentElement) return
    const measure = () => {
      let fixed = 52
      for (const x of box.parentElement!.children) if (x !== box) fixed += (x as HTMLElement).offsetHeight
      setMobileUI({ sheetNeed: Math.ceil(fixed + el.offsetHeight + 6) })
    }
    measure()
    // 录音条出来、收起，字体换大小，都会让这两块变高变矮
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    watch.observe(box)
    return () => { watch.disconnect(); setMobileUI({ sheetNeed: 0 }) }
  }, [on])
  return seats
}

/** 能上下滑的一列，内容横向居中 */
function Scroll({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div data-vote-scroll className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', ...style }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>{children}</div>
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

/** 点到第几票时会怎样：还差几票、能不能上处决台（够活人的一半就行，不用过半） */
function verdict(n: number, need: number, exile: boolean, d: DayState): string {
  if (n < need) return t('还差 {n} 票', { n: need - n })
  if (exile) return t('票数够了，流放')
  if (n > d.top) return t('票数够了，上处决台')
  if (n < d.top) return t('没超过前面的 {n} 票', { n: d.top })
  return d.block >= 0 ? t('和 {who} 平票，都不处决', { who: seatName(d.votes[d.block].to) }) : t('还是平票，都不处决')
}

const title: React.CSSProperties = { ...rounded(22, 900), paddingTop: 8, textAlign: 'center', textWrap: 'balance' }
const hint: React.CSSProperties = { ...rounded(13.5, 700), color: 'color-mix(in srgb, var(--ink) 65%, transparent)', textAlign: 'center' }
const groupTitle: React.CSSProperties = { ...rounded(14, 800), color: 'color-mix(in srgb, var(--ink) 60%, transparent)', alignSelf: 'flex-start', padding: '4px 10px 0' }

/** 投票记录里的票：座位号、说书人票“说”，加票、减票合成一个“+3”“−1” */
function voterChips(voters: { seat: number; mark: string }[]) {
  const plus = voters.filter((x) => x.seat === STORYTELLER && x.mark === '正').length // i18n-ignore 记录里票的标记是数据
  const minus = voters.filter((x) => x.seat === STORYTELLER && x.mark === '负').length // i18n-ignore 同上
  return [
    ...voters.filter((x) => x.seat !== STORYTELLER || x.mark === '说').map((x) => (x.seat === STORYTELLER ? t('说') : `${x.seat + 1}`)), // i18n-ignore 同上
    ...(plus ? [`+${plus}`] : []), ...(minus ? [`−${minus}`] : []),
  ]
}

const pill = (on: boolean): React.CSSProperties => ({
  ...rounded(16, 800), minWidth: 64, height: 38, padding: '0 14px', borderRadius: 19,
  background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
})

function ExtraRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ ...rounded(16, 800), flex: 1, minWidth: 0 }}>{label}</span>
      {children}
    </div>
  )
}

/** 加票、减票的张数：− 数字 +，可以一直加（海猫王一次能加十几票） */
function Stepper({ value, sign, onChange }: { value: number; sign: string; onChange: (n: number) => void }) {
  const btn = (disabled: boolean): React.CSSProperties => ({
    width: 38, height: 38, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'var(--panel2)', color: 'var(--ink)', opacity: disabled ? 0.3 : 1,
  })
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <button aria-label={t('少一票')} disabled={value <= 0} onClick={() => onChange(value - 1)} style={btn(value <= 0)}><SFIcon name="minus" size={16} weight="bold" /></button>
      <span style={{ ...mono(18, 700), minWidth: 44, textAlign: 'center', color: value ? 'var(--ink)' : 'color-mix(in srgb, var(--ink) 45%, transparent)' }}>{value ? `${sign}${value}` : '0'}</span>
      <button aria-label={t('多一票')} disabled={value >= 99} onClick={() => onChange(value + 1)} style={btn(value >= 99)}><SFIcon name="plus" size={16} weight="bold" /></button>
    </div>
  )
}

/** 底下固定的一栏：一句现在的情况，和这一步要点的大按钮 */
function Footer({ status, children }: { status?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8, padding: '8px 8px 10px', borderTop: '1px solid var(--line)' }}>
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
  // 结束了就停在“处决”那一页：没有下一个提名了，底下是“看复盘”
  const votingPhase = useGame((s) => (s.gameWinner ? 2 : s.votingPhase))
  const draft = useGame((s) => s.voteDraft)
  const set = useGame((s) => s.set)
  const hideTeamColors = useSettings((s) => s.hideTeamColors)
  const day = useDayState()
  const ended = useGame((s) => !!s.gameWinner)
  // 加减票平时收着，大多数局用不到；这次投票已经加减过就展开
  const [extraOpen, setExtraOpen] = useState(false)
  const seatsBox = useSheetNeed(!ended && votingPhase !== 2 && draft.from >= 0 && draft.to >= 0)
  // 被提名的是旅行者（牌是旅行者，或者挂着“是某某（旅行者）”标记的）就是流放
  const exile = useGame((s) => s.voteDraft.to >= 0 && s.voteDraft.to < s.playerCount && isTravelerSeat(s, s.voteDraft.to))

  const teamOf = (i: number) => playersAssignedCharacters[i]?.team ?? ''
  const seats = Array.from({ length: playerCount }, (_, i) => i)

  // 换到哪一步。votingPhase、nominationPhase 照旧跟着变：旁边“相克和提示”的页签、教程看它们
  const pickNominator = () => set({ voteDraft: noDraft, nominationPhase: 0, votingPhase: 0 })
  const pickNominee = (from: number) => set({ voteDraft: { from, to: -1, votes: [] }, nominationPhase: 1, votingPhase: 0 })
  const startVote = (to: number) => { setExtraOpen(false); set({ voteDraft: { from: draft.from, to, votes: [], at: Date.now() }, nominationPhase: 0, votingPhase: 1 }) }
  const toggleVote = (v: number) => set((s) => ({
    voteDraft: { ...s.voteDraft, votes: s.voteDraft.votes.includes(v) ? s.voteDraft.votes.filter((x) => x !== v) : [...s.voteDraft.votes, v] },
  }))
  /** 加票、减票改成多少张（以前草稿里写成 22～27 的一起换成数字） */
  const setExtra = (key: 'plus' | 'minus', n: number) => set((s) => {
    const d = s.voteDraft
    const now = draftExtra(d)
    return { voteDraft: { ...d, votes: d.votes.filter((v) => v <= STORYTELLER), ...now, [key]: Math.max(0, Math.min(99, n)) } }
  })

  // ——— 提名：第一步点提名者，第二步点被提名者，点了就到下一步 ———
  const second = draft.from >= 0
  const nominationGrid = (indices: number[], name?: string) => (
    <SeatGroup name={name} count={indices.length}>
      {indices.map((index) => {
        const tap = () => (second ? startVote(index) : pickNominee(index))
        if (index === STORYTELLER) return <SeatDot key={index} label={t('说')} onTap={tap} />
        const character = playersAssignedCharacters[index]
        const team = character?.team ?? ''
        const ink = inkColor(team, hideTeamColors)
        const care = character && (second ? needsCareForBeingNominated(character) : needsCareForNomination(character))
        return (
          <SeatDot key={index} label={`${index + 1}`} ink={ink} opacity={playersIsAlive[index] ? 1 : 0.5} pulse={!!care} onTap={tap} />
        )
      })}
    </SeatGroup>
  )

  // ——— 投票 ———
  const voteSeat = (index: number) => {
    const team = teamOf(index)
    const selected = draft.votes.includes(index)
    return (
      <SeatDot key={index} label={`${index + 1}`} ink={inkColor(team, hideTeamColors)} scale={selected ? 1.2 : 1} opacity={selected ? 1 : 0.5} onTap={() => toggleVote(index)} />
    )
  }

  const submitVote = () => {
    const s = useGame.getState()
    const to = s.voteDraft.to
    const { logs, deathVotes } = recordVote({
      draft: s.voteDraft, characters: s.playersAssignedCharacters, playerCount: s.playerCount, aliveCount: s.aliveCount,
      alive: s.playersIsAlive, deathVotes: s.playersHasDeathVote, storytellerName: t('说书人'),
      exile: to < s.playersAssignedCharacters.length && isTravelerSeat(s, to),
    })
    set({ allLogs: [...s.allLogs, ...logs], playersHasDeathVote: deathVotes, voteDraft: noDraft, nominationPhase: 0, votingPhase: 2 })
  }

  /** 撤销一次投票（点错了、多点了一票）：删掉它的提名、投票两条记录，这次用掉的死人票还回去，可以重新来一次 */
  const askUndo = (v: DayVote) => showAlert({
    title: t('撤销这次投票？'),
    message: t('{text}的提名和投票记录会删除，用掉的死人票还回去，可以重新提名、投票。', { text: voteTitle(v.from, v.to, v.exile) }),
    buttons: [{ label: t('取消'), role: 'cancel' }, {
      label: t('撤销'), role: 'destructive', action: () => set((s) => ({
        allLogs: s.allLogs.filter((l) => !v.ids.includes(l.id)),
        playersHasDeathVote: s.playersHasDeathVote.map((has, i) => has || v.ghosts.includes(i)),
      })),
    }],
  })

  // 白天结束：和夜里底部的“唤醒完毕，天亮”对应。左上角的月亮照样能用
  // 处决过人了：一天一般只处决一次，下一步多半是入夜，换成它是黑的
  const executed = day.executed >= 0
  const nightButton = ended ? null : (
    <button data-tour="vote.night" style={{ ...barButton(executed), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }} onClick={askGoNight}>
      <SFIcon name="moon" size={18} />{t('入夜')}
    </button>
  )

  let body: React.ReactNode
  if (votingPhase === 2) {
    body = (
      <>
        <Scroll style={{ padding: '0 5px' }}>
          <div style={title}>{blockText(day)}</div>
          {day.votes.map((v, i) => {
            const on = i === day.block
            return (
              <div key={v.ids[0]} style={{
                width: '100%', borderRadius: 12, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8,
                background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
                    <div style={rounded(17, 900)}>{voteTitle(v.from, v.to, v.exile)}</div>
                    <div style={{ ...rounded(14, 700), color: 'color-mix(in srgb, currentColor 70%, transparent)' }}>
                      {v.votes >= v.need ? t('{n} 票，票数够了', { n: v.votes }) : t('{n} 票，要 {m} 票', { n: v.votes, m: v.need })}
                    </div>
                  </div>
                  <button
                    aria-label={t('撤销')}
                    onClick={() => askUndo(v)}
                    style={{ width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'inset 0 0 0 1.5px currentColor', color: 'inherit', flexShrink: 0 }}
                  ><SFIcon name="arrow.uturn.backward" size={16} /></button>
                </div>
                {v.voters.length ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {voterChips(v.voters).map((label, k) => (
                      <div key={k} style={{
                        minWidth: 28, height: 28, padding: label.length > 2 ? '0 7px' : 0, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center',
                        ...mono(14, 700), lineHeight: 1, boxShadow: 'inset 0 0 0 1.5px color-mix(in srgb, currentColor 60%, transparent)',
                      }}>{label}</div>
                    ))}
                  </div>
                ) : null}
                {/* 台上的人还活着：点这里处决（按设置先确认）。处决了也不死的情况（茶艺师这类）就不点 */}
                {on && v.to !== STORYTELLER && v.to < playersIsAlive.length && playersIsAlive[v.to] && !ended ? (
                  <button
                    onClick={() => requestExecute(v.to)}
                    style={{
                      ...rounded(16, 900), alignSelf: 'stretch', minHeight: 42, borderRadius: 12, background: 'var(--mainbg)', color: 'var(--ink)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    }}
                  >{t('处决 {who}', { who: seatName(v.to) })}</button>
                ) : null}
              </div>
            )
          })}
        </Scroll>
        <Footer>
          {/* 结束了：下一步是看复盘，不再叫人提名（记录要改还是在“记录”里） */}
          {ended
            ? <button style={barButton(true)} onClick={() => set({ showEndReview: true })}>{t('看复盘')}</button>
            : <button style={barButton(!executed)} onClick={pickNominator}>{day.votes.length ? t('下一个提名') : t('开始提名')}</button>}
          {nightButton}
        </Footer>
      </>
    )
  } else if (second && draft.to >= 0) {
    const need = Math.ceil((exile ? playersAssignedCharacters.length : aliveCount) / 2)
    const count = draftCount(draft)
    const extra = draftExtra(draft)
    // 按数票的顺序排：从被提名者顺时针的下一位开始，被提名者最后
    const order = draft.to < playerCount ? seats.map((k) => (draft.to + 1 + k) % playerCount) : seats
    const groups: [string, number[]][] = exile ? [['', order]] : [
      ['', order.filter((i) => playersIsAlive[i])],
      [t('有死人票'), order.filter((i) => !playersIsAlive[i] && playersHasDeathVote[i])],
      [t('票已用'), order.filter((i) => !playersIsAlive[i] && !playersHasDeathVote[i])],
    ]
    body = (
      <>
        <Scroll>
          <div ref={seatsBox} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
            {/* 标题和提示放得下就在同一行 */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'center', columnGap: 10, padding: '4px 6px 2px' }}>
              <div style={{ ...title, ...rounded(19, 900), paddingTop: 0 }}>{voteTitle(draft.from, draft.to, exile)}</div>
              {draft.to < playerCount ? (
                // 投票从被提名者顺时针的下一位开始
                <div style={hint}>{t('从 {n}号 开始，点举手的人', { n: (draft.to + 1) % playerCount + 1 })}</div>
              ) : null}
            </div>
            {groups.map(([name, list]) => (list.length ? <SeatGroup key={name} name={name} count={list.length}>{list.map(voteSeat)}</SeatGroup> : null))}
          </div>
          {exile ? null : !extraOpen && !draft.votes.includes(STORYTELLER) && !extra.plus && !extra.minus ? (
            <button
              onClick={(e) => {
                setExtraOpen(true)
                // 展开的那排在面板最下面，滚过去
                const box = e.currentTarget.parentElement?.parentElement // Scroll 里那层能滚的
                requestAnimationFrame(() => box?.scrollTo({ top: box.scrollHeight, behavior: 'smooth' }))
              }}
              style={{ ...rounded(15, 800), alignSelf: 'center', display: 'flex', alignItems: 'center', gap: 4, padding: '6px 14px', margin: '4px 0 14px', borderRadius: 18, color: 'var(--ink)', background: 'var(--panel2)' }}
            >{t('加减票')}<SFIcon name="chevron.down" size={13} weight="bold" /></button>
          ) : (
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10, padding: '4px 10px 16px' }}>
              <div style={groupTitle}>{t('加减票')}</div>
              <ExtraRow label={t('说书人投票')}>
                <button aria-pressed={draft.votes.includes(STORYTELLER)} onClick={() => toggleVote(STORYTELLER)} style={pill(draft.votes.includes(STORYTELLER))}>
                  {draft.votes.includes(STORYTELLER) ? t('投了') : t('没投')}
                </button>
              </ExtraRow>
              <ExtraRow label={t('加票')}><Stepper value={extra.plus} sign="+" onChange={(n) => setExtra('plus', n)} /></ExtraRow>
              <ExtraRow label={t('减票')}><Stepper value={extra.minus} sign="−" onChange={(n) => setExtra('minus', n)} /></ExtraRow>
            </div>
          )}
        </Scroll>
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
        <Scroll>
          <div style={title}>{second ? t('{who} 提名谁？', { who: seatName(draft.from) }) : t('谁提名？')}</div>
          {nominationGrid([...seats.filter((i) => !done.includes(i)), STORYTELLER])}
          {used.length ? (
            nominationGrid(used, second ? t('被提名过') : t('提名过了'))
          ) : null}
          <div style={{ height: 8, flexShrink: 0 }} />
        </Scroll>
        {second ? <Footer><button style={barButton()} onClick={pickNominator}>{t('返回')}</button></Footer> : nightButton ? <Footer>{nightButton}</Footer> : null}
      </>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', lineHeight: 1.2 }}>
      {/* 录公聊转文字（online/recorder.ts）和“提名、处决”两页的切换：结束了的局都用不上 */}
      {ended ? null : <div style={{ flexShrink: 0, padding: '4px 6px 6px', display: 'flex', alignItems: 'center', gap: 6 }}>
        <RecordButton />
        <div style={{ flex: 1, minWidth: 0 }}>
          <SetSegments
            full
            options={[[1, t('提名')], [2, day.votes.length ? `${t('处决')} ${day.votes.length}` : t('处决')]]}
            value={votingPhase === 2 ? 2 : 1}
            onChange={(v) => set({ votingPhase: v === 2 ? 2 : second && draft.to >= 0 ? 1 : 0 })}
          />
        </div>
      </div>}
      <RecordingBar />
      {body}
    </div>
  )
}
