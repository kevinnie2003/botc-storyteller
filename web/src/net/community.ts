// 社区（relay/src/community.ts）：帖子的格式在 game/community.ts
import { accountAPI } from './account'
import { HOME } from '../site'
import type { PostDetail, PostDraft, PostKind, PostSummary } from '../game/community'

export interface PostPage { list: PostSummary[]; more: boolean }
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
export const reportPost = (id: string, kind: string, n?: number) => accountAPI<{ ok: true }>(`${mine(id)}/report`, { body: { kind, ...(n === undefined ? {} : { n }) } })

/** 主网站社区的网址；post 是直接看哪个帖子 */
export const communityPath = (post = '') => `${HOME}community/${post ? `?post=${encodeURIComponent(post)}` : ''}`
/** 别的页面（剧本库、战绩、魔典的结算页）点“发到社区”去的网址：打开就是写帖子，剧本、对局已经选好；year 是年度总结，id 空着 */
export const composePath = (kind: 'script' | 'game' | 'hosted' | 'year', id = '') => `${HOME}community/?new=${kind}&id=${encodeURIComponent(id)}`
