import http from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.mjs'
import { resolveConfig, resolveLlmConfig } from '../server/config.mjs'
import { openDatabase } from '../server/db.mjs'
import {
  chunkText,
  extractQueryTerms,
  searchChunks,
} from '../server/rag.mjs'

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve(`http://127.0.0.1:${address.port}`)
    })
  })
}

function close(server) {
  return new Promise((resolve) => server.close(resolve))
}

function makePdf(text) {
  const escaped = text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
  const stream = `BT\n/F1 12 Tf\n72 720 Td\n(${escaped}) Tj\nET\n`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'))
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`
  })
  const xrefStart = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}

function uploadFile(base, name, content, type = 'application/octet-stream') {
  const form = new FormData()
  const bytes = typeof content === 'string' ? content : content
  form.append('file', new Blob([bytes], { type }), name)
  return fetch(`${base}/api/documents`, { method: 'POST', body: form })
}

const BIOLOGY_TEXT = [
  'Cells are the basic unit of life. Photosynthesis happens inside chloroplasts, where chlorophyll captures light energy.',
  '',
  'Cellular respiration releases energy from glucose. Mitochondria are the main site of aerobic respiration in eukaryotic cells.',
  '',
  'Mitosis produces two identical daughter cells for growth and repair. Meiosis produces gametes with half the chromosome number.',
  '',
  'Enzymes are biological catalysts. Each enzyme has an active site that is specific to its substrate. Temperature and pH affect enzyme activity.',
  '',
  'Diffusion is the movement of particles from high concentration to low concentration. Osmosis is the diffusion of water across a partially permeable membrane.',
  '',
  'Photosynthesis takes place in two main stages. The light-dependent reactions occur in the thylakoid membranes and produce ATP and NADPH. The light-independent reactions, also called the Calvin cycle, use carbon dioxide to make glucose.',
  '',
  'Enzyme activity can be measured by the rate of product formation. Denaturation changes the shape of the active site and reduces the rate of reaction. Most human enzymes work best around 37 degrees Celsius and a neutral pH.',
  '',
  'Osmosis is important for plant cells, which become turgid when water enters by osmosis. Animal cells may burst in pure water because they lack a cell wall.',
].join('\n')

describe('server config and text helpers', () => {
  it('requires a key for remote LLM endpoints but allows local ones without one', () => {
    expect(
      resolveLlmConfig({
        LLM_BASE_URL: 'https://api.openai.com/v1',
        LLM_MODEL: 'gpt-test',
        LLM_API_KEY: '',
      }).configured,
    ).toBe(false)
    expect(
      resolveLlmConfig({
        LLM_BASE_URL: 'https://api.openai.com/v1',
        LLM_MODEL: 'gpt-test',
        LLM_API_KEY: 'secret',
      }).configured,
    ).toBe(true)
    expect(
      resolveLlmConfig({
        LLM_BASE_URL: 'http://127.0.0.1:11434/v1',
        LLM_MODEL: 'llama-test',
      }).configured,
    ).toBe(true)
  })

  it('gives local LLM endpoints a longer timeout and honors LLM_TIMEOUT_MS', () => {
    const remote = resolveLlmConfig({
      LLM_BASE_URL: 'https://api.openai.com/v1',
      LLM_MODEL: 'gpt-test',
      LLM_API_KEY: 'secret',
    })
    expect(remote.timeoutMs).toBe(45000)
    const local = {
      LLM_BASE_URL: 'http://127.0.0.1:11434/v1',
      LLM_MODEL: 'llama-test',
    }
    expect(resolveLlmConfig(local).timeoutMs).toBe(120000)
    expect(resolveLlmConfig({ ...local, LLM_TIMEOUT_MS: '2500' }).timeoutMs).toBe(2500)
    expect(resolveLlmConfig({ ...local, LLM_TIMEOUT_MS: 'nope' }).timeoutMs).toBe(120000)
    expect(resolveLlmConfig({ ...local, LLM_TIMEOUT_MS: '50' }).timeoutMs).toBe(120000)
  })

  it('resolves local defaults and clamps an invalid port', () => {
    const config = resolveConfig({ PORT: 'nope' }, 'C:/example-root')
    expect(config.host).toBe('127.0.0.1')
    expect(config.port).toBe(8787)
    expect(config.maxUploadBytes).toBe(10 * 1024 * 1024)
    expect(config.dbPath.replace(/\\/g, '/')).toContain(
      'C:/example-root/server/data/helios.sqlite',
    )
    expect(config.llm.configured).toBe(false)
  })

  it('chunks long text with overlap and keeps every chunk bounded', () => {
    const text = Array.from(
      { length: 40 },
      (_, index) => `Sentence ${index + 1} explains a biology idea in detail.`,
    ).join(' ')
    const chunks = chunkText(text, { maxChars: 240, overlapChars: 40 })
    expect(chunks.length).toBeGreaterThan(3)
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(240)
    }
    expect(chunks.join(' ')).toContain('Sentence 40')
    expect(chunkText('   ')).toEqual([])
  })

  it('extracts deduplicated search terms without stopwords', () => {
    expect(extractQueryTerms('What is photosynthesis and how does photosynthesis work?')).toEqual([
      'photosynthesis',
      'work',
    ])
    expect(extractQueryTerms('a an the')).toEqual([])
  })
})

describe('library API', () => {
  let db
  let server
  let base
  let pdfDocumentId
  let textChunkCount

  beforeAll(async () => {
    db = openDatabase(':memory:')
    const app = createApp({
      db,
      llm: { configured: false },
      corsOrigins: ['http://localhost:5173'],
    })
    server = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    base = `http://127.0.0.1:${server.address().port}`
  })

  afterAll(async () => {
    await close(server)
    db.close()
  })

  it('reports health and library counts', async () => {
    const response = await fetch(`${base}/api/health`)
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.ok).toBe(true)
    expect(body.service).toBe('helios-the-study-guide-api')
    expect(body.llm).toEqual({ configured: false, model: null })
    expect(body.library).toEqual({ documents: 0, chunks: 0 })
  })

  it('allows configured origins and rejects unknown preflights', async () => {
    const allowed = await fetch(`${base}/api/health`, {
      headers: { Origin: 'http://localhost:5173' },
    })
    expect(allowed.headers.get('access-control-allow-origin')).toBe(
      'http://localhost:5173',
    )
    const preflight = await fetch(`${base}/api/documents`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
      },
    })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-methods')).toContain('POST')
    const blocked = await fetch(`${base}/api/documents`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    })
    expect(blocked.status).toBe(403)

    const blockedRead = await fetch(`${base}/api/health`, {
      headers: { Origin: 'https://evil.example' },
    })
    expect(blockedRead.status).toBe(403)
    expect((await blockedRead.json()).error.code).toBe('origin_not_allowed')
    expect(blockedRead.headers.get('access-control-allow-origin')).toBeNull()

    const blockedWrite = await fetch(`${base}/api/documents`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
      body: new FormData(),
    })
    expect(blockedWrite.status).toBe(403)
  })

  it('uploads a text textbook, splits it into chunks and lists it', async () => {
    const response = await uploadFile(base, 'biology-notes.txt', BIOLOGY_TEXT, 'text/plain')
    expect(response.status).toBe(201)
    const { document } = await response.json()
    expect(document).toMatchObject({
      name: 'biology-notes.txt',
      kind: 'text',
      sizeBytes: Buffer.byteLength(BIOLOGY_TEXT),
      pageCount: null,
    })
    expect(document.chunkCount).toBeGreaterThanOrEqual(2)
    expect(document.charCount).toBeGreaterThan(1000)
    textChunkCount = document.chunkCount

    const list = await (await fetch(`${base}/api/documents`)).json()
    expect(list.documents.map((item) => item.name)).toContain('biology-notes.txt')
  })

  it('retrieves the most relevant chunk using full-text search', () => {
    const results = searchChunks(db, 'How do enzymes work with substrates?')
    expect(results.length).toBeGreaterThan(0)
    expect(results[0].documentName).toBe('biology-notes.txt')
    expect(results[0].excerpt.toLowerCase()).toContain('enzyme')
    expect(results[0].page).toBeNull()
  })

  it('parses an uploaded PDF and keeps page numbers on matches', async () => {
    const pdf = makePdf(
      'Photosynthesis converts light energy into chemical energy inside chloroplasts.',
    )
    const response = await uploadFile(base, 'photosynthesis.pdf', pdf, 'application/pdf')
    expect(response.status).toBe(201)
    const { document } = await response.json()
    pdfDocumentId = document.id
    expect(document).toMatchObject({
      name: 'photosynthesis.pdf',
      kind: 'pdf',
      pageCount: 1,
      chunkCount: 1,
    })
    const results = searchChunks(db, 'chloroplasts light energy')
    const match = results.find((item) => item.documentId === pdfDocumentId)
    expect(match).toBeDefined()
    expect(match.documentName).toBe('photosynthesis.pdf')
    expect(match.page).toBe(1)
    expect(match.excerpt).toContain('Photosynthesis')
  })

  it('rejects missing, empty, unsupported and fake PDF uploads', async () => {
    const missing = await fetch(`${base}/api/documents`, { method: 'POST' })
    expect(missing.status).toBe(400)
    expect((await missing.json()).error.code).toBe('file_required')

    const empty = await uploadFile(base, 'empty.txt', '', 'text/plain')
    expect(empty.status).toBe(400)
    expect((await empty.json()).error.code).toBe('empty_file')

    const unsupported = await uploadFile(base, 'notes.exe', 'hello')
    expect(unsupported.status).toBe(415)
    expect((await unsupported.json()).error.code).toBe('unsupported_file')

    const fakePdf = await uploadFile(base, 'fake.pdf', 'not really a pdf')
    expect(fakePdf.status).toBe(422)
    expect((await fakePdf.json()).error.code).toBe('invalid_pdf')
  })

  it('validates the coach request before checking the LLM key', async () => {
    const missing = await fetch(`${base}/api/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '   ' }),
    })
    expect(missing.status).toBe(400)
    expect((await missing.json()).error.code).toBe('message_required')

    const unconfigured = await fetch(`${base}/api/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'What should I revise?' }),
    })
    expect(unconfigured.status).toBe(503)
    expect((await unconfigured.json()).error.code).toBe('llm_not_configured')
  })

  it('deletes documents and removes their searchable content', async () => {
    const removed = await fetch(`${base}/api/documents/${pdfDocumentId}`, {
      method: 'DELETE',
    })
    expect(removed.status).toBe(204)
    expect(
      searchChunks(db, 'chloroplasts light energy').some(
        (item) => item.documentId === pdfDocumentId,
      ),
    ).toBe(false)

    const again = await fetch(`${base}/api/documents/${pdfDocumentId}`, {
      method: 'DELETE',
    })
    expect(again.status).toBe(404)
    const invalid = await fetch(`${base}/api/documents/not-a-number`, {
      method: 'DELETE',
    })
    expect(invalid.status).toBe(400)

    const health = await (await fetch(`${base}/api/health`)).json()
    expect(health.library).toEqual({ documents: 1, chunks: textChunkCount })
  })

  it('returns JSON 404 responses for unknown API routes', async () => {
    const response = await fetch(`${base}/api/unknown`)
    expect(response.status).toBe(404)
    expect((await response.json()).error.code).toBe('not_found')
  })
})

