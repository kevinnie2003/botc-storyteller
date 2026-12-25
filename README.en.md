<p align="center">
  <img src="docs/images/icon.png" width="128" alt="Trident icon" />
</p>

<h1 align="center">Trident: a Blood on the Clocktower kit</h1>

<p align="center">Everything for playing Blood on the Clocktower in person, in the browser: run the game from your phone, send night info to players' phones, pick from over a thousand scripts, make your own, learn the rules and find people to play with.</p>

<p align="center">
  <a href="https://tridentbotc.com/"><b>Open tridentbotc.com</b></a>
  &nbsp;·&nbsp;
  <a href="README.md">中文</a>
</p>

![Trident](docs/images/en/home.jpg)

It runs in any browser on a phone, tablet or computer, nothing to install. The home page has two cards: players type the room code, Storytellers tap Start a game and pick a script.

## Storytellers

### Your phone is the Grimoire

Run a whole game one-handed: seats on top, the night order or voting below. Lay out seats as cards, a round table or a list, tap a character to read its ability, and undo almost anything.

![Grimoire on your phone](docs/images/en/grimoire.jpg)

### Start a game

Pick a script from the library, import a script JSON, or photograph a script sheet and let AI read it. Build the setup yourself or with AI, then pass the phone around to draw, or deal everyone at random in one tap.

![Start a game](docs/images/en/start.jpg)

### Night

The night order lists only characters in play; tap a row to wake them, with reminders, poison and drunkenness in view. First-night Minion and Demon info is written for you, taking the Poppy Grower, Lunatic, Magician and friends into account.

![Night order](docs/images/en/night.jpg)

On a tablet or computer the seats, night order and voting share one screen.

![Tablet and computer](docs/images/en/tablet.jpg)

### Trident Online

Open a room and players join on their phones with the room code. Night info and choices go straight to their phones, so no one has to close their eyes and nothing leaks across the table. Nominations and votes still happen out loud.

![Trident Online](docs/images/en/online.jpg)

"Let them choose" lets you set how many players and characters they pick, whether they can pick themselves or the dead, with defaults guessed from the ability. Once they pick, one tap puts the right reminder on the Grimoire.

![Night choices](docs/images/en/choose.jpg)

The message list holds every seat's conversation and group chats; tap word blocks to build a line.

![Messages](docs/images/en/whisper.jpg)

### Record the day

Tap the mic during the day and public talk is turned into text every 30 seconds and saved with the game, for you to read back and for the AI recap. No audio stays on the phone. Tell the table before you record.

![Record the day](docs/images/en/record.jpg)

### End and recap

End the game and pick the winner: every phone shows win or loss and the recap timeline, players vote for an MVP and rate the Storyteller. Games save automatically and sync to the cloud when you sign in, so you can pick up on another device.

![End and recap](docs/images/en/ending.jpg)

## Players

### Info and notes

After taking a seat, choose players and read info on your phone at night; hold to see your character. Notes stay on your phone: type them, or mark the seat circle with who looks good and who claimed what.

![Receiving info](docs/images/en/player-night.jpg)

![Notes](docs/images/en/player-day.jpg)

### Performance and stats

The end screen lists what you did each night and day, with the whole table on one chart. Sign in and every game is recorded: win rate, MVPs and over two hundred achievements.

![Who did what](docs/images/en/perf.jpg)

![My stats](docs/images/en/stats.jpg)

### Me

Avatar, stats, friends and notifications live under Me. People you play with become friends automatically, and you can jump into a friend's room with one tap.

![Me](docs/images/en/me.jpg)

## Script makers

### Script library

Over a thousand scripts: official, tournament and community uploads. Search by name, author or character, filter by kind and character set, see every character before you start, favourite and share links, and upload your own once signed in. Not sure what to play? Tap AI pick.

![Script library](docs/images/en/library.jpg)

### Role guide

Look up a role to see its ability, night reminders, jinxes and the scripts that use it. During a game, tap any role in the list of all abilities to see the same page.

### Script Maker

No JSON needed: pick from the catalogue of every character in the library or write your own, and drag to arrange the night order. Start a game, export JSON or upload to the library when you're done.

![Script maker](docs/images/en/maker.jpg)

### Script sheets

Classic-style script sheets in seven colours and nine title styles, from the Script Maker, the library or any script JSON.

