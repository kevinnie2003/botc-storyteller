// 标记里写的阵营：魔典判胜负（rules.ts）、战绩和时间线（net/playMetrics.ts 的 alignment，中转也用）共用，免得两边认法不一样。
// 纯函数，不引用界面和翻译

export type Side = 'good' | 'evil'

/**
 * 标记写的是不是“这个人现在是善良（邪恶）的”：整个标记就是这两个字，或者写着变过去了（转为邪恶、加入邪恶、变成善良阵营）。
 * 只是提到阵营的不算（2026-12-21）：罂粟种植者的“唤醒邪恶”、利维坦的“善良被处决”、混沌的“善良中毒”、半兽人的“当做邪恶”
 */
const SIDE = {
  good: [/^(?:是|为)?善良(?:阵营|方|的|玩家)?$|(?:转|变|改|加入|融入|归入|投靠|成为)[^，。、（）()]{0,3}善良(?:阵营|方|的|玩家)?(?=$|[，。、（）()\s])/, /^(?:is |are )?good(?: player| team)?$|\b(?:turns?|turned|becomes?|became|now|joins?|joined)(?: to)?(?: the)? good\b/i], // i18n-ignore
  evil: [/^(?:是|为)?邪恶(?:阵营|方|的|玩家)?$|(?:转|变|改|加入|融入|归入|投靠|成为)[^，。、（）()]{0,3}邪恶(?:阵营|方|的|玩家)?(?=$|[，。、（）()\s])/, /^(?:is |are )?evil(?: player| team)?$|\b(?:turns?|turned|becomes?|became|now|joins?|joined)(?: to)?(?: the)? evil\b/i], // i18n-ignore
} // i18n-ignore 比较的是剧本里的字
const NOT = /不会|不能|不再|无法|禁止|no more|\bnot\b|can.?t/i // i18n-ignore 同上
/** 这个标记是不是说“这个人现在是善良（邪恶）的” */
export const saysSide = (effect: string, side: Side): boolean => !NOT.test(effect) && SIDE[side].some((re) => re.test(effect.trim()))

/** 这个标记把人定成哪边，都不是就是 null */
export function sideOf(effect: unknown): Side | null {
  if (typeof effect !== 'string') return null
  const good = saysSide(effect, 'good'), evil = saysSide(effect, 'evil')
  return good === evil ? null : good ? 'good' : 'evil'
}
