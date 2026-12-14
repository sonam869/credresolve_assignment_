import { expect, type APIRequestContext, type Page } from '@playwright/test'

/** The four surfaces the suite covers, with the headings each must show. */
export type RouteSpec = {
  path: string
  label: string
  headings: string[]
  /** Routes that are dashboard-level surfaces and must expose exactly one <h1>. */
  expectsSingleH1: boolean
}

export const ROUTES: RouteSpec[] = [
  { path: '/', label: 'chat', headings: ['AlgoBridge'], expectsSingleH1: true },
  { path: '/ops', label: 'dashboard', headings: ['Funnel', 'Leads'], expectsSingleH1: true },
  { path: '/ops/console', label: 'console', headings: ['Demo console'], expectsSingleH1: true },
  { path: '/ops/reports', label: 'reports', headings: ['Automated reporting'], expectsSingleH1: true },
]

export const VIEWPORTS = [
  { width: 1440, height: 900, label: 'desktop' },
  { width: 390, height: 844, label: 'mobile' },
] as const

/* --------------------------------- errors --------------------------------- */

export type ErrorLog = { pageErrors: string[]; consoleErrors: string[] }

/**
 * Collects uncaught exceptions and console errors. Must be attached *before*
 * the navigation under test, otherwise early errors are missed.
 */
export function watchErrors(page: Page): ErrorLog {
  const log: ErrorLog = { pageErrors: [], consoleErrors: [] }
  page.on('pageerror', (err) => log.pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    // Chromium reports failed subresource loads as console errors without a
    // useful message body; keep them so we notice, but keep a stable prefix.
    log.consoleErrors.push(text)
  })
  return log
}

export async function open(page: Page, path: string) {
  const response = await page.goto(path, { waitUntil: 'load' })
  expect(response, `no navigation response for ${path}`).not.toBeNull()
  return response!
}

/* ------------------------------- overflow -------------------------------- */

async function viewportMetrics(page: Page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    innerWidth: window.innerWidth,
  }))
}

/** No horizontal scrolling: documentElement.scrollWidth <= innerWidth + 1. */
export async function expectNoHorizontalOverflow(page: Page, label: string) {
  // Poll first: webfonts and the dev overlay can shift layout just after load.
  await expect
    .poll(async () => {
      const m = await viewportMetrics(page)
      return m.scrollWidth - m.innerWidth
    }, { message: `horizontal overflow on ${label}`, timeout: 10_000 })
    .toBeLessThanOrEqual(1)

  const m = await viewportMetrics(page)
  expect(
    m.scrollWidth,
    `${label}: documentElement.scrollWidth=${m.scrollWidth} bodyScrollWidth=${m.bodyScrollWidth} innerWidth=${m.innerWidth}`,
  ).toBeLessThanOrEqual(m.innerWidth + 1)
}

/* ----------------------------- accessibility ------------------------------ */

/**
 * Returns the outerHTML of every <button> that has no accessible name, using
 * the same name computation order a screen reader starts with.
 */
export async function buttonsWithoutAccessibleName(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const textOf = (id: string) => (document.getElementById(id)?.textContent ?? '').trim()
    const offenders: string[] = []
    for (const button of Array.from(document.querySelectorAll('button'))) {
      const ariaLabel = (button.getAttribute('aria-label') ?? '').trim()
      const referenced = (button.getAttribute('aria-labelledby') ?? '')
        .split(/\s+/)
        .filter(Boolean)
        .map(textOf)
        .join(' ')
        .trim()
      const content = (button.textContent ?? '').replace(/\s+/g, ' ').trim()
      const title = (button.getAttribute('title') ?? '').trim()
      const imgAlt = Array.from(button.querySelectorAll('img'))
        .map((img) => (img.getAttribute('alt') ?? '').trim())
        .join(' ')
        .trim()
      const name = ariaLabel || referenced || content || title || imgAlt
      if (!name) offenders.push(button.outerHTML.slice(0, 200))
    }
    return offenders
  })
}

export type FocusSnapshot = {
  tag: string
  id: string
  text: string
  outlineWidth: string
  outlineStyle: string
  focusVisible: boolean
  /** True for Next.js dev-overlay nodes (<nextjs-portal>), which are not app UI. */
  devOverlay: boolean
}

async function snapshotFocus(page: Page): Promise<FocusSnapshot> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el) {
      return { tag: 'none', id: '', text: '', outlineWidth: '0px', outlineStyle: 'none', focusVisible: false, devOverlay: false }
    }
    const cs = getComputedStyle(el)
    return {
      tag: el.tagName,
      id: el.id,
      text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 48),
      outlineWidth: cs.outlineWidth,
      outlineStyle: cs.outlineStyle,
      focusVisible: el.matches(':focus-visible'),
      // The Next.js dev-tools indicator lives in a <nextjs-portal> shadow root
      // and is focusable in dev builds only. It is not application UI.
      devOverlay: Boolean(el.closest('nextjs-portal')) || el.tagName === 'NEXTJS-PORTAL',
    }
  })
}

/**
 * Walks the tab order the way a keyboard user would and returns each stop.
 * Tab (not .focus()) is used so `:focus-visible` is genuinely engaged.
 * Next.js dev-overlay stops are filtered out: they only exist in dev builds.
 */
export async function tabThrough(page: Page, stops: number): Promise<FocusSnapshot[]> {
  const seen: FocusSnapshot[] = []
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Tab')
    const snapshot = await snapshotFocus(page)
    if (snapshot.devOverlay) continue
    seen.push(snapshot)
    // A cycle back to the first control means the tab order is exhausted.
    if (seen.length > 1 && snapshot.tag === seen[0].tag && snapshot.id === seen[0].id && snapshot.text === seen[0].text) {
      seen.pop()
      break
    }
  }
  return seen
}

/** Tabs until `id` is focused (bounded), then snapshots it. */
export async function tabToId(page: Page, id: string, maxStops = 40): Promise<FocusSnapshot> {
  for (let i = 0; i < maxStops; i++) {
    await page.keyboard.press('Tab')
    const snapshot = await snapshotFocus(page)
    if (snapshot.id === id) return snapshot
  }
  throw new Error(`could not reach #${id} with ${maxStops} Tab presses; last stop: ${JSON.stringify(await snapshotFocus(page))}`)
}

/* --------------------------------- faults --------------------------------- */

export const FAULT_KEYS = ['llmDown', 'pricingDown', 'ragDown', 'emailDown'] as const

export type Faults = Record<string, unknown>

export async function getFaults(request: APIRequestContext): Promise<Faults> {
  const res = await request.get('/api/faults')
  expect(res.status(), 'GET /api/faults').toBe(200)
  const body = await res.json()
  expect(Array.isArray(body), 'GET /api/faults must return a JSON object').toBe(false)
  expect(typeof body).toBe('object')
  return body as Faults
}

/** Turns every switch off. Safe to call when nothing is on. */
export async function clearFaults(request: APIRequestContext): Promise<void> {
  const res = await request.post('/api/faults', { data: { llmDown: false, pricingDown: false, ragDown: false, emailDown: false } })
  expect(res.status(), 'POST /api/faults (clear)').toBe(200)
}

/** Polls GET /api/faults (the app caches switches for ~1.5s). */
export async function expectFaultState(
  request: APIRequestContext,
  expected: { key: (typeof FAULT_KEYS)[number]; on: boolean },
) {
  await expect
    .poll(async () => Boolean((await getFaults(request))[expected.key]), {
      message: `fault ${expected.key} expected ${expected.on ? 'on' : 'off'}`,
      timeout: 10_000,
    })
    .toBe(expected.on)
}
