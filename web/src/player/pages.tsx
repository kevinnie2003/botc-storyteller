// 玩家页点开的几页：私信说书人、玩家列表、全部角色、笔记、第一次入座的使用说明（2026-12-21 从 PlayerApp.tsx 拆出来）
import { useState, useRef, useMemo, useEffect, Suspense } from 'react'
import { isEnglish, t } from '../i18n'
import { page, field, bigButton } from './styles'
import { OffTableNote } from './messages'
import { CloseButton } from './groups'
import { PlainTextArea } from '../ui/PlainTextArea'
import { useBackLayer } from '../ui/backLayer'
import { rounded, STChoice } from '../ui/kit'
import { PhaseDivider } from '../online/PhaseDivider'
import { chatStamps, chatTimeText } from '../online/gameTime'
import { usePlayer, ackMessage, sendWhisper } from '../net/player'
import { isTextChoose, chooseWhat, chooseResult } from '../net/choose'
import { SFIcon } from '../ui/SFIcon'
import { LazyAvatar } from '../account/LazyAvatar'
import { defaultSetup } from '../game/defaultSetup'
import { deathCauseText } from './PhaseBanner'
import { makeCharacter, type Team } from '../game/types'
import type { ScriptCharacter } from '../net/protocol'
import type { LayoutData } from '../overlays/AllCharacterInfos'
import { CharacterInfosPage, SeatNotes } from './lazyParts'
import { showAlert } from '../ui/Alert'
import { noteEdited } from './roleLock'
import { useDraft } from './drafts'

