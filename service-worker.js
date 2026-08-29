const CACHE_NAME = "resqnet-v13";

const FILES_TO_CACHE = [
    "./",
    "./index.html",
    "./style.css",
    "./script.js",
    "./manifest.json",
    "/",
    "/user/help",
    "/survival-map",
    "/how-it-works",
    "/static/resqnet.css",
    "/static/common.js",
    "/static/user.js",
    "/static/maps.js"
];


/* =========================================================
   INSTALL
   ========================================================= */

self.addEventListener(
    "install",
    function (event) {

        console.log(
            "RESQNET Service Worker: Installing..."
        );

        event.waitUntil(

            caches.open(CACHE_NAME)
                .then(
                    function (cache) {

                        return cache.addAll(
                            FILES_TO_CACHE
                        );

                    }
                )

        );

        self.skipWaiting();

    }
);


/* =========================================================
   ACTIVATE
   ========================================================= */

self.addEventListener(
    "activate",
    function (event) {

        console.log(
            "RESQNET Service Worker: Activated."
        );

        event.waitUntil(

            caches.keys()
                .then(
                    function (cacheNames) {

                        return Promise.all(

                            cacheNames
                                .filter(
                                    function (cacheName) {

                                        return (
                                            cacheName !==
                                            CACHE_NAME
                                        );

                                    }
                                )
                                .map(
                                    function (cacheName) {

                                        return caches.delete(
                                            cacheName
                                        );

                                    }
                                )

                        );

                    }
                )

        );

        self.clients.claim();

    }
);


/* =========================================================
   FETCH
   ========================================================= */

self.addEventListener(
    "fetch",
    function (event) {

        if (event.request.method !== "GET") {
            return;
        }

        const requestUrl = new URL(event.request.url);
        // API responses stay network-only so private incident data and live
        // state are not written into the application-shell cache.
        if (requestUrl.pathname.startsWith("/api/")) {
            return;
        }

        event.respondWith(

            caches.match(
                event.request
            )
            .then(
                function (cachedResponse) {

                    if (cachedResponse) {

                        return cachedResponse;

                    }

                    return fetch(event.request)
                        .then(function (networkResponse) {
                            if (networkResponse && networkResponse.ok && requestUrl.origin === self.location.origin) {
                                const copy = networkResponse.clone();
                                caches.open(CACHE_NAME).then(function (cache) {
                                    cache.put(event.request, copy);
                                });
                            }
                            return networkResponse;
                        });

                }
            )
            .catch(
                function () {

                    return caches.match(
                        "./index.html"
                    );

                }
            )

        );

    }
);
