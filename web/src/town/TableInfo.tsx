// 局势：剧本名和作者，这个人数应有几个镇民、外来者、爪牙、恶魔，场上实际发了几个，几人存活。
// 大屏右栏最上面那张卡片、手机的信息页都用它
import { useGame } from '../game/store'
import { teamCounts } from '../game/builtins'
import { rounded } from '../ui/kit'
import { teamInk, teamShortName } from '../game/teams'
import { t } from '../i18n'

const TEAMS = ['townsfolk', 'outsider', 'minion', 'demon', 'traveler'] as const
const muted: React.CSSProperties = { ...rounded(14, 600), color: 'var(--muted)', lineHeight: 1.2 }

/** “5民 1外 1爪 1恶”，有旅行者再加“2旅” */
function CountLine({ label, counts }: { label: string; counts: number[] }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', lineHeight: 1.2 }}>
      <span style={{ ...muted, flex: 1 }}>{label}</span>
      <span style={{ display: 'flex', gap: 6, whiteSpace: 'nowrap' }}>
        {TEAMS.map((team, i) => (i === 4 && !counts[4] ? null : (
          <span key={team}>
            <span style={{ ...rounded(15, 800), fontVariantNumeric: 'tabular-nums' }}>{counts[i] ?? 0}</span>
            <span style={{ ...rounded(15, 600), color: teamInk(team) }}>{teamShortName(team)}</span>
          </span>
        )))}
      </span>
    </div>
  )
}

export function TableInfo({ alive = false }: { /** 多一行几名玩家、几人存活（手机信息页） */ alive?: boolean }) {
  const playName = useGame((s) => s.playName)
  const author = useGame((s) => s.playAuthor)
  const playerCount = useGame((s) => s.playerCount)
  const aliveCount = useGame((s) => s.aliveCount)
  const seats = useGame((s) => s.playersAssignedCharacters)
  const enough = playerCount >= 5
  return (
    <>
      <div style={{ ...rounded(18, 800), lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>
        {playName}
        {author ? <span style={{ ...rounded(13, 600), color: 'var(--muted)', marginLeft: 8 }}>{author}</span> : null}
      </div>
      {!enough ? <div style={muted}>{t('至少要 5 名玩家，现在有 {n} 名', { n: playerCount })}</div> : null}
      {enough && playerCount <= 20 ? <CountLine label={t('应有')} counts={teamCounts[playerCount] ?? []} /> : null}
      {seats.length >= 5 ? <CountLine label={t('实有')} counts={TEAMS.map((team) => seats.filter((c) => c.team === team).length)} /> : null}
      {alive && enough ? (
        <div style={{ ...muted, display: 'flex', justifyContent: 'space-between' }}>
          <span>{t('玩家：{n}', { n: playerCount })}</span>
          <span>{t('存活：{n}', { n: aliveCount })}</span>
        </div>
      ) : null}
    </>
  )
}
