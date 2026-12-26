// 剧本库按角色分：一份剧本用的是哪一套角色，从角色名单现算，不用存，上传的也自动分。测试在 librarySets.test.ts。
// 名单：官方角色、华灯初上、山雨欲来照钟楼百科（山雨欲来加上测试过、后来去掉的几个）；万象星启照剧本大全里的角色大全，加上体验剧本里常见的；
// 奥德赛照太一的定版（2026-10-30，115 个），加上定版前用过、后来换掉的几个；群星没有完整的名单，是从剧本 JSON 里 edition 写着“群星”的角色认的。名单里是角色的数据，不翻译
import { OFFICIAL_IDS } from './officialIds'
import { roleKey } from './roleNames'
import { hasTag, type LibraryEntry } from './scriptLibrary'

const names = (s: string) => new Set(s.split(' '))
const OFFICIAL = names('调查员 共情者 侍女 钟表匠 艺术家 贤者 酒鬼 呆瓜 红唇女郎 男爵 小恶魔 洗衣妇 图书管理员 厨师 占卜师 送葬者 僧侣 守鸦人 贞洁者 猎手 士兵 镇长 管家 陌客 圣徒 投毒者 间谍 筑梦师 舞蛇人 数学家 卖花女孩 城镇公告员 神谕者 博学者 女裁缝 哲学家 杂耍艺人 畸形秀演员 心上人 理发师 镜像双子 女巫 洗脑师 麻脸巫婆 方古 亡骨魔 诺-达鲺 涡流 气球驾驶员 失忆者 渔夫 食人族 疯子 寡妇 哥布林 利维坦 祖母 水手 驱魔人 旅店老板 赌徒 造谣者 侍臣 教授 吟游诗人 茶艺师 和平主义者 弄臣 修补匠 月之子 莽夫 教父 魔鬼代言人 刺客 主谋 僵怖 普卡 沙巴洛斯 珀 半兽人 报丧女妖 唱诗男孩 传教士 村夫 工程师 公主 贵族 国王 将军 炼金术士 魔术师 农夫 女祭司 骑士 赏金猎人 事务官 守夜人 无神论者 戏法师 小精灵 修行者 巡山人 异教领袖 罂粟种植者 杂技演员 告密者 解谜大师 狂热者 落难少女 帽匠 魔像 食人魔 瘟疫医生 异端分子 隐士 政客 街头风琴手 精神病患者 科学怪人 恐惧之灵 灵言师 提线木偶 亡魂 维齐尔 巫师 限 鹰身女妖 炸弹人 召唤师 奥赫 暴乱 堤丰之首 哈迪寂亚 军团 卡扎力 痢蛭 小怪宝 牙噶巴卜') // i18n-ignore
const LANTERNS = names('半仙 变脸师 打更人 店小二 歌伶 和尚 锦衣卫 郎中 钦天监 悟道者 戏子 熊孩子 阴阳师 逆臣 煞星 使节 书生 赶尸人 狐媚娘 禁卫军 养蛊人 混沌 穷奇 饕餮 梼杌') // i18n-ignore
const STORM = names('秉笔 宠妃 道士 方士 狸猫 掮客 提刑官 巡察 引路人 驿使 鸩 知府 酒保 入殓师 画皮 蛊雕 孟婆 酿酒师 暴君 典狱长 姑获鸟 奸佞 刀客 史官 风水师 书童 俑匠 阎罗 偃师 染坊坊主 舞狮人') // i18n-ignore
const STARS = names('修女 内奸 诗人 海盗 学者 天才 少妇 大亨 女王 流氓 讲师 保姆 王子 庸医 病患 凤凰 先知 商人 铁匠 车夫 保镖 邮差 媒人 风笛手 德鲁伊 面包师 追猎者 窥私者 投机者 箍桶匠 审计员 外交官 通灵师 清扫员 绞刑吏 机修工 占星师 失眠者 养蜂人 清道夫 女家教 驯狮人 勘探者 药剂师 幻形妖 手相师 大力士 女教师 放贷人 猎巫人 麻风病人 不信教者 摩门教徒 悲剧演员 芭蕾舞者 马厩男孩 享乐主义者 猎犬饲养员 囚犯 骗子 牧驴人 流浪汉 花花公子 佃农 暴徒 作秀狂 孤儿 走卒 贵妇 响马 寻踪者 猫夫人 幸运儿 宝钻精灵 癫人 战车 魔仆 浊瘴 赝品 恶棍 憎恶 夜影 吸血鬼 致幻师 参议员 冒名客 斗牛士 稻草人 桶栖者 谜题魔 铜蛇帮 西西里人 蛇发女妖 马戏领班 诺克斯之女 飧 寂灭 浪劫 献礼 神言 齐\'纳克 惠斯普 九头蛇 佐迪翁 伽迪斯 范扎兹 魂归者 莉莉丝 巴洛-弗 活体病毒 提普-提普 多罗迈特 泽德拉丝 西西弗斯 夏柯怀特 灵魂之槌 谎言女王 蠕行恐惧 牧驴者 齐纳克 泽德拉斯 香料商 羽师 象棋大师 狐狸精 织工 海滩拾荒者 神秘生物 毒瘴魔 寻谜者 马车夫 锈刃领袖 绣刃领袖 锁匠 仙灵 神秘主义者 劫匪 吞火艺人 金匠 异能者 怪形 舱底鼠 [未知] 徊影 驯兽师 诅咒之人 梦游者 忏悔者 亡命徒 击剑手 高空工人 怀疑论者') // i18n-ignore
const ODYSSEY = names('仲裁者 倒吊人 公证人 半人马 圣骑士 天平师 女武神 女爵 巫女 德鲁伊 忍者 捕虫少年 敲钟人 月光骑士 木乃伊 武僧 死眠少女 殉教少女 治安官 浪人 海女 游侠 游歌者 湖中仙女 灵媒 猎人 猎魔人 猫猫探险队 王牌 画家 真心人 空中飞人 纹章官 维京人 美人鱼 船长 艺伎 见闻家 调音师 谜语人 超感者 近卫 送报童 调香师 通灵师 邪术师 酒娘 乌贼娘 养蜂人 化妆师 双面人 地狱弃子 堂吉诃德 大小姐 捣蛋鬼 殉情者 河童 泰坦 海猫王 狼孩 猫猫合唱团 白骑士 石像鬼 盗血者 稻草人 蘑菇仔 雪怪 黑帮律师 代号X 克隆 双头巨人 双生花 夜叉 巫医 幻 斯芬克斯 帕克 晓 毒尾 毒爆 狐妖 独眼巨人 玩偶 百臂巨人 萨满 达摩 逆蝶 雪女 骚客 麻醉师 麻风侏儒 黑骑士 亚瑟 克拉肯 刻耳柏洛斯 劣魔 回响 塞壬 大巫妖 奇美拉 奸奇 恐虐 恶堕 海之子 海德拉 米诺陶 纳垢 色孽 骷髅王 龙卷 神秘学家 不朽 守望者 鉴定家 皮匠 牛仔') // i18n-ignore
const CLUSTER = names('阿努比斯 领航员 电梯管理员 守钥人 “辣椒” 盲眼射手 孤影 凤翼 颅相学家 穿越者 鸽多 地平论者 神杖之父 戒律 魅影 悲观主义者 煽动者 深渊 羽信使 水占师 声控灯 重力 战争祭司 圣裁') // i18n-ignore

