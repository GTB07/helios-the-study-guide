import { createApp } from './app.mjs'
import { loadEnvFile, PROJECT_ROOT, resolveConfig } from './config.mjs'
import { openDatabase } from './db.mjs'

loadEnvFile(PROJECT_ROOT)
const config = resolveConfig(process.env, PROJECT_ROOT)
const db = openDatabase(config.dbPath)
const app = createApp({
  db,
  llm: config.llm,
  corsOrigins: config.corsOrigins,
  maxUploadBytes: config.maxUploadBytes,
})

const server = app.listen(config.port, config.host, () => {
  console.log(`HELIOS backend listening on http://${config.host}:${config.port}`)
  console.log(
    config.llm.configured
      ? `AI coach: configured with ${config.llm.model} at ${config.llm.baseUrl}`
      : 'AI coach: not configured (set LLM_MODEL and LLM_API_KEY in .env, or use local Ollama)',
  )
})

function shutdown() {
  server.close(() => {
    db.close()
    process.exit(0)
  })
  setTimeout(() => process.exit(1), 3000).unref()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
