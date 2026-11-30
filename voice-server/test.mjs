// Checks the save_lead rules. Run: npm test (no key needed for this file only if GEMINI_API_KEY is set to anything)
process.env.GEMINI_API_KEY ||= 'test'
const { checkLead } = await import('./server.mjs')
const assert = (await import('node:assert')).default
assert.equal(checkLead({ name: 'Ravi', phone: '98450 12345' }).lead.phone, '9845012345')
assert.equal(checkLead({ name: 'Ravi', phone: '+91 98450-12345' }).lead.phone, '9845012345')
assert.ok(checkLead({ name: 'Ravi', phone: '12345' }).error)
assert.ok(checkLead({ name: '', phone: '9845012345' }).error)
assert.equal(checkLead({ name: 'Ravi', phone: '9845012345', amount_rupees: 1500 }).lead.amount_paise, 150000)
console.log('voice-server checks passed')

// the caller confirms the number they called from: no digits needed
assert.equal(checkLead({ name: 'Ravi', use_calling_number: true }, '9845012345').lead.phone, '9845012345')
assert.equal(checkLead({ name: 'Ravi', use_calling_number: true, phone: '9000011111' }, '9845012345').lead.phone, '9000011111')
assert.ok(checkLead({ name: 'Ravi' }, '9845012345').error)
console.log('caller-number tests ok')

// language: the first sentence must be in the app language, and the style rules ride along
const { buildPrompt, greetingTurn, langOf } = await import('./server.mjs')
for (const [code, name] of [['en', 'English'], ['hi', 'Hindi'], ['ta', 'Tamil'], ['ta-IN', 'Tamil'], ['xx', 'English']]) {
  assert.equal(langOf(code).name, name)
  assert.ok(buildPrompt('call', code, '2345').includes(`Your very first sentence must be in ${name}`))
  assert.ok(greetingTurn('call', code).includes(`in ${name}`))
}
assert.ok(buildPrompt('call', 'ta', '2345').includes('neenga'))
assert.ok(buildPrompt('call', 'hi', '2345').includes('"aap"'))
assert.ok(buildPrompt('call', 'en', '2345').includes('ending 2345'))
assert.ok(buildPrompt('call', 'ta', '2345').includes('say that again'))
console.log('language tests ok')

// Ask Tapli: assistant prompt and show_item checks
const { checkShowItem } = await import('./server.mjs')
assert.ok(buildPrompt('assistant', 'ta').includes('ONE short sentence'))
assert.ok(buildPrompt('assistant', 'hi').includes('Your very first sentence must be in Hindi'))
assert.ok(buildPrompt('assistant', 'en').includes('ONLY thing you can change'))
assert.equal(checkShowItem({ kind: 'order', query: ' Anita  madam ', query_latin: 'Anita madam' }).args.query, 'Anita madam')
assert.ok(checkShowItem({ kind: 'delete_everything', query: 'x' }).error)
assert.ok(checkShowItem({ kind: 'order' }).error)
console.log('assistant tests ok')

// maintenance call
const { checkBooking, checkCustomer } = await import('./server.mjs')
assert.ok(buildPrompt('maintenance', 'ta', '', { name: 'Ravi', service: 'AC General Service', months: 6, day: '2030-01-05' }).includes('2030-01-05'))
assert.ok(buildPrompt('maintenance', 'hi', '', { name: 'Ravi' }).includes('Your very first sentence must be in Hindi'))
assert.equal(checkCustomer({ name: 'A\nB', months: 99 }).months, 24)
assert.ok(checkBooking({ day: '2020-01-01' }).error)
assert.ok(checkBooking({ day: 'tomorrow' }).error)
assert.equal(checkBooking({ day: '2999-01-01' }).args.day, '2999-01-01')
console.log('maintenance tests ok')
