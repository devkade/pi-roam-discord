// The Discord bot kind (`badlogic.discord.bot`): one Discord bot, bridged into the sessions of the workspace it was
// made in. Its token lives in Pi's Secrets (only whether it has one is state, and its application's id once known, for
// its invite link: `""` while not); Edit (people only, Admin) sets and
// removes it, switches the bot on and off, and picks the channels it bridges among those it sees. Read shows how the
// connection stands and the channels with their sessions. Data only: every facet imports it.

import {
	admin,
	arr,
	type Brand,
	bool,
	type IdOf,
	lit,
	method,
	nul,
	obj,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { discordPlugin } from "./plugin.ts";

/** A Discord channel's id (a snowflake, as Discord writes it): a text channel, a forum or a thread. */
export type ChannelId = Brand<string, "badlogic.discord.channel">;

/** A Discord channel's id as a schema (see `ChannelId`). */
export const ChannelId = str<ChannelId>({ min: 1, max: 32, pattern: "^[0-9]+$" });

/** A Discord user's id (a snowflake, as Discord writes it). */
export type UserId = Brand<string, "badlogic.discord.user">;

/** A Discord user's id as a schema (see `UserId`). */
export const UserId = str<UserId>({ min: 1, max: 32, pattern: "^[0-9]+$" });

/** The most users a bot's list of those it answers without a mention holds. */
export const USERS_MAX = 100;

/**
 * How a bot's connection to Discord stands: switched off, no token yet, connecting (also between retries), connected
 * as its Discord user, or failed for good until something changes (`token`: Discord refused the token; `intents`:
 * the Message Content intent is not enabled for the bot; `other`: anything else, `detail` Discord's words).
 */
export const BotStatus = union([
	obj({ kind: lit("off") }),
	obj({ kind: lit("no-token") }),
	obj({ kind: lit("connecting"), detail: str({ max: 1000 }) }),
	obj({ kind: lit("connected"), user: str({ max: 200 }) }),
	obj({ kind: lit("failed"), why: union([lit("token"), lit("intents"), lit("other")]), detail: str({ max: 1000 }) }),
]);

/** How a bot's connection stands (see `BotStatus`). */
export type BotStatus = Static<typeof BotStatus>;

/**
 * A channel of a bot: one it sees now (a text, announcement or forum channel of a server it is in) or one switched on
 * that it doesn't see (`name` and `guild` then `""`), whether it is bridged, whether it answers there without being
 * mentioned (`always`; whom: the bot's `users`), and its session once it has one.
 */
export const BotChannel = obj({
	channel: ChannelId,
	name: str({ max: 200 }),
	guild: str({ max: 200 }),
	on: bool(),
	always: bool(),
	session: union([SessionId, nul()]),
});

/** A channel of a bot (see `BotChannel`). */
export type BotChannel = Static<typeof BotChannel>;

/** The longest bot token taken (Discord's are about 72 characters). */
export const TOKEN_MAX = 200;

/** A Discord bot (see the file's head). */
export const BotKind = discordPlugin.thing("bot", {
	version: 2,
	// A bot connects to Discord with a credential and starts sessions for its maker: an Admin of the place, a person.
	make: { atLeast: admin, for: "people" },
	state: {
		status: BotStatus,
		token: bool(),
		application: str({ max: 32 }),
		enabled: bool(),
		channels: arr(BotChannel),
		/** Whom it answers without a mention, in the channels set to that; none listed: everyone. */
		users: arr(UserId),
	},
	methods: {
		/** Keeps `token` as the bot's token in Secrets (replacing the one before) and connects with it. */
		setToken: method(obj({ token: str({ min: 1, max: TOKEN_MAX }) })),
		/** Removes the bot's token: it disconnects. Safe to repeat. */
		removeToken: method(obj({})),
		/** Switches the bot on or off: off, it disconnects and bridges nothing. */
		setEnabled: method(obj({ enabled: bool() })),
		/** Switches the bridging of channel `channel` on or off; answers the channels on now. */
		switchChannel: method(obj({ channel: ChannelId, on: bool() }), arr(ChannelId)),
		/** Sets whether the bot answers in channel `channel` (and its threads) without being mentioned. */
		setAlways: method(obj({ channel: ChannelId, always: bool() })),
		/** Sets whom the bot answers without a mention in such channels; none: everyone. */
		setUsers: method(obj({ users: arr(UserId, { max: USERS_MAX }) })),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["status", "token", "application", "enabled", "channels", "users"],
			atLeast: viewer,
		},
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "setToken", "removeToken", "setEnabled", "switchChannel", "setAlways", "setUsers"],
			atLeast: admin,
		},
	},
});

/** A Discord bot's id. */
export type BotId = IdOf<typeof BotKind>;

/** A Discord bot's id as a schema. */
export const BotId = str<BotId>();
