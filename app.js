// =========================================================================
// KONFIGURASI SUPABASE (GANTI DENGAN URL & ANON KEY MILIK PAK EL)
// =========================================================================
const SUPABASE_URL = "https://rvcqszgjcyvftuxuirsl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ2Y3FzemdqY3l2ZnR1eHVpcnNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NjUyMzksImV4cCI6MjExMjA0MTIzOX0.7z7VrwMd0VvBGtVG-UA4zC4yN0i7f0_4nzrC-jMRiPk";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Konfigurasi Worker PDF.js
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

// State Global
let authMode = "login";
let currentUser = null;
let mapelData = [];
let kaldikData = [];
let jadwalData = [];
let rpeData = [];
let jurnalData = [];
let profilData = null;
let uploadedFileCPName = "";
let uploadedKopBase64 = "";
let currentRPETitle = "RPE";

// =========================================================================
// INISIALISASI & AUTENTIKASI
// =========================================================================
document.addEventListener("DOMContentLoaded", async () => {
  lucide.createIcons();
  const today = new Date().toISOString().split("T")[0];
  const tglJurnal = document.getElementById("jurnal-tanggal");
  if (tglJurnal) tglJurnal.value = today;

  const { data: { session } } = await supabaseClient.auth.getSession();
  handleAuthStateChange(session);

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    handleAuthStateChange(session);
  });
});

function showToast(message, type = "success") {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = `fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-white text-sm font-medium ${
    type === "error" ? "bg-red-600" : "bg-emerald-600"
  }`;
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 3500);
}

function switchAuthMode(mode) {
  authMode = mode;
  const namaField = document.getElementById("nama-field");
  const submitBtn = document.getElementById("auth-submit-btn").querySelector("span");
  if (mode === "register") {
    namaField.classList.remove("hidden");
    submitBtn.textContent = "Daftar & Masuk";
  } else {
    namaField.classList.add("hidden");
    submitBtn.textContent = "Masuk ke Dasbor";
  }
}

document.getElementById("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const nama = document.getElementById("auth-nama").value.trim();

  if (authMode === "register") {
    const { error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { full_name: nama || email.split("@")[0] } },
    });
    if (error) return showToast(error.message, "error");
    showToast("Pendaftaran berhasil!");
  } else {
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) return showToast("Login gagal: " + error.message, "error");
    showToast("Selamat datang kembali!");
  }
});

async function handleAuthStateChange(session) {
  const authSection = document.getElementById("auth-section");
  const appSection = document.getElementById("app-section");

  if (session && session.user) {
    currentUser = session.user;
    authSection.classList.add("hidden");
    appSection.classList.remove("hidden");

    const namaGuru = currentUser.user_metadata?.full_name || currentUser.email;
    document.getElementById("user-display-name").textContent = namaGuru;
    document.getElementById("welcome-name").textContent = namaGuru.split(",")[0];

    await Promise.all([
      fetchProfil(),
      fetchMapel(),
      fetchKaldik(),
      fetchJadwal(),
      fetchRPEArsip(),
      fetchJurnal(),
    ]);
  } else {
    currentUser = null;
    authSection.classList.remove("hidden");
    appSection.classList.add("hidden");
  }
}

async function handleLogout() {
  await supabaseClient.auth.signOut();
  showToast("Anda telah keluar.");
}

function toggleSidebar() {
  document.getElementById("sidebar").classList.toggle("-translate-x-full");
  document.getElementById("sidebar-backdrop").classList.toggle("hidden");
}

function switchView(viewName) {
  document.querySelectorAll(".view-section").forEach((el) => el.classList.add("hidden"));
  const target = document.getElementById(`view-${viewName}`);
  if (target) target.classList.remove("hidden");

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.remove("bg-emerald-50", "text-emerald-700", "font-semibold");
    btn.classList.add("text-slate-600", "font-medium");
  });

  const activeNav = document.getElementById(`nav-${viewName}`);
  if (activeNav) {
    activeNav.classList.remove("text-slate-600", "font-medium");
    activeNav.classList.add("bg-emerald-50", "text-emerald-700", "font-semibold");
  }

  if (window.innerWidth < 1024) {
    document.getElementById("sidebar").classList.add("-translate-x-full");
    document.getElementById("sidebar-backdrop").classList.add("hidden");
  }
  lucide.createIcons();
}

