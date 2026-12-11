// 开始页，对应 iPad 版 ContentView 里 viewNumber == 0 的部分和 StartChooser
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { parseScriptJSON } from '../game/parseScript'
import { shrinkIcons } from '../game/shrinkIcons'
import { useNav } from '../nav'
import { rounded, STBigButton } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { AppLogo } from '../ui/AppLogo'
import { useCompact } from '../ui/compact'
import { SettingsView } from '../settings/SettingsView'
import { ArchiveView } from '../settings/ArchiveView'
import { AIScriptImport } from '../ai/AIScriptImport'
import { OPEN_IMPORT, resetImport } from '../ai/imageImport'
import { OPEN_PICK } from '../ai/openPick'
import { startTutorial } from '../tutorial'
import { AccountCard } from '../account/AccountCard'
import { clearLinkedScript, linkedScript } from '../net/library'
import { useAccount } from '../net/account'
import { askLogin } from './askLogin'
import { archiveLoad, loadLastGame, saveLastGame } from '../game/persistence'
import { setupPWA } from '../pwa'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

setupPWA()

// 账号页（连着战绩、成就）点开才下载
const AccountView = lazy(() => import('../account/AccountView').then((m) => ({ default: m.AccountView })))
// 剧本库点开才下载
const LibraryView = lazy(() => import('./LibraryView').then((m) => ({ default: m.LibraryView })))

/** 上一局（“继续上一局”用）的剧本名，没有就是空 */
function lastGameName(): string {
  const game = loadLastGame()
  if (!game) return ''
  return game.playName ? game.playName : t('无名剧本')
}

/** 出现、消失都带一点动画（SwiftUI 的 transition） */
function usePresence(show: boolean, ms: number) {
  const [mounted, setMounted] = useState(show)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (show) {
      setMounted(true)
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)))
      return () => cancelAnimationFrame(id)
    }
    setVisible(false)
    const t = setTimeout(() => setMounted(false), ms)
    return () => clearTimeout(t)
  }, [show, ms])
  return { mounted, visible }
}

const safeTop = 'max(24px, env(safe-area-inset-top))'
const safeBottom = 'max(20px, env(safe-area-inset-bottom))'

