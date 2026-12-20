// 主网站上点“新手教程”：先选带局方式，再打开魔典的演示小镇（tutorial/index.ts）。单独一个文件，主网站不用下载教程和官方角色库
import { showAlert } from '../ui/Alert'
import { GRIMOIRE } from '../site'
import { t } from '../i18n'

/** 两种都是大家坐在一起玩，区别在夜里怎么给玩家信息 */
export function startTutorial() {
  const open = (mode: 'hold' | 'phone') => { location.href = `${GRIMOIRE}?tutorial=${mode}` }
  showAlert({
    title: t('你想怎么带局？'),
    message: t('两种都是大家坐在一起玩，区别在夜里怎么给玩家信息。'),
    sheet: true,
    buttons: [
      { label: t('入夜后一一唤醒，举设备给玩家看'), action: () => open('hold') },
      { label: t('玩家用手机接收信息，不用闭眼'), action: () => open('phone') },
      { label: t('取消'), role: 'cancel' },
    ],
  })
}
