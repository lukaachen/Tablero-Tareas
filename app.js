import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, addDoc, updateDoc, setDoc, deleteDoc, getDoc, getDocs, query, orderBy,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, MEMBERS } from "./firebase-config.js";

const $ = (id) => document.getElementById(id);
const configured = firebaseConfig && firebaseConfig.apiKey && !String(firebaseConfig.apiKey).startsWith("PEGAR");
let app, auth, db;
if (configured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
}

const STATUSES = [
  { key: "todo", label: "Por empezar", cls: "c-todo", empty: "No hay tareas pendientes. Creá una con «Nueva tarea»." },
  { key: "doing", label: "En proceso", cls: "c-doing", empty: "Nada en proceso. Arrastrá una tarea acá cuando la empiecen." },
  { key: "done", label: "Finalizado", cls: "c-done", empty: "Todavía no hay tareas finalizadas." },
];
const MAX_BACKUPS = 14, TRASH_DAYS = 30;
let me = null, unsub = null, canWrite = true;
let allTasks = [], tasks = [], trash = [], query_ = "", backedUp = false, vaultConfirm = null;
let editingId = null, confirmId = null, expanded = new Set(), dragId = null;

/* ---------- utilidades ---------- */
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids) if (k) e.append(k);
  return e;
}
const tasksCol = () => collection(db, "tasks");
const taskRef = (id) => doc(db, "tasks", id);
function notice(msg) { $("notice").textContent = msg || ""; $("notice").hidden = !msg; }
function fmtDate(iso) { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("es", { day: "numeric", month: "short" }); }
function todayIso() { const t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); }
const fmtStamp = (ms) => new Date(ms).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const nameOf = (uid) => !uid ? "" : uid === me?.uid ? "vos" : (MEMBERS.find(m => m.uid === uid)?.name || "tu compañero");

/* ---------- login ---------- */
function authMsg(m, ok = false) { $("authMsg").textContent = m || ""; $("authMsg").classList.toggle("ok", ok); }
function authError(e) {
  const c = e?.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found") || c.includes("invalid-email")) return "Email o contraseña incorrectos.";
  if (c.includes("too-many-requests")) return "Demasiados intentos. Esperá unos minutos y probá de nuevo.";
  if (c.includes("network")) return "Sin conexión. Revisá internet y probá de nuevo.";
  return "No se pudo entrar. Probá de nuevo.";
}
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!configured) return authMsg("Falta configurar Firebase (archivo firebase-config.js).");
  $("loginBtn").disabled = true; authMsg("");
  try { await signInWithEmailAndPassword(auth, $("lEmail").value.trim(), $("lPass").value); }
  catch (err) { authMsg(authError(err)); }
  $("loginBtn").disabled = false;
});
$("forgotBtn").addEventListener("click", async () => {
  const email = $("lEmail").value.trim();
  if (!email) return authMsg("Escribí tu email arriba y tocá de nuevo «Olvidé mi contraseña».");
  try { await sendPasswordResetEmail(auth, email); authMsg("Si el email está registrado, te llegó un correo para cambiar la contraseña.", true); }
  catch (err) { authMsg(authError(err)); }
});
$("logoutBtn").addEventListener("click", () => signOut(auth));

function showApp(on) { $("auth").hidden = on; $("app").hidden = !on; }

if (!configured) { showApp(false); authMsg("Falta configurar Firebase (archivo firebase-config.js)."); }
else onAuthStateChanged(auth, (u) => {
  if (unsub) { unsub(); unsub = null; }
  me = u; backedUp = false; allTasks = []; tasks = []; trash = [];
  if (!u) { showApp(false); return; }
  if (!MEMBERS.some(m => m.uid === u.uid)) {
    authMsg("Esta cuenta no tiene acceso al tablero.");
    signOut(auth); return;
  }
  showApp(true); $("lPass").value = ""; authMsg("");
  render();
  unsub = onSnapshot(tasksCol(), { includeMetadataChanges: true }, (snap) => {
    notice("");
    allTasks = snap.docs.map(d => ({ id: d.id, data: d.data() || {} }));
    tasks = allTasks.filter(t => !t.data.deleted);
    trash = allTasks.filter(t => t.data.deleted);
    $("trashBadge").textContent = trash.length; $("trashBadge").hidden = !trash.length;
    render();
    if (!$("vaultOverlay").hidden) renderVault();
    if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) autoBackup();
  }, (err) => {
    notice(err?.code === "permission-denied" ? "Esta cuenta no tiene permiso para ver el tablero. Revisá las reglas de Firestore." : "No se pudieron cargar las tareas. Revisá la conexión.");
  });
});

