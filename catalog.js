const byId = id => document.getElementById(id);
const siteLoading = byId('site-loading');
let loadingCount = 1;
let loadingTimer;
let navigating = false;

function showSiteLoading() {
  siteLoading.hidden = false;
  if (typeof siteLoading.showPopover === 'function') {
    siteLoading.setAttribute('popover', 'manual');
    if (!siteLoading.matches(':popover-open')) siteLoading.showPopover();
  }
}

function endSiteLoading() {
  loadingCount--;
  if (loadingCount || navigating) return;
  clearTimeout(loadingTimer);
  if (typeof siteLoading.hidePopover === 'function' && siteLoading.matches(':popover-open')) siteLoading.hidePopover();
  siteLoading.hidden = true;
}

function navigateWithLoading(url, delay = 120) {
  if (navigating) return;
  navigating = true;
  showSiteLoading();
  setTimeout(() => {
    if (url === location.href) location.reload();
    else location.assign(url);
  }, delay);
}

document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
      event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href]');
  if (!link || link.target || link.hasAttribute('download')) return;
  const target = new URL(link.href);
  if (target.origin !== location.origin ||
      (target.pathname === location.pathname && target.search === location.search && target.hash)) return;
  event.preventDefault();
  navigateWithLoading(target.href);
});
const garageBackdrop = byId('garage-backdrop');
const tapeText = document.createElement('div');
tapeText.className = 'garage-tape-text';
for (let index = 0; index < 12; index++) {
  const wordmark = document.createElement('span');
  wordmark.textContent = 'GARASI KOTA';
  tapeText.append(wordmark);
}
for (let index = 0; index < 6; index++) {
  const tape = document.createElement('div');
  tape.className = 'garage-tape';
  const track = document.createElement('div');
  track.className = 'garage-tape-track';
  track.append(tapeText.cloneNode(true), tapeText.cloneNode(true));
  tape.append(track);
  garageBackdrop.append(tape);
}
const backdropMotion = byId('backdrop-motion');
const reducedBackdropMotion = matchMedia('(prefers-reduced-motion: reduce)');
const updateBackdropControl = () => { backdropMotion.hidden = reducedBackdropMotion.matches; };
reducedBackdropMotion.addEventListener('change', updateBackdropControl);
updateBackdropControl();
backdropMotion.addEventListener('click', () => {
  const paused = garageBackdrop.classList.toggle('is-paused');
  backdropMotion.textContent = paused ? 'Lanjutkan animasi latar' : 'Jeda animasi latar';
});
const listings = byId('listings');
const editor = byId('editor');
const detail = byId('detail');
const removal = byId('removal');
const form = byId('vehicle');
const deleteForm = byId('delete-form');
const carBrand = byId('car-brand');
const manualBrand = form.elements.brand;
const otherCarBrand = '__other';
// GAIKINDO membership, GIIAS/IIMS exhibitors, sales data, and official Indonesian distributors.
const carBrands = [
  'AION', 'Aletra', 'Audi', 'BAIC', 'BAW', 'Bentley', 'BMW', 'BYD', 'Changan', 'Chery',
  'Citroën', 'Daihatsu', 'Denza', 'DFSK', 'Ferrari', 'Ford', 'Geely', 'GWM', 'Honda',
  'Hongqi', 'Hyundai', 'iCAR', 'Isuzu', 'Jaecoo', 'Jeep', 'Jetour', 'Kia',
  'Leapmotor', 'Lepas', 'Lexus', 'Maserati', 'Maxus', 'Mazda', 'Mercedes-Benz', 'MG',
  'MINI', 'Mitsubishi', 'NETA', 'Nissan', 'Peugeot', 'Polytron', 'Porsche', 'Rolls-Royce', 'Seres',
  'Solarky', 'Subaru', 'Suzuki', 'Toyota', 'VinFast', 'Volkswagen', 'Volvo',
  'Wuling', 'XPeng', 'Zeekr',
];
const otherBrandOption = carBrand.options[1];
for (const brand of carBrands) {
  carBrand.add(new Option(brand, brand), otherBrandOption);
}

function syncBrandFields() {
  const isCar = form.elements.category.value === 'Mobil';
  const manual = !isCar || carBrand.value === otherCarBrand;
  byId('car-brand-field').hidden = !isCar;
  carBrand.disabled = !isCar;
  carBrand.required = isCar;
  byId('manual-brand-field').hidden = !manual;
  byId('manual-brand-label').textContent = isCar ? 'Nama merek lainnya' : 'Merek';
  manualBrand.disabled = !manual;
  manualBrand.required = manual;
}

function listingFormValues() {
  const values = Object.fromEntries(new FormData(form));
  values.brand = manualBrand.disabled ? carBrand.value : values.brand;
  return values;
}

form.elements.category.addEventListener('input', () => {
  carBrand.value = '';
  manualBrand.value = '';
  syncBrandFields();
});
carBrand.addEventListener('input', syncBrandFields);

