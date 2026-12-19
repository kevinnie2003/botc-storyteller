// 分享图、长图用的浅色：不管页面是不是深色，画出来的图都一样
/** 浅色的颜色变量，和 theme.css 的 :root 一样 */
export const lightVars = {
  '--mainbg': '#efe8e6', '--paper': '#fbf7f6', '--panel2': '#e7dddb', '--line': '#ddd1ce', '--muted': '#7f6f6d',
  '--accent': '#2a1f21', '--accentInk': '#fbf7f6', '--ink': '#2a1f21', '--disc': '#f4eeec',
  '--inkTownsfolk': '#1f63b5', '--inkOutsider': '#1d7887', '--inkMinion': '#b8401f', '--inkDemon': '#9a1c37', '--inkTraveler': '#6a2fa0', '--inkFabled': '#b0701a',
  '--goodTextBg': '#f6f1e2', '--evilTextBg': '#f6f1e2',
  '--townsfolk': '#0e7fcf', '--outsider': '#3988a0', '--minion': '#8f1701', '--demon': '#2b0303', '--traveler': '#670eab',
  '--fabled': '#ffa648', '--warningRed': '#94100c', '--minionInk': '#8f1701', '--demonInk': '#2b0303', colorScheme: 'light',
} as React.CSSProperties
