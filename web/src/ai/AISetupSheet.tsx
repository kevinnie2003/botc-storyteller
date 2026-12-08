// AI 配版：生成抽卡堆。对应 iPad 版 AI/AISetupViews.swift 里的 AISetupSheet
import { useState } from 'react'
import { runAIJob, useAIJob } from './jobs'
import type { Character } from '../game/types'
import { Sheet } from '../ui/Sheet'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { AIError } from './client'
import { setupSystem, setupUser, withHouseRules } from './prompts'
import { teamCounts } from '../game/builtins'
import { t } from '../i18n'
import {
  AIChip, AIFlow, AIPanelHeader, AIPillButton, AIProgressLine, AITextField, aiCompactPadding, aiPanelStyle, aiRequestJSON, strings, str,
  keyboardMargins, useKeyboardInset,
} from './common'

interface AIBagPlan {
  bag: Character[]
  unknownNames: string[]
  reasoning: string
  /** AI 自己数的：强信息位、每晚信息位、首夜信息位、错误信息来源、邪恶玩家各几个 */
  tally: string
  postDraw: string[]
}

const wishChips = [t('两边都有强信息位'), t('军团局（恶魔都是军团）'), t('疯子局（外来者有疯子，放两张恶魔牌）'), t('适合新手'), t('混乱一点，多些醉酒中毒')]
const teams = ['townsfolk', 'outsider', 'minion', 'demon']
const teamLabel = (team: string): string =>
  ({ townsfolk: t('镇民'), outsider: t('外来者'), minion: t('爪牙'), demon: t('恶魔') } as Record<string, string>)[team] ?? team

/** 标准配置（界面上显示的，提示词里用的是 prompts.ts 的 standardCounts） */
function standardCountsText(playerCount: number): string {
  const c = teamCounts[Math.min(Math.max(playerCount, 5), 15)] ?? [0, 0, 0, 0, 0]
  return t('镇民 {a}、外来者 {b}、爪牙 {c}、恶魔 {d}', { a: c[0], b: c[1], c: c[2], d: c[3] })
}
/** 自检那一行：AI 自己数的强信息位、错误信息来源这些，比说明淡一点 */
const tallyColor = 'color-mix(in srgb, var(--ink) 65%, transparent)'

