# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: a11y.spec.ts >> accessibility basics >> dashboard /ops has exactly one <h1> (known application bug)
- Location: tests\a11y.spec.ts:23:3

# Error details

```
Error: /ops <h1> count

expect(locator).toHaveCount(expected) failed

Locator:  locator('h1')
Expected: 1
Received: 0
Timeout:  2000ms

Call log:
  - /ops <h1> count locator('h1') with timeout 2000ms
  - waiting for locator('h1')
    19 × locator resolved to 0 elements
       - unexpected value "0"

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e2]:
    - banner [ref=e3]:
      - generic [ref=e4]:
        - generic [ref=e5]:
          - generic [ref=e7]: AlgoBridge
          - generic [ref=e8]: sales agent ops
        - navigation "Sections" [ref=e9]:
          - link "Dashboard" [ref=e10] [cursor=pointer]:
            - /url: ""
          - link "Console" [ref=e11] [cursor=pointer]:
            - /url: /ops/console
          - link "Reports" [ref=e12] [cursor=pointer]:
            - /url: /ops/reports
          - link "Customer view" [ref=e13] [cursor=pointer]:
            - /url: /
        - generic [ref=e14]:
          - generic "Model routing" [ref=e15]: gemini-3.5-flash-lite
          - generic "Embedded PGlite" [ref=e16]: pglite
    - main [ref=e17]:
      - generic [ref=e18]:
        - generic [ref=e19]:
          - paragraph [ref=e20]: Leads (7d)
          - paragraph [ref=e21]: "20"
          - paragraph [ref=e22]: 20 new in window
        - generic [ref=e23]:
          - paragraph [ref=e24]: Counselling booked
          - paragraph [ref=e25]: "3"
          - paragraph [ref=e26]: target 22% · actual 15%
        - generic [ref=e27]:
          - paragraph [ref=e28]: Admissions
          - paragraph [ref=e29]: "0"
          - paragraph [ref=e30]: token fee or loan sanctioned
        - generic [ref=e31]:
          - paragraph [ref=e32]: Ungrounded answers
          - paragraph [ref=e33]: 2.4%
          - paragraph [ref=e34]: 1 corrected · 2 degraded
      - generic [ref=e35]:
        - generic [ref=e36]:
          - generic [ref=e37]:
            - heading "Funnel" [level=2] [ref=e38]
            - generic [ref=e39]: reach reconstructed per lead
          - generic [ref=e40]:
            - generic [ref=e41]:
              - generic [ref=e42]: New lead
              - generic [ref=e45]: "20"
              - generic [ref=e46]: —
            - generic [ref=e47]:
              - generic [ref=e48]: Engaged
              - generic [ref=e51]: "18"
              - generic [ref=e52]: 90%
            - generic [ref=e53]:
              - generic [ref=e54]: Qualified
              - generic [ref=e57]: "17"
              - generic [ref=e58]: 94.4%
            - generic [ref=e59]:
              - generic [ref=e60]: Pitched
              - generic [ref=e63]: "15"
              - generic [ref=e64]: 88.2%
            - generic [ref=e65]:
              - generic [ref=e66]: Counselling booked
              - generic [ref=e69]: "3"
              - generic [ref=e70]: 20%
            - generic [ref=e71]:
              - generic [ref=e72]: Admission confirmed
              - generic [ref=e75]: "1"
              - generic [ref=e76]: 33.3%
          - generic [ref=e77]:
            - generic [ref=e78]:
              - paragraph [ref=e79]: objections raised
              - table [ref=e80]:
                - rowgroup [ref=e81]:
                  - row [ref=e82]:
                    - cell "price" [ref=e83]
                    - cell "4" [ref=e84]
                  - row [ref=e85]:
                    - cell "timing" [ref=e86]
                    - cell "3" [ref=e87]
                  - row [ref=e88]:
                    - cell "discount" [ref=e89]
                    - cell "3" [ref=e90]
                  - row [ref=e91]:
                    - cell "competitor" [ref=e92]
                    - cell "3" [ref=e93]
                  - row [ref=e94]:
                    - cell "undecided" [ref=e95]
                    - cell "1" [ref=e96]
                  - row [ref=e97]:
                    - cell "partner" [ref=e98]
                    - cell "1" [ref=e99]
            - generic [ref=e100]:
              - paragraph [ref=e101]: product demand
              - table [ref=e102]:
                - rowgroup [ref=e103]:
                  - row [ref=e104]:
                    - cell "ai-engineer-fellowship" [ref=e105]
                    - cell "5" [ref=e106]
                  - row [ref=e107]:
                    - cell "data-science-genai" [ref=e108]
                    - cell "5" [ref=e109]
                  - row [ref=e110]:
                    - cell "full-stack-engineering" [ref=e111]
                    - cell "4" [ref=e112]
                  - row [ref=e113]:
                    - cell "dsa-system-design-pro" [ref=e114]
                    - cell "4" [ref=e115]
                  - row [ref=e116]:
                    - cell "AI Engineer Fellowship" [ref=e117]
                    - cell "1" [ref=e118]
                  - row [ref=e119]:
                    - cell "Fellowship" [ref=e120]
                    - cell "1" [ref=e121]
          - generic [ref=e122]:
            - generic [ref=e123]:
              - paragraph [ref=e124]: ai performance
              - generic [ref=e125]: 2770ms p50
            - generic [ref=e126]:
              - generic [ref=e127]:
                - generic [ref=e128]: p95 latency
                - generic [ref=e129]: 4259ms
              - generic [ref=e130]:
                - generic [ref=e131]: turns
                - generic [ref=e132]: "42"
              - generic [ref=e133]:
                - generic [ref=e134]: cost / turn
                - generic [ref=e135]: $0.00033
              - generic [ref=e136]:
                - generic [ref=e137]: total cost
                - generic [ref=e138]: $0.0137
              - generic [ref=e139]:
                - generic [ref=e140]: cost / conv
                - generic [ref=e141]: $0.00069
              - generic [ref=e142]:
                - generic [ref=e143]: retried
                - generic [ref=e144]: "8"
        - generic [ref=e145]:
          - generic [ref=e146]:
            - heading "Latest automated report" [level=2] [ref=e147]
            - generic [ref=e148]: none yet
          - paragraph [ref=e150]:
            - text: No report generated yet. Run
            - code [ref=e151]: POST /api/cron/report
            - text: or press “generate report” in the console.
          - generic [ref=e152]:
            - generic [ref=e153]:
              - heading "Follow-up queue" [level=2] [ref=e154]
              - generic [ref=e155]: 9 scheduled
            - table [ref=e157]:
              - rowgroup [ref=e158]:
                - row [ref=e159]:
                  - columnheader "when" [ref=e160]
                  - columnheader "channel" [ref=e161]
                  - columnheader "status" [ref=e162]
                  - columnheader "reason" [ref=e163]
              - rowgroup [ref=e164]:
                - row [ref=e165]:
                  - cell "14 Dec, 09:01 pm" [ref=e166]
                  - cell "email" [ref=e167]
                  - cell "scheduled" [ref=e168]
                  - cell "retry after model outage" [ref=e170]
                - row [ref=e171]:
                  - cell "14 Dec, 09:01 pm" [ref=e172]
                  - cell "email" [ref=e173]
                  - cell "scheduled" [ref=e174]
                  - cell "retry after model outage" [ref=e176]
                - row [ref=e177]:
                  - cell "14 Dec, 08:46 pm" [ref=e178]
                  - cell "email" [ref=e179]
                  - cell "scheduled" [ref=e180]
                  - cell "cadence follow-up" [ref=e182]
                - row [ref=e183]:
                  - cell "15 Dec, 08:46 pm" [ref=e184]
                  - cell "email" [ref=e185]
                  - cell "scheduled" [ref=e186]
                  - cell "cadence follow-up" [ref=e188]
                - row [ref=e189]:
                  - cell "16 Dec, 08:46 pm" [ref=e190]
                  - cell "email" [ref=e191]
                  - cell "scheduled" [ref=e192]
                  - cell "cadence follow-up" [ref=e194]
                - row [ref=e195]:
                  - cell "14 Dec, 08:46 pm" [ref=e196]
                  - cell "email" [ref=e197]
                  - cell "scheduled" [ref=e198]
                  - cell "cadence follow-up" [ref=e200]
      - generic [ref=e201]:
        - generic [ref=e202]:
          - heading "Leads" [level=2] [ref=e203]
          - generic [ref=e204]: most recently touched
        - table [ref=e206]:
          - rowgroup [ref=e207]:
            - row [ref=e208]:
              - columnheader "lead" [ref=e209]
              - columnheader "stage" [ref=e210]
              - columnheader "budget" [ref=e211]
              - columnheader "objections" [ref=e212]
              - columnheader "attempts" [ref=e213]
              - columnheader "last touch" [ref=e214]
              - columnheader "source" [ref=e215]
          - rowgroup [ref=e216]:
            - row [ref=e217]:
              - cell [ref=e218]:
                - link "Gemini Probe" [ref=e219] [cursor=pointer]:
                  - /url: /ops/leads/100d3206-82bb-4d09-9d2f-0b9c1b73df24
              - cell "Handling objection" [ref=e220]
              - cell "—" [ref=e222]
              - cell "discount, competitor" [ref=e223]
              - cell "0" [ref=e224]
              - cell "0m ago" [ref=e225]
              - cell "probe" [ref=e226]
            - row [ref=e227]:
              - cell [ref=e228]:
                - link "Gemini Probe" [ref=e229] [cursor=pointer]:
                  - /url: /ops/leads/083c4d9d-54f4-4689-bd7f-3c5aa1d3d377
              - cell "New lead" [ref=e230]
              - cell "—" [ref=e232]
              - cell "—" [ref=e233]
              - cell "0" [ref=e234]
              - cell "1m ago" [ref=e235]
              - cell "probe" [ref=e236]
            - row [ref=e237]:
              - cell [ref=e238]:
                - link "Aditya Rao" [ref=e239] [cursor=pointer]:
                  - /url: /ops/leads/8ae3c8bb-7dbf-4c80-8423-5b39efc213ec
              - cell "Admission confirmed" [ref=e240]
              - cell "₹1,50,000" [ref=e242]
              - cell "price" [ref=e243]
              - cell "1" [ref=e244]
              - cell "23h ago" [ref=e245]
              - cell "seed:historical" [ref=e246]
            - row [ref=e247]:
              - cell [ref=e248]:
                - link "Harsh Patel" [ref=e249] [cursor=pointer]:
                  - /url: /ops/leads/aefcdcf7-6958-4ad0-9b48-8042326eae79
              - cell "Nurture" [ref=e250]
              - cell "₹3,50,000" [ref=e252]
              - cell "price" [ref=e253]
              - cell "3" [ref=e254]
              - cell "1d ago" [ref=e255]
              - cell "seed:historical" [ref=e256]
            - row [ref=e257]:
              - cell [ref=e258]:
                - link "Vivek Nambiar" [ref=e259] [cursor=pointer]:
                  - /url: /ops/leads/acf100ca-c5bc-47ca-b820-dbe8236ef7a0
              - cell "Lost" [ref=e260]
              - cell "₹1,50,000" [ref=e262]
              - cell "price" [ref=e263]
              - cell "1" [ref=e264]
              - cell "1d ago" [ref=e265]
              - cell "seed:historical" [ref=e266]
            - row [ref=e267]:
              - cell [ref=e268]:
                - link "Fatima Sheikh" [ref=e269] [cursor=pointer]:
                  - /url: /ops/leads/d80ac10f-3098-4336-9606-c504467f6731
              - cell "Counselling booked" [ref=e270]
              - cell "₹2,00,000" [ref=e272]
              - cell "timing" [ref=e273]
              - cell "2" [ref=e274]
              - cell "2d ago" [ref=e275]
              - cell "seed:historical" [ref=e276]
            - row [ref=e277]:
              - cell [ref=e278]:
                - link "Meghna Reddy" [ref=e279] [cursor=pointer]:
                  - /url: /ops/leads/d22fcf41-4659-4c38-b9d5-67dbe0f86868
              - cell "Nurture" [ref=e280]
              - cell "₹80,000" [ref=e282]
              - cell "timing" [ref=e283]
              - cell "4" [ref=e284]
              - cell "2d ago" [ref=e285]
              - cell "seed:historical" [ref=e286]
            - row [ref=e287]:
              - cell [ref=e288]:
                - link "Pooja Sharma" [ref=e289] [cursor=pointer]:
                  - /url: /ops/leads/b8b47c35-4650-44cf-8cbf-203f42d91f3d
              - cell "Lost" [ref=e290]
              - cell "₹2,00,000" [ref=e292]
              - cell "competitor" [ref=e293]
              - cell "2" [ref=e294]
              - cell "2d ago" [ref=e295]
              - cell "seed:historical" [ref=e296]
            - row [ref=e297]:
              - cell [ref=e298]:
                - link "Neeraj Gupta" [ref=e299] [cursor=pointer]:
                  - /url: /ops/leads/a285edce-1aaf-4417-8b31-bcb905408c7f
              - cell "Counselling booked" [ref=e300]
              - cell "₹3,50,000" [ref=e302]
              - cell "—" [ref=e303]
              - cell "3" [ref=e304]
              - cell "3d ago" [ref=e305]
              - cell "seed:historical" [ref=e306]
            - row [ref=e307]:
              - cell [ref=e308]:
                - link "Sameer Khan" [ref=e309] [cursor=pointer]:
                  - /url: /ops/leads/7b361882-e82c-4211-b892-bf02ef0844a9
              - cell "Pitched" [ref=e310]
              - cell "₹1,50,000" [ref=e312]
              - cell "—" [ref=e313]
              - cell "1" [ref=e314]
              - cell "3d ago" [ref=e315]
              - cell "seed:historical" [ref=e316]
            - row [ref=e317]:
              - cell [ref=e318]:
                - link "Tanmay Joshi" [ref=e319] [cursor=pointer]:
                  - /url: /ops/leads/4451d144-22c0-47e2-ad51-5e398254ee2b
              - cell "Lost" [ref=e320]
              - cell "₹3,50,000" [ref=e322]
              - cell "timing" [ref=e323]
              - cell "3" [ref=e324]
              - cell "3d ago" [ref=e325]
              - cell "seed:historical" [ref=e326]
            - row [ref=e327]:
              - cell [ref=e328]:
                - link "Divya Menon" [ref=e329] [cursor=pointer]:
                  - /url: /ops/leads/ec0f8242-68aa-4174-865c-9f48c73e8735
              - cell "Handling objection" [ref=e330]
              - cell "₹80,000" [ref=e332]
              - cell "price, discount" [ref=e333]
              - cell "4" [ref=e334]
              - cell "4d ago" [ref=e335]
              - cell "seed:historical" [ref=e336]
            - row [ref=e337]:
              - cell [ref=e338]:
                - link "Lakshmi Narayan" [ref=e339] [cursor=pointer]:
                  - /url: /ops/leads/5ece17f2-775d-4597-8573-898bb2f10637
              - cell "Qualified" [ref=e340]
              - cell "₹2,00,000" [ref=e342]
              - cell "—" [ref=e343]
              - cell "2" [ref=e344]
              - cell "4d ago" [ref=e345]
              - cell "seed:historical" [ref=e346]
            - row [ref=e347]:
              - cell [ref=e348]:
                - link "Ayesha Siddiqui" [ref=e349] [cursor=pointer]:
                  - /url: /ops/leads/ec39751e-359e-43d1-862e-6441e6f9f198
              - cell "Opted out" [ref=e350]
              - cell "₹80,000" [ref=e352]
              - cell "—" [ref=e353]
              - cell "4" [ref=e354]
              - cell "4d ago" [ref=e355]
              - cell "seed:historical" [ref=e356]
  - button "Open Next.js Dev Tools" [ref=e362] [cursor=pointer]
  - alert [ref=e366]
```

