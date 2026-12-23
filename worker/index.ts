import { handleApi, type ApiEnv } from '../src/server/handler'
import { httpsRedirect, withCors } from '../src/server/http'

export interface Env extends ApiEnv {
  ASSETS?: { fetch: (request: Request) => Promise<Response> }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const redirected = httpsRedirect(request, env)
    if (redirected) return redirected
    const url = new URL(request.url)
    const response = url.pathname.startsWith('/api/')
      ? await handleApi(request, env)
      : env.ASSETS
        ? await env.ASSETS.fetch(request)
        : new Response('Not found', { status: 404 })
    return withCors(response, request, env)
  },
}
