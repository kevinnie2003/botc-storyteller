// 新手教程的演示小镇
import { game, setGame, useGame } from '../game/store'
import { makeLog } from '../game/log'
import { bluffTrio } from '../game/bluffs'
import { defaultCharacter, type Character } from '../game/types'
import { team2Int } from '../game/loadScript'
import { dayState, noDraft } from '../game/voting'
import { fillSetupBag, setSetupStep, useSetupFlow, type SetupStep } from '../setup/flowState'
import { openSetup as openSetupPage } from '../setup/setupDraft'
import { useSettings } from '../settings/store'
import type { TourStep } from './TourOverlay'
import { isCompact } from '../ui/compact'
import { setMobileUI, useMobileUI } from '../mobile/uiStore'
import { openRoom, roleInfo, sendChoose, sendRoles, useHost } from '../net/host'
import { closeOrderSheets } from '../online/OrderActions'
import { demoSeatAll, demoWhisper } from '../net/demoRoom'
import { normalizeRoleId } from '../game/officialRoles'
import { cardIs } from '../game/rules'
import { isDeathTag } from '../game/phasePrompts'
import { isEnglish, t } from '../i18n'

/** 演示用到的角色：英文官方剧本按 id 认，中文剧本（id 是“1_18”这种）按中文名认 */
const ZH_NAMES: Record<string, string> = {
  empath: '共情者', // i18n-ignore
  fortuneteller: '占卜师', // i18n-ignore
  butler: '管家', // i18n-ignore
  poisoner: '投毒者', // i18n-ignore
  washerwoman: '洗衣妇', // i18n-ignore
  imp: '小恶魔', // i18n-ignore
  undertaker: '送葬者', // i18n-ignore
  monk: '僧侣', // i18n-ignore
}
const isRole = (c: Character, id: string) => normalizeRoleId(c.id) === id || c.name === ZH_NAMES[id]

/**
 * 演示局用的 8 张牌（暗流涌动 8 人：5 镇民、1 外来者、1 爪牙、1 恶魔）。
 * 不配酒鬼：没人会拿到酒鬼牌（是拿着镇民牌挂“是酒鬼”），演示里用不着讲这个
 */
function demoRoster(): Character[] {
  const { playableCharacters } = game()
  const wanted = ['empath', 'fortuneteller', 'butler', 'poisoner', 'washerwoman', 'imp', 'undertaker', 'monk']
  const seats = wanted.map((id) => playableCharacters.find((c) => isRole(c, id))).filter((c): c is Character => !!c)
  for (const c of playableCharacters) {
    if (seats.length >= 8) break
    if (!seats.some((s) => s.name === c.name) && !cardIs(c, '酒鬼') && ['townsfolk', 'outsider', 'minion', 'demon'].includes(c.team)) seats.push(c)
  }
  return seats
}

const allDealt = () => {
  const p = game().playersAssignedCharacters
  return p.length > 0 && !p.some((c) => c.name === '')
}

const stage = () => useSetupFlow.getState().step

/** 演示从一个空的 8 人小镇开始：还没配版、没发角色 */
export function setupDemo() {
  const count = 8
  setGame({
    playersAssignedCharacters: Array.from({ length: count }, () => defaultCharacter),
    playerCount: count,
    aliveCount: count,
    playersIsAlive: Array(count).fill(true),
    playersHasDeathVote: Array(count).fill(true),
    playersStates: Array.from({ length: count }, () => []),
    notPresentedGoodCharacters: bluffTrio([]),
    gameState: 0,
    gameID: 'demo',
  })
}

/** 跳过发角色时，直接按演示阵容发好，配好恶魔伪装 */
function ensureDealt() {
  setGame({ showSetup: false })
  if (!allDealt()) setGame({ playersAssignedCharacters: demoRoster() })
  const s = game()
  if (s.notPresentedGoodCharacters.filter((c) => c.name !== '').length < 3) {
    const inPlay = new Set(s.playersAssignedCharacters.map((c) => c.name))
    setGame({ notPresentedGoodCharacters: s.playableCharacters.filter((c) => c.team === 'townsfolk' && !inPlay.has(c.name)).slice(0, 3) })
  }
}

function ensureStarted() {
  ensureDealt()
  if (game().gameState === 0) {
    setGame((s) => ({
      gameState: 1,
      allLogs: [...s.allLogs,
        makeLog({ message: '游戏开始', messager: 0, source: '说书人', type: 8 }), // i18n-ignore 整局记录存的数据，和 game/actions.ts 一样
        makeLog({ message: '第一夜', messager: 0, source: '说书人', type: 9 })], // i18n-ignore
    }))
  }
}

/** 教标签菜单时 1 号身上得有一个标签（没加就往下走的、手机上没有标签就没有那一行） */
function ensureTagged() {
  const s = game()
  if (s.playersStates[0]?.length) return
  const from = Math.max(0, s.playersAssignedCharacters.findIndex((c) => isRole(c, 'poisoner')))
  const name = s.playersAssignedCharacters[from].name
  const r = s.allReminders.find((x) => x.from === name) ?? s.allReminders[0]
  if (r) setGame({ playersStates: s.playersStates.map((list, i) => (i === 0 ? [{ ...r, playerId: from }] : list)) })
}

function goNight() {
  ensureStarted()
  if (game().gameState !== 3) {
    setGame((s) => ({ gameState: 3, firstNightOrder: false, currentlyAwakePlayerIndex: -666, allLogs: [...s.allLogs, makeLog({ message: '夜晚', messager: 0, source: '说书人', type: 11 })] })) // i18n-ignore
  }
}

function goDay() {
  ensureStarted()
  if (game().gameState !== 2) {
    setGame((s) => ({ gameState: 2, allLogs: [...s.allLogs, makeLog({ message: '白天', messager: 0, source: '说书人', type: 10 })] })) // i18n-ignore
  }
}

