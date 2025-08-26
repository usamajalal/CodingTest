// server-rxjs.js
const http = require("http");
const https = require("https");
const { URL } = require("url");
const { from, of, forkJoin } = require("rxjs");
const { mergeMap, map, catchError } = require("rxjs/operators");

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
function getOnce(urlString) {
    return new Promise((resolve, reject) => {
        let client = urlString.startsWith("https:") ? https : http;
        const req = client.get(urlString, { timeout: 5000 }, (res) => {
            if (
                res.statusCode >= 300 &&
                res.statusCode < 400 &&
                res.headers.location
            ) {
                const redirected = new URL(
                    res.headers.location,
                    urlString
                ).toString();
                res.resume();
                return resolve(getOnce(redirected));
            }
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error("Non-200: " + res.statusCode));
            }
            let data = "";
            res.setEncoding("utf8");
            res.on("data", (chunk) => (data += chunk));
            res.on("end", () => resolve(data));
        });
        req.on("timeout", () => req.destroy(new Error("Timeout")));
        req.on("error", reject);
    });
}

function resolveTitle$(rawAddress) {
    const attempts = [
        rawAddress.startsWith("http") ? rawAddress : "http://" + rawAddress,
        rawAddress.startsWith("http") ? null : "https://" + rawAddress,
    ].filter(Boolean);

    // Try http then https with RxJS
    return from(getOnce(attempts[0])).pipe(
        catchError(() => (attempts[1] ? from(getOnce(attempts[1])) : of(null))),
        map((html) => ({
            address: rawAddress,
            title: html ? firstTitle(html) || null : null,
        }))
    );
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
    const streams = addresses.map((a) => resolveTitle$(a));

    forkJoin(streams).subscribe({
        next(results) {
            const items = results
                .map(
                    (r) =>
                        `<li> ${r.address} - ${
                            r.title ? `"${r.title}"` : "NO RESPONSE"
                        } </li>`
                )
                .join("\n");
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
            res.end(`<html><head></head><body><ul>
<h1> Following are the titles of given websites: </h1>
${items}
</ul></body></html>`);
        },
        error(err) {
            res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("Internal Error: " + err.message);
        },
    });
});

server.listen(PORT, () => {
    console.log(`RxJS server listening on http://localhost:${PORT}`);
});
