import { useMemo, useState } from "react";

const PLATFORM_INFO = {
  YouTube: {
    domain: "youtube.com",
    description: "Use YouTube's own download options where available. For videos you uploaded, download the original from YouTube Studio.",
    action: "Open YouTube",
    href: "https://www.youtube.com/"
  },
  Instagram: {
    domain: "instagram.com",
    description: "For a public Reel where the creator allows downloads, open the Reel in Instagram and use Share → Download. Private or download-disabled posts are not available through that feature.",
    action: "Open this post",
    href: "https://www.instagram.com/"
  },
  TikTok: {
    domain: "tiktok.com",
    description: "Use Save video when the creator has enabled it, or request an export of your own account data through TikTok.",
    action: "Open TikTok",
    href: "https://www.tiktok.com/"
  }
};

function detectPlatform(value) {
  try {
    const host = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com")) return "YouTube";
    if (host === "instagram.com" || host.endsWith(".instagram.com")) return "Instagram";
    if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "TikTok";
  } catch {
    return null;
  }
  return null;
}

function BrandIcon() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 36 36" fill="none">
        <rect x="2" y="2" width="32" height="32" rx="11" fill="url(#brand-gradient)" />
        <path d="M15 10.5L25 18L15 25.5V10.5Z" fill="white" />
        <path d="M9.5 11.5V24.5" stroke="white" strokeWidth="2.2" strokeLinecap="round" opacity=".62" />
        <defs>
          <linearGradient id="brand-gradient" x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8C7CFF" />
            <stop offset="1" stopColor="#4D9BFF" />
          </linearGradient>
        </defs>
      </svg>
    </span>
  );
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M10 13.5L14 9.5M8.2 15.3L6.8 16.7a3.2 3.2 0 004.5 4.5l3.1-3.1a3.2 3.2 0 000-4.5M15.8 8.7l1.4-1.4a3.2 3.2 0 00-4.5-4.5L9.6 5.9a3.2 3.2 0 000 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3.75v11.5m0 0l4-4m-4 4l-4-4M4.75 16.5v2.25A1.5 1.5 0 006.25 20.25h11.5a1.5 1.5 0 001.5-1.5V16.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5l4.2 4.2L19.5 6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ArrowUpRight() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M5 15L15 5M6 5h9v9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PlatformMark({ name }) {
  const letters = { YouTube: "▶", Instagram: "◎", TikTok: "♪" };
  return <span className={"platform-mark platform-" + name.toLowerCase()} aria-hidden="true">{letters[name]}</span>;
}

