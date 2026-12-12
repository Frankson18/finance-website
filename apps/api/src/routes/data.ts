import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import crypto from "node:crypto";
import {
  AppState,
  Card,
  DEFAULT_SETTINGS,
  Goal,
  Settings,
  Tag,
  Transaction,
  appStateSchema,
  bulkTransactionsSchema,
  cardInputSchema,
  goalInputSchema,
  settingsInputSchema,
  tagInputSchema,
  transactionInputSchema,
} from "@stash/shared";
import { decryptField, encryptField } from "../crypto.js";
import { runAsUser } from "../rls.js";

type Tx = Prisma.TransactionClient;
type TransactionInput = Prisma.TransactionUncheckedCreateInput;

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

function num(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === "number" ? value : value.toNumber();
}

/** AAD amarra o ciphertext ao usuário e ao campo (impede troca entre linhas). */
function encTx(
  userId: string,
  title: string,
  description: string | null | undefined,
) {
  return {
    title: encryptField(title, `${userId}:title`),
    description: encryptField(description ?? "", `${userId}:description`),
  };
}

function serializeTx(t: {
  id: string;
  userId: string;
  date: string;
  bucket: string;
  amount: Prisma.Decimal | number;
  title: string;
  description: string;
  tags: string[];
  cardId: string | null;
  goalId: string | null;
  seriesId: string | null;
  seriesKind: string | null;
  seriesIndex: number | null;
  seriesTotal: number | null;
  createdAt: Date;
}): Transaction {
  return {
    id: t.id,
    date: t.date,
    bucket: t.bucket as Transaction["bucket"],
    amount: num(t.amount),
    title: decryptField(t.title, `${t.userId}:title`),
    description: decryptField(t.description, `${t.userId}:description`),
    tags: t.tags,
    cardId: t.cardId ?? undefined,
    goalId: t.goalId ?? undefined,
    createdAt: t.createdAt.getTime(),
    seriesId: t.seriesId ?? undefined,
    seriesKind: (t.seriesKind as Transaction["seriesKind"]) ?? undefined,
    seriesIndex: t.seriesIndex ?? undefined,
    seriesTotal: t.seriesTotal ?? undefined,
  };
}

function serializeCard(c: {
  id: string;
  name: string;
  brand: string;
  limitAmount: Prisma.Decimal | number;
  closingDay: number;
  dueDay: number;
  color: string;
}): Card {
  return {
    id: c.id,
    name: c.name,
    brand: c.brand,
    limit: num(c.limitAmount),
    closingDay: c.closingDay,
    dueDay: c.dueDay,
    color: c.color,
  };
}

function serializeTag(t: { id: string; name: string; color: string }): Tag {
  return { id: t.id, name: t.name, color: t.color };
}

function serializeGoal(g: {
  id: string;
  name: string;
  target: Prisma.Decimal | number;
  color: string;
  createdAt: Date;
}): Goal {
  return {
    id: g.id,
    name: g.name,
    target: num(g.target),
    color: g.color,
    createdAt: g.createdAt.getTime(),
  };
}

function serializeSettings(
  s: {
    openingBalance: Prisma.Decimal | number;
    projectionMonths: number;
    horizonMonths: number;
  } | null,
): Settings {
  if (!s) return DEFAULT_SETTINGS;
  return {
    openingBalance: num(s.openingBalance),
    projectionMonths: s.projectionMonths,
    horizonMonths: s.horizonMonths,
  };
}

async function loadState(tx: Tx, userId: string): Promise<AppState> {
  const [transactions, cards, tags, goals, settings] = await Promise.all([
    tx.transaction.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    }),
    tx.card.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    tx.tag.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    tx.goal.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    tx.settings.findUnique({ where: { userId } }),
  ]);
  return {
    transactions: transactions.map(serializeTx),
    cards: cards.map(serializeCard),
    tags: tags.map(serializeTag),
    goals: goals.map(serializeGoal),
    settings: serializeSettings(settings),
  };
}

/**
 * Confere se cardId/goalId pertencem ao usuário. A RLS já filtraria a leitura,
 * mas validar aqui devolve 400 em vez de deixar a FK estourar (500).
 */
