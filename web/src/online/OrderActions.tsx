// 夜晚顺序每一行下面的联机按钮：发信息、让他选（人和角色都不选就是让他打字回答），间谍和寡妇还能发魔典；首夜的爪牙信息和恶魔信息预先写好、改完再发
import { useState } from 'react'
import { game, useGame } from '../game/store'
import type { OrderInfo } from '../game/types'
import { firstNightInfo, hasBlankLine, seatIs } from '../game/rules'
import { rounded, STChoice, STChoiceRow, STPageHeader } from '../ui/kit'
import { Sheet } from '../ui/Sheet'
import { useCompact } from '../ui/compact'
import { showAlert } from '../ui/Alert'
import { PlainTextArea } from '../ui/PlainTextArea'
import { lastMessageFor, lastPicks, messageStatus, openWhisper, sendChoose, sendGrimoire, sendTexts, useHost, type ChooseOptions } from '../net/host'
import { CHOOSE_TEAMS, chooseTeamLabel, chooseWhat, guessChoose, guessMarks, isTextChoose } from '../net/choose'
import { addSeatReminder } from '../overlays/TagPicker'
import { isGrimoireViewer } from '../net/grimoire'
import { t } from '../i18n'

const chip: React.CSSProperties = {
  ...rounded(14, 800), padding: '5px 11px', borderRadius: 999, border: '2px solid var(--ink)', color: 'var(--ink)', flexShrink: 0,
}

/** 每个座位上次“让他选”的设置（按这一局、座位、角色记），下一晚沿用。存 localStorage，刷新页面也还在 */
const LAST_KEY = 'ChooseLast'
const lastKey = (seat: number, name: string) => `${seat}|${name}`
function rememberedChoose(seat: number, name: string): ChooseOptions | undefined {
  if (!game().gameID) return undefined
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as { game?: string; map?: Record<string, ChooseOptions> } | null
    return v?.game === game().gameID ? v.map?.[lastKey(seat, name)] : undefined
  } catch { return undefined }
}
function rememberChoose(seat: number, name: string, opts: ChooseOptions) {
  if (!game().gameID) return
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as { game?: string; map?: Record<string, ChooseOptions> } | null
    const map = v?.game === game().gameID ? v.map ?? {} : {}
    localStorage.setItem(LAST_KEY, JSON.stringify({ game: game().gameID, map: { ...map, [lastKey(seat, name)]: opts } }))
  } catch { /* 存不了就不沿用 */ }
}

interface Draft {
  title: string
  notes: string[]
  items: { seat: number; text: string }[]
}

export function OrderActions({ info }: { info: OrderInfo }) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [choosing, setChoosing] = useState(false)
  const online = useHost((s) => s.status === 'online')
  const room = useHost((s) => s.room)
  const messages = useHost((s) => s.messages)
  const players = useGame((s) => s.playersAssignedCharacters)
  const states = useGame((s) => s.playersStates)
  const alive = useGame((s) => s.playersIsAlive)
  const bluffs = useGame((s) => s.notPresentedGoodCharacters)
  if (!online) return null
  const stop = (e: React.PointerEvent | React.MouseEvent) => e.stopPropagation()

  // 首夜：爪牙信息、恶魔信息
  if (info.playerID === -2 || info.playerID === -3) {
    // 谁收什么信息的规则在 game/rules.ts
    const { items, notes, poppy } = firstNightInfo(info.playerID === -2 ? 'minion' : 'demon', { players, states, alive, bluffs })
    const ready = items.length > 0 && items.every((x) => room?.seats[x.seat]?.taken)
    const open = () => setDraft({ title: info.playerID === -2 ? t('发给爪牙：恶魔是谁') : t('发给恶魔：爪牙和伪装'), notes, items })
    return (
      <div onPointerDown={stop} onPointerUp={stop} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 5 }}>
        <button style={{ ...chip, opacity: ready ? 1 : 0.35 }} disabled={!ready} onClick={open}>{t('发到手机…')}</button>
        {!ready ? <span style={{ ...rounded(13, 600), opacity: 0.6 }}>{items.length ? t('有人还没入座') : poppy && info.playerID === -2 ? t('罂粟种植者在场，爪牙不知道恶魔是谁') : t('场上没有这类角色')}</span> : null}
        {draft ? <DraftSheet draft={draft} onClose={() => setDraft(null)} /> : null}
      </div>
    )
  }

  if (info.playerID < 0) return null
  const seat = info.playerID
  const taken = !!room?.seats[seat]?.taken
  // 只看这一晚（这个阶段）发的，新的一晚从头开始
  const last = lastMessageFor(messages, seat, room?.phase ?? '')
  const status = !taken ? t('没入座')
    : !last ? ''
    : messageStatus(last)

  const openChat = () => openWhisper(seat)
  const choose = () => setChoosing(true)

  return (
    <div onPointerDown={stop} onPointerUp={stop} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 5 }}>
      <button style={{ ...chip, opacity: taken ? 1 : 0.35 }} disabled={!taken} onClick={openChat}>{t('发信息')}</button>
      <button style={{ ...chip, opacity: taken ? 1 : 0.35 }} disabled={!taken} onClick={choose}>{t('让他选')}</button>
      {isGrimoireViewer(info.characterName) ? (
        <button style={{ ...chip, opacity: taken ? 1 : 0.35 }} disabled={!taken} onClick={() => confirmGrimoire(seat, info.characterName)}>{t('发魔典')}</button>
      ) : null}
      {status ?<span style={{ ...rounded(13, 700), opacity: 0.7 }}>{status}</span> : null}
      {last?.kind === 'choose' && last.picks?.length ? <MarkButtons seat={seat} info={info} picks={last.picks} /> : null}
      {choosing ? (
        <ChooseSheet
          seat={seat} name={info.characterName}
          guess={guessChoose(players[seat]?.ability ?? '', info.reminder)} remembered={rememberedChoose(seat, info.characterName)}
          onClose={() => setChoosing(false)}
        />
      ) : null}
    </div>
  )
}

