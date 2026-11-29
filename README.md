# Vidownloader

A clean, ad-free web app for downloading **direct video-file URLs** that the visitor owns or is authorized to save.

## What it does

- Accepts a direct, publicly reachable HTTP/HTTPS video-file URL.
- Downloads supported video files through a same-origin streaming API endpoint.
- Supports common video formats such as MP4, WebM, MOV, MKV, AVI and 3GP, subject to the source's response headers.
- Recognizes YouTube, Instagram and TikTok page links. The YouTube button opens YouTube Studio and its official upload-download instructions; social watch/post URLs are not treated as direct media files.
- Requires an explicit ownership/permission confirmation before a download.
- Has no accounts, ads, analytics SDKs, or saved download history.
- Includes responsive layouts, keyboard focus styles, reduced-motion support, and accessible status messages.

## Important platform limitation

This is **not** an arbitrary YouTube / Instagram / TikTok downloader. Their official interfaces do not provide a general public endpoint that converts any post URL into a downloadable video file. YouTube's terms restrict downloading except where the service permits it or the rights holder / law authorizes it. Instagram and TikTok provide account-authorized or creator-authorized workflows, not a universal downloader for every public post.

The app therefore detects those social links and directs people to the relevant platform's own save or export controls. For YouTube, the primary action opens YouTube Studio; YouTube's official help says only videos uploaded by the signed-in user can be downloaded as MP4 through Studio, while other users' videos cannot be downloaded using that feature. It does not scrape social pages, defeat access controls, remove DRM, or use unofficial extraction services.

## Run locally

Requirements: Node.js 20 or later and npm.

Install dependencies with npm install, then run npm run dev.

Vite starts the frontend on its local development URL. The /api endpoints are Vercel Functions; to test the complete app locally, use the Vercel CLI (vercel dev) after installing the project dependencies.

## Build

Run npm install followed by npm run build.

The static frontend is generated in dist/. The api/ directory contains the serverless functions.

## Deploy on Vercel

1. Import AHCoderCode/Vidownloader into Vercel.
2. Use Node.js 20 or later.
3. Keep the Vite build command as npm run build and the output directory as dist (also defined in vercel.json).
4. Deploy. No API keys or environment variables are required for the direct-file workflow.

Health check: /api/health

## Download endpoint safeguards

GET /api/download?rights=1&url=<encoded-direct-file-url>:

- Requires the rights=1 confirmation flag.
- Allows HTTP/HTTPS only; rejects custom ports, credential-bearing URLs, localhost, private/reserved IPv4 addresses and IPv6 destinations.
- Resolves hostnames and pins the outbound request to a validated public IPv4 address.
- Revalidates each redirect, blocks HTTPS-to-HTTP downgrade redirects, and limits redirects.
- Blocks known social-platform domains and common media CDN domains.
- Accepts video MIME types, or a generic binary MIME type when the URL filename has a supported video extension.
- Streams the file instead of buffering it in the function and enforces a 100 MB maximum, including when the origin omits Content-Length.
- Uses a short upstream request timeout and does not forward browser cookies or authorization headers to the source.

The source server must allow a direct unauthenticated request and return a supported video file. Private links, account-gated content, streaming playlists, DRM-protected content, social post pages, and cloud-drive preview pages are not supported.

## Project structure

- src/App.jsx — user interface and download workflow
- src/styles.css — responsive visual system
- api/download.js — validated, size-limited video proxy
- api/health.js — deployment health check
- vercel.json — Vercel/Vite build configuration

## Scope and reliability

No web application can guarantee that every external host will remain available or that every URL will work. Source servers may block requests, expire links, return unsupported formats, or impose their own limits. The interface reports these failures without claiming an unsupported platform link can be downloaded.