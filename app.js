"use strict";

const byId = (id) => document.getElementById(id);
const initialCenter = [19.4326, -99.1332];
const map = L.map("map").setView(initialCenter, 14);
const streets = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
});
const tileNote = byId("tile-note");
function updateNetwork() {
  const online = navigator.onLine;
  byId("network-text").textContent = online ? "En línea" : "Sin conexión";
  byId("network").classList.toggle("offline", !online);
  tileNote.textContent = "Sin conexión. Las calles pueden no estar disponibles.";
  tileNote.hidden = online;
}
const missingTiles = new Set();
streets.on("tileerror", ({tile}) => {
  missingTiles.add(tile);
  tileNote.textContent = "Algunas calles no se pudieron cargar. El mapa admite marcadores.";
  tileNote.hidden = false;
});
streets.on("tileunload", ({tile}) => missingTiles.delete(tile));
streets.on("load", () => {
  if (navigator.onLine && missingTiles.size === 0) tileNote.hidden = true;
});
streets.addTo(map);
L.control.scale({ imperial: false }).addTo(map);
updateNetwork();
window.addEventListener("offline", updateNetwork);
window.addEventListener("online", () => { updateNetwork(); streets.redraw(); });
map.on("movestart", () => { byId("view-label").textContent = "Vista del mapa"; });

const geoOptions = { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 };
const arrivalRadius = 50;
const locate = byId("locate");
const track = byId("track");
const choose = byId("choose");
const vibrate = byId("vibration");
let watchId = null;
let requestVersion = 0;
let position = null;
let locationMarker, accuracyCircle, destinationMarker;
let destination = null;
let choosing = false;
let arrived = false;
let vibrationEnabled = false;

function showStatus(message) {
  byId("geo-alert").hidden = true;
  byId("status").hidden = false;
  byId("status").textContent = message;
  byId("locate-label").textContent = "Obtener ubicación";
}

function showAlert(title, detail) {
  byId("status").hidden = true;
  byId("alert-title").textContent = title;
  byId("alert-detail").textContent = detail;
  byId("geo-alert").hidden = false;
  byId("locate-label").textContent = "Reintentar ubicación";
}

function canLocate() {
  if (!window.isSecureContext) {
    showAlert("Se necesita una conexión segura", "Abre la app en localhost o mediante HTTPS para usar la ubicación.");
    return false;
  }
  if (!("geolocation" in navigator)) {
    showAlert("Geolocalización no disponible", "Abre la app en un navegador compatible.");
    return false;
  }
  return true;
}

function updateDistance() {
  if (!destination) return;
  const coordinates = destination.lat.toFixed(5) + "°, " + destination.lng.toFixed(5) + "°";
  let message = "Destino en " + coordinates + ". Obtén tu ubicación para calcular la distancia.";
  if (position) {
    const distance = position.distanceTo(destination);
    const inside = distance <= arrivalRadius;
    const formatted = distance < 1000 ? Math.round(distance) + " m" : (distance / 1000).toFixed(1) + " km";
    message = inside ? "Llegaste al destino. Estás a " + formatted + " del punto elegido."
                     : "Distancia en línea recta al destino: " + formatted + ".";
    if (inside && !arrived && vibrationEnabled) navigator.vibrate([180, 100, 180]);
    arrived = inside;
  }
  if (!choosing) byId("destination-status").textContent = message;
}

function renderPosition(fix) {
  const { latitude, longitude, accuracy } = fix.coords;
  const firstFix = !position;
  position = L.latLng(latitude, longitude);
  if (!locationMarker) {
    accuracyCircle = L.circle(position, { radius: accuracy, color: "#317c65", weight: 1, fillOpacity: .1 }).addTo(map);
    locationMarker = L.marker(position, {
      title: "Tu ubicación",
      alt: "Tu ubicación",
      bubblingMouseEvents: true,
      icon: L.divIcon({ className: "user-point", iconSize: [17,17] })
    }).addTo(map).bindTooltip("Tu ubicación");
  } else {
    accuracyCircle.setLatLng(position).setRadius(accuracy);
    locationMarker.setLatLng(position);
  }
  if (!choosing) {
    map.setView(position, firstFix ? 16 : map.getZoom(), { animate: false });
    byId("view-label").textContent = "Tu ubicación";
  }
  byId("latitude").textContent = latitude.toFixed(6) + "°";
  byId("longitude").textContent = longitude.toFixed(6) + "°";
  byId("accuracy").hidden = false;
  byId("accuracy").textContent = "Precisión ±" + Math.round(accuracy) + " m · " + new Date(fix.timestamp).toLocaleTimeString("es-MX");
  showStatus(watchId === null ? "Ubicación obtenida." : "Seguimiento activo. El marcador sigue tu posición.");
  updateDistance();
}

function stopTracking() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  track.setAttribute("aria-pressed", "false");
  locate.disabled = false;
  requestVersion++;
}

function clearLocation() {
  stopTracking();
  position = null;
  arrived = false;
  locationMarker?.remove();
  accuracyCircle?.remove();
  locationMarker = null;
  byId("latitude").textContent = "—";
  byId("longitude").textContent = "—";
  byId("accuracy").hidden = true;
  byId("view-label").textContent = "Vista del mapa";
  setChoosing(false);
}

function showGeoError(error) {
  if (error.code === 1) {
    clearLocation();
    showAlert("Permiso de ubicación denegado", "Abre los permisos del sitio junto a la dirección y cambia Ubicación a Permitir o Preguntar. Comprueba también la ubicación del dispositivo y pulsa Reintentar ubicación.");
    return;
  }
  const action = watchId === null ? "Vuelve a intentarlo cuando tengas señal." : "El seguimiento seguirá intentando obtener tu posición.";
  if (error.code === 3) showAlert("Se agotó el tiempo de espera", action);
  else showAlert("Ubicación no disponible", "Comprueba que la ubicación del dispositivo esté activa. " + action);
}

