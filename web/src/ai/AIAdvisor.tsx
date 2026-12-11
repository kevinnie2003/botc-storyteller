// AI 说书：游戏中给说书人的建议。对应 iPad 版 AI/AIAdvisorView.swift
// 对话记录在 iPad 版是 StoryTellerView 的 @State，离开小镇就没了；这里按 gameID 存在 localStorage（只存最近一局的），刷新、重开网页还在。
// 生成交给 jobs.ts 在后台跑，关掉面板也照样生成，回答存进对话
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { cardIs } from '../game/rules'
import { useGame } from '../game/store'
import { Sheet } from '../ui/Sheet'
import { rounded, STChoice } from '../ui/kit'
import { aiSendStreaming, chatMessage, type AIChatMessage } from './client'
import { makeAIContext } from './context'
import { advisorSystem, savantBatchPrompt, withHouseRules } from './prompts'
import { AIActions, AIAnswer, AIButton, AIErrorText, AIPanel, AIProgressLine, AITextField, aiThinkingTail, useAIReady, aiSheetWidth } from './common'
import { aiJobBusy, cancelAIJob, clearAIJob, runAIJob, useAIJob } from './jobs'
import { t } from '../i18n'

interface AIChatStore {
  gameID: string
  chat: AIChatMessage[]
}

const CHAT_KEY = 'AIChat'

function loadChat(): AIChatStore {
  try {
    const v = JSON.parse(localStorage.getItem(CHAT_KEY) ?? 'null') as AIChatStore | null
    if (v && typeof v.gameID === 'string' && Array.isArray(v.chat)) return v
  } catch { /* 坏了就当没有 */ }
  return { gameID: '', chat: [] }
}

const useAIChat = create<AIChatStore>(loadChat)
useAIChat.subscribe((s) => {
  try {
    if (s.chat.length) localStorage.setItem(CHAT_KEY, JSON.stringify(s))
    else localStorage.removeItem(CHAT_KEY)
  } catch { /* 存不下就算了 */ }
})

/** 当前这一局的对话 */
function useChat(): [AIChatMessage[], (update: (chat: AIChatMessage[]) => AIChatMessage[]) => void] {
  const gameID = useGame((s) => s.gameID)
  const stored = useAIChat()
  const chat = stored.gameID === gameID ? stored.chat : []
  const setChat = (update: (chat: AIChatMessage[]) => AIChatMessage[]) => updateChat(gameID, update)
  return [chat, setChat]
}

function updateChat(gameID: string, update: (chat: AIChatMessage[]) => AIChatMessage[]) {
  const s = useAIChat.getState()
  const current = s.gameID === gameID ? s.chat : []
  useAIChat.setState({ gameID, chat: update(current) })
}

/** 按这段对话让 AI 回答最后一个问题，答完接到对话后面（面板关着也一样） */
function answer(gameID: string, history: AIChatMessage[], effort?: string) {
  const system = withHouseRules(advisorSystem(makeAIContext()))
  void runAIJob('advisor', gameID, { title: t('AI 说书'), open: () => useGame.setState({ showAIAdvisor: true }) }, async (io) => {
    const reply = await aiSendStreaming({
      system, messages: history, maxTokens: 32000, effort: effort ?? null, signal: io.signal,
      onThinking: (thought) => io.progress(aiThinkingTail(thought)),
      onProgress: (partial) => io.streaming(partial),
    })
    updateChat(gameID, (c) => [...c, chatMessage('assistant', reply.trim())])
    return true
  })
}

/** 能直接点的问题，只放常问的：夜里才问今晚的信息，剧本里有博学者才问博学者 */
function useQuestions(): { text: string; prompt?: () => string; effort?: string }[] {
  const night = useGame((s) => s.gameState === 1 || s.gameState === 3)
  const savant = useGame((s) => s.playableCharacters.some((c) => cardIs(c, '博学者'))) // i18n-ignore 认角色
  return [
    ...(night ? [{ text: t('今晚的信息怎么给比较好？') }] : []),
    { text: t('现在局势偏向哪边？我该怎么平衡？') },
    ...(savant ? [{ text: t('一批博学者信息，我来挑'), prompt: savantBatchPrompt, effort: 'medium' }] : []),
  ]
}

export function AIAdvisor({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} width={aiSheetWidth}>
      {open ? <AdvisorBody onClose={onClose} /> : null}
    </Sheet>
  )
}

