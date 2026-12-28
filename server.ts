import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { workerPath, workletPath } from "./config.ts";
import { assetBase, recognition, capture } from "./scripts.ts";
import { Http, type HttpResponse } from "@earendil-works/pi-roam/v1/server";
import { voice } from "./plugin.ts";
// Only the fixed worklet URL is added to the page's script allowlist.
// The ASR worker has its own CSP for the pinned model downloads.
function javascript(code: string, worker = false): HttpResponse {
	const bytes = new TextEncoder().encode(code);
	return {
		kind: "bytes",
		mime: "text/javascript; charset=utf-8",
		size: bytes.length,
		read: async (offset, length) => bytes.subarray(offset, offset + length),
		headers: {
			"Cache-Control": "private, max-age=86400",
			"Content-Security-Policy": worker
				? `default-src 'none'; script-src 'wasm-unsafe-eval'; connect-src ${assetBase}`
				: "default-src 'none'",
		},
	};
}
export default defineFacet((host) => {
	contribute(host, voice.id("voice-scripts"), (self) =>
		self.contribute(Http, {
			scripts: [workletPath],
			routes: {
				[`GET ${workerPath}`]: {
					public: true,
					handler: async () => javascript(recognition, true),
				},
				[`GET ${workletPath}`]: {
					public: true,
					handler: async () => javascript(capture),
				},
			},
		}),
	);
});
