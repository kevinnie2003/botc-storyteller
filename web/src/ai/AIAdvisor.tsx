// AI 说书：游戏中给说书人的建议。对应 iPad 版 AI/AIAdvisorView.swift
// 对话记录在 iPad 版是 StoryTellerView 的 @State，离开小镇就没了；这里按 gameID 存在 localStorage（只存最近一局的），刷新、重开网页还在。
// 生成交给 jobs.ts 在后台跑，关掉面板也照样生成，回答存进对话
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { useGame } from '../game/store'
import { Sheet } from '../ui/Sheet'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { aiSendStreaming, chatMessage, type AIChatMessage } from './client'
import { makeAIContext } from './context'
import { advisorSystem, savantBatchPrompt, withHouseRules } from './prompts'
import {
  AIChip, AIFlow, AIMarkdown, AIPanelHeader, AIPillButton, AIProgressLine, AITextField, aiCompactPadding, aiPanelStyle, aiThinkingTail,
  keyboardMargins, useKeyboardInset,
} from './common'
import { aiJobBusy, clearAIJob, runAIJob, useAIJob } from './jobs'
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
      system, messages: history, maxTokens: 32000, effort: effort ?? null,
      onThinking: (thought) => io.progress(aiThinkingTail(thought)),
      onProgress: (partial) => io.streaming(partial),
    })
    updateChat(gameID, (c) => [...c, chatMessage('assistant', reply.trim())])
    return true
  })
}

const quickPrompts = [
  t('现在局势偏向哪边？我该怎么平衡？'),
  t('今晚的信息怎么给比较好？'),
  t('有人醉酒或中毒，给什么假信息合适？'),
  t('这局有哪些内容要我自己编？帮我定好'),
  t('博学者来问信息，给哪两条？'),
  t('今晚恶魔的刀怎么处理比较有戏？'),
]

export function AIAdvisor({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose}>
      {open ? <AdvisorBody onClose={onClose} /> : null}
    </Sheet>
  )
}

const bubble = (user: boolean): React.CSSProperties => ({
  ...rounded(17, 500),
  color: user ? 'var(--paper)' : 'var(--ink)',
  background: user ? 'var(--ink)' : 'var(--paper)',
  padding: 11, borderRadius: 14, border: '2px solid var(--ink)', // 12 - 描边一半在框里
  whiteSpace: 'pre-wrap', wordBreak: 'break-word', minWidth: 0,
})

const chipNoWrap: React.CSSProperties = { whiteSpace: 'nowrap', flexShrink: 0 }

