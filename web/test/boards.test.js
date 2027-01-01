import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fits, key, scan, starts, years } from '../lib/boards.js'

test('keeps entry-level security jobs in India', () => {
  for (const t of ['SOC Analyst L1', 'Associate Security Analyst', 'Cybersecurity Intern', 'Penetration Tester', 'Security Engineer I']) assert.ok(fits(t, 'Bengaluru'), t)
  for (const t of ['Senior Security Engineer', 'Security Engineer II', 'SOC Analyst L2', 'Security Guard', 'Software Engineer', 'Manager, Cyber Risk', 'SOC Functional Validation Engineer', 'Securities Analyst']) assert.ok(!fits(t, 'Pune, India'), t)
  assert.ok(!fits('SOC Analyst', 'Indianapolis, IN'))
})
test('reads the years asked for', () => {
  assert.equal(years('<p>0-2 years of experience</p>'), 0); assert.equal(years('3+ yrs of experience in a SOC, 1 year of Python experience'), 3)
  assert.equal(years("Three plus years' experience"), 3); assert.equal(years('1 to 3 years of hands-on experience'), 1); assert.equal(years('1 year of free lunches'), null)
  assert.ok(starts('Security Analyst', 1)); assert.ok(starts('Security Intern', null)); assert.ok(!starts('DevSecOps Engineer', null)); assert.ok(!starts('Associate Analyst', 4))
  assert.equal(years('at least 1&nbsp;year'), 1); assert.equal(years('You must be 18 years old'), null); assert.equal(years(undefined), null)
})
test('one key for every link of a job', () => assert.equal(
  key('https://x.wd3.myworkdayjobs.com/en-US/Site/job/Pune/Analyst_R1/apply'), key('https://x.wd3.myworkdayjobs.com/Site/job/Pune/Analyst_R1?source=a')))
test('reads each kind of site, and one that fails does not stop the rest', async t => {
  const answers = {
    'boards-api.greenhouse.io': { jobs: [{ title: 'SOC Analyst', location: { name: 'Bengaluru' }, absolute_url: 'https://g/1', first_published: '2026-12-30T10:00:00Z', content: '&lt;p&gt;0-1 years of experience&lt;/p&gt;' }, { title: 'Security Analyst', location: { name: 'Pune' }, absolute_url: 'https://g/2', content: '5+ years of experience' }] },
    'api.lever.co': [{ text: 'VAPT Analyst', country: 'IN', categories: { location: 'Pune' }, hostedUrl: 'https://l/1', createdAt: 1798600000000, lists: [], descriptionPlain: '0 to 1 years of experience' }],
    'api.ashbyhq.com': { jobs: [{ title: 'Security Intern', location: 'Mumbai', jobUrl: 'https://a/1', isListed: false }] },
    'x.wd3.myworkdayjobs.com': { jobPostings: [{ title: 'Cyber Security Analyst', externalPath: '/job/Chennai/Cyber_R1', locationsText: '2 Locations' }], jobPostingInfo: { location: 'Chennai', startDate: '2026-12-31', jobDescription: '<p>1 year of experience</p>' } },
  }
  t.mock.method(globalThis, 'fetch', async url => { const a = answers[new URL(url).hostname]; return a ? Response.json(a) : new Response('', { status: 404 }) })
  const r = await scan([['greenhouse', 'g'], ['lever', 'l'], ['ashby', 'a'], ['workday', 'x.wd3/Site'], ['smart', 'gone']])
  assert.deepEqual(r.jobs.map(j => [j.title, j.posted]), [['Cyber Security Analyst', '2026-12-31'], ['SOC Analyst', '2026-12-30'], ['VAPT Analyst', '2026-12-30']].sort((a, b) => b[1].localeCompare(a[1])))
  assert.equal(r.sites, 4); assert.deepEqual(r.failed, ['gone (404)'])
})
