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
    text.textContent = platform + " link detected. Use the platform's own save or export option where available.";
    row.appendChild(text);

    addExternalLink(row, url, "Open this post");
    host.appendChild(row);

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
      ? '<span class="button-spinner" aria-hidden="true"></span> Preparing download…'
      : '<span aria-hidden="true">↓</span> Download video <span class="button-arrow">→</span>';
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
    setBusy(true);
    clearStatus();

    fetch(endpoint, { method: "GET", credentials: "same-origin", headers: { "Accept": "video/*, application/json" } })
      .then(function (response) {
        if (!response.ok) {
          return response.json().catch(function () { return {}; }).then(function (data) {
            throw new Error(data.error || "The download could not be started. Check the link and try again.");
          });
        }
        var type = (response.headers.get("content-type") || "").toLowerCase();
        if (type.indexOf("application/json") !== -1) {
          return response.json().then(function (data) {
            throw new Error(data.error || "The source did not return a video file.");
          });
        }
        var filename = getFilename(response);
        return response.blob().then(function (blob) {
          if (!blob.size) throw new Error("The source returned an empty file.");
          return { blob: blob, filename: filename };
        });
      })
      .then(function (file) {
        var objectUrl = URL.createObjectURL(file.blob);
        var anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = file.filename;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        window.setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 60000);
        setStatus("success", "Your download is ready: " + file.filename);
      })
      .catch(function (error) {
        setStatus("error", error && error.message ? error.message : "Something went wrong. Please try again.");
      })
      .then(function () {
        setBusy(false);
      });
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
      if (platform) showPlatformGuidance(platform, input.value.trim());
      else hidePlatformGuidance();
    });

    clear.addEventListener("click", function () {
      input.value = "";
      clear.hidden = true;
      hidePlatformGuidance();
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
        var explanation = platform === "Instagram"
          ? "Instagram links cannot be downloaded through this tool. For a public Reel where the creator allows downloads, open the Reel and use Share → Download. Private or download-disabled posts are not available through that feature."
          : platform + " links cannot be downloaded through this tool. Use the platform's own download or export options where available.";
        setStatus("notice", explanation);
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