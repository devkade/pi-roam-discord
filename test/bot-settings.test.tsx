// The bot's Settings part on page stand-ins, as a first-time user walks it: one next-step card by the bot's state
// (set up: the portal and the token's field; the intent: a button to the bot's page; a refused token: the page and the
// field; connected in no server: the invite button; channels to switch on; all set; switched off: a button to switch it
// on), each action a button or a link opening a new tab; the channels with their servers, switches and sessions' links;
// the bot's own rows once set up; a reader sees no card and turns nothing; the status line says how it stands, a
// failure with its fix as a link. Run with `npm run test:page`.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { useThing } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { BotSettings, BotStatusLine, SETTINGS_READ, STATUS_READ } from "../bot-settings.tsx";
import { type BotChannel, BotKind, type BotStatus, type ChannelId, type UserId } from "../contract.ts";

const pi = ids.workspace("pi");
const bot = ids.thing("b1", BotKind);
const session = ids.session("s1");
const APP = "123456789012345678";
const INVITE = `https://discord.com/oauth2/authorize?client_id=${APP}&scope=bot&permissions=274877975552`;
const BOT_PAGE = `https://discord.com/developers/applications/${APP}/bot`;
const CONNECTED: BotStatus = { kind: "connected", user: "Pi Bot" };

/** #general bridged to its session, #random seen and off. */
const CHANNELS: BotChannel[] = [
	{ channel: "100" as ChannelId, name: "general", guild: "Test server", on: true, always: false, session },
	{ channel: "102" as ChannelId, name: "random", guild: "Test server", on: false, always: false, session: null },
];

/** The bot as the stand-in serves it. */
type Bot = {
	readonly token: boolean;
	readonly application: string;
	readonly status: BotStatus;
	readonly enabled: boolean;
	readonly channels: readonly BotChannel[];
	readonly users?: readonly UserId[];
};

/** A bot not set up yet. */
const NEW: Bot = { token: false, application: "", status: { kind: "no-token" }, enabled: true, channels: [] };

/** A bot connected in one server, #general on. */
const RUNNING: Bot = { token: true, application: APP, status: CONNECTED, enabled: true, channels: CHANNELS };

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

/** The page with `state`'s bot in Pi, its reader holding `ticks`; every method taken and logged. */
async function opened(ticks: string[], state: Bot, saved?: Bot): Promise<PageStandIns> {
	const token = standInValue<boolean>(state.token);
	const application = standInValue(state.application);
	const channels = standInValue([...state.channels]);
	const status = standInValue(state.status);
	page = await pageStandIns(
		{
			builtIns: ["things", "transcript", "mentions", "preferences"],
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Pi",
				things: [{ thing: bot, kind: BotKind.name, name: "Pi Bot", ticks }],
			},
			serve: [
				// Each method is recorded as called (`log.calls`) and taken.
				standIn(BotKind, ({ self }) => ({
					status: () => status.watch(self),
					token: () => token.watch(self),
					application: () => application.watch(self),
					enabled: () => standInValue(state.enabled).watch(self),
					channels: () => channels.watch(self),
					users: () => standInValue([...(state.users ?? [])]).watch(self),
					setAlways: async () => null,
					setUsers: async () => null,
					// A save turns the bot into `saved`'s (another application's), as the server does; else it has a token.
					setToken: async () => {
						token.set(true);
						if (saved !== undefined) {
							application.set(saved.application);
							channels.set([...saved.channels]);
							status.set(saved.status);
						}
						return null;
					},
					removeToken: async () => null,
					setEnabled: async () => null,
					switchChannel: async () => ["100" as ChannelId, "102" as ChannelId],
				})),
			],
		},
		context,
	);
	page.render(<Settings />);
	return page;
}

/** The Settings part and the status line, held as their host holds them. */
function Settings() {
	const hold = useThing(BotKind, pi, bot, [...SETTINGS_READ, ...STATUS_READ]);
	if (hold.kind !== "ready") return null;
	const props = { readOnly: false, kept: null, route: NO_ROUTE, thing: bot, workspace: pi } as const;
	return (
		<>
			<BotStatusLine held={hold.held} {...props} />
			<BotSettings held={hold.held} {...props} />
		</>
	);
}