const priceFormat = new Intl.NumberFormat('id-ID');
const params = new URLSearchParams(location.search);
const sellerMode = params.get('mode') === 'penjual';
const page = params.get('page') ?? '';
const registering = page === 'daftar';
const activeSearch = byId(sellerMode ? 'query' : 'navbar-query');
const yearFilter = byId('filter-year');
const pageRole = sellerMode ? 'seller' : 'customer';
const categoryShortcuts = document.querySelectorAll('[data-category]');
const publishing = sellerMode && params.get('page') === 'pasang-iklan';
const dashboardUrl = '/?mode=penjual#results-title';
const homeUrl = sellerMode ? dashboardUrl : '/';
const purchaseDialog = byId('purchase-dialog');
const purchaseHistory = byId('purchase-history-dialog');
const purchaseForm = byId('purchase-form');
const purchaseApi = '/api/purchases';
const appointmentApi = '/api/appointments';
const listingPages = new Set(['detail', 'edit-iklan', 'hapus-iklan', 'beli', 'janji-temu', 'simulasi-cicilan']);
const flowUrl = (name, id, slot) => {
  const search = new URLSearchParams({ page: name });
  if (sellerMode) search.set('mode', 'penjual');
  if (id !== undefined) search.set('id', id);
  if (slot !== undefined) search.set('foto', slot);
  return '/?' + search;
};
let appointmentMode = false;
let purchaseVehicle;
let records = [];
let activeId = null;
let ready = false;
const photoPreviewUrls = [];
let savedPhotoSlots = [];
const minPhotos = 3;
const photoInputs = Array.from({ length: 5 }, (_, index) => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/webp';
  input.setAttribute('aria-describedby', 'photo-help photo-notice');
  const label = document.createElement('label');
  const title = document.createElement('span');
  title.textContent = 'Foto ' + (index + 1);
  label.append(title, input);
  byId('photo-inputs').append(label);
  return { input, title };
});
form.elements.year.max = new Date().getFullYear() + 1;

if (sellerMode) {
  document.body.classList.add('seller');
  document.title = 'Dashboard Penjual | Garasi Kota';
  byId('overview').textContent = 'Dashboard penjual';
  byId('intro-copy').textContent = 'Pantau inventaris dan kelola iklan kendaraan.';
  byId('results-title').textContent = 'Kelola iklan';
  byId('results-title').after(byId('filters-title').closest('section'));
  byId('seller-link').hidden = true;
  byId('seller-nav').hidden = false;
  byId('inventory').hidden = false;
  byId('stock').hidden = false;
  byId('add').hidden = false;
}

async function request(path = '', method = 'GET', body, base = '/api/listings') {
  const options = { method };
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }
  if (loadingCount++ === 0) loadingTimer = setTimeout(showSiteLoading, 110);
  try {
    const response = await fetch(base + path, options);
    const data = await response.json();
    if (response.status === 404 && data.error === 'Halaman tidak ditemukan.' &&
        (base === appointmentApi || base === purchaseApi)) {
      throw new Error('Server yang aktif belum memuat fitur pengajuan. Restart server di VS Code, lalu coba lagi.');
    }
    if ([401, 403].includes(response.status) && base === '/api/listings') {
      await start();
    }
    if (!response.ok) throw new Error(data.error);
    return data;
  } finally {
    endSiteLoading();
  }
}

function nameOf(record) {
  return record.brand + ' ' + record.model;
}

function specs(record) {
  const payment = { cash: 'Cash saja', 'cash-credit': 'Cash & kredit' }[record.payment];
  return [record.category, record.condition, record.year, record.city.trim(), payment, record.sold ? 'Terjual' : ''].filter(Boolean).join(' · ');
}

function photoSlots(record) {
  return photoInputs.map((_, index) => index + 1).filter(slot => record.photo_slots & (1 << (slot - 1)));
}

function showPhoto(img, record, slot = photoSlots(record)[0]) {
  img.hidden = !slot;
  if (slot) {
    img.alt = 'Foto ' + nameOf(record);
    img.src = '/api/listings/' + record.id + '/photo/' + slot;
  } else {
    img.removeAttribute('src');
  }
}

const showroomSlider = byId('showroom-slider');
const showroomFeature = byId('showroom-feature');
let showroomSlides = [];
let showroomIndex = 0;
let showroomAnimation;

function showShowroomSlide(direction = 0) {
  if (!showroomSlides.length) return;
  showroomIndex = (showroomIndex + direction + showroomSlides.length) % showroomSlides.length;
  const { record, slot } = showroomSlides[showroomIndex];
  const photo = showroomFeature.querySelector('img');
  showPhoto(photo, record, slot);
  photo.alt = '';
  const caption = nameOf(record) + ' · ' + displayPrice(record);
  byId('showroom-feature-name').textContent = caption;
  const position = (showroomIndex + 1) + ' / ' + showroomSlides.length;
  byId('showroom-position').textContent = position;
  byId('showroom-position').setAttribute('aria-label', 'Slide ' + position + ': ' + nameOf(record));
  showroomFeature.onclick = () => openRecord('detail', record, slot);
  showroomAnimation?.cancel();
  if (direction && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    showroomAnimation = photo.animate(
      [{ opacity: 0, transform: 'translateX(' + (direction * 9) + '%)' },
        { opacity: 1, transform: 'translateX(0)' }],
      { duration: 300, easing: 'ease-out' }
    );
  }
}

