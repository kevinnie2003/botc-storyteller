// 新手教程的演示小镇，对应 iPad 版 StoryTellerView 里“新手教程的演示小镇”那一段
import { game, setGame } from '../game/store'
import { makeLog } from '../game/log'
import { defaultCharacter, type Character } from '../game/types'
import { team2Int } from '../game/loadScript'
import { dayState, noDraft } from '../game/voting'
import { fillSetupBag, setSetupStep, useSetupFlow, type SetupStep } from '../setup/flowState'
import { settings, useSettings } from '../settings/store'
import type { TourStep } from './TourOverlay'
import { isCompact } from '../ui/compact'
import { setMobileUI } from '../mobile/uiStore'
import { openRoom, roleInfo, sendChoose, sendRoles, useHost } from '../net/host'
import { closeOrderSheets } from '../online/OrderActions'
import { demoSeatAll, demoWhisper } from '../net/demoRoom'
import { normalizeRoleId } from '../game/officialRoles'
import { cardIs } from '../game/rules'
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
    // iPad 版是 scrollTo("demo.top", .top) / scrollTo(配版按钮, .bottom)：也就是滚到最上面 / 最下面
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
      t('这是一个用《暗流涌动》开的 8 人演示局，从配版、玩家抽卡一直走到夜里。'),
      t('演示不会存档，也不会影响你的上一局，随时可以点“退出教程”。'),
      t('有“照着做”的步骤，请直接在圈出来的地方操作；不想动手就点“帮我做”。'),
      t('开新局时：开始页点“开始游戏”，在剧本库里搜，或者打开自己的剧本 JSON，也可以用“图片生成剧本”让 AI 读剧本图。'),
    ], prepare: () => closePanels() },
    { targets: ['menu.gear', 'gear.players'], title: t('先定人数'), lines: [
      t('点左边的齿轮打开面板（再点一下收起），用 + − 调玩家人数。'),
      t('演示局已经是 8 人。面板里还有随机分配角色、隐藏阵营颜色、存档和设置。'),
    ], prepare: () => closePanels(true) },
    { targets: ['setup.buttons'], title: t('开始配版'), lines: [
      t('玩家卡片下面有两种配版方式：'),
      t('说书人配版：自己选这局用哪些角色，再让玩家抽。'),
      t('AI 配版：让 AI 按剧本和人数直接配好（要先填 AI Key）。'),
      t('角色都发好后会多一个“AI 补完配版”，让 AI 安排醉酒、干扰项、恶魔伪装。'),
      t('现在点“说书人配版”。'),
    ], prepare: () => closePanels(false, 'setup'), interactive: true, done: () => game().showSetup },
    { targets: ['setup.check', 'setup.deal'], title: t('选角色'), lines: [
      t('点一下牌选中，再点一下取消。标题后面写着选了几张、应有几张：8 人局是 1 恶魔、1 爪牙、1 外来者、5 镇民。'),
      t('要放两张同样的角色就点最下面的 ⊕。想让玩家参与配版，点“玩家盲选”，把设备递给他，让他在背面朝上的牌里点。'),
      t('选够 8 张后点右下角的“玩家开抽”。'),
    ], prepare: () => openSetup('check'), interactive: true, done: () => game().showSetup && stage() === 'deal', skipLabel: t('帮我配好') },
    { targets: ['deal.seats', 'deal.cards', 'deal.buttons'], title: t('抽卡：第一位玩家'), lines: [
      t('点右边列表里的“1号”，或者底下的“1号 开始抽”，选中他。'),
      t('然后让 1 号长按一张牌，牌会翻开，显示他的角色。看完点“下一位”，牌会盖上，再把 iPad 传过去。'),
      t('长按列表里的号码，可以提前给这个座位指定一张牌，比如想让恶魔坐在某个位置。'),
    ], prepare: () => openSetup('deal', true), interactive: true, done: () => (players()[0]?.name ?? '') !== '' },
    { targets: ['deal.seats', 'deal.cards', 'deal.buttons'], title: t('抽卡：其他玩家'), lines: [
      t('其他人照样：长按一张牌，看完点“下一位”。号码后面变成 ✓ 就是抽好了。'),
      t('全部抽完后点“盖牌”，收回设备，再点“确认”回到小镇。不想逐个抽，就点“其余随机发”，剩下的人一次发完。'),
    ], prepare: () => openSetup('deal'), interactive: true, done: () => !game().showSetup && allDealt() },
    { targets: ['card.icon'], title: t('直接给座位换角色'), lines: [
      t('回到小镇，每张卡片就是一个座位。'),
      t('要改某个座位的角色，点卡片右上角的头像，在弹出的列表里点一下新角色。'),
      t('这类弹出的面板，点右上角的 ✕ 或者点外面关闭。'),
    ], prepare: () => { ensureDealt(); closePanels() } },
    { targets: ['bluffs'], title: t('恶魔伪装'), lines: [
      t('首夜给恶魔看的三个不在场的善良角色。'),
      t('点一个格子，在列表里选角色。用 AI 补完配版的话，AI 会帮你选好。'),
    ], prepare: () => { ensureDealt(); closePanels() } },
    { targets: ['setup.start'], title: t('开始游戏'), lines: [
      t('所有人都有角色后，卡片下面会出现“开始游戏”，点了进入第一夜。齿轮面板里也有。'),
      t('分好角色就会自动存档，不用手动保存。现在点“开始游戏”。'),
    ], prepare: () => { ensureDealt(); closePanels(false, 'setup') }, interactive: true, done: () => game().gameState !== 0 },
    { targets: ['rightPanel'], title: t('首夜：按顺序唤醒'), lines: [
      t('右边按顺序列出今晚要唤醒的角色和该说的话，已死亡的会标出来。顶部可以切换“第一晚”“其他晚”。'),
      t('已唤醒的会变淡并打勾，正在唤醒的有边框。点最下面的“下一个”按顺序唤醒，也可以直接点某一行，都会记进整局记录。'),
      t('现在点最下面的按钮，唤醒第一个角色。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().allLogs.some((l) => l.type === 2) },
    { targets: ['menu.notepad'], title: t('给玩家看信息：打开记事本'), lines: [
      t('首夜先唤醒爪牙，告诉他们谁是恶魔；再唤醒恶魔，告诉他谁是爪牙，再给他三个不在场的角色当伪装。这种时候用记事本拼出来举给玩家看。'),
      t('点左边的记事本图标。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().showNotepad },
    { targets: ['notepad.panel'], title: t('给玩家看信息：拼一句话'), lines: [], prepare: () => {
      ensureStarted()
      setGame({ selectNewReminder: false, showMenu: false })
      if (!game().showNotepad) setGame({ showNotepad: true })
    }, interactive: true, freeTaps: true, cardCorner: 'topTrailing',
    // 关掉记事本，就自动进入下一步
    done: () => !game().showNotepad, skipLabel: t('下一步') },
    { targets: ['card.plus'], title: t('加标签'), lines: [
      t('夜里有人中毒、醉酒，就给他挂标签。'),
      t('点 1 号卡片上的 ⊕。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().selectNewReminder },
    { targets: ['tag.panel'], title: t('选一个标签'), lines: [
      t('这里是这个剧本所有的提醒标签，前面的号码和图标是它来自哪个角色。'),
      t('点一个标签就会加上。正在唤醒的角色，标签排在最前面。不加就点右上角的 ✕。'),
    ], prepare: () => {
      ensureStarted()
      setGame({ showNotepad: false })
      if (!game().selectNewReminder) setGame({ currentSelectedPlayerIDForReminder: 0, selectedReminderIndex: -1, selectNewReminder: true })
    }, interactive: true, done: () => !game().selectNewReminder },
    { targets: ['card.tags'], title: t('移除和倒置标签'), lines: [
      t('标签显示在卡片下方。'),
      t('点标签，选“移除”或“倒置”。倒置可以表示效果暂时失效。'),
      t('点错了就点屏幕底部的“撤销”。'),
    ], prepare: () => { ensureStarted(); ensureTagged(); closePanels() } },
    { targets: ['globalTags'], title: t('全局标签'), lines: [
      t('左边这一栏给全场的效果挂标签。点 ⊕ 添加，点标签可以移除或倒置。'),
    ], prepare: () => { ensureStarted(); closePanels() } },
    { targets: ['menu.sun'], title: t('天亮'), lines: [
      t('夜里的事都做完了，点太阳天亮。'),
      t('第一夜恶魔不杀人（能力里带 * 的表示首夜不发动），所以第一天早上没有人死。'),
    ], prepare: () => { ensureStarted(); closePanels() }, interactive: true, done: () => game().gameState === 2 },
    { targets: ['rightPanel'], title: t('提名'), lines: [
      t('白天右边是投票面板。先点提名者的号码，再点被提名者的号码，点完就开始投票。点错了按“返回”。'),
      t('今天提名过、被提名过的人会分到下面，一般不能再来一次。'),
    ], prepare: () => { goDay(); closePanels(); setGame({ voteDraft: noDraft, nominationPhase: 0, votingPhase: 0 }) }, interactive: true, done: () => game().votingPhase === 1 },
    { targets: ['rightPanel'], title: t('投票'), lines: [
      t('从提示的座位开始，逐个点举手的人，再点一下取消。死人投票会用掉他的死人票。'),
      t('底下写着还差几票过半、会不会上处决台。点“记下几票”记下这次提名。'),
    ], prepare: () => {
      goDay(); closePanels()
      // 上一步点了“帮我做”：替他提名好，直接从投票开始
      if (game().voteDraft.to < 0) setGame({ voteDraft: { from: 0, to: 2, votes: [] }, nominationPhase: 0, votingPhase: 1 })
    }, interactive: true, done: () => game().votingPhase === 2 },
    { targets: ['rightPanel'], title: t('处决'), lines: [
      t('“处决”页最上面写着现在处决台上是谁，下面是今天的提名和票数，点错了可以撤销。再有人提名就点“下一个提名”。'),
      t('要处决谁，就点一下他的座位号让他死亡，白天处决和夜里被杀都是这样标记。'),
    ], prepare: () => { goDay(); closePanels(); ensureVoted(); setGame({ votingPhase: 2 }) } },
    { targets: ['timer'], title: t('计时器'), lines: [
      t('上面是整局和当前白天或夜晚的时长。'),
      t('点一下计时器：开始、暂停、归零，或者选几分钟倒计时，选好直接开始。时间到会闪红，再点一下归零。'),
    ], prepare: () => closePanels() },
    { targets: ['info', 'extraCare'], title: t('局势和相克'), lines: [
      t('上面是剧本名、各阵营应有和实有的数量、存活人数。'),
      t('下面自动列出相克规则，以及和提名、被提、投票、处决有关的能力，点顶部切换。'),
    ], prepare: () => closePanels() },
    { targets: ['fabled'], title: t('传奇角色'), lines: [
      t('点 ⊕ 选这局用的传奇角色，点已选的可以查看能力或移除。'),
    ], prepare: () => closePanels() },
    { targets: ['menu.ai'], title: t('AI 说书'), lines: [
      t('局中随时问 AI，比如“给占卜师编今晚的信息”“今晚怎么安排”，它会结合魔典和整局记录回答。'),
      t('要先在设置里填好自己的 AI Key。'),
    ], prepare: () => closePanels() },
    { targets: ['menu.infos'], title: t('角色能力'), lines: [
      t('这里能看到剧本里所有角色的能力，点右上角的 ✕ 关闭。'),
    ], prepare: () => closePanels() },
    { targets: ['menu.log'], title: t('整局记录'), lines: [
      t('发角色、标签、死亡、提名投票都会自动记下来。点这个图标打开看看。'),
    ], prepare: () => closePanels(), interactive: true, done: () => game().showConversation },
    { targets: ['log.panel'], title: t('记发言、存长图'), lines: [
      t('下面选一个玩家，输入他说的话点“记下”，就会记进去，比如他声称的身份。'),
      t('右上角“存成长图”：确认后把整局记录画成一张长图存进相册。'),
      t('看完点右上角的 ✕ 关闭，会自动进入下一步。'),
    ], prepare: () => { closePanels(); setGame({ showConversation: true }) }, interactive: true, freeTaps: true,
    done: () => !game().showConversation, skipLabel: t('下一步') },
    { targets: ['vote.night'], title: t('入夜'), lines: [
      t('一天结束，点提名投票面板最下面的“入夜”（左上角的月亮也可以）。右边会换成“其他晚”的唤醒顺序。'),
    ], prepare: () => { goDay(); closePanels(); setMobileUI({ sheetExpanded: true }) }, interactive: true, done: () => game().gameState === 3 },
    { targets: ['card.number'], title: t('夜里有人死了'), lines: [
      t('从第二夜开始恶魔每晚杀一个人。'),
      settings().confirmDeath
        ? t('点一下被杀那人的座位号，在弹出的确认框里点“确定”，他就死了，卡片会变暗。复活也是一样。')
        : t('点一下被杀那人的座位号，他就死了，卡片会变暗。再点一下就复活。'),
      t('设置里可以开关确认框。试试让 1 号死亡，天亮时就宣布他的死讯。'),
    ], prepare: () => { goNight(); closePanels() }, interactive: true, done: () => game().playersIsAlive.includes(false) },
    { targets: ['menu.gear', 'menu.exit'], title: t('存档、复盘和离开'), lines: [
      t('齿轮面板里的“说书人联机”可以开房间：玩家用手机输入房间号入座，夜里在夜晚顺序里点“发信息”“让他选”，信息直接发到他手机上。一局打完，在齿轮面板里点“结束游戏”选胜利方，结果和复盘会发到每个人手机上。'),
      t('齿轮面板里的“存档”能看到所有局，可以载入继续；点“复盘”看整局时间线，还能让 AI 生成复盘长图发给玩家。'),
      t('左下角的返回箭头回到开始页。分好角色的局都会自动存档。'),
      t('大部分操作之后屏幕底部会出现“撤销”，点错了不用慌。教程到这里结束，祝你带局顺利。'),
    ], prepare: () => closePanels() },
  ]
  // 拼一句话这一步：座位号要按这局实际抽到的角色填
  const notepadStep = steps.find((s) => s.title === t('给玩家看信息：拼一句话'))!
  Object.defineProperty(notepadStep, 'lines', {
    get: () => [
      t('左边是词块：座位号、恶魔伪装、其他角色、常用词，点一下就加到大字区。'),
      t('给爪牙看：点恶魔的座位号{demon}就够了。', { demon: demonText() }),
      t('给恶魔看：点“清空”，再依次点{minions}“是”“爪牙”，再点恶魔伪装那一栏的三个角色。', { minions: minionText() }),
      t('举给玩家看之前，先点下面的“收起”把左边的词块藏起来，免得他看到伪装和其他角色。'),
      t('用完点一下记事本外面关闭，会自动进入下一步。'),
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

/** 打开“说书人联机”面板；open 为 false 时只打开面板，房间留给说书人自己开 */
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
      t('玩家用手机接收信息，要先开一个房间。'),
      compact ? t('打开右上角的齿轮面板，点“说书人联机”。') : t('打开左边的齿轮面板，点“说书人联机”。'),
    ], prepare: () => { ensureDealt(); closePanels(true) }, interactive: true, done: () => host().showPanel },
    { targets: ['room.open'], title: t('开房间'), lines: [
      t('点“开房间”。'),
      t('演示里的房间是假的，不会连网，几个演示玩家会自己入座、回复。'),
    ], prepare: () => openRoomPanel(undefined, false), interactive: true, done: () => !!host().code },
    { targets: ['room.code', 'room.seats'], title: t('玩家入座'), lines: [
      t('玩家用手机打开联机网址，输入房间号，选自己的座位、写个昵称。可以点“复制带房间号的链接”发到群里，点开就不用输房间号。'),
      t('下面每一行是一个座位：上面是昵称，下面是角色。绿点表示他的手机连着。'),
      t('“私信”打开和他的私信：上面是你们这一局的往来，下面写了直接发到他手机。“发角色”只给他一个人发。坐错位置就点昵称，把他移出座位，让他重新选。人坐齐了，房间号会收成一行，点一下展开。'),
    ], prepare: () => { openRoomPanel(); ensureSeated() }, cardCorner: compact ? undefined : 'bottomTrailing' },
    { targets: ['room.deal', 'room.dealPage'], title: t('发角色'), lines: [
      t('分好角色后，把角色发到每个人的手机上，玩家长按就能看自己的角色。'),
      t('点最下面的“发角色到玩家手机”，默认每个人手机上显示魔典上他拿的那张牌，也可以给某个人另挑一个。'),
      t('再点“全部发到玩家手机”。中途角色变了（比如舞蛇人和恶魔换了），可以只给那个人重发。'),
    ], prepare: () => { ensureSeated(); openRoomPanel('room.deal') }, interactive: true, done: rolesAllSent, skipLabel: t('帮我发'), autoMini: 'room.dealPage' },
  ]

  const night: TourStep[] = [
    { targets: ['rightPanel', 'draft.sheet'], title: t('首夜：爪牙和恶魔信息'), lines: [
      t('开着房间时，夜晚顺序的每一行下面多了几个按钮。'),
      t('首夜的“爪牙信息”“恶魔信息”已经按场上的情况写好了：谁是恶魔、谁是爪牙、三个伪装。'),
      t('在“爪牙信息”下面点“发到手机…”，看一眼写好的内容，可以改，再点“发送”。恶魔信息也一样。'),
    ], prepare: () => { ensureRolesSent(); ensureStarted(); closePanels(); expandSheet() }, interactive: true,
    done: () => host().messages.some((m) => m.kind === 'text' && game().playersAssignedCharacters[m.seat]?.team === 'minion'), skipLabel: t('下一步'), autoMini: 'draft.sheet' },
    { targets: ['rightPanel', 'choose.sheet'], title: t('让他选'), lines: () => [
      t('找到{seat}那一行，点“让他选”，看一眼设置，再点最下面的“发给”按钮。', { seat: seatLabel(chooserSeat()) }),
      t('他手机上会出现座位让他点，选好的人会显示在这一行，也会记进整局记录。'),
      t('设置里能选几名玩家、几个角色，人和角色都不选就是让他打字回答，比如失忆者猜能力。旁边的“发信息”打开和他的私信，写一句话发给他。'),
    ], prepare: () => { ensureRolesSent(); ensureStarted(); closePanels(); expandSheet() }, interactive: true,
    done: () => !!lastChoose(chooserSeat()), skipLabel: t('帮我做'), autoMini: 'choose.sheet' },
    { targets: ['rightPanel'], title: t('看他的回应'), lines: () => [
      t('看{seat}那一行的状态：他手机上一显示出来，就变成“已读，正在选”；选好了变成“选了几号”。', { seat: seatLabel(chooserSeat()) }),
      t('玩家点的顺序会照原样给你，有些能力顺序有用。'),
      t('演示玩家几秒后就会选好，选好自动进入下一步。'),
    ], prepare: () => {
      ensureRolesSent(); ensureStarted(); closePanels(); expandSheet()
      const seat = chooserSeat()
      // 跳过了上一步的话，替说书人发一个
      window.setTimeout(() => { if (!lastChoose(seat)) sendChoose(seat, { count: 2 }, '') }, 1300)
    }, done: () => !!lastChoose(chooserSeat())?.picks, skipLabel: t('下一步') },
    { targets: ['rightPanel', 'room.chat'], title: t('把结果发给他'), lines: () => [
      t('在{seat}那一行点“发信息”，会打开和他的私信。', { seat: seatLabel(chooserSeat()) }),
      t('用下面的词块拼好结果，比如“是”或者“不是”，也可以直接打字，点“发送”，他手机上就会显示这句话。想当面举给人看，就点“展示”，全屏大字。'),
      t('发出去的会记进整局记录，他看过了会显示“已读”。'),
    ], prepare: () => { ensureStarted(); closePanels(); expandSheet() }, interactive: true,
    done: () => {
      const seat = chooserSeat()
      const ask = lastChoose(seat)
      return host().messages.some((m) => m.seat === seat && m.kind === 'text' && (!ask || m.sentAt >= ask.sentAt))
    }, skipLabel: t('下一步'), autoMini: 'room.chat' },
    { targets: ['toasts'], title: t('玩家私信'), lines: [
      t('玩家可以随时在手机上私信你、申请发动能力或者申请私聊。'),
      t('来了会在屏幕顶上出现一条通知，不挡你操作，可以点“回复”，也可以等一会儿。同一个人连发的会合并成一条。'),
      t('开着房间时多了一个“私信”按钮（手机在底栏，电脑在左边），红色数字是没看的条数，点开每个人一行，点进去就能回。'),
    ], prepare: () => {
      ensureStarted(); closePanels()
      const p = game().playersAssignedCharacters
      const seat = Math.max(0, p.findIndex((c) => cardIs(c, '僧侣')))
      window.setTimeout(() => demoWhisper(seat, 'text', t('我想私聊一下，昨晚的事')), 400)
    } },
  ]

  const end: TourStep = { targets: ['menu.gear', 'menu.exit'], title: t('结束、复盘和离开'), lines: [
    t('一局打完，在齿轮面板里点“结束游戏”选胜利方，每个人的手机上都会显示谁赢谁输，还能看整局的时间线。'),
    t('下一局开房间时可以接着用这个房间，玩家不用重新输房间号。'),
    t('齿轮面板里的“存档”能看到所有局，可以载入继续，也能看复盘、让 AI 生成复盘长图。'),
    compact ? t('左上角的返回箭头回到开始页。点错了就点屏幕底部的“撤销”。教程到这里结束，祝你带局顺利。') : t('左下角的返回箭头回到开始页。点错了就点屏幕底部的“撤销”。教程到这里结束，祝你带局顺利。'),
  ], prepare: () => closePanels() }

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
      t('这是一个用《暗流涌动》开的 8 人演示局：玩家用手机接收夜里的信息，不用闭眼。从配版、开房间、发角色一直走到夜里。'),
      t('演示不会存档，也不会影响你的上一局，随时可以点“退出教程”。'),
      compact ? t('有“照着做”的步骤，请直接在圈出来的地方操作；不想动手就点“帮我做”。说明卡片挡住了可以拖开。') : t('有“照着做”的步骤，请直接在圈出来的地方操作；不想动手就点“帮我做”。'),
    ]
  }
  const wake = byTitle(t('首夜：按顺序唤醒'))
  if (wake) {
    wake.lines = [
      compact ? t('底部的流程面板按顺序列出今晚要唤醒的角色和该说的话，点标题栏可以收起和拉起。') : t('右边按顺序列出今晚要唤醒的角色和该说的话，已死亡的会标出来。'),
      t('玩家不用闭眼，你照着顺序一个一个把信息发到他的手机上就行。'),
      t('现在点最下面的按钮，轮到第一个角色，会记进整局记录。'),
    ]
    const prepare = wake.prepare
    wake.prepare = () => { ensureRolesSent(); prepare?.() }
  }
  const day = byTitle(t('天亮'))
  if (day && Array.isArray(day.lines)) day.lines = [...day.lines, t('夜里死的人不会马上显示在玩家手机上，天亮后才同步；白天的死亡马上同步。')]
  // 开着房间时记录页没有“记一句话”那一栏（说书人会当成私信），只讲存长图
  const log = byTitle(t('记发言、存长图'))
  if (log) {
    const rest = (typeof log.lines === 'function' ? log.lines() : log.lines).slice(1)
    log.title = t('存成长图')
    Object.defineProperty(log, 'lines', { value: [t('开着房间时这里只看不写：私信、玩家的回复、发到手机的信息都会自动记进来。'), ...rest], writable: true, configurable: true })
  }
  const killed = byTitle(t('夜里有人死了'))
  if (killed && Array.isArray(killed.lines)) killed.lines = [...killed.lines, t('新的一晚开始时，上一晚没回的选人、发动能力会从玩家手机上自动收回。')]
  return steps
}

/** 手机版的教程：位置和说法不一样的步骤换掉文字，要用信息页、流程面板的步骤先把它们打开 */
function applyPhone(steps: TourStep[]) {
  const openInfo = () => window.setTimeout(() => setMobileUI({ info: true }), 50)
  const expandSheet = () => setMobileUI({ sheetExpanded: true })
  const patch: Record<string, Partial<TourStep> & { after?: () => void }> = {
    [t('带你完整走一局')]: { lines: [
      t('这是一个用《暗流涌动》开的 8 人演示局，从配版、玩家抽卡一直走到夜里。'),
      t('演示不会存档，也不会影响你的上一局，随时可以点“退出教程”。'),
      t('有“照着做”的步骤，请直接在圈出来的地方操作；不想动手就点“帮我做”。说明卡片挡住了可以拖开。'),
    ] },
    [t('先定人数')]: { lines: [
      t('点右上角的齿轮打开面板（再点一下收起），用 + − 调玩家人数。'),
      t('演示局已经是 8 人。面板里还有随机分配角色、隐藏阵营颜色、存档和设置。'),
    ] },
    [t('开始配版')]: { lines: [
      t('卡片下面有两种配版方式：'),
      t('说书人配版：自己选这局用哪些角色，再让玩家抽。AI 配版：让 AI 直接配好（要先填 AI Key）。角色都发好后会多一个“AI 补完配版”，安排醉酒、干扰项、恶魔伪装。'),
      t('现在点“说书人配版”。'),
    ] },
    [t('选角色')]: { lines: [
      t('点一下牌选中，再点一下取消。8 人局是 1 恶魔、1 爪牙、1 外来者、5 镇民，要放两张同样的角色就点 ⊕。'),
      t('想让玩家参与配版，点“玩家盲选”，把手机递给他。选够 8 张后点底部的“玩家开抽”。'),
    ], phoneCard: 'middle' },
    [t('抽卡：第一位玩家')]: { lines: [
      t('点上面的“1号”选中他，然后让 1 号长按一张牌，牌会翻开显示他的角色。看完点“下一位”，牌会盖上，再把手机传过去。'),
      t('长按号码可以提前给这个座位指定一张牌。卡片挡住牌了就点“收起”。'),
    ], cardCorner: 'bottomLeading' },
    [t('抽卡：其他玩家')]: { lines: [
      t('其他人照样：长按一张牌，看完点“下一位”。号码后面变成 ✓ 就是抽好了。'),
      t('全部抽完后点“盖牌”，收回设备，再点“确认”回到小镇。不想逐个抽，就点“其余随机发”，剩下的人一次发完。'),
    ], phoneCard: 'middle' },
    [t('直接给座位换角色')]: { lines: [
      t('回到小镇，每张卡片就是一个座位。点卡片右边的头像，在弹出的列表里点一下新角色就能换。'),
      t('弹出的面板都是点右上角的 ✕ 关闭。'),
    ] },
    [t('恶魔伪装')]: { lines: [
      t('底部“信息”页里有恶魔伪装：首夜给恶魔看的三个不在场的善良角色。'),
      t('点一个格子选角色。用 AI 补完配版的话，AI 会帮你选好。'),
    ], after: openInfo },
    [t('开始游戏')]: { lines: [
      t('所有人都有角色后，卡片下面会出现“开始游戏”，点了进入第一夜。齿轮面板里也有。'),
      t('分好角色就会自动存档。现在点“开始游戏”。'),
    ] },
    [t('首夜：按顺序唤醒')]: { lines: [
      t('底部的流程面板按顺序列出今晚要唤醒的角色和该说的话，点标题栏可以收起和拉起。'),
      t('已唤醒的会变淡并打勾，正在唤醒的有边框。点最下面的“下一个”按顺序唤醒，也可以直接点某一行，都会记进整局记录。'),
      t('现在点最下面的按钮，唤醒第一个角色。'),
    ], after: expandSheet },
    [t('给玩家看信息：打开记事本')]: { lines: [
      t('首夜先唤醒爪牙，告诉他们谁是恶魔；再唤醒恶魔，告诉他谁是爪牙和三个伪装角色。这种时候用记事本拼出来举给玩家看。'),
      t('点底部的“记事本”。'),
    ] },
    [t('选一个标签')]: { phoneCard: 'middle' },
    [t('加标签')]: { lines: [t('夜里有人中毒、醉酒，就给他挂标签。点 1 号卡片上的 ⊕。')] },
    [t('移除和倒置标签')]: { lines: [
      t('标签显示在卡片下方，点标签可以选“移除”或“倒置”。'),
      t('点错了就点屏幕下方出现的“撤销”。'),
    ] },
    [t('全局标签')]: { lines: [t('卡片下面的“＋ 全局标签”给全场的效果挂标签，添加后显示在最上面。点标签可以移除或倒置。')], after: () => scrollTown('setup') },
    [t('天亮')]: { lines: [
      t('夜里的事都做完了，点上面的太阳天亮。'),
      t('第一夜恶魔不杀人，所以第一天早上没有人死。'),
    ] },
    [t('提名')]: { lines: [
      t('白天流程面板换成投票。先点提名者的号码，再点被提名者的号码，点完就开始投票。点错了按“返回”。'),
      t('今天提名过、被提名过的人会分到下面，一般不能再来一次。'),
    ], after: expandSheet },
    [t('投票')]: { lines: [
      t('从提示的座位开始，逐个点举手的人，再点一下取消。'),
      t('底下写着还差几票过半、会不会上处决台。点“记下几票”记下这次提名。'),
    ], after: expandSheet },
    [t('处决')]: { lines: [
      t('“处决”页最上面写着现在处决台上是谁，下面是今天的提名和票数。收起面板，标题栏上也看得到。'),
      t('要处决谁，就收起面板，点他的座位号让他死亡。'),
    ], after: expandSheet },
    [t('计时器')]: { lines: [
      t('左边是当前白天或夜晚的时长。点一下右边的计时器：开始、暂停、归零，或者选几分钟倒计时。'),
    ] },
    [t('局势和相克')]: { lines: [
      t('“信息”页最上面是各阵营应有和实有的数量、存活人数。'),
      t('下面自动列出相克规则，以及和提名、投票、处决有关的能力。'),
    ], after: openInfo },
    [t('传奇角色')]: { lines: [t('点 ⊕ 选这局用的传奇角色，点已选的可以查看能力或移除。')], after: openInfo },
    [t('AI 说书')]: { lines: [
      t('局中随时问 AI，比如“给占卜师编今晚的信息”，它会结合魔典和整局记录回答。要先在设置里填好 AI Key。'),
    ] },
    [t('角色能力')]: { lines: [t('“信息”页最下面能看到剧本里所有角色的能力。')], after: () => {
      openInfo()
      window.setTimeout(() => document.querySelector('[data-tour="menu.infos"]')?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 400)
    } },
    [t('整局记录')]: { lines: [t('发角色、标签、死亡、提名投票都会自动记下来。点底部的“记录”打开看看。')] },
    [t('记发言、存长图')]: { lines: [
      t('下面选一个玩家，输入他说的话点“记下”，就会记进去。'),
      t('右上角的“长图”会把整局记录画成一张长图。'),
      t('看完点右上角的 ✕ 关闭，会自动进入下一步。'),
    ] },
    [t('入夜')]: { lines: [t('一天结束，点提名投票面板最下面的“入夜”（上面的月亮也可以）。')] },
    [t('存档、复盘和离开')]: { lines: [
      t('齿轮面板里的“说书人联机”可以开房间：玩家用手机输入房间号入座，夜里在夜晚顺序里点“发信息”“让他选”，信息直接发到他手机上。一局打完，在齿轮面板里点“结束游戏”选胜利方，结果和复盘会发到每个人手机上。'),
      t('齿轮面板里的“存档”能看到所有局，可以载入继续，也能看复盘、让 AI 生成复盘长图。'),
      t('左上角的返回箭头回到开始页。点错了就点屏幕下方的“撤销”。教程到这里结束，祝你带局顺利。'),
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
          t('下面是词块：座位号、恶魔伪装、其他角色、常用词，点一下就加到上面的大字区。'),
          ipad[1], ipad[2],
          t('拼好后点“收起”，词块收起来只剩大字，再举给玩家看，他就看不到下面的词块。'),
          t('用完点右上角的 ✕ 关闭，会自动进入下一步。'),
        ].filter(Boolean)
      },
    })
    notepadStep.cardCorner = 'topTrailing'
  }
  patch[t('直接给座位换角色')] = { lines: [
    t('回到小镇，每张卡片就是一个座位。手机上卡片不写能力，点角色名就能看。'),
    t('要换角色，点卡片右边的头像，在弹出的列表里点一下新角色。弹出的面板都是点右上角的 ✕ 关闭。'),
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
