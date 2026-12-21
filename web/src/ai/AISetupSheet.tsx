// AI 配版：生成抽卡堆
import { useState } from 'react'
import { runAIJob, useAIJob } from './jobs'
import type { Character } from '../game/types'
import { Sheet } from '../ui/Sheet'
import { rounded } from '../ui/kit'
import { AIError } from './client'
import { setupSystem, setupUser, withHouseRules } from './prompts'
import { teamCounts } from '../game/builtins'
import { cardIs } from '../game/rules'
import { t } from '../i18n'
import { AIActions, AIButton, aiCard, AIErrorText, AIPanel, AIRole, aiRequestJSON, AIWish, str, strings, teamInk, aiSheetWidth } from './common'

interface AIBagPlan {
  bag: Character[]
  unknownNames: string[]
  reasoning: string
  /** AI 自己数的：强信息位、每晚信息位、首夜信息位、错误信息来源、邪恶玩家各几个 */
  tally: string
  postDraw: string[]
}

/** 预设的诉求：剧本里有军团、疯子才给那两个 */
const wishChips = (roles: Character[]): string[] => [
  t('有新手'),
  ...(roles.some((c) => cardIs(c, '军团')) ? [t('军团局（恶魔都是军团）')] : []), // i18n-ignore 认角色
  ...(roles.some((c) => cardIs(c, '疯子')) ? [t('疯子局（外来者有疯子，放两张恶魔牌）')] : []), // i18n-ignore
]
const teams = ['townsfolk', 'outsider', 'minion', 'demon']
const teamLabel = (team: string): string =>
  ({ townsfolk: t('镇民'), outsider: t('外来者'), minion: t('爪牙'), demon: t('恶魔') } as Record<string, string>)[team] ?? team

/** 标准配置：镇民、外来者、爪牙、恶魔各几张（提示词里用的是 prompts.ts 的 standardCounts） */
const standardOf = (playerCount: number): number[] => teamCounts[Math.min(Math.max(playerCount, 5), 15)] ?? [0, 0, 0, 0]

/** 写到一半的诉求，关掉再打开还在 */
let wishDraft = ''

export function AISetupSheet({ open, onClose, playableCharacters, playerCount, onApply }: {
  open: boolean
  onClose: () => void
  playableCharacters: Character[]
  playerCount: number
  onApply: (bag: Character[], notes: string) => void
}) {
  return (
    <Sheet open={open} onClose={onClose} width={aiSheetWidth}>
      {open ? <SetupBody onClose={onClose} playableCharacters={playableCharacters} playerCount={playerCount} onApply={onApply} /> : null}
    </Sheet>
  )
}

