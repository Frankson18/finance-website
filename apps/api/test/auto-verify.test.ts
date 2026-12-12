import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAutoVerify } from "../src/flags.js";

test("AUTO_VERIFY_EMAILS vazio não libera ninguém", () => {
  const parsed = parseAutoVerify(undefined);
  assert.equal(parsed.all, false);
  assert.equal(parsed.emails.size, 0);
});

test("AUTO_VERIFY_EMAILS normaliza a lista", () => {
  const parsed = parseAutoVerify(" Amigo@Email.com , outro@x.com ");
  assert.equal(parsed.all, false);
  assert.equal(parsed.emails.has("amigo@email.com"), true);
  assert.equal(parsed.emails.has("outro@x.com"), true);
});

test("AUTO_VERIFY_EMAILS com * libera todos", () => {
  const parsed = parseAutoVerify("amigo@email.com, *");
  assert.equal(parsed.all, true);
});