byId('showroom-prev').addEventListener('click', () => showShowroomSlide(-1));
byId('showroom-next').addEventListener('click', () => showShowroomSlide(1));
showroomSlider.addEventListener('keydown', event => {
  if (showroomSlides.length < 2 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  showShowroomSlide(event.key === 'ArrowLeft' ? -1 : 1);
});

const photoStage = byId('detail-stage');
let photoDrag;
let photoZoom = 100;
function setPhotoZoom(value) {
  const stage = photoStage;
  const x = (stage.scrollLeft + stage.clientWidth / 2) / (stage.scrollWidth || 1);
  const y = (stage.scrollTop + stage.clientHeight / 2) / (stage.scrollHeight || 1);
  photoZoom = Math.max(100, Math.min(300, value));
  stage.style.setProperty('--photo-zoom', photoZoom + '%');
  stage.scrollLeft = x * stage.scrollWidth - stage.clientWidth / 2;
  stage.scrollTop = y * stage.scrollHeight - stage.clientHeight / 2;
  byId('zoom-reset').textContent = photoZoom + '%';
  byId('zoom-out').disabled = photoZoom === 100;
  byId('zoom-in').disabled = photoZoom === 300;
  byId('detail-pan-help').hidden = photoZoom === 100;
  stage.classList.toggle('is-zoomed', photoZoom > 100);
}

photoStage.addEventListener('pointerdown', event => {
  if (photoZoom === 100 || event.pointerType !== 'mouse' || event.button !== 0 ||
      event.target !== byId('detail-photo')) return;
  photoDrag = {
    id: event.pointerId,
    x: event.clientX + photoStage.scrollLeft,
    y: event.clientY + photoStage.scrollTop,
  };
  photoStage.setPointerCapture(event.pointerId);
  photoStage.classList.add('is-dragging');
  event.preventDefault();
});

photoStage.addEventListener('pointermove', event => {
  if (photoDrag?.id !== event.pointerId) return;
  photoStage.scrollLeft = photoDrag.x - event.clientX;
  photoStage.scrollTop = photoDrag.y - event.clientY;
});

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  photoStage.addEventListener(type, event => {
    if (photoDrag?.id !== event.pointerId) return;
    photoDrag = undefined;
    photoStage.classList.remove('is-dragging');
  });
}

byId('zoom-out').addEventListener('click', () => setPhotoZoom(photoZoom - 50));
byId('zoom-in').addEventListener('click', () => setPhotoZoom(photoZoom + 50));
byId('zoom-reset').addEventListener('click', () => setPhotoZoom(100));

function showDetailPhotos(record, selectedSlot) {
  const slots = photoSlots(record);
  const currentSlot = selectedSlot ?? slots[0];
  byId('detail-viewer').hidden = !slots.length;
  const buttons = slots.map((slot, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', 'Lihat foto ' + (index + 1));
    button.setAttribute('aria-pressed', String(slot === currentSlot));
    const thumbnail = new Image(120, 75);
    showPhoto(thumbnail, record, slot);
    thumbnail.alt = '';
    button.append(thumbnail);
    button.addEventListener('click', () => {
      for (const item of buttons) item.setAttribute('aria-pressed', String(item === button));
      showPhoto(byId('detail-photo'), record, slot);
      setPhotoZoom(100);
    });
    return button;
  });
  byId('detail-gallery').replaceChildren(...buttons);
  showPhoto(byId('detail-photo'), record, currentSlot);
  setPhotoZoom(100);
}

function displayPrice(record) {
  return 'Rp ' + priceFormat.format(record.price);
}

function render(message = '') {
  const query = activeSearch.value.trim().toLocaleLowerCase('id-ID');
  const category = byId('category').value;
  const condition = byId('condition').value;
  for (const button of categoryShortcuts) {
    button.setAttribute('aria-pressed', String(button.dataset.category === category));
  }
  const year = sellerMode ? '' : yearFilter.value;
  const filtered = Boolean(query || category || condition || year);
  byId('reset').disabled = !filtered;
  if (!ready) return;
  const matches = records.filter(record =>
    (!category || record.category === category) &&
    (!condition || record.condition === condition) &&
    (!year || record.year === Number(year)) &&
    (nameOf(record) + ' ' + record.city).toLocaleLowerCase('id-ID').includes(query)
  );
  const cards = matches.map(record => {
    const card = byId('card').content.cloneNode(true);
    card.querySelector('.sold-tape').hidden = sellerMode || !record.sold;
    showPhoto(card.querySelector('img'), record);
    card.querySelector('.spec').textContent = specs(record);
    card.querySelector('h3').textContent = nameOf(record);
    card.querySelector('.price').textContent = displayPrice(record);
    for (const button of card.querySelectorAll('button')) {
      button.hidden = !sellerMode && button.dataset.action !== 'detail';
      if (button.dataset.action === 'sold') {
        button.textContent = record.sold ? 'Aktifkan kembali' : 'Tandai terjual';
      }
      button.setAttribute('aria-label', button.textContent + ' ' + nameOf(record));
      button.addEventListener('click', async () => {
        if (button.dataset.action !== 'sold') return openRecord(button.dataset.action, record);
        button.disabled = true;
        try {
          await request('/' + record.id, 'PATCH', { sold: !record.sold });
          await load(record.sold ? 'Iklan aktif kembali.' : 'Kendaraan ditandai terjual.');
        } catch (error) {
          byId('status').textContent = error.message;
          button.disabled = false;
        }
      });
    }
    return card;
  });
  listings.replaceChildren(...cards);
  const count = matches.length ? matches.length + ' iklan' :
    (filtered ? 'Tidak ada iklan yang cocok dengan filter.' : 'Belum ada iklan.');
  byId('status').textContent = [message, count].filter(Boolean).join(' ');
  byId('status').classList.toggle('empty', !matches.length);
  byId('empty-inventory').hidden = !sellerMode || filtered || records.length > 0;
}

