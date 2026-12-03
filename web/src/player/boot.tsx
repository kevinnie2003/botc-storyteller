// 说书人联机：玩家用的联机页面（online/index.html）的界面，player/main.tsx 先下载好英文字典再加载这里
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PlayerApp } from './PlayerApp'
import { refreshAccount } from '../net/account'
import { cachePlayerPage } from './offline'

void refreshAccount()
cachePlayerPage()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PlayerApp />
  </StrictMode>,
)
