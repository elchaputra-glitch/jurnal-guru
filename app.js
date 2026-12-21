// =========================================================================
// [CONFIG] KONEKSI SUPABASE & STATE GLOBAL
// =========================================================================
const SUPABASE_URL = "https://rvcqszgjcyvftuxuirsl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ2Y3FzemdqY3l2ZnR1eHVpcnNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NjUyMzksImV4cCI6MjExMjA0MTIzOX0.7z7VrwMd0VvBGtVG-UA4zC4yN0i7f0_4nzrC-jMRiPk";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let authMode = "login";
let profilData = null;
let mapelList = [];
let kaldikList = [];
let jadwalList = [];
let atpList = [];
let jurnalData = [];
let siswaData = [];
let absensiMap = {};
let nilaiMap = {};

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

function showToast(msg, type = "success") {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = `fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-white text-xs font-semibold ${type === "error" ? "bg-red-600" : "bg-emerald-700"}`;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3200);
}

function escapeHTML(str) {
  if (!str) return "";
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// =========================================================================
// [PAGE 0] AUTH & NAVIGASI SIDEBAR
// =========================================================================
function switchAuthMode(mode) {
  authMode = mode;
  document.getElementById("nama-field").classList.toggle("hidden", mode === "login");
  document.getElementById("auth-submit-btn").textContent = mode === "login" ? "Masuk ke Dasbor" : "Daftar Akun Baru";
  document.getElementById("tab-login").className = mode === "login"
    ? "py-2 text-xs font-semibold rounded-lg bg-white text-emerald-700 shadow-sm"
    : "py-2 text-xs font-semibold rounded-lg text-slate-600";
  document.getElementById("tab-register").className = mode === "register"
    ? "py-2 text-xs font-semibold rounded-lg bg-white text-emerald-700 shadow-sm"
    : "py-2 text-xs font-semibold rounded-lg text-slate-600";
}

document.getElementById("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  if (authMode === "register") {
    const fullName = document.getElementById("auth-nama").value.trim();
    const { error } = await supabaseClient.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
    if (error) return showToast(error.message, "error");
    showToast("Pendaftaran berhasil! Silakan masuk.");
    switchAuthMode("login");
  } else {
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) return showToast(error.message, "error");
  }
});

supabaseClient.auth.onAuthStateChange(async (_event, session) => {
  if (session?.user) {
    currentUser = session.user;
    document.getElementById("auth-section").classList.add("hidden");
    document.getElementById("app-section").classList.remove("hidden");
    document.getElementById("user-display-name").textContent = currentUser.user_metadata?.full_name || currentUser.email;
    const today = new Date().toISOString().split("T")[0];
    document.getElementById("jurnal-tanggal").value = today;
    document.getElementById("absensi-tanggal").value = today;
    renderMingguBulanConfig();
    await Promise.all([fetchProfil(), fetchMapel(), fetchKaldik(), fetchJadwal(), fetchJurnal(), fetchSiswa()]);
    await Promise.all([fetchAbsensi(), fetchNilai()]);
    lucide.createIcons();
  } else {
    currentUser = null;
    document.getElementById("auth-section").classList.remove("hidden");
    document.getElementById("app-section").classList.add("hidden");
    lucide.createIcons();
  }
});

async function handleLogout() { await supabaseClient.auth.signOut(); }
function toggleSidebar() {
  document.getElementById("sidebar").classList.toggle("-translate-x-full");
  document.getElementById("sidebar-backdrop").classList.toggle("hidden");
}

function switchView(viewName) {
  document.querySelectorAll(".view-section").forEach((el) => el.classList.add("hidden"));
  document.getElementById(`view-${viewName}`)?.classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.className = "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50";
  });
  const active = document.getElementById(`nav-${viewName}`);
  if (active) active.className = "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700";
  if (window.innerWidth < 1024) {
    document.getElementById("sidebar").classList.add("-translate-x-full");
    document.getElementById("sidebar-backdrop").classList.add("hidden");
  }
  lucide.createIcons();
}

// =========================================================================
// [MENU 1] MATA PELAJARAN & DOKUMEN CP
// =========================================================================
async function fetchMapel() {
  const { data } = await supabaseClient.from("mata_pelajaran").select("*").order("created_at", { ascending: true });
  mapelList = data || [];
  renderMapelGrid();
  syncMapelDropdowns();
}

function syncMapelDropdowns() {
  const opts = `<option value="">-- Pilih Mata Pelajaran --</option>` +
    mapelList.map((m) => `<option value="${m.id}">${escapeHTML(m.nama_mapel)} (${escapeHTML(m.fase)} • ${escapeHTML(m.kelas)})</option>`).join("");
  ["jadwal-mapel-id", "rpe-mapel-id", "atp-mapel-id", "prota-mapel-id"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) { const prev = el.value; el.innerHTML = opts; if (prev) el.value = prev; }
  });
}

