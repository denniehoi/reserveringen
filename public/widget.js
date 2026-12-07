/*
 * Tafelwerk reserveer-pop-up
 *
 * Zet dit op je eigen website (vlak voor </body>):
 *
 *   <script src="https://<jouw-tafelwerk-adres>/widget.js" data-zaak="ons-genoegen" defer></script>
 *
 * Daarna opent elke link of knop met data-reserveren (of met href="#reserveren")
 * het reserveervenster. Vanuit eigen code kan het ook: Tafelwerk.open().
 *
 * Instellingen (allemaal niet verplicht, behalve data-zaak):
 *   data-zaak    slug van de zaak, zoals in /boek/<slug>
 *   data-knop    "nee" = geen zwevende knop rechtsonder (standaard: wel)
 *   data-tekst   tekst op de zwevende knop (standaard: "Reserveren")
 *   data-kleur   kleur van de zwevende knop (standaard: #b98c49)
 *
 * Na een geboekte reservering vuurt het venster een event "tafelwerk:geboekt"
 * af op window (handig voor bijvoorbeeld statistieken).
 */
(function () {
  "use strict";
  if (window.Tafelwerk && window.Tafelwerk._loaded) return;

  var script =
    document.currentScript ||
    (function () {
      var all = document.querySelectorAll("script[data-zaak]");
      return all[all.length - 1];
    })();
  if (!script) return;

  var zaak = script.getAttribute("data-zaak");
  if (!zaak) {
    console.warn("[Tafelwerk] data-zaak ontbreekt op het script.");
    return;
  }
  var origin = new URL(script.src, location.href).origin;
  var kleur = script.getAttribute("data-kleur") || "#b98c49";
  var knopTekst = script.getAttribute("data-tekst") || "Reserveren";
  var metKnop = (script.getAttribute("data-knop") || "ja").toLowerCase() !== "nee";

  var host, shadow, overlay, panel, frame, floatBtn, lastFocus;
  var isOpen = false;
  var bodyOverflow = "";

  var css =
    ":host{all:initial}" +
    "*{box-sizing:border-box}" +
    ".overlay{position:fixed;inset:0;background:rgba(28,25,23,.45);opacity:0;pointer-events:none;transition:opacity .25s ease;z-index:2147483646}" +
    ".overlay.open{opacity:1;pointer-events:auto}" +
    ".panel{position:fixed;top:0;right:0;height:100%;width:440px;max-width:100%;background:#fafaf9;box-shadow:-8px 0 30px rgba(0,0,0,.2);" +
    "transform:translateX(100%);transition:transform .3s ease;z-index:2147483647;display:flex;flex-direction:column;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}" +
    ".panel.open{transform:none}" +
    ".bar{display:flex;align-items:center;justify-content:flex-end;height:44px;padding:0 6px;border-bottom:1px solid #e7e5e4;background:#fff;flex:none}" +
    ".close{appearance:none;border:0;background:transparent;width:36px;height:36px;border-radius:8px;cursor:pointer;color:#44403c;font-size:22px;line-height:1}" +
    ".close:hover,.close:focus-visible{background:#f5f5f4;outline:none}" +
    "iframe{border:0;width:100%;flex:1;background:#fafaf9}" +
    ".loading{position:absolute;top:60px;left:0;right:0;text-align:center;color:#78716c;font-size:14px}" +
    ".float{position:fixed;right:20px;bottom:20px;z-index:2147483645;appearance:none;border:0;border-radius:999px;padding:14px 22px;cursor:pointer;" +
    "font:600 15px/1 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.25);transition:transform .15s ease}" +
    ".float:hover{transform:translateY(-2px)}" +
    "@media (max-width:520px){.panel{width:100%}.float{right:12px;bottom:12px}}" +
    "@media (prefers-reduced-motion:reduce){.panel,.overlay,.float{transition:none}}";

  function build() {
    host = document.createElement("div");
    host.id = "tafelwerk-widget";
    shadow = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    var style = document.createElement("style");
    style.textContent = css;
    shadow.appendChild(style);

    overlay = document.createElement("div");
    overlay.className = "overlay";
    overlay.addEventListener("click", close);
    shadow.appendChild(overlay);

    panel = document.createElement("div");
    panel.className = "panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "Reserveren");
    panel.setAttribute("aria-hidden", "true");

    var bar = document.createElement("div");
    bar.className = "bar";
    var closeBtn = document.createElement("button");
    closeBtn.className = "close";
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Sluiten");
    closeBtn.innerHTML = "&times;";
    closeBtn.addEventListener("click", close);
    bar.appendChild(closeBtn);
    panel.appendChild(bar);

    var loading = document.createElement("div");
    loading.className = "loading";
    loading.textContent = "Even laden...";
    panel.appendChild(loading);
    shadow.appendChild(panel);

    if (metKnop) {
      floatBtn = document.createElement("button");
      floatBtn.className = "float";
      floatBtn.type = "button";
      floatBtn.style.background = kleur;
      floatBtn.textContent = knopTekst;
      floatBtn.addEventListener("click", function () {
        open();
      });
      shadow.appendChild(floatBtn);
    }

    document.body.appendChild(host);
  }

  function ensureFrame() {
    if (frame) return;
    frame = document.createElement("iframe");
    frame.title = "Reserveren";
    frame.src = origin + "/boek/" + encodeURIComponent(zaak) + "?embed=1";
    frame.setAttribute("allow", "clipboard-write");
    frame.addEventListener("load", function () {
      var l = panel.querySelector(".loading");
      if (l) l.remove();
    });
    panel.appendChild(frame);
  }

  function open() {
    if (!host) build();
    ensureFrame();
    if (isOpen) return;
    isOpen = true;
    lastFocus = document.activeElement;
    bodyOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    // Een frame later, zodat de overgang zichtbaar is.
    requestAnimationFrame(function () {
      overlay.classList.add("open");
      panel.classList.add("open");
      panel.setAttribute("aria-hidden", "false");
      if (floatBtn) floatBtn.style.display = "none";
      var c = panel.querySelector(".close");
      if (c) c.focus();
    });
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    overlay.classList.remove("open");
    panel.classList.remove("open");
    panel.setAttribute("aria-hidden", "true");
    document.documentElement.style.overflow = bodyOverflow;
    if (floatBtn) floatBtn.style.display = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus();
    if (location.hash === "#reserveren") history.replaceState(null, "", location.pathname + location.search);
  }

  // Klikken op links/knoppen met data-reserveren of href="#reserveren"
  document.addEventListener("click", function (e) {
    var el = e.target && e.target.closest ? e.target.closest("[data-reserveren], a[href='#reserveren']") : null;
    if (!el) return;
    e.preventDefault();
    open();
  });

  document.addEventListener("keydown", function (e) {
    if (isOpen && e.key === "Escape") close();
  });

  // Berichten vanuit het reserveervenster
  window.addEventListener("message", function (e) {
    if (e.origin !== origin || !e.data || typeof e.data !== "object") return;
    if (e.data.type === "tafelwerk:sluiten") close();
    if (e.data.type === "tafelwerk:geboekt") {
      try {
        window.dispatchEvent(new CustomEvent("tafelwerk:geboekt", { detail: { zaak: zaak } }));
      } catch {
        /* oude browser: negeren */
      }
    }
  });

  function init() {
    build();
    if (location.hash === "#reserveren") open();
  }

  window.Tafelwerk = { open: open, close: close, _loaded: true };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
