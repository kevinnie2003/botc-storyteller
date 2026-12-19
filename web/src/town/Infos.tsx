// 局势信息：剧本名、应有、实有、存活（大屏右栏最上面、手机的信息页）
import { useGame } from '../game/store'
import { teamCounts } from '../game/builtins'
import { rounded } from '../ui/kit'
import { teamShortName } from '../game/teams'
import { t } from '../i18n'

const label: React.CSSProperties = { ...rounded(14, 600), color: 'var(--muted)', lineHeight: 1.2 }
const n = (v: number | string) => <span style={{ ...rounded(15, 800), fontVariantNumeric: 'tabular-nums' }}>{v}</span>
const chip = (text: string, color: string) => <span style={{ ...rounded(15, 600), color }}>{text}</span>

function Counts({ c }: { c: number[] }) {
  return (
    <span style={{ whiteSpace: 'nowrap', lineHeight: 1.2 }}>
      {n(c[0])}{chip(` ${teamShortName('townsfolk')} `, 'var(--inkTownsfolk)')}
      {n(c[1])}{chip(` ${teamShortName('outsider')} `, 'var(--inkOutsider)')}
      {n(c[2])}{chip(` ${teamShortName('minion')} `, 'var(--inkMinion)')}
      {n(c[3])}{chip(` ${teamShortName('demon')}${c[4] > 0 ? ' ' : ''}`, 'var(--inkDemon)')}
      {c[4] > 0 ? n(c[4]) : null}{c[4] > 0 ? chip(` ${teamShortName('traveler')}`, 'var(--inkTraveler)') : null}
    </span>
  )
}

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', width: '100%', whiteSpace: 'pre' }

export function PlayInfo() {
  const playName = useGame((s) => s.playName)
  const playAuthor = useGame((s) => s.playAuthor)
  return (
    <div style={{ ...rounded(18, 800), lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>
      {playName}
      {playAuthor ? <span style={{ ...rounded(13, 600), color: 'var(--muted)' }}>{'  '}{playAuthor}</span> : null}
    </div>
  )
}

export function TeamInfo() {
  const playerCount = useGame((s) => s.playerCount)
  if (playerCount < 5) {
    return <div style={{ ...rounded(14, 600), color: 'var(--muted)', lineHeight: 1.2, width: '100%' }}>{t('人数太少，当前有{n}名玩家', { n: playerCount })}</div>
  }
  if (playerCount > 20) return <div />
  const c = teamCounts[playerCount] ?? [0, 0, 0, 0, 0]
  return (
    <div style={row}>
      <span style={label}>{t('应有： ')}</span>
      <div style={{ flex: 1 }} />
      <Counts c={c} />
    </div>
  )
}

export function TeamActualInfo() {
  const players = useGame((s) => s.playersAssignedCharacters)
  if (players.length < 5) return <div />
  const count = (team: string) => players.filter((p) => p.team === team).length
  return (
    <div style={row}>
      <span style={label}>{t('实有： ')}</span>
      <div style={{ flex: 1 }} />
      <Counts c={[count('townsfolk'), count('outsider'), count('minion'), count('demon'), count('traveler')]} />
    </div>
  )
}

export function SurvivorInfo() {
  const playerCount = useGame((s) => s.playerCount)
  const aliveCount = useGame((s) => s.aliveCount)
  if (playerCount < 5) return <div />
  return (
    <div style={{ ...row, ...rounded(14, 600), color: 'var(--muted)', lineHeight: 1.2 }}>
      <span>{t('玩家: {n}', { n: playerCount })}</span>
      <div style={{ flex: 1 }} />
      <span>{t('存活: {n}', { n: aliveCount })}</span>
    </div>
  )
}
