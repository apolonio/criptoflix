import { and, eq, like } from "drizzle-orm";
import { getDb } from "@/db";
import { appState } from "@/db/schema";
import { AppAccessError, requireAdminProfile } from "@/lib/app-auth";
import { walletInput } from "@/lib/crypto-address";

export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store"};
const reply = (data: unknown, status = 200) => Response.json(data,{status,headers});
const prefix = (id:string) => "crypto-wallet:" + encodeURIComponent(id).replace(/[%_]/g,"!") + ":";
function fail(error: unknown) {
  return error instanceof AppAccessError ? reply({error:error.message},error.status) : reply({error:"Não foi possível acessar o cadastro."},500);
}
function sameOrigin(request:Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) throw new AppAccessError("Origem não autorizada.",403);
}
export async function GET() {
  try {
    const {profile} = await requireAdminProfile();
    // updatedBy is an additional ownership constraint; state rows are separate from property records.
    const rows = await getDb().select().from(appState).where(and(eq(appState.updatedBy,profile.id),like(appState.key,prefix(profile.id)+"%")));
    return reply({wallets:rows.map(row=>({...walletInput.parse(JSON.parse(row.data)),id:row.key.slice(prefix(profile.id).length)}))});
  } catch(error) { return fail(error); }
}
export async function POST(request:Request) {
  try {
    sameOrigin(request);
    const {profile} = await requireAdminProfile();
    if (!request.headers.get("content-type")?.startsWith("application/json")) return reply({error:"Formato inválido."},415);
    const raw = await request.text();
    if (raw.length > 1024) return reply({error:"Registro muito grande."},413);
    let data:unknown;
    try { data=JSON.parse(raw); } catch { return reply({error:"JSON inválido."},400); }
    const parsed = walletInput.safeParse(data);
    if (!parsed.success) return reply({error:"Confira a carteira, rede e o formato do endereço público."},400);
    // Deterministic ID avoids duplicate entries for the same wallet, network and address.
    const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(parsed.data)));
    const id = Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
    await getDb().insert(appState).values({key:prefix(profile.id)+id,data:JSON.stringify(parsed.data),updatedBy:profile.id,updatedAt:new Date().toISOString()}).onConflictDoNothing();
    return reply({saved:true,id},201);
  } catch(error) { return fail(error); }
}
export async function DELETE(request:Request) {
  try {
    sameOrigin(request);
    const {profile} = await requireAdminProfile();
    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (!/^[a-f0-9]{64}$/.test(id)) return reply({error:"Registro inválido."},400);
    await getDb().delete(appState).where(and(eq(appState.key,prefix(profile.id)+id),eq(appState.updatedBy,profile.id)));
    return reply({deleted:true});
  } catch(error) { return fail(error); }
}
