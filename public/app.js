const $ = (selector) => document.querySelector(selector);
const loginView = $("#login-view");
const appView = $("#app-view");
const maintenanceView = $("#maintenance-view");
const toast = $("#toast");
const managerPanel = $("#manager-panel");
const adminPanel = $("#admin-panel");
const ambientLayers = document.querySelectorAll(".ambient-layer");
const ambientScenes = [
  { light: ["#f4f5ef", "#dce9df", "#e9e2d0"], dark: ["#142321", "#315147", "#514a34"], first: "12% 18%", second: "86% 74%" },
  { light: ["#f2f5f5", "#d9e6e9", "#e7e0d3"], dark: ["#14212a", "#294955", "#504636"], first: "82% 14%", second: "20% 82%" },
  { light: ["#f4f2ed", "#e6dfd0", "#d9e9e2"], dark: ["#24221b", "#4b4433", "#295047"], first: "18% 78%", second: "82% 22%" },
  { light: ["#f2f4f0", "#dbe6df", "#dfe3ee"], dark: ["#192321", "#344e43", "#38445d"], first: "48% 10%", second: "88% 86%" },
  { light: ["#f5f3ef", "#e8dfd3", "#d9e6e9"], dark: ["#24201c", "#514638", "#28454e"], first: "8% 50%", second: "78% 16%" },
  { light: ["#f1f5f2", "#d8e8e1", "#e9e3cf"], dark: ["#14211f", "#2b4c48", "#504833"], first: "68% 78%", second: "20% 16%" },
];
const ambientVideos = [
  "https://videos.pexels.com/video-files/3209828/3209828-hd_1920_1080_30fps.mp4",
  "https://videos.pexels.com/video-files/3209211/3209211-hd_1920_1080_25fps.mp4",
  "https://videos.pexels.com/video-files/2270325/2270325-hd_1920_1080_30fps.mp4",
  "https://videos.pexels.com/video-files/3252118/3252118-hd_1920_1080_30fps.mp4",
  "https://videos.pexels.com/video-files/2098988/2098988-hd_1920_1080_30fps.mp4",
  "https://videos.pexels.com/video-files/3129957/3129957-hd_1920_1080_25fps.mp4",
];
const videoLayers = document.querySelectorAll(".ambient-video");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const today = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "long", year: "numeric" }).format(new Date());
let currentRole = null;
let agreement = null;
let maintenanceMode = false;
let activeAdminTab = "agreement";
let activeAmbientScene = -1;
let activeAmbientLayer = -1;
let activeVideo = -1;
let activeVideoLayer = -1;
let changingVideo = false;
let videoTimer;
let ambientVideoFailed = false;
let ambientVideoFailureNotified = false;
let toastTimer;

$("#agreement-date").textContent = today;
$("#paper-date").textContent = today;
$("#year").textContent = new Date().getFullYear();
$("#ops-year").textContent = new Date().getFullYear();

function message(text, isError = false) {
  toast.textContent = text;
  toast.style.background = isError ? "#853f37" : "";
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3600);
}

function ambientGradient(index) {
  const scene = ambientScenes[index];
  const [base, firstColor, secondColor] = scene[lightMode ? "light" : "dark"];
  return `radial-gradient(ellipse at ${scene.first}, ${firstColor} 0%, transparent 48%), radial-gradient(ellipse at ${scene.second}, ${secondColor} 0%, transparent 46%), linear-gradient(135deg, ${base}, ${base})`;
}

function refreshAmbientTheme() {
  if (activeAmbientScene >= 0 && activeAmbientLayer >= 0) {
    ambientLayers[activeAmbientLayer].style.background = ambientGradient(activeAmbientScene);
  }
}

function changeAmbientScene() {
  const choices = ambientScenes.map((_, index) => index).filter((index) => index !== activeAmbientScene);
  const nextScene = choices[Math.floor(Math.random() * choices.length)];
  const nextLayer = activeAmbientLayer < 0 ? 0 : 1 - activeAmbientLayer;
  const previousLayer = activeAmbientLayer;
  const next = ambientLayers[nextLayer];
  next.style.background = ambientGradient(nextScene);
  requestAnimationFrame(() => {
    next.style.opacity = "1";
    if (previousLayer >= 0) ambientLayers[previousLayer].style.opacity = "0";
  });
  activeAmbientScene = nextScene;
  activeAmbientLayer = nextLayer;
}

