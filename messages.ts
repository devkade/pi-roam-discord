// The Discord plugin's texts people read: its ticks' labels, its kind's title, its Settings part (the next step's card,
// the channels, the bot's own rows) and its status line.

import { discordPlugin } from "./plugin.ts";

export const messages = discordPlugin.messages({
	en: {
		kindTitle: "Discord bot",
		tickRead: "Read",
		tickEdit: "Edit",
		// The status line.
		statusOff: "Switched off",
		statusNoToken: "Not set up yet",
		statusConnecting: "Connecting to Discord…",
		statusConnected: (user: string) => `Connected as ${user}`,
		statusServers: (count: number) => (count === 1 ? "in 1 server" : `in ${count} servers`),
		statusNoServer: "in no server yet",
		statusToken: "Discord refused the token.",
		statusIntents: "Waiting for the Message Content intent.",
		statusFix: "Fix it in Discord",
		statusOther: (detail: string) => `Can't connect to Discord (${detail})`,
		// The next step: no token yet.
		setupTitle: "Set up your Discord bot",
		setupIntro: "A Discord bot is an app you make in Discord. It takes three steps; Pi does the rest.",
		setupStep1:
			"Open the Discord Developer Portal and sign in. Press New Application, give it a name (people see it as the bot's name), and create it.",
		openPortal: "Open the Discord Developer Portal",
		setupStep2:
			"In your new application, open Bot in the menu on the left. Press Reset Token and copy the token it shows: Discord shows it only once. On the same page, under Privileged Gateway Intents, switch on Message Content Intent and press Save Changes.",
		setupStep3: "Paste the token here and save it:",
		tokenPlaceholder: "Paste the bot token",
		saveToken: "Save token",
		// The next step: Discord refused the intents.
		intentsTitle: "One more switch in Discord",
		intentsBody:
			"Discord lets the bot read what people write only with Message Content Intent switched on. The button opens the bot's page in Discord: under Privileged Gateway Intents, switch on Message Content Intent and press Save Changes.",
		turnOnIntent: "Turn on Message Content Intent",
		openBotPage: "Open the bot's page in Discord",
		intentsWaiting: "Waiting for Discord… The bot connects by itself once the intent is on.",
		// The next step: Discord refused the token.
		tokenTitle: "Discord refused the token",
		tokenBody:
			"The token was mistyped or has been reset since. On the bot's page in Discord, press Reset Token, copy the new token and paste it here.",
		// The next step: connecting, switched off, another failure.
		connectingTitle: "Connecting to Discord…",
		connectingBody: "This takes a few seconds.",
		offTitle: "The bot is switched off",
		offBody: "Switched off, it is offline in Discord and answers nobody.",
		switchOn: "Switch it on",
		otherTitle: "Can't connect to Discord",
		otherBody: (detail: string) => `Discord said: ${detail}`,
		tryAgain: "Try again",
		// The next step: connected, in no server yet.
		inviteTitle: "The bot is connected: now add it to a Discord server",
		invite: "Add the bot to a Discord server",
		inviteAnother: "Add the bot to another server",
		inviteStep1:
			"Discord opens in a new tab and asks which server to add the bot to. Pick one in the list: it lists the servers where you may add bots (you need the Manage Server permission there; a server you made yourself always works).",
		inviteStep2: "Leave the permissions as they are and press Authorize.",
		inviteStep3: "Come back here: the server's channels show up below by themselves within a few seconds.",
		inviteNoServer: "No server of your own yet? In Discord, press + at the bottom of the server list to make one.",
		// The next step: channels to switch on.
		channelsTitle: "Switch on the channels the bot should answer in",
		channelsBody:
			"The bot answers whoever mentions it in a channel you switch on, or every message there if you choose so. Each such channel gets a session of its own in this place, where you can follow the conversation; each thread in it gets a subagent of that session.",
		readyTitle: "All set",
		readyBody: (channels: string) =>
			`The bot answers in ${channels}. Mention it there to try it: once it answered, the channel's row below opens its session.`,
		channelUnseen: "The bot doesn't see this channel now",
		droppedSessions: (count: number) =>
			count === 1
				? "The old bot's channel session stays in Pi; it is no longer bridged."
				: `The old bot's ${count} channel sessions stay in Pi; they're no longer bridged.`,
		// The bot's own rows.
		bot: "Bot",
		token: "Token",
		tokenSaved: "Saved",
		tokenNone: "None yet",
		replaceToken: "Replace the token",
		removeToken: "Remove token",
		enabled: "Connected to Discord",
		enabledHint: "Off: the bot goes offline and answers nobody.",
		channels: "Channels",
		always: "Answer without a mention",
		alwaysHint: "Every message in this channel and its threads goes to the agent",
		alwaysHintUsers: "Every message of the users listed below goes to the agent",
		users: "Users answered without a mention",
		usersHint: "Discord user IDs, separated by commas. Empty: everyone. A mention works for everybody.",
		usersPlaceholder: "123456789012345678, …",
		saveUsers: "Save users",
		usersInvalid: "User IDs are numbers only, at most 100 of them",
	},
	de: {
		kindTitle: "Discord-Bot",
		tickRead: "Lesen",
		tickEdit: "Bearbeiten",
		statusOff: "Ausgeschaltet",
		statusNoToken: "Noch nicht eingerichtet",
		statusConnecting: "Verbinde mit Discord…",
		statusConnected: (user: string) => `Verbunden als ${user}`,
		statusServers: (count: number) => (count === 1 ? "auf 1 Server" : `auf ${count} Servern`),
		statusNoServer: "noch auf keinem Server",
		statusToken: "Discord hat das Token abgelehnt.",
		statusIntents: "Warte auf den Message Content Intent.",
		statusFix: "In Discord beheben",
		statusOther: (detail: string) => `Keine Verbindung zu Discord (${detail})`,
		setupTitle: "Richte deinen Discord-Bot ein",
		setupIntro: "Ein Discord-Bot ist eine App, die du in Discord anlegst. Drei Schritte, den Rest macht Pi.",
		setupStep1:
			"Öffne das Discord Developer Portal und melde dich an. Drücke New Application, gib ihr einen Namen (so heißt der Bot für alle) und lege sie an.",
		openPortal: "Discord Developer Portal öffnen",
		setupStep2:
			"Öffne in der neuen Anwendung links im Menü Bot. Drücke Reset Token und kopiere das angezeigte Token: Discord zeigt es nur einmal. Schalte auf derselben Seite unter Privileged Gateway Intents den Message Content Intent ein und drücke Save Changes.",
		setupStep3: "Füge das Token hier ein und speichere es:",
		tokenPlaceholder: "Bot-Token einfügen",
		saveToken: "Token speichern",
		intentsTitle: "Noch ein Schalter in Discord",
		intentsBody:
			"Nur mit eingeschaltetem Message Content Intent lässt Discord den Bot lesen, was Leute schreiben. Der Knopf öffnet die Seite des Bots in Discord: Schalte unter Privileged Gateway Intents den Message Content Intent ein und drücke Save Changes.",
		turnOnIntent: "Message Content Intent einschalten",
		openBotPage: "Seite des Bots in Discord öffnen",
		intentsWaiting: "Warte auf Discord… Der Bot verbindet sich von selbst, sobald der Intent an ist.",
		tokenTitle: "Discord hat das Token abgelehnt",
		tokenBody:
			"Das Token war falsch oder wurde inzwischen neu gesetzt. Drücke auf der Seite des Bots in Discord Reset Token, kopiere das neue Token und füge es hier ein.",
		connectingTitle: "Verbinde mit Discord…",
		connectingBody: "Das dauert ein paar Sekunden.",
		offTitle: "Der Bot ist ausgeschaltet",
		offBody: "Ausgeschaltet ist er in Discord offline und antwortet niemandem.",
		switchOn: "Einschalten",
		otherTitle: "Keine Verbindung zu Discord",
		otherBody: (detail: string) => `Discord sagt: ${detail}`,
		tryAgain: "Erneut versuchen",
		inviteTitle: "Der Bot ist verbunden: Füge ihn jetzt einem Discord-Server hinzu",
		invite: "Bot einem Discord-Server hinzufügen",
		inviteAnother: "Bot einem weiteren Server hinzufügen",
		inviteStep1:
			"Discord öffnet sich in einem neuen Tab und fragt, welchem Server der Bot hinzugefügt wird. Wähle einen aus der Liste: Sie zeigt die Server, auf denen du Bots hinzufügen darfst (dafür brauchst du dort das Recht Server verwalten; ein selbst angelegter Server geht immer).",
		inviteStep2: "Lass die Berechtigungen, wie sie sind, und drücke Autorisieren.",
		inviteStep3: "Komm hierher zurück: Die Kanäle des Servers erscheinen unten von selbst in ein paar Sekunden.",
		inviteNoServer:
			"Noch keinen eigenen Server? Drücke in Discord unten in der Serverliste auf +, um einen anzulegen.",
		channelsTitle: "Schalte die Kanäle ein, in denen der Bot antworten soll",
		channelsBody:
			"Der Bot antwortet allen, die ihn in einem eingeschalteten Kanal erwähnen, oder auf Wunsch auf jede Nachricht dort. Jeder solche Kanal bekommt eine eigene Sitzung an diesem Ort, in der du das Gespräch verfolgen kannst; jeder Thread darin einen Subagenten dieser Sitzung.",
		readyTitle: "Fertig",
		readyBody: (channels: string) =>
			`Der Bot antwortet in ${channels}. Erwähne ihn dort, um es auszuprobieren: Sobald er geantwortet hat, öffnet die Zeile des Kanals unten seine Sitzung.`,
		channelUnseen: "Der Bot sieht diesen Kanal gerade nicht",
		droppedSessions: (count: number) =>
			count === 1
				? "Die Kanal-Sitzung des alten Bots bleibt in Pi; sie ist nicht mehr verbunden."
				: `Die ${count} Kanal-Sitzungen des alten Bots bleiben in Pi; sie sind nicht mehr verbunden.`,
		bot: "Bot",
		token: "Token",
		tokenSaved: "Gespeichert",
		tokenNone: "Noch keines",
		replaceToken: "Token ersetzen",
		removeToken: "Token entfernen",
		enabled: "Mit Discord verbunden",
		enabledHint: "Aus: Der Bot ist offline und antwortet niemandem.",
		channels: "Kanäle",
		always: "Ohne Erwähnung antworten",
		alwaysHint: "Jede Nachricht in diesem Kanal und seinen Threads geht an den Agenten",
		alwaysHintUsers: "Jede Nachricht der unten genannten Nutzer geht an den Agenten",
		users: "Nutzer, denen ohne Erwähnung geantwortet wird",
		usersHint: "Discord-Nutzer-IDs, durch Kommas getrennt. Leer: alle. Eine Erwähnung geht für jeden.",
		usersPlaceholder: "123456789012345678, …",
		saveUsers: "Nutzer speichern",
		usersInvalid: "Nutzer-IDs bestehen nur aus Ziffern, höchstens 100",
	},
});
