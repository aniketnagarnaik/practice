import { requireHostedIdentity } from "@/lib/auth";
import { noStoreHeaders, readState } from "@/lib/whiteboard";
import { formatTranscript } from "../../../../scripts/transcript.mjs";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const denied = await requireHostedIdentity(request);
  if (denied) return denied;
  const state = await readState();
  const text = formatTranscript(state.transcript);
  return new Response(text === "" ? "" : `${text}\n`, { headers: noStoreHeaders("text/plain; charset=utf-8") });
}
