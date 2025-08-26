// server-bacon.js
const http = require("http");
const https = require("https");
const { URL } = require("url");
const Bacon = require("baconjs");

const PORT = 3000;

// Normalize query addresses into an array
function normalizeCandidates(raw) {
    if (!raw) return [];
    const arr = Array.isArray(raw) ? raw : [raw];
    return arr.filter(Boolean);
}

// Extract the first <title>...</title>
function firstTitle(html) {
    const m = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
    return m ? m[1].trim() : null;
}

// Fetch HTML with redirect support
function getOnce(urlString) {
    return new Promise((resolve, reject) => {
        const client = urlString.startsWith("https:") ? https : http;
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
                return resolve(getOnce(redirected)); // follow redirect
            }
            if (res.statusCode !== 200) {
                res.resume();
                return reject(new Error("Status " + res.statusCode));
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

// Try http:// and https:// in order
function resolveTitle(rawAddress) {
    const attempts = [
        rawAddress.startsWith("http") ? rawAddress : "http://" + rawAddress,
        rawAddress.startsWith("http") ? null : "https://" + rawAddress,
    ].filter(Boolean);

    return Bacon.fromPromise(getOnce(attempts[0]))
        .flatMapError(() =>
            attempts[1]
                ? Bacon.fromPromise(getOnce(attempts[1]))
                : Bacon.once(null)
        )
        .map((html) => ({
            address: rawAddress,
            title: html ? firstTitle(html) || null : null,
        }))
        .flatMapError(() => Bacon.once({ address: rawAddress, title: null }));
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
    if (addresses.length === 0) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(`<html><head></head><body><ul>
<h1> Following are the titles of given websites: </h1>
</ul></body></html>`);
    }

    // Create a stream of all resolved titles
    const streams = addresses.map((addr) => resolveTitle(addr));
    const combined = Bacon.zipAsArray(streams);

    combined.onValue((results) => {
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
    });

    combined.onError((err) => {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Internal Error: " + err.message);
    });
});

server.listen(PORT, () => {
    console.log(`Bacon.js server listening on http://localhost:${PORT}`);
});
