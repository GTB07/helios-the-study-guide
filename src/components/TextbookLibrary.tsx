import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { BookOpen, FileText, Trash2, Upload } from 'lucide-react'
import {
  apiEnabled,
  deleteLibraryDocument,
  listLibraryDocuments,
  uploadLibraryDocument,
  type LibraryDocument,
} from '../lib/api'

interface TextbookLibraryProps {
  onLibraryChange?: () => void
}

function describeDocument(document: LibraryDocument) {
  const parts: string[] = [document.kind.toUpperCase()]
  if (document.pageCount) {
    parts.push(
      `${document.pageCount} ${document.pageCount === 1 ? 'page' : 'pages'}`,
    )
  }
  parts.push(
    `${document.chunkCount} ${document.chunkCount === 1 ? 'chunk' : 'chunks'}`,
  )
  return parts.join(' · ')
}

export function TextbookLibrary({ onLibraryChange }: TextbookLibraryProps) {
  const [documents, setDocuments] = useState<LibraryDocument[]>([])
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(apiEnabled)
  const [uploading, setUploading] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    if (!apiEnabled) return
    try {
      setDocuments(await listLibraryDocuments())
      setError(null)
    } catch (loadError) {
      setDocuments([])
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Could not load the textbook library.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // Loading from the local backend is external synchronization.
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
  }, [refresh])

  if (!apiEnabled) return null

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedFile || uploading) return
    setUploading(true)
    setStatus(null)
    setError(null)
    try {
      const document = await uploadLibraryDocument(selectedFile)
      setStatus(
        `${document.name} added — ${document.chunkCount} searchable ${
          document.chunkCount === 1 ? 'chunk' : 'chunks'
        }.`,
      )
      setSelectedFile(null)
      if (inputRef.current) inputRef.current.value = ''
      await refresh()
      onLibraryChange?.()
    } catch (uploadError) {
      setError(
        uploadError instanceof Error ? uploadError.message : 'Upload failed.',
      )
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete(document: LibraryDocument) {
    if (deletingId !== null) return
    setDeletingId(document.id)
    setStatus(null)
    setError(null)
    try {
      await deleteLibraryDocument(document.id)
      setStatus(`${document.name} removed.`)
      await refresh()
      onLibraryChange?.()
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : 'Delete failed.',
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section className="panel library-panel" aria-labelledby="textbook-library-title">
      <div className="panel-head">
        <div>
          <p className="card-kicker">RAG study library</p>
          <h2 id="textbook-library-title">Your textbooks</h2>
        </div>
        <span className="sync-pill">
          <BookOpen size={12} aria-hidden="true" /> {documents.length}
        </span>
      </div>

      <p className="library-panel__note">
        Upload .pdf, .txt or .md files. The AI coach searches them for relevant
        passages when it answers.
      </p>

      <form className="library-upload" onSubmit={handleUpload}>
        <label className="sr-only" htmlFor="textbook-file">
          Textbook file
        </label>
        <input
          id="textbook-file"
          ref={inputRef}
          type="file"
          accept=".pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
          onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
        />
        <button
          type="submit"
          className="btn btn--primary btn--small"
          disabled={!selectedFile || uploading}
        >
          <Upload size={14} aria-hidden="true" />
          {uploading ? 'Uploading…' : 'Upload'}
        </button>
      </form>

      {status ? (
        <p className="library-status" role="status">
          {status}
        </p>
      ) : null}
      {error ? (
        <p className="library-status library-status--error" role="alert">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="library-empty">Loading library…</p>
      ) : documents.length === 0 ? (
        <p className="library-empty">
          No textbooks yet. Upload one to give the coach course-specific context.
        </p>
      ) : (
        <ul className="library-list">
          {documents.map((document) => (
            <li className="library-item" key={document.id}>
              <span className="library-item__icon" aria-hidden="true">
                <FileText size={15} />
              </span>
              <div className="library-item__body">
                <strong title={document.name}>{document.name}</strong>
                <small>{describeDocument(document)}</small>
              </div>
              <button
                type="button"
                className="library-item__remove"
                onClick={() => void handleDelete(document)}
                disabled={deletingId === document.id}
                aria-label={`Remove ${document.name}`}
                title="Remove textbook"
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