export function StartScreen() {
  const [showStartChooser, setShowStartChooser] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showAIImport, setShowAIImport] = useState(false)
  const [showArchive, setShowArchive] = useState(false)
  const [showAccount, setShowAccount] = useState(false)
  // 点别人分享的链接进来的：直接打开那份剧本
  const [linked] = useState(linkedScript)
  const [showLibrary, setShowLibrary] = useState(linked !== '')
  // 从图片生成剧本那里过来的：看库里现成的那份，或者上传做好的
  const [fromImage, setFromImage] = useState<{ id: string; upload?: Record<string, unknown>[] } | null>(null)
  const openFromImage = (v: { id: string; upload?: Record<string, unknown>[] }) => { setShowAIImport(false); setFromImage(v); setShowLibrary(true) }
  useEffect(() => {
    const on = () => setShowAIImport(true)
    window.addEventListener(OPEN_IMPORT, on)
    return () => window.removeEventListener(OPEN_IMPORT, on)
  }, [])
  // AI 选好了剧本，点通知上的“查看”
  const [picking, setPicking] = useState(false)
  useEffect(() => {
    const on = () => { setPicking(true); setShowLibrary(true) }
    window.addEventListener(OPEN_PICK, on)
    return () => window.removeEventListener(OPEN_PICK, on)
  }, [])
  const fileInput = useRef<HTMLInputElement>(null)
  const chooser = usePresence(showStartChooser, 200)
  const compact = useCompact()

  const enterNewGame = async (items: Record<string, unknown>[]) => {
    // 剧本里嵌着大图的先缩小（几张图不到一秒）
    const playJSON = await shrinkIcons(items)
    useNav.setState({ playJSON, loadLast: false, viewNumber: 1 })
  }

  const openArchive = async (id: string) => {
    const data = await archiveLoad(id)
    if (data) {
      saveLastGame(data)
      useNav.setState({ loadLast: true, viewNumber: 1 })
    }
  }

  const readJSON = async (file: File) => {
    const fail = (message: string) => showAlert({ title: t('读不了这个剧本'), message, buttons: [{ label: t('好') }] })
    let text: string
    try { text = await file.text() } catch { fail(t('文件没有读出来。如果存在网盘里，先把它下载到手机上再试。')); return }
    const parsed = parseScriptJSON(text)
    if ('error' in parsed) fail(parsed.error)
    else await enterNewGame(parsed.items)
  }

  const name = showStartChooser || chooser.mounted ? lastGameName() : ''
  const width = compact ? 'min(320px, calc(100vw - 48px))' : 320

  return (
    <div className="dot-bg" style={{ position: 'fixed', inset: 0, color: 'var(--ink)', overflow: 'hidden' }}>
      <div style={{
        position: 'absolute', inset: 0, paddingTop: safeTop, paddingBottom: safeBottom,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
      }}>
        {/* 中间：标题和三个大按钮（屏幕太矮时这一块自己滚，不压到底下） */}
        <div className="scroll-hidden" style={{
          flex: 1, minHeight: 0, width: '100%', overflowY: 'auto',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'safe center', gap: 18,
        }}>
          <AppLogo size={compact ? 76 : 96} hideShort />
          <div style={{ ...rounded(compact ? 40 : 52, 900), marginTop: compact ? -6 : -4, marginBottom: compact ? 14 : 26 }}>{t('说书人')}</div>
          <STBigButton title={t('开始游戏')} systemImage="play.fill" filled onClick={() => setShowStartChooser(true)} style={{ width, flexShrink: 0 }} />
          <STBigButton title={t('设置')} systemImage="gearshape.fill" onClick={() => setShowSettings(true)} style={{ width, flexShrink: 0 }} />
          {/* 玩家走错了地方：带他去说书人联机 */}
          <STBigButton title={t('我是玩家，加入房间')} systemImage="person.2.fill" onClick={() => { location.href = `${import.meta.env.BASE_URL}online/` }} style={{ width, flexShrink: 0 }} />
        </div>
        {/* 底部：新手教程、账号（和玩家页首页底下的一样） */}
        <button
          onClick={() => startTutorial()}
          style={{
            ...rounded(18, 700), flexShrink: 0,
            display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ink)',
            padding: '7.5px 17.5px' /* 10/20 - 描边 2.5 */, background: 'var(--paper)', borderRadius: 999, border: '2.5px solid var(--ink)',
          }}
        >
          <FilledQuestionCircle size={20} />
          <span>{t('新手教程')}</span>
        </button>
        <AccountCard storyteller onOpen={() => setShowAccount(true)} style={{ width }} />
      </div>

      {chooser.mounted ? (
        <>
          <div
            onClick={() => setShowStartChooser(false)}
            style={{
              position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.25)',
              opacity: chooser.visible ? 1 : 0, transition: 'opacity .2s ease-out',
            }}
          />
          <div style={{
            position: 'absolute', inset: 0, paddingTop: safeTop, paddingBottom: safeBottom,
            display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
          }}>
            <div style={{
              ...(compact ? { maxHeight: '100%', display: 'flex' } : null),
              pointerEvents: chooser.visible ? 'auto' : 'none',
              opacity: chooser.visible ? 1 : 0, transform: chooser.visible ? 'none' : 'scale(0.95)',
              transition: 'opacity .2s ease-out, transform .2s ease-out',
            }}>
              <StartChooser
                lastGameName={name}
                onLibrary={() => { setShowStartChooser(false); setShowLibrary(true) }}
                onUploadJSON={() => {
                  setShowStartChooser(false)
                  useNav.setState({ loadLast: false })
                  if (fileInput.current) {
                    fileInput.current.value = ''
                    fileInput.current.click()
                  }
                }}
                onImageScript={() => { setShowStartChooser(false); setShowAIImport(true) }}
                onContinue={() => {
                  setShowStartChooser(false)
                  useNav.setState({ loadLast: true, viewNumber: 1 })
                }}
                onOpenArchive={() => { setShowStartChooser(false); setShowArchive(true) }}
                onClose={() => setShowStartChooser(false)}
              />
            </div>
          </div>
        </>
      ) : null}

      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void readJSON(file)
        }}
      />

      <SettingsView open={showSettings} onClose={() => setShowSettings(false)} />
      <AIScriptImport open={showAIImport} onClose={() => setShowAIImport(false)} onEnter={(items) => { void enterNewGame(items) }} onLibrary={(id) => openFromImage({ id })} onUpload={(upload) => { if (useAccount.getState().user) openFromImage({ id: '', upload }); else askLogin(() => setShowAccount(true)) }} />
      {showLibrary ? <Suspense fallback={null}><LibraryView open openId={fromImage?.id || linkedScript()} picking={picking} upload={fromImage?.upload} onClose={() => { clearLinkedScript(); setShowLibrary(false); setPicking(false); if (fromImage) { setFromImage(null); setShowAIImport(true) } }} onUse={(items) => { clearLinkedScript(); if (fromImage) resetImport(); void enterNewGame(items) }} onLogin={() => setShowAccount(true)} /></Suspense> : null}
      {showAccount ? <Suspense fallback={null}><AccountView open onClose={() => setShowAccount(false)} storyteller /></Suspense> : null}
      <ArchiveView open={showArchive} onClose={() => setShowArchive(false)} onLoad={(id) => { void openArchive(id) }} />
    </div>
  )
}

