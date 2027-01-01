// "Search now": reads the public job lists of company career sites and keeps entry-level security jobs in India.
// Only lists that companies publish for everybody are read. Claude still opens each job before it joins the board.
const list = s => s.trim().split(/\s+/)
// tenant.server/site of career sites that run on Workday, mostly large international companies
const WORKDAY = list(`nttlimited.wd3/ntt_careers pwc.wd3/Global_Experienced_Careers shell.wd3/ShellCareers ffive.wd5/f5jobs
  freseniusmedicalcare.wd3/fme guidehouse.wd1/External owensminor.wd1/OMCareers worldwide.wd1/external dowjones.wd1/News_Corp_Careers
  reliaquest.wd5/ReliaQuest_Careers accenture.wd103/AccentureCareers cisco.wd5/Cisco_Careers crowdstrike.wd5/crowdstrikecareers
  mastercard.wd1/CorporateCareers hpe.wd5/Jobsathpe hp.wd5/ExternalCareerSite intel.wd1/External
  nvidia.wd5/NVIDIAExternalCareerSite salesforce.wd12/External_Career_Site adobe.wd5/external_experienced broadcom.wd1/External_Career
  target.wd5/targetcareers philips.wd3/jobs-and-careers novartis.wd3/Novartis_Careers
  astrazeneca.wd3/Careers sanofi.wd3/SanofiCareers pfizer.wd1/PfizerCareers iqvia.wd1/IQVIA medtronic.wd1/MedtronicCareers
  db.wd3/DBWebsite statestreet.wd1/Global ntrs.wd1/northerntrust wf.wd1/WellsFargoJobs citi.wd5/2 spgi.wd5/SPGI_Careers
  relx.wd3/relx thales.wd3/Careers ag.wd3/Airbus boeing.wd1/EXTERNAL_CAREERS motorolasolutions.wd5/Careers kyndryl.wd5/KyndrylProfessionalCareers
  dxctechnology.wd1/DXCJobs maersk.wd3/Maersk_Careers micron.wd1/External equinix.wd1/External autodesk.wd1/Ext`)
// Start-ups and mid-size companies, on the job list services they use
const GREENHOUSE = list(`cloudsek groww hackerrank inmobi glance commvault purestorage razorpaysoftwareprivatelimited sumologic twilio zscaler
  gitlab cloudflare databricks datadog mongodb okta rubrik stripe coinbase netskope tanium newrelic elastic druva`)
const LEVER = list('uvcyber bolster sophos saviynt jobgether cred meesho paytm zeta mindtickle hevodata jumpcloud fampay 100ms epifi binance')
const ASHBY = list('atlan bolna composio ema lyzr plotlineso sarvam SigNoz snowflake')
const SMART = list('Eurofins Visa BoschGroup ServiceNow Experian Freshworks WesternDigital NielsenIQ')
const WORKABLE = ['proarch-3']

const ROLE = /\b(cyber\w*|security|infosec|soc|vapt|pen(etration)?[ -]?test\w*|threat|incident response|grc|forensics?|malware|vulnerability|red team|blue team|appsec|devsecops|siem|dlp|iam)\b/i
const SENIOR = /\b(senior|sr|lead|leader|principal|staff|manager|mgr|head|director|architect|president|vp|avp|chief|ciso|expert|specialist ii+|i{2,3}|iv|[2-9]|l[2-9])\b/i
const OTHER = /\b(guard|physical|data cent(?:er|re) security|officer|social security|food|securities|sales|account executive|marketing|recruiter|counsel|validation|verification|silicon|rtl|soc design)\b/i
const INDIA = /\b(india|bengaluru|bangalore|mumbai|navi mumbai|pune|hyderabad|chennai|delhi|noida|gurgaon|gurugram|kolkata|kochi|coimbatore|ahmedabad|jaipur|trivandrum|thiruvananthapuram|indore|mysuru|mysore|mangalore|nagpur|chandigarh|mohali)\b/i
export const fits = (title, place) => ROLE.test(title) && !SENIOR.test(title) && !OTHER.test(title) && INDIA.test(place)

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
/** The years of experience that the text asks for, or null when it names none. With several demands, the highest one counts. */
export const years = html => {
  const t = String(html ?? '').replace(/&nbsp;|&#160;/g, ' ').replace(/&lt;[^&]*&gt;|<[^>]*>/g, ' ').replace(/\s+/g, ' ')
    .replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/gi, w => String(WORDS.indexOf(w.toLowerCase())))
  const all = [...t.matchAll(/(\d{1,2})\s*\)?\s*(?:\+|plus)?\s*(?:(?:-|–|—|to)\s*\d{1,2}\s*\+?)?\s*(?:years?|yrs?)\b/gi)]
    .filter(m => /experience|minimum|at least|hands-on|track record|background/i.test(t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 90)) && !/^.{0,4}(?:old|of age)/i.test(t.slice(m.index + m[0].length)))
    .map(m => +m[1]).filter(n => n < 16)
  return all.length ? Math.max(...all) : null
}
const STARTER = /\b(associate|junior|jr|intern(ship)?|trainee|fresher|graduate|apprentice|entry|soc analyst|l1|i|1)\b/i
/** At most one year asked. When the text names no years, the title has to say that it is a first job. */
export const starts = (title, asked) => asked === null ? STARTER.test(title) : asked <= 1
/** The same job has one key, whichever of its links is used. */
export const key = url => { try { const u = new URL(url), p = u.pathname.split('/').filter(Boolean).filter(x => !/^apply$/i.test(x)); return `${u.hostname.replace(/^(www|job-boards|boards)\./, '')}/${(p.at(-1) ?? '').toLowerCase()}` } catch { return url } }

