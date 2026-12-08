// 复盘：按天和夜排列的时间线（只读），以及 AI 复盘长图。对应 iPad 版 Settings/ReviewView.swift
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GameSaveData } from '../game/types'
import { deathKinds } from '../game/deaths'
import { archiveLoad, onArchiveEvent, recapLoad, recapPosterDelete, recapPosterLoad, recapPosterSave, recapSave } from '../game/persistence'
import { teamColor } from '../game/teams'
import { withTrueRoles } from '../game/rules'
import { useGame } from '../game/store'
import { Sheet } from '../ui/Sheet'
import { STChoice, STChoiceRow, STPageHeader, rounded } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { SFIcon } from '../ui/SFIcon'
import { CachedImage } from '../ui/CachedImage'
import { runAIJob, useAIJob } from './jobs'
import { contextFromSave } from './context'
import { recapSystem, recapUser, withHouseRules } from './prompts'
import { AIProgressLine, aiRequestJSON, downloadBlob } from './common'
import { shareFiles } from '../ui/shareFiles'
import { AISettingsView } from './AISettingsView'
import { AISettings } from './providers'
import { fetchIcons, iconIsCached, normalizeRecap, recapFrom, renderRecapPoster, type RecapData } from './RecapPoster'
import { EndedBadge, ReviewBuilder, ReviewTimeline } from './ReviewTimeline'
import { t } from '../i18n'

export { ReviewBuilder }

/**
 * 长图上座位下面画的昵称：联机局结束时存进存档的（endSummary.names）。
 * 刚结束时存档里可能还没写进去，这一局正开着就用现在的
 */
function seatNames(g: GameSaveData): string[] | undefined {
  const now = useGame.getState()
  const names = g.endSummary?.names ?? (now.gameID === g.gameID ? now.endSummary?.names : undefined)
  return names?.some((n) => n) ? names : undefined
}

interface ReviewProps {
  onClose: () => void
  gameID: string
  /** 刚结束游戏：先看 AI 复盘，没生成过、AI 也设置好了就自动生成 */
  autoGenerate?: boolean
  /** AI 复盘有了（生成好了，或者以前就有）：说书人联机拿去发给玩家 */
  onRecap?: (recap: RecapData) => void
  /** 结束游戏后的“结算”（玩家评选 MVP、全场表现、成就统计）：有的话放在第一页 */
  summary?: (game: GameSaveData) => React.ReactNode
}

export function ReviewView({ open, ...props }: ReviewProps & { open: boolean }) {
  return (
    <Sheet open={open} onClose={props.onClose}>
      {open ? <ReviewBody key={props.gameID} {...props} /> : null}
    </Sheet>
  )
}

