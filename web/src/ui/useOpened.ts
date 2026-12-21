// 按需下载的页面：第一次打开时才挂上（才去下载那一块程序），之后一直挂着，关上时照样有动画
import { useState } from 'react'

export function useOpened(open: boolean): boolean {
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)
  return opened || open
}