function renderMapelGrid() {
  const grid = document.getElementById("mapel-grid");
  if (!mapelList.length) {
    grid.innerHTML = `<div class="col-span-full bg-white p-8 rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-400">Belum ada mata pelajaran. Klik <strong>+ Tambah Mapel</strong>.</div>`;
    return;
  }
  grid.innerHTML = mapelList.map((m) => `
    <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
      <div class="flex items-start justify-between gap-2">
        <div>
          <span class="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">${escapeHTML(m.fase)} • ${escapeHTML(m.jp_per_minggu)} JP/Minggu</span>
          <h3 class="text-sm font-bold text-slate-900 mt-1">${escapeHTML(m.nama_mapel)}</h3>
          <p class="text-[11px] text-slate-500">Kelas: ${escapeHTML(m.kelas)} &bull; TA ${escapeHTML(m.tahun_ajaran || "2026/2027")}</p>
        </div>
        <div class="flex items-center gap-1">
          <button onclick="openMapelModal('${m.id}')" class="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50"><i data-lucide="pencil" class="w-4 h-4"></i></button>
          <button onclick="deleteMapel('${m.id}')" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
        </div>
      </div>
      <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px] text-slate-500 line-clamp-3">${escapeHTML(m.isi_cp)}</div>
    </div>
  `).join("");
  lucide.createIcons();
}

function openMapelModal(id = null) {
  document.getElementById("mapel-form").reset();
  document.getElementById("mapel-id").value = "";
  document.getElementById("mapel-modal-title").textContent = id ? "Edit Mata Pelajaran & CP" : "Tambah Mata Pelajaran & CP";
  if (id) {
    const m = mapelList.find((x) => x.id === id);
    if (m) {
      document.getElementById("mapel-id").value = m.id;
      document.getElementById("mapel-nama").value = m.nama_mapel;
      document.getElementById("mapel-fase").value = m.fase;
      document.getElementById("mapel-kelas").value = m.kelas;
      document.getElementById("mapel-jp").value = m.jp_per_minggu;
      document.getElementById("mapel-ta").value = m.tahun_ajaran || "2026/2027";
      document.getElementById("mapel-nama-file").value = m.nama_file_cp || "";
      document.getElementById("mapel-isi-cp").value = m.isi_cp;
    }
  }
  document.getElementById("mapel-modal").classList.remove("hidden");
  lucide.createIcons();
}
function closeMapelModal() { document.getElementById("mapel-modal").classList.add("hidden"); }

async function extractTextFromFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".txt")) return await file.text();
  if (name.endsWith(".docx") && window.mammoth) {
    const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return res.value;
  }
  if (name.endsWith(".pdf") && window.pdfjsLib) {
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = "";
    for (let i = 1; i <= Math.min(pdf.numPages, 35); i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      text += content.items.map((it) => it.str).join(" ") + "\n";
    }
    return text;
  }
  return "";
}

async function handleCPFileUpload(e) {
  const file = e.target.files[0]; if (!file) return;
  const text = await extractTextFromFile(file);
  if (text.trim()) {
    document.getElementById("mapel-nama-file").value = file.name;
    document.getElementById("mapel-isi-cp").value = text.trim();
    showToast("Teks CP berhasil diekstrak!");
  } else showToast("Gagal membaca file.", "error");
}

document.getElementById("mapel-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("mapel-id").value;
  const payload = {
    user_id: currentUser.id,
    nama_mapel: document.getElementById("mapel-nama").value.trim(),
    fase: document.getElementById("mapel-fase").value,
    kelas: document.getElementById("mapel-kelas").value.trim(),
    jp_per_minggu: Number(document.getElementById("mapel-jp").value) || 2,
    tahun_ajaran: document.getElementById("mapel-ta").value.trim(),
    nama_file_cp: document.getElementById("mapel-nama-file").value || "Input Manual",
    isi_cp: document.getElementById("mapel-isi-cp").value.trim(),
  };
  const { error } = id
    ? await supabaseClient.from("mata_pelajaran").update(payload).eq("id", id)
    : await supabaseClient.from("mata_pelajaran").insert([payload]);
  if (error) return showToast(error.message, "error");
  closeMapelModal(); showToast("Mapel disimpan!"); fetchMapel();
});

async function deleteMapel(id) {
  if (!confirm("Hapus mata pelajaran ini?")) return;
  await supabaseClient.from("mata_pelajaran").delete().eq("id", id);
  fetchMapel();
}

// =========================================================================
// [MENU 2] KALDIK & JADWAL GURU
// =========================================================================
async function fetchKaldik() {
  const { data } = await supabaseClient.from("dokumen_kaldik").select("*").order("created_at", { ascending: false });
  kaldikList = data || [];
  document.getElementById("rpe-kaldik-id").innerHTML = `<option value="">-- Kaldik Standar --</option>` +
    kaldikList.map((k) => `<option value="${k.id}">${escapeHTML(k.nama_kaldik)}</option>`).join("");
  document.getElementById("kaldik-list").innerHTML = kaldikList.length
    ? kaldikList.map((k) => `<div class="flex justify-between items-center p-2 rounded-xl bg-slate-50"><a href="${escapeHTML(k.link_drive)}" target="_blank" class="text-blue-600 font-semibold truncate">🔗 ${escapeHTML(k.nama_kaldik)}</a><button onclick="deleteKaldik('${k.id}')" class="text-red-500"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button></div>`).join("")
    : `<p class="text-slate-400">Belum ada Kaldik.</p>`;
  lucide.createIcons();
}

