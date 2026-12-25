// AI 设置：和设置页同一套分组列表（settings/SettingsKit）。两处要填 Key，各在自己那一组里测
// 存储的键名见 providers.ts 顶部。改了马上存，点旁边空白处关掉也不会丢
import { useRef, useState } from 'react'
import './ai.css'
import { Sheet } from '../ui/Sheet'
import { SFIcon } from '../ui/SFIcon'
import { useCompact } from '../ui/compact'
import { useBackLayer } from '../ui/backLayer'
import { STPageHeader, rounded } from '../ui/kit'
import { AISettings, aiProviders, openAIProvider, useAISettings, VoiceSettings, type AIConfig, type AIProvider, type VoiceEngine } from './providers'
import { aiErrorText, aiListModels, aiSend, chatMessage } from './client'
import { Spinner } from './common'
import { settings, useSettings } from '../settings/store'
import { SetButton, SetGroup, SetRow, SetSegments, SetSwitch } from '../settings/SettingsKit'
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

/** 模型列表最后两项：自己填模型 ID、向提供商要完整的列表 */
const OTHER = '\u0000other', FETCH = '\u0000fetch'

const saved = (p: AIProvider) => ({ apiKey: AISettings.apiKey(p), model: AISettings.model(p), baseURL: AISettings.baseURL(p) })

function AISettingsBody({ onClose }: { onClose: () => void }) {
  const providerID = useAISettings((s) => s.providerID)
  const provider = aiProviders.find((p) => p.id === providerID) ?? aiProviders[0]
  const [{ apiKey, model, baseURL }, setForm] = useState(() => saved(AISettings.provider))
  const [fetchedModels, setFetchedModels] = useState<string[]>([])
  const [status, setStatus] = useState<Status | null>(null)
  /** 获取模型列表的结果，写在“模型”那一行 */
  const [listStatus, setListStatus] = useState<Status | null>(null)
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
    setListStatus(null)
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
    setListStatus(null)
    setTyping(false)
    setShowURL(form.baseURL !== p.defaultBaseURL || p.defaultBaseURL === '')
  }

  const config = (): AIConfig => ({ provider, baseURL: baseURL.trim(), apiKey: apiKey.trim(), model: model.trim() })
  const ask = async (show: (s: Status | null) => void, work: (current: () => boolean) => Promise<string>) => {
    const mine = ++turn.current, current = () => turn.current === mine
    setBusy(true)
    show(null)
    const result = await work(current).then((text) => ({ text, ok: true }), (e) => ({ text: aiErrorText(e), ok: false }))
    if (!current()) return
    show(result)
    setBusy(false)
  }
  const fetchModels = () => ask(setListStatus, async (current) => {
    const list = await aiListModels(config())
    if (current()) { setFetchedModels([...list].sort()); setTyping(false) }
    return t('获取到 {n} 个模型', { n: list.length })
  })
  const test = () => ask(setStatus, async () => {
    await aiSend({ system: '', messages: [chatMessage('user', t('请只回复“连接成功”这四个字。'))], maxTokens: 2000, config: config() })
    return t('连接成功，可以用了。')
  })
  const pickModel = (v: string) => {
    if (v === FETCH) void fetchModels()
    else if (v === OTHER) setTyping(true)
    else { setTyping(false); change({ model: v }) }
  }
  const noKey = apiKey.trim() === ''
  const isDefaultURL = baseURL === provider.defaultBaseURL

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, color: 'var(--ink)', background: 'var(--mainbg)', ...keyboardMargins(keyboard) }}>
      <div style={{ padding: compact ? '12px 16px 12px' : '24px 28px 16px', flexShrink: 0 }}><STPageHeader title={t('AI 设置')} onClose={onClose} /></div>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: compact ? '0 16px' : '0 28px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 30 }}>
          <SetGroup title={t('AI 模型')} footer={t('用于配版、说书、夜晚信息和复盘。Key 只存在这个浏览器里，请求直接发给你选的提供商。')}>
            <SetRow title={t('提供商')} right={<Select label={t('提供商')} value={providerID} options={aiProviders.map((p) => [p.id, p.name])} onChange={choose} />}>
              {provider.note ? <Note>{provider.note}</Note> : null}
            </SetRow>
            <SetRow title="API Key" right={
              <input
                style={field} type="password" aria-label="API Key" placeholder={t('粘贴你自己的 Key')} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false}
                value={apiKey} onChange={(e) => change({ apiKey: e.target.value })}
              />
            }>
              {noKey || status?.ok === false || listStatus?.ok === false ? <KeyLink url={provider.keyURL} /> : null}
            </SetRow>
            <SetRow title={t('模型')} right={models.length
              ? <Select label={t('模型')} value={typing ? OTHER : model} onChange={pickModel}
                  options={[...(model === '' && !typing ? [['', t('选择模型')] as [string, string]] : []), ...models.map((m): [string, string] => [m, m]), [OTHER, t('自己填模型 ID')], ...(noKey ? [] : [[FETCH, t('获取模型列表')] as [string, string]])]} />
              : <SetButton disabled={busy || noKey} onClick={() => { void fetchModels() }}>{t('获取模型列表')}</SetButton>}>
              {typing || !models.length ? (
                <input
                  style={wideField} aria-label={t('模型 ID')} placeholder={t('模型 ID')} autoCapitalize="off" autoCorrect="off" spellCheck={false}
                  value={model} onChange={(e) => { setTyping(true); change({ model: e.target.value }) }}
                />
              ) : null}
              <Note>{listStatus ? <StatusText status={listStatus} /> : t('图片生成剧本需要支持图片输入的模型。')}</Note>
            </SetRow>
            {showURL ? (
              <SetRow title={t('接口地址')} right={isDefaultURL || provider.defaultBaseURL === '' ? undefined : <SetButton onClick={() => change({ baseURL: provider.defaultBaseURL })}>{t('恢复默认地址')}</SetButton>}>
                <input
                  style={wideField} type="url" inputMode="url" aria-label={t('接口地址')} placeholder="https://..." autoCapitalize="off" autoCorrect="off" spellCheck={false}
                  value={baseURL} onChange={(e) => change({ baseURL: e.target.value })}
                />
              </SetRow>
            ) : <SetRow title={t('接口地址')} hint={t('使用代理或自建服务时修改')} detail={t('默认')} chevron onClick={() => setShowURL(true)} />}
            <TestRow status={status} busy={busy} disabled={noKey || model.trim() === ''} onTest={() => { void test() }} />
          </SetGroup>
          <NightGroup />
          <VoiceGroup mainIsOpenAI={provider.id === 'openai'} />
        </div>
      </div>
    </div>
  )
}