async function load(message) {
  ready = false;
  byId('retry').hidden = true;
  byId('empty-inventory').hidden = true;
  byId('add').disabled = true;
  for (const button of document.querySelectorAll('[data-stock]')) button.disabled = true;
  byId('status').textContent = 'Memuat iklan…';
  byId('status').classList.remove('empty');
  listings.replaceChildren();
  try {
    records = await request(sellerMode ? '?mine=1' : '');
    if (!sellerMode) {
      const selectedYear = yearFilter.value;
      const availableYears = [...new Set(records.map(record => record.year).filter(Number.isInteger))].sort((a, b) => b - a);
      yearFilter.replaceChildren(new Option('Semua tahun', ''),
        ...availableYears.map(year => new Option(String(year), String(year))));
      yearFilter.value = availableYears.includes(Number(selectedYear)) ? selectedYear : '';
      showroomSlides = records.flatMap(record => {
        const [slot] = photoSlots(record);
        return slot && !record.sold ? [{ record, slot }] : [];
      });
      if (showroomSlides.length === 1) {
        const { record } = showroomSlides[0];
        showroomSlides = photoSlots(record).map(slot => ({ record, slot }));
      }
      showroomIndex = 0;
      showroomSlider.hidden = !showroomSlides.length;
      byId('showroom-controls').hidden = showroomSlides.length < 2;
      showShowroomSlide();
    }
    if (sellerMode) {
      byId('total-count').textContent = priceFormat.format(records.length);
      byId('car-count').textContent = priceFormat.format(records.filter(record => record.category === 'Mobil').length);
      byId('motorcycle-count').textContent = priceFormat.format(records.filter(record => record.category === 'Motor').length);
      byId('new-count').textContent = priceFormat.format(records.filter(record => record.condition === 'Baru').length);
      byId('used-count').textContent = priceFormat.format(records.filter(record => record.condition === 'Bekas').length);
      for (const button of document.querySelectorAll('[data-stock]')) button.disabled = false;
    }
    ready = true;
    byId('add').disabled = false;
    render(message);
  } catch {
    byId('status').textContent = (message ? message + ' ' : '') + 'Katalog gagal dimuat.';
    byId('retry').hidden = false;
    byId('retry').focus();
  }
}

function showError(dialog, message = '') {
  const alert = dialog.querySelector('.error');
  alert.textContent = message;
  alert.hidden = !message;
}

function openRecord(action, record, selectedSlot) {
  const routes = { detail: 'detail', edit: 'edit-iklan', delete: 'hapus-iklan' };
  navigateWithLoading(flowUrl(routes[action], record.id, selectedSlot));
}

function showFlow(panel, title, back = homeUrl) {
  const flow = byId('flow-page');
  byId('flow-title').textContent = title;
  byId('flow-error').hidden = true;
  const backLink = byId('flow-back');
  backLink.href = back;
  backLink.textContent = 'Kembali';
  if (panel) {
    flow.append(panel);
    panel.hidden = false;
  }
  document.title = title + ' | Garasi Kota';
  flow.hidden = false;
}

function populateRecord(action, record, selectedSlot) {
  if (action === 'detail') {
    purchaseVehicle = record;
    byId('buy-vehicle').hidden = sellerMode || !record.can_purchase;
    byId('book-vehicle').hidden = sellerMode || !record.can_purchase;
    byId('simulate-credit').hidden = sellerMode || record.sold || record.payment !== 'cash-credit';
    showDetailPhotos(record, selectedSlot);
    byId('detail-title').textContent = nameOf(record);
    byId('detail-spec').textContent = specs(record);
    byId('detail-price').textContent = displayPrice(record);
    byId('detail-description').textContent = record.description;
    byId('detail-description').hidden = !record.description;
    return;
  }
  activeId = record?.id ?? null;
  if (action === 'delete') {
    showError(removal);
    byId('removal-summary').textContent = nameOf(record);
    return;
  }
  form.reset();
  savedPhotoSlots = record ? photoSlots(record) : [];
  for (const [index, { title }] of photoInputs.entries()) {
    title.textContent = 'Foto ' + (index + 1) + (savedPhotoSlots.includes(index + 1) ? ' (tersimpan)' : '');
  }
  byId('photo-notice').hidden = true;
  renderPhotoPreviews();
  if (record) {
    for (const field of form.elements) {
      if (field.name && field.type !== 'file') field.value = record[field.name] ?? '';
    }
  }
  if (record?.category === 'Mobil') {
    carBrand.value = carBrands.find(brand => brand.toLowerCase() === record.brand.trim().toLowerCase()) ?? otherCarBrand;
  }
  syncBrandFields();
  showError(editor);
  byId('editor-title').textContent = record ? 'Edit iklan' : 'Pasang iklan';
}