// =========================================================================
// HELPER PEMBACA FILE PDF / DOCX / TXT DI BROWSER
// =========================================================================
async function bacaTeksDariFile(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  let extractedText = "";

  if (ext === "txt") {
    extractedText = await file.text();
  } else if (ext === "docx") {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    extractedText = result.value;
  } else if (ext === "pdf") {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const maxPages = Math.min(pdf.numPages, 35);
    for (let i = 1; i <= maxPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      extractedText += content.items.map((item) => item.str).join(" ") + "\n\n";
    }
  } else {
    throw new Error("Format file tidak didukung. Gunakan .pdf, .docx, atau .txt.");
  }

  extractedText = extractedText.trim();
  if (!extractedText) throw new Error("Tidak ada teks terbaca (pastikan PDF bukan hasil scan gambar).");
  return extractedText;
}

// =========================================================================
// SUBMENU 1: MATA PELAJARAN & DOKUMEN CP (TAMBAH, EDIT, HAPUS)
// =========================================================================
function toggleFormMapel(show) {
  const panel = document.getElementById("panel-form-mapel");
  if (show) {
    panel.classList.remove("hidden");
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  } else {
    panel.classList.add("hidden");
    document.getElementById("mapel-form").reset();
    document.getElementById("mapel-id").value = "";
    document.getElementById("status-ekstrak-cp").textContent = "";
    uploadedFileCPName = "";
  }
}

function bukaFormTambahMapel() {
  document.getElementById("mapel-form").reset();
  document.getElementById("mapel-id").value = "";
  document.getElementById("form-mapel-title").textContent = "Tambah Identitas Mata Pelajaran & Upload Dokumen CP";
  document.getElementById("btn-simpan-mapel-text").textContent = "Simpan Mapel & CP";
  document.getElementById("status-ekstrak-cp").textContent = "";
  uploadedFileCPName = "";
  toggleFormMapel(true);
}

function editMapel(id) {
  const m = mapelData.find((item) => item.id === id);
  if (!m) return;

  document.getElementById("mapel-id").value = m.id;
  document.getElementById("mapel-nama").value = m.nama_mapel;
  document.getElementById("mapel-fase").value = m.fase;
  document.getElementById("mapel-kelas").value = m.kelas;
  document.getElementById("mapel-jp").value = m.jp_per_minggu || 2;
  document.getElementById("mapel-isi-cp").value = m.isi_cp || "";
  uploadedFileCPName = m.nama_file_cp || "Input Teks Manual";

  document.getElementById("form-mapel-title").textContent = `Edit Mata Pelajaran: ${m.nama_mapel}`;
  document.getElementById("btn-simpan-mapel-text").textContent = "Perbarui Mapel & CP";
  document.getElementById("status-ekstrak-cp").textContent = `Sumber CP saat ini: ${uploadedFileCPName}`;
  toggleFormMapel(true);
}

async function ekstrakFileCP(event) {
  const file = event.target.files[0];
  if (!file) return;
  uploadedFileCPName = file.name;
  const statusEl = document.getElementById("status-ekstrak-cp");
  const textarea = document.getElementById("mapel-isi-cp");
  statusEl.textContent = `⏳ Membaca dokumen "${file.name}"...`;

  try {
    const extractedText = await bacaTeksDariFile(file);
    textarea.value = extractedText;
    statusEl.textContent = `✅ Berhasil membaca "${file.name}" (${extractedText.length.toLocaleString("id-ID")} karakter).`;
  } catch (err) {
    statusEl.textContent = `❌ ${err.message}`;
    showToast(err.message, "error");
  }
}