const date = v => { const d = new Date(v ?? NaN); return Number.isNaN(+d) ? '' : d.toISOString().slice(0, 10) }
async function json(url, body) {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(12_000), headers: { accept: 'application/json', 'user-agent': 'job-desk/1.0', ...(body && { 'content-type': 'application/json' }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }) })
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}
const q = encodeURIComponent

// Each reader answers with { n: openings seen, jobs: the ones whose title and place fit }.
const readers = {
  async workday(at) {
    const [host, site] = at.split('/'), tenant = host.split('.')[0], root = `https://${host}.myworkdayjobs.com`, api = `${root}/wday/cxs/${tenant}/${site}`, seen = new Map()
    for (const searchText of ['cyber security India', 'information security analyst India'])
      for (const j of (await json(`${api}/jobs`, { appliedFacets: {}, limit: 20, offset: 0, searchText })).jobPostings ?? []) if (j.externalPath) seen.set(j.externalPath, j)
    const jobs = []
    for (const [path, j] of seen) {
      // "2 Locations" hides the places, so the address of the page is looked at too.
      const where = `${j.locationsText ?? ''} ${path.replace(/[-_/]/g, ' ')}`
      if (!fits(j.title ?? '', where) || jobs.length > 5) continue
      const more = (await json(`${api}${path}`).catch(() => null))?.jobPostingInfo
      jobs.push({ title: j.title, company: tenant, place: more?.location ?? j.locationsText ?? 'India', url: `${root}/${site}${path}`, posted: date(more?.startDate), text: more?.jobDescription })
    }
    return { n: seen.size, jobs }
  },
  async greenhouse(b) {
    const all = (await json(`https://boards-api.greenhouse.io/v1/boards/${q(b)}/jobs?content=true`)).jobs ?? []
    return { n: all.length, jobs: all.filter(j => fits(j.title, j.location?.name ?? '')).map(j => ({ title: j.title, company: j.company_name ?? b, place: j.location?.name, url: j.absolute_url, posted: date(j.first_published), text: j.content })) }
  },
  async lever(b) {
    const all = await json(`https://api.lever.co/v0/postings/${q(b)}?mode=json`), place = j => [j.categories?.location, ...(j.categories?.allLocations ?? []), j.country === 'IN' ? 'India' : ''].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', ')
    return { n: all.length, jobs: all.filter(j => fits(j.text, place(j))).map(j => ({ title: j.text, company: b, place: place(j), url: j.hostedUrl, posted: date(j.createdAt), text: [j.descriptionPlain, ...(j.lists ?? []).map(l => l.content), j.additionalPlain].join(' ') })) }
  },
  async ashby(b) {
    const all = ((await json(`https://api.ashbyhq.com/posting-api/job-board/${q(b)}`)).jobs ?? []).filter(j => j.isListed !== false), place = j => [j.location, ...(j.secondaryLocations ?? []).map(l => l.location)].filter(Boolean).join(', ')
    return { n: all.length, jobs: all.filter(j => fits(j.title, place(j))).map(j => ({ title: j.title, company: b, place: place(j), url: j.jobUrl, posted: date(j.publishedAt), text: j.descriptionPlain })) }
  },
  async smart(b) {
    const api = `https://api.smartrecruiters.com/v1/companies/${q(b)}/postings`, all = (await json(`${api}?country=in&q=security&limit=100`)).content ?? [], jobs = []
    for (const j of all.filter(j => fits(j.name, 'India')).slice(0, 5)) {
      const ad = (await json(`${api}/${j.id}`).catch(() => null))?.jobAd?.sections
      jobs.push({ title: j.name, company: j.company?.name ?? b, place: j.location?.city ?? 'India', url: `https://jobs.smartrecruiters.com/${b}/${j.id}`, posted: date(j.releasedDate), text: Object.values(ad ?? {}).map(s => s?.text).join(' ') })
    }
    return { n: all.length, jobs }
  },
  async workable(b) {
    const d = await json(`https://apply.workable.com/api/v1/widget/accounts/${q(b)}?details=true`), all = d.jobs ?? [], place = j => [j.city, j.country].filter(Boolean).join(', ')
    return { n: all.length, jobs: all.filter(j => fits(j.title, place(j))).map(j => ({ title: j.title, company: d.name ?? b, place: place(j), url: j.url, posted: date(j.published_on), text: j.description })) }
  },
  async amazon() {
    const all = (await json('https://www.amazon.jobs/en/search.json?base_query=security&normalized_country_code%5B%5D=IND&result_limit=100&sort=recent')).jobs ?? []
    return { n: all.length, jobs: all.filter(j => fits(j.title, 'India')).map(j => ({ title: j.title, company: 'Amazon', place: j.city ?? 'India', url: `https://www.amazon.jobs${j.job_path}`, posted: date(j.posted_date), text: `${j.basic_qualifications ?? ''} ${j.description ?? ''}` })) }
  },
}
export const SITES = [...WORKDAY.map(b => ['workday', b]), ...GREENHOUSE.map(b => ['greenhouse', b]), ...LEVER.map(b => ['lever', b]), ...ASHBY.map(b => ['ashby', b]), ...SMART.map(b => ['smart', b]), ...WORKABLE.map(b => ['workable', b]), ['amazon', 'amazon']]