function openPurchaseForm(forAppointment) {
  appointmentMode = forAppointment;
  purchaseForm.reset();
  byId('purchase-title').textContent = forAppointment ? 'Ajukan janji temu' : 'Ajukan pembelian';
  byId('purchase-help').textContent = forAppointment
    ? 'Jadwal berlaku setelah dikonfirmasi penjual. Tulis lokasi atau kebutuhan pengecekan di pesan.'
    : 'Pengajuan ini dikirim ke penjual. Belum ada pembayaran yang ditagihkan.';
  byId('appointment-fields').hidden = byId('appointment-fields').disabled = !forAppointment;
  byId('purchase-payment').hidden = purchaseForm.elements.payment.disabled = forAppointment;
  const credit = purchaseForm.elements.payment.options[1];
  credit.hidden = purchaseVehicle.payment !== 'cash-credit';
  credit.disabled = credit.hidden;
  byId('purchase-vehicle').textContent = nameOf(purchaseVehicle) + ' · ' + displayPrice(purchaseVehicle);
  showError(purchaseForm);
}
byId('buy-vehicle').addEventListener('click', () => navigateWithLoading(flowUrl('beli', purchaseVehicle.id)));
byId('book-vehicle').addEventListener('click', () => navigateWithLoading(flowUrl('janji-temu', purchaseVehicle.id)));

const creditForm = byId('credit-form');
byId('simulate-credit').addEventListener('click', () => navigateWithLoading(flowUrl('simulasi-cicilan', purchaseVehicle.id)));
function prepareCredit() {
  creditForm.reset();
  creditForm.elements.down.max = purchaseVehicle.price;
  byId('credit-price').textContent = 'Harga kendaraan: ' + displayPrice(purchaseVehicle);
  byId('credit-result').textContent = '';
}
creditForm.addEventListener('submit', event => {
  event.preventDefault();
  const { down, months, rate } = Object.fromEntries(new FormData(creditForm));
  const principal = purchaseVehicle.price - Number(down);
  const total = principal * (1 + Number(rate) / 100 * Number(months) / 12);
  byId('credit-result').textContent = displayPrice({ price: Math.round(total / Number(months)) }) + ' per bulan';
});
creditForm.addEventListener('input', () => { byId('credit-result').textContent = ''; });

purchaseForm.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = purchaseForm.querySelector('[type=submit]');
  const cancel = purchaseForm.querySelector('[data-close]');
  if (submit.disabled) return;
  submit.disabled = cancel.disabled = true;
  showError(purchaseForm);
  try {
    const fields = Object.fromEntries(new FormData(purchaseForm));
    await request('', 'POST', { ...fields, listingId: purchaseVehicle.id }, appointmentMode ? appointmentApi : purchaseApi);
    navigateWithLoading(flowUrl('riwayat') + '&status=terkirim');
  } catch (error) {
    showError(purchaseForm, error.message);
  } finally {
    submit.disabled = cancel.disabled = false;
  }
});

async function loadPurchases(message = '') {
  const status = byId('purchase-status');
  const list = byId('purchase-list');
  status.textContent = 'Memuat pengajuan…';
  list.replaceChildren();
  try {
    const [purchases, appointments] = await Promise.all([purchaseApi, appointmentApi].map(api => request('', 'GET', undefined, api)));
    const rows = [...appointments, ...purchases];
    status.textContent = message || (rows.length ? '' : 'Belum ada pengajuan pembelian atau janji temu.');
    const labels = { pending: 'Menunggu penjual', accepted: 'Diterima penjual', declined: 'Ditolak penjual' };
    const purposes = { view: 'Lihat kendaraan', 'test-drive': 'Test drive', inspection: 'Pengecekan kendaraan' };
    for (const row of rows) {
      const entry = document.createElement('article');
      const title = document.createElement('h3');
      title.textContent = row.vehicle;
      const summary = document.createElement('p');
      const description = row.purpose
        ? [purposes[row.purpose], row.scheduled_at.replace('T', ' ') + ' WIB']
        : [displayPrice(row), row.payment === 'cash' ? 'Cash' : 'Kredit'];
      summary.textContent = [...description, labels[row.status]].join(' · ');
      entry.append(title, summary);
      if (row.contact_name && row.contact_phone) {
        const contact = document.createElement('dl');
        contact.className = 'purchase-contact-summary';
        for (const [label, value] of [['Nama customer', row.contact_name], ['WhatsApp atau HP', row.contact_phone]]) {
          const term = document.createElement('dt');
          const detail = document.createElement('dd');
          term.textContent = label;
          detail.textContent = value;
          contact.append(term, detail);
        }
        entry.append(contact);
      }
      if (row.note) {
        const note = document.createElement('p');
        note.className = 'description';
        note.textContent = row.note;
        entry.append(note);
      }
      if (sellerMode && row.status === 'pending') {
        const actions = document.createElement('div');
        actions.className = 'actions';
        for (const [label, value] of [['Terima', 'accepted'], ['Tolak', 'declined']]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = label;
          button.addEventListener('click', async () => {
            for (const control of actions.children) control.disabled = true;
            try {
              await request('/' + row.id, 'PATCH', { status: value }, row.purpose ? appointmentApi : purchaseApi);
              await loadPurchases('Status pengajuan diperbarui.');
            } catch (error) {
              status.textContent = error.message;
              for (const control of actions.children) control.disabled = false;
            }
          });
          actions.append(button);
        }
        entry.append(actions);
      }
      list.append(entry);
    }
  } catch (error) {
    status.textContent = error.message;
  }
}

byId('purchase-history').addEventListener('click', () => {
  navigateWithLoading(flowUrl('riwayat'));
});

