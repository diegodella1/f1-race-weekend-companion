import { errorResponse, enforceRateLimit } from '@/lib/server/http';
import { getRequestRuntime } from '@/lib/server/runtime';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    enforceRateLimit(request);
    const runtime = await getRequestRuntime(request);
    return Response.json(runtime.meeting);
  } catch (error) {
    return errorResponse(error);
  }
}
