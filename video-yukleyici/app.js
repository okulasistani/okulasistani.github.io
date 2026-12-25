/* Video Yükleyici — erişim anahtarı yalnızca bellekte tutulur, hiçbir yere yazılmaz. */
"use strict";
(() => {
const $ = id => document.getElementById(id);
const API = "https://www.googleapis.com/youtube/v3/", YUK = "https://www.googleapis.com/upload/youtube/v3/videos";
const IZIN = "https://www.googleapis.com/auth/youtube";
const depo = {al(k, y) {try {const v = localStorage.getItem("vy." + k); return v === null ? y : JSON.parse(v)} catch (e) {return y}},
  yaz(k, v) {try {localStorage.setItem("vy." + k, JSON.stringify(v))} catch (e) {}}};
let anahtar = null, bitis = 0, kanal = null, videolar = [], metinler = [], listeAdi = "", mesgul = false, sira = 0;

/* ── küçük yardımcılar ── */
function el(ad, oz = {}, ...cocuk) {
  const e = document.createElement(ad);
  for (const [k, v] of Object.entries(oz)) {
    if (k === "sinif") e.className = v; else if (k === "metin") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...cocuk.filter(c => c != null)); return e;
}
const bayt = s => new TextEncoder().encode(s).length;
const boyut = b => (b / 1048576).toLocaleString("tr-TR", {maximumFractionDigits: 1}) + " MB";
const sure = s => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const bekle = ms => new Promise(r => setTimeout(r, ms));
/* telefon aynı adlı dosyayı "ad (1).mp4" yapabilir */
const kok = ad => String(ad).normalize("NFC").replace(/\.[a-z0-9]+$/i, "").replace(/\s*\(\d+\)$/, "").trim().toLocaleLowerCase("tr");
const etiketler = s => s.split(",").map(x => x.trim()).filter(Boolean);
const etiketBoy = l => l.reduce((t, x) => t + x.length + (/\s/.test(x) ? 2 : 0), 0) + Math.max(0, l.length - 1);
function genel(m, kotu = true) {$("genel").replaceChildren(...(m ? [el("div", {sinif: "uyari" + (kotu ? " kotu" : ""), metin: m})] : []));
  if (m) $("genel").scrollIntoView({block: "center", behavior: "smooth"})}
function sor(baslik, govde, evet) {
  return new Promise(r => {
    const d = $("onay"); $("onayB").textContent = baslik; $("onayM").replaceChildren(...govde); $("onayE").textContent = evet;
    let s = false; $("onayE").onclick = () => {s = true; d.close()}; $("onayH").onclick = () => d.close();
    d.onclose = () => r(s); d.showModal();
  });
}

/* ── hatalar ── */
class Hata extends Error {constructor(m, kod, neden) {super(m); this.kod = kod; this.neden = neden}}
const NEDEN = {
  quotaExceeded: "Bugünkü Google sınırı doldu. Yarın yeniden deneyin.", uploadLimitExceeded: "YouTube bu kanal için bugünkü yükleme sınırının dolduğunu bildirdi. Yarın yeniden deneyin.",
  accessNotConfigured: "YouTube Data API v3 bu projede açık değil. Google ayarındaki 2. adımı yapıp birkaç dakika sonra yeniden deneyin.",
  youtubeSignupRequired: "Bu Google hesabında YouTube kanalı yok. Çıkış yapıp kanalın olduğu hesapla girin.", invalidTitle: "Başlık geçersiz. Boş olmamalı, 100 karakteri aşmamalı, < ve > içermemeli.",
  invalidDescription: "Açıklama geçersiz. < ve > içermemeli, 5000 baytı aşmamalı.", invalidTags: "Etiketler geçersiz ya da çok uzun.", invalidPublishAt: "Yayın zamanı geçersiz. İleri bir zaman seçin.",
  insufficientPermissions: "Yükleme izni verilmemiş. Yeniden giriş yapıp YouTube izin kutusunu işaretleyin."};
function hataYap(kod, govde) {
  let g = null; try {g = JSON.parse(govde).error} catch (e) {}
  const n = g && ((g.errors && g.errors[0] && g.errors[0].reason) || g.status) || "";
  if (kod === 401) return new Hata("Giriş süresi doldu. Yeniden giriş yapın, kaldığı yerden sürer.", 401, "giris");
  return new Hata(NEDEN[n] || "Google isteği kabul etmedi (" + kod + (n ? ", " + n : "") + "). " + (g && g.message ? String(g.message).replace(/<[^>]*>/g, "") : ""), kod, n);
}
async function api(yol, yontem = "GET", govde) {
  if (!anahtar || Date.now() > bitis) throw hataYap(401, "");
  let y; try {y = await fetch(API + yol, {method: yontem, headers: {Authorization: "Bearer " + anahtar, ...(govde ? {"Content-Type": "application/json"} : {})}, body: govde ? JSON.stringify(govde) : undefined})}
  catch (e) {throw new Hata("İnternete ulaşılamadı. Bağlantınızı denetleyip yeniden deneyin.", 0, "ag")}
  const m = await y.text(); if (!y.ok) {if (y.status === 401) girisDustu(); throw hataYap(y.status, m)}
  return m ? JSON.parse(m) : {};
}

/* ── giriş ── */
let gsi = null;
function gsiYukle() {
  return gsi || (gsi = new Promise((t, h) => {
    const s = el("script", {src: "https://accounts.google.com/gsi/client"});
    s.onload = t; s.onerror = () => {gsi = null; s.remove(); h(new Hata("Google giriş penceresi yüklenemedi. Bağlantıyı ya da reklam engelleyiciyi denetleyin."))}; document.head.append(s);
  }));
}
let istemci = null;
function girisHazirla() {
  const id = depo.al("istemci", ""); if (!id) return;
  $("giris").disabled = true;
  gsiYukle().then(() => {
    istemci = google.accounts.oauth2.initTokenClient({client_id: id, scope: IZIN, callback: girisSonu,
      error_callback: e => genel(e && e.type === "popup_failed_to_open" ? "Tarayıcı giriş penceresini engelledi. Bu site için açılır pencerelere izin verin." : "Giriş tamamlanmadı, pencere kapandı.")});
    $("giris").disabled = false;
  }).catch(e => {genel(e.message); $("giris").disabled = false; istemci = null});
}
async function girisSonu(y) {
  if (y.error) return genel(y.error === "access_denied" ? "İzin verilmedi. Gmail adresinizin test kullanıcısı olarak eklendiğine bakın." : "Giriş yapılamadı: " + (y.error_description || y.error));
  if (!google.accounts.oauth2.hasGrantedAllScopes(y, IZIN)) return genel(NEDEN.insufficientPermissions);
  anahtar = y.access_token; bitis = Date.now() + (Number(y.expires_in) - 60) * 1000; genel("");
  try {
    const k = (await api("channels?part=snippet&mine=true")).items; if (!k || !k.length) throw hataYap(403, JSON.stringify({error: {errors: [{reason: "youtubeSignupRequired"}]}}));
    const yeni = {id: k[0].id, ad: k[0].snippet.title, tutamac: k[0].snippet.customUrl || "", resim: ((k[0].snippet.thumbnails || {}).default || {}).url};
    if (kanal && kanal.id !== yeni.id) for (const v of videolar) if (!v.id) v.oturum = null;   /* yarım yükleme başka kanala taşınmasın */
    kanal = yeni; const eski = depo.al("kanal", null);
    if (eski && eski !== kanal.id) genel("Dikkat: Bu, son kullandığınız kanal değil. Videolar “" + kanal.ad + "” kanalına yüklenir.", false);
    depo.yaz("kanal", kanal.id);
    for (const v of videolar) onceki(v);
    await listeleriAl();
  } catch (e) {anahtar = null; kanal = null; genel(e.message)}
  ciz();
}
function girisDustu() {anahtar = null; bitis = 0; ciz()}
async function listeleriAl() {
  const s = $("olist"), secili = s.value; let l = [], t = "";
  do {const y = await api("playlists?part=snippet&mine=true&maxResults=50" + (t ? "&pageToken=" + encodeURIComponent(t) : "")); l.push(...(y.items || [])); t = y.nextPageToken} while (t && l.length < 500);
  s.replaceChildren(el("option", {value: "", metin: "Listeye ekleme"}), ...l.map(x => el("option", {value: x.id, metin: x.snippet.title})), el("option", {value: "+", metin: "+ Yeni liste oluştur"}));
  if (secili) s.value = secili; listeOner();
}
function listeOner() {
  const s = $("olist"); if (s.value || !listeAdi || s.options.length < 2) return;
  const o = [...s.options].find(x => x.textContent === listeAdi && x.value);
  if (o) s.value = o.value; else {s.value = "+"; $("olAd").value = listeAdi}
  $("yeniListe").hidden = s.value !== "+";
}

/* ── dosyalar ── */
function metinUygula(v) {
  const m = metinler.find(x => kok(x.dosya) === kok(v.dosya.name)); if (!m || v.elle) return;
  v.baslik = String(m.baslik || ""); v.aciklama = String(m.aciklama || ""); v.etiket = (m.etiketler || []).join(", ");
}
function onceki(v) {const g = kanal && depo.al("gecmis", []).find(x => x.k === kanal.id && x.d === v.iz); v.onceki = g ? g.v : null}
function olc(v) {
  return new Promise(r => {
    const e = el("video", {preload: "auto", playsinline: true}); e.muted = true; const url = URL.createObjectURL(v.dosya);
    let bitti = false; const son = () => {if (bitti) return; bitti = true; clearTimeout(z); e.removeAttribute("src"); e.load(); URL.revokeObjectURL(url); r()}; const z = setTimeout(son, 8000);
    e.onloadedmetadata = () => {v.en = e.videoWidth; v.boy = e.videoHeight; v.sure = e.duration; e.currentTime = Math.min(3, (e.duration || 0) / 2)};
    e.onseeked = () => {
      const o = Math.min(192 / v.en, 144 / v.boy), t = el("canvas", {width: Math.round(v.en * o), height: Math.round(v.boy * o), "aria-hidden": "true"});
      try {t.getContext("2d").drawImage(e, 0, 0, t.width, t.height); v.goruntu = t} catch (x) {} son();
    };
    e.onerror = () => {if (!bitti && !v.en) v.okunamadi = true; son()}; e.src = url;
  });
}
const shorts = v => v.en > 0 ? v.boy >= v.en && v.sure <= 180 : /-shorts$/.test(kok(v.dosya.name));
/* Shorts'un uzun hali: "1-Tanitim-Shorts" → "1-Tanitim". API "İlgili video"yu ayarlayamaz, kullanıcı Studio'da seçer. */
function uzunu(v) {
  const a = kok(v.dosya.name).replace(/-shorts$/, ""); if (a === kok(v.dosya.name)) return null;
  const u = videolar.find(x => kok(x.dosya.name) === a), m = metinler.find(x => kok(x.dosya) === a);
  return u || m ? {baslik: u ? u.baslik : String(m.baslik || ""), kapali: !!(u && u.id && (u.gorunum === "private" || u.gorunum === "zaman")), yok: !!(u && !u.id && !u.onceki)} : null;
}
function bagNotu(v) {
  const u = uzunu(v), ad = u && u.baslik ? "“" + u.baslik + "”" : "uzun videoyu";
  if (u && u.yok) return "Uzun video henüz yüklenmedi. Önce onu yükleyin, sonra buradan bağlayın.";
  if (u && u.kapali) return "Uzun video henüz gizli. YouTube gizli videoyu bağlamaz, önce onu yayımlayın.";
  return "Açılan sayfada “İlgili video” alanından " + ad + (u && u.baslik ? " videosunu" : "") + " seçip kaydedin. Uzun video gizliyse önce yayımlayın.";
}
const studio = (id, metin) => el("a", {sinif: "dugme", href: "https://studio.youtube.com/video/" + encodeURIComponent(id) + "/edit", target: "_blank", rel: "noopener", metin});
async function dosyaAl(dosyalar) {
  genel("");
  const yeni = [];
  for (const d of dosyalar) {
    if (/\.(json|txt)$/i.test(d.name) || /json|text\/plain/.test(d.type)) {
      try {
        const j = JSON.parse((await d.text()).replace(/^\uFEFF/, "")); if (!Array.isArray(j.videolar)) throw 0;
        metinler = j.videolar.filter(x => x && x.dosya); listeAdi = String(j.liste || ""); videolar.forEach(v => {if (!v.id) metinUygula(v)}); listeOner();
      } catch (e) {genel("“" + d.name + "” okunamadı. videolar.json dosyasını yeniden indirip seçin.")}
      continue;
    }
    if (!/^video\//.test(d.type) && !/\.(mp4|mov|webm|m4v|mkv)$/i.test(d.name)) {genel("“" + d.name + "” bir video değil, listeye alınmadı."); continue}
    const iz = kok(d.name) + "|" + d.size; if (videolar.some(v => v.iz === iz)) continue;
    const v = {no: ++sira, dosya: d, iz, baslik: d.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 100), aciklama: "", etiket: "", durum: "", yuzde: 0};
    metinUygula(v); onceki(v); videolar.push(v); yeni.push(olc(v));
  }
  await Promise.all(yeni);
  /* önce bütün uzun videolar, sonra Shorts'lar: Shorts'a bağlanacak video hazır olsun */
  videolar.sort((a, b) => shorts(a) - shorts(b) || kok(a.dosya.name).localeCompare(kok(b.dosya.name), "tr", {numeric: true}));
  ciz();
}
function denetle(v) {
  const e = etiketler(v.etiket);
  if (!v.baslik.trim()) return "Başlık boş."; if (v.baslik.length > 100) return "Başlık 100 karakteri aşıyor.";
  if (/[<>]/.test(v.baslik + v.aciklama)) return "Başlık ve açıklamada < ya da > kullanılamaz.";
  if (bayt(v.aciklama) > 5000) return "Açıklama çok uzun (en çok 5000 bayt)."; if (etiketBoy(e) > 500) return "Etiketler toplam 500 karakteri aşıyor.";
  return "";
}

/* ── çizim ── */
function kart(v) {
  const h = denetle(v), kilit = mesgul || v.id || v.oturum;
  const d = v.hata ? ["kotu", v.hata] : v.id ? ["iyi", v.durum] : v.durum ? ["", v.durum] : h ? ["kotu", h] : v.okunamadi ? ["kotu", "Bu dosya bu cihazda açılmıyor, bozuk olabilir."] : ["", ""];
  const dur = el("div", {sinif: "durum " + d[0], metin: d[1]}); dur.hidden = !d[1]; v.durEl = dur;
  const cub = el("progress", {max: 100, value: v.yuzde, "aria-label": "Yükleme ilerlemesi"}); cub.hidden = !v.suruyor; v.cubEl = cub;
  const tur = v.en ? (shorts(v) ? "Shorts" : "Yatay video") + ", " + sure(v.sure) + ", " : "";
  const bas = el("b", {metin: v.baslik || "(başlıksız)"});
  const k = el("article", {sinif: "video", "data-no": v.no}, el("div", {sinif: "ust"}, el("div", {sinif: "onizle"}, v.goruntu), el("div", {sinif: "bilgi"}, bas, el("small", {metin: tur + boyut(v.dosya.size)}), dur, cub)));
  if (v.onceki && !v.id) k.append(el("div", {sinif: "ic"}, el("div", {sinif: "uyari", style: "margin:0"}, "Bu dosya bu kanala daha önce yüklenmiş. ", el("a", {href: "https://youtu.be/" + encodeURIComponent(v.onceki), target: "_blank", rel: "noopener", metin: "Videoyu aç"}),
    el("label", {style: "display:flex;gap:9px;align-items:center;margin:8px 0 0;font-weight:500"}, (() => {const c = el("input", {type: "checkbox", style: "width:22px;height:22px", checked: v.yine, onchange: e => {v.yine = e.target.checked; altCiz()}}); c.disabled = mesgul; return c})(), "Yine de yükle"), shorts(v) ? el("div", {style: "margin-top:10px"}, studio(v.onceki, "İlgili videoyu bağla"), el("div", {sinif: "kucuk", style: "margin-top:7px", metin: bagNotu(v)})) : null)));
  if (v.id) {
    const i = el("div", {sinif: "islem"}, el("a", {sinif: "dugme", href: "https://youtu.be/" + v.id, target: "_blank", rel: "noopener", metin: "Videoyu aç"}), studio(v.id, shorts(v) ? "İlgili videoyu bağla" : "Studio'da aç"));
    if (v.gorunum === "private" || v.gorunum === "unlisted") i.prepend(el("button", {type: "button", sinif: "ana", metin: "Yayımla", onclick: () => yayimla(v)}));
    k.append(i); if (shorts(v)) k.append(el("div", {sinif: "ic kucuk", metin: bagNotu(v)})); return k;
  }
  const alan = (ad, no, tag, sinir, olcu, deg, gir) => {
    const id = no + v.no, s = el("span", {sinif: "sayac"}), g = el(tag, {id, ...(tag === "input" ? {type: "text"} : {rows: 8})}); g.value = deg; g.disabled = kilit;
    const say = () => {const n = olcu(g.value); s.textContent = n + " / " + sinir; s.classList.toggle("asti", n > sinir)}; say();
    g.addEventListener("input", () => {gir(g.value); v.elle = true; say(); const m = denetle(v); dur.textContent = m; dur.hidden = !m; dur.className = "durum" + (m ? " kotu" : ""); bas.textContent = v.baslik || "(başlıksız)"; altCiz()});
    return [el("label", {for: id}, ad, s), g];
  };
  const det = el("details", {open: v.acik}, el("summary", {metin: "Başlık ve açıklama"}), el("div", {sinif: "ic"},
    ...alan("Başlık", "b", "input", 100, x => x.length, v.baslik, x => v.baslik = x), ...alan("Açıklama", "a", "textarea", 5000, bayt, v.aciklama, x => v.aciklama = x),
    ...alan("Etiketler (virgülle ayırın)", "e", "input", 500, x => etiketBoy(etiketler(x)), v.etiket, x => v.etiket = x)));
  det.addEventListener("toggle", () => v.acik = det.open); k.append(det);
  if (!mesgul) k.append(el("div", {sinif: "islem"}, el("button", {type: "button", metin: "Listeden çıkar", onclick: () => {videolar = videolar.filter(x => x !== v); ciz()}})));
  return k;
}
const kalan = () => videolar.filter(v => !v.id && (!v.onceki || v.yine));
function altCiz() {
  const k = kalan(), bozuk = k.filter(denetle).length;
  $("alt").hidden = !videolar.length;
  $("ozet").textContent = mesgul ? "Yükleniyor. Bu sayfayı kapatmayın." : !k.length ? (videolar.some(v => v.id) ? "Yükleme bitti." : "Yüklenecek yeni video yok.") : bozuk ? bozuk + " videoda düzeltilecek yer var." : k.length + " video yüklenmeye hazır.";
  $("yukle").disabled = mesgul || !k.length || bozuk > 0 || !anahtar; $("yukle").textContent = k.some(v => v.oturum || v.hata) ? "Sürdür" : "Yükle";
  if (!mesgul && !anahtar && k.length) $("ozet").textContent = "Yüklemek için giriş yapın.";
}
function ciz() {
  const var_ = !!depo.al("istemci", "");
  $("hesap").hidden = !var_; $("secim").hidden = !var_; $("yayin").hidden = !var_ || !videolar.length;
  $("giris").hidden = !!anahtar; $("cikis").hidden = !anahtar; $("cikis").disabled = mesgul; $("ayarAc").hidden = mesgul || !$("kurulum").hidden;
  $("kAd").textContent = kanal ? kanal.ad : "Giriş yapılmadı"; $("giris").textContent = kanal ? "Yeniden giriş yap" : "Google ile giriş yap";
  $("kNot").textContent = kanal ? (anahtar ? kanal.tutamac || "Bağlı" : "Giriş süresi doldu.") : "Şifreniz bu sayfaya gelmez, girişi Google'ın penceresinde yaparsınız.";
  const r = $("kResim"); r.hidden = !(kanal && kanal.resim); if (!r.hidden) r.src = kanal.resim;
  for (const i of ["gorunum", "zaman", "olist", "olAd", "dosya"]) $(i).disabled = mesgul;
  $("liste").replaceChildren(...videolar.map(kart)); altCiz();
}
function goster(v, m, y) {v.durum = m; if (y != null) v.yuzde = y; if (v.durEl) {v.durEl.textContent = m; v.durEl.hidden = !m; v.durEl.className = "durum"; v.cubEl.hidden = !v.suruyor; v.cubEl.value = v.yuzde}}

/* ── yükleme (kesilirse kaldığı yerden sürer) ── */
function gonder(yontem, adres, basliklar, govde, ilerle) {
  return new Promise((t, h) => {
    const x = new XMLHttpRequest(); x.open(yontem, adres); for (const [k, v] of Object.entries(basliklar)) x.setRequestHeader(k, v);
    if (ilerle) x.upload.onprogress = e => ilerle(e.loaded);
    x.onload = () => t(x); x.onerror = x.onabort = x.ontimeout = () => h(new Hata("Bağlantı kesildi.", 0, "ag")); x.send(govde || null);
  });
}
function kaynakYap(v, ayar) {
  const d = {privacyStatus: ayar.gorunum === "zaman" ? "private" : ayar.gorunum, selfDeclaredMadeForKids: false};
  if (ayar.gorunum === "zaman") d.publishAt = ayar.zaman;
  return {snippet: {title: v.baslik.trim(), description: v.aciklama.trim(), tags: etiketler(v.etiket), categoryId: "27", defaultLanguage: "tr", defaultAudioLanguage: "tr"}, status: d};
}
async function videoYukle(v, ayar) {
  const N = v.dosya.size, yetki = () => {if (!anahtar || Date.now() > bitis) {girisDustu(); throw hataYap(401, "")} return {Authorization: "Bearer " + anahtar}};
  for (let deneme = 0; ; deneme++) {
    try {
      let bas = 0;
      if (!v.oturum) {
        goster(v, "Hazırlanıyor…", 0);
        const x = await gonder("POST", YUK + "?uploadType=resumable&part=snippet,status", {...yetki(), "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": N, "X-Upload-Content-Type": v.dosya.type || "video/mp4"}, JSON.stringify(kaynakYap(v, ayar)));
        if (x.status !== 200) throw hataYap(x.status, x.responseText);
        const o = x.getResponseHeader("Location"); if (!o || !o.startsWith("https://www.googleapis.com/")) throw new Hata("Google yükleme adresi vermedi. Yeniden deneyin.", 0, "adres");
        v.oturum = o; v.gorunum = ayar.gorunum;
      } else {
        goster(v, "Kaldığı yer soruluyor…");
        const x = await gonder("PUT", v.oturum, {...yetki(), "Content-Range": "bytes */" + N});
        if (x.status === 200 || x.status === 201) return JSON.parse(x.responseText).id;   /* yükleme bitmiş, yanıtı kaybolmuş */
        if (x.status === 404 || x.status === 410) {v.oturum = null; continue}
        if (x.status !== 308) throw hataYap(x.status, x.responseText);
        const r = /-(\d+)$/.exec(x.getResponseHeader("Range") || ""); bas = r ? Number(r[1]) + 1 : 0;
      }
      const ilerle = b => {const y = Math.min(100, (bas + b) / N * 100); goster(v, y >= 100 ? "YouTube dosyayı alıyor…" : "Yükleniyor: %" + Math.floor(y), y)}; ilerle(0);
      const x = await gonder("PUT", v.oturum, {...yetki(), "Content-Type": v.dosya.type || "video/mp4", ...(bas ? {"Content-Range": "bytes " + bas + "-" + (N - 1) + "/" + N} : {})}, bas ? v.dosya.slice(bas) : v.dosya, ilerle);
      if (x.status === 200 || x.status === 201) return JSON.parse(x.responseText).id;
      if (x.status === 308) continue;
      if (x.status === 404 || x.status === 410) {v.oturum = null; continue}
      throw hataYap(x.status, x.responseText);
    } catch (e) {
      if (e.kod === 401) girisDustu();
      if (!(e.neden === "ag" || e.kod >= 500) || deneme >= 5) {if (e.kod >= 400 && e.kod < 500 && e.kod !== 401) v.oturum = null; throw e}
      goster(v, "Bağlantı kesildi, yeniden deneniyor…"); await bekle(Math.min(30000, 1000 * 2 ** deneme));
    }
  }
}
async function basla() {
  const k = kalan(), g = $("gorunum").value, ol = $("olist").value, ayar = {gorunum: g}; genel("");
  if (g === "zaman") {const z = new Date($("zaman").value); if (isNaN(z) || z < Date.now() + 15 * 60000) return genel("Yayın zamanı en az 15 dakika ileride olmalı."); ayar.zaman = z.toISOString()}
  if (ol === "+" && !$("olAd").value.trim()) return genel("Yeni oynatma listesine bir ad yazın.");
  const ne = {private: "Gizli yüklenecek. Siz “Yayımla” deyince görünür.", unlisted: "Yalnızca bağlantısı olanlar görebilecek.", public: "Yüklenir yüklenmez herkes görecek.", zaman: "Yayın zamanı: " + (ayar.zaman ? new Date(ayar.zaman).toLocaleString("tr-TR", {dateStyle: "long", timeStyle: "short"}) : "")}[g];
  if (!await sor(k.length + " video yüklensin mi?", [el("p", {metin: "Kanal: " + kanal.ad + (kanal.tutamac ? " (" + kanal.tutamac + ")" : ""), style: "margin:0"}), el("ul", {}, ...k.map(v => el("li", {metin: v.baslik}))), el("p", {metin: ne, style: "margin:0;font-weight:600"})], "Yükle")) return;
  mesgul = true; k.forEach(v => {v.hata = ""; v.acik = false}); ciz();
  let kilit = null; try {kilit = await navigator.wakeLock.request("screen")} catch (e) {}
  let liste = ol, listeHata = "";
  for (const v of k) {
    v.suruyor = true; goster(v, "Hazırlanıyor…");
    try {
      const id = await videoYukle(v, ayar); if (!/^[\w-]{6,20}$/.test(id || "")) throw new Hata("YouTube video numarası vermedi. Studio'da videoyu denetleyin.");
      v.id = id; v.oturum = null; depo.yaz("gecmis", [{k: kanal.id, d: v.iz, v: id, t: Date.now()}, ...depo.al("gecmis", [])].slice(0, 300));
      v.durum = {private: "Yüklendi, gizli.", unlisted: "Yüklendi, bağlantısı olan görür.", public: "Yayımlandı.", zaman: "Yüklendi, zamanı gelince yayımlanacak."}[v.gorunum];
      if (liste && !shorts(v)) try {
        if (liste === "+") {liste = (await api("playlists?part=snippet,status", "POST", {snippet: {title: $("olAd").value.trim(), defaultLanguage: "tr"}, status: {privacyStatus: "public"}})).id; await listeleriAl().catch(() => {}); $("olist").value = liste; $("yeniListe").hidden = true}
        await api("playlistItems?part=snippet", "POST", {snippet: {playlistId: liste, resourceId: {kind: "youtube#video", videoId: id}}}); v.durum += " Listeye eklendi.";
      } catch (e) {listeHata = "Video yüklendi ama oynatma listesine eklenemedi: " + e.message}
    } catch (e) {v.hata = e.message; v.durum = ""}
    v.suruyor = false; ciz();
    if (v.hata) break;
  }
  mesgul = false; if (kilit) kilit.release().catch(() => {}); ciz(); if (listeHata) genel(listeHata);
}
async function yayimla(v) {
  if (!await sor("Herkese açılsın mı?", [el("p", {metin: "“" + v.baslik + "” kanalınızda herkese görünecek.", style: "margin:0"})], "Yayımla")) return;
  genel("");
  try {
    const m = (await api("videos?part=status&id=" + v.id)).items; if (!m || !m.length) throw new Hata("Video bulunamadı. YouTube Studio'da denetleyin.");
    const s = m[0].status, d = {privacyStatus: "public", selfDeclaredMadeForKids: false};
    for (const a of ["embeddable", "license", "publicStatsViewable"]) if (a in s) d[a] = s[a];
    const y = await api("videos?part=status", "PUT", {id: v.id, status: d});
    if (!y.status || y.status.privacyStatus !== "public") throw new Hata("YouTube videoyu açmadı. Studio'da denetleyin.");
    v.gorunum = "public"; v.durum = "Yayımlandı."; ciz();
  } catch (e) {genel(e.message)}
}

/* ── olaylar ── */
$("kaynak").textContent = location.origin;
$("kaynakKopya").onclick = async e => {try {await navigator.clipboard.writeText(location.origin); e.target.textContent = "Kopyalandı"} catch (x) {getSelection().selectAllChildren($("kaynak"))}};
$("kimlikKaydet").onclick = () => {
  const k = $("kimlik").value.trim(), h = $("kimlikHata"), iyi = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(k); h.hidden = iyi;
  if (!iyi) {if (/^GOCSPX-/.test(k)) $("kimlik").value = ""; return h.textContent = /^GOCSPX-/.test(k) ? "Bu, gizli anahtar. Kutudan silindi. İstemci kimliğini yapıştırın, sonu apps.googleusercontent.com ile biter." : "İstemci kimliği böyle görünmüyor. Sonu apps.googleusercontent.com ile bitmeli."}
  depo.yaz("istemci", k); anahtar = null; kanal = null; $("kurulum").hidden = true; ciz(); girisHazirla();
};
$("ayarAc").onclick = () => {$("kimlik").value = depo.al("istemci", ""); $("kurulum").hidden = false; ciz(); $("kurulum").scrollIntoView({behavior: "smooth"})};
$("giris").onclick = () => {genel(""); if (istemci) istemci.requestAccessToken({prompt: kanal ? "" : "select_account"}); else girisHazirla()};
$("cikis").onclick = () => {const a = anahtar; anahtar = null; kanal = null; videolar.forEach(v => {if (!v.id) v.oturum = null; v.onceki = null; v.yine = false}); try {google.accounts.oauth2.revoke(a, () => {})} catch (e) {} ciz()};
$("dosya").onchange = e => {const d = [...e.target.files]; e.target.value = ""; dosyaAl(d)};
$("gorunum").onchange = e => {
  $("zamanKutu").hidden = e.target.value !== "zaman";
  if (e.target.value === "zaman" && !$("zaman").value) {const z = new Date(Date.now() + 86400000); z.setHours(19, 0, 0, 0); $("zaman").value = new Date(z - z.getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
};
$("olist").onchange = e => {$("yeniListe").hidden = e.target.value !== "+"};
$("yukle").onclick = basla;
addEventListener("beforeunload", e => {if (mesgul) {e.preventDefault(); e.returnValue = ""}});
$("kurulum").hidden = !!depo.al("istemci", ""); ciz(); girisHazirla();
})();