document.getElementById("mapel-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-simpan-mapel");
  btn.disabled = true;

  const editId = document.getElementById("mapel-id").value;
  const payload = {
    user_id: currentUser.id,
    nama_mapel: document.getElementById("mapel-nama").value.trim(),
    fase: document.getElementById("mapel-fase").value,
    kelas: document.getElementById("mapel-kelas").value.trim(),
    jp_per_minggu: parseInt(document.getElementById("mapel-jp").value, 10) || 2,
    nama_file_cp: uploadedFileCPName || "Input Teks Manual",
    isi_cp: document.getElementById("mapel-isi-cp").value.trim(),
  };

  const { error } = editId
    ? await supabaseClient.from("mata_pelajaran").update(payload).eq("id", editId)
    : await supabaseClient.from("mata_pelajaran").insert([payload]);

  btn.disabled = false;
  if (error) return showToast("Gagal menyimpan mapel: " + error.message, "error");

  showToast(editId ? `Mapel "${payload.nama_mapel}" berhasil diperbarui!` : `Mapel "${payload.nama_mapel}" berhasil disimpan!`);
  toggleFormMapel(false);
  await fetchMapel();
});

async function fetchMapel() {
  const { data, error } = await supabaseClient
    .from("mata_pelajaran")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return showToast(error.message, "error");
  mapelData = data || [];
  document.getElementById("stat-total-mapel").textContent = mapelData.length;

  renderMapelCards();
  isiSemuaDropdownMapel();
}

function renderMapelCards() {
  const container = document.getElementById("mapel-cards-container");
  if (!mapelData.length) {
    container.innerHTML = `
      <div class="col-span-full bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center">
        <i data-lucide="book-open" class="w-10 h-10 text-slate-300 mx-auto mb-2"></i>
        <p class="text-sm font-semibold text-slate-700">Belum ada Mata Pelajaran yang ditambahkan</p>
        <p class="text-xs text-slate-500 mt-1 mb-4">Klik tombol <strong>+ Tambah Mapel</strong> di pojok kanan atas untuk memasukkan identitas mapel dan dokumen CP.</p>
        <button onclick="bukaFormTambahMapel()" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">+ Tambah Mapel Pertama</button>
      </div>`;
    lucide.createIcons();
    return;
  }

  container.innerHTML = mapelData.map((m) => `
    <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-emerald-400 transition flex flex-col justify-between space-y-4">
      <div>
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              ${escapeHTML(m.fase)} &bull; Kelas ${escapeHTML(m.kelas)}
            </span>
            <h3 class="text-base font-bold text-slate-900 mt-2">${escapeHTML(m.nama_mapel)}</h3>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button onclick="editMapel('${m.id}')" title="Edit Mapel & CP" class="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 transition">
              <i data-lucide="pencil" class="w-4 h-4"></i>
            </button>
            <button onclick="hapusMapel('${m.id}')" title="Hapus Mapel" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </div>

        <div class="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
          <span class="flex items-center gap-1"><i data-lucide="clock" class="w-3.5 h-3.5 text-emerald-600"></i> ${m.jp_per_minggu} JP/Minggu</span>
          <span class="flex items-center gap-1"><i data-lucide="file-check" class="w-3.5 h-3.5 text-blue-600"></i> ${escapeHTML(m.nama_file_cp || "Dokumen CP")}</span>
        </div>

        <div class="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
          <p class="text-[11px] font-semibold text-slate-500 uppercase mb-1">Cuplikan Capaian Pembelajaran (CP):</p>
          <p class="text-xs text-slate-700 line-clamp-3 leading-relaxed">${escapeHTML(m.isi_cp)}</p>
        </div>
      </div>

      <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
        <button onclick="lihatDetailCP('${m.id}')" class="text-xs font-semibold text-emerald-700 hover:underline flex items-center gap-1">
          <i data-lucide="eye" class="w-3.5 h-3.5"></i>
          <span>Lihat Teks CP Lengkap</span>
        </button>
        <span class="text-[11px] text-slate-400">${m.isi_cp.length.toLocaleString("id-ID")} karakter</span>
      </div>
    </div>
  `).join("");
  lucide.createIcons();
}

