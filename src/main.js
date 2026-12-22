import { APP } from "./app/config.js";
import { keepShared } from "./app/features/share.js";
import { FEATURES } from "./app/features/index.js";
import { start } from "./core/cloud/start.js";
import { access } from "./core/cloud/open.js";
import { installCard } from "./core/install.js";
import { guardTaps } from "./core/taps.js";

const root = document.getElementById("root");
document.title = APP.name;
document.documentElement.style.setProperty("--accent", APP.color);

guardTaps(document);

// A shared-workout link, whether it opened the app or was followed while it was already open
keepShared();
window.addEventListener("hashchange", () => keepShared() && window.location.reload());

// Offline support
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch((error) => console.warn("Offline support is unavailable:", error));
}

const install = installCard(APP.name);
await start({ app: APP, features: FEATURES, access, root });
if (install) root.prepend(install);
