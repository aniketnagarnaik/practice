import { requireHostedIdentity } from "@/lib/auth";
import { noStoreHeaders, readState } from "@/lib/whiteboard";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const denied = await requireHostedIdentity(request);
  if (denied) return denied;
  const state = await readState();
  return new Response(JSON.stringify(state.diagram, null, 2), {
    headers: noStoreHeaders("application/json; charset=utf-8"),
  });
}
