// server-callbacks.js
const http = require("http");
const https = require("https");
const { URL } = require("url");

const PORT = 3000;

function normalizeCandidates(raw) {
    if (!raw) return [];
    const arr = Array.isArray(raw) ? raw : [raw];
    return arr.filter(Boolean);
}

function firstTitle(html) {
    const m = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
    return m ? m[1].trim() : null;
}

function tryGet(urlString, cb) {
    // urlString must include protocol
    let client = urlString.startsWith("https:") ? https : http;
    const req = client.get(urlString, { timeout: 5000 }, (res) => {
        if (
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location
        ) {
            // follow one redirect (simple)
            const redirected = new URL(
                res.headers.location,
                urlString
            ).toString();
            res.resume(); // discard
            return tryGet(redirected, cb);
        }
        if (res.statusCode !== 200) {
            res.resume();
            return cb(new Error("Non-200 status: " + res.statusCode));
        }
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => cb(null, data));
    });
    req.on("timeout", () => {
        req.destroy(new Error("Timeout"));
    });
    req.on("error", (err) => cb(err));
}

function resolveTitle(rawAddress, cb) {
    const attempts = [
        rawAddress.startsWith("http") ? rawAddress : "http://" + rawAddress,
        rawAddress.startsWith("http") ? null : "https://" + rawAddress,
    ].filter(Boolean);

    // Try in series (callbacks)
    let i = 0;
    function nextAttempt() {
        if (i >= attempts.length)
            return cb(null, { address: rawAddress, title: null });
        const candidate = attempts[i++];
        tryGet(candidate, (err, html) => {
            if (err || !html) return nextAttempt();
            const title = firstTitle(html);
            if (title) return cb(null, { address: rawAddress, title });
            // No title? still counts as failure per spec
            return cb(null, { address: rawAddress, title: null });
        });
    }
    nextAttempt();
}

const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (
        req.method !== "GET" &&
        !(url.pathname !== "/I/want/title" || url.pathname !== "/I/want/title/")
    ) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return void res.end("Not Found");
    }
    const addresses = normalizeCandidates(url.searchParams.getAll("address"));

    // If no addresses provided, still respond with the HTML shell and no items.
    if (addresses.length === 0) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`<html><head></head><body><ul>
<h1> Following are the titles of given websites: </h1>
</ul></body></html>`);
        return;
    }

    let pending = addresses.length;
    const results = new Array(addresses.length);

    addresses.forEach((addr, idx) => {
        resolveTitle(addr, (err, result) => {
            // err shouldn’t happen here, but handle anyway
            const title =
                result && result.title ? `"${result.title}"` : "NO RESPONSE";
            results[idx] = `<li> ${addr} - ${title} </li>`;
            if (--pending === 0) {
                res.writeHead(200, {
                    "Content-Type": "text/html; charset=utf-8",
                });
                res.end(`<html><head></head><body><ul>
<h1> Following are the titles of given websites: </h1>
${results.join("\n")}
</ul></body></html>`);
            }
        });
    });
});

server.listen(PORT, () => {
    console.log(`Callbacks server listening on http://localhost:${PORT}`);
});
