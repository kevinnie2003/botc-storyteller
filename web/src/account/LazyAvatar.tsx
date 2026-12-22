// 房间里（玩家列表、三叉戟联机面板、私信列表）和进房间页好友那里显示的头像（没挑的是名字第一个字）：头像的图用到时才下载，下载好之前留一块同样大的空位，免得名字跳来跳去
import { lazyPart } from '../ui/lazyPart'

export const LazyAvatar = lazyPart<{ avatar?: string; name: string; size: number }>(() => import('./avatars').then((m) => m.Avatar), {
  // 没下载下来就一直留着空位：不能因为一个头像刷新页面、换成出错页
  silent: true,
  fallback: ({ size }) => <span style={{ width: size, height: size, flexShrink: 0 }} />,
})
