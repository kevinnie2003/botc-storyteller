// 夜晚顺序每一行下面的联机按钮：发信息、让他选（人和角色都不选就是让他打字回答），间谍和寡妇还能发魔典；首夜的爪牙信息和恶魔信息预先写好、改完再发
import { useEffect, useState } from 'react'
import { game, setGame, useGame } from '../game/store'
import type { Character, OrderInfo } from '../game/types'
import { makeLog } from '../game/log'
import { defaultCharacter } from '../game/types'
import { teamInk } from '../game/teams'
import { team2Int } from '../game/loadScript'
import { bluffLine, firstNightInfo, hasBlankLine, NO_BLUFFS, seatIs } from '../game/rules'
import { wakeIfTonight } from '../game/actions'
import { rounded, STChoice, STPageHeader } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { Sheet } from '../ui/Sheet'
import { useCompact } from '../ui/compact'
import { showAlert } from '../ui/Alert'
import { PlainTextArea } from '../ui/PlainTextArea'
import { infoMessages, lastMessageFor, lastPicks, messageStatus, openWhisper, sendChoose, sendGrimoire, sendTexts, useHost, type ChooseOptions, type InfoKind } from '../net/host'
import { ANY_COUNT, CHOOSE_TEAMS, abilityMarks, chooseTeamLabel, chooseWhat, guessMarks } from '../net/choose'
import { guessChoose } from '../net/guessChoose'
import { addSeatReminder, staleSeats, takeSeatReminder } from '../overlays/TagPicker'
import { isGrimoireViewer } from '../net/grimoire'
import { t } from '../i18n'
import { openNotepadWith } from '../overlays/Notepad'

const chip: React.CSSProperties = {
  ...rounded(14, 800), padding: '5px 12px', borderRadius: 999, background: 'var(--panel2)', color: 'var(--ink)', flexShrink: 0,
}

/** 每个座位上次“让他选”的设置（按这一局、座位、角色记），下一晚沿用。存 localStorage，刷新页面也还在 */
const LAST_KEY = 'ChooseLast'
const lastKey = (seat: number, name: string) => `${seat}|${name}`
/** guess 是按能力猜的默认：和上次发的时候猜的不一样了（更新后认得更准了）就不沿用，免得一直用着以前猜错的 */
function rememberedChoose(seat: number, name: string, guess: ChooseOptions): ChooseOptions | undefined {
  if (!game().gameID) return undefined
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as { game?: string; map?: Record<string, ChooseOptions & { guess?: string }> } | null
    const last = v?.game === game().gameID ? v.map?.[lastKey(seat, name)] : undefined
    return last?.guess === JSON.stringify(guess) ? last : undefined
  } catch { return undefined }
}
function rememberChoose(seat: number, name: string, opts: ChooseOptions, guess: ChooseOptions) {
  if (!game().gameID) return
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as { game?: string; map?: Record<string, ChooseOptions> } | null
    const map = v?.game === game().gameID ? v.map ?? {} : {}
    localStorage.setItem(LAST_KEY, JSON.stringify({ game: game().gameID, map: { ...map, [lastKey(seat, name)]: { ...opts, guess: JSON.stringify(guess) } } }))
  } catch { /* 存不了就不沿用 */ }
}

interface Draft {
  kind: InfoKind
  title: string
  notes: string[]
  items: { seat: number; text: string }[]
}

/** 关掉夜晚顺序里打开的“让他选”“发到手机”设置页（新手教程换步骤、点“帮我做”时用，免得盖着下一步） */
export function closeOrderSheets() {
  window.dispatchEvent(new Event(CLOSE_EVENT))
}
const CLOSE_EVENT = 'st-close-order-sheets'

/**
 * 不开房间（举设备给玩家看）时，首夜的爪牙信息、恶魔信息一键写进记事本。
 * 爪牙一起唤醒，写一份：恶魔是谁，爪牙不止一个时再写全部爪牙；恶魔和疯子各写一份
 */
