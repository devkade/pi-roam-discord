// The bridge end to end: a real Pi Roam server with this plugin and a faux model, a stand-in Discord on localhost
// (`fake-discord.ts`). The owner adds a bot in Pi, pastes its token and switches a channel on; then a message in the
// channel makes the channel's session and its main agent's answer is posted back, and a message in a thread of it has
// the main agent spawn the thread's subagent, whose answers are posted to the thread (the subagent's "ready" and the
// main agent's "ok" stay in Pi). Also: a channel switched off and a bot's message are ignored, people writing in Pi get
// their answers in Pi only, an archived channel session is replaced, a refused token shows, the switch disconnects.
// One server per case: each case's world is its own.

import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type ConversationKey, inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { makeThing, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	thingsStore,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { type BotId, BotKind, type ChannelId, type UserId } from "../contract.ts";
import { DiscordRelay } from "../own.ts";
import { FAKE_APPLICATION, FakeDiscord } from "./fake-discord.ts";
import { BoxKind } from "./plugins/box/contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** The stand-in machine kind's plugin (a machine that is not This device). */
const BOX = fileURLToPath(new URL("./plugins/box/", import.meta.url));

/**
 * The plugin's own files in a folder of their own: the repository can't be a test server's plugin, as Pi Roam's
 * built-in plugins under its `node_modules` would lie inside it.
 */
async function pluginCopy(): Promise<string> {
	const copy = await mkdtemp(join(tmpdir(), "discord-plugin-"));
	for (const name of await readdir(ROOT))
		if ((/\.(ts|tsx|json|md)$/.test(name) && name !== "package-lock.json") || name === "discord")
			await cp(join(ROOT, name), join(copy, name), { recursive: true });
	return copy;
}
/** A bot token as Discord makes them: its first part the bot's (its application's) id in base64. */
function tokenOf(application: string, secret: string): string {
	return `${btoa(application).replace(/=+$/, "")}.GabcDE.${secret}`;
}

const TOKEN = tokenOf(FAKE_APPLICATION, "first");
/** The same application's token after Reset Token. */
const RESET = tokenOf(FAKE_APPLICATION, "reset");
/** Another application's bot, in no server. */
const OTHER_APPLICATION = "998877665544332211";
const OTHER = tokenOf(OTHER_APPLICATION, "other");
const GENERAL = "100" as ChannelId;
const THREAD = "300";
const RANDOM = "102";

/**
 * The main agent's answers, in the order its requests come: the channel's answer, the bridge's script (the subagent on
 * a model of its own, so its answers are its own script's), and its "ok" (the faux model answers a conversation by how
 * many answers it has).
 */
function mainScript(threadModel: unknown): string[] {
	return [
		"Hello from the channel.",
		callAnswer("codemode", {
			code:
				'const name = "discord-300";\n' +
				`try { return await tools.pi__subagents__tools__spawn({ name, task: "Answer with the one word: ready", context: "fork", model: ${JSON.stringify(threadModel)}, wait: true }); }\n` +
				'catch { return await tools.pi__subagents__tools__send({ to: name, message: "Answer with the one word: ready", wait: true }); }',
		}),
		"ok",
		"Second answer.",
	];
}

/** The thread's subagent's answers: its "ready", then its answer to the thread's message. */
// Forked from the main conversation after its one answer, the subagent's first request has one answer before it.
const THREAD_SCRIPT = ["(the main conversation's)", "ready", "Hello from the thread.", "Thread again."];

let t: TestServer;
let discord: FakeDiscord;
let owner: PagePerson;
let bot: BotId;
let pi: WorkspaceId;
let plugin: string;

/** Runs `fn` as the owner, over a link signed in as them. */
async function asOwner<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return (await t.client(owner, context)).root(fn, context);
}

