// 主网站的首页（2026-12-19 照用户给的示意图做的）：最上面一块夜空，玩家进房间在上、说书人开局在下，各一块，一样显眼；
// 下面剧本库、社区，电脑上右边一列是战绩和更多工具
import { lazy, Suspense, useEffect, useState } from 'react'
import { AI_ON } from '../ai/enabled'
import { useFriendRooms } from '../account/friendRooms'
import { LazyAvatar } from '../account/LazyAvatar'
import { accountAvailable, useAccount } from '../net/account'
import { cachedShelf, refreshShelf, shelfCovers } from '../net/library'
import { phaseText } from '../game/phase'
import { relayURL } from '../net/relay'
import { myRoom } from '../net/roomState'
import { LibraryCover } from '../screens/LibraryCover'
import { APP_ICON, HOME, MAKER, ONLINE } from '../site'
import { openRules, startPlayerTutorial, startTutorial } from '../tutorial/ask'
import { AccentButton } from '../ui/HomeKit'
import { rounded } from '../ui/kit'
import { LoadState } from '../ui/LoadState'
import { SFIcon } from '../ui/SFIcon'
import { isEnglish, t } from '../i18n'
import { CommunityPreview } from './CommunityPreview'
import { joinOnline, openGame, resumeGame } from './launch'
import { CodeBoxes, NightButton, NightCard, NightLabel, NightRow, NightSky, nightFaint, SiteName, TITLE } from './NightBanner'

// 徽章图标很大，画好首页再下载
const StatsSummary = lazy(() => import('../account/StatsView').then((m) => ({ default: m.StatsSummary })))

const readOpen = () => ({ room: myRoom(), game: openGame() })

export function HomeTab({ narrow, right, onStart, onImage, onRecords, onLibrary, onCommunity, onMe }: { narrow: boolean; right: React.ReactNode; onStart: () => void; onImage: () => void; onRecords: () => void; onLibrary: (openId?: string, search?: boolean) => void; onCommunity: (post?: string) => void; onMe: () => void }) {
  return (
    <div className="scroll-hidden" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: narrow ? '10px 12px 22px' : '24px 28px 28px' }}>
      <div style={{ maxWidth: narrow ? 560 : 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: narrow ? 14 : 20 }}>
        {narrow ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '0 6px', flexShrink: 0 }}>
            <img src={APP_ICON} alt="" width={36} height={36} draggable={false} style={{ display: 'block', flexShrink: 0, borderRadius: 8 }} />
            <SiteName size={20} />
            {right}
          </div>
        ) : null}
        <Banner narrow={narrow} onStart={onStart} />
        <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'minmax(0, 2.1fr) minmax(0, 1fr)', gap: narrow ? 14 : 20 }}>
          <Scripts narrow={narrow} onLibrary={onLibrary} />
          {narrow ? null : <Panel><Mine onMe={onMe} /></Panel>}
          <Panel>
            <PanelTitle title={t('社区')} detail={t('全部')} onClick={() => onCommunity()} />
            <CommunityPreview onOpen={onCommunity} />
          </Panel>
          {narrow ? null : <Tools onImage={onImage} onRecords={onRecords} />}
        </div>
        <Footer />
      </div>
    </div>
  )
}

