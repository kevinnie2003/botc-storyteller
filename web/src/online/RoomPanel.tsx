// 三叉戟联机（说书人这边）：开房间、看谁入座、私聊、把角色发到手机（可以只发给一个人）、关房间
import { Fragment, useEffect, useRef, useState } from 'react'
import { chatStamps, chatTimeText, listTimeText } from './gameTime'
import { PhaseDivider } from './PhaseDivider'
import { SendingBubbles } from './SendingBubbles'
import { createPortal } from 'react-dom'
import { wakeIfTonight } from '../game/actions'
import { useGame } from '../game/store'
import { NUMBER_WORDS, useSettings } from '../settings/store'
import { Sheet } from '../ui/Sheet'
import { showAlert } from '../ui/Alert'
import { SFIcon } from '../ui/SFIcon'
import { useCompact } from '../ui/compact'
import { mono, rounded, STChoice, STPageHeader, STRow, STSection } from '../ui/kit'
import { CachedImage } from '../ui/CachedImage'
import { LazyAvatar } from '../account/LazyAvatar'
import { useAccount } from '../net/account'
// 邀请好友：点开才下载
const InviteFriends = lazyPart(() => import('../account/Friends').then((m) => m.InviteFriends))
import { answerGroupAsk, changedRoleSeats, closeRoom, deleteGroup, kickSeat, kickSpectator, lastRoleFor, markWhispersRead, messageStatus, openGroupChat, openRoom, openWatchChat, sayToWatchers, roomElsewhere, takeRoom, openWhisper, closeWhisper, closeWhisperList, roleInfo, saveGroup, sayInGroup, sendRoles, sendText, setShareSeats, setWatchGrimoire, syncHostPush, useHost, whisperText } from '../net/host'
import { useDraft, useSeatDraft } from './drafts'
import { NightNote, useNightText } from './NightAI'
import { nightSent } from '../ai/nightAuto'
import { chooseWhat, isTextChoose } from '../net/choose'
import type { GroupInfo, RoomInfo, RoomMessage, Whisper } from '../net/protocol'
import type { Character } from '../game/types'
import { uuid } from '../game/uuid'
import { PlainTextArea } from '../ui/PlainTextArea'
import { relayURL } from '../net/relay'
import { useNav } from '../nav'
import { askPermission, pushState, type PushState } from '../net/push'
import { lazyPart } from '../ui/lazyPart'
import { t } from '../i18n'
import { absentNames, teamInk } from '../game/teams'
import { SITE } from '../site'
import { useAISettings, VoiceSettings } from '../ai/providers'
import { allowPrivateTalk } from './talkSync'


export function RoomPanel() {
  const open = useHost((s) => s.showPanel)
  const close = () => useHost.setState({ showPanel: false, chatSeat: -1, chatList: false })
  return (
    <Sheet open={open} onClose={close} width="min(calc(100vw - 48px), 720px)">
      {open ? <RoomContent onClose={close} /> : null}
    </Sheet>
  )
}

/** 号码圈（2026-12-19 改版）：浅浅的阵营色底，号码用阵营色 */
const seatInk = (team: string) => (team ? teamInk(team) : 'var(--ink)')
const seatTint = (team: string) => `color-mix(in srgb, ${seatInk(team)} 16%, var(--paper))`