/**
 * 玩家选好人以后，一键给他们放上这个角色的标记（投毒者的“中毒”、僧侣的“安全”）：按夜晚提示猜放哪个，
 * 都放上了就不显示
 */
function MarkButtons({ seat, info, picks }: { seat: number; info: OrderInfo; picks: number[] }) {
  const states = useGame((s) => s.playersStates)
  const reminders = useGame((s) => s.allReminders)
  const firstNight = useGame((s) => s.firstNightOrder)
  const role = useGame((s) => s.playersAssignedCharacters[seat])
  const name = info.characterName
  const own = reminders.filter((r) => r.from === name && !r.isGlobal)
  const marks = guessMarks({ id: role?.id, name }, info.reminder, own.map((r) => r.effect), firstNight)
  const has = (p: number, effect: string) => !!states[p]?.some((r) => r.from === name && r.effect === effect)
  const label = (list: number[]) => list.map((n) => t('{n}号', { n: n + 1 })).join(t('、'))
  return marks.flatMap(({ effect, pick, one }) => {
    const reminder = own.find((r) => r.effect === effect)
    if (!reminder) return []
    const button = (targets: number[]) => (
      <button
        key={`${effect}-${targets.join('-')}`}
        style={{ ...chip, background: 'var(--ink)', color: 'var(--mainbg)' }}
        onClick={() => addSeatReminder(targets, { ...reminder, playerId: seat })}
      >
        {t('给 {seats} 放上“{effect}”', { seats: label(targets), effect })}
      </button>
    )
    // 按顺序的：只放在第几个点的人身上
    if (pick !== undefined) return picks[pick] !== undefined && !has(picks[pick], effect) ? [button([picks[pick]])] : []
    // 其中一人：每个人一个按钮，说书人挑；放上了就都不显示
    if (one) return picks.some((p) => has(p, effect)) ? [] : picks.map((p) => button([p]))
    const missing = picks.filter((p) => !has(p, effect))
    return missing.length ? [button(missing)] : []
  })
}