type Status = { text: string; ok: boolean }

function StatusText({ status }: { status: Status }) {
  return <span role="status" className="ai-select-text" style={{ wordBreak: 'break-word', color: status.ok ? 'var(--ai-green)' : 'var(--ai-red)' }}>{status.text}</span>
}

function Note({ children }: { children: React.ReactNode }) {
  return <div style={{ ...rounded(12.5, 600), color: 'var(--muted)', lineHeight: 1.35, marginTop: -4 }}>{children}</div>
}

/** 去哪创建 Key：还没填、测出来不对时才显示 */
function KeyLink({ url }: { url?: string }) {
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" style={{ ...rounded(14, 700), color: 'var(--ai-blue)', alignSelf: 'flex-start', padding: '2px 0' }}>
      {t('去 {site} 创建 Key', { site: new URL(url).hostname })}
    </a>
  ) : null
}

/** 每组最后一行，只测这一组里填的 Key，结果写在这一行里 */
function TestRow({ status, busy, disabled, onTest }: { status: Status | null; busy: boolean; disabled: boolean; onTest: () => void }) {
  return (
    <SetRow title={t('测试连接')} right={<>
      {busy ? <Spinner size={18} /> : null}
      <SetButton disabled={busy || disabled} onClick={onTest}>{t('测试')}</SetButton>
    </>} hint={status ? <StatusText status={status} /> : undefined} />
  )
}