function RoomContent({ onClose }: { onClose: () => void }) {
  const compact = useCompact()
  const code = useHost((s) => s.code)
  const status = useHost((s) => s.status)
  const room = useHost((s) => s.room)
  const error = useHost((s) => s.error)
  const dealt = useHost((s) => s.dealt)
  const players = useGame((s) => s.playersAssignedCharacters)
  const demo = useNav((s) => s.demo)
  const [dealing, setDealing] = useState(() => {
    const h = useHost.getState()
    return !!h.openDeal && !!h.room?.seats.some((s) => s.taken)
  })
  useEffect(() => { useHost.setState({ openDeal: false }) }, [])
  // 从小镇的按钮直接进来的：发完、关掉都回小镇，不停在联机面板
  const [direct] = useState(dealing)
  /** 正在给哪个座位另挑角色（-1 是没有） */
  const [pickSeat, setPickSeat] = useState(-1)
  /** 正在和哪个座位私信（-1 是没打开） */
  const chatSeat = useHost((s) => s.chatSeat)
  const chatList = useHost((s) => s.chatList)
  /** 正在拉群（new）或者改哪个群 */
  const [editing, setEditing] = useState<GroupInfo | 'new' | null>(null)
  const openGroup = useHost((s) => s.openGroup)
  const openWatch = useHost((s) => s.openWatch)
  const changed = new Set(changedRoleSeats(dealt, players, room))
  const [copied, setCopied] = useState(false)
  // 登录了账号的说书人能邀请好友进这个房间（推送到好友手机上）
  const signedIn = useAccount((s) => !!s.token)
  const [inviting, setInviting] = useState(false)
  // 这一局的房间开在另一台设备上（同一个账号）：可以接过来
  const [elsewhere, setElsewhere] = useState('')
  useEffect(() => {
    if (code) return
    let alive = true
    void roomElsewhere().then((r) => { if (alive) setElsewhere(r?.code ?? '') })
    return () => { alive = false }
  }, [code])

  // 只给房间号，不给链接：从链接点进来打开的是微信或 Safari，不是主屏幕的三叉戟（iPhone 上两边存储不通，收不到通知）
  const copy = () => {
    if (!code) return
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }

  const confirmClose = () => showAlert({
    title: t('关闭房间？'),
    message: t('所有玩家会被移出房间，重新开房间后要输入新的房间号。'),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('关闭'), role: 'destructive', action: closeRoom }],
  })

  const seats = room?.seats ?? []
  const joined = seats.filter((s) => s.taken).length
  // 人坐齐了，房间号和通知收成一行，把地方留给座位；想再看点一下展开
  const everyoneIn = seats.length > 0 && joined === seats.length
  const [unfolded, setUnfolded] = useState(false)
  const folded = everyoneIn && !unfolded
  const canDeal = joined > 0 && !players.some((p) => !p.name)
  // 还有人没收到角色，或者有人的角色变了：底下的“发角色”用实心的
  const toDeal = canDeal && (changed.size > 0 || seats.some((s, i) => s.taken && !dealt[i]))

  return (
    <div style={{ flex: 1, minHeight: 0, padding: compact ? '12px 16px 0' : '28px 28px 0', display: 'flex', flexDirection: 'column', gap: compact ? 12 : 18 }}>
      <STPageHeader title={t('联机房间')} onClose={onClose} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: compact ? 20 : 26, paddingBottom: 30 }}>
        {!code ? (
          <STSection title={t('线下联机')}>
            <STRow title={t('夜里用手机发信息')} hint={t('玩家用手机打开联机网址，输入房间号，选座位。夜里在夜晚顺序里点“发信息”“让他选”，信息直接显示在他的手机上。')} />
            {!relayURL() ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{t('联机功能暂时不能用')}</div> : null}
            {error ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{error}</div> : null}
            {elsewhere ? (
              <STRow title={t('这一局的房间 {code} 在另一台设备上', { code: elsewhere })} hint={t('接管后那台会断开，玩家不用重新进。')}>
                <div style={{ display: 'flex' }}>
                  <STChoice selected disabled={status === 'connecting'} onClick={() => { void takeRoom() }}>
                    <span style={rounded(16, 800)}>{status === 'connecting' ? t('正在接管…') : t('接管')}</span>
                  </STChoice>
                </div>
              </STRow>
            ) : null}
            <div data-tour="room.open" style={{ alignSelf: 'flex-start' }}>
              <STChoice selected={!elsewhere} disabled={status === 'connecting' || players.length === 0} onClick={() => { void openRoom() }}>
                <span style={rounded(17, 800)}>{status === 'connecting' && !elsewhere ? t('正在开房间…') : elsewhere ? t('开一个新房间') : t('开房间')}</span>
              </STChoice>
            </div>
            {players.length === 0 ? <div style={{ ...rounded(15), opacity: 0.6 }}>{t('先在“配版”上面定好玩家人数')}</div> : null}
            {/* 教程的演示局里就不用提教程了 */}
            {demo ? null : (
              <div style={{ ...rounded(14), opacity: 0.6 }}>{t('第一次用可以在新手教程里选“玩家用手机接收信息”，先用演示玩家走一遍。')}</div>
            )}
          </STSection>
        ) : (
          <>
            {folded ? (
              <button data-tour="room.code" onClick={() => setUnfolded(true)} style={{
                display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '8px 14px', borderRadius: 14, border: '1px solid var(--line)', color: 'var(--ink)', textAlign: 'left', flexShrink: 0,
              }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', flexShrink: 0, background: status === 'online' ? '#34c759' : '#ff9f0a' }} />
                <span style={{ ...mono(20, 900), letterSpacing: 2 }}>{code}</span>
                <span style={{ ...rounded(14, 700), flex: 1, minWidth: 0, color: 'color-mix(in srgb, currentColor 70%, transparent)' }}>
                  {status === 'online' ? t('{n} 人都入座了', { n: joined }) : t('正在重连…')}{pushState() === 'default' ? ` · ${t('通知未开启')}` : ''}
                </span>
                <SFIcon name="chevron.down" size={14} weight="bold" style={{ flexShrink: 0 }} />
              </button>
            ) : (
            <>
            <STSection title={t('房间号')}>
              <div data-tour="room.code" style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                <div style={{ ...mono(compact ? 44 : 56, 900), letterSpacing: 8 }}>{code}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 200 }}>
                  <span style={{ ...rounded(15, 700) }}>
                    <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', marginRight: 6, background: status === 'online' ? '#34c759' : '#ff9f0a' }} />
                    {status === 'online' ? t('{joined}/{total} 人入座', { joined, total: seats.length }) : t('正在重连…')}
                  </span>
                  <span style={{ ...rounded(15), color: 'color-mix(in srgb, currentColor 70%, transparent)', wordBreak: 'break-all' }}>{t('玩家打开 {url}，输入房间号', { url: SITE })}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <STChoice selected={false} onClick={copy}>
                  <span style={rounded(16, 800)}>{copied ? t('已复制') : t('复制房间号')}</span>
                </STChoice>
                {signedIn ? (
                  <STChoice selected={inviting} onClick={() => setInviting(!inviting)}>
                    <span style={rounded(16, 800)}>{t('邀请好友')}</span>
                  </STChoice>
                ) : null}
              </div>
              {inviting && code ? <InviteFriends code={code} /> : null}
            </STSection>

            <HostPush />
            {everyoneIn ? (
              <button onClick={() => setUnfolded(false)} style={{ ...rounded(14, 800), display: 'flex', alignItems: 'center', gap: 4, alignSelf: 'flex-start', color: 'var(--ink)', padding: '4px 0' }}>
                {t('收起')}<SFIcon name="chevron.up" size={12} weight="bold" />
              </button>
            ) : null}
            </>
            )}

            <STSection title={t('座位')}>
              {seats.length === 0 ? <div style={{ ...rounded(15), opacity: 0.6 }}>{t('还没有座位')}</div> : null}
              {/* 谁没开通知：夜里发了信息他手机不响，叫他打开（只有说书人看得到） */}
              {seats.some((s) => s.noPush) ? (
                <div style={{ ...rounded(14, 700), color: 'var(--warningRed)', lineHeight: 1.45, display: 'flex', gap: 6 }}>
                  <SFIcon name="bell.slash" size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                  {t('{seats} 没开通知，发信息时手机不会提醒。可以让他在玩家页顶上的红色提醒里打开。', { seats: seats.flatMap((s, i) => (s.noPush ? [t('{n}号', { n: i + 1 })] : [])).join('、') })}
                </div>
              ) : null}
              <div data-tour="room.seats" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {seats.map((s, i) => {
                  const c = players[i]
                  const chip: React.CSSProperties = {
                    ...rounded(compact ? 13 : 14, 800), padding: compact ? '5px 9px' : '6px 11px', borderRadius: 999, border: '1px solid var(--line)', flexShrink: 0,
                  }
                  // 一人一行：座位号 | 昵称（上，带绿/黄灯）和角色（下）| 私信、发角色。空座位整行变淡
                  return (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: compact ? 8 : 10, opacity: s.taken ? 1 : 0.45 }}>
                      <span style={{
                        width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                        background: seatTint(c?.name ? c.team : ''), color: seatInk(c?.name ? c.team : ''), ...rounded(17, 900),
                      }}>{i + 1}</span>
                      {/* 点昵称出菜单：私信、移出座位 */}
                      <button
                        onClick={() => { if (s.taken) seatMenu(i, s.name) }}
                        disabled={!s.taken}
                        style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.25, textAlign: 'left', color: 'inherit', padding: 0 }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: '100%', ...rounded(16, 800) }}>
                          {s.taken ? <span style={{ width: 9, height: 9, borderRadius: '50%', flexShrink: 0, background: s.online ? '#34c759' : '#ff9f0a' }} /> : null}
                          {s.taken && s.avatar ? <LazyAvatar avatar={s.avatar} name={s.name} size={20} /> : null}
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.taken ? s.name || t('已入座') : t('空座位')}</span>
                          {s.taken ? <SFIcon name="chevron.down" size={12} weight="bold" style={{ flexShrink: 0, opacity: 0.45 }} /> : null}
                        </span>
                        <span style={{ ...rounded(13, 700), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          <span style={{ color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{c?.name || t('还没分角色')}</span>
                          {changed.has(i) ? <span style={{ color: 'var(--warningRed)' }}> · {t('角色变了')}</span> : null}
                          {s.taken && s.noPush ? <span style={{ color: 'var(--warningRed)' }}> · {t('没开通知')}</span> : null}
                        </span>
                      </button>
                      {s.taken ? (
                        <span style={{ display: 'flex', gap: compact ? 5 : 6, flexShrink: 0 }}>
                          <button onClick={() => openWhisper(i, true)} style={chip}>{t('私信')}</button>
                          <button
                            onClick={() => dealOne(i)}
                            disabled={!c?.name}
                            style={{ ...chip, opacity: c?.name ? 1 : 0.35, ...(changed.has(i) ? { borderColor: 'var(--warningRed)', color: 'var(--warningRed)' } : {}) }}
                          >{t('发角色##单个座位')}</button>
                        </span>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </STSection>

            <ShareSeats />

            <PrivateTalk />

            <Spectators />

            <div>
              <STChoice selected={false} onClick={confirmClose} style={{ borderColor: 'var(--warningRed)', color: 'var(--warningRed)' }}>
                <span style={rounded(16, 800)}>{t('关闭房间')}</span>
              </STChoice>
            </div>
          </>
        )}
      </div>
      {code ? (
        <div data-tour="room.deal" style={{ flexShrink: 0, paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          <STChoice selected={toDeal} disabled={!canDeal} onClick={() => setDealing(true)} style={{ width: '100%' }}>
            <span style={rounded(18, 900)}>{
              joined === 0 ? t('有人入座后才能发角色') : !canDeal ? t('还有座位没分角色') : changed.size > 0 ? t('{n} 个人的角色变了，重新发', { n: changed.size }) : t('发角色到玩家手机')
            }</span>
          </STChoice>
        </div>
      ) : null}
      {dealing ? <DealRoles onClose={() => { if (direct) onClose(); else setDealing(false) }} /> : null}
      {pickSeat >= 0 && pickSeat < players.length ? <PickRole seat={pickSeat} onClose={() => setPickSeat(-1)} /> : null}
      {chatList ? <WhisperList onClose={closeWhisperList} onNewGroup={() => setEditing('new')} /> : null}
      {chatSeat >= 0 && chatSeat < players.length ? <SeatChat key={chatSeat} seat={chatSeat} onClose={closeWhisper} /> : null}
      {editing ? <GroupEditor group={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      {openGroup ? <GroupChat key={openGroup} id={openGroup} onClose={() => useHost.setState({ openGroup: '' })} onEdit={setEditing} /> : null}
      {openWatch ? <WatchChat onClose={() => useHost.setState({ openWatch: false })} /> : null}
    </div>
  )

  /** 点昵称出来的菜单 */
  function seatMenu(seat: number, name: string) {
    showAlert({
      title: seatLabel(seat, name),
      sheet: true,
      buttons: [
        { label: t('私信'), action: () => openWhisper(seat, true) },
        { label: t('移出座位'), role: 'destructive', action: () => showAlert({
          title: t('把 {who} 移出座位？', { who: seatLabel(seat, name) }), message: t('他要重新选座位。'),
          buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('移除'), role: 'destructive', action: () => kickSeat(seat) }],
        }) },
        { label: t('取消'), role: 'cancel' },
      ],
    })
  }

  /** 只给一个座位发角色：直接发魔典上他拿的那张牌，或者另挑一个（点了就发） */
  function dealOne(seat: number) {
    const actual = players[seat]
    showAlert({
      title: t('把角色发给 {n}号？', { n: seat + 1 }),
      message: t('他的手机上会显示：{name}', { name: actual.name }),
      sheet: true,
      buttons: [
        { label: t('发：{name}', { name: actual.name }), action: () => { sendRoles([{ seat, role: roleInfo(actual), actual: actual.name }]) } },
        { label: t('另挑一个…'), action: () => setPickSeat(seat) },
        { label: t('取消'), role: 'cancel' },
      ],
    })
  }
}

/** 往来记录里的一行：谁发的、写的什么、后来怎样（已读、选了谁、回复了什么） */
interface HistoryLine {
  at: number
  phase: string
  fromPlayer: boolean
  text: string
  note: string
  /** 同座位时是谁发的 */
  by?: string
}

/** 和某个座位的全部往来：说书人发给他的、他的回应、他的私信，按时间排 */
function historyFor(seat: number, messages: RoomMessage[], whispers: Whisper[]): HistoryLine[] {
  const lines: HistoryLine[] = []
  for (const m of messages) {
    if (m.seat !== seat) continue
    const text = m.kind === 'role' ? t('发角色：{name}', { name: m.role?.name ?? '' })
      : m.kind === 'ask' || (m.kind === 'choose' && isTextChoose(m)) ? t('要他发动：{text}', { text: m.text })
      : m.kind === 'choose' ? (m.text ? t('让他选 {what}：{text}', { what: chooseWhat(m), text: m.text }) : t('让他选 {what}', { what: chooseWhat(m) }))
      : m.kind === 'grimoire' ? t('发魔典')
      : m.text
    const status = m.cancelled ? t('已收回') : messageStatus(m)
    // 同座位时写上是谁回的
    const note = m.by && !m.cancelled && status ? t('{status} · {name}', { status, name: m.by }) : status
    lines.push({ at: m.sentAt, phase: m.phase, fromPlayer: false, text, note })
  }
  for (const w of whispers) {
    if (w.seat !== seat) continue
    lines.push({ at: w.sentAt, phase: w.phase, fromPlayer: true, text: w.kind === 'text' && w.text ? w.text : whisperText(w), note: w.readAt ? '' : t('未读'), by: w.by })
  }
  return lines.sort((a, b) => a.at - b.at)
}

/** 私信列表：每个座位一行，写着最后一句往来和几条未读，点进去和他私信 */
function WhisperList({ onClose, onNewGroup }: { onClose: () => void; onNewGroup: () => void }) {
  const messages = useHost((s) => s.messages)
  const whispers = useHost((s) => s.whispers)
  const roomSeats = useHost((s) => s.room?.seats)
  const groups = useHost((s) => s.groups)
  const asks = useHost((s) => s.groupAsks)
  const spectators = useHost((s) => s.room?.spectators ?? NO_SPECTATORS)
  const watchLast = useHost((s) => s.watchChat.at(-1))
  const players = useGame((s) => s.playersAssignedCharacters)
  const divider = '1.5px solid color-mix(in srgb, var(--ink) 14%, transparent)'
  const listTime: React.CSSProperties = { ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 55%, transparent)', whiteSpace: 'nowrap', flexShrink: 0 }
  /** 拉群申请里的一个人：座位、昵称、角色（说书人好判断这群该不该建） */
  const member = (x: number) => `${seatLabel(x, roomSeats?.[x]?.name)}${players[x]?.name ? ` · ${players[x].name}` : ''}`
  return (
    <div data-tour="room.whispers" style={{ position: 'absolute', inset: 0, background: 'var(--mainbg)', display: 'flex', flexDirection: 'column', padding: 'inherit', gap: 12, zIndex: 4 }}>
      <STPageHeader title={t('私信')} onClose={onClose} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        {/* 玩家的拉群申请：同意了才建群，群里的人才看得到 */}
        {asks.map((a) => (
          <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', margin: '4px 0 10px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)' }}>
            <div style={{ ...rounded(16, 900), lineHeight: 1.3 }}>
              {a.name ? t('{who} 想拉群“{name}”', { who: seatLabel(a.from, roomSeats?.[a.from]?.name), name: a.name }) : t('{who} 想拉群', { who: seatLabel(a.from, roomSeats?.[a.from]?.name) })}
            </div>
            <div style={{ ...rounded(14, 700), lineHeight: 1.45, opacity: 0.75 }}>
              {t('成员：{names}', { names: [a.from, ...a.seats].map(member).join(t('、')) })}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => answerGroupAsk(a.id, true)} style={{ ...rounded(15, 900), flex: 1, height: 38, borderRadius: 12, background: 'var(--ink)', color: 'var(--paper)' }}>{t('同意，建群')}</button>
              <button onClick={() => answerGroupAsk(a.id, false)} style={{ ...rounded(15, 900), flex: 1, height: 38, borderRadius: 12, border: '1px solid var(--line)', color: 'var(--ink)' }}>{t('不同意')}</button>
            </div>
          </div>
        ))}
        {/* 群聊排在最上面（说书人拉的群），没有群时给一个拉群的入口 */}
        {groups.map((g) => {
          const last = g.messages.at(-1)
          return (
            <button key={g.id} onClick={() => openGroupChat(g.id)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', textAlign: 'left', color: 'var(--ink)', borderBottom: divider }}>
              <span style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--ink)', color: 'var(--paper)' }}>
                <SFIcon name="bubble.left.and.bubble.right" size={17} />
              </span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.3 }}>
                <span style={{ ...rounded(16, 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {g.name || t('群聊')}<span style={{ color: 'color-mix(in srgb, currentColor 55%, transparent)', fontWeight: 700 }}> · {t('{n} 人', { n: g.seats.length })}</span>
                </span>
                <span style={{ ...rounded(13, 600), color: 'color-mix(in srgb, currentColor 60%, transparent)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {last ? `${last.from < 0 ? t('你') : seatLabel(last.from, last.by || roomSeats?.[last.from]?.name)}：${last.text}` : g.seats.map((x) => seatLabel(x, roomSeats?.[x]?.name)).join(t('、'))}
                </span>
              </span>
              {last ? <span style={listTime}>{listTimeText(last.at)}</span> : null}
              <SFIcon name="chevron.right" size={14} weight="bold" style={{ opacity: 0.45, flexShrink: 0 }} />
            </button>
          )
        })}
        {/* 有人旁观（或者聊过）才有旁观聊天室 */}
        {spectators.length || watchLast ? (
          <button onClick={openWatchChat} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', textAlign: 'left', color: 'var(--ink)', borderBottom: divider }}>
            <span style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--line)' }}>
              <SFIcon name="eye" size={17} />
            </span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.3 }}>
              <span style={{ ...rounded(16, 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {t('旁观聊天')}<span style={{ color: 'color-mix(in srgb, currentColor 55%, transparent)', fontWeight: 700 }}> · {t('{n} 人', { n: spectators.length })}</span>
              </span>
              <span style={{ ...rounded(13, 600), color: 'color-mix(in srgb, currentColor 60%, transparent)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {watchLast ? `${watchLast.from === 'host' ? t('你') : watchLast.name || t('旁观的人')}：${watchLast.text}` : t('只有旁观的人和你看得到')}
              </span>
            </span>
            {watchLast ? <span style={listTime}>{listTimeText(watchLast.at)}</span> : null}
            <SFIcon name="chevron.right" size={14} weight="bold" style={{ opacity: 0.45, flexShrink: 0 }} />
          </button>
        ) : null}
        <button onClick={onNewGroup} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', textAlign: 'left', color: 'var(--ink)', borderBottom: divider }}>
          <span style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1.5px dashed var(--muted)', opacity: 0.7 }}>
            <SFIcon name="plus" size={16} weight="bold" />
          </span>
          <span style={{ ...rounded(16, 800), flex: 1, color: 'color-mix(in srgb, currentColor 75%, transparent)' }}>{groups.length ? t('再拉一个群…') : t('拉群…')}</span>
        </button>
        {players.map((c, i) => {
          const s = roomSeats?.[i]
          const taken = !!s?.taken
          const last = historyFor(i, messages, whispers).at(-1)
          const unread = whispers.filter((w) => w.seat === i && !w.readAt).length
          return (
            <button key={i} disabled={!taken} onClick={() => openWhisper(i, true)} style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', textAlign: 'left', color: 'var(--ink)', opacity: taken ? 1 : 0.4,
              borderTop: i ? divider : 'none',
            }}>
              <span style={{
                width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: seatTint(c?.name ? c.team : ''), color: seatInk(c?.name ? c.team : ''), ...rounded(17, 900),
              }}>{i + 1}</span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.3 }}>
                <span style={{ ...rounded(16, unread ? 900 : 800), display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  {taken && s?.avatar ? <LazyAvatar avatar={s.avatar} name={s.name} size={20} /> : null}
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {taken ? s?.name || t('已入座') : t('空座位')}<span style={{ color: 'color-mix(in srgb, currentColor 55%, transparent)', fontWeight: 700 }}>{c?.name ? ` · ${c.name}` : ''}</span>
                  </span>
                </span>
                <span style={{ ...rounded(13, unread ? 800 : 600), opacity: unread ? 0.9 : 0.6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {last ? (last.fromPlayer ? (last.by ? t('{name}：{text}', { name: last.by, text: last.text }) : last.text) : t('你：{text}', { text: last.text })) : taken ? t('还没有往来') : ''}
                </span>
              </span>
              {/* 右边：最后一条的时间，底下是未读条数（像微信的聊天列表，2026-12-12 用户要的） */}
              {last || unread ? (
                <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                  {last ? <span style={listTime}>{listTimeText(last.at)}</span> : null}
                  {unread ? (
                    <span style={{ minWidth: 22, height: 22, padding: '0 6px', borderRadius: 11, background: 'var(--warningRed)', color: '#fff', ...rounded(13, 900), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{unread}</span>
                  ) : null}
                </span>
              ) : null}
              {taken ? <SFIcon name="chevron.right" size={14} weight="bold" style={{ opacity: 0.45, flexShrink: 0 }} /> : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * 和一个座位的私信：上面是这一局的全部往来（说书人发的、他的回应和私信，按阶段分段，给酒鬼、中毒的人编假信息时翻这里对前后），
 * 下面直接写、直接发到他手机。词块和记事本的一样（座位号、角色、伪装、常用词），点一下加到后面。
 * 给玩家手机发文字只走这里，记事本只是给玩家看的大字板
 */
function SeatChat({ seat, onClose }: { seat: number; onClose: () => void }) {
  const messages = useHost((s) => s.messages)
  const whispers = useHost((s) => s.whispers)
  const nickname = useHost((s) => s.room?.seats[seat]?.name ?? '')
  const taken = useHost((s) => !!s.room?.seats[seat]?.taken)
  const players = useGame((s) => s.playersAssignedCharacters)
  const playable = useGame((s) => s.playableCharacters)
  const bluffs = useGame((s) => s.notPresentedGoodCharacters)
  const predefinedTags = useGame((s) => s.predefinedTags)
  const notepadTags = useSettings((s) => s.notepadTags)
  const [typed, setTyped] = useSeatDraft(seat)
  // 从夜晚顺序那一行点开、还没打过字：先放上 AI 写好的，改了就照改的来，删光了也不再放回去
  const night = useNightText(seat)
  const [touched, setTouched] = useState(typed !== '')
  const text = touched || typed ? typed : night?.state === 'ready' ? night.text : ''
  const setText = (v: string) => { setTouched(true); setTyped(v) }
  // 词块默认展开：和记事本一样点着拼，不用从空白开始想
  const [showWords, setShowWords] = useState(true)
  /** 全屏大字给玩家看（和记事本收起后一样），开着房间时不用再切到记事本 */
  const [showing, setShowing] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const character = players[seat]?.name ?? ''
  const lines = historyFor(seat, messages, whispers)
  // 发出去了、还没等到回音的：先写在最下面，免得以为没发、再发一遍
  const waiting = useHost((s) => s.sending)
  const sending = waiting.filter((m) => m.seat === seat)
  // 打开着就算看过了：他发来的私信标成已读
  const unread = whispers.filter((w) => w.seat === seat && !w.readAt).map((w) => w.id).join(',')
  useEffect(() => { if (unread) markWhispersRead(unread.split(',')) }, [unread])
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines.length, sending.length, seat])
  // 按阶段分段（第一夜、第1天……），顺序跟着时间走
  // 和群聊一样写时间：第一条、隔了 5 分钟以上的写一行（2026-12-12 用户要的）；每段第一条的时间写在阶段后面
  const stamps = chatStamps(lines.map((l) => l.at))
  const groups: { phase: string; at: number; lines: (HistoryLine & { stamp: boolean })[] }[] = []
  lines.forEach((l, i) => {
    const last = groups.at(-1)
    if (last && last.phase === l.phase) last.lines.push({ ...l, stamp: stamps[i] })
    else groups.push({ phase: l.phase, at: l.at, lines: [{ ...l, stamp: false }] })
  })
  const assigned = new Set(players.map((p) => p.name))
  const words: [string, string[]][] = ([
    // 座位号后面紧跟他的角色（1号 投毒者 2号 小恶魔……），写的时候看得出谁是谁（2026-12-12 用户要的，恢复以前的样子）
    [t('座位和角色'), players.flatMap((p, i) => [t('{n}号', { n: i + 1 }), p.name]).filter(Boolean)],
    [t('数字'), NUMBER_WORDS],
    [t('恶魔伪装'), bluffs.map((c) => c.name).filter(Boolean)],
    [t('不在场的角色'), absentNames(playable, assigned)],
    [t('常用词'), predefinedTags.length ? predefinedTags : notepadTags],
  ] as [string, string[]][]).filter(([, g]) => g.length)
  const send = () => {
    if (!text.trim()) return
    // 从夜晚顺序那一行点开的：发了就算唤醒了他，和“让他选”一样
    const row = useHost.getState().chatRow
    if (row?.playerID === seat) wakeIfTonight(row)
    if (!sendText(seat, text.trim())) return
    setText('')
    if (row?.playerID === seat) nightSent(row)
  }
  return (
    <div data-tour="room.chat" style={{ position: 'absolute', inset: 0, background: 'var(--mainbg)', display: 'flex', flexDirection: 'column', padding: 'inherit', gap: 12, zIndex: 5 }}>
      <STPageHeader title={t('私信 · {who}', { who: seatLabel(seat, nickname) })} onClose={onClose} />
      <div style={{ ...rounded(14, 700), opacity: 0.6, marginTop: -6 }}>{character ? `${character} · ` : ''}{t('发出的消息也记进整局记录')}</div>
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {groups.length === 0 && !sending.length ? <div style={{ ...rounded(15), opacity: 0.6 }}>{t('还没有往来')}</div> : null}
        {groups.map((g, gi) => (
          <div key={gi} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <PhaseDivider phase={g.phase} at={g.at} />
            {g.lines.map((l, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: l.fromPlayer ? 'flex-start' : 'flex-end' }}>
                {l.stamp ? <div style={{ ...rounded(12, 700), alignSelf: 'center', color: 'color-mix(in srgb, currentColor 55%, transparent)', padding: '2px 0 6px' }}>{chatTimeText(l.at)}</div> : null}
                {l.by ? <span style={{ ...rounded(12, 800), color: 'color-mix(in srgb, currentColor 60%, transparent)', marginBottom: 2 }}>{l.by}</span> : null}
                <div className="selectable-text" style={{
                  ...rounded(16, 700), maxWidth: '85%', padding: '8px 12px', borderRadius: 14, lineHeight: 1.35, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                  background: l.fromPlayer ? 'var(--panel2)' : 'var(--ink)', color: l.fromPlayer ? 'var(--ink)' : 'var(--paper)',
                }}>{l.text}</div>
                {l.note ? <div style={{ ...rounded(12, 700), opacity: 0.6, marginTop: 2 }}>{l.note}</div> : null}
              </div>
            ))}
          </div>
        ))}
        {sending.length ? <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: groups.length ? -8 : 0 }}><SendingBubbles list={sending} /></div> : null}
      </div>
      {/* 词块那一栏的顶上：收起、展开 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderTop: '1px solid var(--line)', paddingTop: 8, flexShrink: 0 }}>
        {!touched && !typed && night ? <NightNote view={night} style={{ flex: 1, minWidth: 0 }} /> : <span style={{ ...rounded(13, 800), color: 'color-mix(in srgb, currentColor 55%, transparent)', flex: 1 }}>{t('点词块拼一句话，也可以直接打字')}</span>}
        <button onClick={() => setShowWords((v) => !v)} style={{ ...rounded(13.5, 800), display: 'flex', alignItems: 'center', gap: 4, color: 'var(--ink)', padding: '2px 0' }}>
          {showWords ? t('收起词块') : t('展开词块')}
          <SFIcon name={showWords ? 'chevron.down' : 'chevron.up'} size={12} weight="bold" />
        </button>
      </div>
      {showWords ? (
        <div className="scroll-hidden" style={{
          maxHeight: '40%', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0,
        }}>
          {words.map(([title, g]) => (
            <div key={title} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ ...rounded(12.5, 800), color: 'color-mix(in srgb, currentColor 55%, transparent)' }}>{title}</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {g.map((w, i) => (
                  <button key={i} onClick={() => setText(`${text}${w} `)} style={{ ...rounded(15, 800), padding: '5px 10px', borderRadius: 10, background: 'var(--panel2)', color: 'var(--ink)' }}>{w}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', paddingBottom: 'max(16px, env(safe-area-inset-bottom))', flexShrink: 0 }}>
        <PlainTextArea
          value={text}
          onChange={setText}
          maxLength={500}
          placeholder={taken ? t('发给 {who}', { who: seatLabel(seat, nickname) }) : t('这个座位还没人入座')}
          style={{ ...rounded(16, 700), flex: 1, minWidth: 0, minHeight: 46, maxHeight: 140, padding: '10px 12px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--ink)', lineHeight: 1.4 }}
        />
        <STChoice selected={false} disabled={!text.trim()} onClick={() => setShowing(true)}><span style={rounded(16, 900)}>{t('展示')}</span></STChoice>
        <STChoice selected disabled={!text.trim() || !taken} onClick={send}><span style={rounded(16, 900)}>{t('发送')}</span></STChoice>
      </div>
      {showing ? <ShowBigText text={text.trim()} onClose={() => setShowing(false)} /> : null}
    </div>
  )
}

/** 全屏大字：把拼好的话举给玩家看，点哪里都关掉。字少就大一些 */
function ShowBigText({ text, onClose }: { text: string; onClose: () => void }) {
  const size = text.length <= 8 ? 64 : text.length <= 20 ? 50 : text.length <= 40 ? 40 : 30
  return createPortal(
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 3000, background: 'var(--mainbg)', color: 'var(--ink)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 20,
      padding: 'max(24px, env(safe-area-inset-top)) 24px max(24px, env(safe-area-inset-bottom))', animation: 'st-fade .15s ease-out',
    }}>
      <div className="scroll-hidden" style={{ ...rounded(size, 800), lineHeight: 1.25, textAlign: 'center', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '85%', overflowY: 'auto' }}>{text}</div>
      <div style={{ ...rounded(14, 700), opacity: 0.45, position: 'absolute', bottom: 'max(18px, env(safe-area-inset-bottom))' }}>{t('点一下关闭')}</div>
    </div>,
    document.body,
  )
}

/**
 * 给一个座位另挑一个角色（认知覆盖这类）：按角色类型分组，魔典上他那张牌框出来。
 * 没给 onPick 时点哪个就发哪个；发角色页给了 onPick，点了只是换成这个，发还是在发角色页点
 */
function PickRole({ seat, current, onPick, onClose }: { seat: number; current?: string; onPick?: (c: Character) => void; onClose: () => void }) {
  const players = useGame((s) => s.playersAssignedCharacters)
  const playable = useGame((s) => s.playableCharacters)
  const travelers = useGame((s) => s.travelers)
  const actual = players[seat]
  const options = [...new Map([...playable, ...travelers, ...players].filter((c) => c.name).map((c) => [c.name, c])).values()]
  // 标题用文字色（爪牙、恶魔的底色在深色模式下太暗）
  const groups: [string, string, string][] = [['townsfolk', t('镇民'), 'var(--townsfolk)'], ['outsider', t('外来者'), 'var(--outsider)'], ['minion', t('爪牙'), 'var(--minionInk)'], ['demon', t('恶魔'), 'var(--demonInk)'], ['traveler', t('旅行者'), 'var(--traveler)']]
  const rest = options.filter((c) => !groups.some(([k]) => k === c.team))
  const send = (name: string) => {
    const c = options.find((o) => o.name === name)
    if (!c) return
    if (onPick) {
      onPick(c)
      onClose()
    } else if (sendRoles([{ seat, role: roleInfo(c), actual: actual.name }])) onClose()
  }
  const item = (c: (typeof options)[number]) => {
    const mine = c.name === actual.name
    const chosen = !!current && current !== actual.name && c.name === current
    return (
      <button key={c.name} onClick={() => send(c.name)} style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 12, textAlign: 'left', minWidth: 0,
        border: `2.5px solid ${chosen ? 'var(--warningRed)' : mine ? 'var(--ink)' : 'transparent'}`, background: mine || chosen ? 'transparent' : 'var(--paper)', color: chosen ? 'var(--warningRed)' : 'var(--ink)',
      }}>
        {c.imageURL ? <CachedImage url={c.imageURL} size={30} disc /> : <span style={{ width: 30, flexShrink: 0 }} />}
        <span style={{ ...rounded(15, 800), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
        {mine ? <span style={{ ...rounded(11, 800), color: 'color-mix(in srgb, currentColor 60%, transparent)', flexShrink: 0 }}>{t('魔典上')}</span> : null}
      </button>
    )
  }
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'var(--mainbg)', display: 'flex', flexDirection: 'column', padding: 'inherit', gap: 12, zIndex: 6 }}>
      <STPageHeader title={t('给 {n}号 发哪个角色', { n: seat + 1 })} onClose={onClose} />
      <div style={{ ...rounded(15), opacity: 0.7, marginTop: -4 }}>{onPick ? t('点一个换成它，回到发角色页再发。魔典上他拿的是 {name}，记录里会写真实的角色。', { name: actual.name }) : t('点一个就发到他手机上。魔典上他拿的是 {name}，记录里会写真实的角色。', { name: actual.name })}</div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        {[...groups.map(([k, title, color]) => [title, options.filter((c) => c.team === k), color] as const), [t('其他'), rest, undefined] as const].map(([title, list, color]) => list.length ? (
          <div key={title} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ ...rounded(14, 900), color: color ?? 'var(--ink)' }}>{title}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6 }}>{list.map(item)}</div>
          </div>
        ) : null)}
      </div>
    </div>
  )
}

/**
 * 发角色：默认发魔典上他拿的那张牌。酒鬼、提线木偶这类没人拿着那张牌，拿的就是自己以为的角色（挂着“是酒鬼”），发的也是这张。
 * 也可以给某个人另挑一个（认知覆盖这类板子，玩家以为自己是别的角色），不用先在魔典里改了再改回来；
 * 发出去的和真实的不一样会记进记录。上次给他发的是另挑的、魔典上的牌也没变，再打开就还选着那个
 */
function DealRoles({ onClose }: { onClose: () => void }) {
  const players = useGame((s) => s.playersAssignedCharacters)
  const playable = useGame((s) => s.playableCharacters)
  const travelers = useGame((s) => s.travelers)
  const room = useHost((s) => s.room)
  const messages = useHost((s) => s.messages)
  const dealt = useHost((s) => s.dealt)
  const changed = new Set(changedRoleSeats(dealt, players, room))
  const options = [...new Map([...players, ...playable, ...travelers].filter((c) => c.name).map((c) => [c.name, c])).values()]
  const byName = new Map(options.map((c) => [c.name, c]))
  // 另挑的角色（座位 → 角色名）；没挑的发魔典上的牌，魔典上换了牌也跟着变
  const [picked, setPicked] = useState<Record<number, string>>(() => {
    const { messages: sent, dealt: was } = useHost.getState()
    const out: Record<number, string> = {}
    players.forEach((c, seat) => {
      const last = lastRoleFor(sent, seat)
      if (last && last.name !== c.name && was[seat] === c.name && byName.has(last.name)) out[seat] = last.name
    })
    return out
  })
  const roleFor = (seat: number) => byName.get(picked[seat] ?? '') ?? players[seat]
  const pick = (seat: number, name: string) => setPicked((v) => {
    const next = { ...v }
    if (name === players[seat].name) delete next[seat]
    else next[seat] = name
    return next
  })

  const entry = (seat: number) => ({ seat, role: roleInfo(roleFor(seat)), actual: players[seat].name })
  const sendAll = () => {
    const list = players.map((_, seat) => entry(seat)).filter(({ seat }) => room?.seats[seat]?.taken)
    if (sendRoles(list)) {
      onClose()
      showAlert({ title: t('角色已发出'), message: t('已发给 {n} 名入座的玩家。之后入座的人可以单独发。', { n: list.length }), buttons: [{ label: t('好') }] })
    }
  }
  const [flash, setFlash] = useState(-1)
  const [changing, setChanging] = useState(-1)
  const sendOne = (seat: number) => {
    if (sendRoles([entry(seat)])) {
      setFlash(seat)
      window.setTimeout(() => setFlash((f) => (f === seat ? -1 : f)), 1500)
    }
  }

  return (
    <div data-tour="room.dealPage" style={{ position: 'absolute', inset: 0, background: 'var(--mainbg)', display: 'flex', flexDirection: 'column', padding: 'inherit', gap: 14, zIndex: 5 }}>
      <STPageHeader title={t('发角色')} onClose={onClose} />
      <div style={{ ...rounded(15), opacity: 0.7 }}>{t('默认发魔典上他拿的那张牌，也可以另挑一个，比如认知覆盖。记录里会写真实的角色。')}</div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {players.map((c, i) => {
          const taken = room?.seats[i]?.taken
          const last = lastRoleFor(messages, i)
          const state = !taken ? t('没入座') : flash === i ? t('已发出') : changed.has(i) ? t('角色变了') : last ? t('已发：{name}', { name: last.name }) : t('还没发')
          const r = roleFor(i)
          const other = r.name !== c.name
          const sub = [taken ? room?.seats[i]?.name : '', other ? t('真实：{name}', { name: c.name }) : ''].filter(Boolean).join(' · ')
          return (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, opacity: taken ? 1 : 0.45 }}>
              <span style={{ ...rounded(17, 900), width: 40, flexShrink: 0, whiteSpace: 'nowrap' }}>{t('{n}号', { n: i + 1 })}</span>
              {r.imageURL ? <CachedImage url={r.imageURL} size={34} disc /> : <span style={{ width: 34, flexShrink: 0 }} />}
              <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, lineHeight: 1.2 }}>
                <button
                  onClick={() => setChanging(i)}
                  style={{ ...rounded(16, 800), display: 'flex', alignItems: 'center', gap: 6, width: '100%', minWidth: 0, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--paper)', color: other ? 'var(--warningRed)' : 'var(--ink)', textAlign: 'left' }}
                >
                  <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span>
                  <span style={{ ...rounded(12, 800), color: 'color-mix(in srgb, currentColor 55%, transparent)', flexShrink: 0 }}>{t('换')}</span>
                </button>
                {sub ? (
                  <span style={{ ...rounded(12, 700), opacity: other ? 1 : 0.6, color: other ? 'var(--warningRed)' : undefined, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</span>
                ) : null}
              </span>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, flexShrink: 0, width: 64 }}>
                <button
                  disabled={!taken}
                  onClick={() => sendOne(i)}
                  style={{ ...rounded(14, 800), padding: '5px 14px', borderRadius: 999, border: '1px solid var(--line)', ...(changed.has(i) ? { borderColor: 'var(--warningRed)', color: 'var(--warningRed)' } : {}) }}
                >{t('发')}</button>
                <span style={{ ...rounded(11, 700), opacity: 0.7, whiteSpace: 'nowrap', maxWidth: 64, overflow: 'hidden', textOverflow: 'ellipsis', color: changed.has(i) ? 'var(--warningRed)' : undefined }}>{state}</span>
              </div>
            </div>
          )
        })}
      </div>
      <div style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        <STChoice selected onClick={sendAll} style={{ width: '100%' }}>
          <span style={rounded(18, 900)}>{t('全部发到玩家手机')}</span>
        </STChoice>
      </div>
      {changing >= 0 && changing < players.length ? (
        <PickRole seat={changing} current={roleFor(changing).name} onPick={(c) => pick(changing, c.name)} onClose={() => setChanging(-1)} />
      ) : null}
    </div>
  )
}

/** 说书人的通知：玩家私信、回复你时，你不在看魔典就弹通知 */
function HostPush() {
  const [state, setState] = useState<PushState>(() => pushState())
  const [note, setNote] = useState('')
  const enable = async () => {
    const next = await askPermission()
    setState(next)
    if (next === 'granted') setNote((await syncHostPush()) ? '' : t('开启通知失败，请稍后再试'))
  }
  const hint = state === 'granted' ? t('已开启。你不在看这个页面时，玩家私信、回复会弹通知。')
    : state === 'denied' ? t('通知已关闭，可以在系统设置里为这个网页打开。')
    : state === 'ios-install' ? t('iPhone、iPad 要先在 Safari 里点分享，选“添加到主屏幕”，从主屏幕打开“三叉戟”才能收通知。')
    : state === 'unsupported' ? t('这个浏览器不支持通知。')
    : t('切到别的 app 时，玩家私信、回复也会提醒你。')
  return (
    <STSection title={t('通知')}>
      <STRow title={t('有玩家找你时提醒')} hint={hint}>
        {state === 'default' ? (
          <div><STChoice selected onClick={() => { void enable() }}><span style={rounded(16, 800)}>{t('开启通知')}</span></STChoice></div>
        ) : null}
        {note ? <div style={{ ...rounded(15, 700), color: 'var(--warningRed)' }}>{note}</div> : null}
      </STRow>
    </STSection>
  )
}

const seatLabel = (i: number, nick?: string) => (nick ? t('{n}号 {name}', { n: i + 1, name: nick }) : t('{n}号', { n: i + 1 }))

/** 拉群、改群：群名和成员（点座位选） */
function GroupEditor({ group, onClose }: { group: GroupInfo | null; onClose: () => void }) {
  const roomSeats = useHost((s) => s.room?.seats)
  const players = useGame((s) => s.playersAssignedCharacters)
  const [name, setName] = useState(group?.name ?? '')
  const [picked, setPicked] = useState<number[]>(group?.seats ?? [])
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))
  // 一键选邪恶阵营（爪牙、恶魔）
  const evil = players.flatMap((c, i) => (c.team === 'minion' || c.team === 'demon' ? [i] : []))
  const save = () => { if (saveGroup(group?.id ?? uuid(), name.trim(), picked)) onClose() }
  return (
    // 从群聊里点“编辑”打开的，要盖在群聊（6）上面
    <div style={{ position: 'absolute', inset: 0, background: 'var(--mainbg)', display: 'flex', flexDirection: 'column', padding: 'inherit', gap: 14, zIndex: 7 }}>
      <STPageHeader title={group ? t('编辑群') : t('拉群')} onClose={onClose} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 20 }}>
        <PlainTextArea
          singleLine
          value={name}
          onChange={setName}
          maxLength={20}
          placeholder={t('群名（比如：邪恶阵营）')}
          style={{ ...rounded(17, 700), padding: '10px 14px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ ...rounded(16, 800), flex: 1 }}>{t('成员（已选 {n} 人）', { n: picked.length })}</div>
          {evil.length ? <STChoice selected={false} onClick={() => setPicked(evil)}><span style={rounded(14, 800)}>{t('选邪恶阵营')}</span></STChoice> : null}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8 }}>
          {players.map((c, i) => {
            const on = picked.includes(i)
            const nick = roomSeats?.[i]?.taken ? roomSeats[i].name : ''
            return (
              <button key={i} onClick={() => toggle(i)} style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', borderRadius: 14, textAlign: 'left', minWidth: 0,
                background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
                opacity: roomSeats?.[i]?.taken ? 1 : 0.55,
              }}>
                <span style={{ ...rounded(17, 900), width: 22, textAlign: 'center', flexShrink: 0 }}>{i + 1}</span>
                <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.2 }}>
                  <span style={{ ...rounded(15, 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nick || t('没入座')}</span>
                  <span style={{ ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 70%, transparent)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                </span>
              </button>
            )
          })}
        </div>
        {group ? (
          <div>
            <STChoice selected={false} onClick={() => showAlert({
              title: t('解散这个群？'), message: t('群里的消息也会删除。'),
              buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('解散'), role: 'destructive', action: () => { deleteGroup(group.id); onClose() } }],
            })} style={{ borderColor: 'var(--warningRed)', color: 'var(--warningRed)' }}>
              <span style={rounded(15, 800)}>{t('解散群')}</span>
            </STChoice>
          </div>
        ) : null}
      </div>
      <div style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        <STChoice selected disabled={!picked.length} onClick={save} style={{ width: '100%' }}>
          <span style={rounded(18, 900)}>{group ? t('保存') : t('拉群')}</span>
        </STChoice>
      </div>
    </div>
  )
}