async function handleKaldikFileRead(e) {
  const file = e.target.files[0]; if (!file) return;
  const text = await extractTextFromFile(file);
  if (text.trim()) { document.getElementById("kaldik-catatan").value = text.trim().slice(0, 4000); showToast("Teks Kaldik terbaca!"); }
}

document.getElementById("kaldik-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id,
    nama_kaldik: document.getElementById("kaldik-nama").value.trim(),
    tahun_ajaran: document.getElementById("kaldik-ta").value.trim(),
    semester: document.getElementById("kaldik-semester").value,
    link_drive: document.getElementById("kaldik-link").value.trim(),
    catatan_minggu_efektif: document.getElementById("kaldik-catatan").value.trim(),
  };
  const { error } = await supabaseClient.from("dokumen_kaldik").insert([payload]);
  if (error) return showToast(error.message, "error");
  document.getElementById("kaldik-form").reset(); showToast("Kaldik disimpan!"); fetchKaldik();
});

async function deleteKaldik(id) { await supabaseClient.from("dokumen_kaldik").delete().eq("id", id); fetchKaldik(); }

async function fetchJadwal() {
  const { data } = await supabaseClient.from("jadwal_guru").select("*").order("created_at", { ascending: true });
  jadwalList = data || [];
  const totalJP = jadwalList.reduce((acc, j) => acc + (Number(j.jumlah_jam) || 0), 0);
  document.getElementById("jadwal-total-jp").textContent = `Total: ${totalJP} JP`;
  document.getElementById("jadwal-list").innerHTML = jadwalList.length
    ? jadwalList.map((j) => `<div class="flex justify-between items-center p-2 rounded-xl bg-slate-50"><div><p class="font-bold">${escapeHTML(j.hari)} (${escapeHTML(j.jam_ke)}) • ${j.jumlah_jam} JP</p><p class="text-[10px] text-slate-500">${escapeHTML(j.nama_mapel)} — ${escapeHTML(j.kelas)}</p></div><button onclick="deleteJadwal('${j.id}')" class="text-red-500"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button></div>`).join("")
    : `<p class="text-slate-400">Belum ada jadwal.</p>`;
  lucide.createIcons();
}

document.getElementById("jadwal-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelObj = mapelList.find((m) => m.id === document.getElementById("jadwal-mapel-id").value);
  if (!mapelObj) return showToast("Pilih mapel!", "error");
  const { error } = await supabaseClient.from("jadwal_guru").insert([{
    user_id: currentUser.id, mapel_id: mapelObj.id, nama_mapel: mapelObj.nama_mapel,
    kelas: document.getElementById("jadwal-kelas").value.trim(),
    hari: document.getElementById("jadwal-hari").value,
    jam_ke: document.getElementById("jadwal-jam-ke").value.trim(),
    jumlah_jam: Number(document.getElementById("jadwal-jumlah-jp").value) || 2,
  }]);
  if (error) return showToast(error.message, "error");
  document.getElementById("jadwal-form").reset(); showToast("Jadwal ditambah!"); fetchJadwal();
});

async function deleteJadwal(id) { await supabaseClient.from("jadwal_guru").delete().eq("id", id); fetchJadwal(); }

// =========================================================================
// [MENU 3] RPE (RINCIAN PEKAN EFEKTIF)
// =========================================================================
document.getElementById("rpe-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelObj = mapelList.find((m) => m.id === document.getElementById("rpe-mapel-id").value);
  if (!mapelObj) return showToast("Pilih mapel!", "error");
  const kaldikObj = kaldikList.find((k) => k.id === document.getElementById("rpe-kaldik-id").value) || kaldikList[0];
  const btn = document.getElementById("btn-generate-rpe");
  btn.disabled = true; btn.textContent = "Memproses RPE...";
  try {
    const res = await fetch("/api/ai", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "RPE", mapel: mapelObj.nama_mapel, kelas: mapelObj.kelas, fase: mapelObj.fase,
        jpPerMinggu: mapelObj.jp_per_minggu, semester: document.getElementById("rpe-semester").value,
        tahunAjaran: mapelObj.tahun_ajaran,
        jadwalTeks: jadwalList.filter((j) => j.mapel_id === mapelObj.id).map((j) => `${j.hari} (${j.kelas}, ${j.jumlah_jam} JP)`).join("; "),
        kaldikTeks: kaldikObj?.catatan_minggu_efektif || "", referensiCP: mapelObj.isi_cp,
        detail: document.getElementById("rpe-catatan").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    document.getElementById("rpe-output").innerHTML = data.result;
    document.getElementById("btn-word-rpe").disabled = false;
    await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id, mapel_id: mapelObj.id, jenis_dokumen: "RPE",
      judul_dokumen: `RPE ${mapelObj.nama_mapel}`, konten_html: data.result,
    }]);
    showToast("RPE berhasil dibuat!");
  } catch (err) { showToast(err.message, "error"); }
  finally { btn.disabled = false; btn.textContent = "Proses RPE Sekarang"; }
});

