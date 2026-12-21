// 剧本工坊（maker/index.html）的界面，main.tsx 先下载好英文字典再加载这里
import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { CrashScreen } from '../ui/CrashScreen'
import { useSettings, isDarkNow } from '../settings/store'
import { refreshAccount } from '../net/account'
import { startCloudSync } from '../game/cloudSync'
import { cachePage } from '../offline'
import { MAKER } from '../site'
import { AlertHost } from '../ui/Alert'
import { ToastHost } from '../ui/Toasts'
import { UpdateBanner } from '../ui/UpdateBanner'
import { t } from '../i18n'
import { MakerView } from './MakerView'

document.title = t('剧本工坊·血染钟楼')
// 在这一页登录的也把本机的存档传到账号上（和魔典一样）
void refreshAccount()
startCloudSync()
cachePage(MAKER)

function MakerApp() {
  const appearance = useSettings((s) => s.appearance)
  const gameIsNight = useSettings((s) => s.gameIsNight)
  const dark = isDarkNow({ appearance, gameIsNight })
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light' }, [dark])
  return (
    <>
      <MakerView />
      <AlertHost />
      <ToastHost />
      <UpdateBanner />
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashScreen><MakerApp /></CrashScreen>
  </StrictMode>,
)
