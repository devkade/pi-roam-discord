// A Discord bot's Settings part and status line, one guided flow for someone who never made a Discord bot. On top, the
// next step as a card driven by the bot's state, its action a button or a link (a new tab): set the bot up (the
// Developer Portal, the token, its field), turn on the Message Content intent (then wait: the bot connects by itself),
// a refused token, add the bot to a server (its invite link), switch on channels. Below, the channels it sees (each
// with its server, its switch and its session's link) and the bot's own rows (its token, its switch). Edit draws the
// cards, fields and switches; a reader sees the rows read only. The status line says how it stands ("Connected as Pi
// Bot · in 2 servers"), a failure in plain words with its fix as a link. A token typed goes to the server once, on
// Save, and is never shown again.

import { Button, ButtonLink, Card, Heading, Input, Link, List, Stack, Text } from "@earendil-works/elanor-react";
import {
	ActionRow,
	ErrorLine,
	InputRow,
	RowHeading,
	RowList,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useLinks,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { Fragment, type ReactNode, useState } from "react";
import { type BotChannel, type BotKind, type BotStatus, USERS_MAX, type UserId } from "./contract.ts";
import { botPageUrl, inviteUrl, isSnowflake, PORTAL_URL } from "./discord/invite.ts";
import { messages } from "./messages.ts";

/** What the Settings part reads (its registration's `read`, `web.tsx`). */
export const SETTINGS_READ = ["status", "token", "application", "enabled", "channels", "users"] as const;

/** What the status line reads. */
export const STATUS_READ = ["status", "application", "channels"] as const;

/** The plugin's translator, as `useMessages` gives it. */
type T = ReturnType<typeof useBotMessages>["t"];

/** `useMessages` for this plugin's catalog (named for its type). */
function useBotMessages() {
	return useMessages(messages);
}

/** A link opening in a new tab, as a button. */
function Out({
	href,
	data,
	children,
	primary,
}: {
	href: string;
	data: string;
	children: ReactNode;
	primary?: boolean;
}) {
	return (
		<ButtonLink
			data-discord-action={data}
			hierarchy={primary === true ? "primary" : "secondary"}
			href={href}
			rel="noopener noreferrer"
			target="_blank"
		>
			{children}
		</ButtonLink>
	);
}

/** The servers the bot is in, as its channels name them. */
function serversOf(channels: readonly BotChannel[]): number {
	return new Set(channels.flatMap((channel) => (channel.guild === "" ? [] : [channel.guild]))).size;
}

/** The bot's Settings part (see the file's head). */
export function BotSettings({ held, readOnly }: ThingSettingsProps<typeof BotKind, typeof SETTINGS_READ>) {
	const { status, token, application, enabled, channels, users } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const links = useLinks();
	const { t } = useBotMessages();
	const [typed, setTyped] = useState("");
	/** The users' field while it is edited; `undefined`: it shows what is saved. */
	const [typedUsers, setTypedUsers] = useState<string>();
	const usersOf = (typedUsers ?? "").split(/[\s,]+/).filter((id) => id !== "");
	const usersValid = usersOf.length <= USERS_MAX && usersOf.every((id) => /^[0-9]{1,32}$/.test(id));
	const saveUsers = () => {
		if (edit === undefined || typedUsers === undefined || !usersValid) return;
		void action.run(async (ctx) => {
			// Cast: digits, checked above.
			await edit.setUsers({ users: usersOf as UserId[] }, ctx);
			setTypedUsers(undefined);
		});
	};
	/** The bot before the last token saved here: its application, and how many channel sessions it had. */
	const [before, setBefore] = useState<{ readonly application: string; readonly sessions: number }>();
	const save = () => {
		const value = typed.trim();
		if (edit === undefined || value === "") return;
		setBefore({ application, sessions: channels.filter((channel) => channel.session !== null).length });
		void action.run(async (ctx) => {
			await edit.setToken({ token: value }, ctx);
			setTyped("");
		});
	};
	const sessionHref = (channel: BotChannel) =>
		channel.session === null ? undefined : links.href({ kind: "workspace", workspace: channel.session });
	const connected = status.kind === "connected";
	// Another application's token started the bot over: its sessions stay in Pi, no longer bridged.
	const dropped =
		before !== undefined && before.application !== "" && application !== "" && application !== before.application
			? before.sessions
			: 0;
	const invite = isSnowflake(application) ? inviteUrl(application) : undefined;
	/** The token's field and Save, in a card. */
	const tokenForm = (
		<Stack direction="row" gap="xSmall" wrap="wrap">
			<Input
				aria-label={t("tokenPlaceholder")}
				autoComplete="off"
				data-discord-token-field=""
				onChange={(event) => setTyped(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter") save();
				}}
				placeholder={t("tokenPlaceholder")}
				style={{ minWidth: "22em" }}
				type="password"
				value={typed}
			/>
			<Button
				data-discord-save-token=""
				disabled={typed.trim() === ""}
				hierarchy="primary"
				onClick={save}
				pending={action.pending}
			>
				{t("saveToken")}
			</Button>
		</Stack>
	);
	const next = edit === undefined ? undefined : nextStep();
	function nextStep(): { readonly step: string; readonly title: string; readonly body: ReactNode } | undefined {
		if (edit === undefined) return undefined;
		if (!token)
			return {
				step: "setup",
				title: t("setupTitle"),
				body: (
					<>
						<Text>{t("setupIntro")}</Text>
						<List.Root render={<ol />}>
							<List.Item>
								<Stack align="start" gap="xSmall">
									<Text>{t("setupStep1")}</Text>
									<Out data="portal" href={PORTAL_URL}>
										{t("openPortal")}
									</Out>
								</Stack>
							</List.Item>
							<List.Item>
								<Text>{t("setupStep2")}</Text>
							</List.Item>
							<List.Item>
								<Stack gap="xSmall">
									<Text>{t("setupStep3")}</Text>
									{tokenForm}
								</Stack>
							</List.Item>
						</List.Root>
					</>
				),
			};
		if (!enabled)
			return {
				step: "off",
				title: t("offTitle"),
				body: (
					<>
						<Text>{t("offBody")}</Text>
						<Button
							data-discord-action="switch-on"
							hierarchy="primary"
							onClick={() => void action.run((ctx) => edit.setEnabled({ enabled: true }, ctx))}
						>
							{t("switchOn")}
						</Button>
					</>
				),
			};
		if (status.kind === "failed" && status.why === "intents")
			return {
				step: "intents",
				title: t("intentsTitle"),
				body: (
					<>
						<Text>{t("intentsBody")}</Text>
						<Out data="bot-page" href={botPageUrl(application)} primary>
							{t("turnOnIntent")}
						</Out>
						<Text data-discord-waiting="">{t("intentsWaiting")}</Text>
					</>
				),
			};
		if (status.kind === "failed" && status.why === "token")
			return {
				step: "token",
				title: t("tokenTitle"),
				body: (
					<>
						<Text>{t("tokenBody")}</Text>
						<Out data="bot-page" href={botPageUrl(application)}>
							{t("openBotPage")}
						</Out>
						{tokenForm}
					</>
				),
			};
		if (status.kind === "failed")
			return {
				step: "other",
				title: t("otherTitle"),
				body: (
					<>
						<Text>{t("otherBody", status.detail)}</Text>
						<Button
							data-discord-action="try-again"
							onClick={() =>
								void action.run(async (ctx) => {
									// Off and on: the bridge connects anew.
									await edit.setEnabled({ enabled: false }, ctx);
									await edit.setEnabled({ enabled: true }, ctx);
								})
							}
						>
							{t("tryAgain")}
						</Button>
					</>
				),
			};
		if (!connected)
			return { step: "connecting", title: t("connectingTitle"), body: <Text>{t("connectingBody")}</Text> };
		if (channels.length === 0)
			return {
				step: "invite",
				title: t("inviteTitle"),
				body: (
					<>
						{invite !== undefined && (
							<Out data="invite" href={invite} primary>
								{t("invite")}
							</Out>
						)}
						<List.Root render={<ol />}>
							<List.Item>
								<Text>{t("inviteStep1")}</Text>
							</List.Item>
							<List.Item>
								<Text>{t("inviteStep2")}</Text>
							</List.Item>
							<List.Item>
								<Text>{t("inviteStep3")}</Text>
							</List.Item>
						</List.Root>
						<Text>{t("inviteNoServer")}</Text>
					</>
				),
			};
		const on = channels.filter((channel) => channel.on && channel.name !== "").map((channel) => `#${channel.name}`);
		return on.length === 0
			? { step: "channels", title: t("channelsTitle"), body: <Text>{t("channelsBody")}</Text> }
			: { step: "ready", title: t("readyTitle"), body: <Text>{t("readyBody", on.join(", "))}</Text> };
	}
	return (
		<Stack align="stretch" gap="medium">
			{next !== undefined && (
				<Card data-discord-step={next.step}>
					<Stack align="start" gap="small">
						<Heading level={3} size={5}>
							{next.title}
						</Heading>
						{dropped > 0 && <Text data-discord-dropped="">{t("droppedSessions", dropped)}</Text>}
						{next.body}
					</Stack>
				</Card>
			)}
			{channels.length > 0 && (
				<div>
					<RowHeading>{t("channels")}</RowHeading>
					<RowList data={{ "data-discord-channels": String(channels.length) }}>
						{channels.map((channel) => {
							const href = sessionHref(channel);
							return (
								<Fragment key={channel.channel}>
									<SwitchRow
										checked={channel.on}
										data={{ "data-discord-channel": channel.channel, "data-on": String(channel.on) }}
										description={
											channel.guild === "" && channel.name === "" ? t("channelUnseen") : channel.guild
										}
										disabled={edit === undefined}
										label={channel.name === "" ? channel.channel : `#${channel.name}`}
										{...(href === undefined ? {} : { href })}
										{...(edit === undefined
											? {}
											: {
													onChange: (on: boolean) =>
														void action.overlap((ctx) =>
															edit.switchChannel({ channel: channel.channel, on }, ctx),
														),
												})}
									/>
									{channel.on && (
										<SwitchRow
											checked={channel.always}
											data={{ "data-discord-always": channel.channel, "data-on": String(channel.always) }}
											description={users.length === 0 ? t("alwaysHint") : t("alwaysHintUsers")}
											disabled={edit === undefined}
											label={`${channel.name === "" ? channel.channel : `#${channel.name}`}: ${t("always")}`}
											{...(edit === undefined
												? {}
												: {
														onChange: (always: boolean) =>
															void action.overlap((ctx) =>
																edit.setAlways({ channel: channel.channel, always }, ctx),
															),
													})}
										/>
									)}
								</Fragment>
							);
						})}
					</RowList>
				</div>
			)}
			{channels.some((channel) => channel.on && channel.always) && (
				<div>
					<RowHeading>{t("users")}</RowHeading>
					<RowList data={{ "data-discord-users": String(users.length) }}>
						{edit === undefined ? (
							<ValueRow
								description={t("usersHint")}
								label={t("userIds")}
								value={users.length === 0 ? t("everyone") : users.join(", ")}
							/>
						) : (
							<>
								<InputRow
									data={{ "data-discord-users-field": "" }}
									description={usersValid ? t("usersHint") : t("usersInvalid")}
									label={t("userIds")}
									onChange={setTypedUsers}
									onSubmit={saveUsers}
									placeholder={t("usersPlaceholder")}
									value={typedUsers ?? users.join(", ")}
								/>
								<ActionRow
									data={{ "data-discord-save-users": "" }}
									disabled={typedUsers === undefined || !usersValid || action.pending}
									label={t("saveUsers")}
									onChoose={saveUsers}
								/>
							</>
						)}
					</RowList>
				</div>
			)}
			{edit !== undefined && connected && channels.length > 0 && invite !== undefined && (
				<Stack align="start">
					<Out data="invite-another" href={invite}>
						{t("inviteAnother")}
					</Out>
				</Stack>
			)}
			{/* Set up, the bot's own rows; before, the card holds all there is to do. */}
			{token && (
				<div>
					<RowHeading>{t("bot")}</RowHeading>
					<RowList data={{ "data-discord-token": token ? "saved" : "none" }}>
						<ValueRow label={t("token")} value={token ? t("tokenSaved") : t("tokenNone")} />
						{edit !== undefined && token && status.kind !== "failed" && (
							<>
								<InputRow
									data={{ "data-discord-replace-field": "" }}
									label={t("replaceToken")}
									onChange={setTyped}
									onSubmit={save}
									placeholder={t("tokenPlaceholder")}
									secret
									value={typed}
								/>
								<ActionRow
									data={{ "data-discord-replace-token": "" }}
									disabled={typed.trim() === "" || action.pending}
									label={t("saveToken")}
									onChoose={save}
								/>
							</>
						)}
						{edit !== undefined && token && (
							<ActionRow
								danger
								data={{ "data-discord-remove-token": "" }}
								disabled={action.pending}
								label={t("removeToken")}
								onChoose={() => void action.run((ctx) => edit.removeToken({}, ctx))}
							/>
						)}
						<SwitchRow
							checked={enabled}
							data={{ "data-discord-enabled": String(enabled) }}
							description={t("enabledHint")}
							disabled={edit === undefined || action.pending}
							label={t("enabled")}
							{...(edit === undefined
								? {}
								: {
										onChange: (on: boolean) =>
											void action.run((ctx) => edit.setEnabled({ enabled: on }, ctx)),
									})}
						/>
					</RowList>
				</div>
			)}
			<ErrorLine text={action.error} />
		</Stack>
	);
}

/** The bot's status line under its name (see `BotStatus`): a failure with its fix as a link. */
export function BotStatusLine({ held }: ThingSettingsProps<typeof BotKind, typeof STATUS_READ>) {
	const { t } = useBotMessages();
	const { status, application, channels } = held.data;
	const fix = status.kind === "failed" && status.why !== "other";
	return (
		<Text data-discord-status={status.kind}>
			{statusText(status, channels, t)}
			{fix && (
				<>
					{" "}
					<Link
						data-discord-portal-fix=""
						href={botPageUrl(application)}
						rel="noopener noreferrer"
						target="_blank"
					>
						{t("statusFix")}
					</Link>
				</>
			)}
		</Text>
	);
}

/** `status` in words (with the servers the bot is in, once connected). */
function statusText(status: BotStatus, channels: readonly BotChannel[], t: T): string {
	switch (status.kind) {
		case "off":
			return t("statusOff");
		case "no-token":
			return t("statusNoToken");
		case "connecting":
			return t("statusConnecting");
		case "connected": {
			const servers = serversOf(channels);
			return `${t("statusConnected", status.user)} · ${servers === 0 ? t("statusNoServer") : t("statusServers", servers)}`;
		}
		case "failed":
			return status.why === "token"
				? t("statusToken")
				: status.why === "intents"
					? t("statusIntents")
					: t("statusOther", status.detail);
	}
}