// =========================================================================
// [MENU 4] ATP (ALUR TUJUAN PEMBELAJARAN)
// =========================================================================
async function onSelectATPMapel() {
  const mapelId = document.getElementById("atp-mapel-id").value;
  if (!mapelId) { atpList = []; renderATPView(); return; }
  const { data } = await supabaseClient.from("atp_tp").select("*").eq("mapel_id", mapelId).order("urutan", { ascending: true });
  atpList = data || [];
  renderATPView();
}

document.getElementById("atp-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelObj = mapelList.find((m) => m.id === document.getElementById("atp-mapel-id").value);
  if (!mapelObj) return showToast("Pilih mapel!", "error");
  if (atpList.length && !confirm("Analisis ulang akan mengganti daftar ATP mapel ini. Lanjutkan?")) return;
  const btn = document.getElementById("btn-generate-atp");
  btn.disabled = true; btn.textContent = "Menganalisis CP...";
  try {
    const res = await fetch("/api/ai", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "ATP", mapel: mapelObj.nama_mapel, kelas: mapelObj.kelas, fase: mapelObj.fase,
        jpPerMinggu: mapelObj.jp_per_minggu, referensiCP: mapelObj.isi_cp,
        topik: document.getElementById("atp-topik-konteks").value.trim(),
        jumlahTP: document.getElementById("atp-jumlah-tp").value.trim(),
        detail: document.getElementById("atp-catatan").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    await supabaseClient.from("atp_tp").delete().eq("mapel_id", mapelObj.id);
    const rows = (data.items || []).map((it, idx) => ({
      user_id: currentUser.id, mapel_id: mapelObj.id, urutan: idx + 1,
      kode_tp: it.kode_tp || `TP-${String(idx + 1).padStart(2, "0")}`,
      semester: it.semester === "Genap" ? "Genap" : "Ganjil",
      elemen: it.elemen || "-", capaian_pembelajaran: it.capaian_pembelajaran || "-",
      level_solo: it.level_solo || "Relational", tujuan_pembelajaran: it.tujuan_pembelajaran || "-",
      topik_materi: it.topik_materi || "-", strategi_model: it.strategi_model || "PjBL",
      metode_pembelajaran: it.metode_pembelajaran || "Diskusi & Praktik",
      alokasi_jp: Number(it.alokasi_jp) || mapelObj.jp_per_minggu || 4,
    }));
    await supabaseClient.from("atp_tp").insert(rows);
    showToast(`Berhasil menyusun ${rows.length} TP!`);
    await onSelectATPMapel();
  } catch (err) { showToast(err.message, "error"); }
  finally { btn.disabled = false; btn.textContent = "Analisis CP → ATP"; }
});

function renderATPView() {
  const flowEl = document.getElementById("atp-flow-container");
  const tbody = document.getElementById("atp-tbody");
  const totalJP = atpList.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const ganjilJP = atpList.filter((x) => x.semester === "Ganjil").reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const genapJP = atpList.filter((x) => x.semester === "Genap").reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  document.getElementById("atp-stat-total").textContent = `Total: ${atpList.length} TP (${totalJP} JP)`;
  document.getElementById("atp-stat-ganjil").textContent = `Ganjil: ${ganjilJP} JP`;
  document.getElementById("atp-stat-genap").textContent = `Genap: ${genapJP} JP`;
  document.getElementById("btn-word-atp").disabled = atpList.length === 0;

  if (!atpList.length) {
    flowEl.innerHTML = `<p class="text-slate-400">Belum ada alur TP.</p>`;
    tbody.innerHTML = `<tr><td colspan="9" class="p-6 text-center text-slate-400">Belum ada data ATP.</td></tr>`;
    return;
  }

  // Tabel Flowchart Grid 3 Kolom dengan Anak Panah
  let gridHtml = `<table class="w-full border-separate" style="border-spacing:6px"><tbody>`;
  for (let i = 0; i < atpList.length; i += 3) {
    const chunk = atpList.slice(i, i + 3);
    gridHtml += `<tr>`;
    chunk.forEach((it, idx) => {
      const bg = it.semester === "Ganjil" ? "bg-emerald-50 border-emerald-300" : "bg-teal-50 border-teal-300";
      gridHtml += `<td class="border-2 rounded-xl p-2.5 align-top w-[30%] ${bg}">
        <div class="text-[10px] font-bold text-slate-700 flex justify-between"><span>${escapeHTML(it.kode_tp)} • ${escapeHTML(it.semester)}</span><span>${it.alokasi_jp} JP</span></div>
        <div class="text-[11px] font-semibold text-slate-900 mt-1">${escapeHTML(it.topik_materi)}</div>
        <div class="text-[10px] text-slate-600 mt-0.5">${escapeHTML(it.level_solo)}</div>
      </td>`;
      if (idx < chunk.length - 1) gridHtml += `<td class="text-center font-bold text-emerald-600 text-base w-[5%]">➔</td>`;
    });
    gridHtml += `</tr>`;
    if (i + 3 < atpList.length) {
      gridHtml += `<tr><td colspan="5" class="text-center text-emerald-600 font-bold text-sm">⬇</td></tr>`;
    }
  }
  gridHtml += `</tbody></table>`;
  flowEl.innerHTML = gridHtml;

  tbody.innerHTML = atpList.map((it, idx) => `
    <tr class="hover:bg-slate-50 align-top">
      <td class="p-2.5 font-bold">#${idx + 1} <button onclick="moveATPItem(${idx},-1)" ${idx===0?"disabled":""}>↑</button><button onclick="moveATPItem(${idx},1)" ${idx===atpList.length-1?"disabled":""}>↓</button><br><span class="text-[10px] px-1.5 rounded bg-emerald-100 text-emerald-800">${escapeHTML(it.semester)}</span></td>
      <td class="p-2.5 font-semibold">${escapeHTML(it.elemen)}</td>
      <td class="p-2.5 text-[11px] text-slate-600">${escapeHTML(it.capaian_pembelajaran)}</td>
      <td class="p-2.5"><strong>${escapeHTML(it.kode_tp)}</strong> <span class="text-[10px] bg-amber-100 px-1 rounded">${escapeHTML(it.level_solo)}</span><br>${escapeHTML(it.tujuan_pembelajaran)}</td>
      <td class="p-2.5">${escapeHTML(it.topik_materi)}</td>
      <td class="p-2.5">${escapeHTML(it.strategi_model)}</td>
      <td class="p-2.5">${escapeHTML(it.metode_pembelajaran)}</td>
      <td class="p-2.5 text-center font-bold">${it.alokasi_jp} JP</td>
      <td class="p-2.5 text-center whitespace-nowrap">
        <button onclick="openATPModal('${it.id}')" class="text-amber-600 mr-1">Edit</button>
        <button onclick="deleteATPItem('${it.id}')" class="text-red-600">Hapus</button>
      </td>
    </tr>
  `).join("");
}