beforeEach(async () => {
	discord = await FakeDiscord.start({
		token: TOKEN,
		guild: { id: "g1", name: "Test server" },
		channels: [
			{ id: GENERAL, type: 0, name: "general" },
			{ id: "101", type: 2, name: "voice" },
			{ id: RANDOM, type: 0, name: "random" },
		],
		more: [{ id: THREAD, type: 11, name: "Ideas", parent_id: GENERAL }],
		others: [
			{ token: OTHER, application: OTHER_APPLICATION, name: "Other Bot" },
			{ token: RESET, application: FAKE_APPLICATION, name: "Pi Bot", joined: true },
		],
	});
	process.env.PI_DISCORD_GATEWAY_URL = discord.gateway;
	process.env.PI_DISCORD_API_URL = discord.api;
	plugin = await pluginCopy();
	t = await testServer({ plugins: [plugin, TEST_MODEL_PROVIDER, BOX] }, context);
	owner = await machineOwner(t, context);
	pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const threads = await testModelProvider(
		t,
		{ workspace: pi, by: owner, script: THREAD_SCRIPT, name: "Threads" },
		context,
	);
	const threadModel = { provider: threads, model: ids.model("faux-1"), thinking: "off" } as const;
	const provider = await testModelProvider(t, { workspace: pi, by: owner, script: mainScript(threadModel) }, context);
	// New sessions in Pi start on the faux model: Pi's session defaults name it.
	const defaults = await until(
		(await t.host.get(OneThing, { kind: SessionDefaultsKind.name }, context)).thing,
		(id) => id !== "",
		within("Pi's session defaults", context),
	);
	await asOwner(async (ctx) => {
		const ref = await ctx.get(SessionDefaultsKind.contract, {
			workspace: pi,
			thing: ids.thing(defaults, SessionDefaultsKind),
		});
		await withTicks(ref, "edit")!.setFields(
			{ model: { provider, model: ids.model("faux-1"), thinking: "off" } },
			ctx,
		);
	});
	bot = await t.host.root(
		async (ctx) =>
			(
				await makeThing(
					await ctx.get(Things, {}),
					BotKind,
					{ workspace: pi, name: "Pi Bot", input: {}, by: { kind: "person", person: owner.person } },
					ctx,
				)
			).thing,
		context,
	);
	// The owner pastes the token and switches #general on once the bot sees it.
	await asOwner(async (ctx) => {
		const ref = await ctx.get(BotKind.contract, { workspace: pi, thing: bot });
		const edit = withTicks(ref, "edit")!;
		await edit.setToken({ token: TOKEN }, ctx);
		await until(ref.status!, (status) => status.kind === "connected", within("the bot connected", ctx));
		// Its application's id, for its invite link: Discord's READY names it.
		assert.equal(await until(ref.application!, (id) => id !== "", within("its application", ctx)), FAKE_APPLICATION);
		const seen = await until(ref.channels!, (channels) => channels.length === 2, within("#general seen", ctx));
		// Only text, announcement and forum channels are offered: the voice channel is not.
		assert.deepEqual(
			seen.map((channel) => [channel.channel, channel.name, channel.guild, channel.on]),
			[
				[GENERAL, "general", "Test server", false],
				[RANDOM, "random", "Test server", false],
			],
		);
		assert.deepEqual(await edit.switchChannel({ channel: GENERAL, on: true }, ctx), [GENERAL]);
	});
});

afterEach(async () => {
	await t?.close(context);
	await discord?.close();
	if (plugin !== undefined) await rm(plugin, { recursive: true, force: true });
	delete process.env.PI_DISCORD_GATEWAY_URL;
	delete process.env.PI_DISCORD_API_URL;
});

it("bridges a channel to a session of its own and a thread to a subagent of it", async () => {
	discord.message(GENERAL, "Ann", "Hi bot!", "mention");
	await discord.until((posted) => posted.some((post) => post.content === "Hello from the channel."));
	assert.deepEqual(contents(), [{ channel: GENERAL, content: "Hello from the channel." }]);
	// The channel has its session now, shown on the bot.
	const session = await asOwner(async (ctx) => {
		const ref = await ctx.get(BotKind.contract, { workspace: pi, thing: bot });
		const [general] = (
			await until(ref.channels!, (channels) => channels[0]?.session !== null, within("the session", ctx))
		).filter((channel) => channel.channel === GENERAL);
		return general?.session;
	});
	assert.ok(session);

	discord.message(THREAD, "Ann", "A thread question", "mention");
	await discord.until((posted) => posted.some((post) => post.content === "Hello from the thread."));
	// The subagent's "ready" and the main agent's "ok" stay in Pi.
	assert.deepEqual(contents(), [
		{ channel: GENERAL, content: "Hello from the channel." },
		{ channel: THREAD, content: "Hello from the thread." },
	]);
	assert.ok(discord.typing.includes(GENERAL));
	assert.ok(discord.typing.includes(THREAD));
	// The thread's next message goes to its subagent at once: the main agent hears nothing of it.
	discord.message(THREAD, "Bob", "And another", "mention");
	await discord.until((posted) => posted.some((post) => post.content === "Thread again."));
	assert.deepEqual(contents().at(-1), { channel: THREAD, content: "Thread again." });
	assert.equal(discord.posted.length, 3);
});

