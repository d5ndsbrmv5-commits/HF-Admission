"use strict";
// Versioned local app shell. Only these static source assets are cached.
const PREFIX="cardiology-calculator:"+self.registration.scope+":";
const CACHE=PREFIX+"v1.2.0";
const names=["./","./index.html","./style.css","./calculator.js","./app.js","./manifest.webmanifest","./icon-192.png","./icon-512.png"];
const urls=names.map(name=>new URL(name,self.registration.scope).href);
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(urls.map(url=>new Request(url,{cache:"reload"})))).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())
      if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET"||!urls.includes(event.request.url))return;
  // No runtime cache of inputs, URLs, or other resources.
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const cached=await cache.match(event.request.url);
    return cached||fetch(event.request);
  })());
});
