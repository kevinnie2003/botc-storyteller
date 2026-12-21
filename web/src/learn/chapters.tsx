// 规则教程的内容：九章加小测验（14 道）和名词解释。写给第一次玩的人，用《暗流涌动》举例，说法和全站一样（镇民、爪牙、死人票、处决台……）
import { t } from '../i18n'
import { teamInk } from '../game/teams'
import { rounded } from '../ui/kit'
import type { RoleMap } from './roles'
import { FinalDemo, GhostDemo, NightDemo, PoisonDemo, Quiz, RevealDemo, RoleChip, SetupDemo, VoteDemo } from './widgets'

export interface Chapter { id: string; title: string; sub: string; numbered: boolean; body: (roles: RoleMap) => React.ReactNode }

export const P = ({ children }: { children: React.ReactNode }) => <p style={{ ...rounded(16, 500), lineHeight: 1.75, margin: 0 }}>{children}</p>

/** 一条要点：粗体的一句加上解释 */
function Point({ head, children, ink }: { head: string; children?: React.ReactNode; ink?: string }) {
  return (
    <div style={{ display: 'flex', gap: 10 }}>
      <span style={{ width: 4, borderRadius: 2, flexShrink: 0, background: ink ?? 'var(--line)' }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
        <span style={{ ...rounded(16, 900), color: ink }}>{head}</span>
        {children ? <span style={{ ...rounded(15, 500), lineHeight: 1.65 }}>{children}</span> : null}
      </div>
    </div>
  )
}
/** 要特别记住的一条：整块底色 */
function Rule({ head, children }: { head: string; children: React.ReactNode }) {
  return (
    <div style={{ background: 'var(--paper)', borderRadius: 18, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 5 }}>
      <span style={{ ...rounded(17, 900) }}>{head}</span>
      <span style={{ ...rounded(15, 500), lineHeight: 1.65 }}>{children}</span>
    </div>
  )
}
const Points = ({ children }: { children: React.ReactNode }) => <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>{children}</div>
const Chips = ({ ids, roles }: { ids: string[]; roles: RoleMap }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>{ids.map((id) => <RoleChip key={id} id={id} roles={roles} size={26} />)}</div>
)

/** 白天的一段对话（举例） */
function Talk({ lines }: { lines: [string, string][] }) {
  return (
    <div style={{ background: 'var(--paper)', borderRadius: 18, padding: 14, display: 'flex', flexDirection: 'column', gap: 9 }}>
      {lines.map(([who, text], i) => (
        <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <span style={{ ...rounded(12.5, 900), width: 30, height: 30, borderRadius: '50%', background: 'var(--panel2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{who}</span>
          <span style={{ ...rounded(14.5, 600), lineHeight: 1.55, background: 'var(--mainbg)', borderRadius: '4px 14px 14px 14px', padding: '7px 11px' }}>{text}</span>
        </div>
      ))}
    </div>
  )
}

export const chapters = (): Chapter[] => [
  {
    id: 'intro', numbered: true, title: t('这是个什么游戏'), sub: t('善良找恶魔，恶魔藏起来'),
    body: (roles) => (<>
      <P>{t('《血染钟楼》是一个面对面的推理游戏：5 到 15 个人围坐一圈，再加一位说书人主持。')}</P>
      <P>{t('每个人秘密拿到一个角色。大多数人是善良阵营，但里面藏着几个邪恶玩家，其中一个是恶魔。')}</P>
      <Points>
        <Point head={t('善良阵营')} ink="var(--inkTownsfolk)">{t('白天一起讨论，找出谁是恶魔，投票处决他。')}</Point>
        <Point head={t('邪恶阵营')} ink="var(--inkDemon)">{t('装成好人，晚上悄悄杀人，撑到只剩两个人活着。')}</Point>
        <Point head={t('说书人')}>{t('主持游戏，知道每个人的身份，晚上给大家信息。说书人不属于任何一方，目标是让这局好玩。')}</Point>
      </Points>
      <RevealDemo roles={roles} />
      <P>{t('玩过狼人杀的话，有几个地方不一样：每个人都有能力；死了也不出局，还能说话、投一次票；你拿到的信息可能是假的。')}</P>
      <Rule head={t('这是一个逻辑游戏')}>{t('靠大家说出来的角色和信息推理：谁的说法能互相印证，谁的对不上。不靠察言观色，也不盘场外，比如谁一直在看手机、谁表情不对。')}</Rule>
    </>),
  },
  {
    id: 'teams', numbered: true, title: t('角色和阵营'), sub: t('四种角色，几个人几个什么'),
    body: (roles) => (<>
      <P>{t('角色分四类，颜色和三叉戟里一样。点角色看能力。')}</P>
      <Points>
        <Point head={t('镇民 · 善良')} ink={teamInk('townsfolk')}>
          {t('能力对善良阵营有用：有的每晚得到信息，有的保护别人，有的白天能用。')}
          <Chips ids={['washerwoman', 'empath', 'fortuneteller', 'monk', 'slayer']} roles={roles} />
        </Point>
        <Point head={t('外来者 · 善良')} ink={teamInk('outsider')}>
          {t('也是善良的，但能力会给自己阵营添麻烦。比如酒鬼以为自己是镇民，其实能力不起作用。')}
          <Chips ids={['drunk', 'saint', 'recluse', 'butler']} roles={roles} />
        </Point>
        <Point head={t('爪牙 · 邪恶')} ink={teamInk('minion')}>
          {t('知道恶魔是谁，用能力搅乱善良阵营，掩护恶魔。')}
          <Chips ids={['poisoner', 'spy', 'scarletwoman', 'baron']} roles={roles} />
        </Point>
        <Point head={t('恶魔 · 邪恶')} ink={teamInk('demon')}>
          {t('通常每晚杀一个人。恶魔死了，善良阵营就赢了。')}
          <Chips ids={['imp']} roles={roles} />
        </Point>
      </Points>
      <SetupDemo />
      <P>{t('另外还有旅行者（半路加入或者提前要走的人用，阵营由说书人定）和传奇角色（说书人用来调整规则，不发给玩家）。第一次玩不用管它们。')}</P>
    </>),
  },
  {
    id: 'night', numbered: true, title: t('夜晚'), sub: t('闭眼，说书人一个一个唤醒'),
    body: (roles) => (<>
      <P>{t('天黑了，所有人闭上眼睛。说书人按剧本上的顺序，一个一个唤醒有夜晚能力的人：给他看信息，或者让他指一个人。')}</P>
      <Points>
        <Point head={t('第一夜')}>{t('7 人以上时，爪牙会看到谁是恶魔，恶魔会看到谁是爪牙，还会知道 3 个不在场的善良角色，白天可以拿来伪装。有的镇民第一夜也会得到信息。')}</Point>
        <Point head={t('之后每一夜')}>{t('恶魔选一个人杀掉，其他人用各自的能力。第二天早上，说书人宣布昨晚谁死了。')}</Point>
        <Point head={t('用三叉戟联机')}>{t('信息直接发到你的手机上，要选人也在手机上点，不用睁眼闭眼。')}</Point>
      </Points>
      <NightDemo roles={roles} />
    </>),
  },
  {
    id: 'day', numbered: true, title: t('白天'), sub: t('聊天、私聊、撒谎也可以'),
    body: () => (<>
      <P>{t('天亮后，说书人宣布昨晚谁死了，没人死就是平安夜。然后大家自由讨论。')}</P>
      <Points>
        <Point head={t('公开讨论')}>{t('说说你是谁、晚上看到了什么，问问别人，找出说法对不上的地方。')}</Point>
        <Point head={t('私聊')}>{t('可以拉一两个人到旁边小声说。和谁私聊、聊了多久，别人都看在眼里。')}</Point>
        <Point head={t('可以撒谎')}>{t('邪恶玩家一定会假装是善良角色。善良玩家也可以先藏着身份，免得被恶魔晚上杀掉。')}</Point>
        <Point head={t('白天的能力')}>{t('有的能力只在白天用，比如猎手当众指一个人开枪。')}</Point>
      </Points>
      <Rule head={t('只盘游戏里的信息，不盘场外')}>{t('“他一直在看手机，肯定在和邪恶队友聊微信”这种话不能当证据。用三叉戟联机时，每个人都要看手机收信息、写笔记、私信说书人，看手机说明不了什么。谁表情紧张、谁和谁走得近也一样，只会把大家带偏。')}</Rule>
      <Talk lines={[
        ['1', t('我是洗衣妇，昨晚看到 2 号和 4 号里有一个是共情者。')],
        ['2', t('对，我就是共情者。我两边有 1 个邪恶。')],
        ['3', t('我是士兵，恶魔杀不了我，你们放心。')],
        ['2', t('我旁边就是 1 号和 3 号……')],
      ]} />
      <P>{t('聊得差不多了，说书人宣布开始提名。提名开始后，就不再自由讨论了。')}</P>
    </>),
  },
  {
    id: 'vote', numbered: true, title: t('提名和投票'), sub: t('够一半的票就上处决台'),
    body: () => (<>
      <Points>
        <Point head={t('提名')}>{t('活着的人才能提名。每人每天最多提名一次，每人每天最多被提名一次。')}</Point>
        <Point head={t('投票')}>{t('说书人从被提名者的下一位开始，顺时针一个一个数，最后数到被提名者自己。数到你时举着手就算一票。活着的人每次都能投；死了的人整局只有一票。')}</Point>
        <Point head={t('上处决台')}>{t('票数达到活着人数的一半（向上取整），而且比台上的人多，就换他上台。和台上的人一样多，两个人都下台，之后的人票数要比他们更高才能上台。')}</Point>
        <Point head={t('处决')}>{t('提名都结束后，台上的人被处决，然后入夜。一天最多处决一个人，也可以谁都不处决。')}</Point>
      </Points>
      <Rule head={t('提名时一次只有一个人说话')}>{t('先由提名者一个人说为什么提名，说完了，再轮到被提名者一个人辩解。两个人不对着吵，其他人也不插嘴。这样每个人都有一段完整、不被打断的发言机会。想讨论的话，留到白天自由讨论的时候。')}</Rule>
      <VoteDemo />
    </>),
  },
  {
    id: 'dead', numbered: true, title: t('死了以后'), sub: t('不出局，还剩一张死人票'),
    body: () => (<>
      <P>{t('死了不等于出局。你还能说话、参加讨论，你的阵营赢了你也算赢。')}</P>
      <Points>
        <Point head={t('不能做的')}>{t('不能再用能力（个别角色例外），不能提名。')}</Point>
        <Point head={t('死人票')}>{t('死了以后整局只能再投一次票。留到最关键的那次提名，别随手用掉。')}</Point>
      </Points>
      <GhostDemo />
    </>),
  },
  {
    id: 'false', numbered: true, title: t('信息可能是假的'), sub: t('醉酒、中毒和谎话'),
    body: (roles) => (<>
      <P>{t('这是血染钟楼最好玩的地方：你得到的信息不一定是真的。')}</P>
      <Points>
        <Point head={t('中毒、醉酒')} ink={teamInk('minion')}>{t('能力不起作用，你自己却不知道，说书人可能给你假信息。比如投毒者每晚让一个人中毒。')}</Point>
        <Point head={t('以为自己是别人')} ink={teamInk('outsider')}>{t('酒鬼拿到的是一张镇民牌，以为自己就是那个镇民，看到的信息可能是假的。')}</Point>
        <Point head={t('被当作别的阵营')}>
          {t('有的角色会被能力当成另一边的人：陌客可能被当作邪恶，间谍可能被当作善良。')}
          <Chips ids={['recluse', 'spy']} roles={roles} />
        </Point>
        <Point head={t('别人会撒谎')}>{t('邪恶玩家报的身份和信息多半是编的。')}</Point>
      </Points>
      <PoisonDemo roles={roles} />
      <P>{t('所以别只信一条信息：把几个人说的放在一起对，看哪些能互相印证、哪些对不上。')}</P>
    </>),
  },
  {
    id: 'win', numbered: true, title: t('怎么赢'), sub: t('恶魔死了，或者只剩两人'),
    body: (roles) => (<>
      <Points>
        <Point head={t('善良获胜')} ink="var(--inkTownsfolk)">{t('恶魔死了（通常是被处决）。')}</Point>
        <Point head={t('邪恶获胜')} ink="var(--inkDemon)">{t('只剩两个人活着。')}</Point>
        <Point head={t('有的角色会改变胜负')}>
          {t('圣徒被处决，善良直接输；只剩三个人且白天没人被处决时，镇长让善良获胜；恶魔死时还有五个以上活人，红唇女郎会变成新的恶魔，游戏继续。')}
          <Chips ids={['saint', 'mayor', 'scarletwoman']} roles={roles} />
        </Point>
      </Points>
      <FinalDemo roles={roles} />
      <P>{t('游戏结束后，大家翻开自己的角色，说书人讲讲夜里发生了什么。这往往是最热闹的时候。')}</P>
    </>),
  },
  {
    id: 'tips', numbered: true, title: t('新手建议'), sub: t('第一局怎么玩'),
    body: () => (<Points>
      <Point head={t('多说话')}>{t('不说话的人最容易被怀疑，也帮不上自己的阵营。有不懂的就问。')}</Point>
      <Point head={t('善良：把信息讲出来')}>{t('可以挑时机，但别一直藏着。记下谁说了什么，三叉戟联机里有笔记。')}</Point>
      <Point head={t('邪恶：先想好伪装')}>{t('恶魔可以伪装成说书人给的那 3 个不在场的角色，比较安全。和队友的说法别互相打架。')}</Point>
      <Point head={t('死了也要参与')}>{t('死人的推理一样重要。死人票留到最关键的那次。')}</Point>
      <Point head={t('规则不懂问说书人')}>{t('私下问就行，三叉戟联机里能直接私信说书人。')}</Point>
      <Point head={t('盘逻辑，不盘场外')}>{t('拿大家说的角色和信息来推理。谁看手机、谁表情怎样都不算证据。')}</Point>
      <Point head={t('提名时别插嘴')}>{t('先听提名者一个人说完，再听被提名者一个人说完，然后投票。')}</Point>
      <Point head={t('不看别人的屏幕')}>{t('也别把自己的角色、信息、私信给别人看，这属于场外信息。')}</Point>
      <Point head={t('好玩最重要')}>{t('第一局输了很正常，结束后听说书人讲一遍，下一局就懂了。')}</Point>
    </Points>),
  },
  {
    id: 'quiz', numbered: false, title: t('小测验'), sub: t('十四道题，看看懂了没有'),
    body: () => <Quiz questions={[
      { q: t('7 个人活着，被提名的人至少要几票才能上处决台？'), options: ['3', '4', '5'], answer: 1, why: t('一半向上取整：7 的一半是 3.5，所以要 4 票。') },
      { q: t('白天谁可以提名？'), options: [t('任何人，想提几次都行'), t('只有说书人'), t('活着的人，每人每天最多一次')], answer: 2, why: t('活着的人才能提名。每人每天最多提名一次，也最多被提名一次。') },
      { q: t('说书人数票时，你怎么才算投了一票？'), options: [t('数到你的时候手举着'), t('提名一开始举一下就行'), t('数完以后再举手')], answer: 0, why: t('说书人从被提名者的下一位开始顺时针数，数到你时手举着才算。') },
      { q: t('你死了，还能做什么？'), options: [t('什么都不能做，离开座位'), t('说话、讨论，整局再投一次票'), t('还能提名，每次都能投票')], answer: 1, why: t('死了不出局，能说话，只剩一张死人票，不能提名。') },
      { q: t('你已经用掉了死人票，又有人被提名，你能做什么？'), options: [t('照样投票'), t('不能投票，但还能说话、讨论'), t('不能投票，也不能说话')], answer: 1, why: t('死人票整局只有一张，用掉就不能再投了，但讨论照样参加，阵营赢了你也赢。') },
      { q: t('7 人以上的局，第一夜爪牙会知道什么？'), options: [t('什么都不知道'), t('所有人的角色'), t('谁是恶魔')], answer: 2, why: t('爪牙知道谁是恶魔，恶魔知道谁是爪牙，还会拿到 3 个不在场的善良角色用来伪装。') },
      { q: t('投毒者昨晚毒了你，你自己知道吗？'), options: [t('不知道，拿到的信息可能是假的'), t('知道，说书人会告诉你'), t('知道，手机上会显示中毒')], answer: 0, why: t('中毒、醉酒的人自己不知道，能力不起作用，说书人可以给他假信息。') },
      { q: t('你的信息和别人对不上，可能是因为？'), options: [t('你中毒或醉酒了'), t('有人在撒谎'), t('都有可能')], answer: 2, why: t('信息可能是假的，别人也可能撒谎，要多对几个人的说法。') },
      { q: t('3 号提名了 5 号，这时谁可以说话？'), options: [t('所有人都可以讨论'), t('先 3 号一个人说，说完再 5 号一个人说'), t('3 号和 5 号当面辩论')], answer: 1, why: t('一次只有一个人说话：提名者先说理由，说完了被提名者再辩解，其他人不插嘴，让每个人都有完整的发言机会。') },
      { q: t('3 号 4 票在台上，6 号也被提名，同样得了 4 票，结果是？'), options: [t('处决 3 号'), t('处决 6 号'), t('两个人都下台，今天没人被处决')], answer: 2, why: t('平票时两个人都下台。要比台上的人多，才能换上去。') },
      { q: t('你是善良玩家，可以说假话吗？'), options: [t('不行，善良只能说真话'), t('可以，比如藏起身份免得晚上被杀'), t('只有死了以后才可以')], answer: 1, why: t('谁都可以撒谎，善良玩家也会先藏着身份。只是藏得太久，队友就很难信你。') },
      { q: t('别人不信你，能把手机上的角色给他看吗？'), options: [t('可以，这样最快'), t('只能给同阵营的人看'), t('不行，这属于场外信息')], answer: 2, why: t('证明自己只能靠说。给人看屏幕、截图都算场外信息，规矩上不允许。') },
      { q: t('8 号整个白天一直低头看手机，你怎么想？'), options: [t('他肯定在和邪恶队友聊天'), t('说明不了什么，大家都要看手机收信息、写笔记'), t('让说书人把他处决')], answer: 1, why: t('这是一个逻辑游戏，看手机、表情这些都是场外，不能当证据。要看他说的角色和信息对不对得上。') },
      { q: t('恶魔被处决了，场上没有能接替的爪牙，谁赢？'), options: [t('善良'), t('邪恶'), t('游戏继续')], answer: 0, why: t('恶魔死了，善良获胜。') },
    ]} />,
  },
  {
    id: 'words', numbered: false, title: t('名词解释'), sub: t('听不懂的词查这里'),
    body: () => (<div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {([
        [t('说书人'), t('主持人，知道所有人的身份，按规则给信息，决定很多细节。')],
        [t('魔典'), t('说书人手里记着每个人身份和状态的那本（或者那个页面）。')],
        [t('剧本'), t('这一局用到的角色名单。新手常玩《暗流涌动》。')],
        [t('第一夜'), t('游戏开始的那一晚，爪牙和恶魔互相认识。')],
        [t('提名'), t('白天指出一个人，让大家投票要不要处决他。')],
        [t('处决台'), t('票数够了、目前票最多的人在“台上”，白天结束时被处决。')],
        [t('处决'), t('白天投票处死一个人，一天最多一次。')],
        [t('死人票'), t('死了以后整局只剩的那一票。')],
        [t('平安夜'), t('晚上没有人死。')],
        [t('中毒'), t('能力不起作用，自己不知道，可能拿到假信息。')],
        [t('醉酒'), t('和中毒一样，能力不起作用、自己不知道，只是来源不同。')],
        [t('伪装'), t('邪恶玩家假装成的善良角色；恶魔第一夜会拿到 3 个不在场的角色可以用。')],
        [t('疯狂'), t('有的角色会让一个人“疯狂”地相信某件事，比如“我是某某角色”。他要努力让大家相信这件事，说书人觉得他没做到的话，可能处决他或者给别的惩罚。暗流涌动里没有，别的剧本里常见，比如洗脑师。')],
        [t('干扰项'), t('占卜师的能力会把一名善良玩家当作恶魔，这个人就是干扰项。所以占卜师看到“有恶魔”也不一定准。')],
        [t('场外信息'), t('不是靠游戏里说的话得来的信息，比如给别人看手机、截图、偷看说书人的魔典。不允许。')],
        [t('盘场外'), t('拿游戏以外的东西推人，比如谁一直看手机、谁表情紧张。不能当证据，这是逻辑游戏。')],
        [t('被当作'), t('能力看一个人时，把他当成另一个阵营或角色，比如陌客可能被当作恶魔。')],
        [t('旅行者'), t('半路加入、提前离开的人用的角色，阵营由说书人定，可以被流放。')],
        [t('流放'), t('对旅行者的“处决”，任何人都能提出，不算这天的处决。')],
        [t('传奇角色'), t('说书人用来调整规则的角色，不发给玩家。')],
        [t('相克'), t('两个角色同时在场时的特别规则，写在剧本上。')],
      ] as [string, string][]).map(([w, d]) => (
        <div key={w} style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
          <span style={{ ...rounded(15.5, 900), width: 76, flexShrink: 0 }}>{w}</span>
          <span style={{ ...rounded(15, 500), lineHeight: 1.6 }}>{d}</span>
        </div>
      ))}
    </div>),
  },
]
