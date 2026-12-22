// Web Worker de la demo: corre la API de FastAPI con Pyodide (Python en WebAssembly).
//
// La app le manda cada petición HTTP como mensaje y el worker la entrega a la app ASGI
// mediante `app/demo.py`. La base es SQLite en memoria, sembrada al arrancar.
// `scripts/build-demo.mjs` copia este archivo a public/demo/ junto con Pyodide.

const base = new URL('./', self.location.href);
const at = (path) => new URL(path, base).href;

const post = (message) => self.postMessage(message);

let handle = null;
const ready = boot();
// Las peticiones se atienden una por una: la base en memoria usa una sola conexión.
let queue = ready.catch(() => {});

async function boot() {
  try {
    post({ type: 'progress', step: 'runtime' });
    const manifest = await (await fetch(at('manifest.json'), { cache: 'no-cache' })).json();
    const { loadPyodide } = await import(at('pyodide/pyodide.mjs'));
    const pyodide = await loadPyodide({ indexURL: at('pyodide/') });

    post({ type: 'progress', step: 'packages' });
    await pyodide.loadPackage(manifest.packages, { messageCallback: () => {} });
    await pyodide.loadPackage(
      manifest.wheels.map((file) => at(`wheels/${file}`)),
      { messageCallback: () => {} },
    );

    post({ type: 'progress', step: 'api' });
    const api = await (await fetch(at(`api.zip?v=${manifest.build}`))).arrayBuffer();
    pyodide.unpackArchive(api, 'zip', { extractDir: '/home/pyodide/api' });
    pyodide.runPython("import sys; sys.path.insert(0, '/home/pyodide/api')");
    const demo = pyodide.pyimport('app.demo');

    post({ type: 'progress', step: 'data' });
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    demo.boot(secret);
    handle = demo.handle;
    post({ type: 'ready' });
  } catch (error) {
    post({ type: 'error', message: `No se pudo arrancar la API: ${error?.message ?? error}` });
    throw error;
  }
}

async function answer({ id, method, path, headers, body }) {
  try {
    const raw = await handle(method, path, JSON.stringify(headers ?? {}), body ?? null);
    const { status, body: text } = JSON.parse(raw);
    post({ type: 'response', id, status, body: text });
  } catch (error) {
    console.error(error);
    post({
      type: 'response',
      id,
      status: 500,
      body: JSON.stringify({ detail: 'La API de la demo tuvo un error inesperado.' }),
    });
  }
}

self.onmessage = (event) => {
  const message = event.data;
  if (message?.type !== 'request') return;
  queue = queue.then(() => answer(message));
};
