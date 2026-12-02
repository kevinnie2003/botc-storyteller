// 夜晚顺序每一行下面的联机按钮：发信息、让他选、要他发动，间谍和寡妇还能发魔典；首夜的爪牙信息和恶魔信息预先写好、改完再发
import { useState } from 'react'
import { useGame } from '../game/store'
import type { OrderInfo } from '../game/types'
import { firstNightInfo, hasBlankLine, seatIs } from '../game/rules'
import { rounded, STChoice, STPageHeader } from '../ui/kit'
import { Sheet } from '../ui/Sheet'
import { useCompact } from '../ui/compact'
import { alertInputValue, showAlert } from '../ui/Alert'
import { PlainTextArea } from '../ui/PlainTextArea'
import { lastMessageFor, messageStatus, replyTo, sendAsk, sendChoose, sendGrimoire, sendTexts, useHost } from '../net/host'
import { GRIMOIRE_VIEWERS } from '../net/grimoire'

const chip: React.CSSProperties = {
  ...rounded(14, 800), padding: '5px 11px', borderRadius: 999, border: '2px solid var(--ink)', color: 'var(--ink)', flexShrink: 0,
}

/** 看提示里写的“两名玩家”之类，猜要选几个人 */
function guessCount(reminder: string): number {
  if (/三名|3名/.test(reminder)) return 3
  if (/两名|2名|二名/.test(reminder)) return 2
  return 1
}

interface Draft {
  title: string
  notes: string[]
  items: { seat: number; text: string }[]
}

export function OrderActions({ info }: { info: OrderInfo }) {
  const [draft, setDraft] = useState<Draft | null>(null)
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
    const open = () => setDraft({ title: info.playerID === -2 ? '发给爪牙：恶魔是谁' : '发给恶魔：爪牙和伪装', notes, items })
    return (
      <div onPointerDown={stop} onPointerUp={stop} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 5 }}>
        <button style={{ ...chip, opacity: ready ? 1 : 0.35 }} disabled={!ready} onClick={open}>发到手机…</button>
        {!ready ? <span style={{ ...rounded(13, 600), opacity: 0.6 }}>{items.length ? '有人还没入座' : poppy && info.playerID === -2 ? '罂粟种植者在场，爪牙不知道恶魔是谁' : '场上没有这类角色'}</span> : null}
        {draft ? <DraftSheet draft={draft} onClose={() => setDraft(null)} /> : null}
      </div>
    )
  }

  if (info.playerID < 0) return null
  const seat = info.playerID
  const taken = !!room?.seats[seat]?.taken
  // 只看这一晚（这个阶段）发的，新的一晚从头开始
  const last = lastMessageFor(messages, seat, room?.phase ?? '')
  const status = !taken ? '没入座'
    : !last ? ''
    : messageStatus(last)

  const openNotepad = () => replyTo(seat)
  const choose = () => {
    const guess = guessCount(info.reminder)
    const counts = [guess, ...[1, 2, 3].filter((n) => n !== guess)]
    showAlert({
      title: `让 ${seat + 1}号 ${info.characterName} 在手机上选人`,
      message: '他选好后会显示在这里，也会记进整局记录',
      sheet: true,
      buttons: [
        ...counts.map((n) => ({ label: `选 ${n} 名玩家`, action: () => { sendChoose(seat, n, `${info.characterName}：请选择 ${n} 名玩家`) } })),
        { label: '取消', role: 'cancel' as const },
      ],
    })
  }

  return (
    <div onPointerDown={stop} onPointerUp={stop} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 5 }}>
      <button style={{ ...chip, opacity: taken ? 1 : 0.35 }} disabled={!taken} onClick={openNotepad}>发信息</button>
      <button style={{ ...chip, opacity: taken ? 1 : 0.35 }} disabled={!taken} onClick={choose}>让他选</button>
      <button style={{ ...chip, opacity: taken ? 1 : 0.35 }} disabled={!taken} onClick={() => askAbility(seat, info.characterName)}>要他发动</button>
      {GRIMOIRE_VIEWERS.includes(info.characterName) ? (
        <button style={{ ...chip, opacity: taken ? 1 : 0.35 }} disabled={!taken} onClick={() => confirmGrimoire(seat, info.characterName)}>发魔典</button>
      ) : null}
      {status ?<span style={{ ...rounded(13, 700), opacity: 0.7 }}>{status}</span> : null}
    </div>
  )
}

/** 给间谍、寡妇看魔典：发错人就全漏了，先确认一次 */
function confirmGrimoire(seat: number, characterName: string) {
  showAlert({
    title: `把魔典发给 ${seat + 1}号 ${characterName}？`,
    message: '他会看到现在魔典上的全部内容：每个人的角色、死活、标记和恶魔伪装。想隐瞒或者作假，先改好魔典再发。天亮后会自动收回。',
    buttons: [
      { label: '取消', role: 'cancel' },
      { label: '发魔典', action: () => { sendGrimoire(seat) } },
    ],
  })
}

/** 要某个座位发动能力：写一句提示，玩家在手机上打字回复 */
export function askAbility(seat: number, characterName: string) {
  showAlert({
    title: `要 ${seat + 1}号${characterName ? ` ${characterName}` : ''} 发动能力`,
    message: '写给他的提示，他在手机上打字回复你',
    input: { placeholder: '比如：请写下你猜的玩家和角色', value: characterName ? `${characterName}：请发动你的能力，写下你的选择` : '请发动你的能力，写下你的选择' },
    buttons: [
      { label: '取消', role: 'cancel' },
      { label: '发送', action: () => { sendAsk(seat, alertInputValue().trim() || '请发动你的能力') } },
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
  const blank = texts.map((t) => !!t.trim() && hasBlankLine(t.trim()))
  const ready = texts.some((t) => t.trim()) && !blank.some(Boolean)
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
        <STPageHeader title={draft.title} onClose={onClose} closeLabel="取消" />
        <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {draft.notes.map((n) => (
            <div key={n} style={{ ...rounded(15, 700), lineHeight: 1.4, color: 'var(--warningRed)' }}>{n}</div>
          ))}
          <div style={{ ...rounded(14, 600), opacity: 0.65 }}>已经按场上情况写好了，可以直接改。清空的那条不发。</div>
          {draft.items.map((x, i) => (
            <div key={x.seat} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={rounded(16, 900)}>
                {x.seat + 1}号{players[x.seat]?.name ? ` ${players[x.seat].name}` : ''}{seatIs(players[x.seat], states[x.seat], '疯子') ? '（疯子）' : ''} 会看到
              </div>
              <PlainTextArea
                value={texts[i]}
                onChange={(text) => setTexts((v) => v.map((t, j) => (j === i ? text : t)))}
                maxLength={2000}
                style={{
                  ...rounded(17, 700), width: '100%', padding: '10px 12px', borderRadius: 14, border: '2.5px solid var(--ink)',
                  background: 'var(--paper)', color: 'var(--ink)', lineHeight: 1.4, outline: 'none', minHeight: '6.2em', flexShrink: 0,
                }}
              />
              {blank[i] ? <div style={{ ...rounded(14, 700), color: 'var(--warningRed)' }}>还有一行没填完，填好或者整条清空才能发送</div> : null}
            </div>
          ))}
        </div>
        <div style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          <STChoice selected disabled={!ready} onClick={send} style={{ width: '100%' }}>
            <span style={rounded(18, 900)}>发送</span>
          </STChoice>
        </div>
      </div>
    </Sheet>
  )
}
