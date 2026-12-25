// AI 设置
// 存储的键名见 providers.ts 顶部。改了马上存，点旁边空白处关掉也不会丢
import { useRef, useState } from 'react'
import './ai.css'
import { Sheet } from '../ui/Sheet'
import { SFIcon } from '../ui/SFIcon'
import { useCompact } from '../ui/compact'
import { useBackLayer } from '../ui/backLayer'
import { STChoice, STChoiceRow, STPageHeader, rounded } from '../ui/kit'
import { AISettings, aiProviders, openAIProvider, useAISettings, VoiceSettings, type AIConfig, type AIProvider, type VoiceEngine } from './providers'
import { aiErrorText, aiListModels, aiSend, chatMessage } from './client'
import { AIButton, aiCard, AIToggle, Spinner } from './common'
import { settings, useSettings } from '../settings/store'
import { keyboardMargins, useKeyboardInset } from '../ui/keyboard'
import { t } from '../i18n'

export function AISettingsView({ open, onClose }: { open: boolean; onClose: () => void }) {
  useBackLayer(open, onClose)
  return (
    <Sheet open={open} onClose={onClose} width="min(calc(100vw - 48px), 640px)" height="min(calc(100vh - 48px), 720px)">
      {open ? <AISettingsBody onClose={onClose} /> : null}
    </Sheet>
  )
}

/** 模型列表最后一项：自己填模型 ID */
const OTHER = '\u0000other'

const saved = (p: AIProvider) => ({ apiKey: AISettings.apiKey(p), model: AISettings.model(p), baseURL: AISettings.baseURL(p) })