it("takes no message of a channel switched off, nor a bot's", async () => {
	discord.message(RANDOM, "Ann", "Anyone?", "mention");
	discord.dispatch("MESSAGE_CREATE", {
		id: "b1",
		channel_id: GENERAL,
		type: 0,
		content: "beep",
		author: { id: "other-bot", username: "otherbot", bot: true },
	});
	discord.message(GENERAL, "Ann", "Hi bot!", "mention");
	await discord.until((posted) => posted.length > 0);
	assert.deepEqual(contents(), [{ channel: GENERAL, content: "Hello from the channel." }]);
	const channels = await asOwner(async (ctx) =>
		until(
			(await ctx.get(BotKind.contract, { workspace: pi, thing: bot })).channels!,
			(list) => list.some((channel) => channel.session !== null),
			within("general's session", ctx),
		),
	);
	assert.deepEqual(
		channels.map((channel) => [channel.channel, channel.session !== null]),
		[
			[GENERAL, true],
			[RANDOM, false],
		],
	);
});

it("posts no answer to people writing in Pi: their talk with the channel's session stays there", async () => {
	discord.message(GENERAL, "Ann", "Hi bot!", "mention");
	await discord.until((posted) => posted.length > 0);
	const session = await asOwner(async (ctx) => {
		const ref = await ctx.get(BotKind.contract, { workspace: pi, thing: bot });
		return (await until(ref.channels!, (list) => list[0]?.session !== null, within("the session", ctx)))[0]!.session!;
	});
	// The owner writes in the session in Pi; its run (a script, then "ok") answers them alone.
	await asOwner(async (ctx) => {
		const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const [row] = (await until(things.list, (list) => list.rows.length > 0, within("A's row", ctx))).rows;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
		const main = (await until(agent.main, (key) => key !== null, within("A's main", ctx)))!;
		const feed = await ctx.get(AgentConversation, { session, conversation: main });
		await withTicks(feed, "send")!.submit({ parts: ["From Pi"], whenBusy: "steer", requestId: uuidv7() }, ctx);
		await until(
			withTicks(feed, "read")!.view,
			(view) => answers(view as ConversationView | null).includes("ok"),
			within("the answer in Pi", ctx),
		);
	});
	discord.message(GENERAL, "Ann", "Still there?", "mention");
	await discord.until((posted) => posted.length > 1);
	assert.deepEqual(
		discord.posted.map((post) => post.content),
		["Hello from the channel.", "Second answer."],
	);
});

it("starts a new session for a channel whose session was archived", async () => {
	discord.message(GENERAL, "Ann", "Hi bot!", "mention");
	await discord.until((posted) => posted.length > 0);
	const sessionNow = () =>
		asOwner(async (ctx) => {
			const ref = await ctx.get(BotKind.contract, { workspace: pi, thing: bot });
			return (await until(ref.channels!, (list) => list[0]?.session !== null, within("a session", ctx)))[0]!
				.session!;
		});
	const first = await sessionNow();
	await (await thingsStore(t.host, context)).setArchived({ parent: pi, workspace: first, archived: true }, context);
	discord.message(GENERAL, "Ann", "Anyone home?", "mention");
	await discord.until((posted) => posted.length > 1);
	// The new session's first answer: the script's first.
	assert.deepEqual(
		discord.posted.map((post) => post.content),
		["Hello from the channel.", "Hello from the channel."],
	);
	assert.notEqual(await sessionNow(), first);
});

