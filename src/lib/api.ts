export interface BackendHealth {
  ok: boolean
  service: string
  llm: {
    configured: boolean
    model: string | null
  }
  library: {
    documents: number
    chunks: number
  }
}

export interface LibraryDocument {
  id: number
  name: string
  kind: string
  sizeBytes: number
  pageCount: number | null
  charCount: number
  chunkCount: number
  createdAt: string
}

export interface CoachSource {
  documentId: number
  documentName: string
  chunkIndex: number
  page: number | null
  excerpt: string
  score?: number
}

export interface CoachReply {
  reply: string
  sources: CoachSource[]
  model: string
}

export interface CoachHistoryItem {
  role: 'user' | 'assistant'
  text: string
}

export class ApiError extends Error {
  status: number
  code: string

  constructor(message: string, status: number, code: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export const apiBase = (import.meta.env.VITE_API_URL ?? '')
  .trim()
  .replace(/\/+$/, '')
export const apiEnabled = apiBase.length > 0

interface ApiErrorBody {
  error?: {
    code?: string
    message?: string
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${apiBase}${path}`, init)
  } catch {
    throw new ApiError(
      'Could not reach the local AI backend. Is `npm run server` running?',
      0,
      'network_error',
    )
  }

  if (response.status === 204) return undefined as T
  const data = (await response.json().catch(() => null)) as
    | (T & ApiErrorBody)
    | null
  if (!response.ok) {
    const message =
      data?.error?.message ?? `The backend returned HTTP ${response.status}.`
    throw new ApiError(
      message,
      response.status,
      data?.error?.code ?? 'request_failed',
    )
  }
  if (data === null) {
    throw new ApiError('The backend returned an unreadable response.', response.status, 'bad_response')
  }
  return data
}

export function getBackendHealth(): Promise<BackendHealth> {
  return request<BackendHealth>('/api/health')
}

export async function listLibraryDocuments(): Promise<LibraryDocument[]> {
  const data = await request<{ documents: LibraryDocument[] }>('/api/documents')
  return data.documents
}

export async function uploadLibraryDocument(
  file: File,
): Promise<LibraryDocument> {
  const form = new FormData()
  form.append('file', file)
  const data = await request<{ document: LibraryDocument }>('/api/documents', {
    method: 'POST',
    body: form,
  })
  return data.document
}

export function deleteLibraryDocument(id: number): Promise<void> {
  return request<void>(`/api/documents/${id}`, { method: 'DELETE' })
}

export function askAiCoach(payload: {
  message: string
  context: string
  history: CoachHistoryItem[]
}): Promise<CoachReply> {
  return request<CoachReply>('/api/coach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}