function lihatDetailCP(id) {
  const m = mapelData.find((item) => item.id === id);
  if (!m) return;
  document.getElementById("modal-cp-title").textContent = `Capaian Pembelajaran — ${m.nama_mapel}`;
  document.getElementById("modal-cp-meta").textContent = `${m.fase} | Kelas ${m.kelas} | Sumber: ${m.nama_file_cp}`;
  document.getElementById("modal-cp-body").textContent = m.isi_cp;
  const modal = document.getElementById("modal-detail-cp");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function tutupModalCP() {
  const modal = document.getElementById("modal-detail-cp");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

async function hapusMapel(id) {
  if (!confirm("Hapus mata pelajaran beserta dokumen CP-nya?")) return;
  const { error } = await supabaseClient.from("mata_pelajaran").delete().eq("id", id);
  if (error) return showToast(error.message, "error");
  showToast("Mata pelajaran dihapus.");
  fetchMapel();
}

function isiSemuaDropdownMapel() {
  const opts = mapelData
    .map((m) => `<option value="${m.id}">${escapeHTML(m.nama_mapel)} (${escapeHTML(m.fase)} — ${escapeHTML(m.kelas)})</option>`)
    .join("");

  const jadwalMapel = document.getElementById("jadwal-mapel-id");
  if (jadwalMapel) jadwalMapel.innerHTML = `<option value="">-- Pilih Mata Pelajaran --</option>` + opts;

  const rpeMapel = document.getElementById("rpe-mapel-id");
  if (rpeMapel) rpeMapel.innerHTML = `<option value="">-- Pilih Mapel dari Submenu 1 --</option>` + opts;

  const jurnalMapel = document.getElementById("jurnal-mapel");
  if (jurnalMapel) {
    jurnalMapel.innerHTML = `<option value="">-- Pilih Mapel --</option>` +
      mapelData.map((m) => `<option value="${escapeHTML(m.nama_mapel)}">${escapeHTML(m.nama_mapel)} (${escapeHTML(m.kelas)})</option>`).join("");
  }
}

// =========================================================================
// SUBMENU 2A: DOKUMEN KALDIK (GOOGLE DRIVE LINK & EKSTRAK TEKS)
// =========================================================================
async function ekstrakFileKaldik(event) {
  const file = event.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById("status-ekstrak-kaldik");
  const catatanEl = document.getElementById("kaldik-catatan");
  statusEl.textContent = `⏳ Membaca isi "${file.name}"...`;

  try {
    const text = await bacaTeksDariFile(file);
    catatanEl.value = text.slice(0, 6000);
    if (!document.getElementById("kaldik-nama").value) {
      document.getElementById("kaldik-nama").value = file.name.replace(/\.[^/.]+$/, "");
    }
    statusEl.textContent = `✅ Isi Kaldik berhasil dibaca (${text.length.toLocaleString("id-ID")} karakter) untuk referensi AI RPE.`;
  } catch (err) {
    statusEl.textContent = `❌ ${err.message}`;
    showToast(err.message, "error");
  }
}

document.getElementById("kaldik-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id,
    nama_kaldik: document.getElementById("kaldik-nama").value.trim(),
    tahun_ajaran: document.getElementById("kaldik-tahun").value.trim(),
    semester: document.getElementById("kaldik-semester").value,
    link_drive: document.getElementById("kaldik-link").value.trim(),
    catatan_minggu_efektif: document.getElementById("kaldik-catatan").value.trim(),
  };

  const { error } = await supabaseClient.from("dokumen_kaldik").insert([payload]);
  if (error) return showToast("Gagal menyimpan Kaldik: " + error.message, "error");

  showToast("Dokumen Kaldik berhasil disimpan!");
  document.getElementById("kaldik-nama").value = "";
  document.getElementById("kaldik-catatan").value = "";
  document.getElementById("status-ekstrak-kaldik").textContent = "";
  await fetchKaldik();
});

