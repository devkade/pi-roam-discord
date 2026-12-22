// The Discord plugin on a session's worker: one always-installed extension. In a session bridged to a Discord channel
// it tells the main agent and the threads' subagents how they are bridged (a prompt section), and reports each run's
// end of those conversations to the server (`DiscordRelay`), which posts the answers to Discord. A run that only
// answered people writing in Pi, or only the bridge's own request to start a thread's subagent, is not reported: its
// answer stays in Pi. In any other session it does nothing but hold the relay, which answers `null` there.

import { type Context, contribute, defineFacet, type Reference, until } from "@earendil-works/pi-roam/v1";
import { conversationKey, inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import {
	chord,
	defineExtension,
	type EntryId,
	type EntryRecord,
	GenerationTask,
	hook,
	type RunEnd,
	type RunEndApi,
	section,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionSettings, thingTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { serveChannelWorker } from "./channel-worker.ts";
import { BotKind } from "./contract.ts";
import { BRIDGE_NAME, type Bridge, DiscordRelay, type RunEnded, threadOfAgent } from "./own.ts";
import { discordPlugin } from "./plugin.ts";
import { SEND_DESCRIPTION, SEND_INSTRUCTIONS, sendFileTool } from "./send-file-tool.ts";

/** How long a run's end waits for the server's first word on the bridge before it reports anyway. */
const BRIDGE_WAIT_MS = 2_000;

/** How many entries of a run are read at most to find its inputs (a page is 100). */
const RUN_PAGES_MAX = 50;

/** Run failures that are nobody's news in Discord: a Stop, a reset, nothing to answer. */
const QUIET_FAILURES: ReadonlySet<string> = new Set(["aborted", "reset", "nothing_to_answer"]);

export default defineFacet((host, self) => {
	serveChannelWorker(host);
	thingTools(self, BotKind, {
		description: SEND_DESCRIPTION,
		instructions: SEND_INSTRUCTIONS,
		tools: () => [sendFileTool()],
	});
	// The extension reads registries and holds the relay: a registry is read from an object's `self`.
	contribute(host, discordPlugin.id("relay"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		const settings = self.registry(SessionSettings);
		const relay = self.get(DiscordRelay, { session });
		/** Which conversation `api`'s is to the bridge: the main one, a thread's subagent, or none of its. */
		const roleOf = (conversation: Parameters<typeof conversationKey>[0]) => {
			const now = settings.value;
			if (now === undefined || now === null || !now.known) return undefined;
			const key = conversationKey(conversation);
			if (now.main === key) return { key, main: true } as const;
			const name = now.conversations.get(key)?.name;
			return name !== undefined && threadOfAgent(name) !== undefined
				? ({ key, main: false, subagent: name } as const)
				: undefined;
		};
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: discordPlugin.id("bridge"),
				sections: [
					// Read as it is now, never waited for: no request of any session waits on the bridge.
					section("discord", ({ conversationId }) => {
						const role = roleOf(conversationId);
						if (role === undefined) return undefined;
						const bridge = bridgeKnown(relay);
						if (bridge === null || bridge === undefined) return undefined;
						return role.main ? mainText(bridge) : THREAD_TEXT;
					}),
				],
				hooks: [
					hook(GenerationTask, {
						onRunEnd: async (end, api, context) => {
							const role = roleOf(api.conversationId);
							if (role === undefined || (await bridgeNow(relay, context)) === null) return;
							const ended = await reportOf(end, api, context);
							if (ended === undefined) return;
							await chord(
								async (ctx) =>
									(await ctx.get(DiscordRelay, { session })).ended(
										{
											conversation: role.key,
											main: role.main,
											...(role.main ? {} : { subagent: role.subagent }),
											end: ended,
										},
										ctx,
									),
								context,
							);
						},
					}),
				],
			}),
		]);
	});
});

/** The bridge as the server said it last; `undefined` before its first word. */
function bridgeKnown(relay: Reference<typeof DiscordRelay>): Bridge | null | undefined {
	try {
		return relay.bridge.value;
	} catch {
		return undefined;
	}
}

/**
 * The bridge as the server says it now (`null`: this session is no channel's), waiting a moment for its first word;
 * `undefined` when none came (a cold link): a section is then left out, a run's end still reported.
 */