/** 入夜后自动写好要发的信息：会自动花额度，所以在这里能关 */
function NightGroup() {
  const on = useSettings((s) => s.nightAI === 'on')
  return (
    <SetGroup>
      <SetRow
        title={t('自动写夜晚信息')} hint={t('开着联机房间时，每晚自动写好要发的信息，确认后由你发送。每晚会用几次你的 AI 额度。')}
        right={<SetSwitch on={on} onChange={(v) => settings().set('nightAI', v ? 'on' : 'off')} label={t('自动写夜晚信息')} />}
      />
    </SetGroup>
  )
}

/** 录音（公聊、私聊）转文字用谁：和上面的 AI 分开设。GPT 用 OpenAI 的 Key（和上面选 OpenAI 时是同一个） */
function VoiceGroup({ mainIsOpenAI }: { mainIsOpenAI: boolean }) {
  useAISettings((s) => s.version)
  const openAI = openAIProvider()
  const engine = VoiceSettings.engine
  const [key, setKey] = useState(() => AISettings.apiKey(openAI))
  const [status, setStatus] = useState<Status | null>(null)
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
  return (
    <SetGroup title={t('录音转文字')} footer={engine === 'relay'
      ? t('不用填 Key，网站免费帮你转。全站所有人每天一共 200 分钟，用完了第二天再录。不开房间时要先登录才能录。')
      : t('使用你自己的 OpenAI Key 转写公聊与私聊，识别更准且不占全站每日 200 分钟额度（OpenAI 约 0.45 美分/分钟，约合 3 分钱）。联机房间开启期间，关闭页面仍会在后台继续转写。')}>
      <SetRow title={t('转写服务')}>
        <SetSegments<VoiceEngine>
          full options={[['relay', t('免费（每天限量）')], ['gpt', 'OpenAI GPT']]}
          value={engine} onChange={(v) => { VoiceSettings.setEngine(v); setStatus(null) }}
        />
      </SetRow>
      {engine === 'relay' ? null : mainIsOpenAI ? (
        // 主模型就是 OpenAI 时同一个 Key，在上面填、上面测
        <SetRow title="OpenAI Key" hint={shownKey ? t('用上面填的 OpenAI Key。') : t('在上面填 OpenAI 的 Key。')} />
      ) : <>
        <SetRow title="OpenAI Key" right={
          <input
            style={field} type="password" aria-label={t('OpenAI 的 Key')} placeholder={t('粘贴 OpenAI 的 Key')} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false}
            value={key} onChange={(e) => { setKey(e.target.value); setStatus(null); AISettings.setAPIKey(e.target.value, openAI) }}
          />
        }>
          {shownKey.trim() ? null : <div style={{ ...rounded(12.5, 700), color: 'var(--ai-red)', lineHeight: 1.35 }}>{t('还没填 OpenAI 的 Key，现在用的是免费（每天限量）。')}</div>}
          {!shownKey.trim() || status?.ok === false ? <KeyLink url={openAI.keyURL} /> : null}
        </SetRow>
        <TestRow status={status} busy={busy} disabled={!shownKey.trim()} onTest={() => { void check() }} />
      </>}
    </SetGroup>
  )
}

/** 行里右边的输入框（字号不能小于 16，iPhone 会放大整页） */
const field: React.CSSProperties = {
  ...rounded(16, 600), width: '62%', minWidth: 0, padding: '7px 11px', borderRadius: 10,
  border: 'none', outline: 'none', background: 'var(--mainbg)', color: 'var(--ink)',
}
const wideField: React.CSSProperties = { ...field, width: '100%' }

/** 下拉选择：和行里的小按钮一样的底色，右边上下箭头，点开是系统的选择列表 */
function Select({ label: name, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  const label = options.find(([v]) => v === value)?.[1] ?? value
  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6, maxWidth: '72%', minWidth: 0, padding: '7px 10px 7px 13px', borderRadius: 10, background: 'var(--panel2)' }}>
      <span style={{ ...rounded(14, 800), minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
      <SFIcon name="chevron.up.chevron.down" size={13} weight="bold" />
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