/** A part's route: none. */
const NO_ROUTE = { value: undefined, inner: [], go: () => {}, replace: () => {} };

/** The calls the page made of `method`, by their arguments. */
const calls = (on: PageStandIns, method: string) =>
	on.log.calls.filter((call) => call.method === method).map((call) => call.args);

/** An element by selector, once drawn. */
async function drawn<E extends Element>(selector: string): Promise<E> {
	return waitFor(() => {
		const found = document.querySelector<E>(selector);
		assert.ok(found, selector);
		return found;
	});
}

/** The next step's card shown now, by its step. */
const step = () => document.querySelector<HTMLElement>("[data-discord-step]")?.dataset.discordStep;

/** Action `name`'s link: its address and whether it opens a new tab. */
async function linkOf(name: string): Promise<[string, string]> {
	const link = await drawn<HTMLAnchorElement>(`[data-discord-action="${name}"]`);
	return [link.href, link.target];
}

it("sets a new bot up: the portal as a link, the token's field and Save; nothing else to do yet", async () => {
	const on = await opened(["read", "edit"], NEW);
	await drawn('[data-discord-step="setup"]');
	assert.deepEqual(await linkOf("portal"), ["https://discord.com/developers/applications", "_blank"]);
	assert.match(document.body.textContent ?? "", /Message Content Intent/);
	// No switch or rows of a bot that isn't set up.
	assert.equal(document.querySelector("[data-discord-enabled]"), null);
	const field = await drawn<HTMLInputElement>("[data-discord-token-field]");
	assert.equal(field.type, "password");
	await on.user.type(field, "secret-token");
	await on.user.click(document.querySelector<HTMLElement>("[data-discord-save-token]")!);
	await waitFor(() => assert.deepEqual(calls(on, "setToken"), [{ token: "secret-token" }]));
	// Saved: the next step takes over (here connecting), the token gone from the page.
	await waitFor(() => assert.equal(step(), "connecting"));
	assert.equal(document.body.textContent?.includes("secret-token"), false);
	assert.deepEqual(on.errors, []);
});

it("asks for the Message Content intent with a button to the bot's page, and says it waits", async () => {
	await opened(["read", "edit"], {
		...RUNNING,
		channels: [],
		status: { kind: "failed", why: "intents", detail: "4014 Disallowed intent(s)." },
	});
	await drawn('[data-discord-step="intents"]');
	assert.deepEqual(await linkOf("bot-page"), [BOT_PAGE, "_blank"]);
	assert.ok(document.querySelector("[data-discord-waiting]"));
	assert.equal((await drawn<HTMLAnchorElement>("[data-discord-portal-fix]")).href, BOT_PAGE);
	assert.match(
		document.querySelector("[data-discord-status]")?.textContent ?? "",
		/Waiting for the Message Content intent/,
	);
});

it("asks for a new token with the bot's page and the field when Discord refused it", async () => {
	await opened(["read", "edit"], {
		...RUNNING,
		application: "",
		channels: [],
		status: { kind: "failed", why: "token", detail: "4004 Authentication failed." },
	});
	await drawn('[data-discord-step="token"]');
	// The bot's id unknown: the portal's applications.
	assert.deepEqual(await linkOf("bot-page"), ["https://discord.com/developers/applications", "_blank"]);
	assert.ok(document.querySelector("[data-discord-token-field]"));
});

it("has a bot in no server added to one: the invite button and what happens then", async () => {
	await opened(["read", "edit"], { ...RUNNING, channels: [] });
	await drawn('[data-discord-step="invite"]');
	assert.deepEqual(await linkOf("invite"), [INVITE, "_blank"]);
	assert.match(document.body.textContent ?? "", /Authorize/);
	assert.match(
		document.querySelector("[data-discord-status]")?.textContent ?? "",
		/Connected as Pi Bot · in no server yet/,
	);
});

