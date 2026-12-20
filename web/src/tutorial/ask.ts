// 主网站上的几个教程入口。单独一个文件，主网站不用下载教程和官方角色库
// - 说书人：先选带局方式，再打开魔典的演示小镇（tutorial/index.ts）
// - 玩家：新手规则（learn/，主网站的 /rules/），或者三叉戟联机的演示房间（net/playerDemo.ts，/online/?tutorial）
// 选哪个教程的弹框是 TutorialPicker.tsx（带插图的卡片，2026-12-20 用户要的），HomeApp 里放着
import { create } from 'zustand'
import { GRIMOIRE, ONLINE } from '../site'

/** 主网站收到这个事件就在这一页打开新手规则（HomeApp） */
export const OPEN_RULES = 'trident-open-rules'
export const openRules = () => window.dispatchEvent(new Event(OPEN_RULES))
export const openPlayerDemo = () => { location.href = `${ONLINE}?tutorial` }
export const openHost = (mode: 'hold' | 'phone') => { location.href = `${GRIMOIRE}?tutorial=${mode}` }

/** host：说书人选带局方式；player：首页“我是玩家”那块；any：“我的”里的，玩家、说书人的都在 */
export type PickerKind = 'host' | 'player' | 'any'
export const useTutorialPicker = create<{ kind: PickerKind | null }>(() => ({ kind: null }))
export const closeTutorialPicker = () => useTutorialPicker.setState({ kind: null })

/** 两种都是大家坐在一起玩，区别在夜里怎么给玩家信息 */
export const startTutorial = () => useTutorialPicker.setState({ kind: 'host' })
/** 首页“我是玩家”那块的“新手教程” */
export const startPlayerTutorial = () => useTutorialPicker.setState({ kind: 'player' })
/** “我的”里的“新手教程” */
export const startAnyTutorial = () => useTutorialPicker.setState({ kind: 'any' })
