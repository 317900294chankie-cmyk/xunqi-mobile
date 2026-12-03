/* Generated at release time. Only app files are cached; the ledger lives in local storage. */
'use strict';

const version = '895402176068f537';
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
  if (await cache.match(home)) return true;
  if (!filling) {
    filling = (async () => {
      const bundle = await fetch(local('app-offline.html'), {cache:'reload'});
      const marker = '<meta name="folio-offline-bundle" content="' + version + '">';
      if (!isBundle(bundle)) throw new Error('Missing offline bundle');
      const html = await bundle.text();
      if (!html.includes(marker)) throw new Error('Mismatched offline bundle');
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
    ()=>event.ports[0].postMessage({ready:true,version}),
    ()=>event.ports[0].postMessage({ready:false})
  ));
});

async function navigate(request) {
  // Start from disk, including a cold Home Screen launch. Service-worker
  // registration handles releases independently of the navigation request.
  const installed = await caches.match(home,{cacheName:name}) || await caches.match(home);
  if (installed) return installed;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),3000);
  try {
    const live=await fetch(request,{signal:controller.signal,cache:'no-store'});
    if (isBundle(live) && (await live.clone().text()).includes('<meta name="folio-build" content=')) {
      return live;
    }
  } catch {
    // If iOS evicted the offline snapshot, show an explicit recovery message.
  } finally {clearTimeout(timer);}
  return new Response('循期需要联网准备离线资源。请联网打开主屏幕上的循期，等待「设置 → 离线使用」显示已就绪。', {
    status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}
  });
}

self.addEventListener('fetch', event=>{
  const request=event.request;
  if (request.method!=='GET') return;
  const url=new URL(request.url);
  if (url.origin!==base.origin) return;
  if (request.mode==='navigate' && [base.pathname,base.pathname+'index.html'].includes(url.pathname)) {
    event.respondWith(navigate(request));
  } else if (files.has(url.href)) {
    event.respondWith((async()=>{
      const cache=await caches.open(name);
      const installed=await cache.match(url.href);
      if(installed)return installed;
      const response=await fetch(request);
      if(response.ok)await cache.put(url.href,response.clone()).catch(()=>{});
      return response;
    })());
  }
});
