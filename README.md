# Discord

A Discord bot bridged into Pi: each channel you switch on gets a session of its own, whose main agent answers when
someone mentions the bot there; each thread in such a channel gets a subagent of that session, forked off the
channel's conversation.

## Install

Pi Roam isn't on npm yet. Into a running Pi: **Add plugin** on the Plugins page with this repository's address
(`https://github.com/badlogic/pi-roam-discord`), or from a terminal on the Pi's machine:

```sh
pi-roam plugin install https://github.com/badlogic/pi-roam-discord
```

The plugin has no runtime dependencies (Pi Roam, React and Elanor are the running Pi's; it talks to Discord with
Node's own `fetch` and Pi Roam's WebSocket).

## Set up a bot

The bot's Settings in Pi walk you through this: the top of the page always shows the next step, with its button.

1. **Make the Discord application.** Open the [Discord Developer Portal](https://discord.com/developers/applications),
   sign in, press **New Application** and give it a name (people see it as the bot's name).
2. **Get the token and turn on the intent.** In the application, open **Bot**: press **Reset Token** and copy the token
   (Discord shows it only once). On the same page, under **Privileged Gateway Intents**, switch on **Message Content
   Intent** and press **Save Changes**. Without it Discord refuses the connection; the bot's Settings then show "Turn
   on Message Content Intent" with a button to this page, and the bot connects by itself once it is on.
3. **Add the bot in Pi.** Open the place the channels' sessions should live in (a project is best: its folder, machine
   and session defaults are theirs; you need Admin there), **+ New → Discord bot**, paste the token and press **Save
   token**. The status line under its name shows "Connected as <name>".

   ![Set up your Discord bot](docs/1-setup.png)

4. **Add the bot to a Discord server.** Press **Add the bot to a Discord server** in its Settings: Discord opens with
   the invite link (the bot's application id filled in, the permissions View Channels, Send Messages, Send Messages in
   Threads and Read Message History). Pick the server (you need **Manage Server** there; a server you made yourself
   always works) and press **Authorize**. Its channels show up in the Settings within seconds.

   ![Add the bot to a Discord server](docs/3-invite.png)

5. **Switch on the channels to bridge.** Each gets a session named `#channel` in this place at its first mention.

   ![Switch on the channels](docs/4-channels.png)

6. **Use it.** @mention the bot in a bridged channel (or mention its role).
7. **Without a mention (optional).** Under a channel switched on, switch on **Answer without a mention**: every message
   there and in its threads then goes to the agent. To limit that to some people, enter their Discord user IDs under
   **Users answered without a mention** (one list per bot; empty: everyone); the others still mention the bot.

A token of **another Discord application** saved on the same bot starts it over: its channels, their switches and the
channel and thread links are dropped (the sessions made stay in Pi, no longer bridged). A **reset token of the same
application** keeps everything.

## How it works

- **When it answers:** when someone mentions the bot, and, in a channel set to **Answer without a mention**, at each
  message of the users listed (none listed: everyone; never another bot's). Other messages start nothing.
  A mention sends one input to the channel's session: everything written there since the bot was last mentioned (since
  the channel was switched on, the first time), oldest first, one `Name (<@id>): text` paragraph each (other bots marked
  `bot`), the bot's own messages and its mention left out, at most the newest 200 under a header naming the channel and
  the server. It is the Discord plugin's input (a plugin's input, speaking for no person), sent under the mentioner's
  name (`Ann (Discord)`). A mention while the agent works reaches it at its next step; mentions in one channel are taken
  one at a time.
- **Answers:** the final answer of each run is posted as a reply to the mention, split into Discord's 2000 characters
  (code blocks closed and reopened across messages), pinging only the users the agent writes as `<@id>`. "Typing…"
  shows while the agent works. A run that ends without an answer posts why; a run that only answered people writing
  in the session in Pi stays in Pi.
- **Threads:** at a thread's first mention the bridge asks the channel's main agent (as "Discord bridge") to start a
  subagent named `discord-<thread id>`, forked off the main conversation as it was before that request (it knows the
  channel's talk, with the main agent's model and tools). Its first batch is the channel's messages after the channel's
  last mention up to the thread's creation, then the thread's messages; after that, the thread's messages since its
  last mention. Its answers go to the thread. (A plugin's server code can't start a subagent itself, hence the
  request.)
- **Commands:** a mention whose remaining text is exactly `stop`, `status` or `compact` (any case, an optional leading
  `/`: `@Pi /stop`) runs at once on the channel's main conversation, or in a thread on its subagent, and answers as a
  reply: `stop` stops the run, `status` says whether it works and what is queued, `compact` compacts the context.
  Commands are never part of a batch, and are not caught up on.
- **Files in:** a batch's attachments (at most 20, each at most 25 MiB) are downloaded into the session's folder in the
  uploads folder of the machine the agent works on, their paths in the input (an image is read with the `read` tool);
  larger ones are given as their addresses.
- **Files out:** the agents' `badlogic__discord__bot__send_file({ path, message? })` posts a file from their machine,
  with an optional message, to the channel (the main agent) or their thread (a thread's subagent), within the server's
  upload limit (10 MiB, 50 or 100 MiB on boosted servers).
- **Catch-up:** when the bot connects (Pi starting, a new token, a reconnect after an outage), the newest mention after
  each channel's and thread's last one delivers, with every message before it, as if it had just arrived.
- **Bots:** another bot may wake this one, at most 3 runs in a row per channel or thread; the next one gets one notice
  ("Not answering more bots here until a person writes"), until a person writes there.
- **Sessions:** made in the workspace the bot was made in, for the person who made the bot (Admin of them), named
  `#channel`. An archived or removed channel session is replaced at the next mention.

## Security

Anyone who can write in a bridged channel can wake the agent, with the tools of the place its sessions live in. Pick
that place accordingly, or give its sessions a sandbox machine to work in (a Gondolin sandbox, from the
`badlogic.gondolin` plugin).

## Configuration

Discord's addresses are its own (`wss://gateway.discord.gg`, `https://discord.com/api/v10`) unless the server's
environment names others in `PI_DISCORD_GATEWAY_URL` and `PI_DISCORD_API_URL` (the tests' stand-in).

## Limits

- Answers are posted when a run ends, not streamed (as p2's Discord plugin does too).
- Direct messages, reactions, edits and deletions of Discord messages are not bridged.
- While a thread's subagent is being started, its messages wait in the server's memory: a restart then loses them.

## Develop

The plugin's `devDependencies` point at a local release of Pi Roam (`file:` tarballs on the author's machine), for
checking and testing only. To develop it elsewhere, make a local release from a Pi Roam checkout and point the `file:`
paths (in `devDependencies` and `overrides`) at its tarballs; Pi Roam's `docs/writing-plugins.md` ("Before Pi Roam is on
npm") shows the command:

```sh
npm run release:roam:local -- --out ~/pi-roam-release --skip-test   # in the Pi Roam checkout
```

Then, in this folder:

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test            # unit tests and the end-to-end tests on a stand-in Discord (test/fake-discord.ts);
                    # with CHROMIUM_BIN set, the browser tests too (DISCORD_SHOTS=<folder>: their screenshots)
npm run test:page
```
