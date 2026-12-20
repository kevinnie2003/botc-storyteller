// 社区（网址 /community/）：组局、分享对局和剧本、讨论。谁都能看，登录了能发帖、回复、报名。
// ?post=<编号> 直接看这个帖子；?new=script|game|hosted|year&id=<编号> 打开就写帖子（net/community.ts 的 composePath）
import { useEffect, useRef, useState } from 'react'
import { useAccount } from '../net/account'
import { communityPath, deleteComment, deletePost, fetchPost, fetchPosts, joinMeet, reportPost, sendComment, type PostFilter } from '../net/community'
import { MAX_COMMENT, REPORT_KINDS, type PostAuthor, type PostComment, type PostDetail, type PostSummary } from '../game/community'
import { LazyAvatar } from '../account/LazyAvatar'
import { reviewOpen } from '../account/yearReviewOpen'
import { useCompact } from '../ui/compact'
import { showAlert } from '../ui/Alert'
import { AccentButton } from '../ui/HomeKit'
import { rounded } from '../ui/kit'
import { PlainTextArea } from '../ui/PlainTextArea'
import { SFIcon } from '../ui/SFIcon'
import { showToast } from '../ui/Toasts'
import { t } from '../i18n'
import { CommunityAbout } from './CommunityPreview'
import { Compose, type ComposeStart } from './Compose'
import { Byline, GameBlock, GreyTag, KindTag, KINDS, MeetBlock, oneLine, openKinds, ScriptBlock } from './PostParts'
import { friendSheet, modSheet } from './communityActions'
import { ModPage } from './ModPage'
import { YearBlock } from './YearBlock'

const filters = (): [PostFilter, string][] => [['', t('全部')], ...openKinds().map((k): [PostFilter, string] => [k, KINDS[k].name])]
const column: React.CSSProperties = { width: '100%', maxWidth: 680, margin: '0 auto', boxSizing: 'border-box' }
const muted: React.CSSProperties = { ...rounded(14, 600), color: 'var(--muted)', lineHeight: 1.5 }
const fail = (title: string) => (e: Error) => showAlert({ title, message: e.message, buttons: [{ label: t('好') }] })

const postInURL = () => new URLSearchParams(location.search).get('post') ?? ''
function composeInURL(): ComposeStart | null {
  const q = new URLSearchParams(location.search)
  const kind = q.get('new'), id = q.get('id') ?? ''
  return kind === 'script' || kind === 'game' || kind === 'hosted' || (kind === 'year' && reviewOpen()) ? { kind, id } : null
}

