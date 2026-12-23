// 三叉戟联机：玩家用的联机页面（online/index.html）的界面，player/main.tsx 先下载好英文字典再加载这里
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CrashScreen } from '../ui/CrashScreen'
import { PlayerApp } from './PlayerApp'
import { refreshAccount } from '../net/account'
import { cachePage } from '../offline'
import { startBackLayers } from '../ui/backLayer'
import { ONLINE } from '../site'

void refreshAccount()
cachePage(ONLINE)
startBackLayers()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashScreen><PlayerApp /></CrashScreen>
  </StrictMode>,
)
