import { requireIdentity } from "../../../../cursor/identity";
import { noStoreHeaders, readState } from "@/lib/whiteboard";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const state = await readState();
  return new Response(JSON.stringify(state.diagram, null, 2), {
    headers: noStoreHeaders("application/json; charset=utf-8"),
  });
}