/** 说书人在群里聊天 */
function GroupChat({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (g: GroupInfo) => void }) {
  const g = useHost((s) => s.groups.find((x) => x.id === id))
  const roomSeats = useHost((s) => s.room?.seats)
  const [text, setText] = useDraft(`group${id}`)
  const scroller = useRef<HTMLDivElement>(null)
  const saying = useHost((s) => s.saying)
  const sending = saying.filter((m) => m.group === id)
  const count = (g?.messages.length ?? 0) + sending.length
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count])
  // 群被解散了（比如开了新的一局）
  useEffect(() => { if (!g) onClose() }, [g, onClose])
  if (!g) return null
  const send = () => { if (text.trim() && sayInGroup(g.id, text.trim())) setText('') }
  const stamps = chatStamps(g.messages.map((m) => m.at))
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'var(--mainbg)', display: 'flex', flexDirection: 'column', padding: 'inherit', gap: 12, zIndex: 6 }}>
      <STPageHeader title={g.name || t('群聊')} onClose={onClose} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: -6 }}>
        <div style={{ ...rounded(14, 700), opacity: 0.6, flex: 1, minWidth: 0 }}>{t('成员：{names}', { names: g.seats.map((s) => seatLabel(s, roomSeats?.[s]?.name)).join(t('、')) || t('（没有人）') })}</div>
        <button onClick={() => onEdit(g)} style={{ ...rounded(14, 800), padding: '6px 12px', borderRadius: 999, border: '1px solid var(--line)', flexShrink: 0 }}>{t('编辑')}</button>
      </div>
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {count === 0 ? <div style={{ ...rounded(15), opacity: 0.6 }}>{t('还没有人说话')}</div> : null}
        {g.messages.map((m, i) => {
          const me = m.from < 0
          // 像微信：隔了 5 分钟以上中间写时间；同一个人连着说，名字只写一次
          const stamp = stamps[i]
          const prev = g.messages[i - 1]
          const named = !me && (stamp || prev?.from !== m.from || prev?.by !== m.by)
          return (
            <Fragment key={m.id}>
              {stamp ? <div style={{ ...rounded(12, 700), alignSelf: 'center', color: 'color-mix(in srgb, currentColor 55%, transparent)', paddingTop: 4 }}>{chatTimeText(m.at)}</div> : null}
            <div style={{ alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '85%', display: 'flex', flexDirection: 'column', gap: 2, alignItems: me ? 'flex-end' : 'flex-start' }}>
              {named ? <span style={{ ...rounded(12, 800), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{seatLabel(m.from, m.by || roomSeats?.[m.from]?.name)}</span> : null}
              <span className="selectable-text" style={{
                ...rounded(16, 700), padding: '8px 12px', borderRadius: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.35,
                background: me ? 'var(--ink)' : 'var(--panel2)', color: me ? 'var(--paper)' : 'var(--ink)',
              }}>{m.text}</span>
            </div>
            </Fragment>
          )
        })}
        <SendingBubbles list={sending} />
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        <PlainTextArea value={text} onChange={setText} maxLength={500} placeholder={t('发到群里')} style={{ ...rounded(16, 700), flex: 1, minHeight: 46, maxHeight: 140, padding: '10px 12px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--ink)', lineHeight: 1.4 }} />
        <STChoice selected disabled={!text.trim()} onClick={send}><span style={rounded(16, 900)}>{t('发送')}</span></STChoice>
      </div>
    </div>
  )
}

