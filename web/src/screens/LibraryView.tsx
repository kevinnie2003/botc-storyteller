// 剧本库：魔典首页点开，主网站的“剧本”一栏也是它（embedded），搜剧本名、作者、角色，点一份看全部角色，再用它开一局。登录了能上传，大家都能用。
// 目录和剧本在中转上（net/library.ts），整理和搜索的规则在 game/scriptLibrary.ts
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { loadGameData, type LoadedScript } from '../game/loadScript'
import { parseScriptJSON } from '../game/parseScript'
import { expandOfficialRoles } from '../game/officialRoles'
import { favorites, recentScripts, toggleFavorite, usedScript } from '../game/libraryShelf'
import { SCRIPT_SETS, scriptSet, setOf, sortLibrary, type LibrarySort, type ScriptSet } from '../game/librarySets'
import { FEEDBACK_KINDS, hasTag, matchedRoles, MAX_AUTHOR, MAX_FEEDBACK_CONTACT, MAX_FEEDBACK_TEXT, MAX_NAME, scriptSummary, searchLibrary, UPLOAD_TAGS, type LibraryEntry, type MyLibrary, type ScriptRating } from '../game/scriptLibrary'
import { shrinkIcons } from '../game/shrinkIcons'
import { shrinkLogo } from '../game/shrinkLogo'
import { LibraryPick } from '../ai/LibraryPick'
import { OPEN_PICK } from '../ai/openPick'
import { useAccount } from '../net/account'
import { clearLinkedScript, deleteMyScript, fetchLibrary, rememberShelf, fetchLibraryScript, fetchMyLibrary, libraryLogo, rateScript, scriptLink, sendFeedback, syncFavorites, uploadScript } from '../net/library'
import { CharacterInfosBody } from '../overlays/AllCharacterInfos'
import { showAlert } from '../ui/Alert'
import { useBackLayer } from '../ui/backLayer'
import { useCompact } from '../ui/compact'
import { rounded, STBigButton, STChoice } from '../ui/kit'
import { PlainTextArea } from '../ui/PlainTextArea'
import { LoadState } from '../ui/LoadState'
import { SFIcon } from '../ui/SFIcon'
import { Stars } from '../ui/Stars'
import { Sheet } from '../ui/Sheet'
import { HOME } from '../site'
import { t } from '../i18n'
import { LibraryCover, sky } from './LibraryCover'
import { askLogin } from './askLogin'

type Item = Record<string, unknown>
const dim = (n: number) => `color-mix(in srgb, var(--ink) ${n}%, transparent)`

/** 特点的名字。一份剧本可以有几个 */
const TAGS: [string, string][] = [
  ['official', t('官方剧本')], ['starter', t('新手')], ['prize', t('比赛优选')], ['small', t('小型局')], ['festival', t('节日主题')],
  ['fun', t('特别玩法')], ['brawl', t('剧本大乱斗')], ['user', t('大家上传')],
]
/** 用了哪一套角色的名字。一份剧本只算一套 */
const SETS: Record<ScriptSet, string> = {
  official: t('官方角色'), lanterns: t('华灯初上'), storm: t('山雨欲来'), stars: t('万象星启'), odyssey: t('奥德赛'), cluster: t('群星'), partial: t('部分原创'), custom: t('全原创'),
}
/** 四类角色的颜色，字用 */
const TEAM_INK = ['var(--townsfolk)', 'var(--outsider)', 'var(--minionInk)', 'var(--demonInk)']
/** 主网站“剧本”一栏的网址 */
const LIBRARY_PATH = new URL(`${HOME}library/`, location.href).pathname
/** 一次先画这么多个，滑到底再接着画 */
const PAGE = 60

const fail = (title: string, e: unknown) => showAlert({ title, message: (e as Error).message, buttons: [{ label: t('好') }] })

/** 拿这份剧本直接画剧本图，点了才下载 */
const ScriptSheetPage = lazy(() => import('../maker/SheetTab').then((m) => ({ default: m.ScriptSheetPage })))

export function LibraryView({ open, openId = '', picking = false, upload, onClose, onUse, onLogin }: {
  open: boolean
  /** 一打开就看这份（别人分享的链接） */
  openId?: string
  /** 一打开就到“AI 选剧本” */
  picking?: boolean
  /** 一打开就上传这份（图片生成剧本做好的） */
  upload?: Item[]
  onClose: () => void
  /** 用这个剧本开一局 */
  onUse: (items: Item[]) => void
  onLogin: () => void
}) {
  useBackLayer(open, onClose)
  return (
    <Sheet open={open} onClose={onClose}>
      {open ? <LibraryContent openId={openId} startPicking={picking} upload={upload} onClose={onClose} onUse={onUse} onLogin={onLogin} /> : null}
    </Sheet>
  )
}

interface Draft { name: string; author: string; items: Item[]; /** 缩小好的图，或者剧本里写的网址 */ logo: string }

const readFile = (file: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.onerror = () => reject(r.error)
  r.readAsDataURL(file)
})

