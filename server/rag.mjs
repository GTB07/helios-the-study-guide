import path from 'node:path'
import { extractText, getDocumentProxy } from 'unpdf'

const ALLOWED_KINDS = new Map([
  ['.txt', 'text'],
  ['.md', 'markdown'],
  ['.markdown', 'markdown'],
  ['.pdf', 'pdf'],
])

const STOPWORDS = new Set(
  'a about above after again against all am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves'.split(
    ' ',
  ),
)

export class UploadError extends Error {
  constructor(code, message, status) {
    super(message)
    this.name = 'UploadError'
    this.code = code
    this.status = status
  }
}

function stripControlChars(value) {
  let result = ''
  for (const char of value) {
    const code = char.codePointAt(0)
    if (code !== undefined && (code < 32 || code === 127)) continue
    result += char
  }
  return result
}

function cleanFileName(name) {
  const base = stripControlChars(
    path.basename(String(name ?? '').replace(/\\/g, '/')),
  ).trim()
  if (!base) return 'document.txt'
  const ext = path.extname(base)
  const stem = base.slice(0, base.length - ext.length).slice(0, 160)
  return `${stem || 'document'}${ext}`
}

export function normalizeText(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replaceAll('\u0000', '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function chunkText(text, { maxChars = 1000, overlapChars = 150 } = {}) {
  const clean = normalizeText(text)
  if (!clean) return []

  const chunks = []
  let start = 0
  while (start < clean.length) {
    let end = Math.min(clean.length, start + maxChars)
    if (end < clean.length) {
      const window = clean.slice(start, end)
      const paragraph = window.lastIndexOf('\n\n')
      const sentence = Math.max(
        window.lastIndexOf('. '),
        window.lastIndexOf('! '),
        window.lastIndexOf('? '),
      )
      const boundary = paragraph > maxChars * 0.5 ? paragraph : sentence
      if (boundary > maxChars * 0.45) {
        end = start + boundary + 2
      }
    }

    const piece = clean.slice(start, end).trim()
    if (piece) chunks.push(piece)
    if (end >= clean.length) break
    start = Math.max(end - overlapChars, start + 1)
  }
  return chunks
}

async function extractPdf(buffer) {
  if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new UploadError(
      'invalid_pdf',
      'That file does not look like a valid PDF.',
      422,
    )
  }
  let pdf
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer))
    const { totalPages, text } = await extractText(pdf, { mergePages: false })
    return {
      pageCount: totalPages,
      pages: text.map((pageText, index) => ({
        page: index + 1,
        text: normalizeText(pageText),
      })),
    }
  } catch (error) {
    if (error instanceof UploadError) throw error
    throw new UploadError(
      'pdf_unreadable',
      'The PDF could not be read. It may be scanned, encrypted or damaged.',
      422,
    )
  } finally {
    await pdf?.loadingTask?.destroy()?.catch?.(() => {})
  }
}

export async function readDocument(name, buffer) {
  const safeName = cleanFileName(name)
  const ext = path.extname(safeName).toLowerCase()
  const kind = ALLOWED_KINDS.get(ext)
  if (!kind) {
    throw new UploadError(
      'unsupported_file',
      'Upload a .txt, .md or .pdf textbook file.',
      415,
    )
  }
  if (!buffer?.length) {
    throw new UploadError('empty_file', 'The uploaded file is empty.', 400)
  }

  let pageCount = null
  let pages
  if (kind === 'pdf') {
    const pdf = await extractPdf(buffer)
    pageCount = pdf.pageCount
    pages = pdf.pages
  } else {
    const raw = buffer.toString('utf8').replace(/^\uFEFF/, '')
    if (raw.includes('\u0000')) {
      throw new UploadError(
        'unsupported_file',
        'That text file contains binary data.',
        415,
      )
    }
    pages = [{ page: null, text: normalizeText(raw) }]
  }

  const chunks = []
  let charCount = 0
  for (const page of pages) {
    if (!page.text) continue
    charCount += page.text.length
    for (const content of chunkText(page.text)) {
      chunks.push({ index: chunks.length, page: page.page, content })
    }
  }
  if (!chunks.length) {
    throw new UploadError(
      'no_text',
      'No readable text was found in that file.',
      422,
    )
  }

  return { name: safeName, kind, pageCount, charCount, chunks }
}

