// 玩家抽完卡之后，让 AI 决定谁是酒鬼、提线木偶、疯子等，并选恶魔伪装。
// 对应 iPad 版 AI/AISetupViews.swift 里的 AIPostDrawSheet，以及 StoryTellerView.applyAIPostDraw
import { useState } from 'react'
import type { Character } from '../game/types'
import { makeReminder } from '../game/types'
import { useGame } from '../game/store'
import { team2Int } from '../game/loadScript'
import { Sheet } from '../ui/Sheet'
import { rounded } from '../ui/kit'
import { CachedImage } from '../ui/CachedImage'
import { clearAIJob, runAIJob, setAIJobResult, useAIJob } from './jobs'
import { makeAIContext } from './context'
import { postDrawSystem, postDrawUser, withHouseRules } from './prompts'
import { AIActions, AIButton, aiCard, AIErrorText, AIPanel, AIRole, aiRequestJSON, AIToggle, AIWish, isObject, str, strings, teamInk, aiSheetWidth } from './common'
import { uuid } from '../game/uuid'
import { t } from '../i18n'

export interface AIPostDrawTag {
  id: string
  playerIndex: number
  from: string
  effect: string
  reason: string
  enabled: boolean
}

interface AIPostDrawPlan {
  tags: AIPostDrawTag[]
  bluffs: Character[]
  bluffsReason: string
  notes: string
}

/** 把 AI 建议的开局标记和恶魔伪装写进魔典（StoryTellerView.applyAIPostDraw） */
export function applyAIPostDraw(tags: AIPostDrawTag[], bluffs: Character[]) {
  const s = useGame.getState()
  const playersStates = s.playersStates.map((list) => [...list])
  for (const tag of tags) {
    if (tag.playerIndex < 0 || tag.playerIndex >= playersStates.length) continue
    const template = s.allReminders.find((r) => r.from === tag.from && r.effect === tag.effect)
    const sourceTeam = s.characters.find((c) => c.name === tag.from)?.team ?? ''
    const sourcePlayer = s.playersAssignedCharacters.findIndex((c) => c.name === tag.from)
    const reminder = makeReminder(tag.from, tag.effect, template?.team ?? team2Int(sourceTeam), template?.isGlobal ?? false, sourcePlayer)
    if (!playersStates[tag.playerIndex].some((r) => r.from === reminder.from && r.effect === reminder.effect)) {
      playersStates[tag.playerIndex].push(reminder)
    }
  }
  const patch: Partial<ReturnType<typeof useGame.getState>> = { playersStates }
  if (bluffs.length === 3) patch.notPresentedGoodCharacters = bluffs
  s.set(patch)
}

export function AIPostDrawSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} width={aiSheetWidth}>
      {open ? <PostDrawBody onClose={onClose} /> : null}
    </Sheet>
  )
}