/** 剧本里写的 logo：取得到就缩小存一份（图床的图常常过一阵就没了），网站不让取的留着网址 */
async function draftLogo(raw: unknown): Promise<string> {
  const url = [raw].flat()[0]
  if (typeof url !== 'string') return ''
  if (url.startsWith('data:image/')) return shrinkLogo(url)
  if (!/^https?:\/\//i.test(url.trim())) return ''
  try {
    const res = await fetch(url.trim(), { signal: AbortSignal.timeout(6000), referrerPolicy: 'no-referrer' })
    return (res.ok && await shrinkLogo(await readFile(await res.blob()))) || (res.ok ? url.trim() : '')
  } catch { return url.trim() }
}

/** 分享剧本：能分享就分享，不能就复制。只给链接，不带文字（带了文字微信不收，和好友链接一样） */
function shareScript(entry: LibraryEntry) {
  const url = scriptLink(entry.id)
  if (navigator.share) {
    void navigator.share({ url }).catch(() => { /* 取消了 */ })
    return
  }
  void navigator.clipboard?.writeText(url)
    .then(() => showAlert({ title: t('剧本链接已复制'), message: t('分享后无需登录即可查看全部角色与能力。'), buttons: [{ label: t('好') }] }))
    .catch(() => showAlert({ title: t('剧本链接'), message: url, buttons: [{ label: t('好') }] }))
}

const SORTS: [LibrarySort, string][] = [['default', t('默认')], ['new', t('最新')], ['hot', t('最热')], ['rating', t('评分')]]

/** embedded：放在主网站的“剧本”一栏里，一直在，没有“关闭”；focusSearch：打开就停在搜索框里（点首页的搜索框过来的）；title：换掉“剧本库”这几个字；head：没搜、没选时放在列表最上面 */
export function LibraryContent({ openId, startPicking, startQuery = '', upload, embedded = false, focusSearch = false, title, head, onClose, onUse, onLogin }: { openId: string; startPicking: boolean; /** 一打开就搜这个（从角色大全过来的） */ startQuery?: string; upload?: Item[]; embedded?: boolean; focusSearch?: boolean; title?: string; head?: React.ReactNode; onClose: () => void; onUse: (items: Item[]) => void; onLogin: () => void }) {
  const compact = useCompact()
  const user = useAccount((s) => s.user)
  const [list, setList] = useState<LibraryEntry[] | null>(null)
  const [error, setError] = useState('')
  const [mine, setMine] = useState<Set<string>>(new Set())
  // 我打过的分、玩过能打分的；没登录、还没取到是 null
  const [rated, setRated] = useState<Omit<MyLibrary, 'ids'> | null>(null)
  const [query, setQuery] = useState(startQuery)
  const [tag, setTag] = useState('')
  const [set, setSet] = useState<ScriptSet | ''>('')
  const [sort, setSort] = useState<LibrarySort>('default')
  const [shown, setShown] = useState(PAGE)
  const [openEntry, setOpenEntry] = useState<LibraryEntry | null>(null)
  const [picking, setPicking] = useState(startPicking)
  // 链接打开的：目录还没取回来，先不显示列表
  const [linking, setLinking] = useState(openId !== '' || !!upload)
  const [stars, setStars] = useState(favorites)
  const [recent] = useState(recentScripts)
  const [draft, setDraft] = useState<Draft | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  // 滑动返回和左上角的返回一样，一次退一层（先后按盖在上面的顺序）
  const closeEntry = () => { clearLinkedScript(); setOpenEntry(null) }
  useBackLayer(picking, () => setPicking(false))
  useBackLayer(!!openEntry, closeEntry, clearLinkedScript, embedded ? LIBRARY_PATH : undefined)
  useBackLayer(!!draft && !upload, () => setDraft(null))

  const load = async () => {
    setError('')
    try {
      const all = await fetchLibrary()
      rememberShelf(all)
      const l = sortLibrary(all, 'default')
      setList(l)
      return l
    } catch (e) {
      setError((e as Error).message)
      return null
    }
  }
  /** 取回目录后打开链接里的那一份；没取到的话点“再试一次”再来 */
  const loadLinked = async () => {
    const l = await load()
    if (!openId || !l) return
    const entry = l.find((e) => e.id === openId)
    if (entry) setOpenEntry(entry)
    else { clearLinkedScript(); showAlert({ title: t('剧本库中已无此剧本'), buttons: [{ label: t('好') }] }) }
  }
  useEffect(() => {
    void (async () => {
      if (upload) { await load(); await startDraft(upload, '') } else await loadLinked()
      setLinking(false)
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // 选好了，点通知上的“查看”
  useEffect(() => {
    const on = () => { setOpenEntry(null); setPicking(true) }
    window.addEventListener(OPEN_PICK, on)
    return () => window.removeEventListener(OPEN_PICK, on)
  }, [])
  useEffect(() => {
    setMine(new Set())
    setRated(null)
    if (user) void syncFavorites().then(setStars)
    if (user) fetchMyLibrary().then((m) => { setMine(new Set(m.ids)); setRated(m) }).catch(() => { /* 取不到就不显示“我上传的” */ })
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  /** 选了上面那排（收藏、新手、比赛优选这些）以后剩下的，下面那排角色再从里面挑 */
  const picked = useMemo(() => {
    // 收藏按收藏的先后排；搜的时候先看对得上多少，一样的再按选的排
    const all = sortLibrary(list ?? [], sort)
    return tag === 'star' ? pick(all, stars) : tag === 'mine' ? all.filter((e) => mine.has(e.id)) : tag ? all.filter((e) => hasTag(e, tag)) : all
  }, [list, tag, mine, stars, sort])
  const sets = useMemo(() => { const has = new Set(picked.map(setOf)); return SCRIPT_SETS.filter((s) => has.has(s)) }, [picked])
  // 换了上面那排以后没有这套角色的剧本了，就当没选
  const only = set && sets.includes(set) ? set : ''
  const found = useMemo(() => searchLibrary(only ? picked.filter((e) => setOf(e) === only) : picked, query), [picked, only, query])
  const change = (fn: () => void) => { fn(); setShown(PAGE); if (scroller.current) scroller.current.scrollTop = 0 }

  const startDraft = async (raw: Item[], fallback: string) => {
    const meta = raw.find((x) => x.id === '_meta')
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
    const items = await shrinkIcons(raw)
    setDraft({ logo: await draftLogo(meta?.logo), name: (str(meta?.name) || fallback).slice(0, MAX_NAME), author: str(meta?.author).slice(0, MAX_AUTHOR), items })
  }
  const pickFile = async (file: File) => {
    const title = t('剧本读取失败')
    let text: string
    try { text = await file.text() } catch { fail(title, new Error(t('文件读取失败。如果存在网盘中，请先下载到手机再试。'))); return }
    const parsed = parseScriptJSON(text)
    if ('error' in parsed) { fail(title, new Error(parsed.error)); return }
    await startDraft(parsed.items, file.name.replace(/\.json$/i, ''))
  }
  const startUpload = () => {
    if (!user) askLogin(onLogin)
    else if (fileRef.current) { fileRef.current.value = ''; fileRef.current.click() }
  }
  const uploaded = async (id: string, exists: boolean) => {
    setDraft(null)
    if (!exists) setMine((m) => new Set(m).add(id))
    const entry = (await load())?.find((e) => e.id === id) ?? null
    if (entry) change(() => { setQuery(''); setTag(''); setSet(''); setOpenEntry(entry) })
    showAlert(exists
      ? { title: t('剧本库里已经有了'), message: t('已存在角色与能力完全相同的剧本，无需重复上传。'), buttons: [{ label: t('好') }] }
      : { title: t('上传成功'), message: t('已公开，所有用户均可检索使用。'), buttons: [{ label: t('好') }] })
  }

  if (draft) return <UploadForm draft={draft} onCancel={upload ? onClose : () => setDraft(null)} onDone={uploaded} />

  const side = compact ? 16 : 28
  const chip = (value: string, label: string) => (
    <button key={value} onClick={() => change(() => setTag(value))} style={{
      ...rounded(compact ? 15 : 16, tag === value ? 900 : 700), flexShrink: 0, whiteSpace: 'nowrap', padding: '7px 12px', borderRadius: 999,
      color: tag === value ? 'var(--paper)' : dim(72), background: tag === value ? 'var(--ink)' : 'var(--panel2)',
    }}>{label}</button>
  )
  // 没搜、没选时，最上面放收藏的和最近用过的
  const shelf = list && !tag && !only && !query.trim() ? [
    { star: true, title: t('收藏'), entries: pick(list, stars) },
    { star: false, title: t('最近用过'), entries: pick(list, recent.filter((id) => !stars.includes(id))) },
  ].filter((s) => s.entries.length) : []
  const heading: React.CSSProperties = { ...rounded(17, 900), margin: '0 0 8px' }
  const tags = TAGS.filter(([v]) => list?.some((e) => hasTag(e, v)))

  return (
    <>
      {/* 看一份剧本时列表还在，返回时停在原来的位置 */}
      <div style={{ flex: 1, minHeight: 0, display: openEntry || picking ? 'none' : 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: compact ? '12px 16px 12px' : '24px 28px 16px' }}>
          <div style={{ ...rounded(compact ? 24 : 34, 900), flex: 1, minWidth: 0 }}>{title ?? t('剧本库')}</div>
          <button onClick={startUpload} style={{ ...rounded(16, 800), color: 'var(--ink)', height: 38, padding: '0 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
            <SFIcon name="square.and.arrow.up" size={17} weight="bold" />{t('上传')}
          </button>
          {embedded ? null : <button onClick={onClose} style={{ ...rounded(16, 900), color: 'var(--paper)', background: 'var(--ink)', height: 38, padding: '0 18px', borderRadius: 999 }}>{t('关闭')}</button>}
          <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickFile(f) }} />
        </div>
        <div style={{ display: 'flex', gap: 8, margin: `0 ${side}px`, flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 48, boxSizing: 'border-box', padding: '0 14px', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 999, flex: 1, minWidth: 0 }}>
          <SFIcon name="magnifyingglass" size={18} weight="bold" />
          <PlainTextArea
            singleLine autoFocus={focusSearch} value={query} onChange={(v) => change(() => setQuery(v))} maxLength={40} enterKeyHint="search"
            onEnter={() => (document.activeElement as HTMLElement | null)?.blur()} placeholder={t('搜剧本名、作者、角色')}
            style={{ ...rounded(17, 700), flex: 1, minWidth: 0 }}
          />
          {query ? <button aria-label={t('清空')} onClick={() => change(() => setQuery(''))} style={{ color: dim(60), padding: 8, marginRight: -8 }}><SFIcon name="xmark" size={16} weight="bold" /></button> : null}
        </div>
          <button onClick={() => setPicking(true)} disabled={!list} style={{ ...rounded(16, 900), color: 'var(--ink)', background: 'var(--paper)', height: 48, boxSizing: 'border-box', padding: '0 13px', border: '1px solid var(--line)', borderRadius: 999, flexShrink: 0, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 5, opacity: list ? 1 : 0.4 }}>
            <SFIcon name="sparkles" size={18} weight="bold" />{t('AI 选')}
          </button>
        </div>
        <div className="scroll-hidden" style={{ display: 'flex', gap: 2, overflowX: 'auto', flexShrink: 0, padding: `10px ${side}px 4px`, minHeight: 48, boxSizing: 'border-box' }}>
          {list ? <>
            {chip('', t('全部'))}
            {pick(list, stars).length || tag === 'star' ? chip('star', t('收藏')) : null}
            {mine.size ? chip('mine', t('我上传的')) : null}
            {tags.map(([v, label]) => chip(v, label))}
          </> : null}
        </div>
        {/* 用了哪一套角色：和上面那排一起算，再点一下取消。圆点的颜色就是封面的颜色 */}
        <div className="scroll-hidden" style={{ display: 'flex', gap: 6, overflowX: 'auto', flexShrink: 0, padding: `4px ${side}px 10px`, minHeight: 46, boxSizing: 'border-box' }}>
          {sets.length > 1 ? sets.map((s) => (
            <button key={s} aria-pressed={only === s} onClick={() => change(() => setSet(only === s ? '' : s))} style={{
              ...rounded(compact ? 14 : 15, only === s ? 900 : 700), flexShrink: 0, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6, padding: '4px 11px 4px 6px', borderRadius: 999,
              color: only === s ? 'var(--paper)' : 'var(--ink)', background: only === s ? 'var(--ink)' : 'var(--paper)', border: `2px solid ${only === s ? 'var(--ink)' : dim(28)}`,
            }}><span style={{ width: 18, height: 18, borderRadius: '50%', background: sky(s), flexShrink: 0 }} />{SETS[s]}</button>
          )) : null}
        </div>
        <div
          ref={scroller}
          onScroll={(e) => { const el = e.currentTarget; if (shown < found.length && el.scrollTop + el.clientHeight > el.scrollHeight - 900) setShown((n) => n + PAGE) }}
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: `2px ${side}px 24px` }}
        >
          {!tag && !only && !query.trim() ? head : null}
          {error && !list ? (
            <LoadState error={error} onRetry={() => { void loadLinked() }} />
          ) : !list || linking ? <LoadState /> : !found.length ? (
            <Empty text={tag === 'star' && !query ? t('暂无收藏，可在剧本详情页点击星标收藏。') : t('没有找到')} />
          ) : (<>
            {shelf.map((s) => (
              <div key={s.title} style={{ marginBottom: 14 }}>
                <div style={heading}>{s.title}{s.star && !user ? <span style={{ ...rounded(13), color: dim(62), marginLeft: 8 }}>{t('登录后换设备也在')}</span> : null}</div>
                <div className="scroll-hidden" style={{ display: 'flex', gap: compact ? 8 : 14, overflowX: 'auto', margin: `0 -${side}px`, padding: `0 ${side}px` }}>
                  {s.entries.map((e) => <div key={e.id} style={{ width: compact ? 108 : 150, flexShrink: 0, display: 'flex' }}><ScriptCard entry={e} onClick={() => setOpenEntry(e)} /></div>)}
                </div>
              </div>
            ))}
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, margin: '0 0 8px' }}>
              <div style={{ ...heading, margin: 0, flex: 1, minWidth: 0 }}>{shelf.length ? t('全部剧本') : t('{n} 份', { n: found.length })}</div>
              {tag === 'star' ? null : SORTS.map(([v, label]) => (
                <button key={v} aria-pressed={sort === v} onClick={() => { setSort(v); setShown(PAGE) }} style={{ ...rounded(15, sort === v ? 900 : 600), color: sort === v ? 'var(--ink)' : dim(60), padding: '8px 7px', marginRight: v === 'rating' ? -7 : 0 }}>{label}</button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 102 : 150}px, 1fr))`, gap: compact ? 8 : 14 }}>
              {found.slice(0, shown).map((e) => <ScriptCard key={e.id} entry={e} roles={query ? matchedRoles(e, query) : []} sort={tag === 'star' ? 'default' : sort} onClick={() => setOpenEntry(e)} />)}
            </div>
          </>)}
        </div>
      </div>
      {picking && list ? (
        <div style={{ flex: 1, minHeight: 0, display: openEntry ? 'none' : 'flex', flexDirection: 'column' }}>
          <LibraryPick library={list} onClose={() => setPicking(false)} card={(e) => <ScriptCard entry={e} onClick={() => setOpenEntry(e)} />} />
        </div>
      ) : picking ? <Empty text={error || t('正在读取…')}><STBigButton title={t('返回')} onClick={() => setPicking(false)} style={{ width: 200 }} /></Empty> : null}
      {openEntry ? (
        <ScriptPage
          entry={openEntry} mine={mine.has(openEntry.id)} onBack={closeEntry} onUse={(items) => { usedScript(openEntry.id); if (list) rememberShelf(list); onUse(items) }}
          myStars={rated ? rated.ratings[openEntry.id] ?? 0 : 0} canRate={!user ? 'login' : !rated ? null : rated.played.includes(openEntry.id) ? 'yes' : 'play'}
          onLogin={() => askLogin(onLogin, t('请登录后评分'), t('说书人和玩家完成一局后均可评分。'))}
          onRated={(id, stars, rating) => {
            const put = (e: LibraryEntry) => (e.id === id && rating !== undefined ? { ...e, rating: rating ?? undefined } : e)
            setRated((r) => r && { ...r, ratings: { ...r.ratings, [id]: stars } })
            setList((l) => l?.map(put) ?? l); setOpenEntry((e) => e && put(e))
          }}
          starred={stars.includes(openEntry.id)} onStar={() => { setStars(toggleFavorite(openEntry.id)); if (list) rememberShelf(list); if (user) void syncFavorites().then(setStars) }}
          onDeleted={() => { closeEntry(); setList((l) => l?.filter((e) => e.id !== openEntry.id) ?? l); setMine((m) => new Set([...m].filter((id) => id !== openEntry.id))) }}
        />
      ) : null}
    </>
  )
}

/** 按编号挑出来，顺序跟着编号；库里已经没有的跳过 */
const pick = (list: LibraryEntry[], ids: string[]) => ids.flatMap((id) => list.find((e) => e.id === id) ?? [])

/** 这个角色是哪一类（目录里的角色名按镇民、外来者、爪牙、恶魔排） */
function roleColor(e: LibraryEntry, role: string): string {
  let i = e.roles.indexOf(role)
  for (const [k, n] of e.counts.entries()) { if (i < n) return TEAM_INK[k]; i -= n }
  return 'var(--ink)'
}

const ratingText = (r: ScriptRating) => t('{avg} 分，{n} 人评', { avg: r.avg.toFixed(1), n: r.n })

const oneLine: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

/** 一份剧本的封面。搜角色时写出对上的是哪个角色 */
function ScriptCard({ entry: e, roles = [], sort = 'default', onClick }: { entry: LibraryEntry; roles?: string[]; /** 按最热排时写开过几局，按评分排时写几分 */ sort?: LibrarySort; onClick?: () => void }) {
  const compact = useCompact()
  return (
    <button onClick={onClick} disabled={!onClick} style={{
      display: 'flex', flexDirection: 'column', textAlign: 'left', color: 'var(--ink)', background: 'var(--paper)', minWidth: 0, width: '100%',
      border: '1px solid var(--line)', borderRadius: 13, overflow: 'hidden', padding: 0,
    }}>
      <LibraryCover entry={e} compact={compact} style={{ height: compact ? 54 : 68, width: '100%', flexShrink: 0 }} />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: compact ? '6px 7px 7px' : '7px 10px 8px', width: '100%', boxSizing: 'border-box', flex: 1 }}>
        <span style={{ ...rounded(compact ? 14 : 16, 900), lineHeight: 1.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word' }}>{e.name}</span>
        <span style={{ ...rounded(compact ? 12 : 13), color: dim(62), ...oneLine }}>{e.author || t('无名作者')}</span>
        {sort === 'rating' && e.rating ? <span style={{ ...rounded(compact ? 12 : 13, 800), ...oneLine }}>{ratingText(e.rating)}</span> : null}
        {sort === 'hot' && e.plays ? <span style={{ ...rounded(compact ? 12 : 13, 800), ...oneLine }}>{t('开过 {n} 局', { n: e.plays })}</span> : null}
        {roles.length ? <span style={{ ...rounded(compact ? 12 : 13, 800), ...oneLine }}>{roles.map((r, i) => <span key={r} style={{ color: roleColor(e, r), marginLeft: i ? 6 : 0 }}>{r}</span>)}</span> : null}
      </span>
    </button>
  )
}

function Empty({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div style={{ height: '100%', minHeight: 200, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, textAlign: 'center' }}>
      <div style={{ ...rounded(17, 700), color: dim(65) }}>{text}</div>
      {children}
    </div>
  )
}

function BackHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
      <button aria-label={t('返回')} onClick={onBack} style={{ color: 'var(--ink)', width: 40, height: 40, marginLeft: -8, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <SFIcon name="chevron.left" size={22} weight="bold" />
      </button>
      <div style={{ ...rounded(22, 900), flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
    </div>
  )
}

/** 一份剧本：全部角色能力，底下“用这个剧本开始” */
function ScriptPage({ entry, mine, myStars, canRate, onLogin, onRated, starred, onStar, onBack, onUse, onDeleted }: {
  entry: LibraryEntry
  mine: boolean
  /** 我打了几星，0 是还没打 */
  myStars: number
  /** 能不能打分：没登录、没玩过；还没取到是 null */
  canRate: 'yes' | 'login' | 'play' | null
  onLogin: () => void
  /** 打了分；rating 是新的平均分，还没回来是 undefined */
  onRated: (id: string, stars: number, rating?: ScriptRating | null) => void
  starred: boolean
  onStar: () => void
  onBack: () => void
  onUse: (items: Item[]) => void
  onDeleted: () => void
}) {
  const [script, setScript] = useState<{ items: Item[]; data: LoadedScript } | null>(null)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  // 封面滑上去以后，顶上换成一条写着剧本名的栏，返回按钮不盖住字
  const [past, setPast] = useState(false)
  const [logo, setLogo] = useState(libraryLogo(entry))
  const [feedback, setFeedback] = useState(false)
  const [sheet, setSheet] = useState(false)
  useBackLayer(feedback, () => setFeedback(false))
  useBackLayer(sheet, () => setSheet(false))
  useEffect(() => {
    let alive = true
    setError('')
    fetchLibraryScript(entry.id).then((raw) => {
      const parsed = parseScriptJSON(JSON.stringify(raw))
      if (!alive) return
      if ('error' in parsed) setError(parsed.error)
      else setScript({ items: parsed.items, data: loadGameData(parsed.items) })
    }).catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [entry.id, tries])

  const remove = () => showAlert({
    title: t('从剧本库删除“{name}”？', { name: entry.name }), message: t('删除后将无法再被检索，已有对局不受影响。'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('删除'), role: 'destructive', action: () => { deleteMyScript(entry.id).then(onDeleted).catch((e) => fail(t('删除失败'), e)) } },
    ],
  })
  const turn = useRef(0)
  const rate = async (stars: number) => {
    const n = ++turn.current
    onRated(entry.id, stars)
    try {
      const r = await rateScript(entry.id, stars)
      if (n === turn.current) onRated(entry.id, stars, r.rating)
    } catch (e) {
      if (n !== turn.current) return
      onRated(entry.id, myStars)
      fail(t('评分失败'), e)
    }
  }
  const data = script?.data
  const round = (icon: 'chevron.left' | 'trash', label: string, onClick: () => void, side: React.CSSProperties) => (
    <button aria-label={label} onClick={onClick} style={{
      position: 'absolute', top: 10, zIndex: 3, width: 42, height: 42, borderRadius: '50%', background: 'var(--paper)', color: 'var(--ink)', border: '1px solid var(--line)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', ...side,
    }}><SFIcon name={icon} size={19} weight="bold" /></button>
  )
  const tool = (icon: string, label: string, onClick: () => void) => (
    <button aria-label={label} onClick={onClick} style={{
      width: 56, height: 60, flexShrink: 0, borderRadius: 16, background: 'var(--paper)', color: 'var(--ink)', border: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}><SFIcon name={icon} size={23} weight="bold" /></button>
  )
  const counts = [t('镇民'), t('外来者'), t('爪牙'), t('恶魔')]
  return (<>
    {feedback ? <FeedbackForm entry={entry} onClose={() => setFeedback(false)} /> : null}
    {sheet && script ? <Suspense fallback={null}><ScriptSheetPage items={script.items} logo={logo} zIndex={1010} onClose={() => setSheet(false)} /></Suspense> : null}
    {/* 写反馈时这一页还在，回来停在原来的位置 */}
    <div style={{ flex: 1, minHeight: 0, display: feedback ? 'none' : 'flex', flexDirection: 'column', position: 'relative' }}>
      {past ? (
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 62, zIndex: 2, boxSizing: 'border-box', padding: '0 70px', background: 'var(--mainbg)', borderBottom: `2px solid ${dim(15)}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ ...rounded(19, 900), ...oneLine }}>{entry.name}</div>
        </div>
      ) : null}
      {round('chevron.left', t('返回'), onBack, { left: 14 })}
      {mine ? round('trash', t('删除'), remove, { right: 14 }) : null}
      <div className="scroll-hidden" onScroll={(e) => setPast(e.currentTarget.scrollTop > 130)} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
        <LibraryCover entry={entry} big style={{ padding: '26px 24px 22px', gap: 16, borderBottom: '1px solid var(--line)' }}>
          {logo ? null : <div style={{ textAlign: 'center', color: '#fff6dc', textShadow: '0 1px 6px rgba(0,0,0,.45)', maxWidth: 620 }}>
            <div style={{ ...rounded(27, 900), lineHeight: 1.2, wordBreak: 'break-word' }}>{entry.name}</div>
            <div style={{ ...rounded(15, 700), marginTop: 5 }}>{entry.author || t('无名作者')}</div>
          </div>}
        </LibraryCover>
        {/* logo 都是照着浅色的纸画的，深色模式下也垫浅色；取不到就换回文字 */}
        {logo ? (
          <div style={{ background: '#f6f1e2', color: '#000', borderBottom: '1px solid var(--line)', padding: '14px 20px 12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <img src={logo} alt={entry.name} draggable={false} referrerPolicy="no-referrer" onError={() => setLogo('')} style={{ display: 'block', height: 104, maxWidth: 'min(100%, 420px)', objectFit: 'contain' }} />
            <div style={rounded(15, 700)}>{entry.author || t('无名作者')}</div>
          </div>
        ) : null}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 760, margin: '0 auto', padding: '14px 16px 24px' }}>
          {/* 分在哪几类 */}
          <div style={{ ...rounded(15, 700), color: dim(72), textAlign: 'center', marginBottom: -6 }}>
            {[...new Set([SETS[setOf(entry)], ...TAGS.filter(([v]) => hasTag(entry, v)).map(([, label]) => label)])].join(t('、'))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-around' }}>
            {counts.map((label, i) => (
              <div key={label} style={{ display: 'flex', alignItems: 'baseline', gap: 5, color: TEAM_INK[i] }}>
                <span style={rounded(22, 900)}>{entry.counts[i]}</span><span style={rounded(14, 800)}>{label}</span>
              </div>
            ))}
          </div>
          {/* 左边大家打的分，右边我的 */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 74, boxSizing: 'border-box', padding: '10px 16px', borderRadius: 18, border: '1px solid var(--line)', background: 'var(--paper)' }}>
            {entry.rating ? (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={rounded(24, 900)}>{t('{avg} 分', { avg: entry.rating.avg.toFixed(1) })}</span>
                <span style={{ ...rounded(13, 700), color: dim(62) }}>{t('{n} 人评', { n: entry.rating.n })}</span>
              </div>
            ) : <span style={{ ...rounded(16, 800), color: dim(62) }}>{t('暂无评分')}</span>}
            {canRate === 'yes' ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <Stars value={myStars} onPick={(n) => { void rate(n) }} />
                <span style={{ ...rounded(13, 700), color: dim(62), marginTop: -3 }}>{myStars ? t('我的评分') : t('点击评分')}</span>
              </div>
            ) : canRate === 'login' ? (
              <button onClick={onLogin} style={{ ...rounded(15, 800), color: 'var(--ink)', padding: '8px 14px', borderRadius: 12, background: 'var(--panel2)' }}>{t('登录后评分')}</button>
            ) : canRate === 'play' ? <span style={{ ...rounded(14, 700), color: dim(62) }}>{t('完成一局后可评分')}</span> : null}
          </div>
          {script ? (
            <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 10 }}>
            <button onClick={() => setSheet(true)} style={{ ...rounded(15, 800), display: 'inline-flex', alignItems: 'center', gap: 7, padding: '9px 16px', borderRadius: 12, background: 'var(--panel2)', color: 'var(--ink)' }}>
              <SFIcon name="photo" size={16} />{t('生成剧本图')}
            </button>
            </div>
          ) : null}
          {data ? (
            /* 剧本里没写的官方旅行者不列 */
            <CharacterInfosBody data={{
              playableCharacters: data.playableCharacters.filter((c) => c.team !== 'traveler'), travelersInPlay: data.travelers, fabledInPlay: data.fabled,
              jinxes: data.jinxList, infoOrder: data.infoOrder,
            }} />
          ) : error ? (
            <LoadState error={error} onRetry={() => setTries((n) => n + 1)} />
          ) : <LoadState />}
          <button onClick={() => setFeedback(true)} style={{ ...rounded(15, 700), color: dim(65), alignSelf: 'center', padding: '10px 16px', textDecoration: 'underline', textUnderlineOffset: 4 }}>{t('反馈这个剧本')}</button>
        </div>
      </div>
      <div style={{ flexShrink: 0, padding: '10px 16px 14px', display: 'flex', gap: 10, justifyContent: 'center', borderTop: `2px solid ${dim(15)}` }}>
        {tool(starred ? 'star.fill' : 'star', starred ? t('取消收藏') : t('收藏'), onStar)}
        {tool('square.and.arrow.up', t('分享'), () => shareScript(entry))}
        <STBigButton title={t('用这个剧本开始')} systemImage="play.fill" filled onClick={() => { if (script) onUse(script.items) }} style={{ maxWidth: 420, opacity: script ? 1 : 0.4 }} />
      </div>
    </div>
  </>)
}

