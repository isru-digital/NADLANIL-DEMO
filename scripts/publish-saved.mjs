// Prompt 36 (Itzik 11.12.2026): a property of the CRM goes up to the community only after "פרסום בקהילה" and the confirm.
// The checks that save a property and then look for it in the community do what a broker does now: press it and confirm.
// Nothing on the site is changed for them. A save that did not happen (the form is still open, a client, a property that
// is already up) publishes nothing.
// With no id it is the card that was saved last (the first on the board); with an id, that card, which is how a check
// that puts a card straight in the browser's memory sends it up.
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const confirm = (page) => page.evaluate(() => [...document.querySelectorAll('.modal-foot .btn-gold')].find((b) => b.textContent.includes('אישור ופרסום'))?.click())

export async function publishSaved(page, base, id) {
  const st = await page.evaluate((want) => {
    const s = JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}')
    const c = want ? (s.crm ?? []).find((x) => x.id === want) : s.crm?.[0]
    return { id: c?.id, property: c?.kind === 'property', up: !!(s.publishedIds ?? {})[c?.id], open: !!document.querySelector('.ga-fields') }
  }, id)
  if (!st.id || !st.property || st.up || st.open) return null
  const button = `[data-card="${st.id}"] .kan-publish`
  if (!(await page.$(button))) {
    await page.goto(base + '/app/crm?v=properties', { waitUntil: 'networkidle0' })
    await wait(900)
  }
  await page.waitForSelector(button, { timeout: 8000 })
  await page.$eval(button, (b) => {
    b.scrollIntoView({ block: 'center' })
    b.click()
  })
  await page.waitForSelector('.publish-preview', { visible: true, timeout: 8000 })
  await confirm(page)
  await wait(350)
  // an old card with no fee: the window asks for one before it lets the property up, so one is picked (a part of a
  // month for a rental, a percent for a sale) and the confirm is pressed again
  if (await page.$('.publish-preview')) {
    await page.evaluate(() => (document.querySelector('.modal [data-month="0.5"]') ?? document.querySelector('.modal [data-slider="coop"] [data-step="more"]'))?.click())
    await wait(250)
    await confirm(page)
  }
  await wait(1700)
  // the window's "done" step is closed, so the page is as it was right after a save that published
  await page.evaluate(() => [...document.querySelectorAll('.modal button')].find((b) => b.textContent.includes('חזרה ל-CRM'))?.click())
  await wait(400)
  return st.id
}

/** The match screen that comes up for a property that has just gone up: closed, when a check does not look at it. */
export async function closeMatch(page) {
  await page.waitForSelector('[data-match-screen]', { visible: true, timeout: 2500 }).catch(() => {})
  await page.evaluate(() => document.querySelector('[data-act="close-match"], [data-act="ok-none"]')?.click())
  await wait(500)
}