function PostDrawBody({ onClose }: { onClose: () => void }) {
  const players = useGame((s) => s.playersAssignedCharacters)
  const characters = useGame((s) => s.characters)
  const setupNotes = useGame((s) => s.aiSetupNotes)
  const [wish, setWish] = useState('')
  // 生成在后台跑（ai/jobs.ts），关掉面板也接着生成；按这一局记
  const jobKey = useGame((s) => s.gameID)
  const job = useAIJob<AIPostDrawPlan>('postDraw', jobKey)
  const plan = job?.busy ? null : job?.result ?? null
  const [applyBluffs, setApplyBluffs] = useState(true)
  const missing = players.filter((c) => c.name === '').length

  const generate = () => {
    const ctx = makeAIContext()
    void runAIJob('postDraw', jobKey, { title: t('AI 补完配版'), open: () => useGame.setState({ showAIPostDraw: true }) }, async (io) => {
      const object = await aiRequestJSON(withHouseRules(postDrawSystem), postDrawUser(ctx, wish), t('正在写出结果…'), io)
      const result: AIPostDrawPlan = { tags: [], bluffs: [], bluffsReason: '', notes: '' }
      const items = Array.isArray(object.tags) ? object.tags.filter(isObject) : []
      for (const item of items) {
        const player = typeof item.player === 'number' && Number.isInteger(item.player)
          ? item.player
          : (typeof item.player === 'string' && /^[+-]?\d+$/.test(item.player) ? parseInt(item.player, 10) : 0)
        const from = str(item.from)
        const effect = str(item.effect)
        if (player >= 1 && player <= ctx.players.length && effect !== '') {
          result.tags.push({ id: uuid(), playerIndex: player - 1, from, effect, reason: str(item.reason), enabled: true })
        }
      }
      const inPlay = new Set(ctx.players.map((c) => c.name))
      for (const name of strings(object.bluffs)) {
        const character = ctx.playableCharacters.find((c) => c.name === name && (c.team === 'townsfolk' || c.team === 'outsider'))
        if (character && !inPlay.has(name) && !result.bluffs.some((b) => sameCharacter(b, character))) {
          result.bluffs.push(character)
        }
      }
      result.bluffsReason = str(object.bluffs_reason)
      result.notes = str(object.notes)
      return result
    })
  }

  const setTagEnabled = (i: number, on: boolean) =>
    setAIJobResult<AIPostDrawPlan>('postDraw', jobKey, (p) => ({ ...p, tags: p.tags.map((tag, j) => (j === i ? { ...tag, enabled: on } : tag)) }))

  const tags = plan?.tags.filter((tag) => tag.enabled) ?? []
  const bluffs = applyBluffs && plan?.bluffs.length === 3 ? plan.bluffs : []
  const apply = () => {
    onClose()
    applyAIPostDraw(tags, bluffs)
    clearAIJob('postDraw')
  }

  return (
    <AIPanel title={t('AI 补完配版')} onClose={onClose} footer={
      <AIActions name="postDraw" job={job} has={!!plan}>
        {plan ? <>
          <AIButton text={t('换一套')} onClick={generate} />
          <AIButton filled text={t('应用到魔典')} onClick={apply} disabled={!tags.length && !bluffs.length} style={{ flexGrow: 2 }} />
        </> : (
          <AIButton filled disabled={!players.length || missing > 0} onClick={generate}
            text={missing ? t('还有 {n} 人没有角色，先抽完卡', { n: missing }) : t('帮我定好')} />
        )}
      </AIActions>
    }>
      {plan ? null : <>
        <div style={{ ...rounded(16), lineHeight: 1.55 }}>{t('首夜之前要说书人定的事：谁是酒鬼、提线木偶、疯子，占卜师的干扰项，首夜信息指向谁，三个恶魔伪装。')}</div>
        {setupNotes !== '' ? (
          <div style={aiCard}>
            <div style={{ ...rounded(16, 900), marginBottom: 5 }}>{t('配版时留下的待办')}</div>
            <ul style={{ ...rounded(15), lineHeight: 1.5, margin: 0, paddingLeft: 20 }}>{setupNotes.split('\n').filter((x) => x.trim()).map((line, i) => <li key={i}>{line}</li>)}</ul>
          </div>
        ) : null}
      </>}
      <AIWish value={wish} onChange={setWish} placeholder={t('有什么要求？比如酒鬼不要给占卜师。不写也行')} folded={!!plan} maxLines={3} />
      <AIErrorText text={job?.error} />
      {plan ? <>
        <div style={{ ...aiCard, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {plan.tags.length === 0 ? <div style={rounded(16)}>{t('没有需要挂的开局标记。')}</div> : null}
          {plan.tags.map((tag, i) => {
            const c = players[tag.playerIndex], source = characters.find((x) => x.name === tag.from)
            const seat = t('{n}号', { n: tag.playerIndex + 1 })
            return (
              <AIToggle key={tag.id} on={tag.enabled} onChange={(v) => setTagEnabled(i, v)} label={`${seat} ${tag.effect}`}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', ...(tag.enabled ? null : { filter: 'grayscale(1)', opacity: 0.45 }) }}>
                  <CachedImage url={c?.imageURL ?? ''} size={40} />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={rounded(16, 900)}>{seat} <span style={{ color: teamInk(c?.team ?? '') }}>{c?.name}</span></div>
                    {/* 要放上去的标记：来自哪个角色、写着什么 */}
                    <div style={{ display: 'flex' }}>
                      <span style={{ ...rounded(14, 800), display: 'flex', alignItems: 'center', gap: 5, padding: '2px 10px 2px 5px', borderRadius: 999, border: '2px solid var(--ink)', background: 'var(--mainbg)' }}>
                        <CachedImage url={source?.imageURL ?? ''} size={20} />{tag.effect}<span style={{ ...rounded(13), color: 'var(--ai-secondary)' }}>{tag.from}</span>
                      </span>
                    </div>
                    {tag.reason !== '' ? <div style={{ ...rounded(14), lineHeight: 1.45, color: 'var(--ai-secondary)' }}>{tag.reason}</div> : null}
                  </div>
                </div>
              </AIToggle>
            )
          })}
        </div>
        {plan.bluffs.length === 3 ? <Bluffs plan={plan} on={applyBluffs} onChange={setApplyBluffs} /> : null}
        {plan.notes !== '' ? <div className="ai-select-text" style={{ ...rounded(16), lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{plan.notes}</div> : null}
      </> : null}
    </AIPanel>
  )
}

/** 三个恶魔伪装，点一个看能力 */
function Bluffs({ plan, on, onChange }: { plan: AIPostDrawPlan; on: boolean; onChange: (v: boolean) => void }) {
  const [open, setOpen] = useState('')
  const c = plan.bluffs.find((x) => x.name === open)
  return (
    <div style={{ ...aiCard, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <AIToggle on={on} onChange={onChange} label={t('恶魔伪装')}><div style={rounded(16, 900)}>{t('恶魔伪装')}</div></AIToggle>
      <div style={{ display: 'flex', gap: 6, marginLeft: -6, ...(on ? null : { filter: 'grayscale(1)', opacity: 0.45 }) }}>
        {plan.bluffs.map((x) => <AIRole key={x.name} character={x} selected={open === x.name} onClick={() => setOpen(open === x.name ? '' : x.name)} />)}
      </div>
      {c ? <div style={{ ...rounded(15), lineHeight: 1.5 }}><b style={{ color: teamInk(c.team) }}>{c.name}</b> {c.ability}</div> : null}
      {plan.bluffsReason !== '' ? <div style={{ ...rounded(14), lineHeight: 1.45, color: 'var(--ai-secondary)' }}>{plan.bluffsReason}</div> : null}
    </div>
  )
}

/** Swift 里 Character 是值类型，contains 按全部字段比较 */
function sameCharacter(a: Character, b: Character): boolean {
  return a.id === b.id && a.name === b.name && a.team === b.team && a.ability === b.ability && a.imageURL === b.imageURL
}