const KIND_TEXT: Record<(typeof FEEDBACK_KINDS)[number], string> = { remove: t('我是作者，想下架'), credit: t('作者写错了'), content: t('角色或能力有错'), other: t('其他问题') }

/** 反馈一份剧本：发给网站管理员（中转 /library/<id>/feedback） */
function FeedbackForm({ entry, onClose }: { entry: LibraryEntry; onClose: () => void }) {
  const [kind, setKind] = useState<(typeof FEEDBACK_KINDS)[number]>('content')
  const [text, setText] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (busy || !text.trim()) return
    setBusy(true)
    try {
      await sendFeedback(entry.id, { kind, text: text.trim(), contact: contact.trim() })
      onClose()
      showAlert({ title: t('反馈已提交'), message: t('管理员将会尽快核实处理。'), buttons: [{ label: t('好') }] })
    } catch (e) {
      fail(t('发送失败'), e)
      setBusy(false)
    }
  }
  const box: React.CSSProperties = { ...rounded(17, 700), padding: '10px 12px', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 14 }
  return (
    <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '12px 16px 0' }}>
      <BackHeader title={t('反馈“{name}”', { name: entry.name })} onBack={onClose} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 520, margin: '0 auto', padding: '14px 0 24px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {FEEDBACK_KINDS.map((k) => <STChoice key={k} selected={kind === k} onClick={() => setKind(k)}><span style={rounded(15, 700)}>{KIND_TEXT[k]}</span></STChoice>)}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={rounded(16, 800)}>{t('是什么问题')}</div>
          <PlainTextArea value={text} onChange={setText} maxLength={MAX_FEEDBACK_TEXT} style={{ ...box, minHeight: 120, lineHeight: 1.5 }}
            placeholder={kind === 'credit' ? t('应该写谁？') : kind === 'content' ? t('哪个角色，应该是什么？') : ''} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={rounded(16, 800)}>{kind === 'remove' ? t('联系方式（方便确认你是作者）') : t('联系方式（选填）')}</div>
          <PlainTextArea singleLine value={contact} onChange={setContact} maxLength={MAX_FEEDBACK_CONTACT} enterKeyHint="done" onEnter={() => (document.activeElement as HTMLElement | null)?.blur()} style={box} placeholder={t('微信、QQ 或邮箱')} />
          <div style={{ ...rounded(14), color: dim(65) }}>{t('仅网站管理员可见，处理完成后删除。')}</div>
        </div>
        <STBigButton title={busy ? t('正在发送…') : t('发送反馈')} systemImage="paperplane.fill" filled onClick={() => { void submit() }} style={{ opacity: busy || !text.trim() ? 0.4 : 1 }} />
      </div>
    </div>
  )
}

