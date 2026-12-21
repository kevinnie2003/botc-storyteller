// 新手教程的演示小镇
import { game, setGame, useGame } from '../game/store'
import { AI_ON } from '../ai/enabled'
import { makeLog } from '../game/log'
import { defaultCharacter, type Character } from '../game/types'
import { team2Int } from '../game/loadScript'
import { dayState, noDraft } from '../game/voting'
import { fillSetupBag, setSetupStep, useSetupFlow, type SetupStep } from '../setup/flowState'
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
    notPresentedGoodCharacters: [],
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
  if (!game().showSetup) setGame({ showSetup: true })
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
  setGame({ showMenu: menu, selectNewReminder: false, showNotepad: false, showConversation: false, showAllCharacterInfos: false })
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
    { title: t('带你完整走一局'), lines: [
      t('这是一局使用《暗流涌动》的 8 人演示，从配版、玩家抽卡一直进行到第二夜。'),
      t('演示不会存档，也不会影响之前的对局，可以随时点“退出教程”。'),
      t('标有“照着做”的步骤，请在圈出的位置操作，也可以点“帮我做”跳过。点“上一步”可以回看。'),
      AI_ON ? t('开始新的一局时，在首页点“开始说书”，从剧本库中搜索，或导入自己的剧本 JSON，也可以用“图片生成”让 AI 识别剧本图片。') : t('开始新的一局时，在首页点“开始说书”，从剧本库中搜索，或导入自己的剧本 JSON。'),
    ], prepare: () => closePanels() },
    { targets: ['menu.gear', 'gear.players'], title: t('先定人数'), lines: [
      t('点右上角的齿轮打开面板（再点一次收起），用 + − 调整玩家人数。'),
      t('演示局已设为 8 人。面板中还有随机分配角色、隐藏阵营颜色、说书记录和设置。'),
    ], prepare: () => closePanels(true) },
    { targets: ['setup.buttons'], title: t('开始配版'), lines: [
      AI_ON ? t('玩家卡片下方有两种配版方式：') : t('玩家卡片下方是配版的按钮：'),
      t('说书人配版：由你选择本局使用的角色，再让玩家抽取。'),
      ...(AI_ON ? [
        t('AI 配版：由 AI 按剧本和人数直接配好，需要先填写 AI Key。'),
        t('角色全部分好后，会多出“AI 补完配版”，由 AI 安排醉酒、干扰项和恶魔伪装。'),
      ] : []),
      t('请点“说书人配版”。'),
    ], prepare: () => closePanels(false, 'setup'), interactive: true, done: () => game().showSetup },
    { targets: ['setup.check', 'setup.deal'], title: t('选角色'), lines: [
      t('点一张牌选中，再点一次取消。标题后面显示已选数量和应有数量：8 人局为 1 恶魔、1 爪牙、1 外来者、5 镇民。'),
      t('同一个角色需要两张时，点最下方的 ⊕。如果想让玩家参与配版，点“玩家盲选”，把设备交给玩家，由他在背面朝上的牌中选择。'),
      t('选够 8 张后，点底部的“玩家开抽”。'),
    ], prepare: () => openSetup('pick'), interactive: true, done: () => game().showSetup && stage() === 'deal', skipLabel: t('帮我配好') },
    { targets: ['deal.seats', 'deal.cards', 'deal.buttons'], title: t('抽卡：第一位玩家'), lines: [
      t('点上方的“1号”，或底部的“1号 开始抽”，选中这名玩家。'),
      t('请 1 号玩家长按一张牌，牌会翻开并显示他的角色。看完后点“下一位”，牌会盖上，再把设备交给下一位玩家。'),
      t('长按上方的号码，可以提前为这个座位指定一张牌，例如安排恶魔的座位。'),
    ], prepare: () => openSetup('deal', true), interactive: true, done: () => (players()[0]?.name ?? '') !== '' },
    { targets: ['deal.seats', 'deal.cards', 'deal.buttons'], title: t('抽卡：其他玩家'), lines: [
      t('其余玩家依次长按一张牌，看完后点“下一位”。号码后面出现 ✓ 表示已经抽好。'),
      t('全部抽完后点“盖牌”，收回设备，再点“确认”回到小镇。不需要逐一抽取时，点“其余随机发”，剩下的座位一次发完。'),
    ], prepare: () => openSetup('deal'), interactive: true, done: () => !game().showSetup && allDealt() },
    { targets: ['card.icon'], title: t('直接给座位换角色'), lines: [
      t('回到小镇后，每张卡片代表一个座位。'),
      t('要更换某个座位的角色，点卡片上的角色图标，在弹出的列表中选择新角色。'),
      t('弹出的面板可以点右上角的 ✕ 关闭，也可以点面板外面关闭。'),
    ], prepare: () => { ensureDealt(); closePanels() } },
    { targets: ['bluffs'], title: t('恶魔伪装'), lines: [
      t('首夜展示给恶魔的三个不在场的善良角色。'),
      AI_ON ? t('点一个格子，在列表中选择角色。使用 AI 补完配版时，AI 会一并选好。') : t('点一个格子，在列表中选择角色。'),
    ], prepare: () => { ensureDealt(); closePanels() } },
    { targets: ['setup.start'], title: t('开始游戏'), lines: [
      t('所有座位都分到角色后，卡片下方会出现“开始游戏”，点击后进入第一夜。齿轮面板中也有这个按钮。'),
      t('分好角色后会自动存档，无需手动保存。请点“开始游戏”。'),
    ], prepare: () => { ensureDealt(); closePanels(false, 'setup') }, interactive: true, done: () => game().gameState !== 0 },
    { targets: ['rightPanel'], title: t('首夜：按顺序唤醒'), lines: [
      t('右侧按顺序列出今晚要唤醒的角色和需要说的话。已死亡的会标出，身上的标签（例如“中毒”）显示在名字下方。顶部可以切换“第一晚”和“其他晚”。'),
      t('已唤醒的变淡并打勾，正在唤醒的带边框。点最下方的“下一个”按顺序唤醒，也可以直接点某一行，都会记入整局记录。不需要唤醒和不在场的角色收在最后，点开才会列出。'),
      t('请点最下方的按钮，唤醒第一个角色。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().allLogs.some((l) => l.type === 2) },
    { targets: ['menu.notepad'], title: t('给玩家看信息：打开记事本'), lines: [
      t('首夜先唤醒爪牙，告诉他们谁是恶魔；再唤醒恶魔，告诉他谁是爪牙，并给他三个不在场的角色作为伪装。这类信息可以用记事本拼好，举给玩家看。'),
      t('夜晚顺序中“爪牙信息”“恶魔信息”两行下方有“写进记事本”，点击后记事本中会按场上情况写好。'),
      t('请点顶栏右边的“记事本”。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().showNotepad },
    { targets: ['notepad.panel'], title: t('给玩家看信息：拼一句话'), lines: [], prepare: () => {
      ensureStarted()
      setGame({ selectNewReminder: false, showMenu: false })
      if (!game().showNotepad) setGame({ showNotepad: true })
    }, interactive: true, freeTaps: true, cardCorner: 'topTrailing',
    // 关掉记事本，就自动进入下一步
    done: () => !game().showNotepad, skipLabel: t('下一步') },
    { targets: ['card.plus'], title: t('加标签'), lines: [
      t('夜里有玩家中毒或醉酒时，给他加上标签。'),
      t('请点 1 号卡片上的 ⊕。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().selectNewReminder },
    { targets: ['tag.panel'], title: t('选一个标签'), lines: [
      t('这里列出本剧本的全部提醒标签，前面的号码和图标表示它来自哪个角色。'),
      t('点一个标签即可加上，正在唤醒的角色的标签排在最前面。不需要时点右上角的 ✕ 关闭。'),
    ], prepare: () => {
      ensureStarted()
      setGame({ showNotepad: false })
      if (!game().selectNewReminder) setGame({ currentSelectedPlayerIDForReminder: 0, selectedReminderIndex: -1, selectNewReminder: true })
    }, interactive: true, done: () => !game().selectNewReminder },
    { targets: ['card.tags'], title: t('移除和倒置标签'), lines: [
      t('标签显示在卡片下方。'),
      t('点标签可以选择“移除”或“倒置”，倒置表示效果暂时失效。'),
      t('操作有误时，点屏幕底部的“撤销”。'),
    ], prepare: () => { ensureStarted(); ensureTagged(); closePanels() } },
    { targets: ['globalTags'], title: t('全局标签'), lines: [
      t('卡片下方的“＋ 全局标签”用于作用于全场的效果，例如传奇角色或特殊规则。添加后显示在最上方，点标签可以移除或倒置。'),
    ], prepare: () => { ensureStarted(); closePanels(false, 'setup') } },
    { targets: ['menu.sun'], title: t('天亮'), lines: [
      t('夜里的事全部完成后，点太阳进入白天。'),
      t('第一夜恶魔不杀人（能力中带 * 的表示首夜不发动），所以第一天早上没有人死亡。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().gameState === 2 },
    { targets: ['rightPanel'], title: t('提名'), lines: [
      t('白天右侧是提名投票面板。先点提名者的号码，再点被提名者的号码，随后进入投票。选错时点“返回”。'),
      t('今天已经提名或被提名过的玩家排在下方，一般不能再次提名或被提名。'),
    ], prepare: () => { goDay(); closePanels(); setGame({ voteDraft: noDraft, nominationPhase: 0, votingPhase: 0 }) }, interactive: true, done: () => game().votingPhase === 1 },
    { targets: ['rightPanel'], title: t('投票'), lines: [
      t('从提示的座位开始，依次点举手的玩家，再点一次可以取消。死亡玩家投票会用掉他的死人票。'),
      t('需要记说书人投票或额外加减票时，点“加减票”展开。'),
      t('底部显示还差几票过半、能否上处决台。点“记下 n 票”记录这次提名。'),
    ], prepare: () => {
      goDay(); closePanels()
      // 上一步点了“帮我做”：替他提名好，直接从投票开始
      if (game().voteDraft.to < 0) setGame({ voteDraft: { from: 0, to: 2, votes: [] }, nominationPhase: 0, votingPhase: 1 })
    }, interactive: true, done: () => game().votingPhase === 2 },
    { targets: ['rightPanel'], title: t('处决'), lines: [
      t('“处决”页最上方显示现在处决台上是谁，下面是今天的提名和票数，记错的可以撤销。再有人提名时点“下一个提名”。'),
      t('处决台那一栏下方有“处决”按钮，效果与点小镇上的座位号相同。请点这个按钮。'),
      t('如果入夜前忘了处决，点“入夜”时会再提醒一次。'),
    ], prepare: () => { goDay(); closePanels(); ensureBlock(); setGame({ votingPhase: 2 }) }, interactive: true,
    done: () => dayState(game().allLogs, game().aliveCount, players().length).executed >= 0 },
    { targets: ['menu.log'], title: t('整局记录'), lines: [
      t('发角色、标签、死亡、提名和投票都会自动记录。请点这个图标，打开整局记录。'),
    ], prepare: () => closePanels(), interactive: true, done: () => game().showConversation },
    { targets: ['log.panel'], title: t('记发言、存长图'), lines: [
      t('顶部一排座位号，点一个只显示和这个座位有关的记录，再点一次显示全部。'),
      t('下方选择一名玩家，输入他说的话后点“记下”，例如他声称的身份。'),
      t('右上角的“存成长图”会把整局记录画成长图，存入相册。'),
      t('看完后点右上角的 ✕ 关闭，教程会自动进入下一步。'),
    ], prepare: () => { closePanels(); setGame({ showConversation: true }) }, interactive: true, freeTaps: true,
    done: () => !game().showConversation, skipLabel: t('下一步') },
    { targets: ['vote.night'], title: t('入夜'), lines: [
      t('一天结束时，点提名投票面板最下方的“入夜”（也可以点顶栏的月亮）。右侧会换成“其他晚”的唤醒顺序。'),
    ], prepare: () => { goDay(); closePanels(); setMobileUI({ sheetExpanded: true }) }, interactive: true, done: () => game().gameState === 3 },
    { targets: ['menu.sun'], title: t('夜里有人死了'), lines: () => [
      t('从第二夜起，恶魔每晚杀死一名玩家。恶魔选择后，给被杀的玩家加上“死亡”标签，演示中已经给{n}号加好。', { n: victimSeat() + 1 }),
      t('点太阳天亮时，确认框会列出挂着“死亡”标签的玩家，选“天亮，{n}号 死亡”即可。', { n: victimSeat() + 1 }),
      t('被僧侣保护、士兵这类情况下玩家不会死亡，此时选“只天亮”。也可以随时点座位号，让玩家死亡或复活。'),
    ], prepare: () => { goNight(); closePanels(); ensureKillTag() }, interactive: true,
    // 选“只天亮”也算做完（被保护没死），不然天亮后卡在这一步
    done: () => game().gameState === 2 },
    { targets: ['menu.gear', 'menu.exit'], title: t('存档、复盘和离开'), lines: [
      t('在齿轮面板中点“开联机房间”：玩家用手机输入房间号入座，夜里在夜晚顺序中点“发信息”“让他选”，信息会直接发到他的手机。'),
      AI_ON ? t('一局结束后，在齿轮面板中点“结束游戏”并选择胜利方。“说书记录”中列出所有对局，可以载入继续，也可以查看复盘、让 AI 生成复盘长图。') : t('一局结束后，在齿轮面板中点“结束游戏”并选择胜利方。“说书记录”中列出所有对局，可以载入继续，也可以查看复盘。'),
      t('左上角的返回箭头回到首页，分好角色的对局都会自动存档。多数操作之后，屏幕底部会出现“撤销”。'),
      AI_ON ? t('主要流程到此结束。还可以继续了解计时器、局势和相克、传奇角色、AI 说书和角色能力。') : t('主要流程到此结束。还可以继续了解计时器、局势和相克、传奇角色和角色能力。'),
    ], prepare: () => closePanels(), branch: t('继续了解') },
    { targets: ['timer'], title: t('计时器'), lines: [
      t('上方显示整局时长和当前白天或夜晚的时长。'),
      t('点计时器可以开始、暂停、归零，或选择几分钟倒计时，选好后立即开始。时间到时会闪红，再点一次归零。开着房间时，玩家手机上会显示大字倒计时。'),
    ], prepare: () => closePanels(), extra: true },
    { targets: ['info', 'extraCare'], title: t('局势和相克'), lines: [
      t('上方是剧本名、各阵营应有和实有的数量、存活人数。'),
      t('下方是一排分类：相克，以及和提名、被提、投票、处决有关的能力，后面写着条数，会按当前阶段自动选中。'),
    ], prepare: () => closePanels(), extra: true },
    { targets: ['fabled'], title: t('传奇角色'), lines: [
      t('点 ⊕ 选择本局使用的传奇角色，点已选的角色可以查看能力或移除。'),
    ], prepare: () => closePanels(), extra: true },
    ...(AI_ON ? [{ targets: ['menu.ai'], title: t('AI 说书'), lines: [
      t('对局中可以随时询问 AI，例如“为占卜师编今晚的信息”“今晚怎么安排”，它会结合魔典和整局记录回答。'),
      t('需要先在设置中填写自己的 AI Key。'),
    ], prepare: () => closePanels(), extra: true }] : []),
    { targets: ['menu.infos'], title: t('角色能力'), lines: [
      t('这里可以查看剧本中全部角色的能力，点右上角的 ✕ 关闭。'),
      t('教程到此结束，祝你带局顺利。'),
    ], prepare: () => closePanels(), extra: true },
  ]
  // 拼一句话这一步：座位号要按这局实际抽到的角色填
  const notepadStep = steps.find((s) => s.title === t('给玩家看信息：拼一句话'))!
  Object.defineProperty(notepadStep, 'lines', {
    get: () => [
      t('左侧是词块：座位号、恶魔伪装、其他角色和常用词，点一下即加入大字区。'),
      t('给爪牙看：点恶魔的座位号{demon}即可。', { demon: demonText() }),
      t('给恶魔看：先点“清空”，再依次点{minions}“是”“爪牙”，然后点恶魔伪装一栏的三个角色。', { minions: minionText() }),
      t('举给玩家看之前，先点下方的“收起”隐藏词块，以免玩家看到伪装和其他角色。'),
      t('用完后点记事本外面关闭，教程会自动进入下一步。'),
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
      t('让玩家用手机接收信息，需要先开一个房间。'),
      t('请打开右上角的齿轮面板，点“开联机房间”。'),
    ], prepare: () => { ensureDealt(); closePanels(true) }, interactive: true, done: () => host().showPanel },
    // 从后面点“上一步”回来时房间已经开着（演示房间不跟着退回去），圈房间号
    { targets: ['room.open', 'room.code'], title: t('开房间'), lines: () => [
      host().code ? t('房间已经开好，房间号显示在上方。') : t('请点“开房间”。'),
      t('演示房间只在本机模拟，不会联网，演示玩家会自动入座和回复。'),
    ], prepare: () => openRoomPanel(undefined, false), interactive: true, done: () => !!host().code },
    { targets: ['room.code', 'room.seats'], title: t('玩家入座'), lines: [
      t('玩家用手机打开联机网址，输入房间号，选择自己的座位并填写昵称。也可以点“复制带房间号的链接”发到群里，玩家点开后无需输入房间号。'),
      t('下方每一行是一个座位，上面是昵称，下面是角色。绿点表示这名玩家的手机在线。'),
      t('“私信”打开与这名玩家的私信，上方是本局的往来记录，下方输入的内容会直接发到他的手机。“发角色”只发给他一人。玩家坐错座位时，点昵称将他移出座位，请他重新选择。全员入座后，房间号会收成一行，点一下即可展开。'),
    ], prepare: () => { openRoomPanel(); ensureSeated() }, cardCorner: compact ? undefined : 'bottomTrailing' },
    { targets: ['room.deal', 'room.dealPage'], title: t('发角色'), lines: [
      t('分好角色后，把角色发到每名玩家的手机上，玩家长按即可查看自己的角色。'),
      t('请点最下方的“发角色到玩家手机”。默认发送魔典上这个座位的角色，也可以为某名玩家另选一个角色。'),
      t('然后点“全部发到玩家手机”。对局中角色发生变化时（例如舞蛇人与恶魔交换），可以只给这名玩家重新发送。'),
    ], prepare: () => { ensureSeated(); openRoomPanel('room.deal') }, interactive: true, done: rolesAllSent, skipLabel: t('帮我发'), autoMini: 'room.dealPage' },
  ]

  const night: TourStep[] = [
    { targets: ['rightPanel', 'draft.sheet'], title: t('首夜：爪牙和恶魔信息'), lines: [
      t('开着房间时，夜晚顺序的每一行下方会多出几个按钮。'),
      t('首夜的“爪牙信息”“恶魔信息”已按场上情况写好：谁是恶魔、谁是爪牙，以及三个伪装角色。'),
      t('请在“爪牙信息”下方点“发到手机…”，确认内容后点“发送”，内容可以修改。恶魔信息的发送方式相同。'),
    ], prepare: () => { ensureRolesSent(); ensureStarted(); closePanels(); expandSheet() }, interactive: true,
    done: () => host().messages.some((m) => m.kind === 'text' && game().playersAssignedCharacters[m.seat]?.team === 'minion'), skipLabel: t('下一步'), autoMini: 'draft.sheet' },
    { targets: ['rightPanel', 'choose.sheet'], title: t('让他选'), lines: () => [
      t('请在{seat}那一行点“让他选”，确认设置后，点最下方的“发给”按钮。', { seat: seatLabel(chooserSeat()) }),
      t('他的手机上会列出座位供他选择，选好的玩家会显示在这一行，并记入整局记录。'),
      t('设置中可以指定选几名玩家、几个角色；玩家和角色都不选时，就是请他输入文字回答，例如失忆者猜测能力。旁边的“发信息”会打开与他的私信。'),
    ], prepare: () => { ensureRolesSent(); ensureStarted(); closePanels(); expandSheet() }, interactive: true,
    done: () => !!lastChoose(chooserSeat()), skipLabel: t('帮我做'), autoMini: 'choose.sheet' },
    { targets: ['rightPanel'], title: t('看他的回应'), lines: () => [
      t('请留意{seat}那一行的状态：他的手机显示出内容后，状态变为“已读，正在选”；选好后显示他选择的座位。', { seat: seatLabel(chooserSeat()) }),
      t('玩家选择的顺序会原样保留，部分能力需要用到这个顺序。'),
      t('演示玩家几秒后会选好，教程随后自动进入下一步。'),
    ], prepare: () => {
      ensureRolesSent(); ensureStarted(); closePanels(); expandSheet()
      const seat = chooserSeat()
      // 跳过了上一步的话，替说书人发一个
      window.setTimeout(() => { if (!lastChoose(seat)) sendChoose(seat, { count: 2 }, '') }, 1300)
    }, done: () => !!lastChoose(chooserSeat())?.picks, skipLabel: t('下一步') },
    { targets: ['rightPanel', 'room.chat'], title: t('把结果发给他'), lines: () => [
      t('请在{seat}那一行点“发信息”，打开与他的私信。', { seat: seatLabel(chooserSeat()) }),
      t('用下方的词块拼出结果，例如“是”或“不是”，也可以直接输入文字，点“发送”后会显示在他的手机上。需要当面展示时，点“展示”以全屏大字显示。'),
      t('发出的内容会记入整局记录，他查看后会显示“已读”。'),
    ], prepare: () => { ensureStarted(); closePanels(); expandSheet() }, interactive: true,
    done: () => {
      const seat = chooserSeat()
      const ask = lastChoose(seat)
      return host().messages.some((m) => m.seat === seat && m.kind === 'text' && (!ask || m.sentAt >= ask.sentAt))
    }, skipLabel: t('下一步'), autoMini: 'room.chat' },
    { targets: ['toasts'], title: t('玩家私信'), lines: [
      t('玩家可以随时在手机上私信说书人、申请发动能力或申请私聊。'),
      t('收到时屏幕顶部会出现一条通知，不影响其他操作，可以点“回复”，也可以稍后处理。同一名玩家连续发送的消息会合并为一条。'),
      t('开着房间时会多出“私信”按钮（手机在底栏，电脑在顶栏右边），红色数字是未读条数。点开后每名玩家一行，点进去即可回复。'),
    ], prepare: () => {
      ensureStarted(); closePanels()
      const p = game().playersAssignedCharacters
      const seat = Math.max(0, p.findIndex((c) => cardIs(c, '僧侣')))
      window.setTimeout(() => demoWhisper(seat, 'text', t('我想私聊一下昨晚的事')), 400)
    } },
  ]

  const end: TourStep = { targets: ['menu.gear', 'menu.exit'], title: t('结束、复盘和离开'), lines: [
    t('一局结束后，在齿轮面板中点“结束游戏”并选择胜利方，每名玩家的手机上都会显示胜负，并可以查看整局时间线。'),
    t('下一局开房间时可以继续使用这个房间，玩家无需重新输入房间号。'),
    AI_ON ? t('齿轮面板中的“说书记录”列出所有对局，可以载入继续，也可以查看复盘、让 AI 生成复盘长图。') : t('齿轮面板中的“说书记录”列出所有对局，可以载入继续，也可以查看复盘。'),
    t('左上角的返回箭头回到首页。多数操作之后，屏幕底部会出现“撤销”。主要流程到此结束，还可以继续了解其他功能。'),
  ], prepare: () => closePanels(), branch: t('继续了解') }

  const intro = byTitle(t('带你完整走一局'))
  const steps: TourStep[] = []
  for (const s of base) {
    if (s.title === t('给玩家看信息：打开记事本')) { steps.push(...night); continue }
    if (s.title === t('给玩家看信息：拼一句话')) continue
    if (s.title === t('存档、复盘和离开')) { steps.push(end); continue }
    steps.push(s)
    if (s.title === t('恶魔伪装')) steps.push(...openPanel)
  }
  if (intro) {
    intro.lines = [
      t('这是一局使用《暗流涌动》的 8 人演示：玩家用手机接收夜里的信息，无需闭眼。从配版、开房间、发角色一直进行到第二夜。'),
      t('演示不会存档，也不会影响之前的对局，可以随时点“退出教程”。'),
      compact ? t('标有“照着做”的步骤，请在圈出的位置操作，也可以点“帮我做”跳过。说明卡片挡住内容时可以拖开，点“上一步”可以回看。') : t('标有“照着做”的步骤，请在圈出的位置操作，也可以点“帮我做”跳过。点“上一步”可以回看。'),
    ]
  }
  const wake = byTitle(t('首夜：按顺序唤醒'))
  if (wake) {
    wake.lines = [
      compact ? t('底部的流程面板按顺序列出今晚要唤醒的角色和需要说的话，点标题栏可以收起或展开。') : t('右侧按顺序列出今晚要唤醒的角色和需要说的话，身上的标签显示在名字下方。'),
      t('玩家无需闭眼，按顺序把信息逐一发到对应玩家的手机上即可。'),
      t('请点最下方的按钮，轮到第一个角色，这一步会记入整局记录。'),
    ]
    const prepare = wake.prepare
    wake.prepare = () => { ensureRolesSent(); prepare?.() }
  }
  const day = byTitle(t('天亮'))
  if (day && Array.isArray(day.lines)) day.lines = [...day.lines, t('夜里的死亡不会立即显示在玩家手机上，天亮后才同步；白天的死亡会立即同步。')]
  // 开着房间时记录页没有“记一句话”那一栏（说书人会当成私信），只讲存长图
  const log = byTitle(t('记发言、存长图'))
  if (log) {
    // 第二行是“记一句话”，开着房间时没有那一栏
    const lines = typeof log.lines === 'function' ? log.lines() : log.lines
    log.title = t('筛选和存成长图')
    Object.defineProperty(log, 'lines', { value: [t('开着房间时这里只能查看：私信、玩家的回复和发到手机的信息都会自动记入。'), lines[0], ...lines.slice(2)], writable: true, configurable: true })
  }
  const killed = byTitle(t('夜里有人死了'))
  if (killed) {
    const lines = killed.lines
    killed.lines = () => [...(typeof lines === 'function' ? lines() : lines), t('新的一晚开始时，上一晚未回应的选人和发动能力会从玩家手机上自动收回。')]
  }
  return steps
}

/** 手机版的教程：位置和说法不一样的步骤换掉文字，要用信息页、流程面板的步骤先把它们打开 */
function applyPhone(steps: TourStep[]) {
  const openInfo = () => window.setTimeout(() => setMobileUI({ info: true }), 50)
  const expandSheet = () => setMobileUI({ sheetExpanded: true })
  const patch: Record<string, Partial<TourStep> & { after?: () => void }> = {
    [t('带你完整走一局')]: { lines: [
      t('这是一局使用《暗流涌动》的 8 人演示，从配版、玩家抽卡一直进行到第二夜。'),
      t('演示不会存档，也不会影响之前的对局，可以随时点“退出教程”。'),
      t('标有“照着做”的步骤，请在圈出的位置操作，也可以点“帮我做”跳过。说明卡片挡住内容时可以拖开，点“上一步”可以回看。'),
    ] },
    [t('先定人数')]: { lines: [
      t('点右上角的齿轮打开面板（再点一次收起），用 + − 调整玩家人数。'),
      t('演示局已设为 8 人。面板中还有随机分配角色、隐藏阵营颜色、说书记录和设置。'),
    ] },
    [t('开始配版')]: { lines: [
      t('卡片下方有两种配版方式：'),
      AI_ON ? t('说书人配版：由你选择本局使用的角色，再让玩家抽取。AI 配版：由 AI 直接配好，需要先填写 AI Key。角色全部分好后，会多出“AI 补完配版”，安排醉酒、干扰项和恶魔伪装。') : t('说书人配版：由你选择本局使用的角色，再让玩家抽取。'),
      t('请点“说书人配版”。'),
    ] },
    [t('选角色')]: { lines: [
      t('点一张牌选中，再点一次取消。8 人局为 1 恶魔、1 爪牙、1 外来者、5 镇民，同一个角色需要两张时点 ⊕。'),
      t('如果想让玩家参与配版，点“玩家盲选”，把手机交给玩家。选够 8 张后，点底部的“玩家开抽”。'),
    ], phoneCard: 'middle' },
    [t('抽卡：第一位玩家')]: { lines: [
      t('点上方的“1号”选中这名玩家，请他长按一张牌，牌会翻开并显示他的角色。看完后点“下一位”，牌会盖上，再把手机交给下一位玩家。'),
      t('长按号码可以提前为这个座位指定一张牌。说明卡片挡住牌时，点“收起”。'),
    ], cardCorner: 'bottomLeading' },
    [t('抽卡：其他玩家')]: { lines: [
      t('其余玩家依次长按一张牌，看完后点“下一位”。号码后面出现 ✓ 表示已经抽好。'),
      t('全部抽完后点“盖牌”，收回设备，再点“确认”回到小镇。不需要逐一抽取时，点“其余随机发”，剩下的座位一次发完。'),
    ], phoneCard: 'middle' },
    [t('直接给座位换角色')]: { lines: [
      t('回到小镇后，每张卡片代表一个座位。点卡片左边的角色图标，在弹出的列表中选择新角色即可更换。'),
      t('弹出的面板都可以点右上角的 ✕ 关闭。'),
    ] },
    [t('恶魔伪装')]: { lines: [
      t('底部“信息”页中有恶魔伪装：首夜展示给恶魔的三个不在场的善良角色。'),
      AI_ON ? t('点一个格子选择角色。使用 AI 补完配版时，AI 会一并选好。') : t('点一个格子选择角色。'),
    ], after: openInfo },
    [t('开始游戏')]: { lines: [
      t('所有座位都分到角色后，卡片下方会出现“开始游戏”，点击后进入第一夜。齿轮面板中也有这个按钮。'),
      t('分好角色后会自动存档。请点“开始游戏”。'),
    ] },
    [t('首夜：按顺序唤醒')]: { lines: [
      t('底部的流程面板按顺序列出今晚要唤醒的角色和需要说的话，点标题栏可以收起或展开。'),
      t('已唤醒的变淡并打勾，正在唤醒的带边框，身上的标签显示在名字下方。点最下方的“下一个”按顺序唤醒，也可以直接点某一行，都会记入整局记录。'),
      t('请点最下方的按钮，唤醒第一个角色。'),
    ], after: expandSheet },
    [t('给玩家看信息：打开记事本')]: { lines: [
      t('首夜先唤醒爪牙，告诉他们谁是恶魔；再唤醒恶魔，告诉他谁是爪牙和三个伪装角色。这类信息可以用记事本拼好，举给玩家看。'),
      t('夜晚顺序中“爪牙信息”“恶魔信息”两行下方有“写进记事本”，点击后记事本中会按场上情况写好。'),
      t('请点底部的“记事本”。'),
    ] },
    [t('选一个标签')]: { phoneCard: 'middle' },
    [t('加标签')]: { lines: [t('夜里有玩家中毒或醉酒时，给他加上标签。请点 1 号卡片上的 ⊕。')] },
    [t('移除和倒置标签')]: { lines: [
      t('标签显示在卡片下方，点标签可以选择“移除”或“倒置”。'),
      t('操作有误时，点屏幕下方出现的“撤销”。'),
    ] },
    [t('全局标签')]: { after: () => scrollTown('setup') },
    [t('天亮')]: { lines: [
      t('夜里的事全部完成后，点上方的太阳进入白天。'),
      t('第一夜恶魔不杀人，所以第一天早上没有人死亡。'),
    ] },
    [t('提名')]: { lines: [
      t('白天流程面板换成提名投票。先点提名者的号码，再点被提名者的号码，随后进入投票。选错时点“返回”。'),
      t('今天已经提名或被提名过的玩家排在下方，一般不能再次提名或被提名。'),
    ], after: expandSheet },
    [t('投票')]: { lines: [
      t('从提示的座位开始，依次点举手的玩家，再点一次可以取消。需要额外加减票时点“加减票”。'),
      t('底部显示还差几票过半、能否上处决台。点“记下 n 票”记录这次提名。'),
    ], after: expandSheet },
    [t('处决')]: { lines: [
      t('“处决”页最上方显示现在处决台上是谁，下面是今天的提名和票数。收起面板时，标题栏上也会显示。'),
      t('处决台那一栏下方有“处决”按钮，请点这个按钮。入夜前忘了处决时，点“入夜”会再提醒一次。'),
    ], after: expandSheet },
    [t('计时器')]: { lines: [
      t('左侧显示当前白天或夜晚的时长。点右侧的计时器可以开始、暂停、归零，或选择几分钟倒计时。开着房间时，玩家手机上会显示大字倒计时。'),
    ] },
    [t('局势和相克')]: { lines: [
      t('“信息”页最上方是各阵营应有和实有的数量、存活人数。'),
      t('下方一排分类列出相克，以及和提名、投票、处决有关的能力，后面写着条数。'),
    ], after: openInfo },
    [t('传奇角色')]: { lines: [t('点 ⊕ 选择本局使用的传奇角色，点已选的角色可以查看能力或移除。')], after: openInfo },
    [t('AI 说书')]: { lines: [
      t('对局中可以随时询问 AI，例如“为占卜师编今晚的信息”，它会结合魔典和整局记录回答。需要先在设置中填写 AI Key。'),
    ] },
    [t('角色能力')]: { lines: [t('“信息”页最下方可以查看剧本中全部角色的能力。')], after: () => {
      openInfo()
      window.setTimeout(() => document.querySelector('[data-tour="menu.infos"]')?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 400)
    } },
    [t('整局记录')]: { lines: [t('发角色、标签、死亡、提名和投票都会自动记录。请点底部的“记录”，打开整局记录。')] },
    [t('记发言、存长图')]: { lines: [
      t('顶部一排座位号，点一个只显示和这个座位有关的记录，再点一次显示全部。'),
      t('下方选择一名玩家，输入他说的话后点“记下”。'),
      t('右上角的“长图”会把整局记录画成一张长图。'),
      t('看完后点右上角的 ✕ 关闭，教程会自动进入下一步。'),
    ] },
    [t('入夜')]: { lines: [t('一天结束时，点提名投票面板最下方的“入夜”（也可以点上方的月亮）。')] },
    [t('存档、复盘和离开')]: { lines: [
      t('在齿轮面板中点“开联机房间”：玩家用手机输入房间号入座，夜里在夜晚顺序中点“发信息”“让他选”，信息会直接发到他的手机。一局结束后，在齿轮面板中点“结束游戏”并选择胜利方，结果和复盘会发到每名玩家的手机上。'),
      AI_ON ? t('齿轮面板中的“说书记录”列出所有对局，可以载入继续，也可以查看复盘、让 AI 生成复盘长图。') : t('齿轮面板中的“说书记录”列出所有对局，可以载入继续，也可以查看复盘。'),
      t('左上角的返回箭头回到首页。多数操作之后，屏幕下方会出现“撤销”。主要流程到此结束，还可以继续了解其他功能。'),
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
          t('下方是词块：座位号、恶魔伪装、其他角色和常用词，点一下即加入上方的大字区。'),
          ipad[1], ipad[2],
          t('拼好后点“收起”，只保留大字，再举给玩家看，以免他看到词块。'),
          t('用完后点右上角的 ✕ 关闭，教程会自动进入下一步。'),
        ].filter(Boolean)
      },
    })
    notepadStep.cardCorner = 'topTrailing'
  }
  patch[t('直接给座位换角色')] = { lines: [
    t('回到小镇后，每张卡片代表一个座位。手机上的卡片不显示能力，点角色名即可查看。'),
    t('要更换角色，点卡片左边的角色图标，在弹出的列表中选择新角色。弹出的面板都可以点右上角的 ✕ 关闭。'),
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