async function changeAmbientVideo() {
  if (ambientVideoFailed || changingVideo) return;
  changingVideo = true;
  const choices = ambientVideos.map((_, index) => index).filter((index) => index !== activeVideo);
  const nextVideo = choices[Math.floor(Math.random() * choices.length)];
  const nextLayer = activeVideoLayer < 0 ? 0 : 1 - activeVideoLayer;
  const incoming = videoLayers[nextLayer];
  incoming.onended = null;
  incoming.src = ambientVideos[nextVideo];
  incoming.load();
  try {
    await incoming.play();
  } catch {
    changingVideo = false;
    ambientVideoFailed = true;
    clearTimeout(videoTimer);
    videoLayers.forEach((video) => {
      video.pause();
      video.classList.remove("is-visible");
      video.removeAttribute("src");
      video.load();
    });
    activeVideo = -1;
    activeVideoLayer = -1;
    if (!ambientVideoFailureNotified) {
      message("Background videos could not play in this browser; using the animated background instead.");
      ambientVideoFailureNotified = true;
    }
    return;
  }
  incoming.classList.add("is-visible");
  const outgoingLayer = activeVideoLayer;
  activeVideo = nextVideo;
  activeVideoLayer = nextLayer;
  changingVideo = false;
  incoming.onended = () => {
    clearTimeout(videoTimer);
    changeAmbientVideo();
  };
  if (outgoingLayer >= 0) {
    const outgoing = videoLayers[outgoingLayer];
    outgoing.classList.remove("is-visible");
    setTimeout(() => {
      outgoing.onended = null;
      outgoing.pause();
      outgoing.removeAttribute("src");
      outgoing.load();
    }, 5600);
  }
  clearTimeout(videoTimer);
  videoTimer = setTimeout(changeAmbientVideo, 20000);
}

function setLightMode(enabled, persist = true) {
  document.documentElement.dataset.theme = enabled ? "light" : "dark";
  document.documentElement.style.colorScheme = enabled ? "light" : "dark";
  $('meta[name="color-scheme"]').content = enabled ? "light" : "dark";
  refreshAmbientTheme();
  document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
    button.textContent = `Light: ${enabled ? "on" : "off"}`;
    button.setAttribute("aria-pressed", String(enabled));
    button.setAttribute("aria-label", `Light mode ${enabled ? "on" : "off"}`);
  });
  if (persist) {
    try {
      localStorage.setItem("dina-light-mode", String(enabled));
    } catch {
      message("This browser could not save your theme preference.");
    }
  }
}

let lightMode = true;
try {
  lightMode = localStorage.getItem("dina-light-mode") !== "false";
} catch {
  message("This browser could not load your saved theme preference.");
}
setLightMode(lightMode, false);
document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
  button.addEventListener("click", () => {
    lightMode = !lightMode;
    setLightMode(lightMode);
  });
});
changeAmbientScene();
if (!reducedMotion) {
  window.ambientSceneTimer = setInterval(changeAmbientScene, 18000);
  changeAmbientVideo();
}

function updateMaintenanceControls() {
  $("#maintenance-state").textContent = `Maintenance mode is ${maintenanceMode ? "on" : "off"}`;
  $("#maintenance-toggle").textContent = maintenanceMode ? "Turn site back on" : "Show maintenance page";
}

function showMaintenancePage() {
  maintenanceView.hidden = false;
  loginView.hidden = true;
  appView.hidden = true;
}

