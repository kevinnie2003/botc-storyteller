// 房间里（玩家列表、说书人联机面板、私信列表）和进房间页好友那里显示的头像（没挑的是名字第一个字）：头像的图用到时才下载，下载好之前留一块同样大的空位，免得名字跳来跳去
import { lazy, Suspense } from 'react'

const Avatar = lazy(() => import('./avatars').then((m) => ({ default: m.Avatar })))

export function LazyAvatar({ avatar, name, size }: { avatar?: string; name: string; size: number }) {
  return (
    <Suspense fallback={<span style={{ width: size, height: size, flexShrink: 0 }} />}>
      <Avatar avatar={avatar} name={name} size={size} />
    </Suspense>
  )
}
