/* Generated at release time. Only app files are cached; the ledger lives in local storage. */
'use strict';

const version = 'd4a763b3bbfd29e4';
const prefix = 'xunqi-offline-';
const name = prefix + version;
const base = new URL(self.registration.scope);
const local = path => new URL(path, base).href;
const home = local('./');
const paths = [
  'manifest.webmanifest', 'app-icons/folio-180.png', 'app-icons/folio-192.png', 'app-icons/folio-512.png'
];
const files = new Set(paths.map(local));
const isBundle = response => response.ok && /^text\/html\b/i.test(response.headers.get('Content-Type') || '');
let filling;

async function prepare() {
  const cache = await caches.open(name);
  const cached = await Promise.all([home, ...files].map(url => cache.match(url)));
  if (cached.every(Boolean)) return true;
  if (!filling) {
    filling = (async () => {
      const bundle = await fetch(local('app-offline.html'), {cache:'reload'});
      const marker = '<meta name="folio-offline-bundle" content="' + version + '">';
      if (!isBundle(bundle)) throw new Error('Missing offline bundle');
      const html = await bundle.text();
      if (!html.includes(marker)) throw new Error('Mismatched offline bundle');
      const icons = await Promise.all([...files].map(async url => {
        const response = await fetch(url, {cache:'reload'});
        const type = response.headers.get('Content-Type') || '';
        if (!response.ok || (url.endsWith('.png') && !type.startsWith('image/png')) ||
            (url.endsWith('.webmanifest') && !type.includes('json') && !type.includes('manifest'))) {
          throw new Error('Missing app asset');
        }
        return [url, response];
      }));
      await Promise.all(icons.map(([url,response])=>cache.put(url,response)));
      // Static hosting may redirect .html aliases. A navigation cannot use
      // a redirected cached response, so store the validated HTML as a page.
      await cache.put(home,new Response(html,{headers:{
        'Content-Type':'text/html; charset=utf-8',
        'Cache-Control':'no-store',
      }}));
      return true;
    })().finally(()=>{filling=undefined;});
  }
  return filling;
}

self.addEventListener('install', event=>event.waitUntil(prepare().then(()=>self.skipWaiting())));
self.addEventListener('activate', event=>event.waitUntil((async()=>{
  await self.clients.claim();
  const keys = await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith(prefix) && key!==name).map(key=>caches.delete(key)));
})()));

self.addEventListener('message', event=>{
  if (event.data?.type!=='folio:offline' || !event.ports[0]) return;
  event.waitUntil(prepare().then(
    ()=>event.ports[0].postMessage({ready:true}),
    ()=>event.ports[0].postMessage({ready:false})
  ));
});

async function navigate(request) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),3000);
  try {
    const live = await fetch(request,{signal:controller.signal,cache:'no-store'});
    if (isBundle(live) && (await live.clone().text()).includes('<meta name="folio-build" content=')) return live;
  } catch {
    // Flight mode and captive connections fall back to the same installed release.
  } finally {
    clearTimeout(timer);
  }
  return await caches.match(home, {cacheName:name}) || await caches.match(home) ||
    new Response('循期尚未准备好离线使用。连接网络后打开一次循期再试。', {status:503, headers:{'Content-Type':'text/plain; charset=utf-8'}});
}

self.addEventListener('fetch', event=>{
  const request=event.request;
  if (request.method!=='GET') return;
  const url=new URL(request.url);
  if (url.origin!==base.origin) return;
  if (request.mode==='navigate' && [base.pathname,base.pathname+'index.html'].includes(url.pathname)) {
    event.respondWith(navigate(request));
  } else if (files.has(url.href)) {
    event.respondWith((async()=>await caches.match(url.href,{cacheName:name}) || fetch(request))());
  }
});
