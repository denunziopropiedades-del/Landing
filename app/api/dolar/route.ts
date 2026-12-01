import { NextResponse } from "next/server";
import { getDolarBlue } from "@/lib/dolar";

export const revalidate = 3600;

export async function GET() {
  const d = await getDolarBlue();
  return NextResponse.json(d, {
    status: d ? 200 : 503,
    headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=600" },
  });
}