/** 处决这一步要有人在处决台上：今天的提名都没过半（或者平票），再记一次票数最多的演示提名 */
function ensureBlock() {
  ensureVoted()
  const s = game()
  const n = s.playersAssignedCharacters.length
  const d = dayState(s.allLogs, s.aliveCount, n)
  if (d.block >= 0 || d.executed >= 0) return
  const who = (i: number) => s.playersAssignedCharacters[i]
  const voters = s.playersIsAlive.flatMap((a, i) => (a && i !== 3 ? [i] : []))
  const from = { messager: 2, source: '', characterName: who(1).name, message: '' }
  setGame({
    allLogs: [...s.allLogs,
      makeLog({ ...from, type: 4, playerNumbers: [2, 4], playerCharacters: [who(1).name, who(3).name], playerTeams: [team2Int(who(1).team), team2Int(who(3).team)] }),
      makeLog({ ...from, type: 5, playerNumbers: voters.map((i) => i + 1), playerCharacters: voters.map((i) => who(i).name), playerTeams: voters.map((i) => team2Int(who(i).team)), alive: s.aliveCount, players: n })],
  })
}

/** 第二夜被恶魔杀的人：1 号，1 号是恶魔或已经死了就找下一个活着的善良玩家 */
function victimSeat(): number {
  const s = game()
  const ok = (i: number) => s.playersIsAlive[i] !== false && s.playersAssignedCharacters[i]?.team !== 'demon' && s.playersAssignedCharacters[i]?.team !== 'minion'
  const i = s.playersAssignedCharacters.findIndex((_, k) => ok(k))
  return i >= 0 ? i : 0
}

/** 给被杀的人挂上恶魔的“死亡”标签（夜里恶魔选了他） */
function ensureKillTag() {
  const s = game()
  const seat = victimSeat()
  if ((s.playersStates[seat] ?? []).some(isDeathTag)) return
  const demon = Math.max(0, s.playersAssignedCharacters.findIndex((c) => c.team === 'demon'))
  const name = s.playersAssignedCharacters[demon]?.name ?? ''
  const r = s.allReminders.find((x) => x.from === name && isDeathTag(x)) ?? { from: name, effect: isEnglish ? 'Dead' : '死亡', team: 3, isGlobal: false, playerId: demon, isReversed: false } // i18n-ignore 标签名是数据
  setGame({ playersStates: s.playersStates.map((list, i) => (i === seat ? [...list, { ...r, playerId: demon }] : list)) })
}

/** 今天还没人被提名（投票那步点了“帮我做”）：记一次演示的提名和投票，处决页才有东西看 */
function ensureVoted() {
  const s = game()
  const n = s.playersAssignedCharacters.length
  if (dayState(s.allLogs, s.aliveCount, n).votes.length) return
  const who = (i: number) => s.playersAssignedCharacters[i]
  const voters = [0, 1, 3, 4, 6]
  const from = { messager: 1, source: '', characterName: who(0).name, message: '' }
  setGame({
    voteDraft: noDraft,
    allLogs: [...s.allLogs,
      makeLog({ ...from, type: 4, playerNumbers: [1, 3], playerCharacters: [who(0).name, who(2).name], playerTeams: [team2Int(who(0).team), team2Int(who(2).team)] }),
      makeLog({ ...from, type: 5, playerNumbers: voters.map((i) => i + 1), playerCharacters: voters.map((i) => who(i).name), playerTeams: voters.map((i) => team2Int(who(i).team)), alive: s.aliveCount, players: n })],
  })
}

/** 打开配版并且停在某一步；跳过配版时直接塞一套抽卡堆 */
function openSetup(target: SetupStep, fillBag = false) {
  setGame({ showMenu: false, selectNewReminder: false, showNotepad: false })
  if (game().gameState !== 0) return
  if (!game().showSetup) openSetupPage(false)
  const filling = fillBag && stage() !== 'deal'
  window.setTimeout(() => { if (filling) fillSetupBag(demoRoster()) }, 400)
  window.setTimeout(() => { setSetupStep(target) }, filling ? 800 : 400)
}

/** 小镇的卡片区滚到最上面，或者滚到配版按钮 */
function scrollTown(to: 'top' | 'setup') {
  window.setTimeout(() => {
    // 只滚卡片那一栏（scrollIntoView 会顶掉上面留给状态栏的空白，还可能带着外层一起滚）。
    const el = document.querySelector<HTMLElement>('[data-tour="globalTags"]')
    let box = el?.parentElement ?? null
    while (box && !(box.scrollHeight > box.clientHeight && getComputedStyle(box).overflowY !== 'visible')) box = box.parentElement
    if (!box) return
    box.scrollTo({ top: to === 'setup' ? box.scrollHeight : 0, behavior: 'smooth' })
  }, 50)
}

function closePanels(menu = false, scroll: 'top' | 'setup' = 'top') {
  scrollTown(scroll)
  setGame({ showMenu: menu, selectNewReminder: false, selectNewCharacter: false, showBluffs: false, showNotepad: false, showConversation: false, showAllCharacterInfos: false })
  // 点错打开的私信、私信列表、群聊，夜晚顺序里的“让他选”“发到手机”设置页也关掉，不然盖着下一步
  useHost.setState({ showPanel: false, chatSeat: -1, chatList: false, openGroup: '' })
  closeOrderSheets()
  // 手机版：关掉信息页、收起底部的流程面板
  setMobileUI({ info: false, sheetExpanded: false })
}

/**
 * 新手教程“上一步”用：存下演示小镇此刻的样子（魔典、配版进行到哪、手机版面板开没开），返回恢复它的函数。
 * 演示房间（联机路线）不恢复：本机模拟的玩家有自己的状态，已经发出去的就留着
 */
export function captureDemo(): () => void {
  const g = useGame.getState()
  const flow = useSetupFlow.getState()
  const ui = useMobileUI.getState()
  return () => {
    const reopen = g.showSetup && !game().showSetup
    useGame.setState(g)
    useSetupFlow.setState(flow)
    useMobileUI.setState(ui)
    // 配版页重新打开时会洗牌、清空（startSetupFlow），等它打开后再放回去
    if (reopen) window.setTimeout(() => useSetupFlow.setState(flow), 150)
  }
}

export function finishDemoState() {
  useSettings.getState().set('gameIsNight', false)
}

/**
 * 教程的每一步：圈哪里、怎么操作。动手的步骤做完自动下一步，点“帮我做”由下一步的 prepare 补上结果。
 * mode：hold 是入夜后一一唤醒、举设备给玩家看；phone 是玩家用手机接收信息（多了开房间、发到手机这些步骤）
 */
