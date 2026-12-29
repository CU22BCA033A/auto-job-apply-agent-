// Makes the resume PDF outside the website: node scripts/resume.mjs input.json output.pdf
// input.json holds {"base": ..., "job": ...}, as stored with an approval.
import { readFileSync, writeFileSync } from 'node:fs'
import { resumePdf } from '../lib/resume.js'

const [, , from, to] = process.argv
const { base, job } = JSON.parse(readFileSync(from, 'utf8'))
writeFileSync(to, await resumePdf(base, job))
