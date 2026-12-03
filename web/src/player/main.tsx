// 玩家联机页的入口：英文界面先下载英文字典，再加载界面（boot.tsx）
import '../index.css'
import { loadDictionary } from '../i18n'

void loadDictionary().catch(() => {}).then(() => import('./boot'))
