// 配版页开着 AI 时多出来的几块：牌上面 AI 写的话（AISetupNotes）、底下的输入框（AISetupAsk）和按钮（AISetupButtons）、
// 正在生成的进度（AISetupBusy）。用到才下载（带着配版的提示词）
import { useState } from 'react'
import type { Character } from '../game/types'
import { cardIs } from '../game/rules'
import { useGame } from '../game/store'
import { CachedImage } from '../ui/CachedImage'
import { rounded, STChoice } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { showAlert } from '../ui/Alert'
import { AIBusy, AIErrorText, AITextField, faint, teamInk, toggleWish, useAIReady } from '../ai/common'
import { AISettingsView } from '../ai/AISettingsView'
import { cancelAIJob } from '../ai/jobs'
import { changeBag, fillBag, reviewBag } from '../ai/setupJob'
import { bagText, chosenBy, dropCard, goToBag, newBag, setAISetup, swapCard, useAISetup, useSetupJob, type AIAsking, type AIBag, type AIReview } from './setupDraft'
import { askBlindPick, bagCount, bagOf, cardsShort, TEAM_ORDER, useSetupFlow } from './flowState'
import { barButton, phoneHint } from './styles'
import { t } from '../i18n'

/** 还差几张（负的是多了） */
const useShort = () => {
  const players = useGame((s) => s.playerCount)
  return cardsShort(useSetupFlow(bagCount), players)
}

/** 预设的要求：剧本里有军团、疯子才给那两个 */
const wishChips = (roles: Character[]): string[] => [
  t('有新手'),
  ...(roles.some((c) => cardIs(c, '军团')) ? [t('军团局（恶魔都是军团）')] : []), // i18n-ignore 认角色
  ...(roles.some((c) => cardIs(c, '疯子')) ? [t('疯子局（外来者有疯子，放两张恶魔牌）')] : []), // i18n-ignore
]

/** 牌上面的卡片：第几套、选着哪几张、AI 写的说明或者点评。正在生成时写在做什么 */
export function AISetupNotes() {
  const { bags, at, fresh, review, reviewOff, dropped, asking } = useAISetup()
  const busy = !!useSetupJob()?.busy
  const flow = useSetupFlow()
  const short = useShort()
  const ready = useAIReady()
  const b = bags[at] as AIBag | undefined
  const now = bagOf(flow)
  if (busy) {
    return <div style={card}>
      <div style={rounded(17, 900)}>{asking ? askingText(asking, short) : t('AI 正在配版…')}</div>
      <Chosen bag={now} />
    </div>
  }
  if (!b && !bags.length && !now.length) return <div style={phoneHint}>{t('先点选想保留的角色，其余由 AI 补齐。长按可查看能力。')}</div>
  const never = short > 0 ? chosenBy(now, b, b?.dropped ?? dropped).dropped : []
  const showing = review && !reviewOff
  return (
    <div style={card}>
      {bags.length > (b ? 1 : 0) || fresh ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ ...rounded(15, 800), flex: 1 }}>{b ? t('第 {n} 套，共 {total} 套', { n: at + 1, total: bags.length }) : t('新的一套')}</span>
          <Flip icon="chevron.left" label={t('上一套')} disabled={at === 0} onClick={() => goToBag(at - 1)} />
          <Flip icon="chevron.right" label={t('下一套')} disabled={at >= bags.length - (fresh ? 0 : 1)} onClick={() => goToBag(at + 1)} />
        </div>
      ) : null}
      <Chosen bag={now} onTap={askDrop} />
      {!b && short > 0 ? <div style={{ ...rounded(15), lineHeight: 1.45 }}>{!bags.length ? t('保留已选角色，其余由 AI 补齐。') : now.length ? t('保留已选角色，其余由 AI 重新生成。') : t('将重新生成整套配置，可先点选需要保留的角色。')}</div> : null}
      {never.length ? <div style={small}>{t('取消过，不会再选：{names}', { names: never.join(t('、')) })}</div> : null}
      {showing ? <Review review={review} /> : b ? <Bag b={b} /> : null}
      {ready && short === 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {review && (b || reviewOff) ? <Pill text={showing ? t('看说明') : t('看点评')} onClick={() => setAISetup({ reviewOff: !reviewOff })} /> : null}
          {!review || review.of !== bagText(now) ? <Pill text={review ? t('再点评一次') : t('点评这一套')} onClick={() => void reviewBag()} /> : null}
        </div>
      ) : null}
    </div>
  )
}

const card: React.CSSProperties = { background: 'var(--paper)', borderRadius: 16, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }
const small: React.CSSProperties = { ...rounded(14), lineHeight: 1.45, color: faint(64) }

