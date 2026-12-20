// 社区（relay/src/community.ts）：帖子的格式在 game/community.ts
import { accountAPI } from './account'
import { HOME } from '../site'
import type { ModAction, ModView, PostDetail, PostDraft, PostKind, PostSummary } from '../game/community'

/** admin：我是社区管理员（带着登录口令取的才有） */
export interface PostPage { list: PostSummary[]; more: boolean; admin?: true }
export type PostFilter = PostKind | 'mine' | ''

export function fetchPosts(filter: PostFilter, before = 0): Promise<PostPage> {
  if (filter === 'mine') return accountAPI<PostPage>('/me/community')
  const q = new URLSearchParams({ ...(filter ? { kind: filter } : {}), ...(before ? { before: String(before) } : {}) }).toString()
  return accountAPI<PostPage>(`/community${q ? `?${q}` : ''}`)
}
const mine = (id: string) => `/me/community/${encodeURIComponent(id)}`
export const fetchPost = (id: string) => accountAPI<PostDetail>(`/community/${encodeURIComponent(id)}`)
export const sendPost = (post: PostDraft) => accountAPI<{ id: string }>('/me/community', { body: post })
export const deletePost = (id: string) => accountAPI<{ ok: true }>(mine(id), { method: 'DELETE' })
export const sendComment = (id: string, text: string, re?: number) => accountAPI<{ n: number }>(`${mine(id)}/comments`, { body: { text, re } })
export const deleteComment = (id: string, n: number) => accountAPI<{ ok: true }>(`${mine(id)}/comments/${n}`, { method: 'DELETE' })
export const joinMeet = (id: string, on: boolean) => accountAPI<{ ok: true }>(`${mine(id)}/join`, { body: { on } })
/** 加发帖的人（n：写这条回复的人）为好友：sent 发了申请，friends 已经是好友，added 他也申请过我，直接加上了 */
export const askFriend = (id: string, n?: number) => accountAPI<{ state: 'sent' | 'friends' | 'added' }>(`${mine(id)}/friend`, { body: n === undefined ? {} : { n } })
/** 社区管理员的“待处理” */
export const fetchModView = () => accountAPI<ModView>('/me/community/admin')
/** 管理员处理：target 是帖子编号、“编号#第几条”，解封是封禁的 key；reason 会推送给被删的人 */
export const moderate = (action: ModAction, target: string, reason = '') => accountAPI<{ ok: true }>('/me/community/admin', { body: { action, target, reason } })
export const reportPost = (id: string, kind: string, n?: number) => accountAPI<{ ok: true }>(`${mine(id)}/report`, { body: { kind, ...(n === undefined ? {} : { n }) } })

/** 主网站社区的网址；post 是直接看哪个帖子 */
export const communityPath = (post = '') => `${HOME}community/${post ? `?post=${encodeURIComponent(post)}` : ''}`
/** 别的页面（剧本库、战绩、魔典的结算页）点“发到社区”去的网址：打开就是写帖子，剧本、对局已经选好；year 是年度总结，id 空着 */
export const composePath = (kind: 'script' | 'game' | 'hosted' | 'year', id = '') => `${HOME}community/?new=${kind}&id=${encodeURIComponent(id)}`