# Test source

```ts
  1  | import { expect, test } from '@playwright/test'
  2  | import { ROUTES, buttonsWithoutAccessibleName, open, tabThrough, tabToId } from './helpers'
  3  | 
  4  | /**
  5  |  * Coverage 4: accessibility basics the demo must not regress.
  6  |  *
  7  |  * `src/app/globals.css:296` gives every element a 2px `:focus-visible` outline;
  8  |  * a test that only reads the CSS would pass even if a component set
  9  |  * `outline: none`, so the ring is asserted on the *computed* style after real
  10 |  * keyboard focus.
  11 |  */
  12 | test.describe('accessibility basics', () => {
  13 |   // `/ops` is excluded here only because it is expected to fail today; see the
  14 |   // dedicated test below.
  15 |   for (const route of ROUTES.filter((r) => r.expectsSingleH1 && r.path !== '/ops')) {
  16 |     test(`${route.path} has exactly one <h1>`, async ({ page }) => {
  17 |       await open(page, route.path)
  18 |       await expect(page.locator('h1'), `${route.path} <h1> count`).toHaveCount(1)
  19 |       await expect(page.locator('h1').first()).toBeVisible()
  20 |     })
  21 |   }
  22 | 
  23 |   test('dashboard /ops has exactly one <h1> (known application bug)', async ({ page }) => {
  24 |     // Recorded, not fixed: src/app/ops/page.tsx starts at the Stat grid and
  25 |     // src/components/Shell.tsx renders "AlgoBridge" in a <span>, so the
  26 |     // dashboard ships with zero <h1> elements.
  27 |     test.fail(
  28 |       true,
  29 |       'KNOWN APP BUG: /ops renders no <h1> (Shell.tsx:26-28 uses a <span> for "AlgoBridge"; ops/page.tsx:45-46 starts at the Stat grid)',
  30 |     )
  31 |     await open(page, '/ops')
  32 |     // Short timeout: this assertion is known to fail, so there is no point
  33 |     // waiting the default 10s to prove it.
> 34 |     await expect(page.locator('h1'), '/ops <h1> count').toHaveCount(1, { timeout: 2_000 })
     |                                                         ^ Error: /ops <h1> count
  35 |   })
  36 | 
  37 |   for (const route of ROUTES) {
  38 |     test(`every <button> on ${route.path} has an accessible name`, async ({ page }) => {
  39 |       await open(page, route.path)
  40 |       const offenders = await buttonsWithoutAccessibleName(page)
  41 |       expect(offenders, `buttons without an accessible name on ${route.path}`).toEqual([])
  42 |     })
  43 |   }
  44 | 
  45 |   test('the chat textarea has a <label>', async ({ page }) => {
  46 |     await open(page, '/')
  47 |     const textarea = page.locator('#msg')
  48 |     await expect(textarea).toBeVisible()
  49 | 
  50 |     // Programmatic label association: <label for="msg"> (visually hidden).
  51 |     const labelFor = page.locator('label[for="msg"]')
  52 |     await expect(labelFor).toHaveCount(1)
  53 |     await expect(labelFor).toHaveText(/your message/i)
  54 | 
  55 |     // And the same association as exposed to assistive tech.
  56 |     await expect(page.getByLabel(/your message/i)).toHaveCount(1)
  57 |   })
  58 | 
  59 |   for (const route of ROUTES) {
  60 |     test(`keyboard focus keeps a visible ring on ${route.path}`, async ({ page }) => {
  61 |       await open(page, route.path)
  62 |       await page.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {})
  63 | 
  64 |       const stops = await tabThrough(page, 5)
  65 |       expect(stops.length).toBeGreaterThan(0)
  66 |       for (const stop of stops) {
  67 |         expect(stop.outlineWidth, `outline suppressed on <${stop.tag.toLowerCase()}> "${stop.text}" at ${route.path}`).not.toBe('0px')
  68 |         expect(stop.focusVisible, `<${stop.tag.toLowerCase()}> "${stop.text}" at ${route.path} did not match :focus-visible after Tab`).toBe(true)
  69 |       }
  70 |     })
  71 |   }
  72 | 
  73 |   test('the primary chat input keeps a visible focus ring', async ({ page }) => {
  74 |     await open(page, '/')
  75 |     await page.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {})
  76 | 
  77 |     const snapshot = await tabToId(page, 'msg')
  78 |     expect(snapshot.tag).toBe('TEXTAREA')
  79 |     expect(snapshot.outlineWidth, 'chat textarea outline-width').not.toBe('0px')
  80 |     expect(snapshot.outlineStyle).not.toBe('none')
  81 |     expect(snapshot.focusVisible).toBe(true)
  82 |   })
  83 | })
  84 | 
```