async function fetchKaldik() {
  const { data } = await supabaseClient.from("dokumen_kaldik").select("*").order("created_at", { ascending: false });
  kaldikData = data || [];
  document.getElementById("stat-total-kaldik").textContent = `${kaldikData.length} Dokumen Kaldik`;

  const container = document.getElementById("kaldik-list-container");
  if (!kaldikData.length) {
    container.innerHTML = `<p class="text-xs text-slate-400">Belum ada dokumen Kaldik tersimpan.</p>`;
  } else {
    container.innerHTML = kaldikData.map((k) => `
      <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <a href="${escapeHTML(k.link_drive)}" target="_blank" rel="noopener noreferrer" class="text-xs font-bold text-blue-700 hover:underline flex items-center gap-1.5 truncate">
            <i data-lucide="external-link" class="w-3.5 h-3.5 shrink-0"></i>
            <span class="truncate">${escapeHTML(k.nama_kaldik)}</span>
          </a>
          <p class="text-[11px] text-slate-500 mt-0.5">TA ${escapeHTML(k.tahun_ajaran || "-")} &bull; ${escapeHTML(k.semester || "-")}</p>
        </div>
        <button onclick="hapusKaldik('${k.id}')" title="Hapus Kaldik" class="p-1.5 text-slate-400 hover:text-red-600 rounded-lg">
          <i data-lucide="trash-2" class="w-4 h-4"></i>
        </button>
      </div>
    `).join("");
  }

  const rpeKaldik = document.getElementById("rpe-kaldik-id");
  if (rpeKaldik) {
    rpeKaldik.innerHTML = `<option value="">-- Gunakan Kaldik Tersimpan (Opsional) --</option>` +
      kaldikData.map((k) => `<option value="${k.id}">${escapeHTML(k.nama_kaldik)} (${escapeHTML(k.semester)})</option>`).join("");
  }
  lucide.createIcons();
}

async function hapusKaldik(id) {
  if (!confirm("Hapus tautan Kaldik ini?")) return;
  await supabaseClient.from("dokumen_kaldik").delete().eq("id", id);
  fetchKaldik();
}

// =========================================================================
// SUBMENU 2B: JADWAL MENGAJAR GURU
// =========================================================================
function otomatisIsiKelasJadwal() {
  const mapelId = document.getElementById("jadwal-mapel-id").value;
  const m = mapelData.find((item) => item.id === mapelId);
  if (!m) return;
  const kelasInput = document.getElementById("jadwal-kelas");
  if (!kelasInput.value) {
    kelasInput.value = m.kelas.split(",")[0].trim();
  }
  document.getElementById("jadwal-jumlah-jam").value = m.jp_per_minggu || 2;
}

document.getElementById("jadwal-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = document.getElementById("jadwal-mapel-id").value;
  const m = mapelData.find((item) => item.id === mapelId);
  if (!m) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");

  const payload = {
    user_id: currentUser.id,
    mapel_id: m.id,
    nama_mapel: m.nama_mapel,
    kelas: document.getElementById("jadwal-kelas").value.trim(),
    hari: document.getElementById("jadwal-hari").value,
    jam_ke: document.getElementById("jadwal-jam-ke").value.trim(),
    jumlah_jam: parseInt(document.getElementById("jadwal-jumlah-jam").value, 10) || 2,
  };

  const { error } = await supabaseClient.from("jadwal_guru").insert([payload]);
  if (error) return showToast("Gagal menyimpan jadwal: " + error.message, "error");

  showToast("Jadwal mengajar ditambahkan!");
  document.getElementById("jadwal-jam-ke").value = "";
  await fetchJadwal();
});

async function fetchJadwal() {
  const { data } = await supabaseClient.from("jadwal_guru").select("*").order("created_at", { ascending: true });
  jadwalData = data || [];

  const urutanHari = { Senin: 1, Selasa: 2, Rabu: 3, Kamis: 4, Jumat: 5, Sabtu: 6 };
  jadwalData.sort((a, b) => (urutanHari[a.hari] || 9) - (urutanHari[b.hari] || 9));

  const totalJP = jadwalData.reduce((sum, item) => sum + (Number(item.jumlah_jam) || 0), 0);
  document.getElementById("badge-total-jp").textContent = `Total: ${totalJP} JP/Minggu`;
  document.getElementById("stat-total-jp").textContent = `${totalJP} JP`;

  const tbody = document.getElementById("jadwal-tbody");
  if (!jadwalData.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-400">Belum ada jadwal diinput.</td></tr>`;
    return;
  }

  tbody.innerHTML = jadwalData.map((j) => `
    <tr class="hover:bg-slate-50">
      <td class="py-2 px-2.5 font-semibold text-slate-800">${escapeHTML(j.hari)}</td>
      <td class="py-2 px-2.5">${escapeHTML(j.jam_ke)}</td>
      <td class="py-2 px-2.5 font-semibold text-emerald-700">${escapeHTML(j.kelas)}</td>
      <td class="py-2 px-2.5">${escapeHTML(j.nama_mapel)}</td>
      <td class="py-2 px-2.5 text-center font-bold">${j.jumlah_jam} JP</td>
      <td class="py-2 px-2.5 text-center">
        <button onclick="hapusJadwal('${j.id}')" class="text-slate-400 hover:text-red-600"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
      </td>
    </tr>
  `).join("");
  lucide.createIcons();
}