it("asks to switch channels on, each with its server, and offers another server", async () => {
	const on = await opened(["read", "edit"], {
		...RUNNING,
		channels: CHANNELS.map((channel) => ({ ...channel, on: false, session: null })),
	});
	await drawn('[data-discord-step="channels"]');
	const random = await drawn<HTMLElement>('[data-discord-channel="102"]');
	await on.user.click(random);
	await waitFor(() => assert.deepEqual(calls(on, "switchChannel"), [{ channel: "102", on: true }]));
	assert.match(document.body.textContent ?? "", /Test server/);
	assert.deepEqual(await linkOf("invite-another"), [INVITE, "_blank"]);
	assert.match(document.querySelector("[data-discord-status]")?.textContent ?? "", /in 1 server/);
});

it("says all is set once a channel is on, and links its session", async () => {
	await opened(["read", "edit"], RUNNING);
	await drawn('[data-discord-step="ready"]');
	assert.match(document.querySelector('[data-discord-step="ready"]')?.textContent ?? "", /#general/);
	const links = [...document.querySelectorAll("a[href]")].map((link) => link.getAttribute("href") ?? "");
	assert.equal(links.filter((href) => href.includes(session)).length, 1, "a link to #general's session");
});

it("switches a switched-off bot on with a button", async () => {
	const on = await opened(["read", "edit"], { ...RUNNING, enabled: false, status: { kind: "off" } });
	await drawn('[data-discord-step="off"]');
	await on.user.click(await drawn<HTMLElement>('[data-discord-action="switch-on"]'));
	await waitFor(() => assert.deepEqual(calls(on, "setEnabled"), [{ enabled: true }]));
});

it("shows a reader no card and no field, and no switch that turns", async () => {
	const on = await opened(["read"], RUNNING);
	await drawn('[data-discord-channel="102"]');
	assert.equal(step(), undefined);
	assert.equal(document.querySelector("[data-discord-token-field]"), null);
	assert.equal(document.querySelector("[data-discord-replace-field]"), null);
	await on.user.click(document.querySelector<HTMLElement>('[data-discord-channel="102"]')!);
	assert.deepEqual(calls(on, "switchChannel"), []);
});

it("says the old bot's sessions stay in Pi when another application's token starts the bot over", async () => {
	const on = await opened(["read", "edit"], RUNNING, {
		...RUNNING,
		application: "998877665544332211",
		channels: [],
		status: { kind: "connected", user: "Other Bot" },
	});
	await on.user.type(
		await drawn<HTMLInputElement>("[data-discord-replace-field] input, input[data-discord-replace-field]"),
		"other",
	);
	await on.user.click(await drawn<HTMLElement>("[data-discord-replace-token]"));
	await drawn('[data-discord-step="invite"]');
	assert.match(
		(await drawn<HTMLElement>("[data-discord-dropped]")).textContent ?? "",
		/The old bot's channel session stays in Pi; it is no longer bridged/,
	);
});

it("says nothing of dropped sessions for a new token of the same application", async () => {
	const on = await opened(["read", "edit"], RUNNING, RUNNING);
	await on.user.type(
		await drawn<HTMLInputElement>("[data-discord-replace-field] input, input[data-discord-replace-field]"),
		"reset",
	);
	await on.user.click(await drawn<HTMLElement>("[data-discord-replace-token]"));
	await waitFor(() => assert.equal(calls(on, "setToken").length, 1));
	await drawn('[data-discord-step="ready"]');
	assert.equal(document.querySelector("[data-discord-dropped]"), null);
});

it("sets a channel to need no mention, and whom that is for", async () => {
	const on = await opened(["read", "edit"], {
		...RUNNING,
		channels: CHANNELS.map((channel) => ({ ...channel, always: channel.on })),
	});
	assert.equal(document.querySelector('[data-discord-always="102"]'), null);
	await on.user.click(await drawn<HTMLElement>('[data-discord-always="100"]'));
	await waitFor(() => assert.deepEqual(calls(on, "setAlways"), [{ channel: "100", always: false }]));
	const field = await drawn<HTMLInputElement>("input[data-discord-users-field]");
	await on.user.type(field, "12x{Enter}");
	assert.deepEqual(calls(on, "setUsers"), []);
	await on.user.clear(field);
	await on.user.type(field, "12, 34");
	await on.user.click(await drawn<HTMLElement>("[data-discord-save-users]"));
	await waitFor(() => assert.deepEqual(calls(on, "setUsers"), [{ users: ["12", "34"] }]));
});
