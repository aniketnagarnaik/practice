import { hostedMode } from "@/lib/db";
import { noStoreHeaders } from "@/lib/whiteboard";

export const runtime = "nodejs";

export async function GET() {
  return Response.json({ local: !hostedMode() }, { headers: noStoreHeaders("application/json") });
}
