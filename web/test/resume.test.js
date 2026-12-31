import assert from 'node:assert/strict'
import test from 'node:test'
import { PDFDocument } from 'pdf-lib'
import { resumeParts, resumePdf } from '../lib/resume.js'

const base = {
  name: 'Asha Example', contact: ['Pune, India | asha@example.com'],
  skills: [{ k: 'a', label: 'Tools', text: 'Nmap, Splunk' }, { k: 'b', label: 'Code', text: 'Python' }],
  experience: [{ k: 'intern', title: 'Intern \u2014 Example Ltd', dates: 'Jan 2026 \u2013 May 2026', bullets: [{ k: 'x', text: 'Tested web applications. '.repeat(30) }] }],
  projects: Array.from({ length: 9 }, (_, i) => ({ k: `p${i}`, title: `Project ${i}`, text: 'Built and tested a scanner for common problems. '.repeat(5) })),
  certifications: ['Example certificate'], education: [{ title: 'BCA', dates: '2026', place: 'Example University' }],
}

test('a long resume is made smaller until it fits one page', async () => {
  const doc = await PDFDocument.load(await resumePdf(base, { headline: 'Analyst', summary: 'Short summary.' }))
  assert.equal(doc.getPageCount(), 1)
})

test('an unknown key in the order for a job is ignored', async () => {
  assert.ok((await resumePdf(base, { headline: 'Analyst', summary: 'x', skills: ['b', 'zzz'], projects: [] })).length > 500)
})

test('virtual programs become one short line, in the order of the job', () => {
  const forage = { k: 'forage', title: 'Virtual Programs', dates: '', bullets: [{ k: 'tata', text: 'Tata (Cybersecurity): Practised a lot.' }, { k: 'new', text: 'Acme (Risk): Wrote a report.' }] }
  const [, line] = resumeParts({ ...base, experience: [...base.experience, forage] }, { forage: ['new', 'tata'] }).experience
  assert.deepEqual(line, { bullets: [], label: 'Virtual Experience (Forage)', text: 'Acme, Tata (incident triage)' })
})

test('a very long resume still has one page', async () => {
  const have = Array.from({ length: 150 }, (_, i) => `Confirmed skill number ${i}`)
  const doc = await PDFDocument.load(await resumePdf(base, { headline: 'Analyst', summary: 'Long summary text. '.repeat(60), have }))
  assert.equal(doc.getPageCount(), 1)
})
