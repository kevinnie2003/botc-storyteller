// 说书人页的界面（main.tsx 先下载好英文字典再加载这里）
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CrashScreen } from './ui/CrashScreen'
import App from './App'
import { refreshAccount } from './net/account'
import { startCloudSync } from './game/cloudSync'
import { setupPWA } from './pwa'
import { t } from './i18n'
// 玩家录的私聊取来转、公聊文字发给旁观的人（开着房间时才动）
import './online/talkSync'
// 群聊的文字存进这一局（只给说书人和 AI 复盘看）
import './online/groupKeep'

document.title = t('三叉戟魔典·血染钟楼')

// 登录了账号的话：确认登录还有效，存档开始和云端同步
void refreshAccount()
startCloudSync()
setupPWA()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashScreen><App /></CrashScreen>
  </StrictMode>,
)