/* ---------- tablero ---------- */
function readouts() {
  const c = { todo: 0, doing: 0, done: 0 };
  tasks.forEach(t => c[t.data.status || "todo"]++);
  const total = tasks.length, pct = (n) => total ? Math.round(n / total * 100) + "%" : "0%";
  $("gTotal").textContent = total; $("gTodo").textContent = c.todo; $("gDoing").textContent = c.doing; $("gDone").textContent = c.done;
  $("bTotal").style.width = pct(c.done); $("bTodo").style.width = pct(c.todo); $("bDoing").style.width = pct(c.doing); $("bDone").style.width = pct(c.done);
  const owners = [...new Set([...MEMBERS.map(m => m.name), ...tasks.map(t => t.data.owner)].filter(Boolean))];
  $("owners").replaceChildren(...owners.map(o => el("option", { value: o })));
}

function render() {
  readouts();
  const q = query_.trim().toLowerCase(), today = todayIso();
  $("station").replaceChildren(...STATUSES.map(s => {
    const list = tasks.filter(t => (t.data.status || "todo") === s.key)
      .filter(t => !q || [t.data.title, t.data.description, t.data.owner].join(" ").toLowerCase().includes(q))
      .sort((a, b) => (a.data.due || "9999").localeCompare(b.data.due || "9999") || (b.data.createdAt || 0) - (a.data.createdAt || 0));
    const bay = el("div", { class: "bay" });
    if (!list.length) bay.append(el("div", { class: "empty", text: q ? "Ninguna tarea coincide con la búsqueda." : s.empty }));
    list.forEach((t, i) => { const c = card(t, today); c.style.animationDelay = (i * 50) + "ms"; bay.append(c); });
    const mod = el("section", { class: "module " + s.cls, "aria-label": s.label },
      el("div", { class: "module-head" }, el("span", { class: "beacon" }), el("h2", { text: s.label }), el("span", { class: "n", text: String(list.length) })),
      bay);
    mod.addEventListener("dragover", (e) => { if (!dragId) return; e.preventDefault(); mod.classList.add("drop"); });
    mod.addEventListener("dragleave", (e) => { if (!mod.contains(e.relatedTarget)) mod.classList.remove("drop"); });
    mod.addEventListener("drop", (e) => { e.preventDefault(); mod.classList.remove("drop"); if (dragId) setStatus(dragId, s.key); dragId = null; });
    return mod;
  }));
}