async function refreshSiteStatus() {
  try {
    const status = await api("/api/status");
    const wasEnabled = maintenanceMode;
    maintenanceMode = status.maintenance_mode;
    updateMaintenanceControls();
    if (maintenanceMode && currentRole !== "admin") {
      showMaintenancePage();
    } else if (!maintenanceMode && maintenanceView.hidden === false) {
      if (currentRole === "manager") await showWorkspace("manager");
      else if (!currentRole) {
        maintenanceView.hidden = true;
        loginView.hidden = false;
      }
    } else if (wasEnabled && !maintenanceMode && currentRole === "manager") {
      await showWorkspace("manager");
    }
  } catch (error) {
    if (currentRole) {
      $("#notice").hidden = false;
      $("#notice").textContent = error.message;
    } else {
      $("#site-status-error").textContent = error.message;
    }
  }
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json", ...options.headers },
    credentials: "same-origin",
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

async function loadVisitorAnalytics() {
  const errorNotice = $("#visitor-error");
  errorNotice.textContent = "";
  try {
    const stats = await api("/api/admin/visitors");
    $("#visitor-unique-count").textContent = Number(stats.unique_visitors).toLocaleString();
    $("#visitor-new-count").textContent = Number(stats.new_visitors_24h).toLocaleString();
    $("#visitor-total-count").textContent = Number(stats.total_visits).toLocaleString();

    const breakdown = $("#visitor-breakdown");
    breakdown.replaceChildren();
    if (stats.by_device.length === 0) {
      const empty = document.createElement("p");
      empty.className = "small muted";
      empty.textContent = "No consented visitor data yet.";
      breakdown.append(empty);
    } else {
      stats.by_device.forEach((item) => {
        const row = document.createElement("div");
        row.className = "visitor-row";
        const label = document.createElement("span");
        label.textContent = `${item.device_type} · ${item.browser_name}`;
        const count = document.createElement("b");
        count.textContent = `${item.unique_visitors} unique`;
        row.append(label, count);
        breakdown.append(row);
      });
    }

    const recent = $("#visitor-recent");
    recent.replaceChildren();
    if (stats.recent.length === 0) {
      const empty = document.createElement("p");
      empty.className = "small muted";
      empty.textContent = "No recent visitors.";
      recent.append(empty);
    } else {
      stats.recent.forEach((item) => {
        const row = document.createElement("div");
        row.className = "visitor-row visitor-row-recent";
        const label = document.createElement("span");
        label.textContent = `${item.device_type} · ${item.browser_name}`;
        const detail = document.createElement("small");
        detail.textContent = `Last seen ${formatDate(item.last_seen_at)} · ${item.visit_count} visit${item.visit_count === 1 ? "" : "s"}`;
        row.append(label, detail);
        recent.append(row);
      });
    }
  } catch (error) {
    errorNotice.textContent = error.message;
  }
}

$("#manager-password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const password = $("#manager-new-password").value;
  const confirmation = $("#manager-password-confirm").value;
  if (password !== confirmation) {
    message("The password entries do not match.", true);
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await api("/api/admin/manager-password", {
      method: "POST",
      body: JSON.stringify({ password, confirmation }),
    });
    form.reset();
    document.querySelectorAll("[data-password-toggle]").forEach((toggle) => {
      setPasswordVisibility($(`#${toggle.dataset.passwordTarget}`), toggle, false);
    });
    message("Manager password updated. It applies at the next sign-in.");
  } catch (error) {
    message(error.message, true);
  } finally {
    button.disabled = false;
  }
});

function formatDate(value) {
  return value ? new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "";
}

function formatAgreementDate(value) {
  return value
    ? new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(`${value}T12:00:00Z`))
    : today;
}

function setPasswordVisibility(input, button, visible) {
  input.type = visible ? "text" : "password";
  button.setAttribute("aria-label", visible ? "Hide password" : "Show password");
  button.setAttribute("aria-pressed", String(visible));
  button.querySelector(".eye-open").hidden = visible;
  button.querySelector(".eye-closed").hidden = !visible;
}

function signaturePad(canvas) {
  const context = canvas.getContext("2d");
  const box = canvas.parentElement;
  let drawing = false;
  let inked = false;
  let previous = null;
  const resize = () => {
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    const rect = box.getBoundingClientRect();
    const snapshot = inked ? canvas.toDataURL() : null;
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.strokeStyle = "#172530";
    context.fillStyle = "#172530";
    context.lineWidth = 2;
    context.lineCap = "round";
    context.lineJoin = "round";
    if (snapshot) {
      const image = new Image();
      image.onload = () => context.drawImage(image, 0, 0, rect.width, rect.height);
      image.src = snapshot;
    }
  };
  const point = (event) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    drawing = true;
    previous = point(event);
    context.beginPath();
    context.arc(previous.x, previous.y, 1, 0, Math.PI * 2);
    context.fill();
    inked = true;
    box.classList.add("has-ink");
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drawing) return;
    event.preventDefault();
    const next = point(event);
    context.beginPath();
    context.moveTo(previous.x, previous.y);
    context.lineTo(next.x, next.y);
    context.stroke();
    previous = next;
  });
  const stop = () => { drawing = false; previous = null; };
  canvas.addEventListener("pointerup", stop);
  canvas.addEventListener("pointercancel", stop);
  const clear = () => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    inked = false;
    box.classList.remove("has-ink");
  };
  const data = () => {
    if (!inked) return "";
    const image = document.createElement("canvas");
    const rect = canvas.getBoundingClientRect();
    image.width = rect.width;
    image.height = rect.height;
    image.getContext("2d").drawImage(canvas, 0, 0, rect.width, rect.height);
    return image.toDataURL("image/png");
  };
  new ResizeObserver(resize).observe(box);
  return { clear, data };
}