export function CommunityTab({ openId, onScript, onLogin }: { openId?: string; onScript: (id: string) => void; onLogin: () => void }) {
  const compact = useCompact()
  const user = useAccount((s) => s.user)
  const [filter, setFilter] = useState<PostFilter>('')
  const [page, setPage] = useState<{ filter: PostFilter; list: PostSummary[]; more: boolean } | null>(null)
  /** 我是社区管理员：列表顶上多一个“管理” */
  const [admin, setAdmin] = useState(false)
  const [mod, setMod] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(() => openId || postInURL())
  const [compose, setCompose] = useState<ComposeStart | null>(null)
  // 换了类别以后，先回来的旧结果不要
  const asked = useRef(0)

  const load = (f: PostFilter, from?: PostSummary[]) => {
    const n = ++asked.current
    setBusy(true); setError('')
    const last = from?.at(-1)
    fetchPosts(f, last ? (f === 'meet' ? last.meet?.when : last.at) : 0)
      .then((r) => {
        if (n !== asked.current) return
        setPage({ filter: f, more: r.more, list: from ? [...from, ...r.list.filter((p) => !from.some((x) => x.id === p.id))] : r.list })
        if (f !== 'mine') setAdmin(!!r.admin)
      })
      .catch((e: Error) => { if (n === asked.current) setError(e.message) })
      .finally(() => { if (n === asked.current) setBusy(false) })
  }
  useEffect(() => { load(filter) }, [filter]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!user) setFilter((f) => (f === 'mine' ? '' : f)) }, [user])
  // 登录、换账号以后重新读，才知道是不是管理员
  const firstUser = useRef(true)
  useEffect(() => { if (firstUser.current) { firstUser.current = false; return } load(filter) }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const back = () => { if (location.pathname.includes('/community')) setOpen(postInURL()) }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])

  const askLogin = () => showAlert({ title: t('登录后才能发言'), message: t('看帖子不用登录。'), buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('去登录'), action: onLogin }] })
  const need = (work: () => void) => () => { if (user) work(); else askLogin() }
  // 从剧本库、战绩过来的：打开就写帖子，网址里去掉，刷新不再打开
  useEffect(() => {
    const start = composeInURL()
    if (!start) return
    history.replaceState(history.state, '', communityPath())
    if (user) setCompose(start); else askLogin()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const show = (id: string) => { history.pushState(null, '', communityPath(id)); setOpen(id) }
  const close = () => { history.pushState(null, '', communityPath()); setOpen(''); load(filter) }
  const list = page?.filter === filter ? page.list : null
  const pad = compact ? 12 : 28

  return (
    <>
      <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: open || mod ? 'none' : 'block', padding: `${compact ? 14 : 30}px ${pad}px 28px` }}>
        <div style={{ ...column, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 4px' }}>
            <span style={{ ...rounded(26, 900), flex: 1 }}>{t('社区')}</span>
            {admin && user ? <button onClick={() => setMod(true)} style={{ ...rounded(15, 800), height: 40, padding: '0 14px', borderRadius: 999, background: 'var(--panel2)', color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 6 }}><SFIcon name="checkmark.shield" size={16} weight="bold" />{t('管理')}</button> : null}
            <AccentButton onClick={need(() => setCompose({ kind: filter === 'mine' || !filter ? 'talk' : filter, id: '' }))} style={{ height: 40, padding: '0 16px' }}><SFIcon name="pencil" size={16} weight="bold" />{t('发帖')}</AccentButton>
          </div>
          <div className="scroll-hidden" style={{ display: 'flex', gap: 6, overflowX: 'auto', flexShrink: 0, margin: `0 -${pad}px`, padding: `0 ${pad}px` }}>
            {[...filters(), ...(user ? [['mine', t('我发的')] as [PostFilter, string]] : [])].map(([f, name]) => (
              <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} style={{ ...rounded(14.5, filter === f ? 900 : 700), flexShrink: 0, padding: '8px 12px', borderRadius: 999, background: filter === f ? 'var(--ink)' : 'var(--panel2)', color: filter === f ? 'var(--paper)' : 'var(--ink)' }}>{name}</button>
            ))}
          </div>
          {list?.map((p) => <PostCard key={p.id} post={p} admin={admin} onOpen={() => show(p.id)} />)}
          {list && !list.length ? (
            <div style={{ background: 'var(--paper)', borderRadius: 20, padding: '6px 20px' }}>
              {filter ? <div style={{ ...muted, padding: '26px 0', textAlign: 'center' }}>{filter === 'meet' ? t('还没有要开的局。') : t('还没有帖子。')}</div> : <CommunityAbout plain />}
            </div>
          ) : null}
          {error ? (
            <div style={{ ...muted, textAlign: 'center', padding: 20 }}>{error}<br /><button onClick={() => load(filter)} style={{ ...rounded(15, 800), color: 'var(--ink)', padding: 10 }}>{t('再试一次')}</button></div>
          ) : !list ? <div style={{ ...muted, textAlign: 'center', padding: 30 }}>{t('正在读取…')}</div> : page?.more ? (
            <button disabled={busy} onClick={() => load(filter, list)} style={{ ...rounded(15, 800), color: 'var(--ink)', padding: 14 }}>{busy ? t('正在读取…') : t('再看一些')}</button>
          ) : null}
        </div>
      </div>
      {open ? <PostPage key={open} id={open} onBack={close} onScript={onScript} askLogin={askLogin} />
        : mod ? <ModPage onBack={() => { setMod(false); load(filter) }} onOpen={show} /> : null}
      {compose ? <Compose start={compose} onClose={() => setCompose(null)} onSent={(id) => { setCompose(null); load(filter); show(id) }} /> : null}
    </>
  )
}