function NotepadInfo({ kind, stop }: { kind: 'minion' | 'demon'; stop: (e: React.PointerEvent | React.MouseEvent) => void }) {
  const players = useGame((s) => s.playersAssignedCharacters)
  const states = useGame((s) => s.playersStates)
  const alive = useGame((s) => s.playersIsAlive)
  const bluffs = useGame((s) => s.notPresentedGoodCharacters)
  const { items, notes, poppy } = firstNightInfo(kind, { players, states, alive, bluffs })
  const seats = (list: number[]) => list.map((i) => t('{n}号', { n: i + 1 })).join(t('、'))
  const texts = kind === 'minion'
    ? (items.length ? [{ label: '', text: items[0].text.split('\n')[0] + (items.length > 1 ? '\n' + t('爪牙：{seats}', { seats: seats(items.map((x) => x.seat)) }) : '') }] : [])
    : items.map((x) => ({ label: items.length > 1 ? t('{n}号', { n: x.seat + 1 }) : '', text: x.text }))
  const dim: React.CSSProperties = { ...rounded(13, 600), color: 'color-mix(in srgb, currentColor 60%, transparent)' }
  return (
    <div onPointerDown={stop} onPointerUp={stop} onClick={stop} style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 5 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {texts.map((x, i) => (
          <button key={i} style={chip} onClick={() => openNotepadWith(x.text)}>
            {x.label ? t('{who} 写进记事本', { who: x.label }) : t('写进记事本')}
          </button>
        ))}
        {!texts.length ? <span style={dim}>{poppy && kind === 'minion' ? t('罂粟种植者在场，爪牙不知道恶魔是谁') : t('场上没有这类角色')}</span> : null}
      </div>
      {texts.length ? notes.map((n, i) => <span key={i} style={dim}>{n}</span>) : null}
    </div>
  )
}