function AdvisorBody({ onClose }: { onClose: () => void }) {
  const [chat, setChat] = useChat()
  const gameID = useGame((s) => s.gameID)
  const job = useAIJob<boolean>('advisor', gameID)
  const [input, setInput] = useState('')
  const busy = !!job?.busy
  const startedAt = job?.startedAt ?? 0
  const progress = job?.progress ?? ''
  const streamingText = job?.streaming ?? ''
  const errorText = job?.error ?? ''
  const scrollRef = useRef<HTMLDivElement>(null)
  const compact = useCompact()
  const keyboard = useKeyboardInset(compact)
  // 最后一句是问题、却没在生成：上次没答完（刷新了网页、出错了），可以让它重新回答
  const unanswered = !busy && chat.at(-1)?.role === 'user'

  const send = (text: string, display?: string, effort?: string) => {
    const question = text.trim()
    if (question === '' || aiJobBusy('advisor')) return
    const userMessage = chatMessage('user', question, display)
    let history: AIChatMessage[] = []
    updateChat(gameID, (c) => (history = [...c, userMessage]))
    setInput('')
    answer(gameID, history, effort)
  }

  // 流式输出和新消息时滚到底部
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight })
  }, [streamingText, busy])
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [chat.length])
  // 手机上键盘弹出、收起后，对话区变矮了，也滚到底部
  useEffect(() => {
    const el = scrollRef.current
    if (el && compact) el.scrollTo({ top: el.scrollHeight })
  }, [compact, keyboard.bottom])

  const chips = (
    <>
      {unanswered ? <AIChip text={t('重新回答')} onClick={() => answer(gameID, chat)} style={compact ? chipNoWrap : undefined} /> : null}
      <AIChip text={t('一批博学者信息，我来挑')} onClick={() => send(savantBatchPrompt(), t('一批博学者信息，我来挑'), 'medium')} style={compact ? chipNoWrap : undefined} />
      {quickPrompts.map((p) => <AIChip key={p} text={p} onClick={() => send(p)} style={compact ? chipNoWrap : undefined} />)}
      {chat.length > 0 && !busy ? (
        <AIChip text={t('清空对话')} onClick={() => { setChat(() => []); clearAIJob('advisor') }} style={compact ? chipNoWrap : undefined} />
      ) : null}
    </>
  )

  if (compact) {
    // 手机上：快捷问题排成一行左右滑，输入栏贴着键盘
    return (
      <div style={{ ...aiPanelStyle(10, aiCompactPadding), ...keyboardMargins(keyboard) }}>
        <AIPanelHeader title={t('AI 说书')} onClose={onClose} />
        <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0' }}>
            {chat.length === 0 ? (
              <div style={{ ...rounded(15), color: 'var(--ai-secondary)' }}>{t('AI 能看到当前魔典、标记和整局记录。')}</div>
            ) : null}
            {chat.map((m) => {
              const user = m.role === 'user'
              return (
                <div key={m.id} style={{ display: 'flex', justifyContent: user ? 'flex-end' : 'flex-start', paddingLeft: user ? 36 : 0, paddingRight: user ? 0 : 20 }}>
                  <div className="ai-select-text" style={{ ...bubble(user), ...rounded(16, 500), padding: 9 }}><AIMarkdown text={m.display ?? m.text} /></div>
                </div>
              )
            })}
            {busy ? (
              streamingText === '' ? (
                <AIProgressLine since={startedAt} text={progress} />
              ) : (
                <div style={{ display: 'flex', paddingRight: 20 }}>
                  <div style={{ ...bubble(false), ...rounded(16, 500), padding: 9 }}><AIMarkdown text={streamingText} /></div>
                </div>
              )
            ) : null}
            {errorText !== '' ? <div className="ai-select-text" style={{ ...rounded(15), color: 'var(--ai-red)' }}>{errorText}</div> : null}
          </div>
        </div>
        <div className="scroll-hidden" style={{ overflowX: 'auto', margin: '0 -16px', flexShrink: 0 }}>
          <div style={{ display: 'flex', gap: 8, padding: '0 16px', width: 'max-content' }}>{chips}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, flexShrink: 0 }}>
          <AITextField value={input} onChange={setInput} placeholder={t('问点什么…')} maxLines={4} onSubmit={() => send(input)} />
          <AIPillButton text={t('发送')} filled onClick={() => send(input)} disabled={busy} />
        </div>
      </div>
    )
  }

  return (
    <div style={aiPanelStyle(12)}>
      <AIPanelHeader title={t('AI 说书')} onClose={onClose} />
      <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '5px 0' }}>
          {chat.length === 0 ? (
            <div style={{ ...rounded(16), color: 'var(--ai-secondary)' }}>{t('AI 能看到当前魔典、标记和整局记录。')}</div>
          ) : null}
          {chat.map((m) => {
            const user = m.role === 'user'
            return (
              <div key={m.id} style={{ display: 'flex', justifyContent: user ? 'flex-end' : 'flex-start', paddingLeft: user ? 68 : 0, paddingRight: user ? 0 : 68 }}>
                <div className="ai-select-text" style={bubble(user)}><AIMarkdown text={m.display ?? m.text} /></div>
              </div>
            )
          })}
          {busy ? (
            streamingText === '' ? (
              <AIProgressLine since={startedAt} text={progress} />
            ) : (
              <div style={{ display: 'flex', paddingRight: 68 }}>
                <div style={bubble(false)}><AIMarkdown text={streamingText} /></div>
              </div>
            )
          ) : null}
          {errorText !== '' ? <div className="ai-select-text" style={{ ...rounded(15), color: 'var(--ai-red)' }}>{errorText}</div> : null}
        </div>
      </div>
      <AIFlow>{chips}</AIFlow>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <AITextField
          value={input}
          onChange={setInput}
          placeholder={t('问点什么，比如：3号博学者来问信息怎么给')}
          maxLines={3}
          onSubmit={() => send(input)}
        />
        <AIPillButton text={t('发送')} filled onClick={() => send(input)} disabled={busy} />
      </div>
    </div>
  )
}