/** SF 的 questionmark.circle.fill：实心圆，问号是镂空的 */
function FilledQuestionCircle({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: 'block', flexShrink: 0 }}>
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <path d="M9.1 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" fill="none" stroke="var(--paper)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="17.2" r="1.5" fill="var(--paper)" />
    </svg>
  )
}

/** 点“开始游戏”后的选择：开一局新的，或者回到存档 */
function StartChooser({ lastGameName, onLibrary, onUploadJSON, onImageScript, onContinue, onOpenArchive, onClose }: {
  lastGameName: string
  onLibrary: () => void
  onUploadJSON: () => void
  onImageScript: () => void
  onContinue: () => void
  onOpenArchive: () => void
  onClose: () => void
}) {
  const columnTitle: React.CSSProperties = { ...rounded(19, 700), color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }
  const compact = useCompact()
  if (compact) {
    // 手机上两组按钮上下排，中间一条横线；太矮时卡片里面滚
    const title: React.CSSProperties = { ...rounded(16, 700), color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }
    return (
      <div className="scroll-hidden" style={{
        width: 'min(420px, calc(100vw - 32px))', maxHeight: '100%', overflowY: 'auto', padding: 16, /* 20 - 描边 4 */
        display: 'flex', flexDirection: 'column', gap: 14,
        background: 'var(--mainbg)', borderRadius: 22, border: '4px solid var(--ink)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div style={rounded(22, 900)}>{t('开始游戏')}</div>
          <div style={{ flex: 1 }} />
          <button
            onClick={onClose}
            style={{ width: 38, height: 38, margin: '-6px -8px -6px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink)' }}
            aria-label={t('关闭')}
          >
            <SFIcon name="xmark" size={20} weight="black" />
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={title}>{t('新的一局')}</div>
          <STBigButton title={t('剧本库')} subtitle={t('搜剧本名、作者、角色')} systemImage="magnifyingglass" filled onClick={onLibrary} />
          <STBigButton title={t('打开剧本 JSON')} systemImage="doc.fill" onClick={onUploadJSON} />
          <STBigButton title={t('用图片生成剧本')} systemImage="photo.fill" onClick={onImageScript} />
        </div>
        <div style={{ height: 3, background: 'var(--ink)', flexShrink: 0 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={title}>{t('接着玩')}</div>
          {lastGameName ? (
            <STBigButton title={t('继续上一局')} subtitle={lastGameName} systemImage="arrow.uturn.backward" filled onClick={onContinue} />
          ) : null}
          <STBigButton title={t('打开存档')} systemImage="tray.full.fill" onClick={onOpenArchive} />
        </div>
      </div>
    )
  }
  return (
    <div style={{
      width: 760, padding: 24, /* 28 - 描边 4 */ display: 'flex', flexDirection: 'column', gap: 22,
      background: 'var(--mainbg)', borderRadius: 26, border: '4px solid var(--ink)', overflow: 'hidden',
    }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <div style={rounded(30, 900)}>{t('开始游戏')}</div>
        <div style={{ flex: 1 }} />
        <button onClick={onClose} style={{ padding: 8, color: 'var(--ink)' }} aria-label={t('关闭')}>
          <SFIcon name="xmark" size={20} weight="black" />
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 22 }}>
        <div style={{ flex: 1, minWidth: 0, alignSelf: 'flex-start', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={columnTitle}>{t('新的一局')}</div>
          <STBigButton title={t('剧本库')} subtitle={t('搜剧本名、作者、角色')} systemImage="magnifyingglass" filled onClick={onLibrary} />
          <STBigButton title={t('打开剧本 JSON')} systemImage="doc.fill" onClick={onUploadJSON} />
          <STBigButton title={t('用图片生成剧本')} systemImage="photo.fill" onClick={onImageScript} />
        </div>
        <div style={{ width: 3, background: 'var(--ink)', flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0, alignSelf: 'flex-start', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={columnTitle}>{t('接着玩')}</div>
          {lastGameName ? (
            <STBigButton title={t('继续上一局')} subtitle={lastGameName} systemImage="arrow.uturn.backward" filled onClick={onContinue} />
          ) : null}
          <STBigButton title={t('打开存档')} systemImage="tray.full.fill" onClick={onOpenArchive} />
        </div>
      </div>
    </div>
  )
}