function AdvisorBody({ onClose }: { onClose: () => void }) {
  const [chat, setChat] = useChat()
  const gameID = useGame((s) => s.gameID)
  const job = useAIJob<boolean>('advisor', gameID)
  const [input, setInput] = useState('')
  const ready = useAIReady()
  const questions = useQuestions()
  const busy = !!job?.busy
  const streaming = job?.streaming ?? ''
  const scroller = useRef<HTMLDivElement>(null)
  /** 停在最底下才跟着往下滚；往上翻着看的时候不拉走 */
  const following = useRef(true)
  // 最后一句是问题、却没在生成：上次没答完（停了、刷新了网页、出错了），可以让它重新回答
  const unanswered = !busy && chat.at(-1)?.role === 'user'

  const send = (text: string, display?: string, effort?: string) => {
    const question = text.trim()
    if (question === '' || !ready || aiJobBusy('advisor')) return
    let history: AIChatMessage[] = []
    updateChat(gameID, (c) => (history = [...c, chatMessage('user', question, display)]))
    setInput('')
    following.current = true
    answer(gameID, history, effort)
  }
  const ask = (q: (typeof questions)[number]) => (q.prompt ? send(q.prompt(), q.text, q.effort) : send(q.text))

  const toEnd = () => { const el = scroller.current; if (el && following.current) el.scrollTop = el.scrollHeight }
  useEffect(toEnd, [chat.length, streaming, busy, job?.error])
  // 键盘弹出、收起后，对话区变矮了，也滚到底部
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const watch = new ResizeObserver(toEnd)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  return (
    <AIPanel
      title={t('AI 说书')} onClose={onClose}
      scroll={{ ref: scroller, onScroll: () => { const el = scroller.current; if (el) following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60 } }}
      footer={ready ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {chat.length && !busy ? (
            <div className="scroll-hidden" style={{ overflowX: 'auto', margin: '0 -28px' }}>
              <div style={{ display: 'flex', gap: 8, padding: '0 28px', width: 'max-content' }}>
                {questions.map((q) => (
                  <STChoice key={q.text} selected={false} onClick={() => ask(q)} style={{ padding: '6px 12px', borderRadius: 12, borderWidth: 2, background: 'var(--paper)', whiteSpace: 'nowrap' }}><span style={rounded(15, 600)}>{q.text}</span></STChoice>
                ))}
              </div>
            </div>
          ) : null}
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
            <AITextField value={input} onChange={setInput} placeholder={t('问点什么…')} maxLines={4} onSubmit={() => send(input)} />
            {busy ? <AIButton text={t('停止')} onClick={() => cancelAIJob('advisor')} style={{ flex: 'none' }} />
              : <AIButton filled text={t('发送')} onClick={() => send(input)} disabled={!input.trim()} style={{ flex: 'none' }} />}
          </div>
        </div>
      ) : <AIActions name="advisor" job={undefined}>{null}</AIActions>}
    >
      {chat.length === 0 ? (
        // 还没问过：能直接点的问题排在底下，离手近
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 8 }}>
          <div style={{ ...rounded(15), lineHeight: 1.5, color: 'var(--ai-secondary)', marginBottom: 4 }}>{t('AI 能看到当前魔典、标记和整局记录。')}</div>
          {questions.map((q) => (
            <button key={q.text} className="ai-btn" disabled={!ready} onClick={() => ask(q)} style={{
              ...rounded(16, 700), color: 'var(--ink)', background: 'var(--paper)', border: '2.5px solid var(--ink)', borderRadius: 14, minHeight: 48, padding: '8px 14px', textAlign: 'left', lineHeight: 1.3,
            }}>{q.text}</button>
          ))}
        </div>
      ) : (
        <button onClick={() => { cancelAIJob('advisor'); setChat(() => []); clearAIJob('advisor') }} style={{ ...rounded(14, 600), color: 'var(--ai-secondary)', alignSelf: 'flex-end', padding: '4px 0' }}>{t('清空对话')}</button>
      )}
      {chat.map((m) => m.role === 'user' ? (
        <div key={m.id} className="ai-select-text" style={{
          ...rounded(16, 700), lineHeight: 1.45, alignSelf: 'flex-end', maxWidth: '86%', color: 'var(--paper)', background: 'var(--ink)', padding: '9px 13px', borderRadius: '16px 16px 4px 16px', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
        }}>{m.display ?? m.text}</div>
      ) : <AIAnswer key={m.id} text={m.text} />)}
      {busy ? streaming === '' ? <AIProgressLine since={job.startedAt} text={job.progress} /> : <AIAnswer text={streaming} /> : null}
      {unanswered ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
          <AIErrorText text={job?.error} />
          {ready ? <STChoice selected={false} onClick={() => { following.current = true; answer(gameID, chat) }}><span style={rounded(15, 800)}>{t('重新回答')}</span></STChoice> : null}
        </div>
      ) : null}
    </AIPanel>
  )
}