/** 英文名、官方 id（“Fortune Teller”“fortune_teller”）也认 */
const isOfficialId = (name: string) => OFFICIAL_IDS.has(name.toLowerCase().replace(/[^a-z]/g, ''))

/** 官方角色（中文名） */
export const OFFICIAL_ROLES: readonly string[] = [...OFFICIAL]
export const isOfficialRole = (name: string) => OFFICIAL.has(plain(name)) || isOfficialId(name)

/** 用了哪一套角色，按显示顺序。一份剧本只算一套 */
export const SCRIPT_SETS = ['official', 'lanterns', 'storm', 'stars', 'odyssey', 'cluster', 'partial', 'custom'] as const
export type ScriptSet = (typeof SCRIPT_SETS)[number]

/** “侍女▲”“刺客★”“占卜师↧”“旅店老板（改）”“蛊雕·旧”都算原来那个角色，别的译名也认（“诺·达鲺”） */
const plain = (name: string) => roleKey(name.trim().replace(/^[▲★【]+|[▲★】↥↧↑↓※§¶♦◆□⁂*\s]+$/g, '').replace(/[（(](?:改|旧|魔改)[）)]$|·旧$/, '')) // i18n-ignore

/**
 * 用的是哪一套：有五个以上奥德赛角色的是奥德赛（“猎人”“画家”这类名字别人也用，少于五个多半是碰巧重名），三个以上群星角色的是群星；
 * 六成以上角色不是官方、华灯初上、山雨欲来、万象星启的是全原创；有别人原创的是部分原创（万象星启的三个以上、比原创的多就算万象星启）；
 * 剩下的看用到的最新的一套：山雨欲来、华灯初上、官方角色
 */
