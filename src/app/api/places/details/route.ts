import { NextResponse, type NextRequest } from "next/server";
import { GoogleApiError, placeDetails } from "@/lib/google";
import { requireAuth } from "@/lib/session";

export async function GET(request: NextRequest) {
  await requireAuth();
  const id = request.nextUrl.searchParams.get("id");
  const token = request.nextUrl.searchParams.get("token") ?? undefined;
  if (!id) return NextResponse.json({ error: "id hiányzik" }, { status: 400 });
  try {
    return NextResponse.json(await placeDetails(id, token));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: e instanceof GoogleApiError ? e.message : "Google nem elérhető" }, { status: 502 });
  }
}
