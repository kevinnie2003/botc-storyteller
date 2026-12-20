// 魔典：小镇。不在小镇里时是 LeaveTown（开新的一局，或者回主网站）
import { useEffect } from 'react'
import { useSettings, isDarkNow } from './settings/store'
import { AlertHost } from './ui/Alert'
import { ToastHost } from './ui/Toasts'
import { UpdateBanner } from './ui/UpdateBanner'
import { LeaveTown } from './screens/LeaveTown'
import { TownScreen } from './screens/TownScreen'
import { YearReviewHost } from './account/yearReviewOpen'

export { useNav, type AppNav } from './nav'
import { useNav } from './nav'

export default function App() {
  const viewNumber = useNav((s) => s.viewNumber)
  const appearance = useSettings((s) => s.appearance)
  const gameIsNight = useSettings((s) => s.gameIsNight)
  const dark = isDarkNow({ appearance, gameIsNight })
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  return (
    <>
      {viewNumber === 0 ? <LeaveTown /> : <TownScreen />}
      <YearReviewHost />
      <AlertHost />
      <ToastHost />
      <UpdateBanner />
    </>
  )
}
