interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

const API_ROUTES: Array<{ prefix: string; origin: string }> = [
  { prefix: '/api/oura/', origin: 'https://api.ouraring.com' },
  { prefix: '/api/google-oauth/', origin: 'https://oauth2.googleapis.com' },
  { prefix: '/api/google-health/', origin: 'https://health.googleapis.com' },
];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const route = API_ROUTES.find((r) => url.pathname.startsWith(r.prefix));

    if (!route) {
      return env.ASSETS.fetch(request);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204 });
    }

    const upstreamPath = url.pathname.slice(route.prefix.length);
    const targetUrl = `${route.origin}/${upstreamPath}${url.search}`;

    const headers = new Headers();
    for (const name of ['authorization', 'content-type', 'accept']) {
      const val = request.headers.get(name);
      if (val) headers.set(name, val);
    }

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
    });

    const respHeaders = new Headers();
    const contentType = upstream.headers.get('content-type');
    if (contentType) respHeaders.set('content-type', contentType);
    respHeaders.set('cache-control', 'no-store');

    return new Response(upstream.body, {
      status: upstream.status,
      headers: respHeaders,
    });
  },
};
