interface PagesContext {
  request: Request;
  params: { path?: string | string[] };
}

const UPSTREAM_ORIGIN = 'https://health.googleapis.com';

export async function onRequest({ request, params }: PagesContext): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  const url = new URL(request.url);
  const rawPath = Array.isArray(params.path) ? params.path.join('/') : (params.path ?? '');
  const targetUrl = `${UPSTREAM_ORIGIN}/${rawPath}${url.search}`;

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
}
