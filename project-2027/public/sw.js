/* PROJECT 2027 — service worker: instalação, abertura imediata, tela offline e notificações. */
const VERSION = "p27-v6";
/** A estrutura de abertura, guardada pelo app com a conta conectada (src/lib/client/opening.ts). Sem dados da pessoa. */
const OPENING_CACHE = "p27-abertura";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/badge-96.png"];
const MAX_STATIC_ENTRIES = 250;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("p27-") && k !== VERSION && k !== OPENING_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_STATIC_ENTRIES) return;
  await Promise.all(keys.slice(0, keys.length - MAX_STATIC_ENTRIES).map((k) => cache.delete(k)));
}

/*
 * Abertura imediata. Ao tocar no ícone, o celular fica com a tela vazia até a página chegar do servidor. Aqui a
 * estrutura do app aparece na hora, enquanto a página de verdade, pedida ao mesmo tempo, está a caminho:
 *
 *   1. o app é aberto: o pedido sai para o servidor e a estrutura guardada no aparelho é entregue;
 *   2. a estrutura pergunta em /abertura/pronta quando a resposta do servidor começou a chegar;
 *   3. ela se recarrega e recebe essa mesma resposta, com os cabeçalhos de segurança dela.
 *
 * Só na abertura: com uma janela à vista, a tela atual continua no lugar até a próxima ficar pronta.
 */
const KEEP_MS = 20000;
/** Endereço → resposta do servidor que espera a estrutura recarregar. Fica só na memória: tem dados da pessoa. */
const waiting = new Map();

function keep(address, response) {
  return new Promise((done) => {
    const entry = { response, done };
    waiting.set(address, entry);
    const expire = () =>
      setTimeout(() => {
        done();
        if (waiting.get(address) !== entry) return;
        waiting.delete(address);
        response.then((r) => r.body && r.body.cancel()).catch(() => undefined);
      }, KEEP_MS);
    response.then(expire, expire);
  });
}

/** Abertura: o ícone, um atalho, uma notificação ou o endereço digitado. Vindo de uma tela do site, não é. */
function comesFromOutside(request) {
  return !request.referrer.startsWith(`${self.location.origin}/`) || request.referrer === self.location.href;
}

async function openingPage(event, url) {
  if (!comesFromOutside(event.request)) return null;
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (windows.some((w) => w.id !== event.resultingClientId && w.visibilityState === "visible")) return null;
  const find = async (section) => (await caches.match(`/abertura/${section}.html`, { cacheName: OPENING_CACHE })) || null;
  // O endereço do site, com a conta conectada, leva à tela Hoje: vai direto, sem perguntar ao servidor.
  if (url.pathname === "/") return (await find("hoje")) && Response.redirect("/hoje", 307);
  const page = await find(url.pathname.split("/")[1]);
  if (!page) return null;
  // Um pedido só dele: o da navegação é cancelado pelo navegador quando a estrutura é entregue no seu lugar.
  const response = fetch(url.href, { redirect: "manual", credentials: "same-origin", headers: { Accept: event.request.headers.get("Accept") || "text/html" } });
  event.waitUntil(keep(url.pathname + url.search, response));
  return page;
}

const offlinePage = async () => (await caches.match(OFFLINE_URL)) || Response.error();

async function openPage(event, url) {
  const address = url.pathname + url.search;
  const kept = waiting.get(address);
  if (kept) {
    waiting.delete(address);
    kept.done();
    return kept.response.catch(offlinePage);
  }
  const opening = await openingPage(event, url).catch(() => null);
  // Páginas: sempre da rede (dados atualizados); sem conexão, mostra a tela offline.
  return opening || fetch(event.request).catch(offlinePage);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Arquivos estáticos com hash no nome: cache primeiro (nunca mudam).
  if (["/_next/static/", "/icons/", "/fonts/"].some((p) => url.pathname.startsWith(p))) {
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(cache.put(request, copy).then(() => trim(cache)));
        }
        return response;
      }),
    );
    return;
  }

  if (url.pathname === "/abertura/pronta") {
    const kept = waiting.get(url.searchParams.get("para"));
    const ready = kept ? kept.response.catch(() => undefined) : Promise.resolve();
    event.respondWith(ready.then(() => new Response(null, { status: 204 })));
    return;
  }

  if (request.mode === "navigate") event.respondWith(openPage(event, url));
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "PROJECT 2027";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      lang: "pt-BR",
      // "Adiar 30 min" (Android e computador; o iPhone não mostra ações em notificações da web).
      actions: data.snooze ? [{ action: "adiar", title: "Adiar 30 min" }] : [],
      data: { url: data.url || "/hoje", tag: data.tag || null },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.action === "adiar") {
    const n = event.notification;
    event.waitUntil(
      fetch("/api/push/snooze", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: n.title, body: n.body, url: (n.data && n.data.url) || "/hoje", tag: (n.data && n.data.tag) || null }),
      }).catch(() => undefined),
    );
    return;
  }
  const target = new URL((event.notification.data && event.notification.data.url) || "/hoje", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          return client.focus().then((c) => (c && "navigate" in c ? c.navigate(target) : c));
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});

// O navegador pode trocar a inscrição de push: renova e avisa o servidor.
self.addEventListener("pushsubscriptionchange", (event) => {
  const old = event.oldSubscription;
  const options = old && old.options ? old.options : null;
  if (!options || !options.applicationServerKey) return;
  event.waitUntil(
    self.registration.pushManager.subscribe(options).then((sub) =>
      fetch("/api/push/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ subscription: sub.toJSON(), previousEndpoint: old.endpoint }),
      }),
    ),
  );
});