const askingText = (a: AIAsking, short: number) =>
  a.kind === 'review' ? t('AI 正在点评，牌不会变。')
    : a.kind === 'change' ? t('AI 正在改：{wish}', { wish: a.text })
      : a.keep ? t('保留已选角色，AI 正在补齐其余 {n} 张…', { n: short }) : t('AI 正在配版…')

const Pill = ({ text, onClick }: { text: string; onClick: () => void }) => (
  <STChoice selected={false} onClick={onClick} style={{ padding: '7px 14px' }}><span style={rounded(15, 800)}>{text}</span></STChoice>
)

const askDrop = (c: Character) => showAlert({
  title: c.name, message: c.ability,
  buttons: [{ label: t('排除此角色'), action: () => dropCard(c) }, { label: t('好'), role: 'cancel' }],
})

/** 现在选着的牌，一眼看全：下面的牌要滑好几屏。点一下看能力，也能直接去掉 */
function Chosen({ bag, onTap }: { bag: Character[]; onTap?: (c: Character) => void }) {
  const sorted = TEAM_ORDER.flatMap((team) => bag.filter((c) => c.team === team))
  return sorted.length ? (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {sorted.map((c, i) => (
        <button key={i} disabled={!onTap} onClick={() => onTap?.(c)} style={{ padding: '4px 10px 4px 6px', borderRadius: 12, background: 'var(--panel2)' }}><Role c={c} /></button>
      ))}
    </div>
  ) : null
}

function Flip({ icon, label, disabled, onClick }: { icon: string; label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button aria-label={label} disabled={disabled} onClick={onClick} style={{
      width: 36, height: 36, borderRadius: 18, background: 'var(--panel2)', color: 'var(--ink)', opacity: disabled ? 0.35 : 1,
      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    }}><SFIcon name={icon} size={18} weight="bold" /></button>
  )
}

const text: React.CSSProperties = { ...rounded(16), lineHeight: 1.5, whiteSpace: 'pre-wrap' }
const warning: React.CSSProperties = { ...rounded(15, 700), lineHeight: 1.45, color: 'var(--ai-red)' }

function Bag({ b }: { b: AIBag }) {
  const players = useGame((s) => s.playerCount)
  // 他先选的牌 AI 没留下（酒鬼这类换成了代替的牌，理由写在上面的话里）
  const lost = b.kept.filter((n) => !b.bag.some((c) => c.name === n))
  return (
    <>
      {b.wish ? <div style={small}>{t('要求：{wish}', { wish: b.wish })}</div> : null}
      {b.reasoning ? <div className="ai-select-text" style={text}>{b.reasoning}</div> : null}
      {lost.length ? <div style={warning}>{t('未包含你指定的角色：{names}', { names: lost.join(t('、')) })}</div> : null}
      {b.unknown.length ? <div style={warning}>{t('不在剧本里，已忽略：{names}', { names: b.unknown.join(t('、')) })}</div> : null}
      {b.postDraw.length ? (
        <div>
          <div style={{ ...rounded(15, 900), marginBottom: 3 }}>{t('抽完卡之后要做')}</div>
          <ul className="ai-select-text" style={{ ...rounded(15), lineHeight: 1.5, margin: 0, paddingLeft: 20 }}>{b.postDraw.map((line, i) => <li key={i}>{line}</li>)}</ul>
        </div>
      ) : null}
      {players > 15 ? <div style={{ ...rounded(15), lineHeight: 1.45 }}>{t('第 16 人起是旅行者，不在这 15 张里。抽完牌后，在小镇上给没抽到的 {n} 人选旅行者。', { n: players - 15 })}</div> : null}
    </>
  )
}

const leanText = () => ({ good: t('善良方更容易赢'), even: t('两边差不多'), evil: t('邪恶方更容易赢') })

function Review({ review }: { review: AIReview }) {
  const flow = useSetupFlow()
  const picked = new Set(bagOf(flow).map((c) => c.name))
  return (
    <>
      {review.lean ? <div style={rounded(17, 900)}>{leanText()[review.lean]}</div> : null}
      <div className="ai-select-text" style={text}>{review.text}</div>
      {review.swaps.map((s, i) => {
        // 换没换上看现在选着哪些牌，说书人自己点过也对得上
        const done = picked.has(s.in.name) && !picked.has(s.out.name)
        return <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
              <Role c={s.out} /><SFIcon name="arrow.right" size={15} weight="bold" /><Role c={s.in} />
            </div>
            {s.why ? <div style={{ ...rounded(14), lineHeight: 1.4, color: faint(64) }}>{s.why}</div> : null}
          </div>
          <STChoice selected={!done} disabled={!done && !picked.has(s.out.name)} onClick={() => (done ? swapCard(s.in, s.out) : swapCard(s.out, s.in))} style={{ flexShrink: 0 }}>
            <span style={rounded(15, 800)}>{done ? t('换回来') : t('换上')}</span>
          </STChoice>
        </div>
      })}
    </>
  )
}