function App() {
  const [sourceUrl, setSourceUrl] = useState("");
  const [hasPermission, setHasPermission] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [status, setStatus] = useState({ kind: "", message: "" });
  const [downloadCount, setDownloadCount] = useState(0);
  const detectedPlatform = useMemo(() => detectPlatform(sourceUrl), [sourceUrl]);

  function handleUrlChange(event) {
    setSourceUrl(event.target.value);
    setStatus({ kind: "", message: "" });
  }

  async function handleDownload(event) {
    event.preventDefault();
    setStatus({ kind: "", message: "" });

    const cleanUrl = sourceUrl.trim();
    if (!cleanUrl) {
      setStatus({ kind: "error", message: "Paste a direct video-file link to get started." });
      return;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(cleanUrl);
      if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") throw new Error("scheme");
    } catch {
      setStatus({ kind: "error", message: "Enter a complete link beginning with https:// or http://." });
      return;
    }

    const platform = detectPlatform(cleanUrl);
    if (platform) {
      setStatus({ kind: "notice", message: platform + " links cannot be downloaded through this tool. " + PLATFORM_INFO[platform].description });
      return;
    }

    if (!hasPermission) {
      setStatus({ kind: "error", message: "Please confirm that you own this video or have permission to download it." });
      return;
    }

    setIsDownloading(true);
    try {
      const endpoint = "/api/download?rights=1&url=" + encodeURIComponent(cleanUrl);
      const response = await fetch(endpoint, {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "video/*, application/json" }
      });

      if (!response.ok) {
        let message = "The download could not be started. Check the link and try again.";
        try {
          const data = await response.json();
          if (data && data.error) message = data.error;
        } catch {
          // Keep the friendly fallback message.
        }
        throw new Error(message);
      }

      const contentType = (response.headers.get("content-type") || "").toLowerCase();
      if (contentType.includes("application/json")) {
        const data = await response.json();
        throw new Error(data.error || "The source did not return a video file.");
      }

      const videoBlob = await response.blob();
      if (!videoBlob.size) throw new Error("The source returned an empty file.");

      const disposition = response.headers.get("content-disposition") || "";
      const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i);
      const plainName = disposition.match(/filename="?([^";]+)"?/i);
      let filename = "video.mp4";
      try {
        if (encodedName) filename = decodeURIComponent(encodedName[1]);
        else if (plainName) filename = plainName[1];
      } catch {
        filename = "video.mp4";
      }

      const objectUrl = URL.createObjectURL(videoBlob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);

      setDownloadCount((count) => count + 1);
      setStatus({ kind: "success", message: "Your download is ready: " + filename });
    } catch (error) {
      setStatus({ kind: "error", message: error.message || "Something went wrong. Please try again." });
    } finally {
      setIsDownloading(false);
    }
  }

  const activePlatformInfo = detectedPlatform ? PLATFORM_INFO[detectedPlatform] : null;

  return (
    <div className="app-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />

      <header className="topbar">
        <a className="brand" href="/" aria-label="Vidownloader home">
          <BrandIcon />
          <span>vi<span className="brand-accent">downloader</span></span>
        </a>
        <nav className="top-nav" aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#supported-links">Supported links</a>
        </nav>
        <div className="header-status"><span className="status-dot" /> Free · No ads</div>
      </header>

      <main>
        <section className="hero-section">
          <div className="hero-content">
            <div className="eyebrow"><span className="eyebrow-spark">✦</span> A simpler way to save videos</div>
            <h1>Your videos.<br /><span>Saved simply.</span></h1>
            <p className="hero-copy">One clean place for direct video downloads. No account, no pop-ups, no clutter — just the link and the file.</p>

            <div className="download-panel">
              <div className="panel-heading">
                <div className="panel-icon"><LinkIcon /></div>
                <div>
                  <strong>Paste your video link</strong>
                  <span>Use a direct link to a video file you can access.</span>
                </div>
              </div>

              <form onSubmit={handleDownload} noValidate>
                <label className="url-input-wrap" htmlFor="video-url">
                  <span className="input-link-icon"><LinkIcon /></span>
                  <input
                    id="video-url"
                    type="url"
                    inputMode="url"
                    autoComplete="url"
                    spellCheck="false"
                    placeholder="https://example.com/my-video.mp4"
                    value={sourceUrl}
                    onChange={handleUrlChange}
                    aria-label="Direct video file URL"
                  />
                  {sourceUrl && (
                    <button className="clear-input" type="button" onClick={() => { setSourceUrl(""); setStatus({ kind: "", message: "" }); }} aria-label="Clear link">×</button>
                  )}
                </label>

                {detectedPlatform && activePlatformInfo && (
                  <>
                    <div className="platform-detected">
                      <PlatformMark name={detectedPlatform} />
                      <span><strong>{detectedPlatform} link detected.</strong> This link needs the platform's own save or export feature.</span>
                      <a href={sourceUrl} target="_blank" rel="noreferrer">Open this post <ArrowUpRight /></a>
                    </div>
                    {detectedPlatform === "Instagram" && (
                      <a className="instagram-export-link" href="https://help.instagram.com/181231772500920" target="_blank" rel="noreferrer">
                        Export your own Instagram videos <ArrowUpRight />
                      </a>
                    )}
                  </>
                )}

                <label className="permission-check">
                  <input type="checkbox" checked={hasPermission} onChange={(event) => setHasPermission(event.target.checked)} />
                  <span className="custom-check"><CheckIcon /></span>
                  <span>I own this video or have permission to download it.</span>
                </label>

                <button className="download-button" type="submit" disabled={isDownloading}>
                  {isDownloading ? (
                    <><span className="button-spinner" /> Preparing download…</>
                  ) : (
                    <><DownloadIcon /> Download video <span className="button-arrow">→</span></>
                  )}
                </button>
              </form>

              {status.message && (
                <div className={"status-message status-" + status.kind} role="status" aria-live="polite">
                  <span className="status-icon">{status.kind === "success" ? "✓" : status.kind === "notice" ? "i" : "!"}</span>
                  <span>{status.message}</span>
                </div>
              )}

              <div className="panel-footnote">
                <span><span className="tiny-lock">◆</span> Links are processed only to deliver your download.</span>
                <span>Up to 100 MB per file</span>
              </div>
            </div>

            <div className="trust-row">
              <span><i className="trust-check">✓</i> No sign-up</span>
              <span><i className="trust-check">✓</i> No ads</span>
              <span><i className="trust-check">✓</i> No download history stored</span>
            </div>
          </div>

          <div className="hero-visual" aria-hidden="true">
            <div className="visual-orbit orbit-a" />
            <div className="visual-orbit orbit-b" />
            <div className="visual-glow" />
            <div className="video-card">
              <div className="video-card-top">
                <span className="video-card-dot" /><span className="video-card-dot" /><span className="video-card-dot" />
                <span className="video-card-label">YOUR FILE</span>
              </div>
              <div className="video-preview">
                <div className="preview-grid" />
                <div className="preview-play"><svg viewBox="0 0 24 24"><path d="M8 5.5L19 12L8 18.5V5.5Z" fill="currentColor" /></svg></div>
                <div className="preview-shape shape-one" />
                <div className="preview-shape shape-two" />
              </div>
              <div className="file-info">
                <div className="file-type">MP4</div>
                <div className="file-lines"><span /><span /></div>
                <div className="file-check"><CheckIcon /></div>
              </div>
              <div className="download-progress"><span /></div>
              <div className="download-complete"><span>✓</span> Ready to save</div>
            </div>
            <div className="floating-tag tag-one"><span className="tag-icon">✦</span> Clean & simple</div>
            <div className="floating-tag tag-two"><span className="tag-icon tag-lock">◇</span> No account needed</div>
          </div>
        </section>

        <section className="platform-section" id="supported-links">
          <div className="section-kicker">LINK COMPATIBILITY</div>
          <div className="section-heading-row">
            <div>
              <h2>Know what works.</h2>
              <p>We’ll tell you clearly before you start.</p>
            </div>
            <span className="compatibility-note"><span className="status-dot" /> Honest compatibility</span>
          </div>

          <div className="platform-grid">
            <article className="platform-card direct-card">
              <div className="platform-card-top"><span className="direct-icon"><DownloadIcon /></span><span className="availability available">Supported</span></div>
              <h3>Direct video links</h3>
              <p>Publicly reachable MP4, WebM, MOV and other supported video files.</p>
              <span className="card-detail">Download through a secure proxy</span>
            </article>
            {Object.entries(PLATFORM_INFO).map(([name, info]) => (
              <article className="platform-card" key={name}>
                <div className="platform-card-top"><PlatformMark name={name} /><span className="availability limited">Platform only</span></div>
                <h3>{name}</h3>
                <p>{info.description}</p>
                <a className="platform-link" href={info.href} target="_blank" rel="noreferrer">Open {name} <ArrowUpRight /></a>
              </article>
            ))}
          </div>
          <p className="platform-disclaimer">Social platforms control how their content can be saved. Vidownloader does not bypass their access controls or turn public post links into unauthorized file downloads.</p>
        </section>

        <section className="how-section" id="how-it-works">
          <div className="section-kicker">MADE TO BE SIMPLE</div>
          <h2>Three steps. That's it.</h2>
          <p className="how-intro">No extensions, confusing settings, or account creation.</p>
          <div className="steps-grid">
            <div className="step-card"><span className="step-number">01</span><div className="step-icon"><LinkIcon /></div><h3>Copy a direct link</h3><p>Get a direct video-file URL from a source you own or are allowed to use.</p></div>
            <div className="step-card"><span className="step-number">02</span><div className="step-icon"><CheckIcon /></div><h3>Confirm permission</h3><p>Confirm that you have the right to save the video, then start the download.</p></div>
            <div className="step-card"><span className="step-number">03</span><div className="step-icon"><DownloadIcon /></div><h3>Save your file</h3><p>Your browser receives the video file, ready to save on your device.</p></div>
          </div>
        </section>

        <section className="privacy-strip">
          <div className="privacy-icon"><CheckIcon /></div>
          <div><strong>Designed with privacy in mind.</strong><p>No accounts, ad trackers, or stored download history. Your link is used to fetch the file you request.</p></div>
          <span className="privacy-badge">NO ADS. NO TRACKERS.</span>
        </section>
      </main>

      <footer className="footer">
        <a className="brand footer-brand" href="/"><BrandIcon /><span>vi<span className="brand-accent">downloader</span></span></a>
        <span className="footer-copy">A small tool for videos you're allowed to save.</span>
        <span className="footer-right">Built to be simple <span>✦</span></span>
      </footer>
    </div>
  );
}

export default App;