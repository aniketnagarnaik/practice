import { requireHostedIdentity } from "@/lib/auth";
import { noStoreHeaders, readState } from "@/lib/whiteboard";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const denied = await requireHostedIdentity(request);
  if (denied) return denied;
  const state = await readState();
  return new Response(state.notes, { headers: noStoreHeaders("text/plain; charset=utf-8") });
}
