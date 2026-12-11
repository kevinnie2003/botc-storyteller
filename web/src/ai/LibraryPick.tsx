// AI 选剧本（剧本库里的“AI 选”）：不知道玩什么时让 AI 从剧本库挑一份，也可以写想玩什么样的。怎么挑见 pickScript.ts。
// 生成在后台跑（jobs.ts），关掉剧本库也接着选，选好弹通知
import { useState, type ReactNode } from 'react'
import { isOfficialRole, OFFICIAL_ROLES } from '../game/librarySets'
import { recentScripts } from '../game/libraryShelf'
import type { LibraryEntry } from '../game/scriptLibrary'
import { fetchLibraryScript } from '../net/library'
import { useNav } from '../nav'
import { showAlert } from '../ui/Alert'
import { useCompact } from '../ui/compact'
import { rounded } from '../ui/kit'
import { t } from '../i18n'
import { AIError, aiExtractJSON, aiSendStreaming, chatMessage } from './client'
import { AIActions, AIButton, AIErrorText, AIPanel, aiRequestJSON, AIWish } from './common'
import { runAIJob, useAIJob } from './jobs'
import { OPEN_PICK } from './openPick'
import { customAbilities, entryText, parsePicks, parseWants, shortlist, type Pick } from './pickScript'
import { pickSystem, pickUser, pickWantsSystem, pickWantsUser } from './prompts'

const JOB = 'libraryPick'
/** 一次给 AI 看几份 */
const SHORTLIST = 20

/** 写了一半的诉求，关掉再打开还在 */
let wishDraft = ''
/** 打开网页以来选过的，再选时换别的 */
const shown = new Set<string>()

const open = () => {
  if (useNav.getState().viewNumber === 0) window.dispatchEvent(new Event(OPEN_PICK))
  else showAlert({ title: t('AI 选剧本'), message: t('离开城镇，在开始页的剧本库里点“AI 选”就能看到。'), buttons: [{ label: t('好') }] })
}

function pickScripts(library: LibraryEntry[], wish: string) {
  void runAIJob<Pick[]>(JOB, JOB, { title: t('AI 选剧本'), open }, async (io) => {
    let wants = null
    if (wish) {
      io.progress(t('正在看你想玩什么样的…'))
      const answer = await aiSendStreaming({ system: pickWantsSystem, messages: [chatMessage('user', pickWantsUser(wish, OFFICIAL_ROLES))], maxTokens: 8000, effort: 'low', signal: io.signal, onProgress: () => {} })
      wants = parseWants(aiExtractJSON(answer), library)
    }
    io.progress(t('正在翻剧本库…'))
    const entries = shortlist(library, wants, new Set([...shown, ...recentScripts()]), SHORTLIST)
    if (!entries.length) throw new AIError('network', t('剧本库里没有别的剧本了。'))
    // 原创角色的能力 AI 不认识，取来一起给它看；慢的、取不到的就不等了
    const odd = entries.filter((e) => e.roles.some((r) => !isOfficialRole(r)))
    const scripts = await Promise.all(odd.map((e) => Promise.race([fetchLibraryScript(e.id).catch(() => []), new Promise<unknown[]>((done) => setTimeout(() => done([]), 8000))])))
    io.progress(t('正在比较 {n} 份剧本…', { n: entries.length }))
    const reply = await aiRequestJSON(pickSystem, pickUser(entries.map((e, i) => entryText(e, i + 1)), customAbilities(scripts, isOfficialRole), wish), t('正在写理由…'), io, 'medium')
    const picks = parsePicks(reply, entries)
    if (!picks.length) throw new AIError('badFormat', t('没有选出剧本，请再试一次'))
    for (const p of picks) shown.add(p.id)
    return picks
  })
}

/** 只放 AI 自己猜不到、又常用的（谁来玩、限定角色），口味这类让说书人自己写 */
const WISHES = [t('有新手'), t('只有五六个人'), t('只要官方角色')]

export function LibraryPick({ library, card, onClose }: {
  library: LibraryEntry[]
  /** 画一份剧本的封面，点了打开它 */
  card: (e: LibraryEntry) => ReactNode
  onClose: () => void
}) {
  const [wish, setWish] = useState(wishDraft)
  const change = (v: string) => { wishDraft = v; setWish(v) }
  const job = useAIJob<Pick[]>(JOB, JOB)
  const compact = useCompact()
  const picks = job?.busy ? [] : (job?.result ?? []).flatMap((p) => { const entry = library.find((e) => e.id === p.id); return entry ? [{ ...p, entry }] : [] })
  const row = ({ entry, why }: (typeof picks)[number], first = false) => (
    <div key={entry.id} style={{ display: 'flex', gap: compact ? 12 : 18, alignItems: 'flex-start' }}>
      <div style={{ width: first ? (compact ? 138 : 200) : compact ? 108 : 150, flexShrink: 0, display: 'flex' }}>{card(entry)}</div>
      <div className="ai-select-text" style={{ ...rounded(first ? 17 : 16), flex: 1, minWidth: 0, lineHeight: 1.5, paddingTop: 2 }}>{why}</div>
    </div>
  )
  const heading = { ...rounded(18, 900), marginTop: 4 }
  const go = () => pickScripts(library, wish.trim())
  return (
    <AIPanel title={t('AI 选剧本')} onClose={onClose} footer={
      <AIActions name={JOB} job={job}>
        <AIButton filled={!picks.length} text={picks.length ? t('换几份') : t('帮我选')} onClick={go} />
      </AIActions>
    }>
      <AIWish value={wish} onChange={change} placeholder={t('今天想玩什么样的？不写就随便选')} chips={WISHES} folded={picks.length > 0} />
      <AIErrorText text={job?.error} />
      {picks.length ? <>
        <div style={heading}>{t('就玩这个')}</div>
        {row(picks[0], true)}
        {picks.length > 1 ? <div style={heading}>{t('也可以看看')}</div> : null}
        {picks.slice(1).map((p) => row(p))}
      </> : null}
    </AIPanel>
  )
}
