// 通知条上点“查看”时发的事件，主网站（home/HomeApp.tsx）打开对应的页面。单独放，主网站不用为它们先下载剧本库、图片生成剧本
/** AI 选好了剧本：打开剧本库，翻到那一页 */
export const OPEN_PICK = 'open-library-pick'
/** 图片生成好了剧本：打开面板 */
export const OPEN_IMPORT = 'open-image-script'