async function assertReferences(
  tx: Tx,
  userId: string,
  cardId: string | null | undefined,
  goalId: string | null | undefined,
) {
  if (cardId) {
    const card = await tx.card.findFirst({
      where: { id: cardId, userId },
      select: { id: true },
    });
    if (!card) return "invalid_card";
  }
  if (goalId) {
    const goal = await tx.goal.findFirst({
      where: { id: goalId, userId },
      select: { id: true },
    });
    if (!goal) return "invalid_goal";
  }
  return null;
}

/** Cria um lançamento; se o id enviado pelo cliente colidir, gera outro. */
async function createTransaction(tx: Tx, data: TransactionInput) {
  const base = {
    ...data,
    ...encTx(data.userId, data.title ?? "", data.description ?? ""),
    cardId: data.cardId ?? null,
    goalId: data.goalId ?? null,
    seriesId: data.seriesId ?? null,
    seriesKind: data.seriesKind ?? null,
    seriesIndex: data.seriesIndex ?? null,
    seriesTotal: data.seriesTotal ?? null,
  };
  try {
    return await tx.transaction.create({ data: base });
  } catch (err) {
    if ((err as { code?: string }).code !== "P2002") throw err;
    return tx.transaction.create({
      data: { ...base, id: crypto.randomUUID() },
    });
  }
}