function AISettingsBody({ onClose }: { onClose: () => void }) {
  const providerID = useAISettings((s) => s.providerID)
  const provider = aiProviders.find((p) => p.id === providerID) ?? aiProviders[0]
  const [{ apiKey, model, baseURL }, setForm] = useState(() => saved(AISettings.provider))
  const [fetchedModels, setFetchedModels] = useState<string[]>([])
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  /** 自己填模型 ID */
  const [typing, setTyping] = useState(false)
  const [showURL, setShowURL] = useState(() => baseURL !== provider.defaultBaseURL || provider.defaultBaseURL === '')
  const compact = useCompact()
  const keyboard = useKeyboardInset(compact)

  /** 等的时候换了提供商，回来的就不显示了 */
  const turn = useRef(0)

  const models = [...(fetchedModels.length === 0 ? provider.defaultModels : fetchedModels)]
  if (model !== '' && !typing && !models.includes(model)) models.unshift(model)

  const change = (fields: Partial<{ apiKey: string; model: string; baseURL: string }>) => {
    setForm((f) => ({ ...f, ...fields }))
    setStatus(null)
    if (fields.model !== undefined) AISettings.setModel(fields.model, provider)
    if (fields.baseURL !== undefined) AISettings.setBaseURL(fields.baseURL.trim() === provider.defaultBaseURL ? '' : fields.baseURL, provider)
    if (fields.apiKey !== undefined && !AISettings.setAPIKey(fields.apiKey, provider)) setStatus({ text: t('Key 没有存进这个浏览器'), ok: false })
  }
  const choose = (id: string) => {
    AISettings.providerID = id
    const p = AISettings.provider, form = saved(p)
    turn.current++
    setBusy(false)
    setForm(form)
    setFetchedModels([])
    setStatus(null)
    setTyping(false)
    setShowURL(form.baseURL !== p.defaultBaseURL || p.defaultBaseURL === '')
  }

  const config = (): AIConfig => ({ provider, baseURL: baseURL.trim(), apiKey: apiKey.trim(), model: model.trim() })
  const ask = async (work: (current: () => boolean) => Promise<string>) => {
    const mine = ++turn.current, current = () => turn.current === mine
    setBusy(true)
    setStatus(null)
    const result = await work(current).then((text) => ({ text, ok: true }), (e) => ({ text: aiErrorText(e), ok: false }))
    if (!current()) return
    setStatus(result)
    setBusy(false)
  }
  const fetchModels = () => ask(async (current) => {
    const list = await aiListModels(config())
    if (current()) { setFetchedModels([...list].sort()); setTyping(false) }
    return t('获取到 {n} 个模型', { n: list.length })
  })
  const test = () => ask(async () => {
    await aiSend({ system: '', messages: [chatMessage('user', t('请只回复“连接成功”这四个字。'))], maxTokens: 2000, config: config() })
    return t('连接成功，可以用了。')
  })
  const small = (text: string, onClick: () => void, disabled = false) => (
    <div><STChoice selected={false} disabled={disabled} onClick={onClick}><span style={rounded(16, 700)}>{text}</span></STChoice></div>
  )
  const label = (text: string, children: React.ReactNode, hint?: React.ReactNode) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      <div style={rounded(17, 900)}>{text}</div>
      {children}
      {hint ? <div style={{ ...rounded(14), lineHeight: 1.45, color: 'var(--ai-secondary)' }}>{hint}</div> : null}
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, color: 'var(--ink)', ...keyboardMargins(keyboard) }}>
      <div style={{ padding: compact ? '12px 16px 10px' : '24px 28px 14px', flexShrink: 0 }}><STPageHeader title={t('AI 设置')} onClose={onClose} /></div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: compact ? '0 16px 20px' : '0 28px 24px' }}>
        <div style={{ ...aiCard, padding: 16, display: 'flex', flexDirection: 'column', gap: 20 }}>
          {label(t('提供商'), <Select label={t('提供商')} value={providerID} options={aiProviders.map((p) => [p.id, p.name])} onChange={choose} />, provider.note)}
          {label('API Key', <>
            <input
              style={field} type="password" aria-label="API Key" placeholder={t('粘贴你自己的 Key')} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false}
              value={apiKey} onChange={(e) => change({ apiKey: e.target.value })}
            />
            {provider.keyURL ? (
              <a href={provider.keyURL} target="_blank" rel="noreferrer" style={{ ...rounded(15, 700), color: 'var(--ai-blue)', alignSelf: 'flex-start', padding: '3px 0' }}>
                {t('去 {site} 创建 Key', { site: new URL(provider.keyURL).hostname })}
              </a>
            ) : null}
          </>, t('Key 只存在这个浏览器里，请求直接发给你选的提供商。'))}
          {label(t('模型'), <>
            {models.length ? (
              <Select label={t('模型')} value={typing ? OTHER : model} options={[...models.map((m): [string, string] => [m, m]), [OTHER, t('自己填模型 ID')]]}
                onChange={(v) => { if (v === OTHER) setTyping(true); else { setTyping(false); change({ model: v }) } }} />
            ) : null}
            {typing || !models.length ? (
              <input
                style={field} aria-label={t('模型 ID')} placeholder={t('模型 ID')} autoCapitalize="off" autoCorrect="off" spellCheck={false}
                value={model} onChange={(e) => { setTyping(true); change({ model: e.target.value }) }}
              />
            ) : null}
            {small(t('获取模型列表'), () => { void fetchModels() }, busy || apiKey.trim() === '')}
          </>, t('图片生成剧本需要支持图片输入的模型。'))}
          {showURL ? label(t('接口地址'), <>
            <input
              style={field} type="url" inputMode="url" aria-label={t('接口地址')} placeholder="https://..." autoCapitalize="off" autoCorrect="off" spellCheck={false}
              value={baseURL} onChange={(e) => change({ baseURL: e.target.value })}
            />
            {baseURL !== provider.defaultBaseURL && provider.defaultBaseURL !== '' ? small(t('恢复默认地址'), () => change({ baseURL: provider.defaultBaseURL })) : null}
          </>) : (
            <button onClick={() => setShowURL(true)} style={{ ...rounded(15, 600), color: 'var(--ai-secondary)', display: 'flex', alignItems: 'center', gap: 4, minHeight: 32 }}>
              <SFIcon name="chevron.right" size={14} weight="semibold" />{t('用代理或自己的服务，改接口地址')}
            </button>
          )}
        </div>
        <NightCard />
        <VoiceCard mainIsOpenAI={provider.id === 'openai'} />
      </div>
      <div style={{ flexShrink: 0, borderTop: '1px solid var(--line)', padding: compact ? '10px 16px 12px' : '12px 28px 18px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {status ? <div role="status" className="ai-select-text" style={{ ...rounded(15, 700), lineHeight: 1.4, wordBreak: 'break-word', maxHeight: 110, overflowY: 'auto', color: status.ok ? 'var(--ai-green)' : 'var(--ai-red)' }}>{status.text}</div> : null}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <AIButton filled text={busy ? t('请稍候…') : t('测试连接')} disabled={busy || apiKey.trim() === '' || model.trim() === ''} onClick={() => { void test() }} />
          {busy ? <Spinner size={22} /> : null}
        </div>
      </div>
    </div>
  )
}

/** 入夜后自动写好要发的信息：会自动花额度，所以在这里能关 */
function NightCard() {
  const on = useSettings((s) => s.nightAI === 'on')
  return (
    <div style={{ ...aiCard, padding: 16, marginTop: 14 }}>
      <AIToggle on={on} onChange={(v) => settings().set('nightAI', v ? 'on' : 'off')} label={t('自动写夜晚信息')}>
        <div style={rounded(17, 900)}>{t('自动写夜晚信息')}</div>
        <div style={{ ...rounded(14), lineHeight: 1.45, color: 'var(--ai-secondary)', marginTop: 4 }}>{t('开着联机房间时，每晚自动写好要发的信息，确认后由你发送。每晚会用几次你的 AI 额度。')}</div>
      </AIToggle>
    </div>
  )
}