export function tourSteps(mode: 'hold' | 'phone' = 'hold'): TourStep[] {
  const players = () => game().playersAssignedCharacters
  const minionText = () => {
    const seats = players().map((c, i) => (c.team === 'minion' ? t('“{n}号”', { n: i + 1 }) : '')).filter(Boolean)
    return seats.length ? seats.join(isEnglish ? ' ' : '') : t('爪牙的座位号')
  }
  const demonText = () => {
    const i = players().findIndex((c) => c.team === 'demon')
    return i >= 0 ? t('“{n}号”', { n: i + 1 }) : t('恶魔的座位号')
  }
  // 文字里要用到当时的座位号，所以拼一句话这一步的文字在用到时才算
  const steps: TourStep[] = [
    { title: t('完整对局流程演示'), lines: [
      t('当前为《暗流涌动》8 人演示局，涵盖配版、玩家抽牌至第二夜流程。'),
      t('演示过程不会存档，不影响已有对局，可随时点击“退出教程”。'),
      t('操作引导步骤请在高亮区域完成，或点击“帮我做”跳过；点击“上一步”可回看。'),
      t('新建对局时，在首页点击“开始说书”，可从剧本库检索、导入剧本 JSON，或通过“图片生成”由 AI 识别剧本。'),
    ], prepare: () => closePanels() },
    { targets: ['menu.gear', 'gear.players'], title: t('先定人数'), lines: [
      t('点击右上角齿轮打开面板，使用 + − 调整人数（配版前亦可直接点击“配版”上方的 + −）。'),
      t('演示局已设为 8 人，面板中同时提供隐藏阵营颜色、说书记录与设置。'),
    ], prepare: () => closePanels(true) },
    { targets: ['setup.buttons'], title: t('开始配版'), lines: [
      t('点击卡片下方的“配版”，选定本局角色后供玩家抽取。'),
      t('也可点击配版页右上角“AI 配版”，由 AI 按剧本与人数生成（需先配置 AI Key）。'),
      t('全部分配完成后，可使用“AI 补完配版”自动安排醉酒、干扰项与恶魔伪装。'),
      t('请点击“配版”。'),
    ], prepare: () => closePanels(false, 'setup'), interactive: true, done: () => game().showSetup },
    { targets: ['setup.check', 'setup.deal'], title: t('选角色'), lines: [
      t('点击卡牌选中或取消，长按查看能力。标题右侧显示已选与应有数量：8 人局标准配置为 1 恶魔、1 爪牙、1 外来者、5 镇民。'),
      t('需添加重复角色时点击底部 ⊕。如需玩家参与配版，点击“玩家盲选”并交由玩家点选牌背。'),
      t('选满 8 张后，点击底部“玩家开抽”。'),
    ], prepare: () => openSetup('pick'), interactive: true, done: () => game().showSetup && stage() === 'deal', skipLabel: t('帮我配好') },
    { targets: ['deal.seats', 'deal.cards', 'deal.buttons'], title: t('抽卡：第一位玩家'), lines: [
      t('点击上方“1号”或底部“1号 开始抽”以选中该座位。'),
      t('由 1 号玩家长按卡牌翻开查看角色。查看后点击“下一位”盖牌，再将设备交予下一位玩家。'),
      t('长按上方座位号可预先指定角色（例如指定恶魔座位）。'),
    ], prepare: () => openSetup('deal', true), interactive: true, done: () => (players()[0]?.name ?? '') !== '' },
    { targets: ['deal.seats', 'deal.cards', 'deal.buttons'], title: t('抽卡：其他玩家'), lines: [
      t('其余玩家依次长按抽牌并点击“下一位”，座位号后出现 ✓ 表示已抽完。'),
      t('全部抽完后点击“盖牌”收回设备，再点击“确认”返回小镇；也可点击“其余随机发”一次性分配剩余座位。'),
    ], prepare: () => openSetup('deal'), interactive: true, done: () => !game().showSetup && allDealt() },
    { targets: ['card.icon'], title: t('直接给座位换角色'), lines: [
      t('回到小镇后，每张卡片代表一个座位。'),
      t('如需更换角色，点击卡片上的角色图标并在列表中重新选择。'),
      t('点击面板右上角 ✕ 或空白区域即可关闭。'),
    ], prepare: () => { ensureDealt(); closePanels() } },
    { targets: ['bluffs'], title: t('恶魔伪装'), lines: [
      t('首夜展示给恶魔的三个不在场善良角色。'),
      t('点击打开选择页，选定三个角色后点击“确定”（使用 AI 补完配版时自动生成）。'),
    ], prepare: () => { ensureDealt(); closePanels() } },
    { targets: ['setup.start'], title: t('开始游戏'), lines: [
      t('所有座位分配完毕后，点击卡片下方或右上角齿轮菜单中的“开始游戏”进入首夜。'),
      t('分配角色后将自动存档。请点击“开始游戏”。'),
    ], prepare: () => { ensureDealt(); closePanels(false, 'setup') }, interactive: true, done: () => game().gameState !== 0 },
    { targets: ['rightPanel'], title: t('首夜：按顺序唤醒'), lines: [
      t('右侧按顺序列出今晚需唤醒的角色与提示语，已死亡玩家会标注，标记（如“中毒”）显示在名称下方。顶部可切换“首夜”与“其他夜晚”。'),
      t('已唤醒角色置灰打勾，当前角色高亮框选。点击底部“下一个”或直接点击行均可唤醒并记入记录。无需唤醒与不在场角色折叠在底部。'),
      t('请点击底部按钮唤醒第一个角色。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().allLogs.some((l) => l.type === 2) },
    { targets: ['menu.notepad'], title: t('给玩家看信息：打开记事本'), lines: [
      t('首夜先唤醒爪牙告知恶魔位置，再唤醒恶魔告知爪牙位置及三个不在场伪装角色。可通过记事本组合大字后展示。'),
      t('“所有爪牙”与“恶魔”行下方提供“写进记事本”，点击即可按魔典自动填充。'),
      t('请点击顶栏右侧“记事本”。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().showNotepad },
    { targets: ['notepad.panel'], title: t('给玩家看信息：拼一句话'), lines: [], prepare: () => {
      ensureStarted()
      setGame({ selectNewReminder: false, showMenu: false })
      if (!game().showNotepad) setGame({ showNotepad: true })
    }, interactive: true, freeTaps: true, cardCorner: 'topTrailing',
    // 关掉记事本，就自动进入下一步
    done: () => !game().showNotepad, skipLabel: t('下一步') },
    { targets: ['card.plus'], title: t('加标记'), lines: [
      t('夜里有玩家中毒或醉酒时，给他加上标记。'),
      t('请点击 1 号卡片上的 ⊕。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().selectNewReminder },
    { targets: ['tag.panel'], title: t('选一个标记'), lines: [
      t('此处列出本剧本全部标记，前缀编号与图标标明来源角色。'),
      t('点击标记即可添加，当前唤醒角色的标记置顶显示；点击右上角 ✕ 可关闭。'),
    ], prepare: () => {
      ensureStarted()
      setGame({ showNotepad: false })
      if (!game().selectNewReminder) setGame({ currentSelectedPlayerIDForReminder: 0, selectedReminderIndex: -1, selectNewReminder: true })
    }, interactive: true, done: () => !game().selectNewReminder },
    { targets: ['card.tags'], title: t('移除和倒置标记'), lines: [
      t('标记显示在卡片下方。'),
      t('点击已添加标记可选择“移除”或“倒置”（暂不生效）。'),
      t('误操作时可点击屏幕底部“撤销”。'),
    ], prepare: () => { ensureStarted(); ensureTagged(); closePanels() } },
    { targets: ['globalTags'], title: t('全局标记'), lines: [
      t('卡片下方的“＋ 全局标记”用于全场效果（如传奇角色或特殊规则）。添加后置顶显示，点击可移除或倒置。'),
    ], prepare: () => { ensureStarted(); closePanels(false, 'setup') } },
    { targets: ['menu.sun'], title: t('天亮'), lines: [
      t('夜间流程完成后，点击太阳图标进入白天。'),
      t('第一夜恶魔不杀人（能力中带 * 的表示首夜不发动），所以第一天早上没有人死亡。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().gameState === 2 },
    { targets: ['rightPanel'], title: t('提名'), lines: [
      t('白天右侧为提名投票面板：依次点击提名者与被提名者座位号进入投票，选错可点击“返回”。'),
      t('今日已提名或已被提名的玩家列于下方，通常不可重复。'),
    ], prepare: () => { goDay(); closePanels(); setGame({ voteDraft: noDraft, nominationPhase: 0, votingPhase: 0 }) }, interactive: true, done: () => game().votingPhase === 1 },
    { targets: ['rightPanel'], title: t('投票'), lines: [
      t('从提示座位开始依次点击举手玩家（再次点击取消）。死亡玩家投票将消耗死人票。'),
      t('如需记录说书人投票或额外票数，展开“加减票”。'),
      t('底部显示差额与是否上处决台，点击“记下 n 票”完成记录。'),
    ], prepare: () => {
      goDay(); closePanels()
      // 上一步点了“帮我做”：替他提名好，直接从投票开始
      if (game().voteDraft.to < 0) setGame({ voteDraft: { from: 0, to: 2, votes: [] }, nominationPhase: 0, votingPhase: 1 })
    }, interactive: true, done: () => game().votingPhase === 2 },
    { targets: ['rightPanel'], title: t('处决'), lines: [
      t('“处决”页顶部显示处决台对象，下方为今日提名与票数（支持撤销）。新提名请点击“下一个提名”。'),
      t('请点击处决台下方的“处决”按钮。'),
      t('如入夜前尚未处决，点击“入夜”时将再次提示。'),
    ], prepare: () => { goDay(); closePanels(); ensureBlock(); setGame({ votingPhase: 2 }) }, interactive: true,
    done: () => dayState(game().allLogs, game().aliveCount, players().length).executed >= 0 },
    { targets: ['menu.log'], title: t('整局记录'), lines: [
      t('角色分配、标记、死亡、提名与投票均会自动记录。请点击此图标打开整局记录。'),
    ], prepare: () => closePanels(), interactive: true, done: () => game().showConversation },
    { targets: ['log.panel'], title: t('记录发言与导出长图'), lines: [
      t('点击顶部座位号可筛选该座位记录，再次点击显示全部。'),
      t('下方选择玩家并输入发言内容（如身份宣称），点击“记下”。'),
      t('点击右上角“存成长图”可将完整记录导出为长图。'),
      t('查看后点击右上角 ✕ 关闭，教程自动继续。'),
    ], prepare: () => { closePanels(); setGame({ showConversation: true }) }, interactive: true, freeTaps: true,
    done: () => !game().showConversation, skipLabel: t('下一步') },
    { targets: ['vote.night'], title: t('入夜'), lines: [
      t('白天结束时，点击面板底部“入夜”或顶栏月亮图标，右侧切换为“其他夜晚”顺序。'),
    ], prepare: () => { goDay(); closePanels(); setMobileUI({ sheetExpanded: true }) }, interactive: true, done: () => game().gameState === 3 },
    { targets: ['menu.sun'], title: t('夜里有人死了'), lines: () => [
      t('自第二夜起，恶魔每晚击杀一名玩家，需为其添加“死亡”标记（演示中已为{n}号添加）。', { n: victimSeat() + 1 }),
      t('点击太阳图标进入白天时，确认框将列出带“死亡”标记的玩家，选择“天亮，{n}号 死亡”。', { n: victimSeat() + 1 }),
      t('若因僧侣保护或士兵能力未死亡，请选择“只天亮”。也可随时点击座位号或角色名切换生死。'),
    ], prepare: () => { goNight(); closePanels(); ensureKillTag() }, interactive: true,
    // 选“只天亮”也算做完（被保护没死），不然天亮后卡在这一步
    done: () => game().gameState === 2 },
    { targets: ['menu.gear', 'menu.exit'], title: t('结束、复盘和离开'), lines: [
      t('在右上角齿轮菜单点击“开联机房间”，玩家输入房间号入座后，夜间可通过“发信息”“让他选”直接向其手机发送。'),
      t('对局结束后，在右上角齿轮菜单点击“结束游戏”并选择胜利方。可在“说书记录”中载入历史对局、查看时间线或生成 AI 复盘长图。'),
      t('点击左上角返回首页，已分配角色的对局均自动存档；多数操作后可通过底部“撤销”还原。'),
      t('主要流程已完成，可继续查看计时器、局势与相克、传奇角色、AI 说书及角色能力。'),
    ], prepare: () => closePanels(), branch: t('继续了解') },
    { targets: ['timer'], title: t('计时器'), lines: [
      t('上方显示对局总时长与当前昼夜时长。'),
      t('点击计时器可开始、暂停、归零或设定倒计时。结束时闪红提示，再次点击归零；联机时玩家端同步显示倒计时。'),
    ], prepare: () => closePanels(), extra: true },
    { targets: ['info', 'extraCare'], title: t('局势和相克'), lines: [
      t('上方显示剧本名称、各阵营应有与实有数量及存活人数。'),
      t('下方按分类列出相克及提名、被提、投票、处决相关能力与条数，并随当前阶段自动选中。'),
    ], prepare: () => closePanels(), extra: true },
    { targets: ['fabled'], title: t('传奇角色'), lines: [
      t('点击 ⊕ 添加传奇角色，点击已选角色可查看能力或移除。'),
    ], prepare: () => closePanels(), extra: true },
    { targets: ['menu.ai'], title: t('AI 说书'), lines: [
      t('对局中可随时询问 AI（如“生成今晚占卜师信息”或“今晚行动建议”），AI 将结合魔典与完整记录作答。'),
      t('需先在 AI 设置中填写 API Key。'),
    ], prepare: () => closePanels(), extra: true },
    { targets: ['menu.infos'], title: t('角色能力'), lines: [
      t('此处展示本剧本全部角色能力，点击右上角 ✕ 关闭。'),
      t('教程到此结束，祝你带局顺利。'),
    ], prepare: () => closePanels(), extra: true },
  ]
  // 拼一句话这一步：座位号要按这局实际抽到的角色填
  const notepadStep = steps.find((s) => s.title === t('给玩家看信息：拼一句话'))!
  Object.defineProperty(notepadStep, 'lines', {
    get: () => [
      t('左侧为词块（座位号、恶魔伪装、其他角色及常用词），点击即可插入大字区。'),
      t('展示给爪牙：点击恶魔座位号{demon}。', { demon: demonText() }),
      t('展示给恶魔：先点击“清空”，再依次点击{minions}“是”“爪牙”及三个恶魔伪装角色。', { minions: minionText() }),
      t('展示前点击下方“收起”隐藏词块，避免泄露伪装及其他角色。'),
      t('完成后点击记事本外部关闭，教程自动继续。'),
    ],
  })
  if (isCompact()) applyPhone(steps)
  return mode === 'phone' ? phoneRoute(steps) : steps
}

// ——— 玩家用手机接收信息的路线 ———

const host = () => useHost.getState()

/** 开演示房间（本机模拟，见 net/demoRoom.ts） */
function ensureRoom() {
  ensureDealt()
  if (!host().code) void openRoom()
}

/** 打开“三叉戟联机”面板；open 为 false 时只打开面板，房间留给说书人自己开 */
function openRoomPanel(scrollTo?: string, open = true) {
  if (open) ensureRoom()
  else ensureDealt()
  setGame({ showMenu: false, selectNewReminder: false, showNotepad: false, showConversation: false })
  setMobileUI({ info: false, sheetExpanded: false })
  useHost.setState({ showPanel: true })
  if (scrollTo) window.setTimeout(() => document.querySelector(`[data-tour="${scrollTo}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350)
}

/** 演示玩家都坐好（房间刚开的话等座位建好） */
function ensureSeated() {
  ensureRoom()
  window.setTimeout(demoSeatAll, 900)
}

/** 每个座位都收到角色了 */
function rolesAllSent(): boolean {
  const { room, messages } = host()
  const n = game().playersAssignedCharacters.length
  return !!room && room.seats.length === n && room.seats.every((s, i) => s.taken && messages.some((m) => m.seat === i && m.kind === 'role'))
}

/** 跳过发角色时补发：每个人手机上显示他拿的那张牌 */
function ensureRolesSent() {
  ensureSeated()
  window.setTimeout(() => {
    if (rolesAllSent()) return
    const s = game()
    const { messages } = host()
    const list = s.playersAssignedCharacters
      .map((c, seat) => ({ seat, role: roleInfo(c), actual: c.name }))
      .filter(({ seat }) => !messages.some((m) => m.seat === seat && m.kind === 'role'))
    sendRoles(list)
  }, 1100)
}

/** 演示“让他选”用的座位：占卜师，没有就找一个首夜要醒的善良角色 */
function chooserSeat(): number {
  // 已经让谁选过了，就接着用他
  const chosen = [...host().messages].reverse().find((m) => m.kind === 'choose' && !m.cancelled)
  if (chosen) return chosen.seat
  const p = game().playersAssignedCharacters
  for (const id of ['fortuneteller', 'butler', 'empath']) {
    const i = p.findIndex((c) => isRole(c, id))
    if (i >= 0) return i
  }
  const i = p.findIndex((c) => c.firstNightOrder > 0 && (c.team === 'townsfolk' || c.team === 'outsider'))
  return i >= 0 ? i : 0
}
const seatLabel = (i: number) => t('{n}号 {name}', { n: i + 1, name: game().playersAssignedCharacters[i]?.name ?? '' })

/** 最近发给这个座位的“让他选” */
const lastChoose = (seat: number) => [...host().messages].reverse().find((m) => m.seat === seat && m.kind === 'choose' && !m.cancelled)

function phoneRoute(base: TourStep[]): TourStep[] {
  const compact = isCompact()
  const expandSheet = () => { if (compact) setMobileUI({ sheetExpanded: true }) }
  const byTitle = (title: string) => base.find((s) => s.title === title)

  const openPanel: TourStep[] = [
    { targets: ['menu.gear', 'gear.room'], title: t('开房间'), lines: [
      t('启用手机端接收信息前，需先创建联机房间。'),
      t('请点击右上角齿轮菜单，选择“开联机房间”。'),
    ], prepare: () => { ensureDealt(); closePanels(true) }, interactive: true, done: () => host().showPanel },
    // 从后面点“上一步”回来时房间已经开着（演示房间不跟着退回去），圈房间号
    { targets: ['room.open', 'room.code'], title: t('开房间'), lines: () => [
      host().code ? t('房间已创建，房间号显示于上方。') : t('请点击“开房间”。'),
      t('当前为离线演示房间，演示玩家将自动入座并回复。'),
    ], prepare: () => openRoomPanel(undefined, false), interactive: true, done: () => !!host().code },
    { targets: ['room.code', 'room.seats'], title: t('玩家入座'), lines: [
      t('玩家打开三叉戟输入房间号，选择座位并填写昵称即可入座。'),
      t('下方每行对应一个座位，展示昵称与角色，绿点表示在线。'),
      t('“私信”用于与该玩家单独沟通；“发角色”仅发送给该座位；点击昵称可移出选错座位的玩家。全员入座后房间号自动收起，点击可展开。'),
    ], prepare: () => { openRoomPanel(); ensureSeated() }, cardCorner: compact ? undefined : 'bottomTrailing' },
    { targets: ['room.deal', 'room.dealPage'], title: t('发角色'), lines: [
      t('角色分配完毕后发送至各玩家手机，玩家长按即可查看。'),
      t('请点击底部“发角色到玩家手机”。默认发送魔典对应角色，也可单独替换。'),
      t('随后点击“全部发到玩家手机”。对局中角色变动时（如舞蛇人交换），可仅向受影响玩家重发。'),
    ], prepare: () => { ensureSeated(); openRoomPanel('room.deal') }, interactive: true, done: rolesAllSent, skipLabel: t('帮我发'), autoMini: 'room.dealPage' },
  ]

  const night: TourStep[] = [
    { targets: ['rightPanel', 'draft.sheet'], title: t('首夜：爪牙和恶魔信息'), lines: [
      t('联机房间开启时，夜晚顺序各行下方将显示操作按钮。'),
      t('首夜“所有爪牙”与“恶魔”信息已按当前魔典自动生成。'),
      t('请在“所有爪牙”下方点击“发到手机…”，核对或修改后点击“发送”；“恶魔”行操作相同。'),
    ], prepare: () => { ensureRolesSent(); ensureStarted(); closePanels(); expandSheet() }, interactive: true,
    done: () => host().messages.some((m) => m.kind === 'text' && game().playersAssignedCharacters[m.seat]?.team === 'minion'), skipLabel: t('下一步'), autoMini: 'draft.sheet' },
    { targets: ['rightPanel', 'choose.sheet'], title: t('让他选'), lines: () => [
      t('请在{seat}行点击“让他选”，确认参数后点击底部“发给”按钮。', { seat: seatLabel(chooserSeat()) }),
      t('玩家端将显示可选座位，提交后结果实时回显并记入记录。'),
      t('可配置需选择的玩家与角色数量；均不选时为文本输入（如失忆者猜能力）。点击“发信息”可打开私信。'),
    ], prepare: () => { ensureRolesSent(); ensureStarted(); closePanels(); expandSheet() }, interactive: true,
    done: () => !!lastChoose(chooserSeat()), skipLabel: t('帮我做'), autoMini: 'choose.sheet' },
    { targets: ['rightPanel'], title: t('看他的回应'), lines: () => [
      t('留意{seat}行状态：对方查收后显示“已读，正在选”，提交后显示所选座位。', { seat: seatLabel(chooserSeat()) }),
      t('玩家选择顺序将按原样保留，以适配依赖顺序的能力。'),
      t('演示玩家将在数秒后提交选择，随后自动进入下一步。'),
    ], prepare: () => {
      ensureRolesSent(); ensureStarted(); closePanels(); expandSheet()
      const seat = chooserSeat()
      // 跳过了上一步的话，替说书人发一个
      window.setTimeout(() => { if (!lastChoose(seat)) sendChoose(seat, { count: 2 }, '') }, 1300)
    }, done: () => !!lastChoose(chooserSeat())?.picks, skipLabel: t('下一步') },
    { targets: ['rightPanel', 'room.chat'], title: t('把结果发给他'), lines: () => [
      t('请在{seat}行点击“发信息”打开私信窗口。', { seat: seatLabel(chooserSeat()) }),
      t('使用词块或直接输入结果（如“是”“不是”），点击“发送”送达玩家手机；需当面出示时点击“展示”。'),
      t('发送内容将自动记入整局记录，对方查收后标注“已读”。'),
    ], prepare: () => { ensureStarted(); closePanels(); expandSheet() }, interactive: true,
    done: () => {
      const seat = chooserSeat()
      const ask = lastChoose(seat)
      return host().messages.some((m) => m.seat === seat && m.kind === 'text' && (!ask || m.sentAt >= ask.sentAt))
    }, skipLabel: t('下一步'), autoMini: 'room.chat' },
    { targets: ['toasts'], title: t('玩家私信'), lines: [
      t('玩家可随时通过手机私信说书人、申请发动能力或私聊。'),
      t('新消息将在顶部提示，不中断当前操作；同一玩家的连续消息自动合并。'),
      t('联机时显示“私信”入口（手机底栏 / 桌面顶栏右侧）与未读角标，点击对应玩家即可回复。'),
    ], prepare: () => {
      ensureStarted(); closePanels()
      const p = game().playersAssignedCharacters
      const seat = Math.max(0, p.findIndex((c) => cardIs(c, '僧侣')))
      window.setTimeout(() => demoWhisper(seat, 'text', t('申请私聊昨晚的情况')), 400)
    } },
  ]

  const end: TourStep = { targets: ['menu.gear', 'menu.exit'], title: t('结束、复盘和离开'), lines: [
    t('对局结束后，在齿轮菜单点击“结束游戏”并选择胜方，玩家端将同步显示胜负与时间线。'),
    t('开启新房间后，仍在旧房间的玩家端将提示“说书人开了新房间”，点击“进入”即可切换。'),
    t('可在右上角齿轮菜单“说书记录”中载入历史对局、查看复盘或生成 AI 复盘长图。'),
    t('点击左上角返回首页，多数操作后可通过底部“撤销”还原。主要流程已完成，可继续了解其他功能。'),
  ], prepare: () => closePanels(), branch: t('继续了解') }

  const intro = byTitle(t('完整对局流程演示'))
  const steps: TourStep[] = []
  for (const s of base) {
    if (s.title === t('给玩家看信息：打开记事本')) { steps.push(...night); continue }
    if (s.title === t('给玩家看信息：拼一句话')) continue
    if (s.title === t('结束、复盘和离开')) { steps.push(end); continue }
    steps.push(s)
    if (s.title === t('恶魔伪装')) steps.push(...openPanel)
  }
  if (intro) {
    intro.lines = [
      t('当前为《暗流涌动》8 人演示局（玩家通过手机接收夜间信息，无需闭眼），涵盖配版、开房、发角色至第二夜流程。'),
      t('演示过程不会存档，不影响已有对局，可随时点击“退出教程”。'),
      compact ? t('操作引导步骤请在高亮区域完成，或点击“帮我做”跳过。如卡片遮挡内容可拖动移开，点击“上一步”可回看。') : t('操作引导步骤请在高亮区域完成，或点击“帮我做”跳过；点击“上一步”可回看。'),
    ]
  }
  const wake = byTitle(t('首夜：按顺序唤醒'))
  if (wake) {
    wake.lines = [
      compact ? t('底部流程面板按顺序列出今晚需唤醒的角色与提示语，点击标题栏可折叠或展开。') : t('右侧按顺序列出今晚需唤醒的角色与提示语，标记显示在名称下方。'),
      t('玩家无需闭眼，按顺序将信息发送至对应玩家手机即可。'),
      t('请点击底部按钮切换至第一个角色，操作将记入整局记录。'),
    ]
    const prepare = wake.prepare
    wake.prepare = () => { ensureRolesSent(); prepare?.() }
  }
  const day = byTitle(t('天亮'))
  if (day && Array.isArray(day.lines)) day.lines = [...day.lines, t('夜间死亡在天亮后才同步至玩家手机；白天死亡立即同步。')]
  // 开着房间时记录页没有“记一句话”那一栏（说书人会当成私信），只讲存长图
  const log = byTitle(t('记录发言与导出长图'))
  if (log) {
    // 第二行是“记一句话”，开着房间时没有那一栏
    const lines = typeof log.lines === 'function' ? log.lines() : log.lines
    log.title = t('筛选和存成长图')
    Object.defineProperty(log, 'lines', { value: [t('联机房间开启时此处为只读：私信、回复与发送信息均自动记录。'), lines[0], ...lines.slice(2)], writable: true, configurable: true })
  }
  const killed = byTitle(t('夜里有人死了'))
  if (killed) {
    const lines = killed.lines
    killed.lines = () => [...(typeof lines === 'function' ? lines() : lines), t('新夜晚开始时，上一晚未回应的行动请求将自动收回。')]
  }
  return steps
}

/** 手机版的教程：位置和说法不一样的步骤换掉文字，要用信息页、流程面板的步骤先把它们打开 */
function applyPhone(steps: TourStep[]) {
  const openInfo = () => window.setTimeout(() => setMobileUI({ info: true }), 50)
  const expandSheet = () => setMobileUI({ sheetExpanded: true })
  const patch: Record<string, Partial<TourStep> & { after?: () => void }> = {
    [t('完整对局流程演示')]: { lines: [
      t('当前为《暗流涌动》8 人演示局，涵盖配版、玩家抽牌至第二夜流程。'),
      t('演示过程不会存档，不影响已有对局，可随时点击“退出教程”。'),
      t('操作引导步骤请在高亮区域完成，或点击“帮我做”跳过。如卡片遮挡内容可拖动移开，点击“上一步”可回看。'),
    ] },
    [t('先定人数')]: { lines: [
      t('点击右上角齿轮打开面板，使用 + − 调整人数（配版前亦可直接点击“配版”上方的 + −）。'),
      t('演示局已设为 8 人，面板中同时提供隐藏阵营颜色、说书记录与设置。'),
    ] },
    [t('开始配版')]: { lines: [
      t('点击“配版”选定角色后供玩家抽取，或点击“AI 配版”自动生成（需先配置 AI Key）。全部分配后可使用“AI 补完配版”安排醉酒、干扰项与恶魔伪装。'),
      t('请点击“配版”。'),
    ] },
    [t('选角色')]: { lines: [
      t('点击卡牌选中或取消，长按查看能力。8 人局为 1 恶魔、1 爪牙、1 外来者、5 镇民；重复角色点击 ⊕ 添加。'),
      t('如需玩家参与配版，可点击“玩家盲选”。选满 8 张后，点击底部“玩家开抽”。'),
    ], phoneCard: 'middle' },
    [t('抽卡：第一位玩家')]: { lines: [
      t('点击上方“1号”，由该玩家长按翻牌查看角色。完成后点击“下一位”盖牌并传递给下一位玩家。'),
      t('长按座位号可预先指定角色。如卡片遮挡牌面，点击“收起”。'),
    ], cardCorner: 'bottomLeading' },
    [t('抽卡：其他玩家')]: { lines: [
      t('其余玩家依次长按抽牌并点击“下一位”，座位号后出现 ✓ 表示已抽完。'),
      t('全部抽完后点击“盖牌”收回设备，再点击“确认”返回小镇；也可点击“其余随机发”一次性分配剩余座位。'),
    ], phoneCard: 'middle' },
    [t('直接给座位换角色')]: { lines: [
      t('回到小镇后每张卡片对应一个座位，点击左侧角色图标可更换角色。'),
      t('弹窗点击右上角 ✕ 关闭。'),
    ] },
    [t('恶魔伪装')]: { lines: [
      t('底部“信息”页可设置恶魔伪装，即首夜展示给恶魔的三个不在场善良角色。'),
      t('点击打开选择页，选定三个角色后点击“确定”（使用 AI 补完配版时自动生成）。'),
    ], after: openInfo },
    [t('开始游戏')]: { lines: [
      t('所有座位分配完毕后，点击卡片下方或右上角齿轮菜单中的“开始游戏”进入首夜。'),
      t('分配角色后将自动存档。请点击“开始游戏”。'),
    ] },
    [t('首夜：按顺序唤醒')]: { lines: [
      t('底部流程面板按顺序列出今晚需唤醒的角色与提示语，点击标题栏可折叠或展开。'),
      t('已唤醒角色置灰打勾，当前角色高亮框选，标记显示在名称下方。点击“下一个”或对应行均可唤醒并记入记录。'),
      t('请点击底部按钮唤醒第一个角色。'),
    ], after: expandSheet },
    [t('给玩家看信息：打开记事本')]: { lines: [
      t('首夜先唤醒爪牙告知恶魔位置，再唤醒恶魔告知爪牙位置及三个伪装角色。可通过记事本组合大字后展示。'),
      t('“所有爪牙”与“恶魔”行下方提供“写进记事本”，点击即可按魔典自动填充。'),
      t('请点击底部“记事本”。'),
    ] },
    [t('选一个标记')]: { phoneCard: 'middle' },
    [t('加标记')]: { lines: [t('夜间玩家中毒或醉酒时可添加标记。请点击 1 号卡片上的 ⊕。')] },
    [t('移除和倒置标记')]: { lines: [
      t('标记显示于卡片下方，点击可选择“移除”或“倒置”。'),
      t('误操作时可点击屏幕底部“撤销”。'),
    ] },
    [t('全局标记')]: { after: () => scrollTown('setup') },
    [t('天亮')]: { lines: [
      t('夜间流程完成后，点击上方太阳图标进入白天。'),
      t('第一夜恶魔不杀人，所以第一天早上没有人死亡。'),
    ] },
    [t('提名')]: { lines: [
      t('白天面板切换为提名投票：依次点击提名者与被提名者座位号进入投票，选错可点击“返回”。'),
      t('今日已提名或已被提名的玩家列于下方，通常不可重复。'),
    ], after: expandSheet },
    [t('投票')]: { lines: [
      t('从提示座位开始依次点击举手玩家（再次点击取消）。额外票数点击“加减票”。'),
      t('底部显示差额与是否上处决台，点击“记下 n 票”完成记录。'),
    ], after: expandSheet },
    [t('处决')]: { lines: [
      t('“处决”页顶部显示处决台对象，下方为今日提名与票数；折叠面板时标题栏同步显示。'),
      t('请点击处决台下方的“处决”按钮。如入夜前尚未处决，点击“入夜”时将再次提示。'),
    ], after: expandSheet },
    [t('计时器')]: { lines: [
      t('左侧显示当前昼夜时长，点击右侧计时器可开始、暂停、归零或设定倒计时。联机时玩家端同步显示。'),
    ] },
    [t('局势和相克')]: { lines: [
      t('“信息”页顶部显示各阵营应有与实有数量及存活人数。'),
      t('下方分类列出相克及提名、投票、处决相关能力与条数。'),
    ], after: openInfo },
    [t('传奇角色')]: { lines: [t('点击 ⊕ 添加传奇角色，点击已选角色可查看能力或移除。')], after: openInfo },
    [t('AI 说书')]: { lines: [
      t('对局中可随时询问 AI（如“生成今晚占卜师信息”），AI 将结合魔典与完整记录作答（需先在 AI 设置中填写 Key）。'),
    ] },
    [t('角色能力')]: { lines: [t('“信息”页底部可查看本剧本全部角色能力。')], after: () => {
      openInfo()
      window.setTimeout(() => document.querySelector('[data-tour="menu.infos"]')?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 400)
    } },
    [t('整局记录')]: { lines: [t('角色分配、标记、死亡、提名与投票均会自动记录。请点击底部“记录”查看。')] },
    [t('记录发言与导出长图')]: { lines: [
      t('点击顶部座位号可筛选该座位记录，再次点击显示全部。'),
      t('下方选择玩家并输入发言内容，点击“记下”。'),
      t('点击右上角“长图”可将完整记录导出为长图。'),
      t('查看后点击右上角 ✕ 关闭，教程自动继续。'),
    ] },
    [t('入夜')]: { lines: [t('白天结束时，点击面板底部“入夜”或上方月亮图标。')] },
    [t('结束、复盘和离开')]: { lines: [
      t('在齿轮菜单点击“开联机房间”，玩家凭房间号入座后夜间可通过“发信息”“让他选”直接发送；结算时点击“结束游戏”选择胜方，结果与复盘将同步至所有玩家。'),
      t('可在右上角齿轮菜单“说书记录”中载入历史对局、查看复盘或生成 AI 复盘长图。'),
      t('点击左上角返回首页，多数操作后可通过底部“撤销”还原。主要流程已完成，可继续了解其他功能。'),
    ] },
  }
  // 拼一句话：手机版的记事本词块在下面，点“收起”只剩大字，直接给玩家看
  const notepadStep = steps.find((s) => s.title === t('给玩家看信息：拼一句话'))
  if (notepadStep) {
    const lines = Object.getOwnPropertyDescriptor(notepadStep, 'lines')?.get
    Object.defineProperty(notepadStep, 'lines', {
      configurable: true,
      get: () => {
        const ipad = lines?.() ?? []
        return [
          t('下方为词块（座位号、恶魔伪装、其他角色及常用词），点击即可插入上方大字区。'),
          ipad[1], ipad[2],
          t('组合完成后点击“收起”仅保留大字展示，避免泄露词块内容。'),
          t('完成后点击右上角 ✕ 关闭，教程自动继续。'),
        ].filter(Boolean)
      },
    })
    notepadStep.cardCorner = 'topTrailing'
  }
  patch[t('直接给座位换角色')] = { lines: [
    t('回到小镇后每张卡片对应一个座位；手机端不直接显示能力，点击角色名可查看。'),
    t('点击卡片左侧角色图标即可更换角色；弹窗点击右上角 ✕ 关闭。'),
  ] }
  for (const step of steps) {
    const p = patch[step.title]
    if (!p) continue
    const { after, ...rest } = p
    if (rest.lines) Object.defineProperty(step, 'lines', { value: rest.lines, writable: true, configurable: true })
    if (rest.targets) step.targets = rest.targets
    if (rest.cardCorner) step.cardCorner = rest.cardCorner
    if (rest.phoneCard) step.phoneCard = rest.phoneCard
    if (after) {
      const prepare = step.prepare
      step.prepare = () => { prepare?.(); after() }
    }
  }
}