/** 说书人在旁观聊天室聊天：只有旁观的人和说书人看得到（2026-12-13） */
function WatchChat({ onClose }: { onClose: () => void }) {
  const chat = useHost((s) => s.watchChat)
  const spectators = useHost((s) => s.room?.spectators ?? NO_SPECTATORS)
  const [text, setText] = useDraft('watch')
  const saying = useHost((s) => s.saying)
  const sending = saying.filter((m) => !m.group)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [chat.length, sending.length])
  const send = () => { if (text.trim() && sayToWatchers(text.trim())) setText('') }
  const stamps = chatStamps(chat.map((m) => m.at))
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'var(--mainbg)', display: 'flex', flexDirection: 'column', padding: 'inherit', gap: 12, zIndex: 6 }}>
      <STPageHeader title={t('旁观聊天')} onClose={onClose} />
      <div style={{ ...rounded(14, 700), opacity: 0.6, marginTop: -6 }}>
        {spectators.length ? t('旁观的人：{names}。玩家看不到这里。', { names: spectators.map((x) => x.name || t('（没填昵称）')).join(t('、')) }) : t('现在没有人旁观。玩家看不到这里。')}
      </div>
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {chat.length + sending.length === 0 ? <div style={{ ...rounded(15), opacity: 0.6 }}>{t('还没有人说话')}</div> : null}
        {chat.map((m, i) => {
          const me = m.from === 'host'
          const stamp = stamps[i]
          const named = !me && (stamp || chat[i - 1]?.from !== m.from)
          return (
            <Fragment key={m.id}>
              {stamp ? <div style={{ ...rounded(12, 700), alignSelf: 'center', color: 'color-mix(in srgb, currentColor 55%, transparent)', paddingTop: 4 }}>{chatTimeText(m.at)}</div> : null}
              <div style={{ alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '85%', display: 'flex', flexDirection: 'column', gap: 2, alignItems: me ? 'flex-end' : 'flex-start' }}>
                {named ? <span style={{ ...rounded(12, 800), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{m.name || t('旁观的人')}</span> : null}
                <span className="selectable-text" style={{
                  ...rounded(16, 700), padding: '8px 12px', borderRadius: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.35,
                  background: me ? 'var(--ink)' : 'var(--panel2)', color: me ? 'var(--paper)' : 'var(--ink)',
                }}>{m.text}</span>
              </div>
            </Fragment>
          )
        })}
        <SendingBubbles list={sending} />
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        <PlainTextArea value={text} onChange={setText} maxLength={500} placeholder={t('发给旁观的人')} style={{ ...rounded(16, 700), flex: 1, minHeight: 46, maxHeight: 140, padding: '10px 12px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--ink)', lineHeight: 1.4 }} />
        <STChoice selected disabled={!text.trim()} onClick={send}><span style={rounded(16, 900)}>{t('发送')}</span></STChoice>
      </div>
    </div>
  )
}

