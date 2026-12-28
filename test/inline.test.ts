import test from "node:test";
import assert from "node:assert/strict";
import { inline } from "../inline.ts";
test("revise at caret, protect edits and surrounding text", () => {
	let value = "Hello  world";
	const update = inline({
		getValue: () => [value],
		insert(text, { at = { start: 6, end: 6 } }) {
			value = value.slice(0, at.start) + text + value.slice(at.end);
			return true;
		},
	});
	assert.ok(update("test"));
	assert.equal(value, "Hello test world");
	assert.ok(update(""));
	assert.ok(update("testing"));
	assert.ok(update("Testing!", true));
	assert.equal(value, "Hello Testing! world");
	value += ".";
	assert.equal(update("wrong"), false);
	assert.equal(value, "Hello Testing! world.");
});
test("Hebrew, chip and repeated words", () => {
	let value = "שלום ";
	const update = inline({
		getValue: () => [{}, value],
		insert(text, { at }) {
			value = at ? value.slice(0, at.start - 1) + text : value + text;
			return true;
		},
	});
	assert.ok(update("שלום"));
	assert.ok(update("שלום לך"));
	assert.ok(update("שלום לכם", true));
	assert.equal(value, "שלום שלום לכם");
});