/** The bot's reference, as the owner holds it, for `fn`. */
function onBot<T>(fn: (ref: Reference<typeof BotKind.contract>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return asOwner(async (ctx) => fn(await ctx.get(BotKind.contract, { workspace: pi, thing: bot }), ctx));
}

it("starts over for another application's token: channels and links dropped, their sessions kept in Pi", async () => {
	discord.message(GENERAL, "Ann", "Hi bot!", "mention");
	await discord.until((posted) => posted.length > 0);
	const session = await onBot(
		async (ref, ctx) =>
			(await until(ref.channels!, (list) => list[0]?.session !== null, within("the session", ctx)))[0]!.session!,
	);
	await onBot(async (ref, ctx) => {
		await withTicks(ref, "edit")!.setToken({ token: OTHER }, ctx);
		await until(
			ref.status!,
			(status) => status.kind === "connected" && status.user === "Other Bot",
			within("the other bot connected", ctx),
		);
		assert.equal(
			await until(ref.application!, (id) => id === OTHER_APPLICATION, within("its id", ctx)),
			OTHER_APPLICATION,
		);
		// The other bot is in no server: nothing of the first one's is listed.
		await until(ref.channels!, (list) => list.length === 0, within("no channels", ctx));
	});
	// Its session stays in Pi, as it was.
	const [state] = await t.host.root(
		async (ctx) => (await ctx.get(Things, {})).archivedOf({ workspaces: [session] }, ctx),
		context,
	);
	assert.deepEqual(state, { workspace: session, archived: false });
	// Back to the first application: it starts over too, #general off and unlinked.
	await onBot(async (ref, ctx) => {
		await withTicks(ref, "edit")!.setToken({ token: TOKEN }, ctx);
		const list = await until(ref.channels!, (now) => now.length === 2, within("its channels again", ctx));
		assert.deepEqual(
			list.map((channel) => [channel.channel, channel.on, channel.session]),
			[
				[GENERAL, false, null],
				[RANDOM, false, null],
			],
		);
	});
});

it("keeps everything for a new token of the same application (Reset Token)", async () => {
	discord.message(GENERAL, "Ann", "Hi bot!", "mention");
	await discord.until((posted) => posted.length > 0);
	const before = await onBot(async (ref, ctx) =>
		until(ref.channels!, (list) => list[0]?.session !== null, within("the session", ctx)),
	);
	await onBot(async (ref, ctx) => {
		await withTicks(ref, "edit")!.setToken({ token: RESET }, ctx);
		await until(ref.status!, (status) => status.kind === "connected", within("connected again", ctx));
		await until(
			ref.channels!,
			(list) => JSON.stringify(list) === JSON.stringify(before),
			within("its channels as they were", ctx),
		);
	});
	discord.message(GENERAL, "Ann", "Still there?", "mention");
	await discord.until((posted) => posted.length > 1);
	assert.deepEqual(
		discord.posted.map((post) => post.channel),
		[GENERAL, GENERAL],
	);
});

it("lists no channel of a server the bot was removed from", async () => {
	discord.dispatch("GUILD_DELETE", { id: "g1" });
	await onBot(async (ref, ctx) => {
		await until(ref.channels!, (list) => list.length === 0, within("the server gone", ctx));
		assert.match(JSON.stringify(ref.status!.value), /connected/);
	});
});

/** #general's session, once it has one. */
function generalSession(): Promise<SessionId> {
	return onBot(async (ref, ctx) => {
		const list = await until(
			ref.channels!,
			(now) => now.some((channel) => channel.channel === GENERAL && channel.session !== null),
			within("#general's session", ctx),
		);
		return list.find((channel) => channel.channel === GENERAL)!.session!;
	});
}

/** The texts of the inputs of `session`'s main conversation, oldest first. */
function inputsOf(session: SessionId): Promise<string[]> {
	return asOwner(async (ctx) => {
		const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const [row] = (await until(things.list, (list) => list.rows.length > 0, within("A's row", ctx))).rows;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
		const main = (await until(agent.main, (key) => key !== null, within("A's main", ctx)))!;
		const feed = await ctx.get(AgentConversation, { session, conversation: main });
		const view = (await until(
			withTicks(feed, "read")!.view,
			(now) => now !== null,
			within("the view", ctx),
		)) as ConversationView;
		return view.entries.flatMap((entry) => {
			if (inputAuthor(entry) === undefined) return [];
			const message = entry.model?.[0];
			if (message?.role !== "user" || typeof message.content === "string") return [];
			return [message.content.map((part) => (part.type === "text" ? part.text : "")).join("")];
		});
	});
}

/** Whether `text` holds `parts` in this order. */
function inOrder(text: string, parts: readonly string[]): boolean {
	let at = -1;
	for (const part of parts) {
		const found = text.indexOf(part, at + 1);
		if (found <= at) return false;
		at = found;
	}
	return true;
}

it("starts no run for a message that doesn't mention the bot", async () => {
	discord.message(GENERAL, "Ann", "Just chatting");
	discord.message(GENERAL, "Bob", "Me too");
	discord.message(GENERAL, "Ann", "Now you", "mention");
	await discord.until((posted) => posted.length > 0);
	const inputs = await inputsOf(await generalSession());
	assert.equal(inputs.length, 1, "one input: the mention's batch");
	assert.deepEqual(
		discord.posted.map((post) => post.content),
		["Hello from the channel."],
	);
});

it("answers without a mention where it is set to, only the users listed, never a bot", async () => {
	await onBot(async (ref, ctx) => {
		await withTicks(ref, "edit")!.setAlways({ channel: GENERAL, always: true }, ctx);
		await until(ref.channels!, (list) => list.some((each) => each.always), within("always on", ctx));
	});
	discord.dispatch("MESSAGE_CREATE", {
		id: "1",
		channel_id: GENERAL,
		type: 0,
		content: "beep",
		author: { id: "777", username: "otherbot", bot: true },
	});
	const ann = discord.message(GENERAL, "Ann", "No mention");
	await discord.until((posted) => posted.length === 1);
	assert.equal((await inputsOf(await generalSession())).length, 1);
	assert.ok(ann);
	await onBot(async (ref, ctx) => {
		await withTicks(ref, "edit")!.setUsers({ users: ["999" as UserId] }, ctx);
		await until(ref.users!, (list) => list.length === 1, within("the list", ctx));
	});
	discord.message(GENERAL, "Ann", "not listed");
	discord.dispatch("MESSAGE_CREATE", {
		id: String((BigInt(Date.now() + 60_000) - 1_420_070_400_000n) << 22n),
		channel_id: GENERAL,
		type: 0,
		content: "listed",
		author: { id: "999", username: "lee" },
	});
	await discord.until((posted) => posted.length === 2);
	const inputs = await inputsOf(await generalSession());
	assert.equal(inputs.length, 2);
	assert.ok(inOrder(inputs[1]!, ["): not listed", "): listed"]), inputs[1]);
});

it("sends the messages since the channel was switched on with the mention as one input, oldest first", async () => {
	for (const [i, author] of ["Ann", "Bob", "Cy", "Bob", "Ann"].entries())
		discord.message(GENERAL, author, `line ${i + 1}`);
	discord.message(GENERAL, "Dee", "what do you think?", "mention");
	await discord.until((posted) => posted.length > 0);
	const [input] = await inputsOf(await generalSession());
	assert.ok(
		inOrder(input!, [
			"[Discord #general (Test server): 6 messages",
			"Ann (<@",
			"): line 1",
			"): line 2",
			"Cy (<@",
			"): line 3",
			"): line 4",
			"): line 5",
			"Dee (<@",
			"): what do you think?",
		]),
		input,
	);
	// The bot's mention is taken out of the text.
	assert.equal(input!.includes(`<@${FAKE_APPLICATION}>`), false, input);
});

it("sends a second mention only what came after the first", async () => {
	discord.message(GENERAL, "Ann", "early");
	discord.message(GENERAL, "Ann", "first question", "mention");
	await discord.until((posted) => posted.length > 0);
	discord.message(GENERAL, "Bob", "later");
	discord.message(GENERAL, "Bob", "second question", "mention");
	await discord.until((posted) => posted.length > 1);
	const inputs = await inputsOf(await generalSession());
	assert.equal(inputs.length, 2);
	assert.ok(inOrder(inputs[1]!, ["since the last one you were sent", "): later", "): second question"]), inputs[1]);
	// Nothing of the first batch, nor the bot's own answer.
	for (const old of ["early", "first question", "Hello from the channel."])
		assert.equal(inputs[1]!.includes(old), false, `${old} in ${inputs[1]}`);
});

it("posts the answer as a reply to the mention", async () => {
	const mention = discord.message(GENERAL, "Ann", "Hi bot!", "mention");
	await discord.until((posted) => posted.length > 0);
	assert.equal(discord.posted[0]!.replyTo, mention);
});

it("answers the channel commands as replies, and keeps them out of the next batch", async () => {
	// Before any session: nothing runs.
	const stop = discord.message(GENERAL, "Ann", "stop", "mention");
	await discord.until((posted) => posted.length > 0);
	assert.deepEqual(discord.posted[0], { channel: GENERAL, content: "Nothing is running.", replyTo: stop });
	discord.message(GENERAL, "Ann", "Hi bot!", "mention");
	await discord.until((posted) => posted.length > 1);
	const status = discord.message(GENERAL, "Ann", "/STATUS", "mention");
	await discord.until((posted) => posted.length > 2);
	assert.match(discord.posted[2]!.content, /Working: no/);
	assert.equal(discord.posted[2]!.replyTo, status);
	discord.message(GENERAL, "Ann", "and now?", "mention");
	await discord.until((posted) => posted.length > 3);
	const inputs = await inputsOf(await generalSession());
	assert.equal(inputs.length, 2);
	assert.equal(inputs[1]!.includes("STATUS"), false, inputs[1]);
});

it("downloads a mention's attachments into the session's machine, their paths in the input", async () => {
	const bytes = new TextEncoder().encode("hello from a file");
	discord.message(GENERAL, "Ann", "look at this", "mention", [{ name: "notes.txt", bytes }]);
	await discord.until((posted) => posted.length > 0);
	const [input] = await inputsOf(await generalSession());
	const path = /\[attachment: notes\.txt, saved at ([^\]]+)\]/.exec(input!)?.[1];
	assert.ok(path, input);
	assert.equal(await readFile(path, "utf8"), "hello from a file");
});