function Banner({ narrow, onStart }: { narrow: boolean; onStart: () => void }) {
  // 从玩家页、魔典返回时页面可能是浏览器留着的，再看一遍
  const [{ room, game }, setOpen] = useState(readOpen)
  const friends = useFriendRooms()
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') setOpen(readOpen()) }
    window.addEventListener('pageshow', again)
    document.addEventListener('visibilitychange', again)
    return () => { window.removeEventListener('pageshow', again); document.removeEventListener('visibilitychange', again) }
  }, [])
  const gameName = game ? game.name || t('无名剧本') : ''
  const gameSub = game ? [t('没带完的局'), phaseText(game.phase), game.seats ? t('{n} 人', { n: game.seats }) : ''].filter(Boolean).join(' · ') : ''

  const title = (
    <h1 style={{ fontFamily: TITLE, fontWeight: 900, margin: 0, whiteSpace: 'nowrap', textShadow: '0 2px 18px rgba(5,8,20,.5)', ...(narrow
      ? { fontSize: isEnglish ? 'min(7.2vw, 34px)' : 'min(8.4vw, 40px)', lineHeight: 1.2, letterSpacing: isEnglish ? 0 : '.03em' }
      : { fontSize: isEnglish ? 'min(4vw, 48px)' : 'min(5vw, 62px)', lineHeight: 1.14, letterSpacing: isEnglish ? 0 : '.03em' }) }}>
      {t('天黑请闭眼，')}<br />{t('说书人请睁眼。')}
    </h1>
  )
  const roomRow = room && !room.old ? (
    <NightRow title={t('房间 {code}', { code: room.code })} sub={room.ended ? t('这局结束了') : t('你还在房间里')} button={room.ended ? t('看结算') : t('回到房间')} onClick={() => { location.href = ONLINE }} />
  ) : null
  const friendRows = friends.length ? (
    <div>
      <NightLabel>{t('好友在的房间')}</NightLabel>
      {friends.slice(0, 3).map((r) => (
        <NightRow
          key={r.code} title={r.names} sub={t('在 {code}', { code: r.code })} button={t('进入')} onClick={() => joinOnline(r.code)}
          left={<LazyAvatar avatar={r.people[0].avatar} name={r.people[0].name} size={32} />}
        />
      ))}
    </div>
  ) : null
  const noRelay = relayURL() ? null : <div style={{ ...rounded(14, 700), color: '#ffb4a8' }}>{t('联机服务未配置，暂时无法使用')}</div>

  const storyteller = (
    <NightCard
      narrow={narrow} title={t('我是说书人')} sub={t('选一份剧本，配好角色就开局')}
      right={<NightButton small ghost onClick={startTutorial}>{t('新手教程')}</NightButton>}
    >
      {game ? <NightRow title={gameName} sub={gameSub} button={t('继续带局')} onClick={resumeGame} /> : null}
      <NightButton onClick={onStart}>{t('开始说书')}</NightButton>
    </NightCard>
  )
  const player = (
    <NightCard narrow={narrow} title={t('我是玩家')} sub={t('房间号问说书人要')} right={<NightButton small ghost onClick={startPlayerTutorial}>{t('新手教程')}</NightButton>}>
      {roomRow}
      {noRelay}
      <CodeBoxes button={t('进房间')} onJoin={joinOnline} />
      {friendRows}
    </NightCard>
  )

  if (narrow) return (
    <NightSky moon={isEnglish ? { width: 46, height: 46, right: 20, top: 16 } : { width: 62, height: 62, right: 22, top: 22 }} skyline={80} stars="112px" style={{ borderRadius: 28, padding: '28px 14px 72px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 9, padding: '0 6px 8px' }}>
        {title}
        <div style={{ ...rounded(14, 500), color: nightFaint, lineHeight: 1.45 }}>{t('说书人一部手机带局，玩家用手机收信息')}</div>
      </div>
      {player}
      {storyteller}
    </NightSky>
  )
  return (
    <NightSky moon={{ width: 96, height: 96, left: '52%', top: 50 }} skyline={190} stars="72%" style={{ borderRadius: 30, minHeight: 470, padding: '40px 40px 40px 56px', display: 'flex', gap: 40, justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0, flex: '0 1 560px', paddingTop: 22 }}>
        {title}
        <div style={{ ...rounded(17, 500), color: 'rgba(255,255,255,.76)', lineHeight: 1.6, maxWidth: 460, textWrap: 'balance' }}>{t('线下玩血染钟楼的一整套工具：说书人一部手机带完一局，玩家用手机收夜晚信息，战绩、成就、好友都自动记下。')}</div>
      </div>
      <div style={{ width: 390, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>{player}{storyteller}</div>
    </NightSky>
  )
}

const Panel = ({ children }: { children: React.ReactNode }) => (
  <div style={{ background: 'var(--paper)', borderRadius: 22, padding: 20, minWidth: 0, display: 'flex', flexDirection: 'column' }}>{children}</div>
)

function PanelTitle({ title, detail, onClick }: { title: string; detail: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', color: 'var(--ink)', textAlign: 'left', marginBottom: 14 }}>
      <span style={rounded(19, 900)}>{title}</span>
      <span style={{ ...rounded(13.5, 600), color: 'var(--muted)', marginLeft: 'auto', whiteSpace: 'nowrap' }}>{detail}</span>
      <SFIcon name="chevron.right" size={13} weight="bold" color="var(--muted)" style={{ marginLeft: -4 }} />
    </button>
  )
}

/** 剧本库的几份封面，往左滑：最近用过、收藏、最热，点开进剧本库看这一份 */
function Scripts({ narrow, onLibrary }: { narrow: boolean; onLibrary: (openId?: string, search?: boolean) => void }) {
  const [shelf, setShelf] = useState(cachedShelf)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  useEffect(() => { void refreshShelf().then((c) => { setShelf(c); setFailed(!c) }) }, [tries])
  const covers = shelfCovers(shelf, 9)
  const label = { recent: t('最近用过'), star: t('收藏'), hot: t('最热'), top: t('官方剧本') }
  const size = narrow ? 100 : 132
  return (
    <Panel>
      <PanelTitle title={t('剧本库')} detail={shelf ? t('全部 {n} 份', { n: shelf.count.toLocaleString() }) : t('全部')} onClick={() => onLibrary()} />
      {narrow ? null : (
        <button onClick={() => onLibrary('', true)} style={{ ...rounded(15, 600), display: 'flex', alignItems: 'center', gap: 9, height: 44, padding: '0 14px', borderRadius: 13, background: 'var(--panel2)', color: 'var(--muted)', marginBottom: 16 }}>
          <SFIcon name="magnifyingglass" size={17} />{t('搜剧本名、作者、角色')}
        </button>
      )}
      {failed && !shelf ? <LoadState compact error={t('剧本库读不出来，检查一下网络')} onRetry={() => { setFailed(false); setTries((n) => n + 1) }} />
        : shelf && !covers.length ? null : (
        <div className="scroll-hidden" style={{ display: 'flex', gap: narrow ? 12 : 16, overflowX: 'auto', margin: '0 -20px', padding: '0 20px' }}>
          {covers.length ? covers.map(({ entry, label: l }) => (
            <button key={entry.id} onClick={() => onLibrary(entry.id)} style={{ width: size, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 9, textAlign: 'left', color: 'var(--ink)' }}>
              <LibraryCover compact entry={entry} style={{ width: size, height: size, borderRadius: narrow ? 18 : 22, overflow: 'hidden' }} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, width: '100%' }}>
                <span style={{ ...rounded(14.5, 800), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.name}</span>
                <span style={{ ...rounded(12.5, 600), color: 'var(--muted)' }}>{label[l]}</span>
              </span>
            </button>
          )) : Array.from({ length: 6 }, (_, i) => <div key={i} style={{ width: size, height: size, flexShrink: 0, borderRadius: narrow ? 18 : 22, background: 'var(--panel2)', marginBottom: 46 }} />)}
        </div>
      )}
    </Panel>
  )
}

/** 战绩摘要；没登录时说登录有什么用 */
function Mine({ onMe }: { onMe: () => void }) {
  const user = useAccount((s) => s.user)
  if (user) return <Suspense fallback={<div style={rounded(19, 900)}>{t('我的战绩')}</div>}><StatsSummary inCard onOpen={onMe} onAchievements={onMe} /></Suspense>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
      <span style={rounded(19, 900)}>{t('我的战绩')}</span>
      <span style={{ ...rounded(14.5, 600), color: 'var(--muted)', lineHeight: 1.6 }}>{t('登录后自动记下每局的角色和输赢，攒成就，和一起玩的人互加好友。说书人的存档也会同步。')}</span>
      {accountAvailable() ? <AccentButton onClick={onMe} style={{ marginTop: 'auto' }}>{t('登录')}</AccentButton> : null}
    </div>
  )
}

function Tools({ onImage, onRecords }: { onImage: () => void; onRecords: () => void }) {
  const tools = [
    { go: () => { location.href = MAKER }, icon: 'pencil', title: t('剧本工坊'), sub: t('做剧本、出图') },
    ...(AI_ON ? [{ go: onImage, icon: 'photo', title: t('图片生成剧本'), sub: t('拍一张剧本图') }] : []),
    { go: onRecords, icon: 'list.bullet.clipboard', title: t('说书记录'), sub: t('继续、复盘') },
    { go: openRules, icon: 'questionmark.circle', title: t('新手规则'), sub: t('第一次玩看这里') },
    { go: startTutorial, icon: 'play.fill', title: t('说书人教程'), sub: t('学会带一局') },
  ]
  return (
    <Panel>
      <span style={{ ...rounded(19, 900), marginBottom: 14 }}>{t('更多工具')}</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 9, flex: 1 }}>
        {tools.map((x) => (
          <button key={x.title} onClick={x.go} style={{ flex: 1, minHeight: 58, display: 'flex', alignItems: 'center', gap: 13, padding: '0 13px', borderRadius: 16, background: 'var(--mainbg)', color: 'var(--ink)', textAlign: 'left' }}>
            <span style={{ width: 36, height: 36, borderRadius: 11, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', background: 'linear-gradient(180deg, #0a0e20, #24406f)' }}><SFIcon name={x.icon} size={19} /></span>
            <span style={{ minWidth: 0, display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 9 }}>
              <span style={rounded(15.5, 800)}>{x.title}</span>
              <span style={{ ...rounded(13, 600), color: 'var(--muted)' }}>{x.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </Panel>
  )
}

function Footer() {
  const link: React.CSSProperties = { color: 'inherit' }
  return (
    <div style={{ ...rounded(12, 600), color: 'var(--muted)', lineHeight: 1.6, textAlign: 'center', paddingTop: 6, textWrap: 'balance' }}>
      {t('非官方的社区工具，与 Blood on the Clocktower 和 The Pandemonium Institute 没有关系。')}<br />
      <a href={`${HOME}privacy.html${isEnglish ? '#en' : ''}`} style={link}>{t('隐私政策')}</a> · <a href="https://github.com/kevinnie2003/botc-storyteller" target="_blank" rel="noreferrer" style={link}>GitHub</a>
    </div>
  )
}