export const whisperLabel = { ability: t('申请发动能力'), talk: t('申请私聊'), text: '' }
/** 私信说书人：和说书人的全部往来（以前单独的“记录”页也并进来了），下面写 */
export function WhisperPage({ onClose }: { onClose: () => void }) {
  useBackLayer(true, onClose)
  const sent = usePlayer((s) => s.sent)
  const sending = usePlayer((s) => s.sending)
  const myName = usePlayer((s) => s.name)
  const [text, setText] = useDraft('whisper')
  const inbox = usePlayer((s) => s.inbox)
  const scroller = useRef<HTMLDivElement>(null)
  // 和说书人的往来排在一起：我发的、他发来的文字、他让我选人、打字回答的问题和我的回答。发角色、看魔典只在中间写一行，不写是什么角色
  const lines = useMemo(() => {
    /** 同座位时，和我一起坐的人发的：写上是他发的 */
    const byMate = (by: string | undefined, state?: string) => (by && by !== myName ? [t('{name} 发的', { name: by }), state].filter(Boolean).join(' · ') : state)
    const out: { id: string; at: number; phase: string; mine: boolean; body: string; state?: string; note?: boolean }[] = sent.map((w) => ({
      id: w.id, at: w.sentAt, phase: w.phase, mine: true, state: byMate(w.by, w.readAt ? t('说书人已读') : t('未读')),
      body: w.kind !== 'text' && w.text ? t('{label}：{text}', { label: whisperLabel[w.kind], text: w.text }) : whisperLabel[w.kind] || w.text,
    }))
    for (const m of inbox) {
      if (m.cancelled) continue
      const said = { id: m.id, at: m.sentAt, phase: m.phase, mine: false }
      if (m.kind === 'text') out.push({ ...said, body: m.text })
      else if (m.kind === 'role') out.push({ ...said, note: true, body: t('说书人发来了你的角色') })
      else if (m.kind === 'grimoire') out.push({ ...said, note: true, body: t('说书人给你看了魔典') })
      else if (m.kind === 'choose' || m.kind === 'ask') {
        const what = m.kind === 'ask' || isTextChoose(m) ? t('说书人请你发动能力') : t('请选 {what}', { what: chooseWhat(m) })
        out.push({ ...said, body: m.kind === 'choose' && !isTextChoose(m) && m.text ? `${what}\n${m.text}` : m.text || what })
        const answer = m.kind === 'ask' ? (m.reply === undefined ? undefined : m.reply || t('这次不发动')) : m.picks && chooseResult(m)
        if (answer !== undefined) out.push({ id: `${m.id}-reply`, at: m.readAt ?? m.sentAt, phase: m.phase, mine: true, body: answer, state: byMate(m.by) })
      }
    }
    return out.sort((a, b) => a.at - b.at)
  }, [sent, inbox, myName])
  // 开着这一页时发来的文字，显示出来就算看过了（页面在前台才算）
  useEffect(() => {
    const fresh = inbox.filter((m) => m.kind === 'text' && !m.readAt && !m.cancelled)
    if (!fresh.length) return
    const mark = () => { if (document.visibilityState === 'visible') fresh.forEach((m) => ackMessage(m.id)) }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => document.removeEventListener('visibilitychange', mark)
  }, [inbox])
  const count = lines.length + sending.length
  const stamps = useMemo(() => chatStamps(lines.map((l) => l.at)), [lines])
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count])
  const send = () => {
    const body = text.trim()
    if (!body) return
    // 没连上也先记着，连上后自动发出（气泡下面写“发送中”）
    sendWhisper('text', body)
    setText('')
  }
  const note: React.CSSProperties = { ...rounded(12, 700), color: 'color-mix(in srgb, currentColor 60%, transparent)' }
  const bubble = (id: string, body: string, mine: boolean, state?: string, pending = false) => (
    <div key={id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', display: 'flex', flexDirection: 'column', gap: 2, alignItems: mine ? 'flex-end' : 'flex-start' }}>
      <span className="selectable-text" style={{
        ...rounded(16, 700), padding: '8px 12px', borderRadius: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.35,
        ...(pending ? { border: '1.5px dashed var(--muted)', color: 'var(--ink)' } : !mine ? { border: '1px solid var(--line)', color: 'var(--ink)' } : { border: '1px solid var(--line)', background: 'var(--ink)', color: 'var(--paper)' }),
      }}>{body}</span>
      {state ? <span style={note}>{state}</span> : null}
    </div>
  )
  return (
    <div data-tour="whisper-page" style={{ ...page, zIndex: 40, gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('私信说书人')}</div>
        <CloseButton onClick={onClose} />
      </div>
      <OffTableNote />
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {count === 0 ? <div style={{ ...rounded(15, 600), color: 'color-mix(in srgb, currentColor 60%, transparent)' }}>{t('还没有往来')}</div> : null}
        {lines.map((w, i) => {
          // 换了阶段（第一夜、第1天……）写一行，后面带时间；同一阶段里隔了 5 分钟以上也写时间，和群聊一样（2026-12-12 用户要的）
          const newPhase = !!w.phase && w.phase !== lines[i - 1]?.phase
          const time = newPhase ? <PhaseDivider key={`${w.id}-phase`} phase={w.phase} at={w.at} />
            : stamps[i] ? <span key={`${w.id}-time`} style={{ ...note, alignSelf: 'center', paddingTop: 4 }}>{chatTimeText(w.at)}</span> : null
          return [time, w.note ? <span key={w.id} style={{ ...note, alignSelf: 'center' }}>{w.body}</span> : bubble(w.id, w.body, w.mine, w.state)]
        })}
        {sending.map((w) => bubble(w.id, w.text, true, t('发送中…'), true))}
      </div>
      <div data-tour="whisper-input" style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexShrink: 0 }}>
        <PlainTextArea value={text} onChange={setText} maxLength={500} placeholder={t('想和说书人说的话')} style={{ ...field, flex: 1, minHeight: 48, maxHeight: 140, lineHeight: 1.4 }} />
        <button disabled={!text.trim()} onClick={send} style={{ ...rounded(17, 900), padding: '0 16px', height: 48, borderRadius: 14, background: 'var(--ink)', color: 'var(--paper)', opacity: text.trim() ? 1 : 0.35, flexShrink: 0 }}>{t('发送')}</button>
      </div>
    </div>
  )
}
/** 玩家列表：几号、昵称、在线、死活、死人票。随时能看，选人时不用抬头对座位 */
export const statBox: React.CSSProperties = {
  flex: 1, display: 'flex', flexDirection: 'column', gap: 2, padding: '8px 12px', borderRadius: 14, minWidth: 0,
  background: 'color-mix(in srgb, var(--ink) 8%, transparent)',
}
export function PlayersPage({ onClose }: { onClose: () => void }) {
  useBackLayer(true, onClose)
  return (
    <div data-tour="players-page" style={{ ...page, zIndex: 40, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('玩家列表')}</div>
        <button aria-label={t('关闭')} onClick={onClose} style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--ink)', color: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <SFIcon name="xmark" size={22} weight="bold" />
        </button>
      </div>
      <PlayersList />
    </div>
  )
}
/** 玩家列表的内容：活着几个、默认配置，下面每个座位一行（谁坐着、死了没、死人票）。玩家列表页和没被允许看魔典的旁观页共用 */
export function PlayersList() {
  const room = usePlayer((s) => s.room)
  const mySeat = usePlayer((s) => s.seat)
  const travelers = usePlayer((s) => s.script?.travelerSeats ?? 0)
  const seats = room?.seats ?? []
  // 场上活着几个（说书人还没同步死活时 alive 是空的，算全活）
  const alive = seats.filter((_, i) => room?.alive?.[i] !== false).length
  const setup = defaultSetup(seats.length - travelers)
  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
        <div style={statBox}>
          <span style={rounded(13, 700)}>{t('场上活着')}</span>
          <span style={rounded(22, 900)}>{t('{a} / {n} 人', { a: alive, n: seats.length })}</span>
        </div>
        {setup ? (
          // 英文的类型名长（Townsfolk、Outsider），这一格放宽一点，左边“场上活着”只写“6 / 8”用不了那么宽
          <div style={{ ...statBox, flex: isEnglish ? 2.4 : 1.6 }}>
            <span style={{ ...rounded(13, 700), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{travelers ? t('默认配置（+{n} 旅行者）', { n: travelers }) : t('默认配置')}</span>
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: isEnglish ? 8 : 4 }}>
              {[t('镇民'), t('外来者'), t('爪牙'), t('恶魔')].map((label, k) => (
                <span key={k} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0 }}>
                  <span style={rounded(22, 900)}>{setup[k]}</span>
                  <span style={{ ...rounded(11.5, 700), color: 'color-mix(in srgb, currentColor 70%, transparent)', whiteSpace: 'nowrap' }}>{label}</span>
                </span>
              ))}
            </span>
          </div>
        ) : null}
      </div>
      {/* 一人一矮行、不加框，十二三个人一屏看得全（2026-12-23 用户要的，以前一人一个粗框，只看得到九个） */}
      <div className="scroll-hidden" style={{ flex: '0 1 auto', minHeight: 0, overflowY: 'auto', background: 'var(--paper)', borderRadius: 16 }}>
        {seats.map((s, i) => {
          const dead = room?.alive?.[i] === false
          const vote = room?.deadVote?.[i] !== false
          const cause = deathCauseText(room?.deaths?.find((d) => d.seat === i))
          return (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', gap: 10, minHeight: 43, padding: '5px 14px 5px 10px',
              borderTop: i ? '1px solid var(--line)' : undefined,
            }}>
              {/* 没人坐的座位（没人用手机）：号码空心虚线圈，名字处淡淡写“空座位”，和真的昵称分开 */}
              <span style={{
                width: 32, height: 32, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box',
                // 自己的号码是黑底，一眼找得到；死了的变淡、号码划掉
                opacity: dead ? 0.5 : 1, textDecoration: dead ? 'line-through' : undefined,
                ...(s.taken ? i === mySeat ? { background: 'var(--ink)', color: 'var(--paper)' } : { background: 'var(--panel2)', color: 'var(--ink)' } : { border: '1.5px dashed color-mix(in srgb, var(--ink) 45%, transparent)', color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }),
                ...rounded(16, 900),
              }}>{i + 1}</span>
              {/* 登录了、挑了头像的人，名字前面放他的头像 */}
              {s.taken && s.avatar ? <LazyAvatar avatar={s.avatar} name={s.name} size={28} /> : null}
              {s.taken ? (
                <span style={{ ...rounded(16.5, 800), flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: dead ? 'color-mix(in srgb, var(--ink) 50%, transparent)' : undefined }}>
                  {s.name || t('（没填昵称）')}{i === mySeat ? t('（我）') : ''}
                </span>
              ) : (
                <span style={{ ...rounded(15, 600), flex: 1, minWidth: 0, color: 'color-mix(in srgb, var(--ink) 50%, transparent)', whiteSpace: 'nowrap' }}>{t('空座位')}</span>
              )}
              {dead ? <span style={{ ...rounded(13.5, 700), flexShrink: 0, color: 'var(--muted)' }}>{vote ? t('{cause} · 有死人票', { cause }) : t('{cause} · 票已用', { cause })}</span> : null}
            </div>
          )
        })}
      </div>
    </>
  )
}
/** 这一局剧本的全部角色能力和夜晚顺序：和说书人手机上的“全部角色能力”是同一页 */
export function ScriptPage({ onClose }: { onClose: () => void }) {
  useBackLayer(true, onClose)
  const script = usePlayer((s) => s.script)
  const data = useMemo<LayoutData>(() => {
    const toChars = (list: ScriptCharacter[] | undefined) => (list ?? []).map((c) => makeCharacter({
      id: c.id || c.name, name: c.name, ability: c.ability, imageURL: c.imageURL, team: c.team as Team,
      firstNightOrder: c.firstNightOrder ?? 0, otherNightOrder: c.otherNightOrder ?? 0,
    }))
    return { playableCharacters: toChars(script?.characters), travelersInPlay: toChars(script?.travelers), fabledInPlay: toChars(script?.fabled), jinxes: script?.jinxes ?? [], infoOrder: script?.infoOrder }
  }, [script])
  return <Suspense fallback={null}><CharacterInfosPage data={data} name={script?.name ?? ''} onClose={onClose} /></Suspense>
}
/** 第一次入座弹出的使用说明（看过存在 RoomIntroSeen，以前的 RoomFirstHint 是一行小字版）；账号页“使用说明”能再打开 */
export const INTRO_KEY = 'RoomIntroSeen'
export function FirstHint() {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(INTRO_KEY) === '1' } catch { return false } })
  if (hidden) return null
  const close = () => {
    try { localStorage.setItem(INTRO_KEY, '1') } catch { /* 存不了就算了 */ }
    setHidden(true)
  }
  return <IntroSheet onClose={close} onRules={() => { close(); window.dispatchEvent(new Event(OPEN_PLAYER_RULES)) }} />
}
export const OPEN_PLAYER_RULES = 'trident-player-rules'
export function IntroSheet({ onClose, onRules }: { onClose: () => void; onRules: () => void }) {
  useBackLayer(true, onClose)
  const rows: [string, string, string][] = [
    ['moon', t('夜里看手机'), t('说书人发来的信息、要你选人，会出现在屏幕中间，看完点确认。夜里请保持页面开着，屏幕会一直亮着。')],
    ['lock', t('我的角色'), t('长按底部的按钮查看角色，松手就藏起来。开始游戏后会自动锁住，免得被旁边的人看到，想看时先点锁解开。')],
    ['person.2', t('玩家'), t('谁还活着、谁有死人票、怎么死的，还有这个人数的默认配置。')],
    ['doc.on.doc', t('角色'), t('这个剧本的全部角色和能力，可以生成剧本图。')],
    ['person.crop.circle', t('账号'), t('登录后记战绩和成就；换座位、离开座位、改语言也在这里。')],
    ['pencil', t('笔记'), t('圆盘上点座位，标他是什么角色、像善良还是邪恶；也能随手写文字。只存在这台手机上。')],
    ['paperplane.fill', t('私信说书人'), t('想发动能力、想私聊，写好发给说书人。他发给你的信息、你每晚选了谁，也都在里面。')],
    ['eye.slash', t('别截图，别给别人看'), t('角色、信息、私信都只给你一个人看。把屏幕或截图给别人看算场外信息。有提线木偶、疯子、双生花这类角色时，恶魔、爪牙的信息一给别人看就是铁证。')],
  ]
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'var(--sheetdim)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, animation: 'st-fade .2s ease-out' }}>
      {/* 小屏手机一屏放不下：中间这段自己滑，底下的按钮一直看得到（2026-12-21） */}
      <div role="dialog" aria-label={t('使用说明')} className="st-raised" style={{
        width: 380, maxWidth: '100%', maxHeight: '100%', background: 'var(--paper)', color: 'var(--ink)', borderRadius: 22, overflow: 'hidden',
        border: '1px solid var(--line)', display: 'flex', flexDirection: 'column', animation: 'st-pop .25s ease-out',
      }}>
        <div className="scroll-hidden" style={{ flex: '0 1 auto', minHeight: 0, overflowY: 'auto', padding: '18px 16px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={rounded(22, 900)}>{t('怎么用')}</div>
        {rows.map(([icon, title, text]) => (
          <div key={title} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <span style={{ width: 32, height: 32, borderRadius: '50%', border: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <SFIcon name={icon} size={16} />
            </span>
            <div style={{ flex: 1, minWidth: 0, lineHeight: 1.4 }}>
              <div style={rounded(15.5, 900)}>{title}</div>
              <div style={{ ...rounded(13.5, 600), opacity: 0.75 }}>{text}</div>
            </div>
          </div>
        ))}
        </div>
        <div style={{ flexShrink: 0, borderTop: '1px solid var(--line)', padding: '12px 16px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button onClick={onRules} style={{ ...bigButton(false), padding: '12px 0' }}>{t('第一次玩血染钟楼？看新手规则')}</button>
          <button onClick={onClose} style={{ ...bigButton(true), padding: '12px 0' }}>{t('知道了')}</button>
        </div>
      </div>
    </div>
  )
}
/**
 * 笔记：两页。圆盘：座位围成一圈，点座位标角色、阵营、备注（SeatNotes）；文字：像备忘录一样随手记。
 * 都自动存在这台手机上，每局开始游戏时清空（roleLock.ts 的 autoClearNotes），也可以自己清空。上次看的哪页存在 RoomNotesTab
 */
export const NOTES_KEY = 'RoomPlayerNotes'
export const NOTES_TAB_KEY = 'RoomNotesTab'
export function NotesPage({ onClose }: { onClose: () => void }) {
  useBackLayer(true, onClose)
  const [tab, setTabState] = useState<'circle' | 'text'>(() => { try { return localStorage.getItem(NOTES_TAB_KEY) === 'text' ? 'text' : 'circle' } catch { return 'circle' } })
  const setTab = (v: 'circle' | 'text') => {
    setTabState(v)
    try { localStorage.setItem(NOTES_TAB_KEY, v) } catch { /* 存不了就算了 */ }
  }
  const [text, setText] = useState(() => { try { return localStorage.getItem(NOTES_KEY) ?? '' } catch { return '' } })
  const [saved, setSaved] = useState(true)
  const change = (v: string) => {
    setText(v)
    try { localStorage.setItem(NOTES_KEY, v); setSaved(true) } catch { setSaved(false) }
    noteEdited(usePlayer.getState().clockOffset, usePlayer.getState().room?.code)
  }
  return (
    <div style={{ ...page, zIndex: 40, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ ...rounded(22, 900), flex: 1 }}>{t('笔记')}</div>
        {tab === 'text' ? <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, currentColor 55%, transparent)' }}>{saved ? t('已自动保存') : t('存不下了')}</span> : null}
        <button aria-label={t('关闭')} onClick={onClose} style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--ink)', color: 'var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <SFIcon name="xmark" size={22} weight="bold" />
        </button>
      </div>
      {tab === 'circle' ? <Suspense fallback={<div style={{ flex: 1 }} />}><SeatNotes /></Suspense> : (<>
      <PlainTextArea
        value={text}
        onChange={change}
        placeholder={t('谁报了什么身份、你的推理……只存在这台手机上')}
        style={{ ...field, flex: 1, minHeight: 0, lineHeight: 1.5 }}
      />
      <button
        style={{ ...rounded(15, 800), alignSelf: 'center', padding: '6px 16px', borderRadius: 999, border: '1px solid var(--line)', opacity: text ? 1 : 0.35, flexShrink: 0 }}
        disabled={!text}
        onClick={() => {
          // 先收起键盘再弹确认框：iPhone 上键盘开着时弹窗，关掉后页面可能卡在半截
          ;(document.activeElement as HTMLElement | null)?.blur?.()
          showAlert({
            title: t('清空笔记？'), message: t('清空后找不回来。'),
            buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('清空'), role: 'destructive', action: () => change('') }],
          })
        }}
      >{t('清空')}</button>
      </>)}
      {/* 圆盘和文字的切换放在最下面，拇指够得着 */}
      <div style={{ display: 'flex', gap: 8, flexShrink: 0, justifyContent: 'center' }}>
        <STChoice selected={tab === 'circle'} onClick={() => setTab('circle')}><span style={rounded(15, 800)}>{t('圆盘')}</span></STChoice>
        <STChoice selected={tab === 'text'} onClick={() => setTab('text')}><span style={rounded(15, 800)}>{t('文字')}</span></STChoice>
      </div>
    </div>
  )
}