/** 两个人坐同一个座位（人多时两个人玩同一个角色）：存在房间里，关掉后已经一起坐的不动 */
function ShareSeats() {
  const on = useHost((s) => !!s.room?.shareSeats)
  return (
    <STSection title={t('同座位')}>
      <STRow title={t('允许两个人坐同一个座位')} hint={t('人多时两个人玩同一个角色。两个人的手机都收到这个座位的信息，谁回都算。')}>
        <div style={{ display: 'flex', gap: 10 }}>
          <STChoice selected={on} onClick={() => setShareSeats(true)}><span style={rounded(16, 800)}>{t('允许')}</span></STChoice>
          <STChoice selected={!on} onClick={() => setShareSeats(false)}><span style={rounded(16, 800)}>{t('不允许')}</span></STChoice>
        </div>
      </STRow>
    </STSection>
  )
}

/**
 * 玩家录私聊（2026-12-21 用户要的，默认允许）：玩家自己手机录，和说书人录的公聊一样传到房间由中转转，这一页关着也照样转（online/talkSync.ts）。
 * 有 GPT Key 用 GPT，没有用联机服务的免费额度（全站一天 200 分钟）
 */
function PrivateTalk() {
  useAISettings((s) => s.version)
  const on = useHost((s) => !!s.room?.privateTalk)
  const talking = useHost((s) => s.room?.talking)
  const queue = useHost((s) => s.talkQueue)
  const error = useHost((s) => s.talkError)
  const status = [
    talking?.length ? t('正在录：{seats}', { seats: talking.map((n) => t('{n}号', { n: n + 1 })).join(t('、')) }) : '',
    queue > 0 ? t('还有 {n} 段等待转写', { n: queue }) : '',
    error === 'badKey' ? t('OpenAI Key 无效，修正后自动继续转写') : error === 'noMoney' ? t('OpenAI 账户余额不足，充值后自动继续转写')
      : error === 'quota' ? t('今日转写额度已用完，请明天再试') : error === 'down' && queue > 0 ? t('暂无法转写，稍后自动重试') : '',
  ].filter(Boolean).join('，')
  return (
    <STSection title={t('私聊录音')}>
      <STRow title={t('允许玩家录私聊')} hint={(VoiceSettings.usesGPT
        ? t('用你的 OpenAI Key 转，大约每分钟 0.45 美分（约 3 分钱）。Key 只存在这个房间里，不给任何人。')
        : t('不用 Key，网站免费转，全站所有人每天一共 200 分钟，用完了第二天再录。')) + ' ' +
        t('由玩家主动点击“录私聊”开启。关闭本页仍会在后台转写；授权旁观者可实时查看，对局结束后在复盘“录音”中全员可见，并供 AI 复盘参考。')}>
        <div style={{ display: 'flex', gap: 10 }}>
          <STChoice selected={on} onClick={() => allowPrivateTalk(true)}><span style={rounded(16, 800)}>{t('允许')}</span></STChoice>
          <STChoice selected={!on} onClick={() => allowPrivateTalk(false)}><span style={rounded(16, 800)}>{t('不允许')}</span></STChoice>
        </div>
        {status ? <div style={{ ...rounded(14, 700), color: '#d23a3a', marginTop: 6 }}>{status}</div> : null}
      </STRow>
    </STSection>
  )
}