async function bridgeNow(relay: Reference<typeof DiscordRelay>, context: Context): Promise<Bridge | null | undefined> {
	const known = bridgeKnown(relay);
	if (known !== undefined) return known;
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			until(relay.bridge, () => true, context),
			new Promise<undefined>((resolve) => {
				timer = setTimeout(() => resolve(undefined), BRIDGE_WAIT_MS);
			}),
		]);
	} catch {
		return undefined;
	} finally {
		clearTimeout(timer);
	}
}

/** What run end `end` reports, read through `api`; `undefined`: nothing for Discord (see the file's head). */
async function reportOf(end: RunEnd, api: RunEndApi, context: Context): Promise<RunEnded | undefined> {
	if (end.kind === "unanswered") {
		if (QUIET_FAILURES.has(end.reason)) return undefined;
		if (end.first !== undefined && end.last !== undefined && !(await forDiscord(api, end.first, end.last, context)))
			return undefined;
		return { kind: "failed", reason: end.reason, detail: (end.detail ?? "").slice(0, 2000) };
	}
	if (!(await forDiscord(api, end.first, end.last, context))) return undefined;
	const text = answerText(await api.entry(end.answer, context));
	return text === "" ? undefined : { kind: "answer", text };
}

/**
 * Whether the run from entry `first` to `last` answers anyone but people writing in Pi and the bridge's own requests:
 * a Discord message, a subagent's report, another agent; also a run with no input (a resumed one) or one too long to
 * read whole.
 */
async function forDiscord(api: RunEndApi, first: EntryId, last: EntryId, context: Context): Promise<boolean> {
	let cursor: Parameters<RunEndApi["entries"]>[2];
	let inputs = 0;
	for (let page = 0; page < RUN_PAGES_MAX; page++) {
		const read = await api.entries({ minEntryId: first, maxEntryId: last, order: "ascending" }, 100, cursor, context);
		for (const entry of read.items) {
			const author = inputAuthor(entry);
			if (author === undefined) continue;
			inputs++;
			if (author.kind === "person") continue;
			if (author.kind === "plugin" && author.plugin === discordPlugin.name && author.name === BRIDGE_NAME) continue;
			return true;
		}
		cursor = read.next;
		if (cursor === undefined) return inputs === 0;
	}
	return true;
}

/** An answer's words: its assistant message's text parts, joined; `""` for none. */
function answerText(entry: EntryRecord | undefined): string {
	const message = entry?.model?.[0];
	if (message?.role !== "assistant") return "";
	return message.content
		.flatMap((part) => (part.type === "text" ? [part.text] : []))
		.join("")
		.trim();
}

/** What the main agent of a channel's session is told (English: prompts are never translated). */
function mainText({ channel, guild }: Bridge): string {
	const where =
		channel === ""
			? "a Discord channel"
			: `the Discord channel #${channel}${guild === "" ? "" : ` of the server "${guild}"`}`;
	return (
		`This session is ${where}, bridged by the Discord plugin. You are pulled in when someone mentions you there, ` +
		"or writes there at all where people set the channel to need no mention: an input from the Discord plugin is what " +
		"was written in the channel since the last one you were sent, oldest first, " +
		"one `Name (<@id>): text` paragraph each (write <@id> to mention someone), its last one the message to " +
		"answer; attachments are saved on your machine, their paths given. Your final answer of each run is posted to the " +
		"channel as the reply, unless the run only answered people writing in Pi: write Discord Markdown (no tables, no " +
		`HTML); a long answer is split into messages of 2000 characters. To send a file, call ${SEND_FILE_NAME}. ` +
		"Each thread of the channel has a subagent of its own, named " +
		"discord-<thread id>, which the Discord plugin talks to directly: never message those subagents or repeat their " +
		`answers. When "${BRIDGE_NAME}" asks you to start or wake one, do exactly what it says and nothing else.`
	);
}

/** The send-file tool's name as the agents call it. */
const SEND_FILE_NAME = "badlogic__discord__bot__send_file";

/** What a thread's subagent is told (English, as above). */
const THREAD_TEXT =
	"You are the agent of a Discord thread, bridged by the Discord plugin. You are pulled in when someone mentions you " +
	"there, or writes there at all where people set its channel to need no mention: an input from the Discord plugin is " +
	"what was written in the thread since the last one you were sent, oldest " +
	"first, one `Name (<@id>): text` paragraph each, its last one the message to answer; attachments are saved " +
	"on your machine, their paths given. Your final answer to each is posted to the thread as the reply: write Discord " +
	`Markdown (no tables, no HTML); a long answer is split into messages of 2000 characters. To send a file, call ${SEND_FILE_NAME}.`;