export function AISetupSheet({ open, onClose, playableCharacters, playerCount, onApply }: {
  open: boolean
  onClose: () => void
  playableCharacters: Character[]
  playerCount: number
  onApply: (bag: Character[], notes: string) => void
}) {
  return (
    <Sheet open={open} onClose={onClose}>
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
  const [wish, setWish] = useState('')
  // 生成在后台跑（ai/jobs.ts），关掉面板也接着生成；剧本、人数变了就不显示上一个结果
  const jobKey = `${playerCount}|${playableCharacters.map((c) => c.name).join(',')}`
  const job = useAIJob<AIBagPlan>('setup', jobKey)
  const busy = !!job?.busy
  const startedAt = job?.startedAt ?? 0
  const progress = job?.progress ?? ''
  const errorText = job?.error ?? ''
  const plan = job?.result ?? null

  const cardsNeeded = Math.min(playerCount, 15)
  const compact = useCompact()
  const keyboard = useKeyboardInset(compact)

  const generate = () => {
    const candidates = playableCharacters.filter((c) => teams.includes(c.team))
    void runAIJob('setup', jobKey, { title: t('AI 配版') }, async (io) => {
      const object = await aiRequestJSON(
        withHouseRules(setupSystem),
        setupUser(candidates, playerCount, wish),
        t('正在写出配版…'),
        io.progress,
      )
      const result: AIBagPlan = { bag: [], unknownNames: [], reasoning: '', tally: '', postDraw: [] }
      for (const name of strings(object.bag)) {
        const character = candidates.find((c) => c.name === name)
        if (character) result.bag.push(character)
        else result.unknownNames.push(name)
      }
      result.reasoning = str(object.reasoning)
      result.tally = str(object.tally)
      result.postDraw = strings(object.post_draw)
      if (result.bag.length === 0) throw new AIError('badFormat', t('没有给出任何剧本里的角色'))
      return result
    })
  }

  if (compact) {
    // 手机上整页一起滚，不再分出里面的滚动区
    return (
      <div style={{ ...aiPanelStyle(10, aiCompactPadding), ...keyboardMargins(keyboard) }}>
        <AIPanelHeader title={t('AI 配版')} onClose={onClose} />
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 8 }}>
          <div style={rounded(15, 600)}>{t('{players} 名玩家，需要 {cards} 张牌。标准配置：{counts}', { players: playerCount, cards: cardsNeeded, counts: standardCountsText(playerCount) })}</div>
          <AITextField value={wish} onChange={setWish} placeholder={t('对这局配版的诉求（可不填）')} maxLines={4} style={{ flex: 'none' }} />
          <AIFlow>
            {wishChips.map((chip) => (
              <AIChip key={chip} text={chip} onClick={() => setWish((w) => (w === '' ? chip : w + t('；') + chip))} />
            ))}
          </AIFlow>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <AIPillButton
              text={busy ? t('配版中…') : plan === null ? t('生成配版') : t('重新生成')}
              filled
              onClick={generate}
              disabled={busy || playerCount < 5}
            />
            {busy ? <AIProgressLine since={startedAt} text={progress} /> : null}
            {playerCount < 5 ? <span style={{ ...rounded(14), color: 'var(--ai-red)' }}>{t('至少需要 5 名玩家')}</span> : null}
          </div>
          {errorText !== '' ? <div className="ai-select-text" style={{ ...rounded(15), color: 'var(--ai-red)' }}>{errorText}</div> : null}
          {plan !== null ? (
            <>
              <div className="ai-select-text" style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
                {teams.map((team) => {
                  const names = plan.bag.filter((c) => c.team === team).map((c) => c.name)
                  if (names.length === 0) return null
                  return <div key={team} style={rounded(16, 600)}>{t('{team} {n} 张：{names}', { team: teamLabel(team), n: names.length, names: names.join(t('、')) })}</div>
                })}
                {plan.bag.length !== cardsNeeded ? (
                  <div style={{ ...rounded(14, 700), color: 'var(--ai-red)' }}>
                    {t('AI 给了 {n} 张牌，需要 {need} 张，应用后请手动调整。', { n: plan.bag.length, need: cardsNeeded })}
                  </div>
                ) : null}
                {plan.unknownNames.length > 0 ? (
                  <div style={{ ...rounded(14, 700), color: 'var(--ai-red)' }}>
                    {t('不在剧本里，已忽略：{names}', { names: plan.unknownNames.join(t('、')) })}
                  </div>
                ) : null}
                {plan.tally !== '' ? <div style={{ ...rounded(14), color: tallyColor }}>{t('自检：{tally}', { tally: plan.tally })}</div> : null}
                {plan.reasoning !== '' ? <div style={{ ...rounded(15), paddingTop: 4, whiteSpace: 'pre-wrap' }}>{plan.reasoning}</div> : null}
                {plan.postDraw.length > 0 ? (
                  <>
                    <div style={{ ...rounded(15, 700), paddingTop: 4 }}>{t('抽完卡之后要做的事：')}</div>
                    {plan.postDraw.map((line, i) => <div key={i} style={rounded(15)}>{`${i + 1}. ${line}`}</div>)}
                  </>
                ) : null}
              </div>
              <div>
                <AIPillButton
                  text={t('应用到配版，去检查')}
                  filled
                  onClick={() => {
                    const notes = plan.postDraw.join('\n')
                    const bag = plan.bag
                    onClose()
                    onApply(bag, notes)
                  }}
                />
              </div>
            </>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div style={aiPanelStyle(12)}>
      <AIPanelHeader title={t('AI 配版')} onClose={onClose} />
      <div style={rounded(16, 600)}>{t('{players} 名玩家，需要 {cards} 张牌。标准配置：{counts}', { players: playerCount, cards: cardsNeeded, counts: standardCountsText(playerCount) })}</div>
      <AITextField value={wish} onChange={setWish} placeholder={t('对这局配版的诉求（可不填）')} maxLines={4} style={{ flex: 'none' }} />
      <AIFlow>
        {wishChips.map((chip) => (
          <AIChip key={chip} text={chip} onClick={() => setWish((w) => (w === '' ? chip : w + t('；') + chip))} />
        ))}
      </AIFlow>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <AIPillButton
          text={busy ? t('配版中…') : plan === null ? t('生成配版') : t('重新生成')}
          filled
          onClick={generate}
          disabled={busy || playerCount < 5}
        />
        {busy ? <AIProgressLine since={startedAt} text={progress} /> : null}
        {playerCount < 5 ? <span style={{ ...rounded(15), color: 'var(--ai-red)' }}>{t('至少需要 5 名玩家')}</span> : null}
      </div>
      {errorText !== '' ? <div className="ai-select-text" style={{ ...rounded(15), color: 'var(--ai-red)' }}>{errorText}</div> : null}
      {plan !== null ? (
        <>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
            <div className="ai-select-text" style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
              {teams.map((team) => {
                const names = plan.bag.filter((c) => c.team === team).map((c) => c.name)
                if (names.length === 0) return null
                return <div key={team} style={rounded(17, 600)}>{t('{team} {n} 张：{names}', { team: teamLabel(team), n: names.length, names: names.join(t('、')) })}</div>
              })}
              {plan.bag.length !== cardsNeeded ? (
                <div style={{ ...rounded(15, 700), color: 'var(--ai-red)' }}>
                  {t('AI 给了 {n} 张牌，需要 {need} 张，应用后请手动调整。', { n: plan.bag.length, need: cardsNeeded })}
                </div>
              ) : null}
              {plan.unknownNames.length > 0 ? (
                <div style={{ ...rounded(15, 700), color: 'var(--ai-red)' }}>
                  {t('不在剧本里，已忽略：{names}', { names: plan.unknownNames.join(t('、')) })}
                </div>
              ) : null}
              {plan.tally !== '' ? <div style={{ ...rounded(15), color: tallyColor }}>{t('自检：{tally}', { tally: plan.tally })}</div> : null}
              {plan.reasoning !== '' ? <div style={{ ...rounded(16), paddingTop: 4, whiteSpace: 'pre-wrap' }}>{plan.reasoning}</div> : null}
              {plan.postDraw.length > 0 ? (
                <>
                  <div style={{ ...rounded(16, 700), paddingTop: 4 }}>{t('抽完卡之后要做的事：')}</div>
                  {plan.postDraw.map((line, i) => <div key={i} style={rounded(16)}>{`${i + 1}. ${line}`}</div>)}
                </>
              ) : null}
            </div>
          </div>
          <div>
            <AIPillButton
              text={t('应用到配版，去检查')}
              filled
              onClick={() => {
                const notes = plan.postDraw.join('\n')
                const bag = plan.bag
                onClose()
                onApply(bag, notes)
              }}
            />
          </div>
        </>
      ) : <div style={{ flex: 1 }} />}
    </div>
  )
}