// Algunos navegadores solo informan del bloqueo mediante el callback de geolocalización.
if (window.isSecureContext && navigator.permissions) {
  navigator.permissions.query({ name: "geolocation" }).then(permission => {
    if (permission.state === "denied") showGeoError({ code: 1 });
    permission.addEventListener("change", () => {
      if (permission.state === "denied") {
        showGeoError({ code: 1 });
      } else if (permission.state === "prompt" || !byId("geo-alert").hidden) {
        clearLocation();
        showStatus("Pulsa Obtener ubicación para solicitar tu posición.");
      }
    });
  }).catch(() => {});
}

locate.addEventListener("click", () => {
  if (!canLocate()) return;
  const version = ++requestVersion;
  locate.disabled = true;
  showStatus("Solicitando ubicación…");
  navigator.geolocation.getCurrentPosition((fix) => {
    if (version !== requestVersion) return;
    locate.disabled = false;
    renderPosition(fix);
  }, (error) => {
    if (version !== requestVersion) return;
    locate.disabled = false;
    showGeoError(error);
  }, geoOptions);
});

track.addEventListener("click", () => {
  if (watchId !== null) {
    stopTracking();
    showStatus("Seguimiento detenido.");
    return;
  }
  if (!canLocate()) return;
  const version = ++requestVersion;
  showStatus("Esperando la primera lectura del seguimiento…");
  track.setAttribute("aria-pressed", "true");
  locate.disabled = true;
  watchId = navigator.geolocation.watchPosition((fix) => {
    if (version === requestVersion) renderPosition(fix);
  }, (error) => {
    if (version === requestVersion) showGeoError(error);
  }, geoOptions);
});
window.addEventListener("pagehide", stopTracking);

function setChoosing(enabled) {
  choosing = enabled;
  choose.setAttribute("aria-pressed", String(choosing));
  choose.textContent = choosing ? "Cancelar selección" : destination ? "Cambiar destino" : "Elegir destino";
  byId("map").classList.toggle("choosing", choosing);
  byId("pick-hint").hidden = !choosing;
  if (choosing) {
    byId("destination-status").textContent = "Toca un punto del mapa para fijar tu destino.";
    byId("map").focus();
  } else if (destination) {
    updateDistance();
  } else {
    byId("destination-status").textContent = "Toca un punto del mapa para fijar tu destino.";
  }
}

function selectDestination(point) {
  destination = point.wrap();
  arrived = false;
  if (destinationMarker) {
    destinationMarker.setLatLng(destination);
  } else {
    destinationMarker = L.marker(destination, { title: "Destino", alt: "Destino", bubblingMouseEvents: true,
      icon: L.divIcon({ className: "destination-point", iconSize: [19,19], iconAnchor: [0,19] })
    }).addTo(map).bindTooltip("Destino");
  }
  setChoosing(false);
}
choose.addEventListener("click", () => setChoosing(!choosing));
map.on("click", ({latlng}) => selectDestination(latlng));
byId("map").addEventListener("keydown", event => {
  if (choosing && event.key === "Enter" && event.target === byId("map")) {
    event.preventDefault();
    selectDestination(map.getCenter());
    choose.focus();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && choosing) { setChoosing(false); choose.focus(); }
});
vibrate.disabled = typeof navigator.vibrate !== "function";
byId("vibration-hint").textContent = vibrate.disabled ? "Vibración no disponible en este navegador." : "Aviso al entrar en un radio de 50 m.";
vibrate.addEventListener("click", () => {
  vibrationEnabled = !vibrationEnabled;
  vibrate.setAttribute("aria-pressed", String(vibrationEnabled));
  if (vibrationEnabled && arrived) navigator.vibrate([180, 100, 180]);
});

async function registerCache() {
  const label = byId("cache-status");
  if (!window.isSecureContext || !("serviceWorker" in navigator)) {
    label.textContent = "Caché local no disponible";
    return;
  }
  try {
    await navigator.serviceWorker.register("./sw.js");
    await navigator.serviceWorker.ready;
    label.textContent = "Aplicación disponible sin conexión";
  } catch {
    label.textContent = "No se pudo preparar la caché local";
  }
}
const installButton = byId("install");
const installHelp = byId("install-help");
const standalone = window.matchMedia("(display-mode: standalone)");
let installPrompt = null;
let installed = false;

function updateInstallButton() {
  installButton.hidden = installed || standalone.matches || navigator.standalone === true;
  installHelp.hidden = true;
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  updateInstallButton();
});
window.addEventListener("appinstalled", () => {
  installed = true;
  installPrompt = null;
  updateInstallButton();
});
standalone.addEventListener("change", updateInstallButton);
updateInstallButton();

installButton.addEventListener("click", async () => {
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    installButton.disabled = true;
    try {
      await prompt.prompt();
      await prompt.userChoice;
      return;
    } catch {
      // El navegador puede retirar el aviso. Muestra la opción manual.
    } finally {
      installButton.disabled = false;
    }
  }
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  installHelp.textContent = appleMobile
    ? "En Safari, abre Compartir, elige Agregar a inicio y confirma con Agregar."
    : "Abre el menú del navegador y busca Instalar aplicación o Agregar a la pantalla principal. Si no aparece, prueba con Chrome.";
  installHelp.hidden = false;
});

registerCache();
