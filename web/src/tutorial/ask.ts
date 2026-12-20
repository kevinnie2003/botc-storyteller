// 主网站上的几个教程入口。单独一个文件，主网站不用下载教程和官方角色库
// - 说书人：先选带局方式，再打开魔典的演示小镇（tutorial/index.ts）
// - 玩家：新手规则（learn/，主网站的 /rules/），或者三叉戟联机的演示房间（net/playerDemo.ts，/online/?tutorial）
import { showAlert } from '../ui/Alert'
import { GRIMOIRE, ONLINE } from '../site'
import { t } from '../i18n'

/** 主网站收到这个事件就在这一页打开新手规则（HomeApp） */
export const OPEN_RULES = 'trident-open-rules'
export const openRules = () => window.dispatchEvent(new Event(OPEN_RULES))
export const openPlayerDemo = () => { location.href = `${ONLINE}?tutorial` }

const openHost = (mode: 'hold' | 'phone') => { location.href = `${GRIMOIRE}?tutorial=${mode}` }

/** 两种都是大家坐在一起玩，区别在夜里怎么给玩家信息 */
export function startTutorial() {
  showAlert({
    title: t('你想怎么带局？'),
    message: t('两种都是大家坐在一起玩，区别在夜里怎么给玩家信息。'),
    sheet: true,
    buttons: [
      { label: t('入夜后一一唤醒，举设备给玩家看'), action: () => openHost('hold') },
      { label: t('玩家用手机接收信息，不用闭眼'), action: () => openHost('phone') },
      { label: t('取消'), role: 'cancel' },
    ],
  })
}

/** 首页“我是玩家”那块的“新手教程” */
export function startPlayerTutorial() {
  showAlert({
    title: t('新手教程'),
    sheet: true,
    buttons: [
      { label: t('第一次玩：血染钟楼新手规则'), action: openRules },
      { label: t('会玩了：演示怎么用三叉戟联机'), action: openPlayerDemo },
      { label: t('取消'), role: 'cancel' },
    ],
  })
}

/** “我的”里的“新手教程”：玩家、说书人的都在这里 */
export function startAnyTutorial() {
  showAlert({
    title: t('新手教程'),
    sheet: true,
    buttons: [
      { label: t('血染钟楼新手规则'), action: openRules },
      { label: t('玩家：演示怎么用三叉戟联机'), action: openPlayerDemo },
      { label: t('说书人：学会带一局'), action: startTutorial },
      { label: t('取消'), role: 'cancel' },
    ],
  })
}
