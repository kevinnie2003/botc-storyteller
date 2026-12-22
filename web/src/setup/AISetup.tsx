// 配版页开着 AI 时多出来的几块：牌上面 AI 写的话（AISetupNotes）、底下的输入框（AISetupAsk）和按钮（AISetupButtons）、
// 正在生成的进度（AISetupBusy）。用到才下载（带着配版的提示词）
import { useState } from 'react'
import type { Character } from '../game/types'
import { cardIs } from '../game/rules'
import { useGame } from '../game/store'
import { CachedImage } from '../ui/CachedImage'
import { rounded, STChoice } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { AIBusy, AIErrorText, AITextField, faint, teamInk, toggleWish, useAIReady } from '../ai/common'
import { AISettingsView } from '../ai/AISettingsView'
import { cancelAIJob } from '../ai/jobs'
import { anotherBag, changeBag, fillBag, reviewBag } from '../ai/setupJob'
import { flipBag, setAISetup, swapCard, useAISetup, useSetupJob, type AIBag, type AIReview } from './aiSetup'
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

export function AISetupNotes() {
  const { bags, at, review } = useAISetup()
  const b = bags[at] as AIBag | undefined
  if (!b && !review) return <div style={phoneHint}>{t('想用的牌先点上，AI 补齐其余的。长按看能力。')}</div>
  return (
    <div style={{ background: 'var(--paper)', borderRadius: 16, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {bags.length > 1 ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ ...rounded(15, 800), flex: 1 }}>{t('第 {n} 套，共 {total} 套', { n: at + 1, total: bags.length })}</span>
          <Flip icon="chevron.left" label={t('上一套')} disabled={at === 0} onClick={() => flipBag(-1)} />
          <Flip icon="chevron.right" label={t('下一套')} disabled={at === bags.length - 1} onClick={() => flipBag(1)} />
        </div>
      ) : null}
      <Chosen />
      {review ? <Review review={review} /> : b ? <Bag b={b} /> : null}
    </div>
  )
}

/** 现在选着的牌，一眼看全：下面的牌要滑好几屏 */
function Chosen() {
  const flow = useSetupFlow()
  const bag = TEAM_ORDER.flatMap((team) => bagOf(flow).filter((c) => c.team === team))
  return bag.length ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px 12px' }}>{bag.map((c, i) => <Role key={i} c={c} />)}</div> : null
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
      {b.reasoning ? <div className="ai-select-text" style={text}>{b.reasoning}</div> : null}
      {lost.length ? <div style={warning}>{t('你选的{names}没有放进来', { names: lost.join(t('、')) })}</div> : null}
      {b.unknown.length ? <div style={warning}>{t('不在剧本里，已忽略：{names}', { names: b.unknown.join(t('、')) })}</div> : null}
      {b.postDraw.length ? (
        <div>
          <div style={{ ...rounded(15, 900), marginBottom: 3 }}>{t('抽完卡之后要做')}</div>
          <ul className="ai-select-text" style={{ ...rounded(15), lineHeight: 1.5, margin: 0, paddingLeft: 20 }}>{b.postDraw.map((line, i) => <li key={i}>{line}</li>)}</ul>
        </div>
      ) : null}
      {players > 15 ? <div style={{ ...rounded(15), lineHeight: 1.45 }}>{t('第 16 人起是旅行者，不在这 15 张里。抽完牌后，在小镇上给没抽到的 {n} 人选旅行者。', { n: players - 15 })}</div> : null}
      {b.tally ? <div className="ai-select-text" style={{ ...rounded(14), lineHeight: 1.45, color: faint(64) }}>{t('AI 数过：{tally}', { tally: b.tally })}</div> : null}
    </>
  )
}

const leanText = () => ({ good: t('善良方占便宜'), even: t('两边差不多'), evil: t('邪恶方占便宜') })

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

/** 输入框：没选够时写想要什么样的一局，选够了写想改哪里 */
export function AISetupAsk() {
  const ready = useAIReady()
  const draft = useAISetup((s) => s.draft)
  const error = useSetupJob()?.error
  const roles = useGame((s) => s.playableCharacters)
  const full = useShort() <= 0
  const [settings, setSettings] = useState(false)
  const change = () => { if (draft.trim()) changeBag(draft.trim()) }
  const chips = full
    ? [{ label: t('点评这一套'), run: () => void reviewBag() }, ...[t('善良方强一点'), t('邪恶方强一点')].map((label) => ({ label, run: () => changeBag(label) }))]
    : wishChips(roles).map((label) => ({ label, on: draft.includes(label), run: () => setAISetup({ draft: toggleWish(draft, label) }) }))
  if (!ready) return null
  return (
    <>
      <AIErrorText text={error} />
      <div className="scroll-hidden" style={{ display: 'flex', gap: 8, overflowX: 'auto', margin: '0 -12px', padding: '0 12px', flexShrink: 0 }}>
        {chips.map((c) => (
          <STChoice key={c.label} selected={'on' in c && !!c.on} onClick={c.run} style={{ padding: '7px 12px', flexShrink: 0, whiteSpace: 'nowrap', ...('on' in c && c.on ? null : { background: 'var(--panel2)' }) }}>
            <span style={rounded(15, 700)}>{c.label}</span>
          </STChoice>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
        <button aria-label={t('AI 设置')} onClick={() => setSettings(true)} style={{ width: 40, height: 44, flexShrink: 0, color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <SFIcon name="gearshape" size={22} weight="semibold" />
        </button>
        <AITextField value={draft} onChange={(v) => setAISetup({ draft: v })} maxLines={3} onSubmit={full ? change : fillBag} placeholder={full ? t('想改哪里？比如换掉酒鬼') : t('想要什么样的一局？不写也行')} />
        {full ? <button disabled={!draft.trim()} onClick={change} style={{ ...barButton(true), flex: 'none', height: 44, padding: '0 18px', opacity: draft.trim() ? 1 : 0.35 }}>{t('修改')}</button> : null}
      </div>
      <AISettingsView open={settings} onClose={() => setSettings(false)} />
    </>
  )
}

/** 底下那排按钮：还没选够时是“生成”，选够了和平时一样是“玩家开抽”（deal） */
export function AISetupButtons({ deal }: { deal: React.ReactNode }) {
  const ready = useAIReady()
  const players = useGame((s) => s.playerCount)
  const count = useSetupFlow(bagCount)
  const again = useAISetup((s) => s.bags.length > 0) && ready
  const short = useShort()
  const [settings, setSettings] = useState(false)
  const main = !ready ? <button style={barButton(true)} onClick={() => setSettings(true)}>{t('先填 AI Key')}</button>
    : players < 5 ? <button style={{ ...barButton(true), opacity: 0.35 }} disabled>{t('至少需要 5 名玩家')}</button>
      : <button style={barButton(true)} onClick={fillBag}>{count ? t('AI 补齐 {n} 张', { n: short }) : t('生成配版')}</button>
  return (
    <>
      {again
        ? <button style={{ ...barButton(), flex: '0 0 108px' }} onClick={anotherBag}>{t('换一套')}</button>
        : <button style={{ ...barButton(), flex: '0 0 108px' }} onClick={askBlindPick}>{t('玩家盲选')}</button>}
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
