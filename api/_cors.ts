export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  setHeader(name: string, value: string): void;
  json(body: unknown): void;
  end(): void;
}

const ALLOWED_ORIGIN_PATTERNS: readonly RegExp[] = [
  /^https:\/\/aryanad\.github\.io$/i,
  /^http:\/\/localhost(?::\d+)?$/i,
  /^http:\/\/127\.0\.0\.1(?::\d+)?$/i,
  /^https:\/\/[a-z0-9-]+\.vercel\.app$/i,
];

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  return ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
}

function getHeader(req: ApiRequest, name: string): string | undefined {
  const lower = name.toLowerCase();
  const value = req.headers[lower] ?? req.headers[name];
  if (Array.isArray(value)) return value[0];
  return value;
}

/**
 * Applies CORS headers and handles OPTIONS preflight requests.
 * Returns true if the request was a preflight OPTIONS request and has been ended.
 */
export function applyCors(req: ApiRequest, res: ApiResponse): boolean {
  const origin = getHeader(req, 'origin');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }

  if (req.method?.toUpperCase() === 'OPTIONS') {
    res.status(204).end();
    return true;
  }

  return false;
}

export const RATE_LIMIT_MAX_REQUESTS = 15;
export const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

const ipBuckets = new Map<string, number[]>();

export function getClientIp(req: ApiRequest): string {
  const forwarded = getHeader(req, 'x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = getHeader(req, 'x-real-ip')?.trim();
  if (realIp) return realIp;
  return req.socket?.remoteAddress?.trim() || 'unknown';
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export function checkRateLimit(
  req: ApiRequest,
  nowMs = Date.now(),
  maxRequests = RATE_LIMIT_MAX_REQUESTS,
  windowMs = RATE_LIMIT_WINDOW_MS,
): RateLimitResult {
  const ip = getClientIp(req);
  const cutoff = nowMs - windowMs;
  const timestamps = (ipBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    ipBuckets.set(ip, timestamps);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  timestamps.push(nowMs);
  ipBuckets.set(ip, timestamps);

  // Prevent unbounded memory growth on long-lived lambdas
  if (ipBuckets.size > 2000) {
    for (const [key, list] of ipBuckets.entries()) {
      const fresh = list.filter((ts) => ts > cutoff);
      if (fresh.length === 0) ipBuckets.delete(key);
      else ipBuckets.set(key, fresh);
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - timestamps.length),
    retryAfterSec: 0,
  };
}

export function resetRateLimiter(): void {
  ipBuckets.clear();
}
