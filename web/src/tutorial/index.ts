// 新手教程入口：先选带局方式，再载入官方剧本《暗流涌动》，开一个演示小镇
import { useNav } from '../nav'
import { showAlert } from '../ui/Alert'

/** 两种都是大家坐在一起玩，区别在夜里怎么给玩家信息 */
export function startTutorial() {
  showAlert({
    title: '你想怎么带局？',
    message: '两种都是大家坐在一起玩，区别在夜里怎么给玩家信息。',
    sheet: true,
    buttons: [
      { label: '入夜后一一唤醒，举设备给玩家看', action: () => { void open('hold') } },
      { label: '玩家用手机接收信息，不用闭眼', action: () => { void open('phone') } },
      { label: '取消', role: 'cancel' },
    ],
  })
}

async function open(demoMode: 'hold' | 'phone') {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}demo-trouble-brewing.json`)
    const items = (await res.json()) as Record<string, unknown>[]
    useNav.setState({ playJSON: items, loadLast: false, demo: true, demoMode, viewNumber: 1 })
  } catch {
    showAlert({ title: '打不开新手教程', message: '读取演示剧本失败，请检查网络后再试。' })
  }
}
