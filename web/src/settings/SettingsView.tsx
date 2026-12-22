// 设置页（2026-12-19 改版）：分组列表，一组一块，开关用拨动开关，几个选项用分段按钮
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Sheet } from '../ui/Sheet'
import { showAlert } from '../ui/Alert'
import { useBackLayer } from '../ui/backLayer'
import { SFIcon } from '../ui/SFIcon'
import { PlainTextArea } from '../ui/PlainTextArea'
import { useCompact } from '../ui/compact'
import { rounded, STPageHeader } from '../ui/kit'
import { SetButton, SetGroup, SetRow, SetSegments, SetStepper, SetSwitch } from './SettingsKit'
import { AISettingsView } from '../ai/AISettingsView'
import { defaultNotepadTags, useSettings, type SeatLayout } from './store'
import { aiSettingsHint } from './aiHint'
import { clearIconCache, iconCacheUsage } from '../pwa'
import { useAccount } from '../net/account'
import { lazyPart } from '../ui/lazyPart'
import { savedLang, setLang, t, type Lang } from '../i18n'
import { CompactSeatCard, ReminderChipView } from '../town/SeatCardView'
import { teamIdColor } from '../game/teams'
import { GRIMOIRE } from '../site'

// 账号页（连着战绩、成就）点开才下载
/** 字号设置下面的示例卡片：和魔典上的一样，选了马上看到大小 */
function FontPreview({ scale, compact }: { scale: number; compact: boolean }) {
  const chip = (
    <ReminderChipView
      key="poison" compact effect={t('中毒')} number={3} reversed={false} fontScale={scale}
      color={teamIdColor(2)} imageURL="https://oss.gstonegames.com/data_file/clocktower/role_icon/poisoner.png"
    />
  )
  return (
    <div style={{ width: compact ? 'calc(50% + 20px)' : 260, maxWidth: '100%', padding: 8, borderRadius: 16, background: 'var(--mainbg)' }}>
      <CompactSeatCard
        index={1} name={t('占卜师')} nickname={t('玩家昵称')} team="townsfolk" alive fontScale={scale}
        imageURL="https://oss.gstonegames.com/data_file/clocktower/role_icon/fortune_teller.png" chips={[chip]}
      />
    </div>
  )
}

const AccountView = lazyPart(() => import('../account/AccountView').then((m) => m.AccountView))

const set = useSettings.getState().set

/** 卡片布局的小示意图：每行 n 张 */
function CardLayoutPreview({ perRow, selected, width = 96 }: { perRow: number; selected: boolean; width?: number }) {
  const ink = selected ? 'var(--paper)' : 'var(--ink)'
  const gap = width < 96 ? 3 : 4
  return (
    <div style={{ width, display: 'flex', flexDirection: 'column', gap }}>
      {[0, 1].map((r) => (
        <div key={r} style={{ display: 'flex', gap }}>
          {Array.from({ length: perRow }, (_, i) => (
            <div key={i} style={{ flex: 1, height: width < 96 ? 16 : 22, borderRadius: 3, background: ink, opacity: 0.85 }} />
          ))}
        </div>
      ))}
    </div>
  )
}


/** inMe：从主网站“我的”打开的，账号、深色模式、语言那一页上已经有，不再列 */
export function SettingsView({ open, inMe = false, onClose }: { open: boolean; inMe?: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose}>
      {open ? <SettingsContent inMe={inMe} onClose={onClose} /> : null}
    </Sheet>
  )
}