function openATPModal(id = null) {
  const mapelId = document.getElementById("atp-mapel-id").value;
  if (!mapelId) return showToast("Pilih mata pelajaran dulu.", "error");
  document.getElementById("atp-item-form").reset();
  document.getElementById("atp-item-id").value = "";
  document.getElementById("atp-item-kode").value = `TP-${String(atpList.length + 1).padStart(2, "0")}`;
  document.getElementById("atp-item-urutan").value = atpList.length + 1;
  document.getElementById("atp-item-jp").value = 4;
  if (id) {
    const it = atpList.find((x) => x.id === id);
    if (it) {
      document.getElementById("atp-item-id").value = it.id;
      document.getElementById("atp-item-kode").value = it.kode_tp;
      document.getElementById("atp-item-urutan").value = it.urutan;
      document.getElementById("atp-item-semester").value = it.semester;
      document.getElementById("atp-item-jp").value = it.alokasi_jp;
      document.getElementById("atp-item-elemen").value = it.elemen;
      document.getElementById("atp-item-solo").value = it.level_solo;
      document.getElementById("atp-item-cp").value = it.capaian_pembelajaran;
      document.getElementById("atp-item-tp").value = it.tujuan_pembelajaran;
      document.getElementById("atp-item-materi").value = it.topik_materi;
      document.getElementById("atp-item-strategi").value = it.strategi_model;
      document.getElementById("atp-item-metode").value = it.metode_pembelajaran;
    }
  }
  document.getElementById("atp-modal").classList.remove("hidden");
}
function closeATPModal() { document.getElementById("atp-modal").classList.add("hidden"); }

document.getElementById("atp-item-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("atp-item-id").value;
  const payload = {
    user_id: currentUser.id, mapel_id: document.getElementById("atp-mapel-id").value,
    kode_tp: document.getElementById("atp-item-kode").value.trim(),
    urutan: Number(document.getElementById("atp-item-urutan").value) || 1,
    semester: document.getElementById("atp-item-semester").value,
    alokasi_jp: Number(document.getElementById("atp-item-jp").value) || 2,
    elemen: document.getElementById("atp-item-elemen").value.trim(),
    level_solo: document.getElementById("atp-item-solo").value,
    capaian_pembelajaran: document.getElementById("atp-item-cp").value.trim(),
    tujuan_pembelajaran: document.getElementById("atp-item-tp").value.trim(),
    topik_materi: document.getElementById("atp-item-materi").value.trim(),
    strategi_model: document.getElementById("atp-item-strategi").value.trim(),
    metode_pembelajaran: document.getElementById("atp-item-metode").value.trim(),
  };
  const { error } = id
    ? await supabaseClient.from("atp_tp").update(payload).eq("id", id)
    : await supabaseClient.from("atp_tp").insert([payload]);
  if (error) return showToast(error.message, "error");
  closeATPModal(); showToast("TP disimpan!"); await onSelectATPMapel();
});

