import { hostedMode } from "./db";

export async function requireHostedIdentity(request: Request): Promise<Response | null> {
  if (!hostedMode()) return null;
  const { requireIdentity } = await import("../../cursor/identity");
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return null;
}
