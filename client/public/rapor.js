// Kullanım raporu: /stats'tan anonim günlük toplamları alıp gösterir.
// Anahtar sadece bu cihazın tarayıcısında (localStorage) tutulur, başka yere gönderilmez.
// Metinler textContent ile yazılır (sunucudan gelen veri HTML olarak yorumlanmaz).
const KEY = 'karala:statsToken';
const MODE_NAMES = { classic: '🎨 Klasik', telephone: '📞 Kırık Telefon', impostor: '🕵️ Sahtekâr', teams: '🏁 Çizim Yarışı' };

const $ = (id) => document.getElementById(id);

function showStatus(text) {
  const el = $('durum');
  el.textContent = text;
  el.hidden = !text;
}

function showForm(message) {
  $('rapor').hidden = true;
  $('anahtar-form').hidden = false;
  showStatus(message || '');
  $('anahtar').focus();
}

/** "2026-12-21" → "21 Ara Paz" */
function dayLabel(date) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'short',
    weekday: 'short',
    timeZone: 'UTC',
  });
}

/** Dakikayı "2 sa 15 dk" biçiminde yazar. */
function duration(minutes) {
  const total = Math.round(minutes);
  if (total < 60) return `${total} dk`;
  return `${Math.floor(total / 60)} sa ${total % 60} dk`;
}

function cell(row, text, className) {
  const td = document.createElement('td');
  td.textContent = String(text);
  if (className) td.className = className;
  row.append(td);
  return td;
}

function render(data) {
  const t = data.today;
  $('bugun-tarih').textContent = dayLabel(t.date);
  $('k-oturum').textContent = t.sessions;
  $('k-ort').textContent = t.avgSessionMinutes;
  $('k-zirve').textContent = t.peakConcurrent;
  $('k-oyun').textContent = t.gamesStarted;
  $('k-oda').textContent = t.roomsCreated;
  $('k-toplam').textContent = duration(t.totalSessionMinutes);

  const modes = $('modlar');
  modes.replaceChildren();
  const entries = Object.entries(t.gamesByMode).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    const li = document.createElement('li');
    li.textContent = 'Bugün henüz oyun oynanmadı.';
    modes.append(li);
  }
  for (const [mode, count] of entries) {
    const li = document.createElement('li');
    li.textContent = `${MODE_NAMES[mode] ?? mode}: ${count}`;
    modes.append(li);
  }

  // En yeni gün üstte; bugün de listede (yarım gün olarak).
  const days = [t, ...[...data.days].reverse()];
  const max = Math.max(1, ...days.map((d) => d.sessions));
  const body = $('gunler');
  body.replaceChildren();
  for (const d of days) {
    const row = document.createElement('tr');
    cell(row, d === t ? 'Bugün' : dayLabel(d.date));
    // Oturum sayısının arkasında, en yoğun güne göre oranlı bir çubuk.
    const sessions = cell(row, '', 'cubuklu');
    const bar = document.createElement('i');
    bar.style.width = `${Math.round((d.sessions / max) * 100)}%`;
    const value = document.createElement('span');
    value.textContent = String(d.sessions);
    sessions.append(bar, value);
    cell(row, d.gamesStarted);
    cell(row, d.avgSessionMinutes);
    cell(row, d.peakConcurrent);
    body.append(row);
  }

  $('anahtar-form').hidden = true;
  $('rapor').hidden = false;
  showStatus('');
}

async function load() {
  const token = localStorage.getItem(KEY);
  if (!token) return showForm();
  showStatus('Yükleniyor…');
  let res;
  try {
    res = await fetch('/stats', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  } catch {
    return showStatus("Sunucuya ulaşılamadı. İnternet bağlantını kontrol edip Yenile'ye bas.");
  }
  if (res.status === 401) {
    localStorage.removeItem(KEY);
    return showForm("Anahtar yanlış. Render'daki STATS_TOKEN değerini yapıştır.");
  }
  if (res.status === 404) return showForm("Sunucuda rapor kapalı: Render'da STATS_TOKEN tanımlı değil.");
  if (res.status === 429) return showStatus("Çok fazla deneme yapıldı. Birkaç dakika bekleyip Yenile'ye bas.");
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
