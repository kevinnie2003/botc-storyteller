// 玩家联机页的入口：没带房间号、也不在哪个房间里就去主网站（home/launch.ts）；英文界面先下载英文字典，再加载界面（boot.tsx）
import '../index.css'
import { loadDictionary } from '../i18n'
import { onlineTarget } from '../home/launch'

const to = onlineTarget(location.search)
if (to) location.replace(to)
else void loadDictionary().catch(() => {}).then(() => import('./boot'))