function mapDocument(row) {
  return {
    id: Number(row.id),
    name: row.name,
    kind: row.kind,
    sizeBytes: Number(row.size_bytes),
    pageCount: row.page_count == null ? null : Number(row.page_count),
    charCount: Number(row.char_count),
    chunkCount: Number(row.chunk_count),
    createdAt: row.created_at,
  }
}

export async function addDocument(db, { name, buffer }) {
  const parsed = await readDocument(name, buffer)

  db.exec('BEGIN')
  try {
    const createdAt = new Date().toISOString()
    const inserted = db
      .prepare(
        `INSERT INTO documents (name, kind, size_bytes, page_count, char_count, chunk_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        parsed.name,
        parsed.kind,
        buffer.length,
        parsed.pageCount,
        parsed.charCount,
        parsed.chunks.length,
        createdAt,
      )
    const documentId = Number(inserted.lastInsertRowid)
    const insertChunk = db.prepare(
      'INSERT INTO chunks (document_id, chunk_index, page, content) VALUES (?, ?, ?, ?)',
    )
    const insertFts = db.prepare(
      'INSERT INTO chunks_fts (rowid, content) VALUES (?, ?)',
    )
    for (const chunk of parsed.chunks) {
      const result = insertChunk.run(
        documentId,
        chunk.index,
        chunk.page,
        chunk.content,
      )
      insertFts.run(Number(result.lastInsertRowid), chunk.content)
    }
    db.exec('COMMIT')
    return {
      id: documentId,
      name: parsed.name,
      kind: parsed.kind,
      sizeBytes: buffer.length,
      pageCount: parsed.pageCount,
      charCount: parsed.charCount,
      chunkCount: parsed.chunks.length,
      createdAt,
    }
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function listDocuments(db) {
  return db
    .prepare('SELECT * FROM documents ORDER BY created_at DESC, id DESC')
    .all()
    .map(mapDocument)
}

export function deleteDocument(db, id) {
  const document = db.prepare('SELECT id FROM documents WHERE id = ?').get(id)
  if (!document) return false

  const chunkIds = db
    .prepare('SELECT id FROM chunks WHERE document_id = ?')
    .all(id)
  db.exec('BEGIN')
  try {
    const deleteFts = db.prepare('DELETE FROM chunks_fts WHERE rowid = ?')
    for (const row of chunkIds) deleteFts.run(Number(row.id))
    db.prepare('DELETE FROM chunks WHERE document_id = ?').run(id)
    db.prepare('DELETE FROM documents WHERE id = ?').run(id)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return true
}

export function extractQueryTerms(question) {
  const seen = new Set()
  const terms = []
  for (const match of question.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) {
    const term = match[0]
    if (term.length < 2 || STOPWORDS.has(term) || seen.has(term)) continue
    seen.add(term)
    terms.push(term)
    if (terms.length >= 12) break
  }
  return terms
}

function makeExcerpt(content, terms, maxLength = 320) {
  const flat = content.replace(/\s+/g, ' ').trim()
  if (flat.length <= maxLength) return flat
  const lower = flat.toLowerCase()
  let first = -1
  for (const term of terms) {
    const index = lower.indexOf(term)
    if (index !== -1 && (first === -1 || index < first)) first = index
  }
  const start = first === -1 ? 0 : Math.max(0, first - 90)
  const end = Math.min(flat.length, start + maxLength)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < flat.length ? '…' : ''
  return `${prefix}${flat.slice(start, end).trim()}${suffix}`
}

export function searchChunks(db, question, { limit = 5 } = {}) {
  const terms = extractQueryTerms(question)
  if (!terms.length) return []
  const match = terms.map((term) => `"${term.replace(/"/g, '""')}"`).join(' OR ')
  const safeLimit = Math.min(Math.max(Number(limit) || 5, 1), 10)
  const rows = db
    .prepare(
      `SELECT c.id, c.document_id, c.chunk_index, c.page, c.content,
              d.name AS document_name, bm25(chunks_fts) AS rank
       FROM chunks_fts
       JOIN chunks c ON c.id = chunks_fts.rowid
       JOIN documents d ON d.id = c.document_id
       WHERE chunks_fts MATCH ?
       ORDER BY rank
       LIMIT ?`,
    )
    .all(match, safeLimit)

  return rows.map((row) => ({
    chunkId: Number(row.id),
    documentId: Number(row.document_id),
    documentName: row.document_name,
    chunkIndex: Number(row.chunk_index),
    page: row.page == null ? null : Number(row.page),
    excerpt: makeExcerpt(row.content, terms),
    score: Number((-row.rank).toFixed(4)),
  }))
}