async function moveATPItem(idx, dir) {
  const t = idx + dir; if (t < 0 || t >= atpList.length) return;
  await Promise.all([
    supabaseClient.from("atp_tp").update({ urutan: t + 1 }).eq("id", atpList[idx].id),
    supabaseClient.from("atp_tp").update({ urutan: idx + 1 }).eq("id", atpList[t].id),
  ]);
  await onSelectATPMapel();
}
async function deleteATPItem(id) {
  if (!confirm("Hapus TP ini?")) return;
  await supabaseClient.from("atp_tp").delete().eq("id", id);
  await onSelectATPMapel();
}

function downloadATPWord() {
  downloadWordFromElement("atp-flow-container", "ATP_Flowchart", true);
}

// =========================================================================
// [MENU 5] PROTA & PROMES (DINAMIS 4 ATAU 5 MINGGU PER BULAN)
// =========================================================================
const DAFTAR_BULAN_GANJIL = [
  { nama: "Juli", defaultMinggu: 5 },
  { nama: "Agustus", defaultMinggu: 4 },
  { nama: "September", defaultMinggu: 4 },
  { nama: "Oktober", defaultMinggu: 5 },
  { nama: "November", defaultMinggu: 4 },
  { nama: "Desember", defaultMinggu: 4 },
];
const DAFTAR_BULAN_GENAP = [
  { nama: "Januari", defaultMinggu: 4 },
  { nama: "Februari", defaultMinggu: 4 },
  { nama: "Maret", defaultMinggu: 4 },
  { nama: "April", defaultMinggu: 5 },
  { nama: "Mei", defaultMinggu: 4 },
  { nama: "Juni", defaultMinggu: 4 },
];

function renderMingguBulanConfig() {
  const sem = document.getElementById("prota-semester").value;
  let bulanList = [];
  if (sem === "Ganjil") bulanList = DAFTAR_BULAN_GANJIL;
  else if (sem === "Genap") bulanList = DAFTAR_BULAN_GENAP;
  else bulanList = [...DAFTAR_BULAN_GANJIL, ...DAFTAR_BULAN_GENAP];

  document.getElementById("prota-minggu-config").innerHTML = bulanList.map((b) => `
    <div class="bg-white border border-slate-200 rounded-lg p-2 flex items-center justify-between gap-1">
      <span class="text-[11px] font-semibold text-slate-700">${b.nama}</span>
      <select data-bulan="${b.nama}" class="minggu-select text-[11px] font-bold text-emerald-700 border border-slate-200 rounded px-1 py-0.5 bg-emerald-50">
        <option value="4" ${b.defaultMinggu === 4 ? "selected" : ""}>4 Mgg</option>
        <option value="5" ${b.defaultMinggu === 5 ? "selected" : ""}>5 Mgg</option>
      </select>
    </div>
  `).join("");
}

document.getElementById("prota-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelObj = mapelList.find((m) => m.id === document.getElementById("prota-mapel-id").value);
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu!", "error");

  const { data: tpData } = await supabaseClient.from("atp_tp").select("*").eq("mapel_id", mapelObj.id).order("urutan", { ascending: true });
  const konfigMinggu = {};
  document.querySelectorAll(".minggu-select").forEach((sel) => {
    konfigMinggu[sel.dataset.bulan] = Number(sel.value) || 4;
  });

  const btn = document.getElementById("btn-generate-prota");
  btn.disabled = true; btn.textContent = "Menyusun Prota & Promes...";
  try {
    const res = await fetch("/api/ai", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "PROTA_PROMES",
        mapel: mapelObj.nama_mapel, kelas: mapelObj.kelas, fase: mapelObj.fase,
        jpPerMinggu: mapelObj.jp_per_minggu, tahunAjaran: mapelObj.tahun_ajaran,
        semester: document.getElementById("prota-semester").value,
        jadwalTeks: jadwalList.filter((j) => j.mapel_id === mapelObj.id).map((j) => `${j.hari} (${j.kelas}, ${j.jumlah_jam} JP)`).join("; "),
        kaldikTeks: kaldikList[0]?.catatan_minggu_efektif || "",
        atpItems: tpData || [],
        konfigMinggu,
        detail: document.getElementById("prota-catatan").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    document.getElementById("prota-output").innerHTML = data.result;
    document.getElementById("btn-word-prota").disabled = false;
    await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id, mapel_id: mapelObj.id, jenis_dokumen: "PROTA_PROMES",
      judul_dokumen: `Prota & Promes ${mapelObj.nama_mapel}`, konten_html: data.result,
    }]);
    showToast("Prota & Promes berhasil dibuat!");
  } catch (err) { showToast(err.message, "error"); }
  finally { btn.disabled = false; btn.textContent = "Proses Prota & Promes"; }
});

// =========================================================================
// [MENU 6, 7, 8, 9] JURNAL, ABSENSI, NILAI, PROFIL & EXPORT WORD
// =========================================================================
async function fetchProfil() {
  const { data } = await supabaseClient.from("profil_sekolah").select("*").single();
  profilData = data || null;
  if (data) {
    document.getElementById("prof-sekolah").value = data.nama_sekolah || "";
    document.getElementById("prof-alamat").value = data.alamat_sekolah || "";
    document.getElementById("prof-nip-guru").value = data.nip_guru || "";
    document.getElementById("prof-kepsek").value = data.nama_kepsek || "";
    document.getElementById("prof-nip-kepsek").value = data.nip_kepsek || "";
    document.getElementById("user-school-display").textContent = data.nama_sekolah || "Atur Profil Sekolah";
    if (data.kop_gambar) document.getElementById("kop-preview-box").innerHTML = `<img src="${data.kop_gambar}" class="max-h-24 mx-auto" />`;
  }
}

