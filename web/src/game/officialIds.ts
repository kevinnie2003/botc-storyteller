// 英文官方角色的 id（只有字母、小写），剧本库分类、首页封面认官方角色用。只要这一份名单，不用下载整个英文角色库（officialRoles.en.json）
// 和角色库对不上时 officialIds.test.ts 会报错：重新生成角色库后照着改
export const OFFICIAL_IDS: ReadonlySet<string> = new Set((
  'steward knight chef noble investigator washerwoman clockmaker grandmother librarian shugenja pixie bountyhunter empath highpriestess sailor balloonist ' +
  'general preacher chambermaid villageidiot snakecharmer mathematician king dreamer fortuneteller cultleader flowergirl towncrier oracle undertaker ' +
  'innkeeper monk gambler acrobat exorcist lycanthrope gossip savant alsaahir engineer nightwatchman courtier seamstress philosopher huntsman professor ' +
  'artist slayer fisherman princess juggler soldier alchemist cannibal amnesiac farmer minstrel ravenkeeper sage choirboy banshee tealady mayor fool ' +
  'virgin magician poppygrower pacifist atheist hermit butler goon ogre lunatic drunk tinker recluse golem sweetheart plaguedoctor klutz moonchild saint ' +
  'barber hatter mutant politician zealot damsel snitch heretic puzzlemaster mezepheles godfather poisoner devilsadvocate spy harpy witch cerenovus ' +
  'fearmonger pithag psychopath assassin wizard widow xaan marionette wraith summoner eviltwin goblin boomdandy mastermind scarletwoman vizier ' +
  'organgrinder boffin baron yaggababble pukka lilmonsta nodashii imp shabaloth ojo kazali po zombuul vigormortis vortox legion fanggu lordoftyphon ' +
  'lleech alhadikhia riot leviathan thief bureaucrat barista harlot butcher cacklejack gunslinger matron gangster bonecollector judge apprentice beggar ' +
  'deviant scapegoat gnome bishop voudon angel buddhist deusexfiasco djinn doomsayer duchess ferryman fibbin fiddler hellslibrarian revolutionary ' +
  'sentinel spiritofivory toymaker bigwig bootlegger gardener godofug hindu knaves pope stormcatcher tor ventriloquist zenomancer'
).split(" "))