function card(t, today) {
  const d = t.data, late = d.due && d.status !== "done" && d.due < today;
  const meta = el("div", { class: "meta" });
  if (d.owner) meta.append(el("span", { class: "chip who", text: "▸ " + d.owner }));
  if (d.due) meta.append(el("span", { class: "chip" + (late ? " late" : ""), text: (late ? "ATRASADA · " : "VENCE · ") + fmtDate(d.due) }));
  if (d.createdBy) meta.append(el("span", { class: "chip", text: "Creada por " + nameOf(d.createdBy) }));

  let desc = null, more = null;
  if (d.description) {
    const open = expanded.has(t.id);
    desc = el("p", { class: "desc" + (open ? "" : " clamp"), text: d.description });
    if (d.description.length > 180 || d.description.split("\n").length > 4)
      more = el("button", { type: "button", class: "more", text: open ? "Ver menos" : "Ver más", onclick: () => { open ? expanded.delete(t.id) : expanded.add(t.id); render(); } });
  }
  const seg = el("div", { class: "seg", role: "group", "aria-label": "Cambiar estado" },
    ...STATUSES.map(s => el("button", { type: "button", class: s.cls, "aria-pressed": String(d.status === s.key), text: s.label, onclick: () => setStatus(t.id, s.key) })));
  const foot = el("div", { class: "card-foot" });
  if (confirmId === t.id) foot.append(el("span", { class: "confirm", text: "¿Mandar a la papelera?" }),
    el("button", { type: "button", class: "ghost", text: "No", onclick: () => { confirmId = null; render(); } }),
    el("button", { type: "button", class: "ghost danger", text: "Sí, borrar", onclick: () => removeTask(t.id) }));
  else foot.append(el("button", { type: "button", class: "ghost", text: "Editar", onclick: () => openEditor(t) }),
    el("button", { type: "button", class: "ghost danger", text: "Borrar", onclick: () => { confirmId = t.id; render(); } }));
  const c = el("article", { class: "card " + (STATUSES.find(s => s.key === d.status)?.cls || "c-todo") + (d.status === "done" ? " is-done" : "") },
    el("h3", { text: d.title || "(sin título)" }), desc, more, meta.childNodes.length ? meta : null, seg, foot);
  c.draggable = true;
  c.addEventListener("dragstart", (e) => { dragId = t.id; c.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", t.id); } catch {} });
  c.addEventListener("dragend", () => { c.classList.remove("dragging"); document.querySelectorAll(".module.drop").forEach(m => m.classList.remove("drop")); });
  return c;
}

/* ---------- edición ---------- */
function openEditor(t) {
  editingId = t ? t.id : null;
  $("editorTitle").textContent = t ? "Editar tarea" : "Nueva tarea";
  $("fTitle").value = t?.data.title || "";
  $("fDesc").value = t?.data.description || "";
  $("fStatus").value = t?.data.status || "todo";
  $("fOwner").value = t?.data.owner || "";
  $("fDue").value = t?.data.due || "";
  $("overlay").hidden = false;
  $("fTitle").focus();
}
function closeEditor() { $("overlay").hidden = true; editingId = null; }

async function guard(fn) {
  try { await fn(); notice(""); return true; }
  catch (e) {
    if (e?.code === "permission-denied") notice("No tenés permiso para guardar. Revisá que tu cuenta esté en las reglas de Firestore.");
    else if (e?.code === "resource-exhausted") notice("Se alcanzó el límite gratuito de Firebase por hoy. Mañana vuelve a funcionar.");
    else notice("No se pudo guardar. Probá de nuevo en un momento.");
    return false;
  }
}
// Con caché local, las escrituras se aplican al instante y se sincronizan solas al volver la conexión.
const write = (p) => {
  p.catch((e) => guard(() => Promise.reject(e))); // si el servidor la rechaza más tarde, avisar igual
  return guard(() => Promise.race([p, new Promise(r => setTimeout(r, 1500))]));
};

function setStatus(id, status) {
  const t = tasks.find(x => x.id === id);
  if (!t || t.data.status === status) return;
  write(updateDoc(taskRef(id), { status, updatedAt: Date.now(), updatedBy: me.uid }));
}
function removeTask(id) { confirmId = null; write(updateDoc(taskRef(id), { deleted: true, deletedAt: Date.now(), deletedBy: me.uid })); }

$("newBtn").addEventListener("click", () => openEditor(null));
$("cancelBtn").addEventListener("click", closeEditor);
$("overlay").addEventListener("click", (e) => { if (e.target === $("overlay")) closeEditor(); });
addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if (!$("overlay").hidden) closeEditor(); $("vaultOverlay").hidden = true; });
$("q").addEventListener("input", (e) => { query_ = e.target.value; render(); });
$("editor").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const title = $("fTitle").value.trim();
  if (!title) { $("fTitle").focus(); return; }
  const body = { title, description: $("fDesc").value.trim(), status: $("fStatus").value, owner: $("fOwner").value.trim(), due: $("fDue").value || "", updatedAt: Date.now(), updatedBy: me.uid };
  const id = editingId;
  $("saveBtn").disabled = true;
  const ok = await write(id ? updateDoc(taskRef(id), body) : addDoc(tasksCol(), { ...body, createdAt: Date.now(), createdBy: me.uid, deleted: false }));
  $("saveBtn").disabled = false;
  if (ok) closeEditor();
});

function syncFx() { $("fxBtn").textContent = window.SPACE.full ? "Efectos: completos" : "Efectos: sobrios"; $("fxBtn").setAttribute("aria-pressed", String(window.SPACE.full)); }
syncFx();
$("fxBtn").addEventListener("click", () => { window.SPACE.full = !window.SPACE.full; try { localStorage.setItem("fx", window.SPACE.full ? "full" : "calm"); } catch {} syncFx(); });

/* ---------- respaldo y papelera ---------- */
const taskPayload = () => allTasks.map(t => ({ id: t.id, ...t.data }));
function vaultMsg(m) { $("vaultMsg").textContent = m || ""; }

async function autoBackup() {
  if (backedUp || !me || !allTasks.length) return;
  backedUp = true;
  try {
    const limit = Date.now() - TRASH_DAYS * 864e5;
    for (const t of trash) if ((t.data.deletedAt || 0) < limit) await deleteDoc(taskRef(t.id));
    const ref = doc(db, "backups", todayIso());
    if ((await getDoc(ref)).exists()) return;
    const data = taskPayload();
    if (JSON.stringify(data).length > 900000) return; // límite de 1 MB por documento
    await setDoc(ref, { createdAt: Date.now(), by: me.uid, count: data.length, tasks: data });
    const all = await getDocs(query(collection(db, "backups"), orderBy("createdAt", "desc")));
    for (const d of all.docs.slice(MAX_BACKUPS)) await deleteDoc(d.ref);
  } catch {}
}

