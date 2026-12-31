// Builds the one-page resume PDF from plain data. The website and Claude use this
// same file, so the resume shown before approval is the resume that gets sent.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

// Sums single letters, because pdf-lib draws text without the kerning that its own measure assumes.
const wide = (f, t, s) => { let w = 0; for (const c of t) w += f.widthOfTextAtSize(c, s); return w }
const pick = (items, order) => order ? order.map(k => items.find(i => i.k === k)).filter(Boolean) : items

/** The skill lines of one resume: the employer's own words first, then what the owner confirmed. */
export const skillLines = (base, job) => [
  { label: 'Core Skills', text: (job.keys ?? []).join(', ') },
  ...pick(base.skills, job.skills),
  { label: 'Additional Skills', text: (job.have ?? []).join(', ') },
  { label: 'Basic Knowledge', text: (job.basics ?? []).join(', ') },
].filter(s => s.text)
export const certLines = (base, job) => [...(job.certs?.length ? [job.certs.join(', ')] : []), ...base.certifications]

// The virtual programs take one short line: each name with its topic, in the order set for the job.
const SHORT = { tata: 'Tata (incident triage)', telstra: 'Telstra (malware)', mastercard: 'Mastercard (phishing)', ibm: 'IBM (indicators of compromise)', deloitte: 'Deloitte (cyber risk)' }
const work = (e, bullets) => e.k !== 'forage' ? { ...e, bullets } : {
  bullets: [], label: 'Virtual Experience (Forage)',
  text: bullets.map(b => SHORT[b.k] ?? b.text.split(/ \(|:/)[0]).join(', '),
}
/** The whole resume as plain data. The PDF and the page on the website are both made from it. */
export const resumeParts = (base, job) => ({
  ...base, headline: job.headline, summary: job.summary, skills: skillLines(base, job), certifications: certLines(base, job),
  experience: base.experience.map(e => work(e, pick(e.bullets, job[e.k]))), projects: pick(base.projects, job.projects),
})

/** Always one A4 page: the letters get smaller until everything fits. */
export async function resumePdf(base, job) {
  const parts = resumeParts(base, job)
  for (let size = 10.5; ; size -= 0.25) {
    const doc = await draw(parts, size)
    if (doc.getPageCount() === 1) return doc.save()
    if (size <= 4) throw new Error('This resume is too long for one page.')
  }
}

async function draw(r, size) {
  const doc = await PDFDocument.create()
  doc.setTitle(`${r.name} - Resume`); doc.setAuthor(r.name)
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const W = 595.28, H = 841.89, X = 42, right = W - X, lead = size * 1.32
  const ink = rgb(0.09, 0.1, 0.16), blue = rgb(0.11, 0.24, 0.62)
  let page = doc.addPage([W, H]), y = H - 40
  const room = h => { if (y - h < 34) { page = doc.addPage([W, H]); y = H - 40 } }

  // runs: [[text, font], ...], wrapped together at word ends
  const text = (runs, { x = X, s = size, color = ink, gap = 0, centre = false } = {}) => {
    const words = runs.flatMap(([t, f]) => t.split(/\s+/).filter(Boolean).map(w => [w, f]))
    let line = [], width = 0
    const flush = () => {
      room(s * 1.32)
      let at = centre ? (W - width) / 2 : x
      // Neighbouring words in one font are drawn as one string, so text readers see whole lines.
      for (let i = 0; i < line.length;) {
        let j = i, str = ''
        while (j < line.length && line[j][1] === line[i][1]) str += (j > i ? ' ' : '') + line[j++][0]
        if (j < line.length) str += ' '
        page.drawText(str, { x: at, y: y - s, size: s, font: line[i][1], color })
        at += wide(line[i][1], str, s); i = j
      }
      y -= s * 1.32; line = []; width = 0
    }
    for (const [w, f] of words) {
      const add = wide(f, (line.length ? ' ' : '') + w, s)
      if (line.length && width + add > right - x) { flush(); width = wide(f, w, s) } else width += add
      line.push([w, f])
    }
    if (line.length) flush()
    y -= gap
  }
  const title = t => {
    room(lead * 3); y -= size * 0.55
    text([[t, bold]], { s: size + 0.75, color: blue })
    page.drawLine({ start: { x: X, y: y + 1 }, end: { x: right, y: y + 1 }, thickness: 0.7, color: blue }); y -= size * 0.3
  }
  const dated = (l, r) => {
    room(lead * 2); const at = y, p = page
    text([[l, bold]])
    if (r) p.drawText(r, { x: right - wide(font, r, size), y: at - size, size, font, color: ink })
  }
  const bullet = t => { room(lead); page.drawText('\u2022', { x: X + 4, y: y - size, size, font, color: ink }); text([[t, font]], { x: X + 14 }) }

  // Smaller letters, when needed, so that this stays on one line.
  const oneLine = (label, t) => {
    const w = wide(bold, label + ': ', size) + wide(font, t, size)
    text([[label + ':', bold], [t, font]], { s: Math.min(size, Math.max(size - 1, size * (right - X) / w * 0.995)) })
  }

  text([[r.name, bold]], { s: size + 9, centre: true, color: blue })
  text([[r.headline, bold]], { s: size + 1, centre: true })
  for (const line of r.contact) text([[line, font]], { centre: true })
  title('PROFESSIONAL SUMMARY'); text([[r.summary, font]])
  title('TECHNICAL SKILLS')
  for (const s of r.skills) text([[s.label + ':', bold], [s.text, font]])
  title('EXPERIENCE')
  for (const e of r.experience) {
    if (e.label) { if (e.text) oneLine(e.label, e.text) }
    else { dated(e.title, e.dates); for (const b of e.bullets) bullet(b.text) }
    y -= size * 0.2
  }
  title('PROJECTS')
  for (const p of r.projects) { dated(p.title); bullet(p.text) }
  title('CERTIFICATIONS'); for (const c of r.certifications) text([[c, font]])
  title('EDUCATION'); for (const e of r.education) { dated(e.title, e.dates); text([[e.place, font]]) }
  return doc
}