/** 选好文件以后：确认剧本名、作者，再上传 */
function UploadForm({ draft, onCancel, onDone }: {
  draft: Draft
  onCancel: () => void
  onDone: (id: string, exists: boolean) => void
}) {
  const [name, setName] = useState(draft.name)
  const [author, setAuthor] = useState(draft.author)
  const [tags, setTags] = useState<string[]>([])
  const [logo, setLogo] = useState(draft.logo)
  const [busy, setBusy] = useState(false)
  const compact = useCompact()
  const logoRef = useRef<HTMLInputElement>(null)
  const pickLogo = async (file: File) => {
    const small = await readFile(file).then(shrinkLogo).catch(() => '')
    if (small) setLogo(small)
    else fail(t('图片读取失败'), new Error(t('请换一张 PNG 或 JPG 图片。')))
  }
  const summary = useMemo(() => scriptSummary(expandOfficialRoles(draft.items).items), [draft.items])
  const submit = async () => {
    if (busy || !name.trim()) return
    setBusy(true)
    try {
      const r = await uploadScript({ name: name.trim(), author: author.trim(), items: draft.items, tags, logo })
      onDone(r.id, !!r.exists)
    } catch (e) {
      fail(t('上传失败'), e)
      setBusy(false)
    }
  }
  const field = (label: string, value: string, onChange: (v: string) => void, max: number) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={rounded(16, 800)}>{label}</div>
      <PlainTextArea singleLine value={value} onChange={onChange} maxLength={max} enterKeyHint="done" onEnter={() => (document.activeElement as HTMLElement | null)?.blur()} style={{
        ...rounded(18, 700), padding: '10px 12px', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 14,
      }} />
    </div>
  )
  return (
    <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '12px 16px 0', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <BackHeader title={t('上传剧本')} onBack={onCancel} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, width: '100%', maxWidth: 520, margin: '0 auto', paddingBottom: 24 }}>
        {/* 别人在剧本库里看到的样子 */}
        <div style={{ width: compact ? 108 : 150, alignSelf: 'center' }}><ScriptCard entry={{ id: '', name: name.trim() || t('剧本名'), author: author.trim(), tags, at: 0, ...summary }} /></div>
        {field(t('剧本名'), name, setName, MAX_NAME)}
        {field(t('作者'), author, setAuthor, MAX_AUTHOR)}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={rounded(16, 800)}>{t('特点（选填）')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {TAGS.filter(([v]) => UPLOAD_TAGS.includes(v)).map(([v, label]) => (
              <STChoice key={v} selected={tags.includes(v)} onClick={() => setTags((l) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]))}><span style={rounded(15, 700)}>{label}</span></STChoice>
            ))}
          </div>
          <div style={{ ...rounded(15), color: dim(70), lineHeight: 1.5 }}>{t('按用到的角色，会放在“{set}”里。', { set: SETS[scriptSet(summary.roles)] })}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={rounded(16, 800)}>{t('剧本 Logo（选填）')}</div>
          {logo ? (
            <div style={{ background: '#f6f1e2', border: '1px solid var(--line)', borderRadius: 14, padding: 12 }}>
              <img src={logo} alt="" referrerPolicy="no-referrer" onError={() => setLogo('')} style={{ display: 'block', width: '100%', height: 90, objectFit: 'contain' }} />
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 8 }}>
            <STChoice selected={false} onClick={() => { if (logoRef.current) { logoRef.current.value = ''; logoRef.current.click() } }}><span style={rounded(15, 700)}>{logo ? t('换一张') : t('选图片')}</span></STChoice>
            {logo ? <STChoice selected={false} onClick={() => setLogo('')}><span style={rounded(15, 700)}>{t('移除')}</span></STChoice> : null}
          </div>
          <input ref={logoRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickLogo(f) }} />
        </div>
        <div style={{ ...rounded(15), color: dim(70), lineHeight: 1.5 }}>
          {t('上传后对所有说书人公开。转载剧本请准确署名；未经作者许可请勿上传。')}
        </div>
        <STBigButton title={busy ? t('正在上传…') : t('上传到剧本库')} systemImage="square.and.arrow.up" filled onClick={() => { void submit() }} style={{ opacity: busy || !name.trim() ? 0.4 : 1 }} />
      </div>
    </div>
  )
}
