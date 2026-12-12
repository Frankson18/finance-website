import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appStateSchema,
  passwordSchema,
  settingsInputSchema,
  tokenSchema,
  transactionInputSchema,
} from "@stash/shared";

test("lançamento: rejeita valores não finitos (1e400 vira Infinity)", () => {
  const base = {
    date: "2026-11-04",
    bucket: "entradas",
    amount: 10,
    title: "Salário",
  };

  assert.equal(transactionInputSchema.safeParse(base).success, true);
  assert.equal(
    transactionInputSchema.safeParse({ ...base, amount: Infinity }).success,
    false,
  );
  assert.equal(
    transactionInputSchema.safeParse({ ...base, amount: NaN }).success,
    false,
  );
  assert.equal(
    transactionInputSchema.safeParse({ ...base, amount: -1 }).success,
    false,
  );
  assert.equal(
    transactionInputSchema.safeParse({ ...base, amount: 1_000_000_001 }).success,
    false,
  );
});

test("lançamento: valida data, bucket e casas decimais", () => {
  const base = {
    date: "2026-11-04",
    bucket: "entradas",
    amount: 10,
    title: "Salário",
  };

  assert.equal(
    transactionInputSchema.safeParse({ ...base, date: "2026-02-30" }).success,
    false,
  );
  assert.equal(
    transactionInputSchema.safeParse({ ...base, date: "04/11/2026" }).success,
    false,
  );
  assert.equal(
    transactionInputSchema.safeParse({ ...base, bucket: "hack" }).success,
    false,
  );
  assert.equal(
    transactionInputSchema.safeParse({ ...base, amount: 10.005 }).success,
    false,
  );
});

test("importação: descarta userId injetado em settings (mass assignment)", () => {
  const parsed = appStateSchema.parse({
    settings: { openingBalance: 10, userId: "outro-usuario" },
  });

  assert.equal(parsed.settings?.openingBalance, 10);
  assert.equal("userId" in (parsed.settings ?? {}), false);
});

test("importação: arrays ausentes viram listas vazias", () => {
  const parsed = appStateSchema.parse({});
  assert.deepEqual(parsed.transactions, []);
  assert.deepEqual(parsed.cards, []);
  assert.deepEqual(parsed.tags, []);
  assert.deepEqual(parsed.goals, []);
});

test("importação: rejeita ids duplicados? (unicidade é checada na rota)", () => {
  const parsed = appStateSchema.parse({
    tags: [{ id: "t1", name: "casa", color: "#fff" }],
  });
  assert.equal(parsed.tags.length, 1);
});

test("settings: limites de meses e valores finitos", () => {
  assert.equal(
    settingsInputSchema.safeParse({
      openingBalance: 0,
      projectionMonths: 12,
      horizonMonths: 12,
    }).success,
    true,
  );
  assert.equal(
    settingsInputSchema.safeParse({
      openingBalance: Infinity,
      projectionMonths: 12,
      horizonMonths: 12,
    }).success,
    false,
  );
  assert.equal(
    settingsInputSchema.safeParse({
      openingBalance: 0,
      projectionMonths: 0,
      horizonMonths: 999,
    }).success,
    false,
  );
});

test("senha: exige letra, número e tamanho mínimo", () => {
  assert.equal(passwordSchema.safeParse("Senha1234").success, true);
  assert.equal(passwordSchema.safeParse("senhasenha").success, false);
  assert.equal(passwordSchema.safeParse("12345678").success, false);
  assert.equal(passwordSchema.safeParse("Sen1").success, false);
});

test("token: só aceita base64url com tamanho plausível", () => {
  assert.equal(tokenSchema.safeParse("a".repeat(43)).success, true);
  assert.equal(tokenSchema.safeParse("curto").success, false);
  assert.equal(tokenSchema.safeParse("a".repeat(43) + "/+=").success, false);
});
