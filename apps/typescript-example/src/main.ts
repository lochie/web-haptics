import { WebHaptics, version } from "web-haptics";

const haptics = new WebHaptics();
const $ = (id: string) => document.getElementById(id)!;

// Shows that the app's own click handler still runs (and is trusted).
function counted(el: HTMLElement) {
  const count = el.querySelector(".count");
  let n = 0;
  el.addEventListener("click", (e) => {
    n++;
    const auto = (e.target as HTMLElement).dataset?.webHaptics === "auto";
    if (count) count.textContent = `${n}${e.isTrusted ? "" : " (untrusted)"}${auto ? " auto" : ""}`;
  });
}

$("env").textContent =
  `web-haptics ${version} · switch: ${"switch" in HTMLInputElement.prototype} · ` +
  `vibrate: ${WebHaptics.isSupported} · ${navigator.userAgent}`;

// 1. attach() on a plain element: wrapped in a display:contents label.
haptics.attach($("card"));
counted($("card"));

// 2. attach() on a label from the markup.
haptics.attach($("own-label"), "success");
counted($("own-label").querySelector(".tap") as HTMLElement);

// 3. Rapid-tap grid.
for (let i = 1; i <= 8; i++) {
  const cell = document.createElement("div");
  cell.className = "tap";
  cell.setAttribute("role", "button");
  cell.innerHTML = `<span class="count">0</span>`;
  $("grid").append(cell);
  haptics.attach(cell);
  counted(cell);
}

// 4. Scrollable list of attached rows.
for (let i = 1; i <= 30; i++) {
  const row = document.createElement("div");
  row.className = "row";
  row.setAttribute("role", "button");
  row.innerHTML = `Row ${i} <span class="count">0</span>`;
  $("list").append(row);
  haptics.attach(row);
  counted(row);
}

// 5. Control: a real <button> (no tick expected on iOS).
haptics.attach($("real-button"));
counted($("real-button"));

// 7. Label inside a real button: the button's own handler calls trigger().
$("inner-label").addEventListener("click", () => haptics.trigger());
counted($("inner-label"));

// 6. Control: the old trigger() path.
$("old").addEventListener("click", () => haptics.trigger());
counted($("old"));

// 9. Auto-tap controls.
$("plain-button").addEventListener("click", () => haptics.trigger());
counted($("plain-button"));
counted($("silent-button"));
$("submit-button").addEventListener("click", () => haptics.trigger());
counted($("submit-button"));
let submits = 0;
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  $("submits").textContent = String(++submits);
});

// 8. Drag detents.
const track = $("track");
const thumb = $("thumb");
let detents = 0;
haptics.attachDrag(track, {
  step: 24,
  onDetent: () => {
    detents++;
    $("detents").textContent = `${detents} detents`;
  },
});
// Thumb follows the pointer while dragging (the app's own slider logic).
let dragging = false;
const follow = (clientX: number) => {
  const r = track.getBoundingClientRect();
  thumb.style.left = `${Math.max(0, Math.min(r.width, clientX - r.left))}px`;
};
track.addEventListener("mousedown", (e) => { dragging = true; follow(e.clientX); });
window.addEventListener("mousemove", (e) => dragging && follow(e.clientX));
window.addEventListener("mouseup", () => (dragging = false));
track.addEventListener("touchmove", (e) => follow(e.touches[0]!.clientX), { passive: true });

// Research harness (macOS): ?autodrag=1 replays a real mouse drag across the track.
const harness = (window as any).webkit?.messageHandlers?.harness;
if (harness && new URLSearchParams(location.search).has("autodrag")) {
  setTimeout(() => {
    track.scrollIntoView({ block: "center" });
    requestAnimationFrame(() => {
      const r = track.getBoundingClientRect();
      const y = r.top + r.height / 2;
      const pts: number[][] = [];
      for (let k = 0; k <= 60; k++) pts.push([r.left + 8 + ((r.width - 16) * k) / 60, y]);
      for (let k = 59; k >= 0; k--) pts.push([r.left + 8 + ((r.width - 16) * k) / 60, y]);
      harness.postMessage({ cmd: "drag", points: pts, hold: 300, interval: 20 });
    });
  }, 800);
}

// Research harness: count real WebKit switch ticks (reported by the host app)
// and post them with the page's detent count to the research log server.
const w = window as any;
if (w.__harness) {
  let ticks = 0;
  w.__nativeHaptic = (e: { depth: number; stack?: string[] }) => {
    if (e.depth === 0 && e.stack?.some((f) => f.includes("performSwitchHapticFeedback"))) ticks++;
  };
  const report = () =>
    fetch("http://localhost:8787/log", {
      method: "POST",
      mode: "no-cors",
      body: JSON.stringify({ platform: `${w.__harness.platform}-lib`, kind: "lib-test", ticks, detents, url: location.href }),
    });
  setInterval(report, 2000);
}

// Debug: report every click's outcome to the research log server.
if ((window as any).__harness) {
  window.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const sw = document.getElementById("web-haptics-switch") as HTMLInputElement | null;
    const before = sw?.checked;
    const btn = t.closest?.("button"); const ctx = { btn: btn?.id, type: btn?.type, form: btn?.form?.id, phase: e.eventPhase, path: e.composedPath().map((n: any) => n.id || n.tagName || n.nodeName).join(">") };
    setTimeout(() =>
      fetch("http://localhost:8787/log", { method: "POST", mode: "no-cors", body: JSON.stringify({
        platform: "ios-harness-lib", kind: "click", target: t.tagName, auto: t.dataset?.webHaptics,
        host: t.parentElement?.id || t.parentElement?.tagName, prevented: e.defaultPrevented,
        ...ctx, switchBefore: before, switchAfter: sw?.checked, submits: document.getElementById("submits")?.textContent,
      }) }), 50);
  });
}

for (const id of ["submit-noform", "button-inform"]) {
  $(id).addEventListener("click", () => haptics.trigger());
  counted($(id));
}
if ((window as any).__harness)
  window.addEventListener("error", (e) =>
    fetch("http://localhost:8787/log", { method: "POST", mode: "no-cors", body: JSON.stringify({ platform: "ios-harness-lib", kind: "error", msg: String(e.message) }) }));

if ((window as any).__harness)
  document.addEventListener("submit", (e) =>
    fetch("http://localhost:8787/log", { method: "POST", mode: "no-cors", body: JSON.stringify({ platform: "ios-harness-lib", kind: "submit-event", form: (e.target as HTMLElement).id, prevented: e.defaultPrevented }) }), true);