export function scriptSet(roles: string[]): ScriptSet {
  let lanterns = 0, storm = 0, stars = 0, odyssey = 0, cluster = 0, other = 0
  for (const raw of roles) {
    const name = plain(raw)
    if (ODYSSEY.has(name)) odyssey++
    if (CLUSTER.has(name)) cluster++
    if (OFFICIAL.has(name) || isOfficialId(name)) continue
    if (LANTERNS.has(name)) lanterns++
    else if (STORM.has(name)) storm++
    else if (STARS.has(name)) stars++
    else other++
  }
  if (odyssey >= 5) return 'odyssey'
  if (cluster >= 3) return 'cluster'
  if (stars < 3) { other += stars; stars = 0 }
  if (other >= roles.length * 0.6) return 'custom'
  if (stars && stars >= other) return 'stars'
  return other ? 'partial' : storm ? 'storm' : lanterns ? 'lanterns' : 'official'
}

/** 一个角色是哪一套的（剧本工坊挑角色时分类用）。不在任何名单里的算原创 */
export function roleSet(raw: string): ScriptSet {
  const name = plain(raw)
  if (OFFICIAL.has(name) || isOfficialId(name)) return 'official'
  if (LANTERNS.has(name)) return 'lanterns'
  if (STORM.has(name)) return 'storm'
  if (ODYSSEY.has(name)) return 'odyssey'
  if (STARS.has(name)) return 'stars'
  if (CLUSTER.has(name)) return 'cluster'
  return 'custom'
}

const cache = new WeakMap<LibraryEntry, ScriptSet>()
/** 目录里这一条是哪一套（算过的记着） */
export function setOf(e: LibraryEntry): ScriptSet {
  let s = cache.get(e)
  if (!s) { s = scriptSet(e.roles); cache.set(e, s) }
  return s
}

/** 没在搜时的顺序：官方剧本在最前，再是大家新上传的，然后新手、比赛优选，其余按用了哪套角色、名字，特别玩法放最后 */
export function libraryOrder(a: LibraryEntry, b: LibraryEntry): number {
  const rank = (e: LibraryEntry) => (hasTag(e, 'official') ? -2 : e.uploaded ? -1 : hasTag(e, 'fun') ? 99 : hasTag(e, 'starter') ? 0 : hasTag(e, 'prize') ? 1 : 2 + SCRIPT_SETS.indexOf(setOf(e)))
  return rank(a) - rank(b) || (a.uploaded && b.uploaded ? b.at - a.at : a.name.localeCompare(b.name, 'zh'))
}

/** 列表怎么排：默认（libraryOrder）、最新、最热、评分 */
export type LibrarySort = 'default' | 'new' | 'hot' | 'rating'
/** 按评分排时用的分：当作另外有 5 个人打了 3.5 分，人少的往中间靠，一个 5 星排不到最前。没人打的最后 */
export const ratingScore = (e: LibraryEntry) => (e.rating ? (e.rating.avg * e.rating.n + 3.5 * 5) / (e.rating.n + 5) : 0)
/** 一批导入的（剧本大全那八百多份，前后差一分钟）算同时加的，不按导入的先后排 */
const SAME_TIME = 10 * 60 * 1000
export function sortLibrary(list: LibraryEntry[], by: LibrarySort): LibraryEntry[] {
  const batch = (e: LibraryEntry) => Math.floor(e.at / SAME_TIME)
  return [...list].sort((a, b) => (by === 'new' ? batch(b) - batch(a) : by === 'hot' ? (b.plays ?? 0) - (a.plays ?? 0) : by === 'rating' ? ratingScore(b) - ratingScore(a) : 0) || libraryOrder(a, b))
}