/** admin：管理员看到的藏起来的帖子多半是别人的，写“已隐藏”；写的人自己看到“已隐藏，仅自己可见” */
function PostCard({ post: p, admin, onOpen }: { post: PostSummary; admin: boolean; onOpen: () => void }) {
  return (
    <button onClick={onOpen} style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', boxSizing: 'border-box', padding: 16, borderRadius: 20, background: 'var(--paper)', color: 'var(--ink)', textAlign: 'left' }}>
      <span style={{ width: '100%' }}><Byline author={p.author} at={p.at}>{p.pinned ? <GreyTag icon="pin" text={t('置顶')} /> : null}{p.hidden ? <GreyTag red text={admin ? t('已隐藏') : t('已隐藏，仅自己可见')} /> : null}<KindTag kind={p.kind} /></Byline></span>
      <span style={{ ...rounded(17.5, 900), lineHeight: 1.35, overflowWrap: 'anywhere' }}>{p.title}</span>
      {p.text ? <span style={{ ...rounded(15, 500), lineHeight: 1.55, color: 'var(--muted)', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>{p.text}</span> : null}
      <Blocks post={p} />
      {p.comments ? <span style={{ ...rounded(13, 700), color: 'var(--muted)' }}>{t('{n} 条回复', { n: p.comments })}</span> : null}
    </button>
  )
}

function Blocks({ post, full = false, onScript }: { post: PostSummary; full?: boolean; onScript?: (id: string) => void }) {
  const s = post.script
  return (
    <>
      {post.meet ? <span style={{ width: '100%' }}><MeetBlock post={post} /></span> : null}
      {post.game ? <span style={{ width: '100%' }}><GameBlock game={post.game} full={full} /></span> : null}
      {post.year ? <span style={{ width: '100%' }}><YearBlock card={post.year} author={post.author} full={full} /></span> : null}
      {s ? <ScriptBlock script={s} onOpen={onScript ? () => onScript(s.id) : undefined} /> : null}
    </>
  )
}

const REPORT: Record<(typeof REPORT_KINDS)[number], string> = { spam: t('广告、刷屏'), abuse: t('骂人、骚扰'), privacy: t('泄露别人的隐私'), other: t('其他问题') }

function PostPage({ id, onBack, onScript, askLogin }: { id: string; onBack: () => void; onScript: (id: string) => void; askLogin: () => void }) {
  const compact = useCompact()
  const user = useAccount((s) => s.user)
  const [post, setPost] = useState<PostDetail | null>(null)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  /** 正在回哪一条；空的是回帖子 */
  const [re, setRe] = useState<PostComment | null>(null)
  /** 展开了全部回复的楼 */
  const [opened, setOpened] = useState<number[]>([])
  const input = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const load = () => fetchPost(id).then((p) => { setPost(p); setError('') }, (e: Error) => setError(e.message))
  useEffect(() => { void load() }, [id, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    if (!user) { askLogin(); return }
    if (busy || !text.trim()) return
    setBusy(true)
    try {
      const { n } = await sendComment(id, text.trim(), re?.n)
      setText(''); setRe(null)
      if (re) setOpened((o) => [...o, re.root ?? re.n])
      await load()
      requestAnimationFrame(() => document.getElementById(`reply-${n}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
    } catch (e) { fail(t('没有发出去'))(e as Error) }
    setBusy(false)
  }
  const join = (on: boolean) => {
    if (!user) { askLogin(); return }
    setBusy(true)
    joinMeet(id, on).catch(fail(on ? t('没有报上名') : t('没有改成'))).finally(() => { void load().then(() => setBusy(false)) })
  }
  const report = (n?: number) => {
    if (!user) { askLogin(); return }
    showAlert({
      title: n === undefined ? t('举报这个帖子') : t('举报这条回复'), message: t('管理员会来看。发帖的人不知道是谁举报的。'), sheet: true,
      buttons: [...REPORT_KINDS.map((k) => ({ label: REPORT[k], action: () => { reportPost(id, k, n).then(() => showToast({ id: 'reported', group: 'reported', title: t('收到了，谢谢') })).catch(fail(t('没有发出去'))) } })), { label: t('取消'), role: 'cancel' as const }],
    })
  }
  // 在点的那一下里就选中输入框，不然 iPhone 不弹键盘
  const answer = (c: PostComment) => { if (!user) { askLogin(); return } setRe(c); input.current?.focus() }
  const remove = (what: string, work: () => Promise<unknown>, done: () => void) => showAlert({
    title: what, message: t('删了就找不回来了。'),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('删除'), role: 'destructive', action: () => { work().then(done).catch(fail(t('没有删除'))) } }],
  })
  /** 点名字加好友；自己的不弹 */
  const befriend = (a: PostAuthor, n?: number) => (e: React.MouseEvent<HTMLElement>) => { if (!user) { askLogin(); return } friendSheet(a.name, id, n, e.currentTarget, { owner: post?.owner, role: a.role, changed: () => void load() }) }
  const manage = (target: string, o: { post: boolean; hidden?: boolean; pinned?: boolean; mine?: boolean; role?: PostAuthor['role'] }) => (e: React.MouseEvent<HTMLElement>) => modSheet({
    ...o, owner: post?.owner, target, anchor: e.currentTarget,
    done: (action) => {
      showToast({ id: 'mod', group: 'mod', title: action === 'pin' ? t('已置顶') : action === 'unpin' ? t('已取消置顶') : action === 'ok' ? t('已审核通过') : action === 'ban' ? t('已删除并封禁') : t('已删除') })
      if (o.post && (action === 'remove' || action === 'ban')) onBack(); else void load()
    },
  })
  const share = () => {
    const url = new URL(communityPath(id), location.href).href
    if (navigator.share) { void navigator.share({ url }).catch(() => { /* 取消了 */ }); return }
    navigator.clipboard.writeText(url).then(() => showToast({ id: 'post-link', group: 'post-link', title: t('链接已复制') })).catch(() => showAlert({ title: t('帖子链接'), message: url, buttons: [{ label: t('好') }] }))
  }

  const pad = compact ? 12 : 28
  const over = !!post?.meet && post.meet.when < Date.now() - 3 * 3600_000
  const full = !!post?.meet && post.joined >= post.meet.need
  const small: React.CSSProperties = { ...rounded(13, 700), color: 'var(--muted)', padding: '4px 0' }
  const tools = (c: PostComment) => (<>
    <button onClick={() => answer(c)} style={small}>{t('回复')}</button>
    {c.mine || post?.mine ? <button onClick={() => remove(t('删除这条回复？'), () => deleteComment(id, c.n), () => { if (re?.n === c.n) setRe(null); void load() })} style={small}>{t('删除')}</button> : null}
    {c.mine ? null : <button onClick={() => report(c.n)} style={small}>{t('举报')}</button>}
    {post?.admin ? <button onClick={manage(`${id}#${c.n}`, { post: false, hidden: c.hidden, mine: c.mine, role: c.author.role })} style={small}>{t('管理')}</button> : null}
  </>)
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flexShrink: 0, padding: `${compact ? 8 : 20}px ${pad}px 8px` }}>
        <div style={{ ...column, display: 'flex', alignItems: 'center', gap: 4 }}>
          <button aria-label={t('返回')} onClick={onBack} style={{ width: 40, height: 40, marginLeft: -8, color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><SFIcon name="chevron.left" size={21} weight="bold" /></button>
          <span style={{ ...rounded(19, 900), flex: 1 }}>{post ? KINDS[post.kind].name : t('社区')}</span>
          {post ? <button aria-label={t('分享')} onClick={share} style={{ width: 40, height: 40, color: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><SFIcon name="square.and.arrow.up" size={19} weight="bold" /></button> : null}
        </div>
      </div>
      <div ref={scroller} className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: `0 ${pad}px 20px` }}>
        <div style={{ ...column, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!post ? <div style={{ ...muted, textAlign: 'center', padding: 40 }}>{error || t('正在读取…')}</div> : (<>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 18, borderRadius: 20, background: 'var(--paper)' }}>
              <Byline author={post.author} at={post.at} size={32} onName={post.mine ? undefined : befriend(post.author)}>
                {post.pinned ? <GreyTag icon="pin" text={t('置顶')} /> : null}{post.hidden ? <GreyTag red text={post.mine ? t('已隐藏，仅自己可见') : t('已隐藏')} /> : null}
              </Byline>
              <div className="selectable-text" style={{ ...rounded(21, 900), lineHeight: 1.35, overflowWrap: 'anywhere' }}>{post.title}</div>
              {post.text ? <div className="selectable-text" style={{ ...rounded(16, 500), lineHeight: 1.65, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{post.text}</div> : null}
              <Blocks post={post} full onScript={onScript} />
              {post.contact ? <div className="selectable-text" style={{ ...rounded(15, 800), overflowWrap: 'anywhere' }}>{t('联系方式：{contact}', { contact: post.contact })}</div> : null}
              {post.people?.length ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', alignItems: 'center' }}>
                  <span style={muted}>{t('报名的人')}</span>
                  {post.people.map((p, i) => <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, ...rounded(14, 800) }}><LazyAvatar avatar={p.avatar} name={p.name} size={24} />{p.name}</span>)}
                </div>
              ) : null}
              {post.meet && !post.mine && !over ? (
                post.in ? <button disabled={busy} onClick={() => join(false)} style={{ ...rounded(16, 800), height: 46, borderRadius: 13, background: 'var(--panel2)', color: 'var(--ink)' }}>{t('已报名，点这里取消')}</button>
                  : <AccentButton disabled={busy || full} onClick={() => join(true)} style={{ height: 46 }}>{full ? t('人满了') : t('我要参加')}</AccentButton>
              ) : null}
              <div style={{ display: 'flex', gap: 18 }}>
                {post.mine ? <button onClick={() => remove(t('删除这个帖子？'), () => deletePost(id), onBack)} style={{ ...small, color: 'var(--warningRed)' }}>{t('删除')}</button> : <button onClick={() => report()} style={small}>{t('举报')}</button>}
                {post.mine ? null : <button onClick={befriend(post.author)} style={small}>{t('加好友')}</button>}
                {post.admin ? <button onClick={manage(id, { post: true, hidden: post.hidden, pinned: post.pinned, mine: post.mine, role: post.author.role })} style={small}>{t('管理')}</button> : null}
              </div>
            </div>
            <div style={{ ...rounded(16, 900), padding: '6px 4px 0' }}>{post.thread.length ? t('{n} 条回复', { n: post.thread.length }) : t('还没有回复')}</div>
            {post.thread.length ? (
              <div style={{ background: 'var(--paper)', borderRadius: 20, padding: '2px 18px' }}>
                {floors(post.thread).map(({ n, top, inner }, i) => {
                  const all = opened.includes(n) || inner.length <= INNER_SHOWN + 1
                  return (
                    <div key={n} style={{ padding: '14px 0 8px', borderTop: i ? '1px solid var(--line)' : undefined }}>
                      {top ? <Comment comment={top} onName={top.mine ? undefined : befriend(top.author, top.n)}>{tools(top)}</Comment> : <div style={muted}>{t('这条回复已经删除')}</div>}
                      {inner.length ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, margin: '8px 0 6px 12px', paddingLeft: 12, borderLeft: '2px solid var(--line)' }}>
                          {(all ? inner : inner.slice(0, INNER_SHOWN)).map((c) => <Comment key={c.n} comment={c} small onName={c.mine ? undefined : befriend(c.author, c.n)}>{tools(c)}</Comment>)}
                          {all ? null : <button onClick={() => setOpened((o) => [...o, n])} style={{ ...small, color: 'var(--ink)', alignSelf: 'flex-start' }}>{t('展开另外 {n} 条回复', { n: inner.length - INNER_SHOWN })}</button>}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            ) : null}
          </>)}
        </div>
      </div>
      {post ? (
        <div style={{ flexShrink: 0, borderTop: '1px solid var(--line)', background: 'var(--paper)', padding: `8px ${pad}px` }}>
          {re ? (
            <div style={{ ...column, display: 'flex', alignItems: 'center', gap: 6, padding: '0 0 6px 14px' }}>
              <span style={{ ...rounded(13, 700), ...oneLine, color: 'var(--muted)', flex: 1, minWidth: 0 }}>{t('回复 {name}：{text}', { name: re.author.name, text: re.text })}</span>
              <button aria-label={t('取消')} onClick={() => setRe(null)} style={{ width: 34, height: 28, color: 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><SFIcon name="xmark" size={14} weight="bold" /></button>
            </div>
          ) : null}
          <div style={{ ...column, display: 'flex', alignItems: 'flex-end', gap: 8 }}>
            <PlainTextArea ref={input} value={text} onChange={setText} maxLength={MAX_COMMENT} placeholder={user ? t('写回复') : t('登录后才能回复')} style={{ ...rounded(16, 600), flex: 1, minWidth: 0, minHeight: 22, maxHeight: 120, overflowY: 'auto', lineHeight: '22px', padding: '10px 14px', borderRadius: 18, background: 'var(--panel2)' }} />
            <AccentButton disabled={busy || (!!user && !text.trim())} onClick={() => { void send() }} style={{ height: 42 }}>{user ? t('发送') : t('登录')}</AccentButton>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** 楼里的回复多了先只列几条 */
const INNER_SHOWN = 3
/** 按楼分：最外面一条和收在它下面的。外面那条删了的，里面的还在，top 就空着 */
function floors(thread: PostComment[]) {
  const map = new Map<number, { n: number; top?: PostComment; inner: PostComment[] }>()
  const floor = (n: number) => { let f = map.get(n); if (!f) map.set(n, f = { n, inner: [] }); return f }
  for (const c of thread) { if (c.root) floor(c.root).inner.push(c); else floor(c.n).top = c }
  return [...map.values()].sort((a, b) => a.n - b.n)
}

function Comment({ comment: c, small = false, onName, children }: { comment: PostComment; small?: boolean; onName?: (e: React.MouseEvent<HTMLElement>) => void; children: React.ReactNode }) {
  return (
    <div id={`reply-${c.n}`} style={{ display: 'flex', flexDirection: 'column', gap: small ? 3 : 6 }}>
      <Byline author={c.author} at={c.at} size={small ? 22 : 26} onName={onName}>{c.hidden ? <GreyTag red text={c.mine ? t('已隐藏，仅自己可见') : t('已隐藏')} /> : null}{c.op ? <span style={{ ...rounded(12, 800), padding: '2px 7px', borderRadius: 7, background: 'var(--panel2)', color: 'var(--muted)' }}>{t('楼主')}</span> : null}</Byline>
      <div className="selectable-text" style={{ ...rounded(small ? 15 : 15.5, 500), lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {c.to ? <span style={{ color: 'var(--muted)', fontWeight: 700 }}>{t('回复 {name}：', { name: c.to })}</span> : null}{c.text}
      </div>
      <div style={{ display: 'flex', gap: 16 }}>{children}</div>
    </div>
  )
}
