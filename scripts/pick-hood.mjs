// Prompt 28 (7.12.2026): a property is not saved without its neighbourhood. The checks written before that save a
// property with none, so before they press "הוספה ל-CRM" they call this: it picks one neighbourhood of the card's city
// from the list (the first one that has "מרכז" in it), or, in a city with no such name, adds "מרכז" by hand.
// A card that already has a neighbourhood is left as it is. Returns the name that was picked, "had" or null.
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

export async function pickHood(page) {
  const P = '[data-places="property"]'
  // prompt 34: a property says sale or rent too; a card that was not told is a sale
  await page.evaluate(() => {
    const d = document.querySelector('.ga [data-f="deal"]')
    if (d && !d.querySelector('[aria-pressed="true"]')) d.querySelector('[data-deal="sale"]').click()
  })
  if (!(await page.$(P))) return null
  if (await page.$(`${P} [data-chip="hood"]`)) return 'had'
  const box = `${P} [data-f="hood-search"]`
  if (!(await page.$(box))) {
    await page.$eval(`${P} [data-kind="hood"]`, (b) => b.click())
    await wait(250)
  }
  await page.$eval(box, (el) => {
    el.scrollIntoView({ block: 'center' })
    el.focus()
  })
  await page.type(box, 'מרכז')
  await page.waitForFunction((p) => !!document.querySelector(`${p} [data-list] [data-pick], ${p} [data-act="manual"]`), { timeout: 8000 }, P).catch(() => {})
  await wait(250)
  const got = await page.evaluate((p) => {
    const b = document.querySelector(`${p} [data-list] [data-pick]`) ?? document.querySelector(`${p} [data-act="manual"]`)
    b?.click()
    return b ? (b.dataset.pick ?? 'מרכז') : null
  }, P)
  await wait(350)
  return got
}