async function hapusJadwal(id) {
  if (!confirm("Hapus jadwal ini?")) return;
  await supabaseClient.from("jadwal_guru").delete().eq("id", id);
  fetchJadwal();
}

// =========================================================================
// SUBMENU 3: GENERATOR RPE & DOWNLOAD WORD (.DOC) BER-KOP GAMBAR
// =========================================================================
document.getElementById("rpe-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = document.getElementById("rpe-mapel-id").value;
  const m = mapelData.find((item) => item.id === mapelId);
  if (!m) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");

  const semester = document.getElementById("rpe-semester").value;
  const kaldikId = document.getElementById("rpe-kaldik-id").value;
  const k = kaldikData.find((item) => item.id === kaldikId);
  const catatan = document.getElementById("rpe-catatan").value.trim();

  // Ambil jadwal khusus mapel ini jika ada
  const jadwalMapelIni = jadwalData.filter((j) => j.mapel_id === m.id || j.nama_mapel === m.nama_mapel);
  const jadwalTeks = jadwalMapelIni.length
    ? jadwalMapelIni.map((j) => `${j.hari} Kelas ${j.kelas} Jam ke-${j.jam_ke} (${j.jumlah_jam} JP)`).join("; ")
    : `${m.jp_per_minggu} JP per minggu`;

  const kaldikTeks = k
    ? `${k.nama_kaldik} (${k.tahun_ajaran}): ${k.catatan_minggu_efektif || "Lihat link Drive: " + k.link_drive}`
    : "";

  const btn = document.getElementById("btn-proses-rpe");
  const output = document.getElementById("rpe-output-container");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menghitung Pekan Efektif...</span>`;
  lucide.createIcons();

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "RPE",
        mapel: m.nama_mapel,
        fase: m.fase,
        kelas: m.kelas,
        jpPerMinggu: m.jp_per_minggu,
        semester,
        tahunAjaran: k?.tahun_ajaran || "2026/2027",
        jadwalTeks,
        kaldikTeks,
        referensiCP: m.isi_cp,
        detail: catatan,
      }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal memproses RPE.");

    tampilkanPratinjauKopRPE();
    output.innerHTML = data.result;
    currentRPETitle = `RPE_${m.nama_mapel}_${semester.split(" ")[0]}`;
    document.getElementById("btn-word-rpe").disabled = false;

    // Simpan otomatis ke arsip dokumen_perangkat
    await supabaseClient.from("dokumen_perangkat").insert([
      {
        user_id: currentUser.id,
        mapel_id: m.id,
        jenis_dokumen: "RPE",
        judul_dokumen: `RPE ${m.nama_mapel} — ${semester}`,
        konten_html: data.result,
      },
    ]);
    await fetchRPEArsip();
    showToast("RPE berhasil disusun dan siap diunduh ke Word!");
  } catch (err) {
    output.innerHTML = `<div class="p-4 rounded-xl bg-red-50 text-red-700 text-sm">${escapeHTML(err.message)}</div>`;
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Proses RPE Sekarang</span>`;
    lucide.createIcons();
  }
});

function tampilkanPratinjauKopRPE() {
  const kopBox = document.getElementById("rpe-preview-kop");
  const kopImg = document.getElementById("rpe-kop-img-tag");
  if (profilData && profilData.kop_gambar) {
    kopImg.src = profilData.kop_gambar;
    kopBox.classList.remove("hidden");
  } else {
    kopBox.classList.add("hidden");
  }
}

