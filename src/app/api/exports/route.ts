import { NextRequest, NextResponse } from 'next/server';
import { listExports } from '@/lib/db';

export async function GET(req: NextRequest) {
  const format = req.nextUrl.searchParams.get('format') || undefined;
  const exports = listExports(format);
  return NextResponse.json({ exports });
}
