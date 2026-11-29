(function () {
  "use strict";

  function byId(id) { return document.getElementById(id); }

  function detectPlatform(value) {
    try {
      var host = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
      if (host === "youtu.be" || host === "youtube.com" || /\.youtube\.com$/.test(host)) return "YouTube";
      if (host === "instagram.com" || /\.instagram\.com$/.test(host)) return "Instagram";
      if (host === "tiktok.com" || /\.tiktok\.com$/.test(host)) return "TikTok";
    } catch (error) {
      return "";
    }
    return "";
  }

  function setStatus(kind, message) {
    var box = byId("download-status");
    box.className = "status-message status-" + kind;
    box.textContent = message;
    box.hidden = false;
  }

  function clearStatus() {
    var box = byId("download-status");
    box.textContent = "";
    box.hidden = true;
    box.className = "status-message";
  }

  function addExternalLink(parent, href, text) {
    var link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = text + " ↗";
    parent.appendChild(link);
  }

  function showPlatformGuidance(platform, url) {
    var host = byId("platform-guidance");
    host.innerHTML = "";
    host.hidden = false;

    var row = document.createElement("div");
    row.className = "platform-detected";

    var mark = document.createElement("span");
    mark.className = "platform-mark platform-" + platform.toLowerCase();
    mark.textContent = platform === "YouTube" ? "▶" : platform === "Instagram" ? "◎" : "♪";
    row.appendChild(mark);

    var text = document.createElement("span");
    text.textContent = platform === "YouTube"
      ? "YouTube link ready. This website cannot turn a watch page into an MP4 file."
      : platform + " link ready. Use the platform's permitted save or export options.";
    row.appendChild(text);

    addExternalLink(row, url, "Open this video");
    host.appendChild(row);

    if (platform === "YouTube") {
      var studio = document.createElement("div");
      studio.className = "instagram-export-link";
      addExternalLink(studio, "https://studio.youtube.com/", "Open YouTube Studio to download your own uploads");
      host.appendChild(studio);

      var youtubeHelp = document.createElement("div");
      youtubeHelp.className = "instagram-export-link";
      addExternalLink(youtubeHelp, "https://support.google.com/youtube/answer/56100", "YouTube download instructions");
      host.appendChild(youtubeHelp);
    }

    if (platform === "Instagram") {
      var help = document.createElement("div");
      help.className = "instagram-export-link";
      addExternalLink(help, "https://help.instagram.com/181231772500920", "Export your own Instagram videos");
      host.appendChild(help);
    }
  }

  function hidePlatformGuidance() {
    var host = byId("platform-guidance");
    host.innerHTML = "";
    host.hidden = true;
  }

  function setBusy(busy) {
    var button = byId("download-button");
    button.disabled = busy;
    button.innerHTML = busy
      ? '<span class="button-spinner" aria-hidden="true"></span> Starting download…'
      : '<span aria-hidden="true">↓</span> Download video <span class="button-arrow">→</span>';
  }

  function updateActionLabel(platform) {
    var button = byId("download-button");
    if (!button) return;
    if (platform === "YouTube") {
      button.innerHTML = '<span aria-hidden="true">↗</span> Open YouTube download options <span class="button-arrow">→</span>';
    } else {
      button.innerHTML = '<span aria-hidden="true">↓</span> Download video <span class="button-arrow">→</span>';
    }
  }

  function getFilename(response) {
    var value = response.headers.get("content-disposition") || "";
    var extended = value.match(/filename\*=UTF-8''([^;]+)/i);
    var ordinary = value.match(/filename="?([^";]+)"?/i);
    try {
      if (extended) return decodeURIComponent(extended[1]);
      if (ordinary) return ordinary[1];
    } catch (error) {
      return "video.mp4";
    }
    return "video.mp4";
  }

  function startDownload(url) {
    var endpoint = "/api/download?rights=1&url=" + encodeURIComponent(url);
    clearStatus();
    setBusy(true);

    // Let the browser handle the attachment response directly. This streams
    // large files to Downloads without buffering the complete video in JS.
    var anchor = document.createElement("a");
    anchor.href = endpoint;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    setStatus("notice", "The download was sent to your browser. Check your Downloads or the download notification.");
    window.setTimeout(function () { setBusy(false); }, 1200);
  }

  function init() {
    var form = byId("download-form");
    var input = byId("video-url");
    var clear = byId("clear-url");

    if (!form || !input) {
      document.body.insertAdjacentHTML("afterbegin",
        '<div style="padding:18px;margin:16px;border:1px solid #756df3;border-radius:12px;background:#242744;color:white;font:14px Arial">Vidownloader could not initialize its download form. Reload this page or open it in Chrome.</div>');
      return;
    }

    input.addEventListener("input", function () {
      clearStatus();
      clear.hidden = !input.value;
      var platform = detectPlatform(input.value.trim());
      updateActionLabel(platform);
      if (platform) showPlatformGuidance(platform, input.value.trim());
      else hidePlatformGuidance();
    });

    clear.addEventListener("click", function () {
      input.value = "";
      clear.hidden = true;
      hidePlatformGuidance();
      updateActionLabel("");
      clearStatus();
      input.focus();
    });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var value = input.value.trim();
      clearStatus();

      if (!value) {
        setStatus("error", "Paste a direct video-file link to get started.");
        input.focus();
        return;
      }

      var parsed;
      try {
        parsed = new URL(value);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("scheme");
      } catch (error) {
        setStatus("error", "Enter a complete link beginning with https:// or http://.");
        return;
      }

      var platform = detectPlatform(value);
      if (platform) {
        showPlatformGuidance(platform, value);
        if (platform === "YouTube") {
          setStatus("notice", "For videos you uploaded, YouTube allows MP4 downloads from Studio → Content → video menu → Download. This button is opening Studio now. Other creators' videos cannot be downloaded as MP4 through YouTube's official tool.");
          // This call occurs directly inside the user's click handler so the
          // browser is allowed to open the official YouTube destination.
          window.open("https://studio.youtube.com/", "_blank", "noopener,noreferrer");
        } else if (platform === "Instagram") {
          setStatus("notice", "For a Reel where the creator allows downloads, open the Reel and choose Share → Download in Instagram. Private or download-disabled posts are not available here.");
          window.open(value, "_blank", "noopener,noreferrer");
        } else {
          setStatus("notice", "Use TikTok's Save video option when the creator has enabled it, or its account export for your own videos.");
          window.open(value, "_blank", "noopener,noreferrer");
        }
        return;
      }

      if (!byId("permission-confirm").checked) {
        setStatus("error", "Please confirm that you own this video or have permission to download it.");
        return;
      }

      startDownload(value);
    });

    window.addEventListener("error", function () {
      setStatus("error", "A page script failed. Reload the page or open it in Chrome.");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
}());