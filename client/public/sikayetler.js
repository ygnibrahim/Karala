// Şikâyet listesi: /admin/reports'tan son şikâyetleri alıp gösterir (sadece oyunun sahibi, anahtarla).
// Oyuncuların yazdıkları textContent ile basılır: mesajdaki HTML asla çalışmaz.
const KEY = 'karala:adminToken';
const REASONS = {
  abuse: '🤬 Küfür / hakaret',
  drawing: '🔞 Uygunsuz çizim',
  spam: '📢 Spam / rahatsız etme',
  other: '❓ Diğer',
};
const DAY_MS = 24 * 60 * 60 * 1000;

const $ = (id) => document.getElementById(id);

function showStatus(text) {
  const el = $('durum');
  el.textContent = text;
  el.hidden = !text;
}

function showForm(message) {
  $('liste-bolumu').hidden = true;
  $('anahtar-form').hidden = false;
  showStatus(message || '');
  $('anahtar').focus();
}

const dateTime = (iso) =>
  new Date(iso).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function card(r) {
  const li = element('li', '', 'kart');
  const head = element('div', '', 'sikayet-baslik');
  head.append(element('b', r.player), element('span', REASONS[r.reason] ?? r.reason));
  li.append(head);

  const facts = [dateTime(r.at), `oda ${r.room}`, `${r.reportCount} şikâyet`];
  if (r.autoKicked) facts.push('odadan otomatik çıkarıldı');
  li.append(element('p', facts.join(' · '), 'not'));

  if (r.recentMessages.length === 0) li.append(element('p', 'Yazdığı mesaj yok.', 'not'));
  else {
    const messages = element('ul', '', 'mesajlar');
    for (const m of r.recentMessages) messages.append(element('li', m));
    li.append(messages);
  }
  return li;
}

function render({ since, reports }) {
  const recent = reports.filter((r) => Date.now() - Date.parse(r.at) < DAY_MS).length;
  $('ozet').textContent = reports.length === 0 ? 'Şikâyet yok 🎉' : `${reports.length} şikâyet · son 24 saatte ${recent}`;
  $('baslangic').textContent = dateTime(since);
  $('liste').replaceChildren(...reports.map(card));
  $('anahtar-form').hidden = true;
  $('liste-bolumu').hidden = false;
  showStatus('');
}

async function load() {
  const token = localStorage.getItem(KEY);
  if (!token) return showForm();
  showStatus('Yükleniyor…');
  let res;
  try {
    res = await fetch('/admin/reports', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  } catch {
    return showStatus("Sunucuya ulaşılamadı. İnternet bağlantını kontrol edip Yenile'ye bas.");
  }
  if (res.status === 401) {
    localStorage.removeItem(KEY);
    return showForm("Anahtar yanlış. Render'daki ADMIN_TOKEN değerini yapıştır.");
  }
  if (res.status === 404) return showForm("Sunucuda bu sayfa kapalı: Render'da ADMIN_TOKEN tanımlı değil.");
  if (res.status === 429) return showStatus('Çok fazla deneme yapıldı. Birkaç dakika bekleyip sayfayı yenile.');
  if (!res.ok) return showStatus(`Beklenmeyen bir hata oldu (${res.status}).`);
  render(await res.json());
}

$('anahtar-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const value = $('anahtar').value.trim();
  if (!value) return;
  localStorage.setItem(KEY, value);
  $('anahtar').value = '';
  load();
});
$('yenile').addEventListener('click', load);
$('unut').addEventListener('click', () => {
  localStorage.removeItem(KEY);
  showForm('Anahtar bu cihazdan silindi.');
});

load();