const pads = {
  manager: signaturePad($("#manager-signature")),
  owner: signaturePad($("#owner-signature")),
};

document.querySelectorAll("[data-clear]").forEach((button) => {
  button.addEventListener("click", () => pads[button.dataset.clear === "manager-signature" ? "manager" : "owner"].clear());
});

function setStatus(text, isComplete) {
  const pill = $("#status-pill");
  pill.textContent = text;
  pill.className = `status-pill ${isComplete ? "complete" : "pending"}`;
}

function renderAgreement(record) {
  agreement = record;
  const agreementDate = formatAgreementDate(record.agreement_date);
  $("#agreement-date").textContent = agreementDate;
  $("#paper-date").textContent = agreementDate;
  const managerSigned = Boolean(record?.manager_signature);
  const ownerSigned = Boolean(record?.owner_signature);
  managerPanel.hidden = currentRole !== "manager";
  adminPanel.hidden = currentRole !== "admin";
  $("#manager-form").hidden = managerSigned;
  $("#manager-signed-message").hidden = !managerSigned;
  $("#manager-signed-message").textContent = ownerSigned
    ? "Both signatures are complete. This agreement is final, and you cannot sign it again."
    : "Your signature has been submitted. The CEO is reviewing the agreement; you cannot sign it again.";
  $("#manager-submit").disabled = managerSigned;
  $("#manager-name").value = record?.manager_name || "";
  $("#manager-email").value = record?.manager_email || "";
  $("#manager-phone").value = record?.manager_phone || "";
  $("#manager-address").value = record?.manager_address || "";
  $("#manager-step-status").textContent = managerSigned ? "SIGNED" : "TO COMPLETE";
  const managerName = record?.manager_name || "Manager";
  $("#manager-name-copy").textContent = managerName;
  $("#manager-signature-name").textContent = managerName;
  $("#admin-manager-name").textContent = managerName;
  $("#admin-step-status").textContent = ownerSigned ? "SIGNED" : managerSigned ? "READY TO SIGN" : "AWAITING MANAGER";
  $("#admin-notice-text").textContent = managerSigned
    ? `New manager signature received ${formatDate(record.manager_signed_at)}. Review and countersign below.`
    : "The manager’s signed agreement will appear here.";
  $("#admin-notice").classList.toggle("is-pending", managerSigned && !ownerSigned);
  $("#admin-manager-details").textContent = managerSigned
    ? `${record.manager_email} · ${record.manager_phone} · ${record.manager_address}`
    : "Details appear after the manager submits.";
  $("#manager-summary").textContent = managerSigned ? `Signed electronically · ${formatDate(record.manager_signed_at)}` : "Signature pending";
  $("#owner-submit").disabled = !managerSigned || ownerSigned;
  $("#download-agreement").hidden = !ownerSigned;
  if (managerSigned) {
    $("#manager-name").readOnly = true;
    $("#manager-email").readOnly = true;
    $("#manager-phone").readOnly = true;
    $("#manager-address").readOnly = true;
    $("#manager-accepted").disabled = true;
    $("#manager-step-status").style.color = "#367254";
  }
  setStatus(ownerSigned ? "Fully executed" : managerSigned ? "Awaiting CEO signature" : "Awaiting manager", ownerSigned);
  if (currentRole === "admin" && managerSigned && !ownerSigned) {
    $("#admin-notice").setAttribute("aria-label", "Admin notification: manager signed agreement awaiting owner countersign");
  }
  $("#agreement-paper").querySelectorAll(".signature-summary img").forEach((img) => img.remove());
  if (managerSigned) addSignatureToPaper(record.manager_signature, 0);
  if (ownerSigned) addSignatureToPaper(record.owner_signature, 1);
}