/** 旁观的人：不入座、不能发言投票；允许后能一直看魔典（说书人这边魔典一变就同步） */
// 没有旁观名单时（新手教程的演示房间不发）用的空列表：选择器每次返回新的 [] 会让 React 无限重渲染
const NO_SPECTATORS: NonNullable<RoomInfo['spectators']> = []

function Spectators() {
  const spectators = useHost((s) => s.room?.spectators ?? NO_SPECTATORS)
  const allow = useHost((s) => !!s.room?.watchGrimoire)
  return (
    <STSection title={t('旁观')}>
      <STRow title={t('允许旁观的人看魔典')} hint={t('允许后旁观的人看到的和你一样：完整的魔典、夜晚顺序、正在唤醒谁、记录，还有录音转的文字。')}>
        <div style={{ display: 'flex', gap: 10 }}>
          <STChoice selected={allow} onClick={() => setWatchGrimoire(true)}><span style={rounded(16, 800)}>{t('允许')}</span></STChoice>
          <STChoice selected={!allow} onClick={() => setWatchGrimoire(false)}><span style={rounded(16, 800)}>{t('不允许')}</span></STChoice>
        </div>
      </STRow>
      {spectators.length === 0 ? <div style={{ ...rounded(15), opacity: 0.6 }}>{t('还没有人旁观')}</div> : (
        <button onClick={openWatchChat} style={{ ...rounded(15, 800), alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 999, border: '1px solid var(--line)', color: 'var(--ink)' }}>
          <SFIcon name="bubble.left.and.bubble.right" size={15} />{t('旁观聊天')}
        </button>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {spectators.map((s) => (
          <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', flexShrink: 0, background: s.online ? '#34c759' : '#ff9f0a' }} />
            <span style={{ ...rounded(16, 800), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name || t('（没填昵称）')}</span>
            <button
              onClick={() => showAlert({
                title: t('请 {name} 离开旁观？', { name: s.name || t('这个人') }), message: t('他会回到选座位的页面。'),
                buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('移除'), role: 'destructive', action: () => kickSpectator(s.id) }],
              })}
              style={{ ...rounded(14, 800), padding: '6px 12px', borderRadius: 999, border: '1px solid var(--line)', flexShrink: 0 }}
            >{t('移除')}</button>
          </div>
        ))}
      </div>
    </STSection>
  )
}