export function OrderActions({ info }: { info: OrderInfo }) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [choosing, setChoosing] = useState(false)
  useEffect(() => {
    const close = () => { setDraft(null); setChoosing(false) }
    window.addEventListener(CLOSE_EVENT, close)
    return () => window.removeEventListener(CLOSE_EVENT, close)
  }, [])
  const online = useHost((s) => s.status === 'online')
  const room = useHost((s) => s.room)
  const messages = useHost((s) => s.messages)
  const players = useGame((s) => s.playersAssignedCharacters)
  const states = useGame((s) => s.playersStates)
  const alive = useGame((s) => s.playersIsAlive)
  const bluffs = useGame((s) => s.notPresentedGoodCharacters)
  const firstNight = useGame((s) => s.firstNightOrder)
  const stop = (e: React.PointerEvent | React.MouseEvent) => e.stopPropagation()
  // 没开房间（断线重连时房间还在，按钮留着、变灰）
  if (!room) return info.playerID === -2 || info.playerID === -3 ? <NotepadInfo kind={info.playerID === -2 ? 'minion' : 'demon'} stop={stop} /> : null

  // 首夜：爪牙信息、恶魔信息
  if (info.playerID === -2 || info.playerID === -3) {
    // 谁收什么信息的规则在 game/rules.ts
    const kind: InfoKind = info.playerID === -2 ? 'minion' : 'demon'
    const { items, notes, poppy } = firstNightInfo(kind, { players, states, alive, bluffs })
    const seated = items.length > 0 && items.every((x) => room.seats[x.seat]?.taken)
    const ready = online && seated
    // 发过了：每个人读了没有
    const sent = infoMessages(messages, kind, room.phase)
    const latest = new Map(sent.map((m) => [m.seat, m]))
    const status = [...latest].sort(([a], [b]) => a - b).map(([seat, m]) => `${t('{n}号', { n: seat + 1 })} ${messageStatus(m)}`).join(t('，'))
    const open = () => setDraft({ kind, title: info.playerID === -2 ? t('发给爪牙：恶魔是谁') : t('发给恶魔：爪牙和伪装'), notes, items })
    return (
      <div onPointerDown={stop} onPointerUp={stop} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 5 }}>
        <button style={{ ...chip, opacity: ready ? 1 : 0.35 }} disabled={!ready} onClick={open}>{sent.length ? t('再发一次…') : t('发到手机…')}</button>
        {status ? <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 70%, transparent)' }}>{status}</span> : null}
        {!seated ? <span style={{ ...rounded(13, 600), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{items.length ? t('有人还没入座') : poppy && info.playerID === -2 ? t('罂粟种植者在场，爪牙不知道恶魔是谁') : t('场上没有这类角色')}</span> : null}
        {draft ? <DraftSheet draft={draft} info={info} onClose={() => setDraft(null)} /> : null}
      </div>
    )
  }

  if (info.playerID < 0) return null
  const seat = info.playerID
  const taken = !!room.seats[seat]?.taken
  const can = taken && online
  // 只看这一晚（这个阶段）发的，新的一晚从头开始
  const last = lastMessageFor(messages, seat, room.phase)
  const status = !taken ? t('没入座')
    : !last ? ''
    : messageStatus(last)

  const openChat = () => openWhisper(seat)
  const choose = () => setChoosing(true)
  const guess = guessChoose(players[seat]?.ability ?? '', info.reminder, firstNight)

  return (
    <div onPointerDown={stop} onPointerUp={stop} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 5 }}>
      <button style={{ ...chip, opacity: can ? 1 : 0.35 }} disabled={!can} onClick={openChat}>{t('发信息')}</button>
      <button style={{ ...chip, opacity: can ? 1 : 0.35 }} disabled={!can} onClick={choose}>{t('让他选')}</button>
      {isGrimoireViewer(info.characterName, players[seat]?.ability, info.reminder) ? (
        <button style={{ ...chip, opacity: can ? 1 : 0.35 }} disabled={!can} onClick={() => confirmGrimoire(seat, info.characterName)}>{t('发魔典')}</button>
      ) : null}
      {status ?<span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 70%, transparent)' }}>{status}</span> : null}
      {last?.kind === 'choose' && last.picks?.length ? <MarkButtons seat={seat} info={info} picks={last.picks} /> : null}
      {choosing ? (
        <ChooseSheet
          info={info} seat={seat} name={info.characterName}
          guess={guess} remembered={rememberedChoose(seat, info.characterName, guess)}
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
  const alive = useGame((s) => s.playersIsAlive)
  const reminders = useGame((s) => s.allReminders)
  const firstNight = useGame((s) => s.firstNightOrder)
  const characters = useGame((s) => s.characters)
  const role = useGame((s) => s.playersAssignedCharacters[seat])
  const name = info.characterName
  const own = reminders.filter((r) => r.from === name && !r.isGlobal)
  const card = role?.name === name ? role : characters.find((c) => c.name === name)
  const guessed = guessMarks({ id: role?.id, name }, info.reminder, own.map((r) => r.effect), firstNight)
  // 剧本没写这个标记（很多中文自制剧本的角色不带标记）、提示里也没写：从能力原文认，标记现做一个
  const marks = guessed.length ? guessed : abilityMarks(card?.ability ?? '', firstNight).map((effect) => ({ effect, pick: undefined, one: false }))
  const has = (p: number, effect: string) => !!states[p]?.some((r) => r.from === name && r.effect === effect)
  const label = (list: number[]) => list.map((n) => t('{n}号', { n: n + 1 })).join(t('、'))
  // 这个角色的标记还留在以前选的人身上（投毒者换了人）：给一个按钮拿掉
  const stale = [...new Set(marks.map((m) => m.effect))].flatMap((effect) => {
    const old = staleSeats({ playersStates: states, playersIsAlive: alive }, { from: name, effect, playerId: seat }).filter((p) => !picks.includes(p))
    return old.length ? [(
      <button key={`old-${effect}`} style={chip} onClick={() => takeSeatReminder(old, { from: name, effect, playerId: seat })}>
        {t('移除 {seats} 的“{effect}”', { seats: label(old), effect })}
      </button>
    )] : []
  })
  const add = marks.flatMap(({ effect, pick, one }) => {
    const reminder = own.find((r) => r.effect === effect)
      ?? (guessed.length ? undefined : { from: name, effect, team: card ? team2Int(card.team) : 3, isGlobal: false, playerId: seat, isReversed: false })
    if (!reminder) return []
    const button = (targets: number[]) => (
      <button
        key={`${effect}-${targets.join('-')}`}
        style={{ ...chip, background: 'var(--ink)', color: 'var(--paper)' }}
        onClick={() => addSeatReminder(targets, { ...reminder, playerId: seat })}
      >
        {t('给 {seats} 加上“{effect}”', { seats: label(targets), effect })}
      </button>
    )
    // 按顺序的：只放在第几个点的人身上
    if (pick !== undefined) return picks[pick] !== undefined && !has(picks[pick], effect) ? [button([picks[pick]])] : []
    // 其中一人：每个人一个按钮，说书人挑；放上了就都不显示
    if (one) return picks.some((p) => has(p, effect)) ? [] : picks.map((p) => button([p]))
    const missing = picks.filter((p) => !has(p, effect))
    return missing.length ? [button(missing)] : []
  })
  return [...add, ...stale]
}

/** 让他在手机上选：选几个人、几个角色，能选哪种角色，不能选自己、只选活的或死的、不能选上一晚的，可以不发动、附带一句话 */
function ChooseSheet({ info, seat, name, guess, remembered, onClose }: { info: OrderInfo; seat: number; name: string; guess: ChooseOptions; remembered?: ChooseOptions; onClose: () => void }) {
  const compact = useCompact()
  // 这一局给这个座位发过就沿用上次的设置（说书人改过的不用每晚重调），没发过按能力猜
  const initial = remembered ?? guess
  const [opts, setOpts] = useState<ChooseOptions>(initial)
  // 附带的说明：手机上大标题已经写了“请选 1 名玩家”，默认空着；不带角色名（认知覆盖这类板子写了会露馅）
  const [prompt, setPrompt] = useState('')
  const update = (patch: Partial<ChooseOptions>) => setOpts((o) => ({ ...o, ...patch }))
  const count = opts.count ?? 1
  const roles = opts.roles ?? 0
  const teams: string[] = opts.roleTeams ?? [...CHOOSE_TEAMS]
  // 人和角色都不选：让他打字回答，一定要写
  const textOnly = count === 0 && roles === 0
  const lastSeats = lastPicks(seat, !!opts.notUsed)
  // 最多选几个才有“少选”一说
  const many = count > 1 || roles > 1
  const ready = !roles || teams.length > 0
  const toggleTeam = (team: string) => {
    const next = teams.includes(team) ? teams.filter((x) => x !== team) : CHOOSE_TEAMS.filter((x) => x === team || teams.includes(x))
    update({ roleTeams: next.length === CHOOSE_TEAMS.length ? undefined : next })
  }
  const final: ChooseOptions = {
    count, roles, fewer: many && (opts.fewer || count >= ANY_COUNT), oneEach: roles > 1 && opts.oneEach,
    roleTeams: roles ? opts.roleTeams : undefined,
    notSelf: count > 0 && opts.notSelf, aliveOnly: count > 0 && opts.aliveOnly, deadOnly: count > 0 && opts.deadOnly,
    notLast: count > 0 && opts.notLast, notUsed: count > 0 && opts.notUsed, canSkip: opts.canSkip, withNote: textOnly || opts.withNote,
  }
  const send = () => {
    // 发之前先算唤醒了这一行，记录里“被唤醒”排在“发给几号”前面
    wakeIfTonight(info)
    if (sendChoose(seat, final, prompt.trim())) { rememberChoose(seat, name, final, guess); onClose() }
  }
  // 手机上会看到的规矩，预览里列出来
  const rules = [
    final.notSelf ? t('不能选自己') : '',
    final.aliveOnly ? t('只能选活着的') : final.deadOnly ? t('只能选死了的') : '',
    final.notUsed && lastSeats.length ? t('以前选过的变灰') : final.notLast && lastSeats.length ? t('上一晚选过的变灰') : '',
    roles && opts.roleTeams ? t('角色只能从{teams}里选', { teams: opts.roleTeams.map(chooseTeamLabel).join(t('、')) }) : '',
    final.oneEach ? t('每种类型只能选一个') : '',
    final.canSkip ? t('可以不发动') : '',
    final.withNote && !textOnly ? t('可以附带一句话') : '',
  ].filter(Boolean)
  const heading = (text: string) => <div style={{ ...rounded(14, 800), opacity: 0.6, margin: '2px 2px -4px' }}>{text}</div>
  const divider: React.CSSProperties = { borderTop: '1.5px solid color-mix(in srgb, var(--ink) 15%, transparent)' }
  return (
    <Sheet open onClose={onClose} width="min(calc(100vw - 48px), 560px)" height="min(calc(100vh - 48px), 780px)">
      <div
        data-tour="choose.sheet"
        onPointerDown={(e) => e.stopPropagation()}
        style={{ flex: 1, minHeight: 0, padding: compact ? '12px 16px 0' : '28px 28px 0', display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <STPageHeader title={t('让 {n}号 {name} 选', { n: seat + 1, name })} onClose={onClose} closeLabel={t('取消')} />
        <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 4 }}>
          {/* 他手机上看到的样子 */}
          <div style={{ border: '2.5px dashed color-mix(in srgb, var(--ink) 45%, transparent)', borderRadius: 16, padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 4, textAlign: 'center' }}>
            <div style={{ ...rounded(12, 800), opacity: 0.5 }}>{t('他手机上看到')}</div>
            <div style={rounded(21, 900)}>{textOnly ? t('说书人请你发动能力') : t('请选 {what}', { what: chooseWhat(final) })}</div>
            {prompt.trim() ? <div style={{ ...rounded(15, 600), opacity: 0.8, whiteSpace: 'pre-wrap' }}>{prompt.trim()}</div> : null}
            {/* 没有限制也占着这一行，开关时下面的内容不跳 */}
            <div style={{ ...rounded(13, 700), opacity: 0.6, minHeight: '1.3em' }}>{rules.length ? rules.join(' · ') : t('没有别的限制')}</div>
          </div>
          <div style={{ ...rounded(13, 600), opacity: 0.55, margin: '0 2px' }}>
            {remembered ? t('沿用上次发给他的设置') : t('已按能力选好，可以修改')}
          </div>

          {heading(t('他要选'))}
          <div style={choosePanel}>
            <div style={chooseLine}>
              <span style={{ ...rounded(16, 800), flex: 1 }}>{t('玩家')}</span>
              <Segments options={[[0, t('不选')], ...numbers(count), [ANY_COUNT, t('任意')]]} value={count} onChange={(n) => update({ count: n })} />
            </div>
            <div style={{ ...chooseLine, ...divider }}>
              <span style={{ ...rounded(16, 800), flex: 1 }}>{t('角色')}</span>
              <Segments options={[[0, t('不选')], ...numbers(roles)]} value={roles} onChange={(n) => update({ roles: n })} />
            </div>
            {roles ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 0 10px' }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {CHOOSE_TEAMS.map((team) => (
                    <STChoice key={team} selected={teams.includes(team)} onClick={() => toggleTeam(team)} style={{ padding: '5px 11px', borderRadius: 999 }}>
                      <span style={rounded(14, 800)}>{chooseTeamLabel(team)}</span>
                    </STChoice>
                  ))}
                </div>
                {!teams.length ? <div style={{ ...rounded(13, 700), color: 'var(--warningRed)' }}>{t('至少选一种')}</div> : null}
              </div>
            ) : null}
            {roles > 1 ? (
              <CheckRow style={divider} on={!!opts.oneEach} title={t('每种类型只能选一个')} hint={t('再点同类型的会替换前一个')} onClick={() => update({ oneEach: !opts.oneEach })} />
            ) : null}
            {many && count < ANY_COUNT ? (
              <CheckRow style={divider} on={!!opts.fewer} title={t('可以少选')} hint={t('不勾就要选满才能确认')} onClick={() => update({ fewer: !opts.fewer })} />
            ) : null}
            {textOnly ? (
              <div style={{ ...rounded(14, 600), opacity: 0.7, lineHeight: 1.4, padding: '0 0 10px' }}>{t('都不选：他在手机上打字回答，比如失忆者猜能力、巫师许愿')}</div>
            ) : null}
          </div>

          {count ? (
            <>
              {heading(t('能选谁'))}
              <div style={choosePanel}>
                <div style={chooseLine}>
                  <Segments
                    options={[['all', t('都能选')], ['alive', t('活着的')], ['dead', t('死了的')]]}
                    value={opts.aliveOnly ? 'alive' : opts.deadOnly ? 'dead' : 'all'}
                    onChange={(v) => update({ aliveOnly: v === 'alive', deadOnly: v === 'dead' })}
                    stretch
                  />
                </div>
                <CheckRow style={divider} on={!!opts.notSelf} title={t('不能选自己')} onClick={() => update({ notSelf: !opts.notSelf })} />
                <CheckRow
                  style={divider} on={!!opts.notLast} title={t('不能选上一晚选过的')}
                  hint={opts.notLast ? (lastSeats.length ? t('上一晚他选了 {seats}，这次在他手机上变灰', { seats: lastSeats.map((n) => t('{n}号', { n: n + 1 })).join(t('、')) }) : t('上一晚他没有选过人')) : undefined}
                  onClick={() => update({ notLast: !opts.notLast, notUsed: false })}
                />
                <CheckRow
                  style={divider} on={!!opts.notUsed} title={t('不能选以前选过的')}
                  hint={opts.notUsed ? (lastSeats.length ? t('以前他选过 {seats}，这次在他手机上变灰', { seats: lastSeats.map((n) => t('{n}号', { n: n + 1 })).join(t('、')) }) : t('以前他没有选过人')) : undefined}
                  onClick={() => update({ notUsed: !opts.notUsed, notLast: false })}
                />
              </div>
            </>
          ) : null}

          {heading(t('他还可以'))}
          <div style={choosePanel}>
            <CheckRow on={!!opts.canSkip} title={t('这次不发动')} hint={t('手机上多一个“这次不发动”按钮')} onClick={() => update({ canSkip: !opts.canSkip })} />
            {textOnly ? null : (
              <CheckRow style={divider} on={!!opts.withNote} title={t('附带一句话')} hint={t('选好后可以写一句话给你')} onClick={() => update({ withNote: !opts.withNote })} />
            )}
          </div>

          {heading(t('给他的说明（可不填）'))}
          <PlainTextArea
            value={prompt}
            onChange={setPrompt}
            maxLength={300}
            placeholder={t('写在标题下面，比如：今晚只能选你的邻座')}
            style={{
              ...rounded(16, 600), width: '100%', padding: '10px 12px', borderRadius: 14, border: '1px solid var(--line)',
              background: 'var(--paper)', color: 'var(--ink)', lineHeight: 1.4, outline: 'none', minHeight: '3.2em', flexShrink: 0,
            }}
          />
        </div>
        <div style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          <STChoice selected disabled={!ready} onClick={send} style={{ width: '100%', padding: '11px 14px' }}>
            <span style={rounded(18, 900)}>{t('发给 {n}号', { n: seat + 1 })}</span>
          </STChoice>
        </div>
      </div>
    </Sheet>
  )
}

