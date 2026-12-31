import type { Connect, Plugin } from 'vite'
import { handleApi, type ApiEnv } from './src/server/handler'

function workerEnv(): ApiEnv {
  return {
    LLM_API_KEY: process.env.LLM_API_KEY,
    Open_router_API: process.env.Open_router_API,
    XAI_API_KEY: process.env.XAI_API_KEY,
    LLM_API_URL: process.env.LLM_API_URL,
    LLM_MODEL: process.env.LLM_MODEL,
    LLM_MODEL_PRO: process.env.LLM_MODEL_PRO,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_PRICE_ID_PRO_MONTHLY: process.env.STRIPE_PRICE_ID_PRO_MONTHLY,
    STRIPE_PRICE_ID_PRO_ANNUAL: process.env.STRIPE_PRICE_ID_PRO_ANNUAL,
    STRIPE_PRICE_ID_PRO_SEMESTER: process.env.STRIPE_PRICE_ID_PRO_SEMESTER,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    DISABLE_GENERATION: process.env.DISABLE_GENERATION,
    ENABLE_PREVIEW_PRO_TOGGLE: process.env.ENABLE_PREVIEW_PRO_TOGGLE,
    APP_ENV: process.env.APP_ENV,
    ENVIRONMENT: process.env.ENVIRONMENT,
    SESSION_SECRET: process.env.SESSION_SECRET,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    SMTP_WEBHOOK_URL: process.env.SMTP_WEBHOOK_URL,
    APP_URL: process.env.APP_URL,
  }
}

function mount(middlewares: Connect.Server) {
  middlewares.use(async (req, res, next) => {
    const url = req.url ?? ''
    if (!url.startsWith('/api/')) {
      next()
      return
    }
    try {
      const chunks: Uint8Array[] = []
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : (chunk as Uint8Array))
      }
      const body = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
      let offset = 0
      for (const chunk of chunks) {
        body.set(chunk, offset)
        offset += chunk.length
      }
      const method = req.method ?? 'GET'
      const headers = new Headers()
      if (typeof req.headers['content-type'] === 'string') headers.set('content-type', req.headers['content-type'])
      if (typeof req.headers['stripe-signature'] === 'string') headers.set('stripe-signature', req.headers['stripe-signature'])
      if (typeof req.headers.authorization === 'string') headers.set('authorization', req.headers.authorization)
      if (typeof req.headers.cookie === 'string') headers.set('cookie', req.headers.cookie)
      if (typeof req.headers['cf-connecting-ip'] === 'string') headers.set('cf-connecting-ip', req.headers['cf-connecting-ip'])
      if (typeof req.headers['x-forwarded-for'] === 'string') headers.set('x-forwarded-for', req.headers['x-forwarded-for'])
      const request = new Request(`http://${req.headers.host ?? '127.0.0.1'}${url}`, {
        method,
        headers,
        body: method === 'GET' || method === 'HEAD' ? undefined : body,
      })
      const response = await handleApi(request, workerEnv())
      res.statusCode = response.status
      const setCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : []
      response.headers.forEach((value, key) => {
        if (key.toLowerCase() === 'set-cookie') return
        res.setHeader(key, value)
      })
      if (setCookies.length > 0) res.setHeader('set-cookie', setCookies)
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch (error) {
      res.statusCode = 500
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : 'api error' }))
    }
  })
}

export function apiDevPlugin(): Plugin {
  return {
    name: 'lumen-academy-api',
    configureServer(server) {
      mount(server.middlewares)
    },
    configurePreviewServer(server) {
      mount(server.middlewares)
    },
  }
}
