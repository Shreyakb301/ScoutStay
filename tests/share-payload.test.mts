import test from "node:test";
import assert from "node:assert/strict";
import { encodePayload, decodePayload } from "../src/lib/share-payload.ts";

test("links preserve multilingual listing names and stay prices", async () => {
  const data = { name: "Île-de-France • 東京", price: "€362", places: ["Café"] };
  const token = await encodePayload(data);
  assert.match(token, /^[gr][a-zA-Z0-9_-]+$/);
  assert.deepEqual(await decodePayload(token), data);
});

test("invalid and truncated links do not restore partial data", async () => {
  assert.equal(await decodePayload("gbad"), null);
  assert.equal(await decodePayload(""), null);
  assert.deepEqual(await decodePayload("r" + btoa("[1]")), [1]);
});