/** 让他在手机上选：选几个人、几个角色，能选哪种角色，不能选自己、只选活的或死的、不能选上一晚的，可以不发动、附带一句话 */
function ChooseSheet({ seat, name, guess, remembered, onClose }: { seat: number; name: string; guess: ChooseOptions; remembered?: ChooseOptions; onClose: () => void }) {
  const compact = useCompact()
  // 这一局给这个座位发过就沿用上次的设置（说书人改过的不用每晚重调），没发过按能力猜
  const initial = remembered ?? guess
  const [opts, setOpts] = useState<ChooseOptions>(initial)
  const auto = (o: ChooseOptions) => isTextChoose(o)
    ? (name ? t('{name}：请发动你的能力，写下你的选择', { name }) : t('请发动你的能力，写下你的选择'))
    : name ? t('{name}：请选择 {what}', { name, what: chooseWhat(o) }) : t('请选择 {what}', { what: chooseWhat(o) })
  const [prompt, setPrompt] = useState(() => auto(initial))
  // 提示没改过就跟着设置变
  const [edited, setEdited] = useState(false)
  const update = (patch: Partial<ChooseOptions>) => {
    const next = { ...opts, ...patch }
    setOpts(next)
    if (!edited) setPrompt(auto(next))
  }
  const count = opts.count ?? 1
  const roles = opts.roles ?? 0
  const teams: string[] = opts.roleTeams ?? [...CHOOSE_TEAMS]
  // 人和角色都不选：让他打字回答，一定要写
  const textOnly = count === 0 && roles === 0
  const lastSeats = lastPicks(seat)
  const ready = !roles || teams.length > 0
  const toggleTeam = (team: string) => {
    const next = teams.includes(team) ? teams.filter((x) => x !== team) : CHOOSE_TEAMS.filter((x) => x === team || teams.includes(x))
    update({ roleTeams: next.length === CHOOSE_TEAMS.length ? undefined : next })
  }
  const send = () => {
    const o: ChooseOptions = {
      count, roles,
      roleTeams: roles ? opts.roleTeams : undefined,
      notSelf: count > 0 && opts.notSelf, aliveOnly: count > 0 && opts.aliveOnly, deadOnly: count > 0 && opts.deadOnly,
      notLast: count > 0 && opts.notLast, canSkip: opts.canSkip, withNote: textOnly || opts.withNote,
    }
    if (sendChoose(seat, o, prompt.trim() || auto(o))) { rememberChoose(seat, name, o); onClose() }
  }
  const label = (text: string) => <div style={rounded(16, 900)}>{text}</div>
  const toggle = (key: string, on: boolean | undefined, text: string, flip: () => void) => (
    <STChoice key={key} selected={!!on} onClick={flip}><span style={rounded(compact ? 16 : 17, 700)}>{text}</span></STChoice>
  )
  return (
    <Sheet open onClose={onClose} width="min(calc(100vw - 48px), 600px)" height="min(calc(100vh - 48px), 760px)">
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{ flex: 1, minHeight: 0, padding: compact ? '12px 16px 0' : '28px 28px 0', display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <STPageHeader title={t('让 {n}号 {name} 在手机上选', { n: seat + 1, name })} onClose={onClose} closeLabel={t('取消')} />
        <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ ...rounded(14, 600), opacity: 0.65 }}>
            {remembered ? t('沿用上次发给他的设置，可以改。结果显示在夜晚顺序这一行，并记进整局记录') : t('已按能力预先选好，可以改。结果显示在夜晚顺序这一行，并记进整局记录')}
          </div>
          {label(t('选几名玩家'))}
          <STChoiceRow options={[[0, t('不选')], [1, '1'], [2, '2'], [3, '3']]} value={count} onChange={(n) => update({ count: n })} />
          {label(t('选几个角色'))}
          <STChoiceRow options={[[0, t('不选')], [1, '1'], [2, '2']]} value={roles} onChange={(n) => update({ roles: n })} />
          {textOnly ? <div style={{ ...rounded(14, 700), lineHeight: 1.4 }}>{t('人和角色都不选：他在手机上打字回答，比如失忆者猜能力、巫师许愿')}</div> : null}
          {roles ? (
            <>
              {label(t('能选哪些角色'))}
              <div style={{ display: 'flex', gap: compact ? 8 : 10, flexWrap: 'wrap' }}>
                {CHOOSE_TEAMS.map((team) => toggle(team, teams.includes(team), chooseTeamLabel(team), () => toggleTeam(team)))}
              </div>
              {!teams.length ? <div style={{ ...rounded(14, 700), color: 'var(--warningRed)' }}>{t('至少选一种')}</div> : null}
            </>
          ) : null}
          {label(t('其他'))}
          <div style={{ display: 'flex', gap: compact ? 8 : 10, flexWrap: 'wrap' }}>
            {count ? toggle('self', opts.notSelf, t('不能选自己'), () => update({ notSelf: !opts.notSelf })) : null}
            {count ? toggle('alive', opts.aliveOnly, t('只能选活着的'), () => update({ aliveOnly: !opts.aliveOnly, deadOnly: false })) : null}
            {count ? toggle('dead', opts.deadOnly, t('只能选死了的'), () => update({ deadOnly: !opts.deadOnly, aliveOnly: false })) : null}
            {count ? toggle('last', opts.notLast, t('不能选上一晚选过的'), () => update({ notLast: !opts.notLast })) : null}
            {toggle('skip', opts.canSkip, t('可以不发动'), () => update({ canSkip: !opts.canSkip }))}
            {textOnly ? null : toggle('note', opts.withNote, t('可以附带一句话'), () => update({ withNote: !opts.withNote }))}
          </div>
          {count && opts.notLast ? (
            <div style={{ ...rounded(14, 700), opacity: 0.75 }}>
              {lastSeats.length ? t('上一晚他选了 {seats}，这次在他手机上变灰', { seats: lastSeats.map((n) => t('{n}号', { n: n + 1 })).join(t('、')) }) : t('上一晚他没有选过人')}
            </div>
          ) : null}
          {label(t('给他的提示'))}
          <PlainTextArea
            value={prompt}
            onChange={(text) => { setPrompt(text); setEdited(true) }}
            maxLength={300}
            style={{
              ...rounded(17, 700), width: '100%', padding: '10px 12px', borderRadius: 14, border: '2.5px solid var(--ink)',
              background: 'var(--paper)', color: 'var(--ink)', lineHeight: 1.4, outline: 'none', minHeight: '3.4em', flexShrink: 0,
            }}
          />
        </div>
        <div style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          <STChoice selected disabled={!ready} onClick={send} style={{ width: '100%' }}>
            <span style={rounded(18, 900)}>{t('发送')}</span>
          </STChoice>
        </div>
      </div>
    </Sheet>
  )
}

