---
paths:
  - "web/src/screens/**"
  - "web/src/net/library.ts"
  - "web/src/game/scriptLibrary.ts"
  - "web/src/game/librarySets.ts"
  - "web/src/game/libraryShelf.ts"
  - "web/src/game/shrinkLogo.ts"
  - "relay/src/library.ts"
  - "tools/library/**"
---

# 剧本库

从根目录 `CLAUDE.md` 挪出来的细节，改到上面这些路径的文件时自动加载。改了做法就更新这里。

- 剧本库（2026-12-10 用户定的，所有人都能搜、能上传）：首页的剧本库搜索（`screens/LibraryView.tsx`，点开才下载），按剧本名、作者、角色搜，点开看全部角色再开局；每份画成一张封面（`screens/LibraryCover.tsx`）：和 logo 一样的夜空、颜色按用了哪一套角色，月亮里是这份剧本的恶魔（目录里带 `demonIcons`，嵌在剧本里的图单独从 `/library/<id>/icon/<n>` 取，没有图标的写第一个字），集石的图标取它服务器上的小图（`ui/iconThumb.ts`），取不到再用原图（全站的图标都这样，`CachedImage` 里自动换，画得很大的才用原图）；点开后剧本名显示成 logo（`_meta.logo`，缩小后存在中转的 `logos` 表，`game/shrinkLogo.ts`，不进每天的备份，取不到就写文字）；分类是两排，能一起选（2026-12-10 用户定的）：上面是特点（官方剧本、新手、比赛优选、小型局、节日主题、特别玩法、剧本大乱斗、大家上传），一份可以有几个，存在中转的 `tag` 里（逗号隔开），小型局角色少的也自动算（`hasTag`）；下面是用了哪一套角色（官方角色、华灯初上、山雨欲来、万象星启、奥德赛、群星、部分原创、全原创），一份只算一套，网页从角色名单现算、不存（`game/librarySets.ts`，名单也在那里，出了新角色往里加）。登录了能上传，自己传的能删，上传时能选新手、节日主题、特别玩法（`UPLOAD_TAGS`），官方、比赛优选这些不给选，“大家上传”里列全部上传的。中转是 `relay/src/library.ts`（全站一个 `Library` Durable Object，目录一次给网页、网页自己搜），整理、查重、搜索的规则在 `game/scriptLibrary.ts`（网页、中转、导入脚本共用，不能引用别的文件）：相克两种写法都留（单独一条 team 带 jinx 的，和写在角色身上的 `jinxes`，2026-12-23 前后一种会被丢掉）；角色和能力一模一样的不重复放，同一个人再传同名同作者的算改版；目录里不写谁传的；一人一天最多 30 份。剧本大全用 `node tools/library/import.mjs <中转地址> <口令文件>` 导入（按文件夹认特点，能重复跑，已经有的只更新特点，只有能力文字不同、只改了一两个角色的只留最新版，改得多的、分不出新旧的都留着，旧的列在 `OLD` 里，或者放进剧本大全的 `旧版/`，直接嵌着的大图标先缩小，logo 先用 `tools/library/logos.mjs` 下到 `test-assets/剧本logo/`（图床的图会失效，所以本机存一份）；线上的先问用户；换了新版、改了名字的加 `--prune`，库里那条换成现在的内容，编号不变、收藏和开过几局都留着，剧本大全里没有了的才删，上传的不动，加 `--dry` 只列出来），本地的口令写在 `relay/.dev.vars` 的 `ADMIN_TOKEN`。列表能按默认（官方剧本、新上传的、新手、比赛优选，再按角色和拼音，特别玩法在最后）、最新、最热排（`sortLibrary`；2026-12-10 用户定的）：一批导入的算同时加的；最热是开过几局，点“开始游戏”时 `net/library.ts` 的 `reportPlay` 发角色和能力的哈希，中转的 `plays` 表加一，只有次数、不记是谁，教程不算，从 2026-12-10 才开始记。收藏跟着账号走（2026-12-10 用户定的，`UserData` 的 `favorites` 表、`/me/favorites`，`game/libraryShelf.ts` 在本机也存一份，没登录时的改动记着、登录后并进账号），最近用过的只存在本机；分享的链接是 `/library/?script=<剧本编号>`，打开直接看这份；剧本页底下能反馈（不用登录，存在中转的 `feedback` 表，不进备份），用 `node tools/library/feedback.mjs <中转地址> <口令文件>` 看、改署名、删掉处理完的。作者不同意公开的用 `DELETE /admin/library/<id>` 删，剧本大全里的还要写进 `import.mjs` 的 `OLD`，不然再导入又回来了。每天和账号数据一起备份。