const Role = ({ c }: { c: Character }) => (
  <span style={{ ...rounded(16, 800), display: 'inline-flex', alignItems: 'center', gap: 4, color: teamInk(c.team) }}><CachedImage url={c.imageURL} size={26} />{c.name}</span>
)

/** 输入框：没选够时写想要什么样的一局，选够了写想改哪里。上面几个词点一下只是写进去，点按钮才开始 */
export function AISetupAsk() {
  const ready = useAIReady()
  const { wish, draft, bags, at } = useAISetup()
  const error = useSetupJob()?.error
  const roles = useGame((s) => s.playableCharacters)
  const full = useShort() <= 0
  const [settings, setSettings] = useState(false)
  // “新的一套”还没选够时写的是整套的要求，别的时候写的是改动
  const whole = !full && !bags[at]
  const value = whole ? wish : draft
  const set = (v: string) => setAISetup(whole ? { wish: v } : { draft: v })
  const chips = full ? [t('善良方强一点'), t('邪恶方强一点')] : wishChips(roles)
  if (!ready) return null
  return (
    <>
      <AIErrorText text={error} />
      <div className="scroll-hidden" style={{ display: 'flex', gap: 8, overflowX: 'auto', margin: '0 -12px', padding: '0 12px', flexShrink: 0 }}>
        {chips.map((label) => {
          const on = value.includes(label)
          return (
            <STChoice key={label} selected={on} onClick={() => set(toggleWish(value, label))} style={{ padding: '7px 12px', flexShrink: 0, whiteSpace: 'nowrap', ...(on ? null : { background: 'var(--panel2)' }) }}>
              <span style={rounded(15, 700)}>{label}</span>
            </STChoice>
          )
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
        <button aria-label={t('AI 设置')} onClick={() => setSettings(true)} style={{ width: 40, height: 44, flexShrink: 0, color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <SFIcon name="gearshape" size={22} weight="semibold" />
        </button>
        <AITextField value={value} onChange={set} maxLines={3} onSubmit={full ? changeBag : undefined} placeholder={full ? t('调整要求，例如“换掉酒鬼”') : t('想要什么样的一局？不写也行')} />
        {full ? <button disabled={!draft.trim()} onClick={changeBag} style={{ ...barButton(true), flex: 'none', height: 44, padding: '0 18px', opacity: draft.trim() ? 1 : 0.35 }}>{t('修改')}</button> : null}
      </div>
      <AISettingsView open={settings} onClose={() => setSettings(false)} />
    </>
  )
}

/** 底下那排按钮：还没选够时是“生成”，选够了和平时一样是“玩家开抽”（deal）。左边在 AI 给的一套上是“换一套”，在“新的一套”上是“返回” */
export function AISetupButtons({ deal }: { deal: React.ReactNode }) {
  const ready = useAIReady()
  const players = useGame((s) => s.playerCount)
  const count = useSetupFlow(bagCount)
  const { bags, at, from } = useAISetup()
  const short = useShort()
  const [settings, setSettings] = useState(false)
  const left = (text: string, onClick: () => void) => <button style={{ ...barButton(), flex: '0 0 108px' }} onClick={onClick}>{text}</button>
  const main = !ready ? <button style={barButton(true)} onClick={() => setSettings(true)}>{t('先填 AI Key')}</button>
    : players < 5 ? <button style={{ ...barButton(true), opacity: 0.35 }} disabled>{t('至少需要 5 名玩家')}</button>
      : <button style={barButton(true)} onClick={fillBag}>{count ? t('AI 补齐 {n} 张', { n: short }) : t('生成配版')}</button>
  return (
    <>
      {bags[at] && ready ? left(t('换一套'), newBag) : bags.length ? left(t('返回'), () => goToBag(bags[from] ? from : bags.length - 1)) : left(t('玩家盲选'), askBlindPick)}
      {short > 0 ? main : deal}
      <AISettingsView open={settings} onClose={() => setSettings(false)} />
    </>
  )
}

export function AISetupBusy() {
  const job = useSetupJob()
  if (!job?.busy) return null
  return <div style={{ flex: 1, minWidth: 0 }}><AIBusy since={job.startedAt} text={job.progress} onStop={() => cancelAIJob('setup')} /></div>
}