/** 给间谍、寡妇看魔典：发错人就全漏了，先确认一次 */
function confirmGrimoire(seat: number, characterName: string) {
  showAlert({
    title: t('把魔典发给 {n}号 {name}？', { n: seat + 1, name: characterName }),
    message: t('他会看到此刻魔典的全部内容，包括角色、死活、标记和恶魔伪装。要作假请先改魔典。天亮自动收回。'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('发魔典'), action: () => { sendGrimoire(seat) } },
    ],
  })
}

/** 预先写好的信息：每个人一条，说书人可以改，改完再发 */
function DraftSheet({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const compact = useCompact()
  const [texts, setTexts] = useState(() => draft.items.map((x) => x.text))
  const players = useGame((s) => s.playersAssignedCharacters)
  const states = useGame((s) => s.playersStates)
  // 有一行写到冒号就没了（比如疯子的伪装还没填），填好或者整条清空才能发
  const blank = texts.map((x) => !!x.trim() && hasBlankLine(x.trim()))
  const ready = texts.some((x) => x.trim()) && !blank.some(Boolean)
  const send = () => {
    const items = draft.items.map((x, i) => ({ seat: x.seat, text: texts[i].trim() })).filter((x) => x.text)
    if (sendTexts(items)) onClose()
  }
  return (
    <Sheet open onClose={onClose} width="min(calc(100vw - 48px), 600px)" height="min(calc(100vh - 48px), 720px)">
      <div
        data-tour="draft.sheet"
        onPointerDown={(e) => e.stopPropagation()}
        style={{ flex: 1, minHeight: 0, padding: compact ? '12px 16px 0' : '28px 28px 0', display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <STPageHeader title={draft.title} onClose={onClose} closeLabel={t('取消')} />
        <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {draft.notes.map((n) => (
            <div key={n} style={{ ...rounded(15, 700), lineHeight: 1.4, color: 'var(--warningRed)' }}>{n}</div>
          ))}
          <div style={{ ...rounded(14, 600), opacity: 0.65 }}>{t('已按场上情况写好，可以修改。清空的那条不发。')}</div>
          {draft.items.map((x, i) => (
            <div key={x.seat} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={rounded(16, 900)}>
                {t('{who} 会看到', { who: `${t('{n}号', { n: x.seat + 1 })}${players[x.seat]?.name ? ` ${players[x.seat].name}` : ''}${seatIs(players[x.seat], states[x.seat], '疯子') ? t('（疯子）') : ''}` })}
              </div>
              <PlainTextArea
                value={texts[i]}
                onChange={(text) => setTexts((v) => v.map((x, j) => (j === i ? text : x)))}
                maxLength={2000}
                style={{
                  ...rounded(17, 700), width: '100%', padding: '10px 12px', borderRadius: 14, border: '2.5px solid var(--ink)',
                  background: 'var(--paper)', color: 'var(--ink)', lineHeight: 1.4, outline: 'none', minHeight: '6.2em', flexShrink: 0,
                }}
              />
              {blank[i] ? <div style={{ ...rounded(14, 700), color: 'var(--warningRed)' }}>{t('有一行没填完，填好或整条清空后才能发送')}</div> : null}
            </div>
          ))}
        </div>
        <div style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          <STChoice selected disabled={!ready} onClick={send} style={{ width: '100%' }}>
            <span style={rounded(18, 900)}>{t('发送')}</span>
          </STChoice>
        </div>
      </div>
    </Sheet>
  )
}