/** 选几个的格子：1 到 4，猜出来更多的（比如五名）把第一格换掉，一行放得下 */
const numbers = (value: number): [number, string][] => (value > 4 && value < ANY_COUNT ? [2, 3, 4, value] : [1, 2, 3, 4]).map((n) => [n, `${n}`])

const choosePanel: React.CSSProperties = {
  background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 16, padding: '0 14px', display: 'flex', flexDirection: 'column',
}
const chooseLine: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0' }

/** 一排连在一起的分段按钮（选几个、能选谁）。stretch：占满一行 */
function Segments<T>({ options, value, onChange, stretch }: { options: [T, string][]; value: T; onChange: (v: T) => void; stretch?: boolean }) {
  return (
    <div style={{ display: 'flex', borderRadius: 12, overflow: 'hidden', flexShrink: 0, ...(stretch ? { flex: 1 } : {}) }}>
      {options.map(([v, label], i) => {
        const on = v === value
        return (
          <button
            key={i}
            onClick={() => onChange(v)}
            style={{
              ...rounded(15, 800), flex: '1 0 auto', minWidth: 38, padding: '6px 8px', whiteSpace: 'nowrap',
              background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
              borderLeft: i ? '1px solid var(--line)' : 'none', transition: 'background .15s, color .15s',
            }}
          >{label}</button>
        )
      })}
    </div>
  )
}