document.querySelectorAll("[data-role-choice]").forEach((button) => {
  button.addEventListener("click", () => {
    $("#role").value = button.dataset.roleChoice;
    document.querySelectorAll("[data-role-choice]").forEach((choice) => {
      const selected = choice === button;
      choice.classList.toggle("is-active", selected);
      choice.setAttribute("aria-pressed", String(selected));
    });
  });
});

function selectAdminTab(name) {
  activeAdminTab = name;
  document.querySelectorAll("[data-admin-tab]").forEach((button) => {
    const selected = button.dataset.adminTab === name;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  document.querySelectorAll(".admin-tab-page").forEach((page) => {
    page.hidden = page.id !== `admin-tab-${name}`;
  });
  if (name === "visitors") loadVisitorAnalytics();
}

document.querySelectorAll("[data-admin-tab]").forEach((button) => {
  button.addEventListener("click", () => selectAdminTab(button.dataset.adminTab));
});

$("#refresh-visitors").addEventListener("click", loadVisitorAnalytics);

function connectPasswordToggle(button) {
  const input = $(`#${button.dataset.passwordTarget}`);
  button.addEventListener("click", () => setPasswordVisibility(input, button, input.type !== "text"));
}

connectPasswordToggle($("#toggle-password"));
document.querySelectorAll("[data-password-toggle]").forEach(connectPasswordToggle);

$("#maintenance-admin-access").addEventListener("click", () => {
  currentRole = null;
  maintenanceView.hidden = true;
  loginView.hidden = false;
  $("#role").value = "admin";
  document.querySelectorAll("[data-role-choice]").forEach((choice) => {
    const selected = choice.dataset.roleChoice === "admin";
    choice.classList.toggle("is-active", selected);
    choice.setAttribute("aria-pressed", String(selected));
  });
  $("#password").focus();
});

$("#maintenance-toggle").addEventListener("click", async () => {
  const button = $("#maintenance-toggle");
  button.disabled = true;
  try {
    const status = await api("/api/maintenance", {
      method: "POST",
      body: JSON.stringify({ enabled: !maintenanceMode }),
    });
    maintenanceMode = status.maintenance_mode;
    updateMaintenanceControls();
    message(maintenanceMode ? "Maintenance page is now shown to visitors." : "The manager workspace is back online.");
  } catch (error) {
    message(error.message, true);
  } finally {
    button.disabled = false;
  }
});

$("#manager-name").addEventListener("input", (event) => {
  const name = event.target.value.trim() || "Manager";
  $("#manager-name-copy").textContent = name;
  $("#manager-signature-name").textContent = name;
});

function addSignatureToPaper(src, index) {
  const target = $("#agreement-paper").querySelectorAll(".signature-summary > div")[index];
  const image = document.createElement("img");
  image.alt = index === 0 ? "Manager electronic signature" : "Chief Executive Officer electronic signature";
  image.src = src;
  target.insertBefore(image, target.querySelector("p"));
}

async function loadAgreement() {
  try {
    renderAgreement(await api("/api/agreement"));
  } catch (error) {
    $("#notice").hidden = false;
    $("#notice").textContent = error.message;
  }
}

async function showWorkspace(role) {
  currentRole = role;
  maintenanceView.hidden = true;
  managerPanel.hidden = role !== "manager";
  adminPanel.hidden = role !== "admin";
  loginView.hidden = true;
  appView.hidden = false;
  $("#role-label").textContent = role === "admin" ? "CEO / Admin" : "Manager";
  if (role === "admin") selectAdminTab("agreement");
  await loadAgreement();
  clearInterval(window.agreementRefresh);
  window.agreementRefresh = setInterval(() => {
    loadAgreement();
    if (currentRole === "admin" && activeAdminTab === "visitors") loadVisitorAnalytics();
  }, 20000);
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#login-error").textContent = "";
  try {
    const result = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({ role: $("#role").value, password: $("#password").value }),
    });
    $("#password").value = "";
    setPasswordVisibility($("#password"), $("#toggle-password"), false);
    await showWorkspace(result.role);
  } catch (error) {
    $("#login-error").textContent = error.message;
    if ($("#role").value === "manager" && error.message.includes("right back")) {
      maintenanceMode = true;
      showMaintenancePage();
    }
  }
});

