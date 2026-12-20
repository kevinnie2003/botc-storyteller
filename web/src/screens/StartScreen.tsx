// 开始页（2026-12-19 改版）：上一局没结束就接着带，剧本库、导入剧本开新的一局，说书记录、设置、新手教程
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { parseScriptJSON } from '../game/parseScript'
import { shrinkIcons } from '../game/shrinkIcons'
import { useNav } from '../nav'
import { rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { SFIcon } from '../ui/SFIcon'
import { AccentButton, HomeCard, HomeCardTitle, HomePage, HomeHeader, HomeRow, HomeRows, HomeTile } from '../ui/HomeKit'
import { SettingsView } from '../settings/SettingsView'
import { ArchiveView } from '../settings/ArchiveView'
import { AIScriptImport } from '../ai/AIScriptImport'
import { OPEN_IMPORT, resetImport } from '../ai/imageImport'
import { OPEN_PICK } from '../ai/openPick'
import { startTutorial } from '../tutorial'
import { AccountChip, useLoginHint } from '../account/AccountCard'
import { cachedShelf, clearLinkedScript, linkedScript, refreshShelf, shelfCovers } from '../net/library'
import { LibraryCover } from './LibraryCover'
import { phaseLabel, phaseText } from '../game/phase'
import { chatTimeText } from '../online/gameTime'
import { useAccount } from '../net/account'
import { askLogin } from './askLogin'
import { archiveList, archiveLoad, loadLastGame, onArchiveEvent, saveLastGame, type ArchiveEntry } from '../game/persistence'
import { setupPWA } from '../pwa'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

setupPWA()

// 账号页（连着战绩、成就）点开才下载
const AccountView = lazy(() => import('../account/AccountView').then((m) => ({ default: m.AccountView })))
// 剧本库点开才下载
const LibraryView = lazy(() => import('./LibraryView').then((m) => ({ default: m.LibraryView })))
// 剧本工坊点开才下载
const MakerView = lazy(() => import('../maker/MakerView').then((m) => ({ default: m.MakerView })))
/** 链接里带 ?maker：一打开就是剧本工坊 */
const makerLinked = () => new URLSearchParams(location.search).has('maker')

/** 上一局什么时候存的：今天写“今天 21:40”，昨天写“昨天 21:40”，更早写日期 */
function savedText(ms: number): string {
  return new Date(ms).toDateString() === new Date().toDateString() ? t('今天 {time}', { time: chatTimeText(ms) }) : chatTimeText(ms)
}

export function StartScreen() {
  const [showSettings, setShowSettings] = useState(false)
  const [showAIImport, setShowAIImport] = useState(false)
  const [showArchive, setShowArchive] = useState(false)
  const [showAccount, setShowAccount] = useState(false)
  // 点别人分享的链接进来的：直接打开那份剧本
  const [linked] = useState(linkedScript)
  const [showLibrary, setShowLibrary] = useState(linked !== '')
  // 点首页的封面：打开剧本库就看那一份
  const [openId, setOpenId] = useState('')
  // 从图片生成剧本那里过来的：看库里现成的那份，或者上传做好的
  const [fromImage, setFromImage] = useState<{ id: string; upload?: Record<string, unknown>[] } | null>(null)
  const [showMaker, setShowMaker] = useState(makerLinked)
  // 剧本工坊里点了“上传到剧本库”：先关掉工坊去剧本库上传，关掉剧本库再回到工坊
  const [makerUpload, setMakerUpload] = useState<Record<string, unknown>[] | null>(null)
  const closeMaker = () => {
    setShowMaker(false)
    const url = new URL(location.href)
    if (url.searchParams.has('maker')) { url.searchParams.delete('maker'); history.replaceState(history.state, '', url.href) }
  }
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
  // 首页的封面、剧本数（本机记着的，一天取一次目录）
  const [shelf, setShelf] = useState(cachedShelf)
  const [shelfFailed, setShelfFailed] = useState(false)
  useEffect(() => { void refreshShelf().then((c) => { setShelf(c); if (!c) setShelfFailed(true) }) }, [])
  // 说书记录有几局；上一局最后一次保存的时间
  const [archive, setArchive] = useState<ArchiveEntry[] | null>(null)
  useEffect(() => {
    const load = () => { void archiveList().then(setArchive).catch(() => setArchive([])) }
    load()
    return onArchiveEvent(load)
  }, [])
  const [last] = useState(loadLastGame)
  const wide = !useCompact()
  const fileInput = useRef<HTMLInputElement>(null)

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

  const goOn = last && last.winner !== 'good' && last.winner !== 'evil' ? last : null
  const goOnAt = goOn ? archive?.find((e) => e.id === goOn.gameID)?.savedAt || (goOn.allLogs.at(-1)?.timestamp ?? 0) : 0
  const loginHint = useLoginHint(true)
  const covers = shelfCovers(shelf, wide ? 6 : 3)
  const coverLabel = { recent: t('最近用过'), star: t('收藏'), top: t('官方剧本') }

  /* 上一局还没结束：接着带。结束了的从说书记录里打开 */
  const goOnCard = goOn ? (
        <HomeCard style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 14px 14px 16px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...rounded(12, 700), color: 'var(--muted)' }}>{t('上一局')}</div>
            <div style={{ ...rounded(19, 900), margin: '2px 0 4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{goOn.playName || t('无名剧本')}</div>
            <div style={{ ...rounded(12.5, 600), color: 'var(--muted)', display: 'flex', flexWrap: 'wrap', columnGap: 10 }}>
              <span>{phaseText(phaseLabel(goOn.gameState, goOn.allLogs))}</span>
              {goOn.playersAssignedCharacters.length ? <span>{t('{n} 人', { n: goOn.playersAssignedCharacters.length })}</span> : null}
              {goOnAt > 1e12 ? <span>{savedText(goOnAt)}</span> : null}
            </div>
          </div>
          <AccentButton onClick={() => useNav.setState({ loadLast: true, viewNumber: 1 })}>
            <SFIcon name="play.fill" size={15} />{t('继续')}
          </AccentButton>
        </HomeCard>
      ) : null

  /* 开新的一局：剧本库 */
  const newGame = (
      <HomeCard style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <HomeCardTitle title={t('开新的一局')} />
        <div style={{ display: 'flex', alignItems: 'center', height: 42, borderRadius: 12, background: 'var(--panel2)', padding: '0 6px 0 0' }}>
          <button onClick={() => setShowLibrary(true)} style={{
            ...rounded(14.5, 600), flex: 1, minWidth: 0, height: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '0 0 0 12px',
            color: 'var(--muted)', textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden',
          }}>
            <SFIcon name="magnifyingglass" size={17} />{t('搜剧本名、作者、角色')}
          </button>
          <button onClick={() => { setPicking(true); setShowLibrary(true) }} style={{
            ...rounded(13, 800), height: 30, padding: '0 11px', borderRadius: 9, background: 'var(--mainbg)', color: 'var(--ink)',
            display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0,
          }}>
            <SFIcon name="sparkles" size={14} />{t('AI 选')}
          </button>
        </div>
        {covers.length || !shelfFailed ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            {covers.length ? covers.map(({ entry, label }) => (
              <button key={entry.id} onClick={() => { setOpenId(entry.id); setShowLibrary(true) }} style={{ display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', color: 'var(--ink)', minWidth: 0 }}>
                <LibraryCover compact entry={entry} style={{ width: '100%', aspectRatio: '1', borderRadius: 14, overflow: 'hidden' }} />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0, width: '100%' }}>
                  <span style={{ ...rounded(13, 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.name}</span>
                  <span style={{ ...rounded(11, 600), color: 'var(--muted)' }}>{coverLabel[label]}</span>
                </span>
              </button>
            )) : [0, 1, 2].map((i) => <div key={i} style={{ aspectRatio: '1', borderRadius: 14, background: 'var(--panel2)' }} />)}
          </div>
        ) : null}
        {/* 不搜也能直接打开剧本库翻（2026-12-20 用户要的：以前只有点搜索框才进得去） */}
        <button onClick={() => setShowLibrary(true)} style={{
          ...rounded(15, 800), display: 'flex', alignItems: 'center', gap: 8, height: 44, padding: '0 14px', borderRadius: 12,
          background: 'var(--panel2)', color: 'var(--ink)', textAlign: 'left',
        }}>
          <SFIcon name="tray.full" size={18} />
          <span style={{ flex: 1 }}>{t('浏览剧本库')}</span>
          {shelf ? <span style={{ ...rounded(13, 600), color: 'var(--muted)' }}>{t('{n} 份', { n: shelf.count.toLocaleString() })}</span> : null}
          <SFIcon name="chevron.right" size={14} color="var(--muted)" />
        </button>
      </HomeCard>
  )

  const tiles = (
      <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
        <HomeTile icon="doc" title={t('导入剧本文件')} sub={t('JSON 文件')} onClick={() => {
          useNav.setState({ loadLast: false })
          if (fileInput.current) {
            fileInput.current.value = ''
            fileInput.current.click()
          }
        }} />
        <HomeTile icon="photo" title={t('图片生成剧本')} sub={t('拍一张剧本图')} onClick={() => setShowAIImport(true)} />
        <HomeTile icon="pencil" title={t('剧本工坊')} sub={t('自己做剧本')} onClick={() => setShowMaker(true)} />
      </div>
  )

  const rows = (
      <HomeRows>
        <HomeRow first icon="list.bullet.clipboard" title={t('说书记录')} detail={archive?.length ? t('{n} 局', { n: archive.length }) : ''} onClick={() => setShowArchive(true)} />
        <HomeRow icon="gearshape" title={t('设置')} onClick={() => setShowSettings(true)} />
        <HomeRow icon="questionmark.circle" title={t('新手教程')} onClick={() => startTutorial()} />
        {loginHint ? <HomeRow icon="person.crop.circle" title={t('登录')} sub={loginHint} onClick={() => setShowAccount(true)} /> : null}
      </HomeRows>
  )

  return (
    <HomePage wide={wide}>
      <HomeHeader title={t('三叉戟魔典')} right={<AccountChip storyteller onOpen={() => setShowAccount(true)} />} />

      {wide ? (
        // 大屏分两栏：左边接着带、开新的一局，右边导入和其他入口
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.45fr) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>{goOnCard}{newGame}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>{tiles}{rows}</div>
        </div>
      ) : (
        <>{goOnCard}{newGame}{tiles}{rows}</>
      )}

      {/* 玩家走错了地方：带他去三叉戟联机 */}
      <button onClick={() => { location.href = `${import.meta.env.BASE_URL}online/` }} style={{
        ...rounded(14, 700), marginTop: 'auto', padding: '10px 0 6px', color: 'var(--muted)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, flexShrink: 0,
      }}>
        <SFIcon name="person.2" size={17} />{t('我是玩家，加入房间')}
      </button>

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
      {showLibrary ? <Suspense fallback={null}><LibraryView open openId={fromImage?.id || openId || linkedScript()} picking={picking} upload={fromImage?.upload ?? makerUpload ?? undefined} onClose={() => { clearLinkedScript(); setShowLibrary(false); setPicking(false); setOpenId(''); setShelf(cachedShelf()); if (fromImage) { setFromImage(null); setShowAIImport(true) } if (makerUpload) { setMakerUpload(null); setShowMaker(true) } }} onUse={(items) => { clearLinkedScript(); if (fromImage) resetImport(); void enterNewGame(items) }} onLogin={() => setShowAccount(true)} /></Suspense> : null}
      {showMaker ? <Suspense fallback={null}><MakerView onClose={closeMaker} onPlay={(items) => { closeMaker(); void enterNewGame(items) }} onPublish={(items) => { setShowMaker(false); setMakerUpload(items); setShowLibrary(true) }} /></Suspense> : null}
      {showAccount ? <Suspense fallback={null}><AccountView open onClose={() => setShowAccount(false)} storyteller /></Suspense> : null}
      <ArchiveView open={showArchive} onClose={() => setShowArchive(false)} onLoad={(id) => { void openArchive(id) }} />
    </HomePage>
  )
}
