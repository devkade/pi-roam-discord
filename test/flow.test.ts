// The bot's Settings walked as a first-time user does, on a real server and page with a stand-in Discord: set up
// (paste the token), the intent refused then turned on (the bot connects by itself), connected in no server, the
// server added (its channels show by themselves), a channel switched on (all set). A browser test: it runs only with
// `CHROMIUM_BIN`; with `DISCORD_SHOTS` naming a folder it leaves a screenshot of each step there.

import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { BotKind } from "../contract.ts";
import { FakeDiscord } from "./fake-discord.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SHOTS = process.env.DISCORD_SHOTS;

/** Builds a server and a page: about 10 s alone, far more under load. */
const BROWSER = { timeout: 600_000, skip: process.env.CHROMIUM_BIN === undefined ? "no CHROMIUM_BIN" : false };
const TOKEN = `${btoa("112233445566778899").replace(/=+$/, "")}.GabcDE.fakefakefake`;

it("walks a first-time user from a new bot to a channel switched on", BROWSER, async () => {
	const discord = await FakeDiscord.start({
		token: TOKEN,
		guild: { id: "g1", name: "Mario's server" },
		channels: [
			{ id: "100", type: 0, name: "general" },
			{ id: "101", type: 0, name: "pi" },
			{ id: "102", type: 2, name: "Voice" },
		],
		joined: false,
	});
	discord.refuseIntents = true;
	process.env.PI_DISCORD_GATEWAY_URL = discord.gateway;
	process.env.PI_DISCORD_API_URL = discord.api;
	const copy = await mkdtemp(join(tmpdir(), "discord-walk-"));
	for (const name of await readdir(ROOT))
		if ((/\.(ts|tsx|json|md)$/.test(name) && name !== "package-lock.json") || name === "discord")
			await cp(join(ROOT, name), join(copy, name), { recursive: true });
	const page = await openPage(
		{
			plugins: [copy],
			as: (server, ctx) => owner(server, ctx),
			viewport: { width: 1100, height: 1500, phone: false },
		},
		context,
	);
	const b = page.browser;
	const shot = async (name: string) => {
		if (SHOTS !== undefined) await b.screenshot(join(SHOTS, `${name}.png`));
	};
	try {
		const t = page.server;
		const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const bot = await t.host.root(
			async (ctx) =>
				(
					await makeThing(
						await ctx.get(Things, {}),
						BotKind,
						{ workspace: pi, name: "Discord bot", input: {}, by: { kind: "person", person: page.as.person } },
						ctx,
					)
				).thing,
			context,
		);
		await page.open(`/w/${pi}/t/${bot}/settings`);
		await b.wait(`document.querySelector('[data-discord-step="setup"]') !== null`);
		await shot("1-setup");
		await b.type("[data-discord-token-field]", TOKEN);
		await b.click("[data-discord-save-token]");
		await b.wait(`document.querySelector('[data-discord-step="intents"]') !== null`);
		await shot("2-intents");
		discord.refuseIntents = false;
		await b.wait(`document.querySelector('[data-discord-step="invite"]') !== null`);
		await shot("3-invite");
		discord.join();
		await b.wait(`document.querySelector('[data-discord-step="channels"]') !== null`);
		await shot("4-channels");
		await b.click('[data-discord-channel="100"]');
		await b.wait(`document.querySelector('[data-discord-step="ready"]') !== null`);
		await shot("5-channel-on");
		await b.click('[data-discord-always="100"]');
		await b.wait(`document.querySelector("[data-discord-users-field]") !== null`);
		await shot("6-without-mention");
		await b.type("[data-discord-users-field]", "734365821278879794, 123456789012345678");
		// The field covers no text beside it.
		await b.wait(`(() => {
			const field = document.querySelector("[data-discord-users-field]");
			const range = document.createRange();
			range.selectNodeContents(field.labels[0]);
			return range.getBoundingClientRect().right <= field.getBoundingClientRect().left;
		})()`);
		await shot("7-users");
		await b.click("[data-discord-save-users]");
		await b.wait(`document.querySelector('[data-discord-users="2"]') !== null`);
		await shot("8-users-saved");
	} finally {
		await page.close(context);
		await discord.close();
		await rm(copy, { recursive: true, force: true });
		delete process.env.PI_DISCORD_GATEWAY_URL;
		delete process.env.PI_DISCORD_API_URL;
	}
});