async function save(event, container, operation, status) {
  event.preventDefault();
  const submit = event.submitter ?? container.querySelector('[type=submit]');
  const cancel = container.querySelector('[data-close]');
  if (submit.disabled) return;
  submit.disabled = true;
  cancel.disabled = true;
  showError(container);
  try {
    await operation();
    navigateWithLoading('/?mode=penjual&status=' + status + '#results-title');
  } catch (error) {
    showError(container, error instanceof TypeError ? 'Koneksi gagal. Coba lagi.' : error.message);
  } finally {
    submit.disabled = false;
    cancel.disabled = false;
  }
}

function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result));
    reader.addEventListener('error', () => reject(new Error('Foto gagal dibaca.')));
    reader.readAsDataURL(file);
  });
}

function isValidPhoto(file) {
  return ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) &&
    file.size > 0 && file.size <= 3 * 1024 * 1024;
}

function validatePhotos() {
  const files = photoInputs.map(({ input }) => input.files[0]);
  const invalid = files.findIndex(file => file && !isValidPhoto(file));
  const count = files.filter((file, index) => file || savedPhotoSlots.includes(index + 1)).length;
  const message = invalid >= 0
    ? 'Foto ' + (invalid + 1) + ' harus JPG, PNG, atau WebP dan maksimal 3 MB.'
    : count < minPhotos ? 'Minimal 3 foto. Saat ini baru ' + count + ' foto.' : '';
  const notice = byId('photo-notice');
  notice.textContent = message;
  notice.hidden = !message;
  return message ? null : files;
}

function renderPhotoPreviews() {
  for (const url of photoPreviewUrls.splice(0)) URL.revokeObjectURL(url);
  const previews = byId('photo-previews');
  const figures = [];
  let cover;
  for (const [index, { input }] of photoInputs.entries()) {
    const slot = index + 1;
    const file = input.files[0];
    let source;
    if (file && isValidPhoto(file)) {
      source = URL.createObjectURL(file);
      photoPreviewUrls.push(source);
    } else if (savedPhotoSlots.includes(slot)) {
      source = '/api/listings/' + activeId + '/photo/' + slot;
    }
    if (!source) continue;
    cover ??= source;
    const figure = document.createElement('figure');
    const image = new Image(160, 100);
    image.src = source;
    image.alt = '';
    const caption = document.createElement('figcaption');
    caption.textContent = 'Foto ' + slot;
    figure.append(image, caption);
    figures.push(figure);
  }
  previews.replaceChildren(...figures);
  previews.hidden = !figures.length;
  const previewCover = byId('preview-photo');
  previewCover.hidden = !cover;
  if (cover) previewCover.src = cover;
  else previewCover.removeAttribute('src');
}

byId('photo-inputs').addEventListener('change', () => {
  validatePhotos();
  renderPhotoPreviews();
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const files = validatePhotos();
  if (!files) {
    byId('photo-notice').scrollIntoView({ block: 'nearest' });
    return;
  }
  const body = listingFormValues();
  body.price = Number(body.price);
  body.year = Number(body.year);
  const editing = activeId !== null;
  save(event, publishing ? form : editor, async () => {
    body.photos = await Promise.all(files.map(file => file ? readPhoto(file) : null));
    return request(editing ? '/' + activeId : '', editing ? 'PUT' : 'POST', body);
  },
    editing ? 'diperbarui' : 'ditambahkan');
});

deleteForm.addEventListener('submit', event =>
  save(event, removal, () => request('/' + activeId, 'DELETE'), 'dihapus')
);

for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => {
    navigateWithLoading(publishing ? dashboardUrl : byId('flow-back').href);
  });
}
for (const id of ['category', 'condition', 'filter-year']) {
  byId(id).addEventListener('change', () => render());
}
for (const button of categoryShortcuts) {
  button.addEventListener('click', () => {
    byId('category').value = button.dataset.category;
    render();
    byId('results-title').focus({ preventScroll: true });
    byId('results-title').scrollIntoView({ block: 'start' });
  });
}
activeSearch.addEventListener('input', () => render());
const brandTiles = document.querySelector('.brand-tiles');
if (!sellerMode) {
  for (const brand of carBrands) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.brand = brand;
    const mark = document.createElement('span');
    mark.setAttribute('aria-hidden', 'true');
    const words = brand.split(/[\s-]+/);
    mark.textContent = words.length > 1
      ? words.map(word => word[0]).join('').toUpperCase()
      : brand.slice(0, 3).toUpperCase();
    const slug = brand.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
    const extension = { baw: 'svg', solarky: 'jpg' }[slug] ?? 'png';
    const logo = new Image(180, 96);
    logo.alt = '';
    logo.loading = 'lazy';
    logo.addEventListener('error', () => logo.remove(), { once: true });
    logo.src = '/brand-logos/' + slug + '.' + extension;
    button.append(logo, mark, document.createTextNode(brand));
    brandTiles.append(button);
  }
}
const brandButtons = [...brandTiles.querySelectorAll('button')];
let brandIndex = 0;

function moveBrands(direction = 0) {
  const total = brandButtons.length;
  brandIndex = (brandIndex + direction + total) % total;
  for (const [index, button] of brandButtons.entries()) {
    const distance = (index - brandIndex + total) % total;
    const offset = distance > total / 2 ? distance - total : distance;
    const visible = Math.abs(offset) <= 5;
    button.style.setProperty('--brand-side', Math.sign(offset));
    button.dataset.depth = Math.min(Math.abs(offset), 6);
    button.inert = !visible;
    const name = button.dataset.brand || 'Lihat semua';
    button.setAttribute('aria-label', 'Lihat iklan: ' + name);
  }
  const name = brandButtons[brandIndex].dataset.brand || 'Lihat semua';
  byId('brand-position').textContent = (brandIndex + 1) + ' / ' + total;
  byId('brand-position').setAttribute('aria-label', name + ', posisi ' + (brandIndex + 1) + ' dari ' + total);
}