async function renderVault() {
  const sorted = [...trash].sort((a, b) => (b.data.deletedAt || 0) - (a.data.deletedAt || 0));
  $("trashList").replaceChildren(...(sorted.length ? sorted.map(t => el("div", { class: "vrow" },
    el("span", { class: "vt" }, el("span", { text: t.data.title || "(sin título)" }), el("span", { class: "vs", text: "Borrada " + fmtStamp(t.data.deletedAt || 0) + (t.data.deletedBy ? " por " + nameOf(t.data.deletedBy) : "") })),
    el("span", { class: "va" },
      el("button", { type: "button", class: "ghost", text: "Restaurar", onclick: () => write(updateDoc(taskRef(t.id), { deleted: false, deletedAt: null, updatedAt: Date.now(), updatedBy: me.uid })) }),
      vaultConfirm === "p" + t.id
        ? el("button", { type: "button", class: "ghost danger", text: "Confirmar borrado definitivo", onclick: () => { vaultConfirm = null; write(deleteDoc(taskRef(t.id))); } })
        : el("button", { type: "button", class: "ghost danger", text: "Borrar para siempre", onclick: () => { vaultConfirm = "p" + t.id; renderVault(); } }))))
    : [el("p", { class: "vempty", text: "La papelera está vacía." })]));

  let backups = [];
  try { backups = (await getDocs(query(collection(db, "backups"), orderBy("createdAt", "desc")))).docs; } catch {}
  $("backupList").replaceChildren(...(backups.length ? backups.map(b => { const d = b.data(); return el("div", { class: "vrow" },
    el("span", { class: "vt" }, el("span", { text: fmtStamp(d.createdAt) }), el("span", { class: "vs", text: d.count + " tareas" })),
    el("span", { class: "va" },
      el("button", { type: "button", class: "ghost", text: "Descargar", onclick: () => saveFile("tareas-" + b.id + ".json", d.tasks) }),
      vaultConfirm === "b" + b.id
        ? el("button", { type: "button", class: "ghost danger", text: "Confirmar: volver a esta copia", onclick: () => { vaultConfirm = null; restore(d.tasks); } })
        : el("button", { type: "button", class: "ghost", text: "Restaurar", onclick: () => { vaultConfirm = "b" + b.id; renderVault(); } }))); })
    : [el("p", { class: "vempty", text: "Todavía no hay copias. La primera se guarda hoy en cuanto haya tareas." })]));
}

function saveFile(filename, data) {
  const blob = new Blob([JSON.stringify({ app: "tablero-tareas", version: 1, exportedAt: new Date().toISOString(), tasks: data }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  vaultMsg("Copia descargada: " + filename);
}

async function restore(list) {
  if (!Array.isArray(list)) { vaultMsg("El archivo no es una copia válida del tablero."); return; }
  let n = 0;
  vaultMsg("Restaurando…");
  for (const t of list) {
    if (!t || typeof t.id !== "string" || typeof t.title !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(t.id)) continue;
    const body = { title: String(t.title).slice(0, 140), description: String(t.description || "").slice(0, 4000),
      status: ["todo", "doing", "done"].includes(t.status) ? t.status : "todo", owner: String(t.owner || "").slice(0, 40),
      due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || "") ? t.due : "", createdAt: Number(t.createdAt) || Date.now(), createdBy: typeof t.createdBy === "string" ? t.createdBy : null,
      deleted: !!t.deleted, deletedAt: Number(t.deletedAt) || null, updatedAt: Date.now(), updatedBy: me.uid };
    if (await write(setDoc(taskRef(t.id), body))) n++;
  }
  vaultMsg(n + " tareas restauradas.");
  renderVault();
}

$("vaultBtn").addEventListener("click", () => { vaultConfirm = null; vaultMsg(""); $("vaultOverlay").hidden = false; renderVault(); });
$("vaultClose").addEventListener("click", () => { $("vaultOverlay").hidden = true; });
$("vaultOverlay").addEventListener("click", (e) => { if (e.target === $("vaultOverlay")) $("vaultOverlay").hidden = true; });
$("exportBtn").addEventListener("click", () => saveFile("tareas-" + todayIso() + ".json", taskPayload()));
$("importFile").addEventListener("change", async (e) => {
  const f = e.target.files?.[0]; e.target.value = "";
  if (!f) return;
  try { const j = JSON.parse(await f.text()); await restore(j.tasks); } catch { vaultMsg("El archivo no es una copia válida del tablero."); }
});
