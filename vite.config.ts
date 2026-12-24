import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Dev only: serve api/greeting.ts like the Vercel function, so `?g=` links work with `npm run dev`. */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    apply: 'serve',
    configureServer(server) {
      Object.assign(process.env, loadEnv(server.config.mode, process.cwd(), ''));
      server.middlewares.use('/api/greeting', async (req, res) => {
        const mod = (await server.ssrLoadModule('/api/greeting.ts')) as { GET: (r: Request) => Promise<Response> };
        const response = await mod.GET(new Request(`http://localhost/api/greeting${req.url ?? ''}`));
        res.statusCode = response.status;
        response.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await response.text());
      });
      server.middlewares.use('/api/usdz-relay', async (req, res) => {
        const mod = (await server.ssrLoadModule('/api/usdz-relay.ts')) as {
          GET: (r: Request) => Promise<Response>;
          POST: (r: Request) => Promise<Response>;
        };
        const method = (req.method ?? 'GET').toUpperCase();
        const url = `http://localhost/api/usdz-relay${req.url ?? ''}`;
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (typeof v === 'string') headers.set(k, v);
        }
        let body: Uint8Array | undefined;
        if (method === 'POST') {
          const maxBytes = 4 * 1024 * 1024;
          const chunks: Buffer[] = [];
          let received = 0;
          for await (const chunk of req) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            received += buf.byteLength;
            if (received > maxBytes) {
              res.statusCode = 413;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: 'too-large', message: `USDZ exceeds the ${maxBytes} byte HTTPS relay limit.` }));
              return;
            }
            chunks.push(buf);
          }
          body = new Uint8Array(Buffer.concat(chunks));
        }
        const request = new Request(url, { method, headers, body: body ? (body.buffer as ArrayBuffer) : undefined });
        const response = method === 'POST' ? await mod.POST(request) : await mod.GET(request);
        res.statusCode = response.status;
        response.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(Buffer.from(await response.arrayBuffer()));
      });
    },
  };
}

export default defineConfig({
  plugins: [devApi()],
  build: {
    // Three.js alone is ~500 kB minified; it is lazy-loaded only by the player route.
    chunkSizeWarningLimit: 700,
  },
});