![Script sheets](docs/images/en/sheets.jpg)

Only have a picture of a sheet? Photograph it and AI copies the characters and abilities, filling in icons and night reminders from the library where it can.

## New players

The beginner rules come in nine chapters, each with small examples to tap through, and a quiz at the end.

![Beginner rules](docs/images/en/learn.jpg)

To try things first, players get a demo room and Storytellers a demo town, guided step by step on the real screens. Nothing goes online and nothing is saved.

![Try it first](docs/images/en/tutorial.jpg)

## AI features

AI uses your own key: choose a provider in Settings and enter the key and model. Claude, DeepSeek, OpenAI, Gemini, OpenRouter and any OpenAI-compatible API work. The key stays in this browser and is not uploaded. The only exception: when you use your own OpenAI key to turn recordings into text in an online room, the key is held in that room and deleted with the room. Everything except AI works without one.

- **AI setup**: builds the setup for the script and player count, and after the draw fills in the Drunk, Red Herring and Demon bluffs.
- **AI advisor**: ask anything mid-game; it reads the Grimoire and the game log.
- **Night info**: with an online room open, what each player should learn is written automatically every night, marked true or false with the reason (e.g. "Vortox in play, but the Monk in seat 5 protects them"). You check it and tap send.
- **AI recap**: a long recap image with turning points and an MVP for each side. If the Storyteller has no AI set up, a player can generate it with their own key.
- **AI script pick**: describe what you want and it picks three scripts from the library and explains why.
- **Script from a picture**: photograph a script sheet and it reads the characters, abilities and night order.
- **AI in the Script Maker**: fills in night reminders and reminder tokens from the ability, and draws icons and logos with an OpenAI key.

## More

- **Home screen**: add the site to your phone's home screen to open it full screen like an app and get notifications; an unfinished room or game picks up right away. The home page shows the steps the first time.
- **Accounts**: sign in with Google or an email code. Storyteller saves and AI recaps sync automatically, and games you play are recorded. Everything works without an account, and you can delete it any time.
- **Offline**: after the first visit, running a game without a room needs no connection.
- **Languages**: Chinese by default; switch to English under Me.

## Development

- `web/`: the website (Vite + React), published automatically on every push to main. See [web/README.md](web/README.md).
- `relay/`: the online relay and accounts, on Cloudflare Workers. See [relay/README.md](relay/README.md).
- `tools/readme-images/`: the scripts that take these screenshots.

## Credits

This project was first built with reference to [storytellerplus](https://github.com/txstc55/storytellerplus) (an iPad app) by [txstc55](https://github.com/txstc55). Thank you.

The earlier web repository was [kevinnie2003/storytellerplus](https://github.com/kevinnie2003/storytellerplus); its old address redirects here.

English character data and icons come from the resources The Pandemonium Institute publishes for community toolmakers ([botc-release](https://github.com/ThePandemoniumInstitute/botc-release)), used under the [Community Created Content Policy](https://bloodontheclocktower.com/pages/community-created-content-policy).

<img src="docs/images/ccc-sleeve.png" width="160" alt="Community Created Content" />

Achievement badge icons come from [game-icons.net](https://game-icons.net) by Lorc, Delapouite and other contributors, used under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

Script sheets use Noto Serif SC (Google and Adobe), and for titles Ma Shan Zheng, ZCOOL XiaoWei, Zhi Mang Xing, ZCOOL QingKe HuangYou, Long Cang and ZCOOL KuaiLe (all from [Google Fonts](https://fonts.google.com)), all under the [SIL Open Font License 1.1](https://openfontlicense.org). The sheet layout follows the classic style of [botc-script-sheet](https://github.com/kevinnie2003/botc-script-sheet).

Licensed under [CC BY-NC 4.0](LICENSE), like the original project: share and adapt with attribution, no commercial use.

## Disclaimer

- This is an unofficial fan-made tool. It is not affiliated with, endorsed, sponsored or approved by Blood on the Clocktower or The Pandemonium Institute.
- It is for personal, non-commercial use, to help in-person games run smoothly.
- Game names, images, characters and related material belong to their respective owners.
- The app ships the English character text from TPI's public toolmaker resources so official scripts can load. Character images are loaded from their original sources at runtime and cached on the device for offline use; the app does not redistribute them. Screenshots in this README are for illustration only.