function SetupBody({ onClose, playableCharacters, playerCount, onApply }: {
  onClose: () => void
  playableCharacters: Character[]
  playerCount: number
  onApply: (bag: Character[], notes: string) => void
}) {
  const [wish, setWish] = useState(wishDraft)
  const changeWish = (v: string) => { wishDraft = v; setWish(v) }
  // 生成在后台跑（ai/jobs.ts），关掉面板也接着生成；剧本、人数变了就不显示上一个结果
  const jobKey = `${playerCount}|${playableCharacters.map((c) => c.name).join(',')}`
  const job = useAIJob<AIBagPlan>('setup', jobKey)
  const plan = job?.busy ? null : job?.result ?? null
  const cardsNeeded = Math.min(playerCount, 15)
  const standard = standardOf(playerCount)

  const generate = () => {
    const candidates = playableCharacters.filter((c) => teams.includes(c.team))
    void runAIJob('setup', jobKey, { title: t('AI 配版') }, async (io) => {
      const object = await aiRequestJSON(withHouseRules(setupSystem), setupUser(candidates, playerCount, wish), t('正在写出配版…'), io)
      const result: AIBagPlan = { bag: [], unknownNames: [], reasoning: '', tally: '', postDraw: [] }
      for (const name of strings(object.bag)) {
        const character = candidates.find((c) => c.name === name)
        if (character) result.bag.push(character)
        else result.unknownNames.push(name)
      }
      result.reasoning = str(object.reasoning)
      result.tally = str(object.tally)
      result.postDraw = strings(object.post_draw)
      if (result.bag.length === 0) throw new AIError('badFormat', t('AI 给的角色都不在这个剧本里'))
      return result
    })
  }
  const apply = () => {
    if (!plan) return
    onClose()
    onApply(plan.bag, plan.postDraw.join('\n'))
  }

  return (
    <AIPanel title={t('AI 配版')} onClose={onClose} footer={
      <AIActions name="setup" job={job} has={!!plan}>
        {plan ? <>
          <AIButton text={t('换一套')} onClick={generate} />
          <AIButton filled text={t('放进抽卡堆，去检查')} onClick={apply} style={{ flexGrow: 2 }} />
        </> : <AIButton filled text={playerCount < 5 ? t('至少需要 5 名玩家') : t('生成配版')} onClick={generate} disabled={playerCount < 5} />}
      </AIActions>
    }>
      {plan ? null : (
        <div style={{ ...rounded(16, 700), lineHeight: 1.5 }}>
          {t('{n} 人局，标准是', { n: playerCount })}
          {teams.map((team, i) => <span key={team} style={{ color: teamInk(team), marginLeft: 8, whiteSpace: 'nowrap' }}>{teamLabel(team)} {standard[i]}</span>)}
        </div>
      )}
      <AIWish value={wish} onChange={changeWish} placeholder={t('想要什么样的一局？不写也行')} chips={wishChips(playableCharacters)} folded={!!plan} />
      <AIErrorText text={job?.error} />
      {plan ? <>
        <Bag bag={plan.bag} standard={standard} />
        {plan.bag.length !== cardsNeeded ? <div style={warning}>{t('AI 给了 {n} 张牌，需要 {need} 张，放进去以后要手动调整。', { n: plan.bag.length, need: cardsNeeded })}</div> : null}
        {playerCount > 15 ? <div style={{ ...rounded(15, 700), lineHeight: 1.45 }}>{t('第 16 人起是旅行者，不在这 15 张里。抽完牌后，在小镇上给没抽到的 {n} 人选旅行者。', { n: playerCount - 15 })}</div> : null}
        {plan.unknownNames.length > 0 ? <div style={warning}>{t('不在剧本里，已忽略：{names}', { names: plan.unknownNames.join(t('、')) })}</div> : null}
        {plan.reasoning !== '' ? <div className="ai-select-text" style={{ ...rounded(16), lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{plan.reasoning}</div> : null}
        {plan.postDraw.length > 0 ? (
          <div>
            <div style={{ ...rounded(16, 900), marginBottom: 5 }}>{t('抽完卡之后要做')}</div>
            <ul className="ai-select-text" style={{ ...rounded(16), lineHeight: 1.5, margin: 0, paddingLeft: 20 }}>{plan.postDraw.map((line, i) => <li key={i}>{line}</li>)}</ul>
          </div>
        ) : null}
        {plan.tally !== '' ? <div className="ai-select-text" style={{ ...rounded(14), lineHeight: 1.5, color: 'var(--ai-secondary)' }}>{t('AI 数过：{tally}', { tally: plan.tally })}</div> : null}
      </> : null}
    </AIPanel>
  )
}

const warning: React.CSSProperties = { ...rounded(15, 700), lineHeight: 1.45, color: 'var(--ai-red)' }

/** 配好的牌：按阵营分开，和标准数量不一样的写出来；点一个角色看能力 */
function Bag({ bag, standard }: { bag: Character[]; standard: number[] }) {
  const [open, setOpen] = useState<Character | null>(null)
  return (
    <div style={{ ...aiCard, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 18px' }}>
        {teams.map((team, i) => {
          const list = bag.filter((c) => c.team === team)
          if (!list.length) return null
          return (
            <div key={team} style={team === 'townsfolk' ? { width: '100%' } : undefined}>
              <div style={{ ...rounded(15, 900), color: teamInk(team), marginBottom: 2, whiteSpace: 'nowrap' }}>
                {teamLabel(team)} {list.length}
                {list.length !== standard[i] ? <span style={{ ...rounded(13), marginLeft: 6, color: 'var(--ai-secondary)' }}>{t('标准 {n}', { n: standard[i] })}</span> : null}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', marginLeft: -6 }}>
                {list.map((c, k) => <AIRole key={k} character={c} selected={open?.name === c.name} onClick={() => setOpen(open?.name === c.name ? null : c)} />)}
              </div>
            </div>
          )
        })}
      </div>
      {open ? <div style={{ ...rounded(15), lineHeight: 1.5, borderTop: '1px solid var(--line)', paddingTop: 10 }}><b style={{ color: teamInk(open.team) }}>{open.name}</b> {open.ability}</div> : null}
    </div>
  )
}