byId('brand-prev').addEventListener('click', () => moveBrands(-1));
byId('brand-next').addEventListener('click', () => moveBrands(1));
brandTiles.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  brandTiles.focus({ preventScroll: true });
  moveBrands(event.key === 'ArrowLeft' ? -1 : 1);
});
moveBrands();
let brandResultsTimer;
for (const [index, button] of brandButtons.entries()) {
  button.addEventListener('click', () => {
    clearTimeout(brandResultsTimer);
    const moving = index !== brandIndex;
    if (moving) {
      moveBrands(index - brandIndex);
      button.focus({ preventScroll: true });
    }
    activeSearch.value = button.dataset.brand;
    byId('category').value = 'Mobil';
    byId('condition').value = '';
    yearFilter.value = '';
    render();
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    brandResultsTimer = setTimeout(() => {
      const results = byId('results-title');
      results.focus({ preventScroll: true });
      results.scrollIntoView({ block: 'start', behavior: reducedMotion ? 'instant' : 'smooth' });
    }, moving && !reducedMotion ? 420 : 0);
  });
}
byId('catalog-search').addEventListener('submit', event => {
  event.preventDefault();
  const results = byId('results-title');
  results.focus({ preventScroll: true });
  results.scrollIntoView({
    block: 'center',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
});
byId('reset').addEventListener('click', () => {
  for (const field of [activeSearch, byId('category'), byId('condition'), yearFilter]) field.value = '';
  render();
  byId(sellerMode ? 'query' : 'category').focus();
});
byId('retry').addEventListener('click', () => load());
for (const button of document.querySelectorAll('[data-stock]')) {
  button.addEventListener('click', () => {
    byId('query').value = '';
    byId('category').value = '';
    byId('condition').value = button.dataset.stock;
    render();
    byId('results-title').scrollIntoView({ block: 'start' });
    byId('results-title').focus({ preventScroll: true });
  });
}
for (const link of document.querySelectorAll('#seller-nav a[href^="#"]')) {
  link.addEventListener('click', () => {
    document.querySelector('#seller-nav [aria-current]').removeAttribute('aria-current');
    link.setAttribute('aria-current', 'location');
  });
}
for (const id of ['add', 'empty-add']) {
  byId(id).addEventListener('click', () => navigateWithLoading('/?mode=penjual&page=pasang-iklan'));
}

function showLogin(account) {
  byId('flow-page').hidden = true;
  byId('workspace').hidden = true;
  byId('publish-page').hidden = true;
  const blocked = Boolean(account);
  byId('seller-actions').hidden = !blocked;
  byId('catalog-search').hidden = true;
  byId('purchase-history').hidden = true;
  byId('add').hidden = true;
  byId('login-page').hidden = false;
  byId('role-block').hidden = !blocked;
  loginForm.hidden = blocked;
  document.title = (registering ? 'Daftar ' : 'Masuk ') + (sellerMode ? 'Penjual' : 'Customer') + ' | Garasi Kota';
  if (blocked) {
    byId('role-block-message').textContent = sellerMode
      ? 'Lo sedang masuk sebagai customer. Klik Keluar sebelum masuk sebagai penjual.'
      : 'Lo sedang masuk sebagai penjual. Klik Keluar sebelum masuk dengan akun customer.';
    byId('role-home').href = sellerMode ? '/' : '/?mode=penjual';
    byId('role-home').textContent = sellerMode ? 'Kembali ke katalog' : 'Kembali ke dashboard';
  }
}

const loginForm = byId('login-form');
if (!sellerMode) {
  byId('login-title').textContent = 'Masuk sebagai customer';
  byId('login-copy').textContent = 'Masuk untuk melihat foto, harga, dan detail kendaraan.';
  byId('register-button').textContent = 'Buat akun customer';
  byId('register-button').href = '/?page=daftar';
}
if (registering) {
  byId('login-title').textContent = sellerMode ? 'Daftar akun penjual' : 'Daftar akun customer';
  byId('login-copy').textContent = 'Gunakan email dan kata sandi minimal 8 karakter.';
  byId('login-identifier').textContent = 'Email';
  loginForm.elements.email.type = 'email';
  loginForm.elements.password.minLength = 8;
  loginForm.elements.password.autocomplete = 'new-password';
  loginForm.querySelector('[type=submit]').textContent = 'Daftar';
  byId('register-button').textContent = 'Kembali ke login';
  byId('register-button').href = sellerMode ? '/?mode=penjual' : '/';
}
loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  const action = registering ? 'register' : 'login';
  const buttons = loginForm.querySelectorAll('button');
  for (const button of buttons) button.disabled = true;
  showError(loginForm);
  try {
    const credentials = Object.fromEntries(new FormData(loginForm));
    await request('/' + action, 'POST', { ...credentials, role: pageRole }, '/api/auth');
    navigateWithLoading(registering ? homeUrl : location.href, 1000);
  } catch (error) {
    showError(loginForm, error.message);
    for (const button of buttons) button.disabled = false;
  }
});