$("#logout").addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST", body: "{}" });
  } catch (error) {
    message(error.message, true);
    return;
  }
  clearInterval(window.agreementRefresh);
  clearInterval(window.siteStatusRefresh);
  currentRole = null;
  agreement = null;
  $("#password").value = "";
  setPasswordVisibility($("#password"), $("#toggle-password"), false);
  appView.hidden = true;
  loginView.hidden = false;
  maintenanceView.hidden = true;
  await refreshSiteStatus();
  window.siteStatusRefresh = setInterval(refreshSiteStatus, 20000);
});

$("#manager-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!pads.manager.data()) {
    message("Please add your signature before submitting.", true);
    return;
  }
  const button = $("#manager-submit");
  button.disabled = true;
  try {
    await api("/api/manager-sign", {
      method: "POST",
      body: JSON.stringify({
        name: $("#manager-name").value,
        email: $("#manager-email").value,
        phone: $("#manager-phone").value,
        address: $("#manager-address").value,
        signature: pads.manager.data(),
        accepted: $("#manager-accepted").checked,
      }),
    });
    message("Your signature has been submitted. The CEO has been notified in the admin panel.");
    await loadAgreement();
  } catch (error) {
    message(error.message, true);
    button.disabled = false;
  }
});

$("#owner-submit").addEventListener("click", async () => {
  if (!pads.owner.data()) {
    message("Please add the CEO signature before countersigning.", true);
    return;
  }
  const button = $("#owner-submit");
  button.disabled = true;
  try {
    await api("/api/owner-sign", { method: "POST", body: JSON.stringify({ signature: pads.owner.data() }) });
    message("Agreement countersigned. The completed document is ready to download.");
    await loadAgreement();
  } catch (error) {
    message(error.message, true);
    button.disabled = false;
  }
});

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function downloadAgreement() {
  if (!agreement?.owner_signature) return;
  const documentHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Dina Technologies — Manager Appointment Agreement</title><style>
    @page{size:A4;margin:20mm}body{font:12px/1.7 Arial,sans-serif;color:#26343b;max-width:720px;margin:35px auto}
    header,footer{display:flex;justify-content:space-between;color:#65736d;font-size:10px;letter-spacing:2px}
    h1{font:600 28px Georgia,serif;color:#172530;margin:12px 0 22px}h2{font-size:13px;margin:18px 0 4px}
    p{margin:5px 0}.watermark{position:fixed;top:42%;left:50%;transform:translate(-50%,-50%) rotate(-35deg);font-size:36px;letter-spacing:7px;font-weight:bold;color:#b398631c;white-space:nowrap;z-index:-1}
    .signatures{display:grid;grid-template-columns:1fr 1fr;gap:45px;margin-top:30px;border-top:1px solid #ddd;padding-top:18px}
    .signatures span{display:block;font-size:9px;letter-spacing:1px;color:#83908a}.signatures img{display:block;width:auto;height:auto;max-width:190px;max-height:65px;object-fit:contain;object-position:left}
    .signatures b{font-size:11px}.signatures p{font-size:10px;color:#596761}.confidential{margin-top:30px;border-top:1px solid #ddd;padding-top:8px;font-size:9px;letter-spacing:1px;color:#87928b}
  </style></head><body><div class="watermark">DINA TECHNOLOGIES LTD</div>
    <header><b>DINA TECHNOLOGIES LTD</b><span>PRIVATE &amp; CONFIDENTIAL</span></header>
    <p style="margin-top:34px;color:#a68b5d;font-size:10px;letter-spacing:2px">MANAGEMENT APPOINTMENT</p>
    <h1>Manager Appointment Agreement</h1>
    <p>This Manager Appointment Agreement (“Agreement”) is made on <b>${escapeHtml(formatAgreementDate(agreement.agreement_date))}</b> between Dina Technologies Ltd (the “Company”) and <b>${escapeHtml(agreement.manager_name)}</b> (the “Manager”).</p>
    <h2>01 &nbsp; Appointment</h2><p>The Company appoints the Manager to serve as Manager of Dina Technologies Ltd. The Manager accepts the appointment and agrees to act in the Company’s best interests, with reasonable care, skill and good faith.</p>
    <h2>02 &nbsp; Responsibilities</h2><p>The Manager will coordinate the Company’s day-to-day operations; support delivery of its business plans and objectives; supervise and coordinate assigned personnel and resources; monitor operational performance and report material updates to the Chief Executive Officer; maintain accurate business records; protect confidential information and Company property; and carry out other reasonable management duties assigned by the Chief Executive Officer.</p>
    <h2>03 &nbsp; Compensation</h2><p>This appointment is unpaid. No salary, commission, allowance or other compensation is due under this Agreement unless the Company and Manager later agree otherwise in a separate written document signed by both parties.</p>
    <h2>04 &nbsp; Term and termination</h2><p>This Agreement begins on the date stated above and continues until terminated by the Chief Executive Officer of the Company. The Chief Executive Officer may terminate the appointment at any time. The Manager may resign by giving written notice to the Company. On termination, the Manager will promptly return Company property and confidential material.</p>
    <h2>05 &nbsp; Confidentiality and Company property</h2><p>The Manager will keep non-public Company, customer, partner and personnel information confidential during and after the appointment, use it only for Company business, and promptly return or securely delete it when requested or when the appointment ends.</p>
    <h2>06 &nbsp; Governing law</h2><p>This Agreement is governed by the laws applicable in Lagos State, Nigeria. The parties submit to the courts with jurisdiction in Lagos State, subject to applicable Nigerian law.</p>
    <h2>07 &nbsp; Entire agreement and electronic signatures</h2><p>This document records the parties’ agreement on the matters stated here and may be signed electronically and in counterparts. Each party confirms that they have read and understood its terms and intend their electronic signature to authenticate this Agreement.</p>
    <div class="signatures"><div><span>MANAGER</span><img src="${agreement.manager_signature}" alt="Manager signature"><b>${escapeHtml(agreement.manager_name)}</b><p>${escapeHtml(agreement.manager_email)}<br>${escapeHtml(agreement.manager_phone)}<br>${escapeHtml(agreement.manager_address)}<br>Signed electronically · ${escapeHtml(formatDate(agreement.manager_signed_at))}</p></div>
    <div><span>FOR THE COMPANY</span><img src="${agreement.owner_signature}" alt="CEO signature"><b>Chief Executive Officer</b><p>Dina Technologies Ltd<br>Signed electronically · ${escapeHtml(formatDate(agreement.owner_signed_at))}</p></div></div>
    <footer class="confidential"><span>DINA TECHNOLOGIES LTD</span><span>LAGOS, NIGERIA</span></footer>
  </body></html>`;
  const blob = new Blob([documentHtml], { type: "text/html;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "Dina-Technologies-Manager-Appointment-Agreement.html";
  link.click();
  URL.revokeObjectURL(link.href);
}

$("#download-agreement").addEventListener("click", downloadAgreement);
$("#print-agreement").addEventListener("click", () => window.print());

async function recordVisitorVisit() {
  try {
    await api("/api/visitor", {
      method: "POST",
      body: JSON.stringify({ consent: true }),
    });
  } catch (error) {
    message(error.message, true);
  }
}

function initializeVisitorConsent() {
  let consent = null;
  try {
    consent = localStorage.getItem("dina-analytics-consent");
  } catch {
    message("This browser could not load your privacy preference.");
  }
  if (consent === "accepted") {
    recordVisitorVisit();
  } else if (consent !== "declined") {
    $("#analytics-consent").hidden = false;
  }
}

$("#analytics-accept").addEventListener("click", () => {
  try {
    localStorage.setItem("dina-analytics-consent", "accepted");
  } catch {
    message("Your consent applies for this visit, but this browser could not save the choice.");
  }
  $("#analytics-consent").hidden = true;
  recordVisitorVisit();
});

$("#analytics-decline").addEventListener("click", () => {
  try {
    localStorage.setItem("dina-analytics-consent", "declined");
  } catch {
    message("Your choice applies for this visit, but this browser could not save it.");
  }
  $("#analytics-consent").hidden = true;
});

async function initialize() {
  initializeVisitorConsent();
  await refreshSiteStatus();
  try {
    const session = await api("/api/session");
    if (session.role === "admin") await showWorkspace("admin");
    else if (session.role === "manager" && !maintenanceMode) await showWorkspace("manager");
    else if (maintenanceMode) showMaintenancePage();
  } catch (error) {
    $("#login-error").textContent = error.message;
  }
  window.siteStatusRefresh = setInterval(refreshSiteStatus, 20000);
}

updateMaintenanceControls();
initialize();
