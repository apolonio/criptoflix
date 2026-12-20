import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appState } from "@/db/schema";
import { AppAccessError, requireAdminProfile } from "@/lib/app-auth";
import { storedBook, applyChange } from "@/lib/investments";
import { portfolio, type Row } from "@/lib/portfolio";
const respond = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function handle(req?: Request) {
  try {
    const { profile } = await requireAdminProfile();
    const db = getDb(),
      key = "investments:" + profile.id;
    const owned = (id: string) =>
      and(eq(appState.key, id), eq(appState.updatedBy, profile.id));
    const read = async (id: string) =>
      (await db.select().from(appState).where(owned(id)).limit(1))[0];
    const old = await read(key);
    const current = storedBook.parse(
      old ? JSON.parse(old.data) : { items: [], fx: null },
    );
    if (!req) {
      const ledger = await read("crypto-ledger:" + profile.id);
      const rows: Row[] = ledger ? JSON.parse(ledger.data) : [];
      const cryptoFlows = rows
        .filter((r) => r.cashImpact && r.type !== "transfer")
        .map((r) => ({
          date: r.date,
          kind: r.type === "buy" ? "deposit" : "withdraw",
          brl: Number(r.total),
          label: [r.asset, r.from || r.to].join(" · "),
          crypto: true,
        }));
      const assets = portfolio(rows)
        .positions.filter((p) => p.qty !== "0")
        .map(({ id, qty, symbol }) => ({ id, qty, symbol }));
      return respond({
        book: current,
        cryptoFlows,
        version: old?.updatedAt ?? "",
        assets,
      });
    }
    if (req.headers.get("origin") !== new URL(req.url).origin)
      return respond({}, 403);
    if (req.headers.get("content-type") !== "application/json")
      return respond({}, 415);
    const body = (await req.json()) as {
      version: string;
      book: unknown;
      operation?: unknown;
    };
    const conflict = () => respond({}, 409);
    if (body.version !== (old?.updatedAt ?? "")) return conflict();
    let next;
    try {
      next = applyChange(current, body.book, body.operation);
    } catch {
      return respond({}, 400);
    }
    if (JSON.stringify(next).length > 1500000) return respond({}, 413);
    const fields = {
      data: JSON.stringify(next),
      updatedAt: new Date().toISOString(),
    };
    const result = old
      ? await db
          .update(appState)
          .set(fields)
          .where(and(owned(key), eq(appState.updatedAt, old.updatedAt)))
          .returning({ key: appState.key })
      : await db
          .insert(appState)
          .values({ ...fields, key, updatedBy: profile.id })
          .onConflictDoNothing()
          .returning({ key: appState.key });
    return result.length
      ? respond({ book: next, version: fields.updatedAt })
      : conflict();
  } catch (e) {
    return respond({}, e instanceof AppAccessError ? e.status : 500);
  }
}
export const GET = () => handle();
export const PUT = (req: Request) => handle(req);