/** 一行开关：左边说明，右边圆圈打勾，整行都能点 */
function CheckRow({ on, title, hint, onClick, style }: { on: boolean; title: string; hint?: string; onClick: () => void; style?: React.CSSProperties }) {
  return (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', padding: '11px 0', color: 'var(--ink)', ...style }}>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={rounded(16, 700)}>{title}</span>
        {hint ? <span style={{ ...rounded(13, 600), color: 'color-mix(in srgb, currentColor 60%, transparent)', lineHeight: 1.3 }}>{hint}</span> : null}
      </span>
      <span style={{
        width: 26, height: 26, borderRadius: 999, boxSizing: 'border-box', border: on ? 'none' : '2px solid var(--muted)', flexShrink: 0,
        background: on ? 'var(--ink)' : 'transparent', color: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {on ? <SFIcon name="checkmark" size={13} weight="bold" /> : null}
      </span>
    </button>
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

/** 还没选恶魔伪装就要发恶魔信息：在这一页点着选，不用关掉去魔典里选（2026-12-21） */
function BluffPicker({ bluffs, onChange }: { bluffs: Character[]; onChange: (next: Character[]) => void }) {
  const players = useGame((s) => s.playersAssignedCharacters)
  const playable = useGame((s) => s.playableCharacters)
  const inPlay = new Set(players.map((c) => c.name))
  const list = playable.filter((c) => (c.team === 'townsfolk' || c.team === 'outsider') && c.name && !inPlay.has(c.name))
  const chosen = bluffs.map((c) => c.name)
  if (!list.length) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', borderRadius: 14, background: 'var(--panel2)', flexShrink: 0 }}>
      <span style={rounded(15, 800)}>{t('选恶魔伪装（{n}/3）', { n: chosen.length })}</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {list.map((c) => {
          const on = chosen.includes(c.name)
          const full = !on && chosen.length >= 3
          return (
            <button
              key={c.name} disabled={full} aria-pressed={on}
              onClick={() => onChange(on ? bluffs.filter((x) => x.name !== c.name) : [...bluffs, c])}
              style={{ ...rounded(15, 800), padding: '7px 11px', borderRadius: 10, background: on ? 'var(--ink)' : 'var(--paper)', color: on ? 'var(--paper)' : teamInk(c.team), opacity: full ? 0.35 : 1 }}
            >{c.name}</button>
          )
        })}
      </div>
    </div>
  )
}

/** 预先写好的信息：每个人一条，说书人可以改，改完再发 */
function DraftSheet({ draft, info, onClose }: { draft: Draft; info: OrderInfo; onClose: () => void }) {
  const compact = useCompact()
  const [texts, setTexts] = useState(() => draft.items.map((x) => x.text))
  const players = useGame((s) => s.playersAssignedCharacters)
  const states = useGame((s) => s.playersStates)
  // 有一行写到冒号就没了（比如疯子的伪装还没填），填好或者整条清空才能发
  const blank = texts.map((x) => !!x.trim() && hasBlankLine(x.trim()))
  const noBluffs = texts.some((x) => x.includes(NO_BLUFFS))
  const ready = texts.some((x) => x.trim()) && !blank.some(Boolean) && !noBluffs
  const bluffs = useGame((s) => s.notPresentedGoodCharacters).filter((c) => c.name)
  // 打开时还没选伪装的，选的那一栏一直留着（选错了能改）
  const [picking] = useState(draft.kind === 'demon' && noBluffs)
  const pickBluffs = (next: Character[]) => {
    const before = bluffLine(bluffs), after = bluffLine(next)
    setGame({ notPresentedGoodCharacters: [0, 1, 2].map((i) => next[i] ?? defaultCharacter) })
    setTexts((v) => v.map((x) => x.split('\n').map((l) => (l === before ? after : l)).join('\n')))
  }
  const send = () => {
    const items = draft.items.map((x, i) => ({ seat: x.seat, text: texts[i].trim() })).filter((x) => x.text)
    if (picking && bluffs.length) {
      setGame((s) => ({
        allLogs: [...s.allLogs, ...bluffs.map((c) => makeLog({ message: '', messager: 0, source: '说书人', type: 13, playerCharacters: [c.name], playerTeams: [team2Int(c.team)] }))], // i18n-ignore 记录的字段是数据
      }))
    }
    // 发了就算唤醒了这一行，和“让他选”一样；记录里“被唤醒”排在“发给几号”前面
    wakeIfTonight(info)
    if (sendTexts(items, draft.kind)) onClose()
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
          {picking ? <BluffPicker bluffs={bluffs} onChange={pickBluffs} /> : null}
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
                  ...rounded(17, 700), width: '100%', padding: '10px 12px', borderRadius: 14, border: '1px solid var(--line)',
                  background: 'var(--paper)', color: 'var(--ink)', lineHeight: 1.4, outline: 'none', minHeight: '6.2em', flexShrink: 0,
                }}
              />
              {texts[i].includes(NO_BLUFFS) ? <div style={{ ...rounded(14, 700), color: 'var(--warningRed)' }}>{t('选好恶魔伪装后才能发送')}</div> : null}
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
