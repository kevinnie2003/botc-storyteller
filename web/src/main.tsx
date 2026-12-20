// 说书人页的入口：没有要开的剧本、没带完的局就去主网站（home/launch.ts）；英文界面先下载英文字典，再加载界面（boot.tsx），模块顶层的 t() 才是英文
import './index.css'
import { loadDictionary } from './i18n'
import { grimoireTarget } from './home/launch'

const to = grimoireTarget(location.search)
if (to) location.replace(to)
else void loadDictionary().catch(() => {}).then(() => import('./boot'))