function SettingsContent({ inMe, onClose }: { inMe: boolean; onClose: () => void }) {
  const s = useSettings()
  const compact = useCompact()
  const [showAISettings, setShowAISettings] = useState(false)
  const [showAccount, setShowAccount] = useState(false)
  const account = useAccount((st) => st.user)
  const [aiHint, setAIHint] = useState(aiSettingsHint)
  const closeAISettings = () => { setShowAISettings(false); setAIHint(aiSettingsHint()) }
  useBackLayer(showAISettings, closeAISettings)
  useBackLayer(showAccount, () => setShowAccount(false))
  const [newTag, setNewTag] = useState('')
  const [iconCacheSize, setIconCacheSize] = useState({ bytes: 0, count: 0 })

  const refreshIconCache = () => { void iconCacheUsage().then(setIconCacheSize) }
  useEffect(refreshIconCache, [])

  const addTag = () => {
    const tag = newTag.trim()
    const tags = useSettings.getState().notepadTags
    if (tag && !tags.includes(tag)) set('notepadTags', [...tags, tag])
    setNewTag('')
  }


  const lang = savedLang() ?? 'zh'
  const n = s.defaultPlayerCount
  const resetTags = () => showAlert({
    title: t('恢复成默认的常用词吗？'),
    message: t('你加过的词会被删除。'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('恢复'), role: 'destructive', action: () => set('notepadTags', defaultNotepadTags) },
    ],
  })
  const clearIcons = () => showAlert({
    title: t('清除存下的角色图标吗？'),
    message: t('清除后，离线时图标显示为问号，联网开局时重新下载。'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('清除'), role: 'destructive', action: () => { void clearIconCache().then(refreshIconCache) } },
    ],
  })

  return (
    <div style={{ flex: 1, minHeight: 0, padding: compact ? '12px 16px 0' : '24px 28px 0', display: 'flex', flexDirection: 'column', gap: compact ? 12 : 16, background: 'var(--mainbg)' }}>
      <STPageHeader title={inMe ? t('说书设置') : t('设置')} onClose={onClose} />
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 30, maxWidth: 640, margin: '0 auto' }}>
          {inMe ? null : <>
          <SetGroup>
            <SetRow
              onClick={() => setShowAccount(true)} chevron
              title={account ? account.username : t('登录')}
              hint={account ? t('账号和战绩，存档和 AI 复盘自动同步') : t('登录后存档自动同步，当玩家时记战绩。')}
            />
          </SetGroup>

          <SetGroup title={t('外观')}>
            <SetRow title={t('深色模式')} hint={s.appearance === 'game' ? t('入夜自动变深色，天亮变回浅色') : undefined}>
              <SetSegments<'light' | 'dark' | 'game'>
                full options={[['light', t('浅色')], ['dark', t('深色')], ['game', t('跟随昼夜')]]}
                value={s.appearance} onChange={(v) => set('appearance', v)}
              />
            </SetRow>
          </SetGroup>
          </>}

          <SetGroup title={t('魔典座位')}>
            <SetRow title={t('摆法')} hint={t('卡片按列排开，圆桌按座位围成一圈，名册一人一行')}>
              <SetSegments<SeatLayout> full options={[['cards', t('卡片')], ['ring', t('圆桌')], ['ledger', t('名册')]]} value={s.seatLayout} onChange={(v) => set('seatLayout', v)} />
            </SetRow>
            {/* 手机上卡片固定两列，不显示这一项 */}
            {s.seatLayout === 'cards' && !compact ? (
              <SetRow title={t('每行几张')}>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[2, 3, 4, 5].map((k) => {
                    const on = s.cardsPerRow === k
                    return (
                      <button key={k} onClick={() => set('cardsPerRow', k)} style={{
                        flex: '1 1 0', minWidth: 0, padding: '10px 6px 8px', borderRadius: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7,
                        background: on ? 'var(--ink)' : 'var(--panel2)', color: on ? 'var(--paper)' : 'var(--ink)',
                      }}>
                        <CardLayoutPreview perRow={k} selected={on} width={84} />
                        <span style={rounded(14, 800)}>{t('{n} 张', { n: k })}</span>
                      </button>
                    )
                  })}
                </div>
              </SetRow>
            ) : null}
            <SetRow title={t('卡片上的字')} hint={t('魔典座位上角色名、昵称、标记的大小')} right={
              <SetSegments options={[[0.85, t('小')], [1.0, t('中')], [1.15, t('大')]]} value={s.cardFontScale} onChange={(v) => set('cardFontScale', v)} />
            }>
              <FontPreview scale={s.cardFontScale} compact={compact} />
            </SetRow>
          </SetGroup>

          <SetGroup title={t('带局习惯')}>
            <SetRow title={t('点号码先确认')} hint={t('切换死亡、复活前问一下，免得点错')} right={<SetSwitch on={s.confirmDeath} onChange={(v) => set('confirmDeath', v)} label={t('点号码先确认')} />} />
            <SetRow title={t('显示撤销')} hint={t('死亡、复活、移除标记后，底下显示“撤销”')} right={<SetSwitch on={s.undoEnabled} onChange={(v) => set('undoEnabled', v)} label={t('显示撤销')} />} />
            <SetRow title={t('新开一局预设几人')} right={
              <SetStepper
                text={n ? t('{n} 人', { n }) : t('不预设')}
                minusOff={n === 0} plusOff={n >= 15}
                onMinus={() => set('defaultPlayerCount', n <= 5 ? 0 : n - 1)}
                onPlus={() => set('defaultPlayerCount', n === 0 ? 5 : Math.min(15, n + 1))}
              />
            } />
            <SetRow title={t('记事本常用词')} hint={t('记事本和私信里点一下就写上')} right={<SetButton onClick={resetTags}>{t('恢复默认')}</SetButton>}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {s.notepadTags.map((tag) => (
                  <span key={tag} style={{ display: 'flex', alignItems: 'center', height: 32, padding: '0 2px 0 11px', borderRadius: 9, background: 'var(--panel2)' }}>
                    <span style={rounded(14.5, 700)}>{tag}</span>
                    <button
                      onClick={() => set('notepadTags', useSettings.getState().notepadTags.filter((x) => x !== tag))}
                      style={{ color: 'var(--muted)', width: 30, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      aria-label={t('删除{tag}', { tag })}
                    >
                      <SFIcon name="xmark" size={11} weight="black" />
                    </button>
                  </span>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <PlainTextArea
                  singleLine
                  value={newTag}
                  placeholder={t('加一个常用词')}
                  onChange={setNewTag}
                  onEnter={addTag}
                  style={{ ...rounded(15), flex: 1, minWidth: 0, padding: '7px 10px', outline: 'none', background: 'var(--mainbg)', borderRadius: 10 }}
                />
                <SetButton onClick={addTag} disabled={!newTag.trim()}>{t('添加')}</SetButton>
              </div>
            </SetRow>
          </SetGroup>

          <SetGroup title="AI">
            <SetRow onClick={() => setShowAISettings(true)} chevron title={t('提供商、Key 和模型')} hint={aiHint} />
            <SetRow title={t('本店规矩')} hint={t('写给 AI 说书的本地规则')}>
              <HouseRulesEditor value={s.houseRules} onChange={(v) => set('houseRules', v)} />
            </SetRow>
            <SetRow title={t('“一批博学者信息”一次给几条')} hint={t('真的、假的各一半。')} right={
              <SetSegments options={[[8, '8'], [14, '14'], [20, '20']]} value={s.savantBatchTotal} onChange={(total) => set('savantBatchTotal', total)} />
            } />
          </SetGroup>

          {/* 标题中英都写，看不懂当前语言的人也找得到 */}
          {inMe ? null : <SetGroup title="语言 · Language"> {/* i18n-ignore */}
            <SetRow title={t('界面语言')} right={
              <SetSegments<Lang> options={[['zh', '中文'], ['en', 'English']]} value={lang} onChange={(v) => { if (v !== lang) setLang(v) }} /> /* i18n-ignore */
            } />
          </SetGroup>}

          <SetGroup title={t('存储')}>
            <SetRow
              title={t('存下的角色图标')}
              hint={iconCacheSize.count === 0 ? t('空') : t('{n} 个图标，{mb} MB', { n: iconCacheSize.count, mb: (iconCacheSize.bytes / 1_048_576).toFixed(1) })}
              right={<SetButton disabled={iconCacheSize.count === 0} onClick={clearIcons}>{t('清除')}</SetButton>}
            />
          </SetGroup>

          {/* TPI 的社区内容政策：用了官方给工具作者的角色数据，要清楚地显示 CCC 标志 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '0 4px' }}>
            <img src={`${GRIMOIRE}ccc-sleeve.png`} alt="Community Created Content" style={{ width: 110, height: 'auto', flexShrink: 0 }} />
            <div style={{ ...rounded(12.5, 600), color: 'var(--muted)', lineHeight: 1.45 }}>
              {t('非官方的社区工具，与 Blood on the Clocktower 和 The Pandemonium Institute 没有关系。英文角色资料来自 TPI 给社区工具作者公开的资源。')}
            </div>
          </div>
        </div>
      </div>
      <AISettingsView open={showAISettings} onClose={closeAISettings} />
      {showAccount ? <AccountView open onClose={() => setShowAccount(false)} storyteller /> : null}
    </div>
  )
}

/** 本店规矩的多行输入框，随内容变高，最矮 110 */
function HouseRulesEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(110, el.scrollHeight + 4)}px`
  }, [value])
  return (
    <div style={{ position: 'relative' }}>
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          ...rounded(15), display: 'block', width: '100%', minHeight: 110, resize: 'none', overflow: 'hidden', outline: 'none',
          padding: '12px 11px', lineHeight: 1.35, background: 'var(--mainbg)', borderRadius: 10, border: 'none',
        }}
      />
      {value === '' ? (
        <div style={{
          ...rounded(15), lineHeight: 1.35, position: 'absolute', left: 0, top: 0, padding: '12px 11px', pointerEvents: 'none',
          color: 'color-mix(in srgb, var(--ink) 35%, transparent)',
        }}>{t('比如：邪恶玩家伪装成某个角色来问信息，说书人照样给。')}</div>
      ) : null}
    </div>
  )
}