byId('logout').addEventListener('click', async () => {
  try {
    await request('/logout', 'POST', {}, '/api/auth');
    navigateWithLoading(sellerMode ? '/?mode=penjual' : '/');
  } catch {
    byId('auth-error').textContent = 'Gagal keluar. Coba lagi.';
  }
});

function showPublishPage() {
  document.body.classList.add('publishing');
  document.title = 'Pasang Iklan | Garasi Kota';
  byId('workspace').hidden = true;
  byId('add').hidden = true;
  byId('publish-page').hidden = false;
  byId('editor-title').hidden = true;
  byId('publish-form').append(form);

  const updatePreview = () => {
    const record = listingFormValues();
    const name = nameOf(record).trim();
    byId('preview-name').textContent = name || 'Merek dan model kendaraan';
    byId('preview-spec').textContent = specs(record);
    const price = Number(record.price);
    byId('preview-price').textContent = Number.isSafeInteger(price) && price > 0
      ? displayPrice({ price })
      : 'Harga belum diisi';
    byId('preview-description').textContent = record.description.trim();
    byId('preview-description').hidden = !record.description.trim();
  };
  form.addEventListener('input', updatePreview);
  syncBrandFields();
  updatePreview();
}

async function showRequestedPage() {
  if (page === 'riwayat') {
    showFlow(purchaseHistory, 'Pembelian & janji temu');
    await loadPurchases(params.get('status') === 'terkirim' ? 'Pengajuan berhasil dikirim.' : '');
    return;
  }
  if (page === 'panduan' && !sellerMode) {
    showFlow(document.querySelector('.customer-info'), 'Panduan pembeli');
    return;
  }
  try {
    if (!listingPages.has(page)) throw new Error('Halaman tidak ditemukan.');
    const sellerOnly = page === 'edit-iklan' || page === 'hapus-iklan';
    if (page !== 'detail' && sellerMode !== sellerOnly) throw new Error('Halaman ini tidak tersedia untuk akun lo.');
    const id = Number(params.get('id'));
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Iklan tidak ditemukan.');
    const record = sellerMode
      ? (await request('?mine=1')).find(listing => listing.id === id)
      : await request('/' + id);
    if (!record) throw new Error('Iklan tidak ditemukan.');
    const candidate = Number(params.get('foto'));
    const slot = photoSlots(record).includes(candidate) ? candidate : undefined;
    const back = flowUrl('detail', id, slot);
    if (page === 'detail') {
      populateRecord('detail', record, slot);
      showFlow(detail, 'Detail kendaraan');
    } else if (sellerOnly) {
      const editing = page === 'edit-iklan';
      populateRecord(editing ? 'edit' : 'delete', record);
      showFlow(editing ? editor : removal, editing ? 'Edit iklan' : 'Konfirmasi hapus iklan');
    } else if (page === 'simulasi-cicilan') {
      if (record.sold || record.payment !== 'cash-credit') throw new Error('Simulasi kredit tidak tersedia untuk iklan ini.');
      purchaseVehicle = record;
      creditForm.elements.down.max = record.price;
      byId('credit-price').textContent = 'Harga kendaraan: ' + displayPrice(record);
      showFlow(byId('credit-dialog'), 'Simulasi cicilan', back);
    } else {
      if (!record.can_purchase) throw new Error('Pengajuan tidak tersedia untuk iklan ini.');
      purchaseVehicle = record;
      const booking = page === 'janji-temu';
      openPurchaseForm(booking);
      showFlow(purchaseDialog, booking ? 'Ajukan janji temu' : 'Ajukan pembelian', back);
    }
  } catch (error) {
    if (!byId('login-page').hidden) return;
    showFlow(null, 'Halaman tidak tersedia');
    byId('flow-error').textContent = error.message;
    byId('flow-error').hidden = false;
  }
}

async function start() {
  byId('workspace').hidden = true;
  let account;
  try {
    ({ account } = await request('/session', 'GET', undefined, '/api/auth'));
  } catch {
    showLogin();
    showError(loginForm, 'Server tidak dapat dihubungi. Coba muat ulang halaman.');
    return;
  }
  byId('seller-link').hidden = sellerMode || Boolean(account);
  byId('footer-catalog').hidden = account?.role === 'seller';
  byId('footer-guide').hidden = account?.role !== 'customer';
  byId('footer-seller').hidden = account?.role === 'customer';
  byId('footer-publish').hidden = account?.role === 'customer';
  for (const link of document.querySelectorAll('.wordmark')) {
    link.href = account?.role === 'seller' ? '/?mode=penjual' : '/';
    link.setAttribute('aria-label', account?.role === 'seller'
      ? 'Garasi Kota, dashboard penjual' : 'Garasi Kota, katalog kendaraan');
  }
  if (!account || account.role !== pageRole) return showLogin(account);
  byId('login-page').hidden = true;
  byId('seller-actions').hidden = false;
  byId('catalog-search').hidden = sellerMode || Boolean(page && page !== 'masuk' && !registering);
  byId('purchase-history').hidden = false;
  byId('add').hidden = !sellerMode || publishing;
  if (publishing) return showPublishPage();
  if (page && page !== 'masuk' && !registering) return showRequestedPage();
  byId('workspace').hidden = false;
  const listingMessages = { ditambahkan: 'Iklan ditambahkan.', diperbarui: 'Iklan diperbarui.', dihapus: 'Iklan dihapus.' };
  await load(sellerMode ? listingMessages[params.get('status')] || '' : '');
}

window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});
start().finally(endSiteLoading);
