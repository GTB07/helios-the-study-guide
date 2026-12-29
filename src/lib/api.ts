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

export type LoopbackAccessState = 'granted' | 'prompt' | 'denied' | 'unsupported'

type LocalNetworkRequestInit = RequestInit & {
  targetAddressSpace?: 'local' | 'loopback'
}

export function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (host === '::1' || host === '0:0:0:0:0:0:0:1') return true
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  return Boolean(ipv4 && ipv4[1] === '127')
}

// A public HTTPS page (for example GitHub Pages) that calls the HTTP backend on
// 127.0.0.1 crosses from the public address space into loopback. Chrome 142+
// gates that behind the "loopback-network" Local Network Access permission.
export function requiresLoopbackPermission(
  apiUrl: string,
  pageHostname: string,
): boolean {
  if (!apiUrl || !pageHostname || isLoopbackHostname(pageHostname)) return false
  try {
    const host = new URL(apiUrl, `https://${pageHostname}`).hostname
    return isLoopbackHostname(host)
  } catch {
    return false
  }
}

function resolveApiHostname(): string {
  if (!apiEnabled || typeof window === 'undefined') return ''
  try {
    return new URL(apiBase, window.location.href).hostname
  } catch {
    return ''
  }
}

const apiTargetsLoopback = isLoopbackHostname(resolveApiHostname())

export const loopbackAccessRequired =
  apiEnabled &&
  typeof window !== 'undefined' &&
  requiresLoopbackPermission(apiBase, window.location.hostname)

export async function getLoopbackAccessState(): Promise<LoopbackAccessState> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return 'unsupported'
    }
    const status = await navigator.permissions.query({
      name: 'loopback-network' as PermissionName,
    })
    return status.state
  } catch {
    // Browsers without the granular permission fail the query. Treat them as
    // unsupported so the UI can still try the request from a button click.
    return 'unsupported'
  }
}

export async function observeLoopbackAccess(
  onChange: (state: LoopbackAccessState) => void,
): Promise<() => void> {
  let status: PermissionStatus
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      onChange('unsupported')
      return () => {}
    }
    status = await navigator.permissions.query({
      name: 'loopback-network' as PermissionName,
    })
  } catch {
    onChange('unsupported')
    return () => {}
  }
  const notify = () => onChange(status.state)
  notify()
  status.addEventListener('change', notify)
  return () => status.removeEventListener('change', notify)
}

interface ApiErrorBody {
  error?: {
    code?: string
    message?: string
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    const requestInit: LocalNetworkRequestInit = apiTargetsLoopback
      ? { ...init, targetAddressSpace: 'loopback' }
      : { ...init }
    response = await fetch(
      new Request(`${apiBase}${path}`, requestInit as RequestInit),
    )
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