async function fetchRPEArsip() {
  const { data } = await supabaseClient
    .from("dokumen_perangkat")
    .select("*")
    .eq("jenis_dokumen", "RPE")
    .order("created_at", { ascending: false });

  rpeData = data || [];
  const container = document.getElementById("rpe-arsip-list");
  if (!rpeData.length) {
    container.innerHTML = `<p class="text-xs text-slate-400">Belum ada RPE tersimpan.</p>`;
    return;
  }

  container.innerHTML = rpeData.map((r) => `
    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
      <button onclick="bukaArsipRPE('${r.id}')" class="text-left text-xs font-semibold text-emerald-700 hover:underline truncate">
        ${escapeHTML(r.judul_dokumen)}
      </button>
      <button onclick="hapusArsipRPE('${r.id}')" class="text-slate-400 hover:text-red-600 shrink-0">
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    </div>
  `).join("");
  lucide.createIcons();
}

function bukaArsipRPE(id) {
  const item = rpeData.find((r) => r.id === id);
  if (!item) return;
  tampilkanPratinjauKopRPE();
  document.getElementById("rpe-output-container").innerHTML = item.konten_html;
  currentRPETitle = item.judul_dokumen.replace(/\s+/g, "_");
  document.getElementById("btn-word-rpe").disabled = false;
  showToast("Arsip RPE dimuat.");
}

async function hapusArsipRPE(id) {
  if (!confirm("Hapus arsip RPE ini?")) return;
  await supabaseClient.from("dokumen_perangkat").delete().eq("id", id);
  fetchRPEArsip();
}