function ReviewBody({ onClose, gameID, autoGenerate = false, onRecap, summary }: ReviewProps) {
  const [loaded, setLoaded] = useState(false)
  const [game, setGame] = useState<GameSaveData | null>(null)
  const kinds = useMemo(() => deathKinds(game?.allLogs ?? []), [game])
  // 座位一行、时间线、长图上挂着“是酒鬼”的显示酒鬼（AI 生成复盘、结算还用原来的存档）
  const shown = useMemo(() => (game ? withTrueRoles(game) : null), [game])
  const [recap, setRecap] = useState<RecapData | null>(null)
  const [poster, setPoster] = useState<Blob | null>(null)
  const [posterURL, setPosterURL] = useState('')
  const [savedMessage, setSavedMessage] = useState('')
  // 生成在后台跑（ai/jobs.ts）：关掉复盘页也照样生成、存下来、发给玩家，再打开接着看进度
  const job = useAIJob<RecapData>('recap', gameID)
  const busy = !!job?.busy
  const startedAt = job?.startedAt ?? 0
  const progress = job?.progress ?? ''
  const errorText = job?.error ?? ''
  const [showSettings, setShowSettings] = useState(false)
  const compact = useCompact()
  /** 手机上时间线和 AI 复盘分两页 */
  const [tab, setTab] = useState<'summary' | 'timeline' | 'recap'>(summary ? 'summary' : autoGenerate ? 'recap' : 'timeline')
  /** 宽屏：左边是结算还是时间线（右边是 AI 复盘） */
  const [left, setLeft] = useState<'summary' | 'timeline'>(summary ? 'summary' : 'timeline')
  const onRecapRef = useRef(onRecap)
  onRecapRef.current = onRecap
  /** 画图是异步的，只认最后一次 */
  const renderToken = useRef(0)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    if (!poster) { setPosterURL(''); return }
    const url = URL.createObjectURL(poster)
    setPosterURL(url)
    return () => URL.revokeObjectURL(url)
  }, [poster])

  /** 先用已经下载好的图标马上画出来，再花几秒补下载缺的图标，补到了就重画。画好的图存起来 */
  const renderPoster = async (g: GameSaveData | null, r: RecapData | null) => {
    const token = ++renderToken.current
    if (!g || !r) { setPoster(null); return }
    g = withTrueRoles(g)
    const urls = [...new Set(g.playersAssignedCharacters.map((c) => c.imageURL).filter((u) => u !== ''))]
    const missing = urls.filter((u) => !iconIsCached(u))
    const first = await renderRecapPoster(g, r, seatNames(g))
    if (token !== renderToken.current || !alive.current) return
    setPoster(first)
    if (missing.length === 0) {
      if (first) void recapPosterSave(gameID, first)
      return
    }
    // 有的图标站很慢、连不上或者不允许跨域，最多等 8 秒
    await fetchIcons(missing, 8000)
    if (token !== renderToken.current) return
    const image = await renderRecapPoster(g, r, seatNames(g))
    if (token !== renderToken.current) return
    if (alive.current) setPoster(image)
    // 图标都齐了才存，缺图标的下次打开再补画（文字内容来自存好的复盘，不会变）
    if (image && missing.every(iconIsCached)) void recapPosterSave(gameID, image)
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const g = await archiveLoad(gameID).catch(() => null)
      const r = normalizeRecap(await recapLoad<unknown>(gameID).catch(() => null))
      if (cancelled) return
      setGame(g)
      setRecap(r)
      setLoaded(true)
      if (autoGenerate && g) {
        // 以前生成过就直接发给玩家；没有的话 AI 设置好了就自动生成
        if (r) onRecapRef.current?.(r)
        else if (AISettings.config.apiKey !== '' && AISettings.config.model !== '') void generate(g)
      }
      const saved = r ? await recapPosterLoad(gameID).catch(() => null) : null
      if (cancelled) return
      if (r && saved) setPoster(saved)
      else void renderPoster(g, r)
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameID])

  // 玩家代替说书人生成的 AI 复盘到了（说书人没设 AI，net/host.ts 的 keepPlayerRecap 存下来）：复盘页开着也换上
  const latest = useRef({ game, recap, busy })
  latest.current = { game, recap, busy }
  useEffect(() => onArchiveEvent((e) => {
    if (e.kind !== 'recap' || e.id !== gameID) return
    const { recap: had, busy: generating } = latest.current
    if (had || generating) return
    void recapLoad<unknown>(gameID).then((raw) => {
      const r = normalizeRecap(raw ?? null)
      if (!r || !alive.current || latest.current.recap) return
      setRecap(r)
      void renderPoster(latest.current.game, r)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [gameID])

  const generate = async (g: GameSaveData | null = game) => {
    if (!g) return
    const ctx = contextFromSave(g)
    setSavedMessage('')
    await runAIJob('recap', gameID, { title: t('AI 复盘') }, async (io) => {
      const object = await aiRequestJSON(withHouseRules(recapSystem), recapUser(ctx), t('正在写复盘…'), io.progress)
      // 生成时说书人关掉了复盘页也照样存下来、发给玩家
      const result = recapFrom(object)
      // 说书人结束游戏时选了胜利方，就以说书人的为准
      if (g.winner === 'good' || g.winner === 'evil') result.winner = g.winner === 'evil' ? '邪恶' : '善良' // i18n-ignore 存下的数据值，提示词也要求这么填
      await recapSave(gameID, result)
      await recapPosterDelete(gameID)
      onRecapRef.current?.(result)
      return result
    })
  }
  // 生成好了（可能是关掉复盘页前开始的）：换上、画图
  const shownResult = useRef<RecapData | null>(null)
  useEffect(() => {
    const r = job?.result
    if (!r || !game || shownResult.current === r) return
    shownResult.current = r
    setRecap(r)
    void renderPoster(game, r)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.result, game])

  const fileName = () => t('{name}-复盘.png', { name: game?.playName || t('复盘') })

  /** 保存图片：能调系统分享的设备（iPad、手机）弹出分享，里面有“存储图像”；电脑上直接下载 */
  const savePoster = async () => {
    if (!poster) return
    const file = new File([poster], fileName(), { type: 'image/png' })
    const touch = navigator.maxTouchPoints > 1
    if (touch && navigator.canShare?.({ files: [file] })) {
      const r = await shareFiles([file])
      if (r === 'shared') setSavedMessage(t('已保存到相册'))
      else if (r === 'blocked') setSavedMessage(t('系统分享没有反应，可以长按图片存到相册'))
      return
    }
    downloadBlob(poster, fileName())
    setSavedMessage(t('已保存图片'))
  }

  const sharePoster = async () => {
    if (!poster) return
    const file = new File([poster], fileName(), { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      if (await shareFiles([file], t('复盘')) === 'blocked') setSavedMessage(t('系统分享没有反应，可以长按图片存到相册'))
      return
    }
    // 不能分享文件的浏览器：复制到剪贴板，再不行就下载
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': poster })])
      setSavedMessage(t('已复制图片，可以粘贴发送'))
    } catch {
      downloadBlob(poster, fileName())
      setSavedMessage(t('已保存图片'))
    }
  }

  if (compact) {
    const dim = (pct: number) => `color-mix(in srgb, var(--ink) ${pct}%, transparent)`
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 16px 0', flex: 1, minHeight: 0, background: 'var(--mainbg)', color: 'var(--ink)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1, flex: 1, minWidth: 0 }}>
            <div style={{ ...rounded(22, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {game && game.playName !== '' ? game.playName : t('复盘')}
            </div>
            {game ? (
              <div style={{ ...rounded(13), color: dim(60) }}>{t('{players} 人，还剩 {alive} 人活着', { players: game.playersAssignedCharacters.length, alive: game.aliveCount })}</div>
            ) : null}
            {game ? <EndedBadge winner={game.winner} size={13} /> : null}
          </div>
          <button
            onClick={() => setShowSettings(true)}
            aria-label={t('AI 设置')}
            style={{
              width: 38, height: 38, borderRadius: '50%', border: '2.5px solid var(--ink)', color: 'var(--ink)', flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <SFIcon name="gearshape" size={20} weight="bold" />
          </button>
          <button
            onClick={onClose}
            style={{ ...rounded(16, 900), color: 'var(--paper)', background: 'var(--ink)', padding: '0 18px', height: 38, borderRadius: 999, flexShrink: 0 }}
          >{t('完成')}</button>
        </div>

        {game ? (
          <>
            <STChoiceRow<'summary' | 'timeline' | 'recap'>
              options={[...(summary ? [['summary', t('结算')] as ['summary', string]] : []), ['timeline', t('时间线')], ['recap', t('AI 复盘')]]}
              value={tab}
              onChange={setTab}
            />
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 16 }}>
              {tab === 'summary' && summary ? summary(game) : tab === 'timeline' ? (
                <ReviewTimeline game={shown ?? game} names={seatNames(shown ?? game)} />
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <STChoice selected={recap === null} onClick={() => { void generate() }} disabled={busy} style={{ opacity: busy ? 0.4 : 1 }}>
                      <span style={rounded(16, 700)}>{recap === null ? t('生成复盘图') : t('重新生成')}</span>
                    </STChoice>
                    {posterURL !== '' ? (
                      <>
                        <STChoice selected onClick={savePoster}>
                          <span style={rounded(16, 700)}>{t('保存到相册')}</span>
                        </STChoice>
                        <button
                          onClick={sharePoster}
                          style={{ ...rounded(16, 700), color: 'var(--ink)', padding: '0 16px', minHeight: 40, borderRadius: 14, border: '2.5px solid var(--ink)' }}
                        >{t('分享')}</button>
                      </>
                    ) : null}
                  </div>
                  {savedMessage !== '' ? <div style={{ ...rounded(14, 600), color: 'var(--ai-green)' }}>{savedMessage}</div> : null}
                  {busy ? <AIProgressLine since={startedAt} text={progress} /> : null}
                  {errorText !== '' ? <div className="ai-select-text" style={{ ...rounded(15), color: 'var(--ai-red)' }}>{errorText}</div> : null}
                  {posterURL !== '' ? (
                    // 长图按屏幕宽度缩放，跟着整页往下滑
                    <img
                      src={posterURL}
                      alt={t('复盘长图')}
                      style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 12, border: '2px solid var(--ink)', flexShrink: 0 }}
                    />
                  ) : !busy && recap === null ? (
                    <div style={{ ...rounded(15), color: dim(45) }}>
                      {t('让 AI 根据这一局的记录生成一张复盘长图，可以保存或发给玩家。')}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </>
        ) : loaded ? (
          <div style={{ ...rounded(17), flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{t('读取存档失败')}</div>
        ) : <div style={{ flex: 1 }} />}
        <AISettingsView open={showSettings} onClose={() => setShowSettings(false)} />
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 26, flex: 1, minHeight: 0, background: 'var(--mainbg)', color: 'var(--ink)' }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
          <div style={rounded(30, 900)}>{game && game.playName !== '' ? game.playName : t('复盘')}</div>
          {game ? (
            <div style={{ ...rounded(16), color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }}>
              {t('{players} 人，还剩 {alive} 人活着', { players: game.playersAssignedCharacters.length, alive: game.aliveCount })}
            </div>
          ) : null}
          {game ? <EndedBadge winner={game.winner} size={15} /> : null}
        </div>
        <div style={{ flex: 1 }} />
        <button onClick={() => setShowSettings(true)} style={{ marginRight: 10, color: 'var(--ink)' }} aria-label={t('AI 设置')}>
          <SFIcon name="gearshape" size={24} weight="bold" />
        </button>
        <div style={{ flexShrink: 0 }}><STPageHeader title="" onClose={onClose} /></div>
      </div>

      {game ? (
        <div style={{ display: 'flex', gap: 18, flex: 1, minHeight: 0, alignItems: 'stretch' }}>
          <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {summary ? <STChoiceRow<'summary' | 'timeline'> options={[['summary', t('结算')], ['timeline', t('时间线')]]} value={left} onChange={setLeft} /> : null}
          {left === 'summary' && summary ? (
            <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 4 }}>
              {summary(game)}
            </div>
          ) : (
          /* 时间线 */
          <div style={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: 'auto', background: 'var(--paper)', borderRadius: 18, border: '3px solid var(--ink)' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18, padding: 18, alignItems: 'flex-start' }}>
              {ReviewBuilder.segments(game.allLogs).map((segment) => (
                <div key={segment.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start', width: '100%' }}>
                  <div style={{
                    ...rounded(19, 900), display: 'flex', alignItems: 'center', gap: 8,
                    color: segment.isNight ? 'var(--paper)' : 'var(--ink)', background: segment.isNight ? 'var(--ink)' : 'var(--paper)',
                    padding: '5px 12px', borderRadius: 999, border: '2px solid var(--ink)',
                  }}>
                    <SFIcon name={segment.isNight ? 'moon.fill' : segment.isStart ? 'flag.fill' : 'sun.max.fill'} size={19} weight="black" />
                    <span>{segment.title}</span>
                  </div>
                  {segment.entries.length === 0 ? (
                    <div style={{ ...rounded(15), color: 'color-mix(in srgb, var(--ink) 40%, transparent)', paddingLeft: 12 }}>{t('没有记录')}</div>
                  ) : null}
                  {segment.entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="ai-select-text"
                      style={{
                        ...rounded(16, ReviewBuilder.isBold(entry) ? 700 : 400), color: ReviewBuilder.color(entry),
                        paddingLeft: 12, width: '100%', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                      }}
                    >{ReviewBuilder.text(entry, kinds)}</div>
                  ))}
                </div>
              ))}
            </div>
          </div>
          )}
          </div>

          {/* 座位和 AI 复盘 */}
          <div style={{ width: 430, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 14, minHeight: 0 }}>
            <div className="scroll-hidden" style={{ overflowX: 'auto', background: 'var(--paper)', borderRadius: 14, border: '2.5px solid var(--ink)', flexShrink: 0 }}>
              <div style={{ display: 'flex', gap: 6, padding: 10, width: 'max-content' }}>
                {(shown ?? game).playersAssignedCharacters.map((c, i) => {
                  const isAlive = i < game.playersIsAlive.length ? game.playersIsAlive[i] : true
                  return (
                    <div key={i} style={{ width: 54, position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                      <CachedImage url={c.imageURL} size={38} style={{ opacity: isAlive ? 1 : 0.4 }} />
                      <div style={rounded(13, 900)}>{i + 1}</div>
                      <div style={{
                        ...rounded(12, 600), color: teamColor(c.team), maxWidth: '100%',
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      }}>{c.name}</div>
                      {!isAlive ? (
                        <div style={{ position: 'absolute', top: 0, right: 0, color: 'var(--demonInk)' }}>
                          <SFIcon name="xmark" size={13} weight="black" />
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={rounded(22, 900)}>{t('AI 复盘')}</div>
              <div style={{ flex: 1 }} />
              <STChoice selected={recap === null} onClick={() => { void generate() }} disabled={busy} style={{ opacity: busy ? 0.4 : 1 }}>
                <span style={rounded(16, 700)}>{recap === null ? t('生成复盘图') : t('重新生成')}</span>
              </STChoice>
            </div>
            {busy ? <AIProgressLine since={startedAt} text={progress} /> : null}
            {errorText !== '' ? <div className="ai-select-text" style={{ ...rounded(15), color: 'var(--ai-red)' }}>{errorText}</div> : null}
            {posterURL !== '' ? (
              <>
                <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                  <img
                    src={posterURL}
                    alt={t('复盘长图')}
                    style={{ width: '100%', display: 'block', borderRadius: 12, border: '2px solid var(--ink)' }}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <STChoice selected onClick={savePoster}>
                    <span style={rounded(16, 700)}>{t('保存到相册')}</span>
                  </STChoice>
                  <button
                    onClick={sharePoster}
                    style={{ ...rounded(16, 700), color: 'var(--ink)', padding: '10px 16px', borderRadius: 14, border: '2.5px solid var(--ink)' }}
                  >{t('分享')}</button>
                  {savedMessage !== '' ? <span style={{ ...rounded(15, 600), color: 'var(--ai-green)' }}>{savedMessage}</span> : null}
                </div>
              </>
            ) : !busy && recap === null ? (
              <>
                <div style={{ ...rounded(15), color: 'color-mix(in srgb, var(--ink) 45%, transparent)' }}>
                  {t('让 AI 根据这一局的记录生成一张复盘长图，可以保存或发给玩家。')}
                </div>
                <div style={{ flex: 1 }} />
              </>
            ) : <div style={{ flex: 1 }} />}
          </div>
        </div>
      ) : loaded ? (
        <div style={{ ...rounded(18), flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{t('读取存档失败')}</div>
      ) : <div style={{ flex: 1 }} />}
      <AISettingsView open={showSettings} onClose={() => setShowSettings(false)} />
    </div>
  )
}
