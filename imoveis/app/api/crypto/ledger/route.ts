import { eq, and } from "drizzle-orm";
import { getDb } from "@/db";
import { appState } from "@/db/schema";
import { AppAccessError, requireAdminProfile } from "@/lib/app-auth";
import { entry, portfolio, Row } from "@/lib/portfolio";
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function handle(req?: Request) {
  try {
    const { profile } = await requireAdminProfile();
    const db = getDb(),
      key = "crypto-ledger:" + profile.id;
    const where = and(
      eq(appState.key, key),
      eq(appState.updatedBy, profile.id),
    );
    const [old] = await db.select().from(appState).where(where).limit(1);
    const rows: Row[] = old ? JSON.parse(old.data) : [];
    if (!req) return reply({ rows, version: old?.updatedAt ?? "" });
    if (req.headers.get("origin") !== new URL(req.url).origin)
      return reply({}, 403);
    if (req.headers.get("content-type") !== "application/json")
      return reply({}, 415);
    const body = (await req.json()) as {
      version: string;
      row?: unknown;
      undo?: boolean;
    };
    const conflict = () =>
      reply(
        { error: "Dados alterados em outra sessão. Recarregue a página." },
        409,
      );
    if (body.version !== (old?.updatedAt ?? "")) return conflict();
    if (body.undo === true && rows.length) rows.pop();
    else {
      const parsed = entry.safeParse(body.row);
      if (!parsed.success)
        return reply(
          { error: "Confira a data, as quantidades e o total em reais." },
          400,
        );
      rows.push(parsed.data);
    }
    try {
      portfolio(rows);
    } catch (e) {
      return reply({ error: (e as Error).message }, 400);
    }
    const data = JSON.stringify(rows),
      updatedAt = new Date().toISOString();
    if (data.length > 1500000)
      return reply({ error: "Limite de registros atingido." }, 413);
    const result = old
      ? await db
          .update(appState)
          .set({ data, updatedAt })
          .where(and(where, eq(appState.updatedAt, old.updatedAt)))
          .returning({ key: appState.key })
      : await db
          .insert(appState)
          .values({ key, data, updatedAt, updatedBy: profile.id })
          .onConflictDoNothing()
          .returning({ key: appState.key });
    return result.length ? reply({ rows, version: updatedAt }) : conflict();
  } catch (e) {
    return reply(
      { error: "Não foi possível acessar as movimentações." },
      e instanceof AppAccessError ? e.status : 500,
    );
  }
}
export const GET = () => handle();
export const POST = (req: Request) => handle(req);
