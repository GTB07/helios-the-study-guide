import fs from 'node:fs'
import path from 'node:path'

export const PROJECT_ROOT = path.resolve(import.meta.dirname, '..')

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])
const DEFAULT_CORS_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'https://gtb07.github.io',
]

export function loadEnvFile(rootDir = PROJECT_ROOT) {
  const envPath = path.join(rootDir, '.env')
  if (fs.existsSync(envPath)) process.loadEnvFile(envPath)
}

export function isLocalUrl(value) {
  try {
    return LOCAL_HOSTS.has(new URL(value).hostname)
  } catch {
    return false
  }
}

function resolveTimeoutMs(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 1000 && parsed <= 600000
    ? Math.round(parsed)
    : fallback
}

export function resolveLlmConfig(env = process.env) {
  const baseUrl = (env.LLM_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(
    /\/+$/,
    '',
  )
  const model = (env.LLM_MODEL ?? '').trim()
  const apiKey = (env.LLM_API_KEY ?? '').trim()
  const local = isLocalUrl(baseUrl)
  return {
    baseUrl,
    model,
    apiKey,
    configured: Boolean(model && (apiKey || local)),
    // Local models can be slow to load into memory for the first request.
    timeoutMs: resolveTimeoutMs(env.LLM_TIMEOUT_MS, local ? 120000 : 45000),
  }
}

export function resolveConfig(env = process.env, rootDir = PROJECT_ROOT) {
  const portValue = Number(env.PORT ?? 8787)
  const port =
    Number.isInteger(portValue) && portValue > 0 && portValue < 65536
      ? portValue
      : 8787
  const rawDbPath = env.DB_PATH?.trim() || 'server/data/helios.sqlite'
  const dbPath =
    rawDbPath === ':memory:' ? rawDbPath : path.resolve(rootDir, rawDbPath)
  const corsOrigins = (env.CORS_ORIGINS ?? DEFAULT_CORS_ORIGINS.join(','))
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)

  return {
    host: env.HOST?.trim() || '127.0.0.1',
    port,
    dbPath,
    corsOrigins,
    maxUploadBytes: 10 * 1024 * 1024,
    llm: resolveLlmConfig(env),
  }
}
