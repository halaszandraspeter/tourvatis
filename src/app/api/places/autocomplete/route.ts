import { NextResponse, type NextRequest } from "next/server";
import { autocomplete, GoogleApiError, hasGoogleKey } from "@/lib/google";
import { requireAuth } from "@/lib/session";

export async function GET(request: NextRequest) {
  await requireAuth();
  if (!hasGoogleKey()) return NextResponse.json({ suggestions: [] });
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const token = request.nextUrl.searchParams.get("token") ?? undefined;
  if (q.length < 3) return NextResponse.json({ suggestions: [] });
  try {
    return NextResponse.json({ suggestions: await autocomplete(q, token) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ suggestions: [], error: e instanceof GoogleApiError ? e.message : "Google nem elérhető" }, { status: 502 });
  }
}