/** Reads every site, 16 at a time. A site that fails or is slow never stops the rest. */
export async function scan(sites = SITES) {
  const line = [...sites], out = { sites: 0, seen: 0, failed: [], jobs: [] }
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let s; (s = line.shift());) try {
      const { n, jobs } = await readers[s[0]](s[1]); out.sites++; out.seen += n
      for (const { text, ...j } of jobs) { const y = years(text); if (starts(j.title, y)) out.jobs.push({ ...j, years: y }) }
    } catch (e) { out.failed.push(`${s[1]} (${e instanceof Error ? e.message.slice(0, 40) : 'error'})`) }
  }))
  out.jobs.sort((a, b) => b.posted.localeCompare(a.posted))
  return out
}
const NAMES = { nttlimited: 'NTT DATA', pwc: 'PwC', ffive: 'F5', freseniusmedicalcare: 'Fresenius Medical Care', owensminor: 'Owens & Minor', worldwide: 'Worldwide Clinical Trials', dowjones: 'Dow Jones', reliaquest: 'ReliaQuest', crowdstrike: 'CrowdStrike', hpe: 'HPE', hp: 'HP', nvidia: 'NVIDIA', astrazeneca: 'AstraZeneca', iqvia: 'IQVIA', db: 'Deutsche Bank', statestreet: 'State Street', ntrs: 'Northern Trust', wf: 'Wells Fargo', spgi: 'S&P Global', relx: 'RELX', ag: 'Airbus', motorolasolutions: 'Motorola Solutions', dxctechnology: 'DXC Technology', uvcyber: 'UltraViolet Cyber' }
/** What a waiting link says about its job, and back. */
export const label = j => [j.title, NAMES[j.company] ?? j.company[0].toUpperCase() + j.company.slice(1), j.place, j.years === null ? 'years not stated' : j.years === 1 ? 'asks 1 year' : 'asks 0 years', j.posted && `posted ${j.posted}`].filter(Boolean).join(' | ').slice(0, 300)