function downloadWordRPE() {
  const content = document.getElementById("rpe-output-container").innerHTML;
  const namaGuru = currentUser?.user_metadata?.full_name || "Guru Mata Pelajaran";
  const nipGuru = profilData?.nip_guru || "-";
  const namaKepsek = profilData?.nama_kepsek || "Kepala Sekolah";
  const nipKepsek = profilData?.nip_kepsek || "-";

  const kopHTML = profilData?.kop_gambar
    ? `<div style="text-align:center; margin-bottom:12px;"><img src="${profilData.kop_gambar}" style="width:100%; max-width:660px; height:auto;" /></div>`
    : `<div style="text-align:center; border-bottom:2px solid #000; padding-bottom:8px; margin-bottom:14px;">
         <h2 style="margin:0; font-size:14pt;">${escapeHTML(profilData?.nama_sekolah || "NAMA SEKOLAH")}</h2>
         <p style="margin:2px 0 0; font-size:10pt;">${escapeHTML(profilData?.alamat_sekolah || "")}</p>
       </div>`;

  const ttdHTML = `
    <br><br>
    <table style="width:100%; border:none; border-collapse:collapse; font-size:11pt;">
      <tr>
        <td style="border:none; width:50%; text-align:center;">
          Mengetahui,<br>Kepala Sekolah<br><br><br><br>
          <strong><u>${escapeHTML(namaKepsek)}</u></strong><br>
          NIP. ${escapeHTML(nipKepsek)}
        </td>
        <td style="border:none; width:50%; text-align:center;">
          Guru Mata Pelajaran,<br>&nbsp;<br><br><br><br>
          <strong><u>${escapeHTML(namaGuru)}</u></strong><br>
          NIP. ${escapeHTML(nipGuru)}
        </td>
      </tr>
    </table>`;

  const html = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head>
      <meta charset='utf-8'>
      <style>
        body { font-family: 'Times New Roman', serif; font-size: 11pt; color: #000; }
        h3 { font-size: 12pt; text-transform: uppercase; margin-top: 14px; margin-bottom: 6px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 10.5pt; }
        th, td { border: 1px solid #000; padding: 5px 7px; text-align: left; }
        th { background-color: #f2f2f2; font-weight: bold; }
      </style>
    </head>
    <body>
      ${kopHTML}
      ${content}
      ${ttdHTML}
    </body>
    </html>`;

  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", html], { type: "application/msword" }));
  link.download = `${currentRPETitle.replace(/[^a-zA-Z0-9_-]/g, "_")}.doc`;
  link.click();
}

// =========================================================================
// PENGATURAN: PROFIL & KOP SURAT GAMBAR
// =========================================================================
function prosesGambarKop(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (e) {
    const img = new Image();
    img.onload = function () {
      const canvas = document.createElement("canvas");
      const maxWidth = 1000;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      uploadedKopBase64 = canvas.toDataURL("image/png");
      document.getElementById("preview-kop-img").src = uploadedKopBase64;
      document.getElementById("preview-kop-box").classList.remove("hidden");
      showToast("Gambar kop surat siap disimpan.");
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

async function fetchProfil() {
  const { data } = await supabaseClient.from("profil_sekolah").select("*").single();
  if (data) {
    profilData = data;
    document.getElementById("prof-sekolah").value = data.nama_sekolah || "";
    document.getElementById("prof-alamat").value = data.alamat_sekolah || "";
    document.getElementById("prof-nip-guru").value = data.nip_guru || "";
    document.getElementById("prof-kepsek").value = data.nama_kepsek || "";
    document.getElementById("prof-nip-kepsek").value = data.nip_kepsek || "";
    document.getElementById("user-school-display").textContent = data.nama_sekolah || "Atur Kop Surat";

    if (data.kop_gambar) {
      uploadedKopBase64 = data.kop_gambar;
      document.getElementById("preview-kop-img").src = data.kop_gambar;
      document.getElementById("preview-kop-box").classList.remove("hidden");
      document.getElementById("stat-kop").textContent = "Gambar Kop Aktif ✅";
      document.getElementById("rpe-status-kop").textContent = "Gambar Kop Surat aktif & siap disertakan saat unduh Word.";
    } else {
      document.getElementById("stat-kop").textContent = data.nama_sekolah || "Belum Diatur";
    }
  }
}

document.getElementById("profil-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id,
    nama_sekolah: document.getElementById("prof-sekolah").value.trim(),
    alamat_sekolah: document.getElementById("prof-alamat").value.trim(),
    nip_guru: document.getElementById("prof-nip-guru").value.trim(),
    nama_kepsek: document.getElementById("prof-kepsek").value.trim(),
    nip_kepsek: document.getElementById("prof-nip-kepsek").value.trim(),
    kop_gambar: uploadedKopBase64 || null,
  };
  const { error } = await supabaseClient.from("profil_sekolah").upsert(payload);
  if (error) return showToast(error.message, "error");
  showToast("Profil & Kop Surat Gambar berhasil disimpan!");
  fetchProfil();
});

// =========================================================================
// JURNAL MENGAJAR (DASAR)
// =========================================================================
async function fetchJurnal() {
  const { data } = await supabaseClient.from("jurnal_mengajar").select("*").order("tanggal", { ascending: false });
  jurnalData = data || [];
  document.getElementById("stat-total-jurnal").textContent = jurnalData.length;
  const tbody = document.getElementById("jurnal-tbody");
  if (!tbody) return;
  tbody.innerHTML = jurnalData.length
    ? jurnalData.map((j, i) => `
        <tr>
          <td class="py-2.5 px-3">${i + 1}</td>
          <td class="py-2.5 px-3">${escapeHTML(j.tanggal)}</td>
          <td class="py-2.5 px-3 font-semibold text-emerald-700">${escapeHTML(j.kelas)}</td>
          <td class="py-2.5 px-3">${escapeHTML(j.mata_pelajaran)}</td>
          <td class="py-2.5 px-3">${escapeHTML(j.materi)}</td>
          <td class="py-2.5 px-3 text-xs">${escapeHTML(j.kehadiran)}</td>
        </tr>`).join("")
    : `<tr><td colspan="6" class="py-6 text-center text-slate-400">Belum ada data jurnal.</td></tr>`;
}

document.getElementById("jurnal-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id,
    tanggal: document.getElementById("jurnal-tanggal").value,
    jam_ke: document.getElementById("jurnal-jam").value.trim(),
    kelas: document.getElementById("jurnal-kelas").value.trim(),
    mata_pelajaran: document.getElementById("jurnal-mapel").value,
    materi: document.getElementById("jurnal-materi").value.trim(),
    kehadiran: document.getElementById("jurnal-kehadiran").value.trim(),
    refleksi: document.getElementById("jurnal-refleksi").value.trim(),
  };
  const { error } = await supabaseClient.from("jurnal_mengajar").insert([payload]);
  if (error) return showToast(error.message, "error");
  showToast("Jurnal disimpan.");
  e.target.reset();
  fetchJurnal();
});

function escapeHTML(str) {
  if (!str) return "";
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
