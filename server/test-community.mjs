// The checks of the community's own API (/api/community/..., community.js), against a local copy in test mode.
// Run: in server/  ->  npx wrangler d1 execute nadlanup-db --local --file migrations/0005_community.sql   (once)
//                      npx wrangler dev --port 8787 --local   and then   node test-community.mjs
// It wipes the LOCAL test database's requests first, as test.mjs does. It never touches the real server.
const API = process.env.API ?? 'http://localhost:8787'
const ORIGIN = 'http://localhost:5240'
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(API)) throw new Error('these checks run against a local server only')

const results = []
const check = (name, ok, detail = '') => {
  results.push(!!ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  [${String(detail).slice(0, 500)}]`}`)
}
const call = async (path, { method = 'GET', body, token, origin = ORIGIN } = {}) => {
  const headers = { ...(origin ? { origin } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }
  let payload
  if (body !== undefined) {
    headers['content-type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const res = await fetch(API + encodeURI(path), { method, headers, body: payload, redirect: 'manual' })
  const text = await res.text()
  let data = null
  try {
    data = JSON.parse(text)
  } catch {
    /* not JSON */
  }
  return { status: res.status, data, text }
}
const post = (path, token, body) => call(path, { method: 'POST', token, body })
const patch = (path, token, body) => call(path, { method: 'PATCH', token, body })
const del = (path, token) => call(path, { method: 'DELETE', token })
const freshRate = () => call('/api/test/rate', { method: 'DELETE' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const outbox = async () => (await call('/api/test/outbox')).data.outbox
const signIn = async (email) => {
  await freshRate()
  await post('/api/login', undefined, { email })
  const code = (await outbox()).filter((m) => m.to_email === email).at(-1)?.subject.match(/^(\d{6})/)?.[1]
  return (await post('/api/session', undefined, { email, code })).data
}
const keys = (o) => Object.keys(o ?? {}).sort().join()
const SAFE = 'cities,display_name,id,tagline' // all that one broker may see of another
const C = '/api/community'

// ---------------------------------------------------------------- the people of these checks
await call('/api/test/outbox', { method: 'DELETE' })
const people = {
  a: { name: 'דנה כהן', phone: '052-555-0142', email: 'dana@test.local', license: '3141592', work: 'office', office_name: 'משרד הגפן', cities: ['תל אביב', 'רמת גן'], areas: 'נוה צדק' },
  b: { name: 'מיכל אור', phone: '054-555-0177', email: 'michal@test.local', license: '2718281', work: 'solo', office_name: '', cities: ['חיפה'], areas: '' },
  c: { name: 'נועם שחר', phone: '050-555-0193', email: 'noam@test.local', license: '1618033', work: 'solo', office_name: '', cities: ['חיפה', 'נשר'], areas: '' },
  waiting: { name: 'רות לוי', phone: '053-555-0111', email: 'ruth@test.local', license: '1414213', work: 'solo', office_name: '', cities: ['אשדוד'], areas: '' },
}
for (const p of Object.values(people)) {
  await freshRate()
  await post('/api/register', undefined, p)
}
const staff = (await signIn('itzik@test.local'))?.token
let members = (await call('/api/admin/members', { token: staff })).data?.members ?? []
for (const who of ['a', 'b', 'c']) await post(`/api/admin/members/${members.find((m) => m.email === people[who].email)?.id}/approve`, staff)
const A = await signIn(people.a.email)
const B = await signIn(people.b.email)
const Cc = await signIn(people.c.email)
const [a, b, c] = [A?.token, B?.token, Cc?.token]
const waitingId = members.find((m) => m.email === people.waiting.email)?.id
check('setup: three approved brokers are signed in, one request still waits, and staff who are not a broker', !!a && !!b && !!c && !!staff && !!waitingId && new Set([A.member.id, B.member.id, Cc.member.id]).size === 3)
if (!a || !b || !c || !staff) {
  console.log('\nthe sign-in of the checks failed: is the local server up, with its staff rows?')
  process.exit(1)
}

// a property of A's CRM and one of B's, with every private field filled in
const PRIVATE = { building_no: '17', apartment_no: '9', seller_name: 'יוסי המוכר', seller_phone: '054-7771234', seller_notes: 'הערה סודית על המוכר' }
const flat = { title: 'דירת 4 חדרים בנוה צדק', deal_type: 'sale', city_name: 'תל אביב', neighborhood_name: 'נוה צדק', street_name: 'הרצל', rooms: 4, sqm: 112, price: 3450000, ...PRIVATE }
const propA = (await post('/api/crm/properties', a, flat)).data?.property
const propB = (await post('/api/crm/properties', b, { ...flat, city_name: 'חיפה', title: 'דירה בכרמל' })).data?.property
check('setup: A and B each have a property in their CRM, with the private fields', !!propA?.id && !!propB?.id && propA.seller_name === 'יוסי המוכר')

// ---------------------------------------------------------------- 1. with no session: 401, everywhere
const ID0 = '0123456789abcdef'
const DOORS = [
  ['GET', '/posts'], ['POST', '/posts'], ['PATCH', `/posts/${ID0}`], ['POST', `/posts/${ID0}/bump`], ['DELETE', `/posts/${ID0}`],
  ['POST', `/posts/${ID0}/like`], ['GET', `/posts/${ID0}/comments`], ['POST', `/posts/${ID0}/comments`], ['DELETE', `/comments/${ID0}`],
  ['GET', '/chats'], ['POST', '/chats'], ['GET', `/chats/${ID0}/messages`], ['POST', `/chats/${ID0}/messages`],
  ['GET', '/profile'], ['PATCH', '/profile'], ['GET', '/members'],
]
const closed = []
for (const [method, path] of DOORS) {
  const r1 = await call(C + path, { method, body: method === 'GET' || method === 'DELETE' ? undefined : {} })
  const r2 = await call(C + path, { method, token: 'not-a-real-session', body: method === 'GET' || method === 'DELETE' ? undefined : {} })
  if (r1.status !== 401 || r2.status !== 401) closed.push(`${method} ${path}: ${r1.status}/${r2.status}`)
}
check(`401: all ${DOORS.length} doors of the community are closed with no session, and with a made-up one`, closed.length === 0, closed.join(' | '))
let r = await call(`${C}/posts`, { token: staff })
const r0 = await call(`${C}/members`, { token: staff })
check('staff who are not a broker cannot read the feed or the list of brokers (403)', r.status === 403 && r0.status === 403 && !r0.text.includes('דנה'), `${r.status} ${r0.status}`)
r = await call(`${C}/posts`, { method: 'POST', token: a, body: { topic: 'posts', body: 'שלום' }, origin: 'https://evil.example' })
check('a change that comes from another site is refused (403)', r.status === 403)

// ---------------------------------------------------------------- 2. posts: write, read, filter
const p1Body = { topic: 'coop', title: 'דירת 4 חדרים בנוה צדק', body: 'דירה משופצת, שקטה.\nפתוחה לשיתוף פעולה.', city: 'תל אביב', neighborhood: 'נוה צדק', street: 'הרצל 17', price: 3450000, rooms: 4, sqm: 112, property_type: 'דירה', commission_pct: 2, full_coop: true, tags: ['מעלית', 'חניה', 'מעלית'], image_url: 'https://cdn.example.com/a.jpg', property_id: propA.id }
r = await post(`${C}/posts`, a, p1Body)
const p1 = r.data?.post
check('a post is created (201) and comes back whole, with its line breaks', r.status === 201 && /^[a-f0-9]{16}$/.test(p1?.id) && p1.topic === 'coop' && p1.body === p1Body.body && p1.price === 3450000 && p1.rooms === 4 && p1.commission_pct === 2 && p1.full_coop === true && p1.property_id === propA.id && p1.image_url === p1Body.image_url, r.text)
check('the tags are a list, each once; the times are in milliseconds', JSON.stringify(p1?.tags) === '["מעלית","חניה"]' && Math.abs(p1.created_at - Date.now()) < 60_000 && p1.updated_at === p1.created_at && p1.bumped_at === null)
check('the writer is given as the safe four only: id, display_name, tagline, cities', keys(p1?.author) === SAFE && p1.author.id === A.member.id && p1.author.display_name === 'דנה כהן' && p1.is_mine === true, keys(p1?.author))
check('a new post starts with no likes and no comments', p1?.likes_count === 0 && p1.comments_count === 0 && p1.liked_by_me === false)
check('privacy: the building number that came with the street is taken off the post', p1?.street === 'הרצל', p1?.street)
await sleep(5)
const p2 = (await post(`${C}/posts`, b, { topic: 'knowledge', body: 'שאלה על מס שבח בדירה שנייה', city: 'חיפה' })).data?.post
await sleep(5)
const p3 = (await post(`${C}/posts`, c, { topic: 'coop', title: 'דירה בכרמל', city: 'חיפה', price: 1000000, show_price: false, image_url: '/img/carmel.jpg', show_image: false })).data?.post
check('a post may have a body only, or a title only', !!p2?.id && p2.title === '' && !!p3?.id && p3.body === '')

const ids = (res) => (res.data?.posts ?? []).map((p) => p.id).join()
r = await call(`${C}/posts`, { token: a })
check('the feed: every post, the newest first', r.status === 200 && ids(r) === [p3.id, p2.id, p1.id].join(), ids(r))
check('filter: topic', ids(await call(`${C}/posts?topic=coop`, { token: a })) === [p3.id, p1.id].join() && ids(await call(`${C}/posts?topic=knowledge`, { token: a })) === p2.id)
check('filter: city', ids(await call(`${C}/posts?city=חיפה`, { token: a })) === [p3.id, p2.id].join() && ids(await call(`${C}/posts?city=אילת`, { token: a })) === '')
check('filter: cities, split by commas', ids(await call(`${C}/posts?cities=תל אביב,חיפה`, { token: a })) === [p3.id, p2.id, p1.id].join() && ids(await call(`${C}/posts?cities=תל אביב, אילת`, { token: a })) === p1.id)
check('filter: mine=1 gives a broker their own posts only', ids(await call(`${C}/posts?mine=1`, { token: a })) === p1.id && ids(await call(`${C}/posts?mine=1`, { token: b })) === p2.id)
check('filters work together (topic and city)', ids(await call(`${C}/posts?topic=coop&city=חיפה`, { token: a })) === p3.id)
r = await call(`${C}/posts?limit=2`, { token: a })
const page2 = await call(`${C}/posts?limit=2&cursor=${r.data?.next_cursor}`, { token: a })
check('limit and cursor: two posts, then the rest, with no post twice and none missing', ids(r) === [p3.id, p2.id].join() && !!r.data.next_cursor && ids(page2) === p1.id && page2.data.next_cursor === null, `${ids(r)} | ${ids(page2)}`)
check('a limit or a cursor that makes no sense is refused (400)', (await call(`${C}/posts?limit=0`, { token: a })).status === 400 && (await call(`${C}/posts?limit=abc`, { token: a })).status === 400 && (await call(`${C}/posts?cursor=x`, { token: a })).status === 400)
r = await call(`${C}/posts?mine=1`, { token: c })
const asB = (await call(`${C}/posts?topic=coop&city=חיפה`, { token: b })).data.posts[0]
check('a price and a picture their writer chose to hide go to the writer only', r.data.posts[0].price === 1000000 && r.data.posts[0].image_url === '/img/carmel.jpg' && asB.price === null && asB.image_url === '' && asB.show_price === false && asB.is_mine === false, JSON.stringify(asB))

// what is refused
const bad = async (body, token = a) => (await post(`${C}/posts`, token, body)).status
check('a post with no title and no body is refused (400)', (await bad({ topic: 'posts' })) === 400 && (await bad({ topic: 'posts', title: '   ', body: ' ' })) === 400)
check('a post with no topic, or with a topic that is not a plain word, is refused (400)', (await bad({ body: 'שלום' })) === 400 && (await bad({ topic: 'DROP TABLE', body: 'שלום' })) === 400 && (await bad({ topic: 5, body: 'שלום' })) === 400)
check('types: a body, a price, tags or a switch of the wrong kind are refused (400)', (await bad({ topic: 'posts', body: 123 })) === 400 && (await bad({ topic: 'posts', body: 'x', price: '100' })) === 400 && (await bad({ topic: 'posts', body: 'x', tags: 'מעלית' })) === 400 && (await bad({ topic: 'posts', body: 'x', tags: [1, 2] })) === 400 && (await bad({ topic: 'posts', body: 'x', full_coop: 'yes' })) === 400 && (await bad({ topic: 'posts', body: 'x', rooms: -1 })) === 400)
check('lengths: a title over 140, a body over 4000, a tag over 40 or more than 20 tags are refused (400)', (await bad({ topic: 'posts', title: 'א'.repeat(141) })) === 400 && (await bad({ topic: 'posts', body: 'א'.repeat(4001) })) === 400 && (await bad({ topic: 'posts', body: 'x', tags: ['א'.repeat(41)] })) === 400 && (await bad({ topic: 'posts', body: 'x', tags: Array.from({ length: 21 }, (_, i) => `t${i}`) })) === 400)
r = await post(`${C}/posts`, a, { topic: 'posts', body: 'x', seller_name: 'יוסי המוכר', seller_phone: '054-7771234', building_no: '17', member_id: B.member.id })
check('a field that is not on the list (seller_name, seller_phone, building_no, member_id) is refused (400), by name', r.status === 400 && ['seller_name', 'seller_phone', 'building_no', 'member_id'].every((f) => r.data.fields?.[f]), r.text)
check('a request that is not an object is refused (400)', (await bad([1, 2])) === 400 && (await bad('שלום')) === 400)

// a property of the CRM
check("a post with another broker's property is refused (403)", (await bad({ topic: 'coop', title: 'לא שלי', property_id: propA.id }, b)) === 403)
check('a post with a property that does not exist is "not found" (404), a broken id is refused (400)', (await bad({ topic: 'coop', title: 'אין', property_id: 'abcd2345' })) === 404 && (await bad({ topic: 'coop', title: 'אין', property_id: 'x' })) === 400 && (await bad({ topic: 'coop', title: 'אין', property_id: 17 })) === 400)

// ---------------------------------------------------------------- 3. the address of a picture
const img = async (image_url) => (await post(`${C}/posts`, a, { topic: 'posts', body: 'תמונה', image_url })).status
check('image_url: javascript: is refused (400)', (await img('javascript:alert(1)')) === 400 && (await img('JavaScript:alert(1)')) === 400 && (await img(' javascript:alert(1)')) === 400)
check('image_url: data: is refused (400)', (await img('data:image/png;base64,iVBORw0KGgo=')) === 400 && (await img('data:text/html,<script>alert(1)</script>')) === 400)
check('image_url: http://, //another-site, a backslash, a space and a quote are refused (400)', (await img('http://cdn.example.com/a.jpg')) === 400 && (await img('//evil.example/a.jpg')) === 400 && (await img('/\\evil.example/a.jpg')) === 400 && (await img('https://a.example/a b.jpg')) === 400 && (await img('https://a.example/a".jpg')) === 400 && (await img('img/a.jpg')) === 400)
check('image_url: over 500 characters, or not a text, is refused (400)', (await img(`https://cdn.example.com/${'a'.repeat(490)}.jpg`)) === 400 && (await img(12)) === 400 && (await img(['https://a.example/a.jpg'])) === 400)
check('image_url: nothing of the refused posts was kept', ids(await call(`${C}/posts?mine=1`, { token: a })) === p1.id)
r = await patch(`${C}/posts/${p1.id}`, a, { image_url: '/img/a.jpg' })
const r2 = await patch(`${C}/posts/${p1.id}`, a, { image_url: 'javascript:alert(1)' })
const r3 = await patch(`${C}/posts/${p1.id}`, a, { image_url: 'data:image/png;base64,AAAA' })
check('image_url: a path of the site (/...) is taken; javascript: and data: are refused on an edit too, and change nothing', r.status === 200 && r.data.post.image_url === '/img/a.jpg' && r2.status === 400 && r3.status === 400 && (await call(`${C}/posts?mine=1`, { token: a })).data.posts[0].image_url === '/img/a.jpg')

// ---------------------------------------------------------------- 2b. posts: edit, lift, delete
r = await patch(`${C}/posts/${p1.id}`, a, { title: 'דירת 4 חדרים משופצת בנוה צדק', price: 3400000 })
check('the writer edits their post: only what was sent changes', r.status === 200 && r.data.post.title === 'דירת 4 חדרים משופצת בנוה צדק' && r.data.post.price === 3400000 && r.data.post.body === p1Body.body && r.data.post.city === 'תל אביב' && r.data.post.updated_at >= p1.updated_at, r.text)
r = await patch(`${C}/posts/${p1.id}`, b, { title: 'נפרץ' })
check('another broker cannot edit it (403), and nothing changes', r.status === 403 && (await call(`${C}/posts?mine=1`, { token: a })).data.posts[0].title === 'דירת 4 חדרים משופצת בנוה צדק')
check("an edit cannot tie the post to another broker's property (403)", (await patch(`${C}/posts/${p1.id}`, a, { property_id: propB.id })).status === 403 && (await call(`${C}/posts?mine=1`, { token: a })).data.posts[0].property_id === propA.id)
check('an edit with a wrong field is refused (400); a post that does not exist is "not found" (404)', (await patch(`${C}/posts/${p1.id}`, a, { title: 7 })).status === 400 && (await patch(`${C}/posts/${p1.id}`, a, { title: '', body: '' })).status === 400 && (await patch(`${C}/posts/${ID0}`, a, { title: 'x' })).status === 404 && (await patch(`${C}/posts/nope`, a, { title: 'x' })).status === 404)
r = await patch(`${C}/posts/${p1.id}`, a, { street: 'הרצל 17' })
check('privacy: the building number is taken off on an edit too', r.status === 200 && r.data.post.street === 'הרצל', r.data?.post?.street)

// the lift, once in 24 hours
const DAYMS = 24 * 3600_000
r = await post(`${C}/posts/${p1.id}/bump`, a)
check('a lift right after publishing is too soon (429), with next_bump_at 24 hours after the publication', r.status === 429 && r.data.next_bump_at === p1.created_at + DAYMS, r.text)
check('another broker cannot lift it (403)', (await post(`${C}/posts/${p1.id}/bump`, b)).status === 403)
await post('/api/test/community-age', undefined, { post_id: p1.id, hours: 23 })
check('23 hours later it is still too soon (429)', (await post(`${C}/posts/${p1.id}/bump`, a)).status === 429)
await post('/api/test/community-age', undefined, { post_id: p1.id, hours: 2 })
r = await post(`${C}/posts/${p1.id}/bump`, a)
const lifted = r.data?.post
check('25 hours later the lift goes through: bumped_at is now, and next_bump_at is 24 hours on', r.status === 200 && Math.abs(lifted.bumped_at - Date.now()) < 60_000 && r.data.next_bump_at === lifted.bumped_at + DAYMS, r.text)
check('the lift is written in the history as { at, status: "בוצעה" }, and the price did not move', lifted?.bump_history.length === 1 && lifted.bump_history[0].at === lifted.bumped_at && lifted.bump_history[0].status === 'בוצעה' && keys(lifted.bump_history[0]) === 'at,status' && lifted.price === 3400000)
check('the lifted post is at the top of the feed, though it is the oldest', ids(await call(`${C}/posts`, { token: b })) === [p1.id, p3.id, p2.id].join())
r = await post(`${C}/posts/${p1.id}/bump`, a)
check('a second lift at once is too soon (429), with next_bump_at 24 hours after the lift', r.status === 429 && r.data.next_bump_at === lifted.bumped_at + DAYMS)
await post('/api/test/community-age', undefined, { post_id: p1.id, hours: 25 })
check('a lift with a price that is not a number, or with an unknown field, is refused (400)', (await post(`${C}/posts/${p1.id}/bump`, a, { price: 'זול' })).status === 400 && (await post(`${C}/posts/${p1.id}/bump`, a, { title: 'x' })).status === 400 && (await post(`${C}/posts/${p1.id}/bump`, a, { status: 'אחר' })).status === 400)
r = await post(`${C}/posts/${p1.id}/bump`, a, { price: 3290000, status: 'בוצעה, עם עדכון מחיר' })
check('a lift with a new price: the price changes and the history says "בוצעה, עם עדכון מחיר"', r.status === 200 && r.data.post.price === 3290000 && r.data.post.bump_history.length === 2 && r.data.post.bump_history[1].status === 'בוצעה, עם עדכון מחיר' && r.data.post.bump_history[0].status === 'בוצעה', r.text)
const seenByB = (await call(`${C}/posts`, { token: b })).data.posts.find((p) => p.id === p1.id)
check('the history of the lifts goes to the writer only', !('bump_history' in seenByB) && !('next_bump_at' in seenByB) && seenByB.price === 3290000)

// ---------------------------------------------------------------- 4. likes and comments
r = await post(`${C}/posts/${p1.id}/like`, b)
const likeA = await post(`${C}/posts/${p1.id}/like`, a)
check('a like: liked, and the count goes up, one for each broker', r.status === 200 && r.data.liked === true && r.data.likes_count === 1 && likeA.data.liked === true && likeA.data.likes_count === 2)
r = await post(`${C}/posts/${p1.id}/like`, b)
check('the same broker again: the like is taken back', r.status === 200 && r.data.liked === false && r.data.likes_count === 1)
const feedA = (await call(`${C}/posts`, { token: a })).data.posts.find((p) => p.id === p1.id)
const feedB = (await call(`${C}/posts`, { token: b })).data.posts.find((p) => p.id === p1.id)
check('the feed says who liked: liked_by_me is each broker\'s own', feedA.likes_count === 1 && feedA.liked_by_me === true && feedB.likes_count === 1 && feedB.liked_by_me === false)
check('a like of a post that does not exist is "not found" (404)', (await post(`${C}/posts/${ID0}/like`, a)).status === 404)

r = await post(`${C}/posts/${p1.id}/comments`, b, { body: 'יש לי קונה מתאים.\nאפשר לדבר?' })
const cm1 = r.data?.comment
await sleep(5)
const cm2 = (await post(`${C}/posts/${p1.id}/comments`, c, { body: 'נראה מצוין' })).data?.comment
check('a comment is added (201), with the safe four of its writer', r.status === 201 && /^[a-f0-9]{16}$/.test(cm1?.id) && cm1.body === 'יש לי קונה מתאים.\nאפשר לדבר?' && keys(cm1.author) === SAFE && cm1.author.display_name === 'מיכל אור' && cm1.is_mine === true, r.text)
r = await call(`${C}/posts/${p1.id}/comments`, { token: a })
check('the comments of a post, the oldest first', r.status === 200 && r.data.comments.map((x) => x.id).join() === [cm1.id, cm2.id].join() && r.data.comments.every((x) => keys(x.author) === SAFE && x.is_mine === false))
check('the feed counts the comments', (await call(`${C}/posts`, { token: a })).data.posts.find((p) => p.id === p1.id).comments_count === 2)
const badC = async (body) => (await post(`${C}/posts/${p1.id}/comments`, a, body)).status
check('an empty comment, one over 1000 characters, or one that is not a text is refused (400)', (await badC({ body: '  ' })) === 400 && (await badC({})) === 400 && (await badC({ body: 'א'.repeat(1001) })) === 400 && (await badC({ body: 5 })) === 400 && (await badC({ body: ['x'] })) === 400)
check('only the writer of a comment deletes it: the writer of the post and another broker cannot (403)', (await del(`${C}/comments/${cm1.id}`, a)).status === 403 && (await del(`${C}/comments/${cm1.id}`, c)).status === 403)
r = await del(`${C}/comments/${cm1.id}`, b)
const left = (await call(`${C}/posts/${p1.id}/comments`, { token: a })).data.comments
check('the writer deletes their comment: it is gone from the list and from the count', r.status === 200 && left.length === 1 && left[0].id === cm2.id && (await call(`${C}/posts`, { token: a })).data.posts.find((p) => p.id === p1.id).comments_count === 1)
check('deleting a comment twice, or one that never was, is "not found" (404)', (await del(`${C}/comments/${cm1.id}`, b)).status === 404 && (await del(`${C}/comments/${ID0}`, b)).status === 404)
r = await del(`${C}/comments/${cm2.id}`, staff)
check('staff delete a comment', r.status === 200 && (await call(`${C}/posts/${p1.id}/comments`, { token: a })).data.comments.length === 0)

// deleting a post
const cm3 = (await post(`${C}/posts/${p3.id}/comments`, a, { body: 'תגובה על פוסט שיימחק' })).data?.comment
await post(`${C}/posts/${p3.id}/like`, a)
check('another broker cannot delete a post (403), and it stays', (await del(`${C}/posts/${p3.id}`, a)).status === 403 && (await del(`${C}/posts/${p1.id}`, b)).status === 403 && ids(await call(`${C}/posts`, { token: a })).split(',').length === 3)
r = await del(`${C}/posts/${p3.id}`, c)
check('the writer deletes their post: it is gone from the feed, from every filter and from "mine"', r.status === 200 && ids(await call(`${C}/posts`, { token: a })) === [p1.id, p2.id].join() && ids(await call(`${C}/posts?city=חיפה`, { token: a })) === p2.id && ids(await call(`${C}/posts?mine=1`, { token: c })) === '')
const gone = [
  (await patch(`${C}/posts/${p3.id}`, c, { title: 'חוזר' })).status,
  (await post(`${C}/posts/${p3.id}/bump`, c)).status,
  (await del(`${C}/posts/${p3.id}`, c)).status,
  (await post(`${C}/posts/${p3.id}/like`, a)).status,
  (await call(`${C}/posts/${p3.id}/comments`, { token: a })).status,
  (await post(`${C}/posts/${p3.id}/comments`, a, { body: 'עוד' })).status,
]
check('a deleted post is "not found" (404): edit, lift, delete, like, reading comments and writing one', gone.every((s) => s === 404), gone.join())
check('...and to staff too, and its comment is not given out by any way', (await del(`${C}/posts/${p3.id}`, staff)).status === 404 && !(await call(`${C}/posts`, { token: a })).text.includes('תגובה על פוסט שיימחק') && !!cm3?.id)
r = await del(`${C}/posts/${p2.id}`, staff)
check('staff delete a post of a broker', r.status === 200 && ids(await call(`${C}/posts`, { token: b })) === p1.id)

// ---------------------------------------------------------------- 5. chats: two brokers, and nobody else
r = await post(`${C}/chats`, a, { peer_member_id: B.member.id })
const chat = r.data?.chat
check('a chat is opened (201) with the safe four of the other side', r.status === 201 && r.data.created === true && /^[a-f0-9]{16}$/.test(chat?.id) && keys(chat.peer) === SAFE && chat.peer.id === B.member.id && chat.last_message_at === null, r.text)
r = await post(`${C}/chats`, a, { peer_member_id: B.member.id })
const fromB = await post(`${C}/chats`, b, { peer_member_id: A.member.id })
check('opening it again, from either side, gives the same chat and makes no second one', r.status === 200 && r.data.created === false && r.data.chat.id === chat.id && fromB.status === 200 && fromB.data.chat.id === chat.id && fromB.data.chat.peer.id === A.member.id && (await call(`${C}/chats`, { token: a })).data.chats.length === 1)
r = await post(`${C}/chats`, a, { peer_member_id: A.member.id })
check('a chat with yourself is refused (400)', r.status === 400, r.text)
check('a chat with a broker who does not exist is "not found" (404)', (await post(`${C}/chats`, a, { peer_member_id: ID0 })).status === 404)
check('a chat with a broker whose request still waits is "not found" (404)', (await post(`${C}/chats`, a, { peer_member_id: waitingId })).status === 404)
check('a peer that is not an id is refused (400)', (await post(`${C}/chats`, a, {})).status === 400 && (await post(`${C}/chats`, a, { peer_member_id: 12 })).status === 400 && (await post(`${C}/chats`, a, { peer_member_id: 'dana@test.local' })).status === 400)

r = await post(`${C}/chats/${chat.id}/messages`, a, { body: 'היי מיכל, יש לי קונה לדירה בכרמל' })
const m1 = r.data?.message
await sleep(5)
const m2 = (await post(`${C}/chats/${chat.id}/messages`, a, { body: 'מתי נוח לדבר?' })).data?.message
check('a message is sent (201)', r.status === 201 && /^[a-f0-9]{16}$/.test(m1?.id) && m1.sender_id === A.member.id && m1.is_mine === true && m1.read_at === null && !!m2?.id, r.text)
r = await call(`${C}/chats`, { token: b })
const bChat = r.data?.chats?.[0]
check("the other side's list: who wrote, a peek at the last message, and 2 not read yet", r.data.chats.length === 1 && bChat.id === chat.id && keys(bChat.peer) === SAFE && bChat.peer.display_name === 'דנה כהן' && bChat.unread_count === 2 && bChat.last_message.body === 'מתי נוח לדבר?' && bChat.last_message.is_mine === false && bChat.last_message_at === m2.created_at, JSON.stringify(bChat))
r = await call(`${C}/chats`, { token: a })
check('the sender has nothing unread, and last_message_at moved', r.data.chats[0].unread_count === 0 && r.data.chats[0].last_message.is_mine === true && r.data.chats[0].last_message_at === m2.created_at)

// a third broker
r = await call(`${C}/chats/${chat.id}/messages`, { token: c })
check('a third broker cannot read the chat (403), and gets nothing of it', r.status === 403 && !r.text.includes('קונה') && !r.text.includes('מתי נוח'), r.text)
r = await post(`${C}/chats/${chat.id}/messages`, c, { body: 'אני גם כאן' })
check('a third broker cannot write in the chat (403)', r.status === 403)
r = await call(`${C}/chats`, { token: c })
check("a third broker's list of chats is empty", r.status === 200 && r.data.chats.length === 0)
check('staff who are not a broker have no way into a chat (403)', (await call(`${C}/chats/${chat.id}/messages`, { token: staff })).status === 403 && (await call(`${C}/chats`, { token: staff })).status === 403)
check('a chat that does not exist is "not found" (404)', (await call(`${C}/chats/${ID0}/messages`, { token: a })).status === 404 && (await post(`${C}/chats/${ID0}/messages`, a, { body: 'x' })).status === 404)
r = await call(`${C}/chats/${chat.id}/messages`, { token: a })
check("the third broker's tries left no message, and marked nothing as read", r.data.messages.length === 2 && r.data.messages.every((m) => m.read_at === null))
check('reading your own messages does not mark them as read', (await call(`${C}/chats`, { token: b })).data.chats[0].unread_count === 2)

// reading marks as read
r = await call(`${C}/chats/${chat.id}/messages`, { token: b })
check('the other side reads: both messages, the oldest first', r.status === 200 && r.data.messages.map((m) => m.id).join() === [m1.id, m2.id].join() && r.data.messages.every((m) => m.is_mine === false && m.sender_id === A.member.id))
r = await call(`${C}/chats/${chat.id}/messages`, { token: a })
check('...and they are marked as read, with the time', r.data.messages.every((m) => Math.abs(m.read_at - Date.now()) < 60_000) && (await call(`${C}/chats`, { token: b })).data.chats[0].unread_count === 0)
await post(`${C}/chats/${chat.id}/messages`, b, { body: 'מחר בבוקר' })
const aSees = (await call(`${C}/chats`, { token: a })).data.chats[0]
check('an answer: one unread on the first side, and the messages before it stay read', aSees.unread_count === 1 && aSees.last_message.body === 'מחר בבוקר' && (await call(`${C}/chats`, { token: b })).data.chats[0].unread_count === 0)
const badM = async (body) => (await post(`${C}/chats/${chat.id}/messages`, a, body)).status
check('an empty message, one over 2000 characters, or one that is not a text is refused (400)', (await badM({ body: '' })) === 400 && (await badM({})) === 400 && (await badM({ body: 'א'.repeat(2001) })) === 400 && (await badM({ body: { text: 'x' } })) === 400)

// ---------------------------------------------------------------- 6. the profile, the list of brokers, and no leak
r = await call(`${C}/profile`, { token: a })
check('the profile starts from the sign-up: the name and the cities, no tagline', r.status === 200 && r.data.profile.display_name === 'דנה כהן' && r.data.profile.tagline === '' && r.data.profile.cities.join() === 'תל אביב,רמת גן' && r.data.profile.id === A.member.id, r.text)
r = await patch(`${C}/profile`, a, { display_name: 'דנה כהן נכסים', tagline: 'מומחית לנוה צדק', cities: ['תל אביב', 'חולון', 'תל אביב'] })
check('the profile is updated: the name shown, the tagline and the cities', r.status === 200 && r.data.profile.display_name === 'דנה כהן נכסים' && r.data.profile.tagline === 'מומחית לנוה צדק' && r.data.profile.cities.join() === 'תל אביב,חולון' && r.data.profile.updated_at > 0, r.text)
r = await patch(`${C}/profile`, a, { tagline: 'שיתופי פעולה בתל אביב' })
check('an update of the tagline alone keeps the name and the cities', r.status === 200 && r.data.profile.tagline === 'שיתופי פעולה בתל אביב' && r.data.profile.display_name === 'דנה כהן נכסים' && r.data.profile.cities.length === 2 && (await call(`${C}/profile`, { token: a })).data.profile.tagline === 'שיתופי פעולה בתל אביב')
const badP = async (body) => (await patch(`${C}/profile`, a, body)).status
check('the profile: a tagline over 40, a name over 40 or under 2, and wrong kinds are refused (400)', (await badP({ tagline: 'א'.repeat(41) })) === 400 && (await badP({ display_name: 'א'.repeat(41) })) === 400 && (await badP({ display_name: 'א' })) === 400 && (await badP({ tagline: 5 })) === 400 && (await badP({ display_name: ['דנה'] })) === 400)
check('the profile: cities that are not a list, an empty list, over 30 cities or a city over 40 are refused (400)', (await badP({ cities: 'תל אביב' })) === 400 && (await badP({ cities: [] })) === 400 && (await badP({ cities: Array.from({ length: 31 }, (_, i) => `עיר ${i}`) })) === 400 && (await badP({ cities: ['א'.repeat(41)] })) === 400 && (await badP({ cities: [1] })) === 400)
r = await patch(`${C}/profile`, a, { email: 'x@y.co', phone: '050-0000000', status: 'approved', id: B.member.id })
check('the profile: nothing but the three fields can be changed here (400), and nothing was', r.status === 400 && ['email', 'phone', 'status', 'id'].every((f) => r.data.fields?.[f]) && (await call('/api/me', { token: a })).data.member.email === people.a.email)
check('the refused updates changed nothing', (await call(`${C}/profile`, { token: a })).data.profile.tagline === 'שיתופי פעולה בתל אביב')
const p1Now = (await call(`${C}/posts`, { token: b })).data.posts.find((p) => p.id === p1.id)
check('the new name, tagline and cities show on the posts of their broker', p1Now.author.display_name === 'דנה כהן נכסים' && p1Now.author.tagline === 'שיתופי פעולה בתל אביב' && p1Now.author.cities.join() === 'תל אביב,חולון')
check("...and on the other side's chat", (await call(`${C}/chats`, { token: b })).data.chats[0].peer.display_name === 'דנה כהן נכסים')

r = await call(`${C}/members`, { token: b })
const list = r.data?.members ?? []
check('the list of brokers: the three approved ones, by name, each with the safe four only', r.status === 200 && list.length === 3 && list.every((m) => keys(m) === SAFE) && list.map((m) => m.display_name).join() === 'דנה כהן נכסים,מיכל אור,נועם שחר', JSON.stringify(list))
check('the list of brokers: a request that waits, and staff, are not on it', !list.some((m) => m.id === waitingId) && !r.text.includes('רות') && !r.text.includes('איציק'))
await post(`${C}/posts/${p1.id}/comments`, c, { body: 'תגובה לבדיקת הפרטיות' })

// no leak, in the raw text of every answer of the community
const SECRETS = [
  ...Object.values(people).flatMap((p) => [p.email, p.phone, p.phone.replace(/\D/g, ''), p.license]),
  '@test.local', PRIVATE.seller_name, PRIVATE.seller_phone, PRIVATE.seller_phone.replace(/\D/g, ''), PRIVATE.seller_notes, people.a.office_name,
  'seller', 'building_no', 'apartment_no', 'show_building_no', '"email"', '"phone"', '"license', 'registry_name', 'office_name', '"areas"', '"reason"', 'is_test', 'decided_by',
]
const ANSWERS = [
  ['/posts', b], ['/posts?mine=1', a], ['/posts?topic=coop', c], [`/posts/${p1.id}/comments`, b], ['/members', b], ['/members', a],
  ['/chats', a], ['/chats', b], [`/chats/${chat.id}/messages`, b], ['/profile', a], ['/profile', b],
]
const leaks = []
for (const [path, token] of ANSWERS) {
  const res = await call(C + path, { token })
  if (res.status !== 200) leaks.push(`${path}: ${res.status}`)
  for (const s of SECRETS) if (res.text.includes(s)) leaks.push(`${path}: ${s}`)
}
check(`privacy: no e-mail, phone, licence or detail of an owner in any of ${ANSWERS.length} answers (/posts, /comments, /members, /chats, /profile)`, leaks.length === 0, leaks.join(' | '))
r = await patch(`${C}/posts/${p1.id}`, a, { title: 'אחרי עריכה' })
const made = await post(`${C}/chats/${chat.id}/messages`, a, { body: 'עוד הודעה' })
const leaks2 = [r, made, await post(`${C}/posts/${p1.id}/like`, c), await post(`${C}/chats`, c, { peer_member_id: A.member.id })].flatMap((res) => SECRETS.filter((s) => res.text.includes(s)))
check('privacy: the answers to an edit, a message, a like and a new chat carry none of it either', leaks2.length === 0, leaks2.join(' | '))
const feedText = (await call(`${C}/posts`, { token: b })).text
check('privacy: the post of a property with building 17, flat 9 shows the street name alone', feedText.includes('"street":"הרצל"') && !feedText.includes('הרצל 17'))
check('the public page of the property and the CRM of its broker are as they were', (await call(`/api/public/property/${propA.id}`, { origin: null })).status === 200 && (await call(`/api/crm/properties/${propA.id}`, { token: a })).data.property.seller_name === 'יוסי המוכר')

// ---------------------------------------------------------------- 7. the brake, and the end of a session
await freshRate()
const made20 = []
for (let i = 0; i < 20; i++) made20.push((await post(`${C}/posts`, c, { topic: 'posts', body: `פוסט מספר ${i + 1}` })).status)
r = await post(`${C}/posts`, c, { topic: 'posts', body: 'פוסט מספר 21' })
check('the brake: 20 posts in an hour pass, the 21st is refused (429), and another broker is not held back', made20.every((s) => s === 201) && r.status === 429 && (await post(`${C}/posts`, b, { topic: 'posts', body: 'של מיכל' })).status === 201, `${made20.join()} then ${r.status}`)
await freshRate()
for (let i = 0; i < 60; i++) await post(`${C}/posts/${p1.id}/comments`, c, { body: `תגובה ${i + 1}` })
check('the brake: the 61st comment in an hour is refused (429)', (await post(`${C}/posts/${p1.id}/comments`, c, { body: 'תגובה 61' })).status === 429)
await freshRate()
r = await call(`${C}/posts?limit=500`, { token: a })
check('a limit far above the page size is not an error: all 22 posts of now, and no next page', r.status === 200 && r.data.posts.length === 22 && r.data.next_cursor === null)
const walk = []
for (let cursor = ''; ; ) {
  const page = (await call(`${C}/posts?limit=5${cursor ? `&cursor=${cursor}` : ''}`, { token: a })).data
  walk.push(...page.posts.map((p) => p.id))
  if (!page.next_cursor) break
  cursor = page.next_cursor
}
check('walking the feed five at a time gives every post once, in the same order', walk.join() === r.data.posts.map((p) => p.id).join() && new Set(walk).size === 22)
await post('/api/logout', a)
check('after signing out the community is closed (401)', (await call(`${C}/posts`, { token: a })).status === 401 && (await call(`${C}/chats/${chat.id}/messages`, { token: a })).status === 401)

// apart from the office's leads and from the early sign-up
const leads = (await call('/api/admin/leads', { token: staff })).data.leads
const early = (await call('/api/admin/early-signups', { token: staff })).data.signups
check('apart: nothing of the community was written to the leads or to the early sign-up', leads.length === 0 && early.length === 0)

const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