/** 录音（公聊、私聊）转文字用谁：和上面的 AI 分开设。GPT 用 OpenAI 的 Key（和上面选 OpenAI 时是同一个） */
function VoiceCard({ mainIsOpenAI }: { mainIsOpenAI: boolean }) {
  useAISettings((s) => s.version)
  const openAI = openAIProvider()
  const engine = VoiceSettings.engine
  const [key, setKey] = useState(() => AISettings.apiKey(openAI))
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  // 上面选的就是 OpenAI 时，Key 在上面填，这里跟着
  const shownKey = mainIsOpenAI ? AISettings.apiKey(openAI) : key
  const check = async () => {
    setBusy(true)
    setStatus(null)
    try {
      await aiListModels({ provider: openAI, baseURL: AISettings.baseURL(openAI), apiKey: shownKey.trim(), model: '' })
      setStatus({ text: t('Key 可以用。'), ok: true })
    } catch (e) {
      setStatus({ text: aiErrorText(e), ok: false })
    }
    setBusy(false)
  }
  const hint = { ...rounded(14), lineHeight: 1.45, color: 'var(--ai-secondary)' }
  return (
    <div style={{ ...aiCard, padding: 16, marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={rounded(17, 900)}>{t('录音转文字')}</div>
      <STChoiceRow<VoiceEngine>
        options={[['relay', t('免费（每天限量）')], ['gpt', 'OpenAI GPT']]}
        value={engine}
        onChange={(v) => { VoiceSettings.setEngine(v); setStatus(null) }}
      />
      {engine === 'relay' ? (
        <div style={hint}>{t('不用填 Key，网站免费帮你转。全站所有人每天一共 200 分钟，用完了第二天再录。不开房间时要先登录才能录。')}</div>
      ) : <>
        <div style={hint}>{t('使用你自己的 OpenAI Key 转写公聊与私聊，识别更准且不占全站每日 200 分钟额度（OpenAI 约 0.45 美分/分钟，约合 3 分钱）。联机房间开启期间，关闭页面仍会在后台继续转写。')}</div>
        {mainIsOpenAI ? (
          <div style={{ ...rounded(15, 700) }}>{shownKey ? t('用上面填的 OpenAI Key。') : t('在上面填 OpenAI 的 Key。')}</div>
        ) : (
          <input
            style={field} type="password" aria-label={t('OpenAI 的 Key')} placeholder={t('粘贴 OpenAI 的 Key')} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false}
            value={key} onChange={(e) => { setKey(e.target.value); setStatus(null); AISettings.setAPIKey(e.target.value, openAI) }}
          />
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {!mainIsOpenAI && openAI.keyURL ? (
            <a href={openAI.keyURL} target="_blank" rel="noreferrer" style={{ ...rounded(15, 700), color: 'var(--ai-blue)', padding: '3px 0' }}>
              {t('去 {site} 创建 Key', { site: new URL(openAI.keyURL).hostname })}
            </a>
          ) : null}
          <div style={{ flex: 1 }} />
          {busy ? <Spinner size={18} /> : null}
          <div><STChoice selected={false} disabled={busy || shownKey.trim() === ''} onClick={() => { void check() }}><span style={rounded(16, 700)}>{t('检查 Key')}</span></STChoice></div>
        </div>
        {!shownKey.trim() ? <div style={{ ...rounded(14, 700), color: 'var(--ai-red)' }}>{t('还没填 OpenAI 的 Key，现在用的是免费（每天限量）。')}</div> : null}
        {status ? <div role="status" className="ai-select-text" style={{ ...rounded(14, 700), lineHeight: 1.4, wordBreak: 'break-word', color: status.ok ? 'var(--ai-green)' : 'var(--ai-red)' }}>{status.text}</div> : null}
      </>}
    </div>
  )
}

const field: React.CSSProperties = {
  ...rounded(17, 600), width: '100%', padding: '9.5px 13.5px', borderRadius: 12,
  border: '1px solid var(--line)', outline: 'none', background: 'var(--mainbg)', color: 'var(--ink)',
}

/** 下拉选择：和输入框一样的粗描边框，右边上下箭头，点开是系统的选择列表 */
function Select({ label: name, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  const label = options.find(([v]) => v === value)?.[1] ?? value
  return (
    <div style={{ ...field, position: 'relative', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
      <SFIcon name="chevron.up.chevron.down" size={16} weight="bold" />
      <select
        aria-label={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer', fontSize: 16 }}
      >
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  )
}
