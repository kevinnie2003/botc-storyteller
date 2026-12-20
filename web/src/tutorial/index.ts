// 新手教程入口：先选带局方式，再载入官方剧本《暗流涌动》（英文界面用英文官方剧本 Trouble Brewing），开一个演示小镇
import { useNav } from '../nav'
import { showAlert } from '../ui/Alert'
import { isEnglish, t } from '../i18n'
import { expandOfficialRoles } from '../game/officialRoles'
import { GRIMOIRE } from '../site'

/** 两种都是大家坐在一起玩，区别在夜里怎么给玩家信息 */
export function startTutorial() {
  showAlert({
    title: t('你想怎么带局？'),
    message: t('两种都是大家坐在一起玩，区别在夜里怎么给玩家信息。'),
    sheet: true,
    buttons: [
      { label: t('入夜后一一唤醒，举设备给玩家看'), action: () => { void open('hold') } },
      { label: t('玩家用手机接收信息，不用闭眼'), action: () => { void open('phone') } },
      { label: t('取消'), role: 'cancel' },
    ],
  })
}

async function open(demoMode: 'hold' | 'phone') {
  try {
    // 英文的演示剧本是官方格式，角色只写 id，和开始页读剧本一样从英文官方角色库补全
    const res = await fetch(`${GRIMOIRE}${isEnglish ? 'demo-trouble-brewing-en.json' : 'demo-trouble-brewing.json'}`)
    const items = expandOfficialRoles((await res.json()) as unknown[]).items
    useNav.setState({ playJSON: items, loadLast: false, demo: true, demoMode, viewNumber: 1 })
  } catch {
    showAlert({ title: t('打不开新手教程'), message: t('读取演示剧本失败，请检查网络后再试。') })
  }
}
