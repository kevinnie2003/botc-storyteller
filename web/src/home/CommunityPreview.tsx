// 首页上的社区：最新的几个帖子；一个都没有（或者取不到）就写社区能做什么
import { useEffect, useState } from 'react'
import type { PostSummary } from '../game/community'
import { fetchPosts } from '../net/community'
import { listTimeText } from '../online/gameTime'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'
import { clamp, KINDS, meetLeft, meetTime, tint } from './PostParts'

const ABOUT = [
  { kind: 'meet', title: t('约人开一局'), sub: t('写好时间、地点，看还差几个人') },
  { kind: 'game', title: t('分享对局和剧本'), sub: t('从战绩、剧本库里直接选') },
  { kind: 'talk', title: t('聊剧本、聊规则'), sub: t('角色怎么配，信息怎么给') },
] as const

export function CommunityAbout({ plain = false }: { plain?: boolean }) {
  return <>{ABOUT.map((p, i) => <Row key={p.kind} kind={p.kind} title={p.title} sub={p.sub} line={!plain || !!i} />)}</>
}

function Row({ kind, title, sub, line, onClick }: { kind: PostSummary['kind']; title: string; sub: string; line: boolean; onClick?: () => void }) {
  const k = KINDS[kind]
  const Box = onClick ? 'button' : 'div'
  return (
    <Box onClick={onClick} style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'center', gap: 13, padding: '13px 0', borderTop: line ? '1px solid var(--line)' : undefined, color: 'var(--ink)', textAlign: 'left' }}>
      <span style={{ width: 38, height: 38, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: k.color, background: tint(k.color) }}><SFIcon name={k.icon} size={19} /></span>
      <span style={{ minWidth: 0 }}>
        <span style={{ ...rounded(15.5, 800), ...clamp(1), overflowWrap: 'anywhere' }}>{title}</span>
        <span style={{ ...rounded(13, 600), ...clamp(1), marginTop: 3, color: 'var(--muted)', overflowWrap: 'anywhere' }}>{sub}</span>
      </span>
    </Box>
  )
}

export function CommunityPreview({ onOpen }: { onOpen: (id: string) => void }) {
  const [posts, setPosts] = useState<PostSummary[]>([])
  useEffect(() => { let alive = true; fetchPosts('').then((r) => { if (alive) setPosts(r.list.slice(0, 3)) }, () => {}); return () => { alive = false } }, [])
  const sub = (p: PostSummary) => (p.meet
    ? [meetTime(p.meet), p.meet.place, meetLeft(p)]
    : [p.author.name, listTimeText(p.at), p.comments ? t('{n} 条回复', { n: p.comments }) : '']).filter(Boolean).join(' · ')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
      {posts.length ? posts.map((p) => <Row key={p.id} kind={p.kind} title={p.title} sub={sub(p)} line onClick={() => onOpen(p.id)} />) : <CommunityAbout />}
    </div>
  )
}
