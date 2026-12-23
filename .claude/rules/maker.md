---
paths:
  - "web/src/maker/**"
  - "web/maker/**"
  - "web/src/game/roleCatalog.ts"
  - "web/src/game/handoff.ts"
---

# 剧本工坊

从根目录 `CLAUDE.md` 挪出来的细节，改到上面这些路径的文件时自动加载。改了做法就更新这里。

- 剧本工坊（`src/maker/`，2026-12-20 加的，用户要“类似鱼皮魔典那种网页工具”、只要经典样式）：单独一个页面 `maker/`（2026-12-20 从说书人首页里拆出来的），首页的“剧本工坊”跳过去，以前的 `?maker` 链接在 `main.tsx` 里跳过去。草稿存在单独的 IndexedDB `storyteller-maker`（`maker/store.ts`，不碰原来的存储键），只在本机；开着两个标签页时，一页改了另一页跟着更新（`refreshDrafts`，2026-12-22，以前旧的那页会盖掉新的）。挑角色用中转的角色总表 `GET /library/roles`（`relay/src/library.ts` 从全部剧本现算、按 ETag 缓存，规则在 `game/roleCatalog.ts`，网页和中转共用：同类型同名的合成一个、能力取最常见的写法、夜晚位置换成以爪牙/恶魔信息为界的区间好比较），剧本里嵌的图标走 `/library/<id>/item/<n>`；官方角色用官方编号、排在官方夜晚顺序上（`RolePicker.tsx` 的 `withOfficialOrder`）。草稿里每个角色记夜晚位置（`firstAt`、`otherAt`），拖动取两边中间（两边一样时把一样的这几个重新排开，2026-12-22）；导出 JSON（`maker/convert.ts`）首夜按区间编成 1000/2000/3000 段、`_meta` 写 minionInfo 2000、demonInfo 3000，相克两种写法都写，特殊规则进 `_meta.status`，原创角色 `edition: custom`；测试在 `convert.test.ts`。剧本图是经典样式（`ClassicSheet.tsx`，照 botc-script-sheet 的 classic，2026-12-20 用户要求逐项对齐那边：7 种配色；九种纸面标题（`maker/sheetTitle.tsx`，毛笔、粗宋错落、小薇、行书、黄油体等，不选就按剧本名的 crc32 挑，和那边挑的一样，`sheet.title` 存 1 起的编号）；窄条和墨迹毛边、粉笔颗粒（SVG 滤镜）；字多了自动缩小、少了把空白分到各行之间；“剧本作者”在标题右下，“支持 7-15 人”在第一行右边（`sheet.players`，空着不显示）；特殊规则短的放右上角纸卷、标题挪到左边，长的放正文末尾；一个恶魔紧跟一个传奇/奇遇时并排，奇遇和传奇并排；文字一样的相克合成一条；上色的词、括号斜体、方括号灰底都照那边（规则在 `sheetLayout.ts`，测试 `sheetLayout.test.ts`）；能力里有疯狂、复活、可能、中毒醉酒时底部放名词解释框，放不下就不放。有意和那边不同的：剧本库的 logo 放进标题区、两侧夜晚图标大一些、空白分到各行时上限大一些、底部给墨迹多留一点、没写作者不写“剧本作者”）。标题和角色名用跟着网页下载的字体（`maker/sheetFonts.ts`：@fontsource 的思源宋体和六种标题字体，按字拆成小文件，只下载用到的字；iPhone 没有宋体、楷体这些，只用系统字体都变成苹方，2026-12-20 改的；存图时只把用到的那几个文件转成 data URL 交给 html-to-image（`sheetFontCSS`），打包时去掉用不到的 woff（`vite.config.ts` 的 `woff2Only`）；能力小字照旧用系统字体）。剧本库的 logo 单独存着、剧本原文里不带，剧本库打开剧本图时另外传进去（`ScriptSheetPage` 的 `logo`），一局里打开的（存档里没有 logo）按剧本名去剧本库目录找角色对得上的那一份，取不到就写文字；有 logo 时标题区加高、logo 放大填满（剧本库有的 logo 原图只有一两百像素宽），画之前裁掉透明边（`maker/trimLogo.ts`）。不进剧本工坊也能拿一份剧本直接画剧本图（`SheetTab.tsx` 的 `ScriptSheetPage`，配色和标题样式记在 localStorage 的 `ScriptSheetLook`）：剧本库点开一份有“生成剧本图”，“全部角色能力”（说书人和玩家页共用的 `CharacterInfosPage`）右上角是“剧本图”，一局里的角色用 `convert.ts` 的 `charactersToScript` 写回剧本 JSON 再画；以前这里存的是全部角色能力的长图，2026-12-20 用户嫌丑换掉了。电脑这类宽屏（1100 以上）剧本编辑页是整屏两栏，左边编辑、右边一直开着剧本图（`DraftEditor.tsx` 的 `useWide`，`SheetTab.tsx` 的 `SheetSide`），手机上剧本图是第四个分页。AI（`maker/ai.ts`，提示词在 `maker/prompts.ts` 不翻）：照能力补夜晚提示和标记（只填空着的地方）；图标和 logo 用 OpenAI 的 Key 画（`gpt-image-2`，透明底，画完缩小），没有 OpenAI 的 Key 就复制提示词让作者自己去画再上传。开局把剧本存进 IndexedDB `storyteller-handoff`、带 `?play` 打开魔典，`screens/LeaveTown.tsx` 取出来开局（`game/handoff.ts`）；上传在工坊这一页盖一层剧本库（`LibraryView` 的 `upload`）。
