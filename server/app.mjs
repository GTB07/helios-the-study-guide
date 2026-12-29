import express from 'express'
import multer from 'multer'
import { countLibrary } from './db.mjs'
import {
  buildMessages,
  LlmError,
  requestChatCompletion,
  sanitizeHistory,
} from './llm.mjs'
import {
  addDocument,
  deleteDocument,
  listDocuments,
  searchChunks,
  UploadError,
} from './rag.mjs'

function sendError(res, status, code, message) {
  res.status(status).json({ error: { code, message } })
}

function parseId(value) {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

export function createApp({
  db,
  llm = { configured: false },
  corsOrigins = [],
  maxUploadBytes = 10 * 1024 * 1024,
}) {
  const app = express()
  const allowedOrigins = new Set(corsOrigins)
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxUploadBytes, files: 1 },
  })

  app.disable('x-powered-by')

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    const origin = req.headers.origin
    const originAllowed = Boolean(origin && allowedOrigins.has(origin))
    if (originAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
    }
    if (req.method === 'OPTIONS') {
      if (origin && !originAllowed) {
        return res.sendStatus(403)
      }
      if (originAllowed) {
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
        res.setHeader('Access-Control-Max-Age', '600')
      }
      return res.sendStatus(204)
    }
    if (origin && !originAllowed) {
      return sendError(
        res,
        403,
        'origin_not_allowed',
        'This browser origin is not allowed to call the API. Add it to CORS_ORIGINS.',
      )
    }
    next()
  })

  app.use(express.json({ limit: '32kb' }))

  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      service: 'helios-the-study-guide-api',
      llm: {
        configured: Boolean(llm?.configured),
        model: llm?.configured ? llm.model : null,
      },
      library: countLibrary(db),
    })
  })

  app.get('/api/documents', (req, res) => {
    res.json({ documents: listDocuments(db) })
  })

  app.post('/api/documents', (req, res, next) => {
    upload.single('file')(req, res, async (error) => {
      if (error) {
        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
          const limitMb = Math.round(maxUploadBytes / (1024 * 1024))
          return sendError(
            res,
            413,
            'file_too_large',
            `Files must be ${limitMb} MB or smaller.`,
          )
        }
        return sendError(
          res,
          400,
          'upload_failed',
          'The upload could not be read. Send one file in the "file" field.',
        )
      }
      if (!req.file) {
        return sendError(res, 400, 'file_required', 'Choose a textbook file to upload.')
      }
      try {
        const document = await addDocument(db, {
          name: req.file.originalname,
          buffer: req.file.buffer,
        })
        res.status(201).json({ document })
      } catch (uploadError) {
        next(uploadError)
      }
    })
  })

  app.delete('/api/documents/:id', (req, res) => {
    const id = parseId(req.params.id)
    if (!id) {
      return sendError(res, 400, 'invalid_id', 'Document id must be a positive number.')
    }
    if (!deleteDocument(db, id)) {
      return sendError(res, 404, 'not_found', 'That textbook was not found.')
    }
    res.status(204).end()
  })

  app.post('/api/coach', async (req, res, next) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : ''
    if (!message) {
      return sendError(res, 400, 'message_required', 'Ask a question for the coach.')
    }
    if (message.length > 2000) {
      return sendError(
        res,
        400,
        'message_too_long',
        'Questions must be 2,000 characters or fewer.',
      )
    }
    if (!llm?.configured) {
      return sendError(
        res,
        503,
        'llm_not_configured',
        'AI coach is not configured. Set LLM_MODEL and LLM_API_KEY in .env, or point LLM_BASE_URL at a local OpenAI-compatible server.',
      )
    }

    const context =
      typeof req.body?.context === 'string'
        ? req.body.context.trim().slice(0, 1200)
        : ''
    const history = sanitizeHistory(req.body?.history)
    const retrieved = searchChunks(db, message, { limit: 5 })
    const sources = retrieved.map(
      ({ documentId, documentName, chunkIndex, page, excerpt, score }) => ({
        documentId,
        documentName,
        chunkIndex,
        page,
        excerpt,
        score,
      }),
    )
    const messages = buildMessages({
      message,
      context,
      history,
      sources: retrieved,
    })

    try {
      const reply = await requestChatCompletion(llm, messages)
      res.json({ reply, sources, model: llm.model })
    } catch (error) {
      next(error)
    }
  })

  app.use('/api', (req, res) => {
    sendError(res, 404, 'not_found', 'That API route does not exist.')
  })

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (error instanceof UploadError) {
      return sendError(res, error.status, error.code, error.message)
    }
    if (error instanceof LlmError) {
      return sendError(res, 502, 'llm_error', error.message)
    }
    if (error?.type === 'entity.parse.failed') {
      return sendError(res, 400, 'invalid_json', 'Request body must be valid JSON.')
    }
    if (error?.type === 'entity.too.large') {
      return sendError(res, 413, 'payload_too_large', 'Request body is too large.')
    }
    console.error('Unhandled API error:', error?.message ?? error)
    return sendError(res, 500, 'internal_error', 'The server could not complete that request.')
  })

  return app
}
