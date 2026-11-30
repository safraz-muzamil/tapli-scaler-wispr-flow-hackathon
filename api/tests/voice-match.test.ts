import { describe, expect, it } from 'vitest'
import { matchItems, resolveScreen, words, phoneticKey, type Candidate } from '../../app/src/lib/voiceSearch'

const people: Candidate[] = [
  { id: '1', name: 'Anita Deshmukh', service: 'AC General Service (Split)', phone: '919845671234' },
  { id: '2', name: 'Anita Sharma', service: 'Gas Refill R32', phone: '919811100001' },
  { id: '3', name: 'Priya Nair', service: 'AC Deep Jet Wash', phone: '919901122334' },
  { id: '4', name: 'Rajesh Khanna', service: 'Compressor Replacement', phone: '919811100002' },
  { id: '5', name: 'अनीता वर्मा', service: 'PCB Repair', phone: '919811100003' },
  { id: '6', name: 'அனிதா குமார்', service: 'Gas Refill R22', phone: '919811100004' },
]

describe('words', () => {
  it('drops honorifics in English, Hindi and Tamil', () => {
    expect(words('Anita madam')).toEqual(['anita'])
    expect(words('Priya ji')).toEqual(['priya'])
    expect(words('Raju anna')).toEqual(['raju'])
    expect(words('अनीता मैडम')).toEqual(['अनीता'])
    expect(words('அனிதா அக்கா')).toEqual(['அனிதா'])
  })
})

describe('phoneticKey', () => {
  it('treats usual spelling differences as the same', () => {
    expect(phoneticKey('anita')).toBe(phoneticKey('aneetha'))
    expect(phoneticKey('priya')).toBe(phoneticKey('priyaa'))
    expect(phoneticKey('kumar')).not.toBe(phoneticKey('kumari'))
  })
})

describe('matchItems', () => {
  it('finds one person by the name as heard in Latin letters', () => {
    expect(matchItems(people, 'Priya', 'Priya')).toMatchObject({ status: 'one', matches: [{ id: '3' }] })
    expect(matchItems(people, 'Priyaa madam', 'Priya madam')).toMatchObject({ status: 'one', matches: [{ id: '3' }] })
  })
  it('Hindi and Tamil names: native script matches native script, and the Latin spelling reaches the same person', () => {
    expect(matchItems(people, 'अनीता', '')).toMatchObject({ status: 'one', matches: [{ id: '5' }] })
    expect(matchItems(people, 'अनीता मैडम', '')).toMatchObject({ status: 'one', matches: [{ id: '5' }] })
    expect(matchItems(people, 'அனிதா', '')).toMatchObject({ status: 'one', matches: [{ id: '6' }] })
    // Gemini passes query as heard and query_latin in English letters: the Latin one finds the English-spelled customers
    expect(matchItems(people, 'अनीता', 'Anita Sharma')).toMatchObject({ status: 'one', matches: [{ id: '2' }] }) // the exact full name wins
    // said in Tamil, written Anita: the Tamil-script customer and the two English-spelled ones all fit, so the receptionist asks which
    expect(matchItems(people, 'அனிதா', 'Anita').matches.map((m) => m.id).sort()).toEqual(['1', '2', '6'])
    expect(matchItems(people, 'ராஜேஷ்', 'Rajesh')).toMatchObject({ status: 'one', matches: [{ id: '4' }] })
  })
  it('two with the same first name: many, then the full name picks one', () => {
    const r = matchItems(people, 'Anita', 'Anita')
    expect(r.status).toBe('many')
    expect(r.matches.map((m) => m.id)).toEqual(expect.arrayContaining(['1', '2']))
    expect(matchItems(people, 'Anita Sharma', 'Anita Sharma')).toMatchObject({ status: 'one', matches: [{ id: '2' }] })
  })
  it('finds by service and by phone digits when no name matches', () => {
    expect(matchItems(people, 'PCB repair', 'PCB repair')).toMatchObject({ status: 'one', matches: [{ id: '5' }] })
    expect(matchItems(people, '9901122334', '')).toMatchObject({ status: 'one', matches: [{ id: '3' }] })
  })
  it('no match, or nothing said', () => {
    expect(matchItems(people, 'Suresh', 'Suresh').status).toBe('none')
    expect(matchItems(people, '', '').status).toBe('none')
    expect(matchItems(people, 'madam', 'madam').status).toBe('none')
  })
})

describe('resolveScreen', () => {
  it('maps what was said to a page', () => {
    expect(resolveScreen('orders', 'orders')).toBe('/orders')
    expect(resolveScreen('profit page', 'profit page')).toBe('/profits')
    expect(resolveScreen('पुराने ग्राहक', '')).toBe('/clients')
    expect(resolveScreen('பழைய வாடிக்கையாளர்கள்', '')).toBe('/clients')
    expect(resolveScreen('புதிய', 'new customers')).toBe('/leads')
    expect(resolveScreen('blah', 'blah')).toBeNull()
  })
})