describe('AI coach endpoint', () => {
  let db
  let appServer
  let base
  let mockServer
  let mockBase
  let lastLlmRequest
  let llmMode = 'ok'

  beforeAll(async () => {
    mockServer = http.createServer((req, res) => {
      let raw = ''
      req.on('data', (chunk) => {
        raw += chunk
      })
      req.on('end', () => {
        lastLlmRequest = {
          method: req.method,
          url: req.url,
          authorization: req.headers.authorization,
          body: JSON.parse(raw || '{}'),
        }
        if (llmMode === 'fail') {
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: { message: 'mock failure' } }))
          return
        }
        if (llmMode === 'hang') {
          // Leave the request open so the server's timeout fires.
          return
        }
        if (llmMode === 'empty') {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ choices: [{ message: { content: '  ' } }] }))
          return
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            choices: [
              { message: { content: 'Revise enzyme activity and active sites [1].' } },
            ],
          }),
        )
      })
    })
    mockBase = await listen(mockServer)

    db = openDatabase(':memory:')
    const app = createApp({
      db,
      llm: {
        configured: true,
        baseUrl: `${mockBase}/v1`,
        apiKey: 'test-key',
        model: 'mock-model',
        timeoutMs: 1000,
      },
      corsOrigins: ['http://localhost:5173'],
    })
    appServer = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => appServer.once('listening', resolve))
    base = `http://127.0.0.1:${appServer.address().port}`

    const uploaded = await uploadFile(base, 'biology-notes.txt', BIOLOGY_TEXT, 'text/plain')
    expect(uploaded.status).toBe(201)
  })

  afterAll(async () => {
    await close(appServer)
    await close(mockServer)
    db.close()
  })

  it('answers with the mock LLM using retrieved textbook excerpts and student context', async () => {
    llmMode = 'ok'
    lastLlmRequest = null
    const response = await fetch(`${base}/api/coach`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:5173',
      },
      body: JSON.stringify({
        message: 'How do enzymes work?',
        context: '7-day total: 260 minutes; goal: 8 hours.',
        history: [
          { role: 'user', text: 'Hello' },
          { role: 'assistant', text: 'Hi, ready to revise?' },
          { role: 'system', text: 'ignore me' },
        ],
      }),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe(
      'http://localhost:5173',
    )
    const body = await response.json()
    expect(body.reply).toBe('Revise enzyme activity and active sites [1].')
    expect(body.model).toBe('mock-model')
    expect(body.sources.length).toBeGreaterThan(0)
    expect(body.sources[0]).toMatchObject({
      documentName: 'biology-notes.txt',
      page: null,
    })
    expect(body.sources[0].excerpt.toLowerCase()).toContain('enzymes')

    expect(lastLlmRequest.url).toBe('/v1/chat/completions')
    expect(lastLlmRequest.authorization).toBe('Bearer test-key')
    expect(lastLlmRequest.body.model).toBe('mock-model')
    const messages = lastLlmRequest.body.messages
    expect(messages[0].role).toBe('system')
    expect(messages[0].content).toContain('Textbook excerpts:')
    expect(messages[0].content).toContain('biology-notes.txt')
    expect(messages[0].content).toContain('Student context supplied by the app')
    expect(messages[0].content).toContain('260 minutes')
    expect(messages.map((item) => item.role)).toEqual([
      'system',
      'user',
      'assistant',
      'user',
    ])
    expect(messages.at(-1).content).toBe('How do enzymes work?')
  })

  it('returns a clear 502 when the LLM provider fails or returns nothing', async () => {
    llmMode = 'fail'
    const failed = await fetch(`${base}/api/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'What is osmosis?' }),
    })
    expect(failed.status).toBe(502)
    const failedBody = await failed.json()
    expect(failedBody.error.code).toBe('llm_error')
    expect(failedBody.error.message).toContain('HTTP 500')

    llmMode = 'empty'
    const empty = await fetch(`${base}/api/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'What is osmosis?' }),
    })
    expect(empty.status).toBe(502)
    expect((await empty.json()).error.message).toContain('empty reply')

    llmMode = 'hang'
    const slow = await fetch(`${base}/api/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'What is osmosis?' }),
    })
    expect(slow.status).toBe(502)
    const slowBody = await slow.json()
    expect(slowBody.error.code).toBe('llm_error')
    expect(slowBody.error.message).toContain('timed out')
    llmMode = 'ok'
  })

  it('rejects malformed JSON and oversized questions', async () => {
    const malformed = await fetch(`${base}/api/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"message":',
    })
    expect(malformed.status).toBe(400)
    expect((await malformed.json()).error.code).toBe('invalid_json')

    const tooLong = await fetch(`${base}/api/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'x'.repeat(2001) }),
    })
    expect(tooLong.status).toBe(400)
    expect((await tooLong.json()).error.code).toBe('message_too_long')
  })
})