function handleKopUpload(e) {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    profilData = { ...(profilData || {}), kop_gambar: r.result };
    document.getElementById("kop-preview-box").innerHTML = `<img src="${r.result}" class="max-h-24 mx-auto" />`;
  };
  r.readAsDataURL(file);
}

document.getElementById("profil-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await supabaseClient.from("profil_sekolah").upsert({
    user_id: currentUser.id,
    nama_sekolah: document.getElementById("prof-sekolah").value.trim(),
    alamat_sekolah: document.getElementById("prof-alamat").value.trim(),
    nip_guru: document.getElementById("prof-nip-guru").value.trim(),
    nama_kepsek: document.getElementById("prof-kepsek").value.trim(),
    nip_kepsek: document.getElementById("prof-nip-kepsek").value.trim(),
    kop_gambar: profilData?.kop_gambar || null,
  });
  if (error) return showToast(error.message, "error");
  showToast("Profil disimpan!"); fetchProfil();
});

function buildKopHTML() {
  return profilData?.kop_gambar
    ? `<div style="text-align:center;margin-bottom:10px;"><img src="${profilData.kop_gambar}" style="max-width:100%;" /></div>`
    : (profilData?.nama_sekolah ? `<h2 style="text-align:center;margin:0;border-bottom:2px solid #000;padding-bottom:6px;">${escapeHTML(profilData.nama_sekolah)}</h2>` : "");
}

