(function () {
  if (location.protocol === "http:" || location.protocol === "https:") {
    const manifestLink = document.createElement("link");
    manifestLink.rel = "manifest";
    manifestLink.href = "manifest.webmanifest";
    document.head.appendChild(manifestLink);
  }
})();
