import { inline } from "./inline.ts";
import { maxSeconds, type Language } from "./config.ts";
import { local, type Status } from "./local.ts";
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { useMe } from "@earendil-works/pi-roam/v1/web";
import {
	composerPart,
	type ComposerButtonProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef, useState } from "react";
import { voice } from "./plugin.ts";
import { Composer } from "@earendil-works/elanor-react";

function Voice(props: ComposerButtonProps) {
	const me = useMe();
	return me.kind === "person" && me.owner ? (
		<Recorder key={JSON.stringify(props.where)} {...props} />
	) : null;
}

function Recorder({ focus }: ComposerButtonProps) {
	const editor = Composer.useActions();
	const [language, selectLanguage] = useState<Language>(() => {
		try {
			return localStorage.getItem("wein.voice.language") === "he" ? "he" : "en";
		} catch {
			return "en";
		}
	});
	const stop = useRef<(cancel: boolean) => void>(() => {}),
		seq = useRef(0);
	const [status, setStatus] = useState<Status | "">(""),
		[time, clock] = useState(0),
		[error, warn] = useState("");
	const recording = status === "Recording",
		busy = status === "Finishing…",
		opening = !!status && !recording && !busy;
	const empty = Composer.useStatus().empty;
	const wrote = useRef(false);
	useEffect(
		() => () => {
			seq.current++;
			stop.current(true);
		},
		[],
	);
	useEffect(() => {
		if (empty && wrote.current && status) stop.current(true);
	}, [empty, status]);
	useEffect(() => {
		if (!status) return;
		function cancel(e: KeyboardEvent) {
			if (e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
				stop.current(true);
			}
		}
		function hide() {
			if (document.hidden) stop.current(false);
		}
		window.addEventListener("keydown", cancel, true);
		document.addEventListener("visibilitychange", hide);
		return () => {
			window.removeEventListener("keydown", cancel, true);
			document.removeEventListener("visibilitychange", hide);
		};
	}, [status]);
	function start() {
		const generation = ++seq.current;
		const current = () => generation === seq.current;

		wrote.current = false;
		warn("");
		clock(0);
		setStatus("Opening…");
		let tick: number | undefined;
		const update = inline(editor);
		try {
			stop.current = local(language, {
				status(s) {
					if (!current()) return;
					setStatus(s);
					if (s === "Recording") {
						const t = performance.now();
						tick = window.setInterval(
							() => clock(Math.floor((performance.now() - t) / 1000)),
							250,
						);
					}
				},
				preview(s) {
					if (!current() || !s) return;
					if (!update(s)) {
						stop.current(true);
						warn("Dictation stopped — draft changed.");
					} else wrote.current = editor.getValue().length > 0;
				},
				finish(text, error) {
					clearInterval(tick);
					if (!current()) return;
					seq.current++;
					setStatus("");

					warn(error);
					if (text) {
						if (update(text, true)) focus();
						else warn("Draft changed; dictation left as typed.");
					}
				},
			});
		} catch (e) {
			setStatus("");
			warn(e instanceof Error ? e.message : "Dictation unavailable.");
		}
	}
	const label = recording
		? "Finish dictation · Esc keeps current words"
		: opening
			? "Cancel"
			: busy
				? status
				: "Dictate on this device · downloads a language pack on first use";
	return (
		<span
			style={{
				display: "inline-flex",
				alignItems: "center",
				gap: 4,
			}}
		>
			{error && (
				<span
					role="alert"
					style={{
						fontSize: 12,
						color: "#de5252",
						maxWidth: 160,
						whiteSpace: "normal",
					}}
				>
					{error}{" "}
				</span>
			)}
			<select
				aria-label="Dictation language"
				title="Dictation language"
				disabled={!!status}
				value={language}
				onClick={(e) => e.stopPropagation()}
				onMouseDown={(e) => e.stopPropagation()}
				onKeyDown={(e) => e.stopPropagation()}
				onChange={(e) => {
					const next = e.target.value === "he" ? "he" : "en";
					selectLanguage(next);
					try {
						localStorage.setItem("wein.voice.language", next);
					} catch {
						/* Private browsing: keep the selection for this composer. */
					}
				}}
				style={{
					color: "inherit",
					backgroundColor: "transparent",
					border: "1px solid #8885",
					borderRadius: 8,
					fontSize: 12,
					fontWeight: 600,
					padding: "3px 2px",
					cursor: status ? "default" : "pointer",
				}}
			>
				<option value="en" title="English">
					EN
				</option>
				<option value="he" title="Hebrew">
					HE
				</option>
			</select>
			<button
				type="button"
				title={label}
				aria-label={label}
				aria-pressed={recording}
				disabled={busy}
				style={{
					border: 0,
					background: recording ? "rgba(235,64,64,.12)" : "transparent",
					borderRadius: 16,
					color: recording ? "#ed4141" : "inherit",
					padding: "5px 7px",
					cursor: busy ? "wait" : "pointer",
					display: "inline-flex",
					gap: 5,
					alignItems: "center",
					whiteSpace: "nowrap",
					fontSize: 12,
					fontVariantNumeric: "tabular-nums",
				}}
				onClick={(e) => {
					e.stopPropagation();
					if (recording) stop.current(false);
					else if (opening) stop.current(true);
					else if (!busy) start();
				}}
			>
				<svg
					width="20"
					height="20"
					viewBox="0 0 24 24"
					stroke="currentColor"
					strokeWidth="1.8"
					strokeLinecap="round"
					fill="none"
				>
					<rect x="9" y="2" width="6" height="13" rx="3" />
					<path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6" />
				</svg>
				{recording ? (
					<span>
						0:{String(time).padStart(2, "0")} / 0:{maxSeconds}
					</span>
				) : status ? (
					<span role="status">{status}</span>
				) : null}
			</button>
		</span>
	);
}
export default defineFacet((_host, self) =>
	composerPart(self, {
		slot: "controls",
		part: voice.id("microphone"),
		component: Voice,
	}),
);
