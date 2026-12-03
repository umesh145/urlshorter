# Snip

Snip turns long HTTP and HTTPS URLs into short, shareable links. Open a generated link to be redirected to its original destination.

## Run locally

Requires Node.js 18 or newer.

```sh
npm start
```

Visit [http://localhost:3000](http://localhost:3000). Set the `PORT` environment variable to use a different port.

Short links are stored in `data/urls.json` and remain available after restarting the app. Set `URLS_FILE` to change the storage location.

## Test

```sh
npm test
```
