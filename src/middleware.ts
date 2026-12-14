import { NextResponse, type NextRequest } from 'next/server'

/**
 * Operator surface gate.
 *
 * /ops and the privileged APIs expose every lead's contact details, can wipe the
 * database, and can switch the agent off. They are protected by a single shared
 * operator token (HTTP Basic, password = token), which is the honest minimum for
 * a demo that must not be trivially destructive.
 *
 * Production fails closed: with no OPS_TOKEN configured the operator surface
 * returns 503 rather than quietly going public. Local development is unaffected,
 * which keeps the test suite runnable.
 */
const PROTECTED = ['/ops', '/api/demo', '/api/faults', '/api/metrics', '/api/lead']

function isProtected(pathname: string): boolean {
  return PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

function decodeBasic(header: string): string {
  try {
    const raw = atob(header.slice('Basic '.length))
    // username is ignored; the password carries the token
    const idx = raw.indexOf(':')
    return idx >= 0 ? raw.slice(idx + 1) : ''
  } catch {
    return ''
  }
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  if (!isProtected(pathname)) return NextResponse.next()

  const token = process.env.OPS_TOKEN
  if (!token) {
    if (process.env.NODE_ENV === 'production') {
      return new NextResponse(
        'Operator surface disabled: OPS_TOKEN is not configured. Set it and redeploy.',
        { status: 503 },
      )
    }
    return NextResponse.next()
  }

  const header = req.headers.get('authorization') ?? ''
  const provided = header.startsWith('Basic ')
    ? decodeBasic(header)
    : (req.headers.get('x-ops-token') ?? req.nextUrl.searchParams.get('key') ?? '')

  // Length-aware comparison; middleware runs on the edge runtime where
  // node:crypto is unavailable, so this is a documented best-effort.
  if (provided.length === token.length && provided === token) return NextResponse.next()

  return new NextResponse('Authentication required', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="AlgoBridge ops", charset="UTF-8"' },
  })
}

export const config = {
  matcher: ['/ops/:path*', '/api/demo/:path*', '/api/faults/:path*', '/api/metrics/:path*', '/api/lead/:path*'],
}