it("catches up on a mention it missed while offline, with what came before it", async () => {
	discord.message(GENERAL, "Ann", "Hi bot!", "mention");
	await discord.until((posted) => posted.length > 0);
	await onBot(async (ref, ctx) => {
		await withTicks(ref, "edit")!.setEnabled({ enabled: false }, ctx);
		await until(ref.status!, (status) => status.kind === "off", within("the bot off", ctx));
	});
	// Written while the bot is offline: nobody hears it now.
	discord.message(GENERAL, "Bob", "while you were away");
	discord.message(GENERAL, "Bob", "are you there?", "mention");
	await onBot(async (ref, ctx) => {
		await withTicks(ref, "edit")!.setEnabled({ enabled: true }, ctx);
	});
	await discord.until((posted) => posted.length > 1);
	const inputs = await inputsOf(await generalSession());
	assert.equal(inputs.length, 2);
	assert.ok(inOrder(inputs[1]!, ["): while you were away", "): are you there?"]), inputs[1]);
});

it("posts a file an agent sends to its channel, refused past the server's limit", async () => {
	discord.message(GENERAL, "Ann", "Hi bot!", "mention");
	await discord.until((posted) => posted.length > 0);
	const session = await generalSession();
	// As the session's worker does for its agent's send_file (the file read from its machine).
	const asWorker = <T>(fn: (relay: Reference<typeof DiscordRelay>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		t.host.root(async (ctx) => fn(await ctx.get(DiscordRelay, { session }), ctx), context, {
			principal: { kind: "worker", session },
		});
	const data = new TextEncoder().encode("a,b\n1,2\n");
	const sent = await asWorker((relay, ctx) =>
		relay.sendFile({ conversation: "1" as ConversationKey, name: "table.csv", data, text: "Here it is" }, ctx),
	);
	assert.deepEqual(sent, { channel: GENERAL });
	await discord.until((posted) => posted.length > 1);
	const posted = discord.posted[1]!;
	assert.deepEqual([posted.channel, posted.content, posted.file?.name], [GENERAL, "Here it is", "table.csv"]);
	assert.deepEqual([...posted.file!.bytes], [...data]);
	await assert.rejects(
		asWorker((relay, ctx) =>
			relay.sendFile(
				{ conversation: "1" as ConversationKey, name: "big.bin", data: new Uint8Array(11 * 1048576) },
				ctx,
			),
		),
		/at most 10 MiB/,
	);
});

it("writes attachments through the connection of the session's machine, whatever its kind", async () => {
	const root = await realpath(await mkdtemp(join(tmpdir(), "discord-box-")));
	process.env.DISCORD_BOX_ROOT = root;
	try {
		const box = await t.host.root(
			async (ctx) =>
				(
					await makeThing(
						await ctx.get(Things, {}),
						BoxKind,
						{ workspace: pi, name: "Box", input: {}, by: { kind: "person", person: owner.person } },
						ctx,
					)
				).thing,
			context,
		);
		// New sessions in Pi work in the box's folder.
		const defaults = await until(
			(await t.host.get(OneThing, { kind: SessionDefaultsKind.name }, context)).thing,
			(id) => id !== "",
			within("Pi's session defaults", context),
		);
		await asOwner(async (ctx) => {
			const ref = await ctx.get(SessionDefaultsKind.contract, {
				workspace: pi,
				thing: ids.thing(defaults, SessionDefaultsKind),
			});
			await withTicks(ref, "edit")!.setFields(
				{ location: { kind: "folder", location: { machine: box as unknown as MachineId, folder: root } } },
				ctx,
			);
		});
		discord.message(GENERAL, "Ann", "a file", "mention", [
			{ name: "data.txt", bytes: new TextEncoder().encode("boxed") },
		]);
		await discord.until((posted) => posted.length > 0);
		const session = await generalSession();
		const [input] = await inputsOf(session);
		const path = /\[attachment: data\.txt, saved at ([^\]]+)\]/.exec(input!)?.[1];
		assert.ok(path?.startsWith(join(root, "uploads", session)), input);
		assert.equal(await readFile(path!, "utf8"), "boxed");
	} finally {
		delete process.env.DISCORD_BOX_ROOT;
		await rm(root, { recursive: true, force: true });
	}
});

it("says Discord refused the token", async () => {
	await asOwner(async (ctx) => {
		const ref = await ctx.get(BotKind.contract, { workspace: pi, thing: bot });
		await withTicks(ref, "edit")!.setToken({ token: "wrong" }, ctx);
		await until(
			ref.status!,
			(status) => status.kind === "failed" && status.why === "token",
			within("the token refused", ctx),
		);
		assert.equal(ref.token!.value, true);
	});
});

it("disconnects when switched off, and connects again when switched on", async () => {
	await asOwner(async (ctx) => {
		const ref = await ctx.get(BotKind.contract, { workspace: pi, thing: bot });
		const edit = withTicks(ref, "edit")!;
		await edit.setEnabled({ enabled: false }, ctx);
		await until(ref.status!, (status) => status.kind === "off", within("the bot off", ctx));
		await edit.setEnabled({ enabled: true }, ctx);
		await until(ref.status!, (status) => status.kind === "connected", within("the bot on again", ctx));
	});
	assert.equal(discord.connections, 1);
});

/** The final answers' texts in a conversation's window. */
function answers(view: ConversationView | null): string[] {
	return (view?.entries ?? []).flatMap((entry) => {
		const message = entry.model?.[0];
		if (entry.kind !== "pi.assistant" || message?.role !== "assistant") return [];
		return [message.content.map((part) => (part.type === "text" ? part.text : "")).join("")];
	});
}

/** What was posted, by channel and words. */
function contents(): { channel: string; content: string }[] {
	return discord.posted.map(({ channel, content }) => ({ channel, content }));
}