export async function dataRoutes(app: FastifyInstance) {
  app.addHook("preHandler", app.authenticate);

  app.get("/state", async (request, reply) => {
    const userId = request.user.sub;
    return reply.send(await runAsUser(userId, (tx) => loadState(tx, userId)));
  });

  app.post("/transactions", async (request, reply) => {
    const parsed = transactionInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "invalid", issues: parsed.error.issues });
    }
    const userId = request.user.sub;
    const t = await runAsUser(userId, async (tx) => {
      const invalid = await assertReferences(
        tx,
        userId,
        parsed.data.cardId,
        parsed.data.goalId,
      );
      if (invalid) return invalid;
      return createTransaction(tx, { ...parsed.data, userId });
    });
    if (typeof t === "string") return reply.code(400).send({ error: t });
    return reply.send(serializeTx(t));
  });

  app.post("/transactions/bulk", async (request, reply) => {
    const parsed = bulkTransactionsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "invalid", issues: parsed.error.issues });
    }
    const userId = request.user.sub;

    const created = await runAsUser(userId, async (tx) => {
      const results = [];
      for (const data of parsed.data.items) {
        results.push(await createTransaction(tx, { ...data, userId }));
      }
      return results;
    });
    return reply.send(created.map(serializeTx));
  });

  app.patch("/transactions/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = transactionInputSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "invalid", issues: parsed.error.issues });
    }
    const userId = request.user.sub;
    const {
      id: _ignoredId,
      tags,
      cardId,
      goalId,
      seriesId,
      seriesKind,
      seriesIndex,
      seriesTotal,
      title,
      description,
      ...rest
    } = parsed.data;
    void _ignoredId;

    const data: Record<string, unknown> = { ...rest };
    if (title !== undefined) {
      data.title = encryptField(title, `${userId}:title`);
    }
    if (description !== undefined) {
      data.description = encryptField(description ?? "", `${userId}:description`);
    }
    if (tags !== undefined) data.tags = tags;
    if (cardId !== undefined) data.cardId = cardId ?? null;
    if (goalId !== undefined) data.goalId = goalId ?? null;
    if (seriesId !== undefined) data.seriesId = seriesId ?? null;
    if (seriesKind !== undefined) data.seriesKind = seriesKind ?? null;
    if (seriesIndex !== undefined) data.seriesIndex = seriesIndex ?? null;
    if (seriesTotal !== undefined) data.seriesTotal = seriesTotal ?? null;

    const result = await runAsUser(userId, async (tx) => {
      const invalid = await assertReferences(tx, userId, cardId, goalId);
      if (invalid) return invalid;
      await tx.transaction.updateMany({ where: { id, userId }, data });
      return tx.transaction.findFirst({ where: { id, userId } });
    });
    if (typeof result === "string") return reply.code(400).send({ error: result });
    if (!result) return reply.code(404).send({ error: "not_found" });
    return reply.send(serializeTx(result));
  });

  app.delete("/transactions/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = request.user.sub;
    await runAsUser(userId, (tx) =>
      tx.transaction.deleteMany({ where: { id, userId } }),
    );
    return reply.send({ ok: true });
  });

  app.post("/cards", async (request, reply) => {
    const parsed = cardInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "invalid", issues: parsed.error.issues });
    }
    const { id, limit, ...rest } = parsed.data;
    const userId = request.user.sub;
    const card = await runAsUser(userId, (tx) =>
      tx.card.create({
        data: { ...rest, limitAmount: limit, userId, ...(id ? { id } : {}) },
      }),
    );
    return reply.send(serializeCard(card));
  });

  app.patch("/cards/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = cardInputSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "invalid", issues: parsed.error.issues });
    }
    const { id: _ignoredId, limit, ...rest } = parsed.data;
    void _ignoredId;
    const data: Record<string, unknown> = { ...rest };
    if (limit !== undefined) data.limitAmount = limit;
    const userId = request.user.sub;
    const card = await runAsUser(userId, async (tx) => {
      await tx.card.updateMany({ where: { id, userId }, data });
      return tx.card.findFirst({ where: { id, userId } });
    });
    if (!card) return reply.code(404).send({ error: "not_found" });
    return reply.send(serializeCard(card));
  });

  app.delete("/cards/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = request.user.sub;
    await runAsUser(userId, async (tx) => {
      await tx.transaction.updateMany({
        where: { userId, cardId: id },
        data: { cardId: null },
      });
      await tx.card.deleteMany({ where: { id, userId } });
    });
    return reply.send({ ok: true });
  });

  app.post("/tags", async (request, reply) => {
    const parsed = tagInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "invalid", issues: parsed.error.issues });
    }
    const { id, ...rest } = parsed.data;
    const userId = request.user.sub;
    const tag = await runAsUser(userId, (tx) =>
      tx.tag.create({ data: { ...rest, userId, ...(id ? { id } : {}) } }),
    );
    return reply.send(serializeTag(tag));
  });

  app.patch("/tags/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = tagInputSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "invalid", issues: parsed.error.issues });
    }
    const { id: _ignoredId, ...rest } = parsed.data;
    void _ignoredId;
    const userId = request.user.sub;
    const tag = await runAsUser(userId, async (tx) => {
      await tx.tag.updateMany({ where: { id, userId }, data: rest });
      return tx.tag.findFirst({ where: { id, userId } });
    });
    if (!tag) return reply.code(404).send({ error: "not_found" });
    return reply.send(serializeTag(tag));
  });

  app.delete("/tags/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = request.user.sub;
    await runAsUser(userId, async (tx) => {
      // Uma única instrução no lugar de N updates (antes era N+1).
      await tx.$executeRaw`
        UPDATE "Transaction"
        SET "tags" = array_remove("tags", ${id})
        WHERE "userId" = ${userId} AND ${id} = ANY("tags")
      `;
      await tx.tag.deleteMany({ where: { id, userId } });
    });
    return reply.send({ ok: true });
  });

  app.post("/goals", async (request, reply) => {
    const parsed = goalInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "invalid", issues: parsed.error.issues });
    }
    const { id, ...rest } = parsed.data;
    const userId = request.user.sub;
    const goal = await runAsUser(userId, (tx) =>
      tx.goal.create({ data: { ...rest, userId, ...(id ? { id } : {}) } }),
    );
    return reply.send(serializeGoal(goal));
  });

  app.patch("/goals/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = goalInputSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "invalid", issues: parsed.error.issues });
    }
    const { id: _ignoredId, ...rest } = parsed.data;
    void _ignoredId;
    const userId = request.user.sub;
    const goal = await runAsUser(userId, async (tx) => {
      await tx.goal.updateMany({ where: { id, userId }, data: rest });
      return tx.goal.findFirst({ where: { id, userId } });
    });
    if (!goal) return reply.code(404).send({ error: "not_found" });
    return reply.send(serializeGoal(goal));
  });

  app.delete("/goals/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = request.user.sub;
    await runAsUser(userId, async (tx) => {
      await tx.transaction.updateMany({
        where: { userId, goalId: id },
        data: { goalId: null },
      });
      await tx.goal.deleteMany({ where: { id, userId } });
    });
    return reply.send({ ok: true });
  });

  app.patch("/settings", async (request, reply) => {
    const parsed = settingsInputSchema.partial().safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "invalid", issues: parsed.error.issues });
    }
    const userId = request.user.sub;
    const settings = await runAsUser(userId, (tx) =>
      tx.settings.upsert({
        where: { userId },
        update: parsed.data,
        create: {
          userId,
          openingBalance: parsed.data.openingBalance ?? 0,
          projectionMonths: parsed.data.projectionMonths ?? 12,
          horizonMonths: parsed.data.horizonMonths ?? 12,
        },
      }),
    );
    return reply.send(serializeSettings(settings));
  });

  /**
   * Substitui todo o estado do usuário. Todo o payload passa por validação
   * (Zod) e os campos são copiados explicitamente — nada de espalhar o corpo
   * da requisição direto no Prisma (mass assignment).
   */
  app.put(
    "/import",
    { bodyLimit: MAX_IMPORT_BYTES },
    async (request, reply) => {
      const parsed = appStateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "invalid_import",
          issues: parsed.error.issues.slice(0, 20),
        });
      }
      const payload = parsed.data;
      const userId = request.user.sub;

      // Ids repetidos quebrariam a PK no meio da importação.
      const unique = (values: string[]) => new Set(values).size === values.length;
      if (
        !unique(payload.transactions.map((t) => t.id)) ||
        !unique(payload.cards.map((c) => c.id)) ||
        !unique(payload.tags.map((t) => t.id)) ||
        !unique(payload.goals.map((g) => g.id))
      ) {
        return reply.code(400).send({ error: "duplicate_ids" });
      }

      const state = await runAsUser(
        userId,
        async (tx) => {
          await tx.transaction.deleteMany({ where: { userId } });
          await tx.card.deleteMany({ where: { userId } });
          await tx.tag.deleteMany({ where: { userId } });
          await tx.goal.deleteMany({ where: { userId } });

          if (payload.tags.length) {
            await tx.tag.createMany({
              data: payload.tags.map((t) => ({
                id: t.id,
                userId,
                name: t.name,
                color: t.color,
              })),
            });
          }
          if (payload.cards.length) {
            await tx.card.createMany({
              data: payload.cards.map((c) => ({
                id: c.id,
                userId,
                name: c.name,
                brand: c.brand,
                limitAmount: c.limit,
                closingDay: c.closingDay,
                dueDay: c.dueDay,
                color: c.color,
              })),
            });
          }
          if (payload.goals.length) {
            await tx.goal.createMany({
              data: payload.goals.map((g) => ({
                id: g.id,
                userId,
                name: g.name,
                target: g.target,
                color: g.color,
              })),
            });
          }

          // Só mantém referências que existem neste mesmo backup.
          const cardIds = new Set(payload.cards.map((c) => c.id));
          const goalIds = new Set(payload.goals.map((g) => g.id));
          const tagIds = new Set(payload.tags.map((t) => t.id));

          if (payload.transactions.length) {
            await tx.transaction.createMany({
              data: payload.transactions.map((t) => ({
                id: t.id,
                userId,
                date: t.date,
                bucket: t.bucket,
                amount: t.amount,
                ...encTx(userId, t.title, t.description),
                tags: t.tags.filter((tagId) => tagIds.has(tagId)),
                cardId: t.cardId && cardIds.has(t.cardId) ? t.cardId : null,
                goalId: t.goalId && goalIds.has(t.goalId) ? t.goalId : null,
                seriesId: t.seriesId ?? null,
                seriesKind: t.seriesKind ?? null,
                seriesIndex: t.seriesIndex ?? null,
                seriesTotal: t.seriesTotal ?? null,
              })),
            });
          }

          if (payload.settings) {
            const settings = {
              openingBalance: payload.settings.openingBalance ?? 0,
              projectionMonths: payload.settings.projectionMonths ?? 12,
              horizonMonths: payload.settings.horizonMonths ?? 12,
            };
            await tx.settings.upsert({
              where: { userId },
              update: settings,
              create: { userId, ...settings },
            });
          }

          return loadState(tx, userId);
        },
        { timeout: 60_000, maxWait: 10_000 },
      );

      return reply.send(state);
    },
  );
}
