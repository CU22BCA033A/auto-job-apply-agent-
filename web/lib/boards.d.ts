export type Found = { title: string; company: string; place: string; url: string; posted: string; years: number | null }
export const SITES: string[][]
export function fits(title: string, place: string): boolean
export function years(html: unknown): number | null
export function starts(title: string, asked: number | null): boolean
export function key(url: string): string
export function label(j: Found): string
export function scan(sites?: string[][]): Promise<{ sites: number; seen: number; failed: string[]; jobs: Found[] }>