function downloadWordFromElement(elementId, prefix, landscape = false) {
  const content = document.getElementById(elementId).innerHTML;
  const pageCSS = landscape ? "@page { size: landscape; margin: 1.2cm; }" : "@page { margin: 1.5cm; }";
  const html = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word'>
    <head><meta charset='utf-8'><style>${pageCSS} body{font-family:'Times New Roman',serif;font-size:10pt;} table{width:100%;border-collapse:collapse;} th,td{border:1px solid #000;padding:4px;font-size:9pt;}</style></head>
    <body>${buildKopHTML()}${content}</body></html>`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", html], { type: "application/msword" }));
  a.download = `${prefix}.doc`; a.click();
}

async function fetchJurnal() {
  const { data } = await supabaseClient.from("jurnal_mengajar").select("*").order("tanggal", { ascending: false });
  jurnalData = data || []; renderJurnalTable();
}
function renderJurnalTable() {
  const b = document.getElementById("filter-bulan").value;
  const list = b ? jurnalData.filter((j) => j.tanggal?.startsWith(b)) : jurnalData;
  document.getElementById("jurnal-tbody").innerHTML = list.map((j) => `
    <tr><td class="p-2">${escapeHTML(j.tanggal)}</td><td class="p-2">${escapeHTML(j.jam_ke)}</td><td class="p-2 font-bold">${escapeHTML(j.kelas)}</td>
    <td class="p-2">${escapeHTML(j.mata_pelajaran)}</td><td class="p-2">${escapeHTML(j.materi)}</td><td class="p-2">${escapeHTML(j.kehadiran)}</td>
    <td class="p-2">${escapeHTML(j.refleksi || "-")}</td><td class="p-2 no-print"><button onclick="deleteJurnal('${j.id}')" class="text-red-600">Hapus</button></td></tr>`).join("");
}
document.getElementById("jurnal-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id, tanggal: document.getElementById("jurnal-tanggal").value,
    jam_ke: document.getElementById("jurnal-jam").value.trim(), kelas: document.getElementById("jurnal-kelas").value.trim(),
    mata_pelajaran: document.getElementById("jurnal-mapel").value.trim(), materi: document.getElementById("jurnal-materi").value.trim(),
    kehadiran: document.getElementById("jurnal-kehadiran").value.trim(), foto_url: document.getElementById("jurnal-foto").value.trim(),
    refleksi: document.getElementById("jurnal-refleksi").value.trim(),
  };
  await supabaseClient.from("jurnal_mengajar").insert([payload]);
  document.getElementById("jurnal-form").reset(); showToast("Jurnal disimpan!"); fetchJurnal();
});
function resetJurnalForm() { document.getElementById("jurnal-form").reset(); }
async function deleteJurnal(id) { await supabaseClient.from("jurnal_mengajar").delete().eq("id", id); fetchJurnal(); }
function exportJurnalCSV() {
  const csv = "\uFEFF" + jurnalData.map((j) => [j.tanggal, j.jam_ke, j.kelas, j.mata_pelajaran, j.materi, j.kehadiran].join(",")).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "Jurnal.csv"; a.click();
}
function printLaporanPDF() { document.getElementById("print-kop-area").innerHTML = buildKopHTML(); window.print(); }

async function fetchSiswa() {
  const { data } = await supabaseClient.from("data_siswa").select("*").order("kelas").order("nama_siswa");
  siswaData = data || [];
  const opts = `<option value="">Semua Kelas</option>` + [...new Set(siswaData.map((s) => s.kelas))].map((k) => `<option value="${escapeHTML(k)}">${escapeHTML(k)}</option>`).join("");
  document.getElementById("absensi-filter-kelas").innerHTML = opts;
  document.getElementById("nilai-filter-kelas").innerHTML = opts;
  renderAbsensiTable(); renderNilaiTable();
}
document.getElementById("siswa-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await supabaseClient.from("data_siswa").insert([{ user_id: currentUser.id, kelas: document.getElementById("siswa-kelas").value.trim().toUpperCase(), nis: document.getElementById("siswa-nis").value.trim(), nama_siswa: document.getElementById("siswa-nama").value.trim() }]);
  document.getElementById("siswa-nama").value = ""; showToast("Siswa ditambah!"); fetchSiswa();
});
async function fetchAbsensi() {
  const { data } = await supabaseClient.from("absensi_siswa").select("*").eq("tanggal", document.getElementById("absensi-tanggal").value);
  absensiMap = {}; (data || []).forEach((a) => { absensiMap[a.siswa_id] = a.status; }); renderAbsensiTable();
}
function renderAbsensiTable() {
  const fk = document.getElementById("absensi-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  document.getElementById("absensi-tbody").innerHTML = list.map((s, i) => `<tr><td class="p-2">${i+1}</td><td class="p-2">${escapeHTML(s.kelas)}</td><td class="p-2">${escapeHTML(s.nama_siswa)}</td><td class="p-2">${["Hadir","Sakit","Izin","Alpa"].map((o) => `<button onclick="setAbsensi('${s.id}','${o}')" class="px-2 py-0.5 rounded mr-1 text-[10px] ${(absensiMap[s.id]||"Hadir")===o?"bg-emerald-600 text-white":"bg-slate-100"}">${o}</button>`).join("")}</td></tr>`).join("");
}
async function setAbsensi(siswaId, status) {
  await supabaseClient.from("absensi_siswa").upsert({ user_id: currentUser.id, siswa_id: siswaId, tanggal: document.getElementById("absensi-tanggal").value, status }, { onConflict: "siswa_id,tanggal" });
  absensiMap[siswaId] = status; renderAbsensiTable();
}
async function fetchNilai() {
  const { data } = await supabaseClient.from("nilai_siswa").select("*").eq("mata_pelajaran", document.getElementById("nilai-mapel").value.trim() || "Projek IPAS");
  nilaiMap = {}; (data || []).forEach((n) => { nilaiMap[n.siswa_id] = n; }); renderNilaiTable();
}
function renderNilaiTable() {
  const fk = document.getElementById("nilai-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  document.getElementById("nilai-tbody").innerHTML = list.map((s, i) => {
    const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
    const avg = ((Number(n.nilai_tugas)+Number(n.nilai_uh)+Number(n.nilai_sts)+Number(n.nilai_sas))/4).toFixed(1);
    return `<tr><td class="p-2">${i+1}</td><td class="p-2">${escapeHTML(s.kelas)}</td><td class="p-2">${escapeHTML(s.nama_siswa)}</td>
      <td class="p-1 text-center"><input id="tgs-${s.id}" type="number" value="${n.nilai_tugas}" class="w-12 border rounded text-center"/></td>
      <td class="p-1 text-center"><input id="uh-${s.id}" type="number" value="${n.nilai_uh}" class="w-12 border rounded text-center"/></td>
      <td class="p-1 text-center"><input id="sts-${s.id}" type="number" value="${n.nilai_sts}" class="w-12 border rounded text-center"/></td>
      <td class="p-1 text-center"><input id="sas-${s.id}" type="number" value="${n.nilai_sas}" class="w-12 border rounded text-center"/></td>
      <td class="p-2 text-center font-bold">${avg}</td><td class="p-2 text-center"><button onclick="saveNilai('${s.id}')" class="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px]">Simpan</button></td></tr>`;
  }).join("");
}
async function saveNilai(siswaId) {
  await supabaseClient.from("nilai_siswa").upsert({
    user_id: currentUser.id, siswa_id: siswaId, mata_pelajaran: document.getElementById("nilai-mapel").value.trim() || "Projek IPAS",
    nilai_tugas: Number(document.getElementById(`tgs-${siswaId}`).value)||0, nilai_uh: Number(document.getElementById(`uh-${siswaId}`).value)||0,
    nilai_sts: Number(document.getElementById(`sts-${siswaId}`).value)||0, nilai_sas: Number(document.getElementById(`sas-${siswaId}`).value)||0,
  }, { onConflict: "siswa_id,mata_pelajaran" });
  showToast("Nilai disimpan!"); fetchNilai();
}
function exportNilaiCSV() {
  const csv = "\uFEFF" + siswaData.map((s) => `${s.kelas},${s.nama_siswa}`).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "Leger_Nilai.csv"; a.click();
}
