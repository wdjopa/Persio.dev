import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { mcpServer } from './mcp.ts'

const key = process.env.PERSIO_TOKEN
const server = mcpServer(process.env.PERSIO_URL ?? 'http://127.0.0.1:4317', key ? 'Bearer ' + key : undefined)
await server.connect(new StdioServerTransport())
