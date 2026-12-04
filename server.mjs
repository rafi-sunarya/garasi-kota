import { createServer } from 'node:http';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { constants, copyFileSync, existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const localDatabase = fileURLToPath(new URL('vehicles.sqlite', import.meta.url));
const demoDatabase = new URL('vehicles.demo.sqlite', import.meta.url);
if (process.env.VEHICLE_DB === undefined && !existsSync(localDatabase) && existsSync(demoDatabase)) {
  try {
    copyFileSync(demoDatabase, localDatabase, constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}
const db = new DatabaseSync(process.env.VEHICLE_DB ?? localDatabase);
db.exec(`
  CREATE TABLE IF NOT EXISTS listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL CHECK(category IN ('Mobil', 'Motor')),
    condition TEXT NOT NULL CHECK(condition IN ('Baru', 'Bekas')),
    brand TEXT NOT NULL,
    model TEXT NOT NULL,
    price INTEGER NOT NULL CHECK(price > 0),
    city TEXT NOT NULL,
    description TEXT NOT NULL
  ) STRICT
`);
db.exec(`
  CREATE TABLE IF NOT EXISTS sellers (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    salt TEXT NOT NULL,
    password_hash BLOB NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    salt TEXT NOT NULL,
    password_hash BLOB NOT NULL
  ) STRICT
`);
const columns = db.prepare('PRAGMA table_info(listings)').all();
for (const [name, type] of Object.entries({
  owner_id: 'INTEGER REFERENCES sellers(id)', year: 'INTEGER',
  payment: 'TEXT', photo: 'BLOB', photo_type: 'TEXT', sold: 'INTEGER NOT NULL DEFAULT 0 CHECK(sold IN (0, 1))',
})) {
  if (!columns.some(column => column.name === name)) {
    db.exec(`ALTER TABLE listings ADD COLUMN ${name} ${type}`);
  }
}
const sessions = new Map();
for (const [table, username, password] of [
  ['sellers', 'admin', 'admin'],
  ['customers', 'rafi', 'rafi123'],
]) {
  if (!db.prepare(`SELECT id FROM ${table} WHERE email = ?`).get(username)) {
    const salt = randomBytes(16).toString('hex');
    db.prepare(`INSERT OR IGNORE INTO ${table} (email, salt, password_hash) VALUES (?, ?, ?)`).run(
      username, salt, scryptSync(password, salt, 64)
    );
  }
}
const sessionDuration = 8 * 60 * 60 * 1000;
const photoLimit = 3 * 1024 * 1024;
const maxPhotos = 5;
const minPhotos = 3;
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS listing_photos (
    listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 5),
    photo BLOB NOT NULL,
    photo_type TEXT NOT NULL,
    PRIMARY KEY (listing_id, slot)
  ) STRICT;
  BEGIN IMMEDIATE;
  INSERT OR IGNORE INTO listing_photos (listing_id, slot, photo, photo_type)
    SELECT id, 1, photo, photo_type FROM listings WHERE photo IS NOT NULL AND photo_type IS NOT NULL;
  UPDATE listings SET photo = NULL, photo_type = NULL WHERE photo IS NOT NULL AND photo_type IS NOT NULL;
  COMMIT;
`);
const publicColumns = `id, category, condition, brand, model, price, city, description, year, payment,
  sold, owner_id IS NOT NULL AND sold = 0 AS can_purchase,
  EXISTS(SELECT 1 FROM listing_photos WHERE listing_id = listings.id) AS has_photo,
  (SELECT sum(1 << (slot - 1)) FROM listing_photos WHERE listing_id = listings.id) AS photo_slots`;

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/catalog.js', ['catalog.js', 'text/javascript']],
]);
db.exec(`
  CREATE TABLE IF NOT EXISTS purchase_requests (
    id INTEGER PRIMARY KEY,
    listing_id INTEGER NOT NULL,
    seller_id INTEGER NOT NULL REFERENCES sellers(id),
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    vehicle TEXT NOT NULL,
    price INTEGER NOT NULL,
    payment TEXT NOT NULL CHECK(payment IN ('cash', 'credit')),
    note TEXT NOT NULL,
    contact_name TEXT,
    contact_phone TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'declined'))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS purchase_request_open
    ON purchase_requests(customer_id, listing_id) WHERE status IN ('pending', 'accepted');
  CREATE TABLE IF NOT EXISTS vehicle_appointments (
    id INTEGER PRIMARY KEY,
    listing_id INTEGER NOT NULL,
    seller_id INTEGER NOT NULL REFERENCES sellers(id),
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    vehicle TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK(purpose IN ('view', 'test-drive', 'inspection')),
    scheduled_at TEXT NOT NULL,
    note TEXT NOT NULL,
    contact_name TEXT,
    contact_phone TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'declined'))
  ) STRICT;
`);
for (const table of ['purchase_requests', 'vehicle_appointments']) {
  const fields = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name));
  for (const field of ['contact_name', 'contact_phone']) {
    if (!fields.has(field)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${field} TEXT`);
  }
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readJson(req, limit = 16384) {
  if (req.headers['content-type'] !== 'application/json') return;
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes <= limit) chunks.push(chunk);
  }
  if (bytes > limit) return;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return;
  }
}

function sessionToken(req) {
  return /(?:^|;\s*)garasi_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
}

function currentAccount(req) {
  const token = sessionToken(req);
  const session = sessions.get(token);
  if (session && session.expires > Date.now()) return session.account;
  sessions.delete(token);
}

async function auth(req, res, action) {
  if (action === 'session' && req.method === 'GET') return json(res, 200, { account: currentAccount(req) ?? null });
  if (req.method !== 'POST') return json(res, 405, { error: 'Metode tidak didukung.' });
  if (action === 'logout') {
    sessions.delete(sessionToken(req));
    res.setHeader('Set-Cookie', 'garasi_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
    return json(res, 200, {});
  }
  const input = await readJson(req);
  const role = input?.role ?? 'seller';
  if (role !== 'seller' && role !== 'customer') return json(res, 400, { error: 'Jenis akun tidak valid.' });
  const current = currentAccount(req);
  if (current && current.role !== role) {
    return json(res, 403, { error: 'Keluar dari akun saat ini sebelum berganti peran.' });
  }
  const table = role === 'seller' ? 'sellers' : 'customers';
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = input?.password;
  const demoLogin = action === 'login' && email === (role === 'seller' ? 'admin' : 'rafi');
  if (email.length > 254 || (!demoLogin && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
      typeof password !== 'string' || password.length < (demoLogin ? 1 : 8) || password.length > 128) {
    return json(res, 400, { error: action === 'register'
      ? 'Isi email yang valid dan kata sandi 8–128 karakter.'
      : 'Periksa username atau email dan kata sandi.' });
  }
  let account = db.prepare(`SELECT * FROM ${table} WHERE email = ?`).get(email);
  if (action === 'register') {
    if (account) return json(res, 409, { error: 'Email sudah terdaftar. Silakan masuk.' });
    const salt = randomBytes(16).toString('hex');
    const result = db.prepare(`INSERT INTO ${table} (email, salt, password_hash) VALUES (?, ?, ?)`).run(email, salt, scryptSync(password, salt, 64));
    account = { id: result.lastInsertRowid, email };
  } else {
    const hash = scryptSync(password, account?.salt ?? 'garasi-invalid-account', 64);
    if (!account || !timingSafeEqual(hash, account.password_hash)) {
      return json(res, 401, { error: 'Email atau kata sandi salah.' });
    }
  }
  sessions.delete(sessionToken(req));
  for (const [token, session] of sessions) {
    if (session.expires <= Date.now()) sessions.delete(token);
  }
  const token = randomBytes(32).toString('hex');
  const profile = { id: account.id, email: account.email, role };
  sessions.set(token, { account: profile, expires: Date.now() + sessionDuration });
  res.setHeader('Set-Cookie', `garasi_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${sessionDuration / 1000}`);
  return json(res, action === 'register' ? 201 : 200, { account: profile });
}

function listingFields(input, existing) {
  if (!input || !['Mobil', 'Motor'].includes(input.category) || !['Baru', 'Bekas'].includes(input.condition)) return;
  const { category, condition, price } = input;
  if (!Number.isSafeInteger(price) || price <= 0) return;
  const fields = ['brand', 'model', 'city', 'description'].map(key =>
    typeof input[key] === 'string' ? input[key].trim() : ''
  );
  const [brand, model, city, description] = fields;
  if (!brand || !model || !city || fields.slice(0, 3).some(value => value.length > 80) || description.length > 1500) return;
  const year = input.year ?? existing?.year ?? null;
  const payment = input.payment ?? existing?.payment ?? null;
  if (year === null ? !existing : (!Number.isInteger(year) || year < 1886 || year > new Date().getFullYear() + 1)) return;
  if (payment === null ? !existing : !['cash', 'cash-credit'].includes(payment)) return;
  return [category, condition, brand, model, price, city, description, year, payment];
}

function uploadedPhotos(input) {
  const photos = input.photos ?? [];
  if (!Array.isArray(photos) || photos.length > maxPhotos) return;
  const uploads = [];
  for (const [index, value] of photos.entries()) {
    if (value === null) continue;
    const match = typeof value === 'string' && /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match) return;
    const photoType = match[1];
    const photo = Buffer.from(match[2], 'base64');
    const signature = photo.subarray(0, 12);
    const valid = {
      'image/jpeg': signature.subarray(0, 3).equals(Buffer.from([255, 216, 255])),
      'image/png': signature.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
      'image/webp': signature.toString('ascii', 0, 4) === 'RIFF' && signature.toString('ascii', 8, 12) === 'WEBP',
    };
    if (photo.length > photoLimit || !valid[photoType]) return;
    uploads.push([index + 1, photo, photoType]);
  }
  return uploads;
}

function contactFields(input) {
  const name = typeof input?.contactName === 'string' ? input.contactName.trim() : '';
  const phone = typeof input?.contactPhone === 'string' ? input.contactPhone.trim().replace(/[\s().-]/g, '') : '';
  if (name.length < 2 || name.length > 80 || /[\x00-\x1f\x7f]/.test(name) || !/^\+?\d{8,15}$/.test(phone)) return null;
  return [name, phone];
}

async function purchases(req, res, account, id) {
  if (!account) return json(res, 401, { error: 'Masuk untuk mengakses pengajuan.' });
  if (req.method === 'GET' && id === null) {
    const ownerColumn = account.role === 'seller' ? 'seller_id' : 'customer_id';
    return json(res, 200, db.prepare(`SELECT id, vehicle, price, payment, note, status, contact_name, contact_phone
      FROM purchase_requests WHERE ${ownerColumn} = ? ORDER BY id DESC`).all(account.id));
  }
  if (req.method === 'POST' && id === null && account.role === 'customer') {
    const input = await readJson(req);
    const contact = contactFields(input);
    if (!contact) return json(res, 400, { error: 'Isi nama lengkap dan nomor WhatsApp/HP yang valid.' });
    const note = typeof input?.note === 'string' ? input.note.trim() : '';
    if (!Number.isSafeInteger(input?.listingId) || !['cash', 'credit'].includes(input?.payment) || note.length > 500) {
      return json(res, 400, { error: 'Periksa kendaraan, metode pembayaran, dan pesan.' });
    }
    const listing = db.prepare('SELECT owner_id, brand, model, price, payment, sold FROM listings WHERE id = ?').get(input.listingId);
    if (!listing?.owner_id) return json(res, 404, { error: 'Pengajuan belum tersedia untuk kendaraan ini.' });
    if (listing.sold) return json(res, 409, { error: 'Kendaraan sudah terjual.' });
    if (input.payment === 'credit' && listing.payment !== 'cash-credit') {
      return json(res, 400, { error: 'Kendaraan ini hanya menerima pembayaran cash.' });
    }
    const result = db.prepare(`INSERT INTO purchase_requests
      (listing_id, seller_id, customer_id, vehicle, price, payment, note, contact_name, contact_phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(customer_id, listing_id) WHERE status IN ('pending', 'accepted') DO NOTHING`)
      .run(input.listingId, listing.owner_id, account.id, listing.brand + ' ' + listing.model, listing.price, input.payment, note, ...contact);
    if (!result.changes) return json(res, 409, { error: 'Lo sudah punya pengajuan aktif untuk kendaraan ini.' });
    return json(res, 201, { id: result.lastInsertRowid });
  }
  if (req.method === 'PATCH' && id !== null && account.role === 'seller') {
    const input = await readJson(req);
    if (!['accepted', 'declined'].includes(input?.status)) return json(res, 400, { error: 'Status pengajuan tidak valid.' });
    const result = db.prepare("UPDATE purchase_requests SET status = ? WHERE id = ? AND seller_id = ? AND status = 'pending'")
      .run(input.status, id, account.id);
    return result.changes ? json(res, 200, {}) : json(res, 404, { error: 'Pengajuan sudah diproses atau tidak ditemukan.' });
  }
  return json(res, 403, { error: 'Akun ini tidak bisa melakukan tindakan tersebut.' });
}

async function appointments(req, res, account, id) {
  if (!account) return json(res, 401, { error: 'Masuk untuk mengakses janji temu.' });
  if (req.method === 'GET' && id === null) {
    const column = account.role === 'seller' ? 'seller_id' : 'customer_id';
    return json(res, 200, db.prepare(`SELECT id, vehicle, purpose, scheduled_at, note, status, contact_name, contact_phone
      FROM vehicle_appointments WHERE ${column} = ? ORDER BY id DESC`).all(account.id));
  }
  if (req.method === 'POST' && id === null && account.role === 'customer') {
    const input = await readJson(req);
    const contact = contactFields(input);
    if (!contact) return json(res, 400, { error: 'Isi nama lengkap dan nomor WhatsApp/HP yang valid.' });
    const time = typeof input?.scheduledAt === 'string' ? input.scheduledAt : '';
    const instant = Date.parse(time + '+07:00');
    const note = typeof input?.note === 'string' ? input.note.trim() : '';
    if (!Number.isSafeInteger(input?.listingId) || !['view', 'test-drive', 'inspection'].includes(input?.purpose) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time) || !Number.isFinite(instant) || instant <= Date.now() ||
        new Date(instant + 7 * 3600000).toISOString().slice(0, 16) !== time || note.length > 500) {
      return json(res, 400, { error: 'Pilih tujuan dan jadwal yang masih akan datang (WIB).' });
    }
    const listing = db.prepare('SELECT owner_id, brand, model, sold FROM listings WHERE id = ?').get(input.listingId);
    if (!listing?.owner_id || listing.sold) return json(res, 409, { error: 'Janji temu belum tersedia untuk kendaraan ini.' });
    const duplicate = db.prepare("SELECT 1 FROM vehicle_appointments WHERE listing_id = ? AND customer_id = ? AND scheduled_at = ? AND status != 'declined'")
      .get(input.listingId, account.id, time);
    if (duplicate) return json(res, 409, { error: 'Lo sudah mengajukan jadwal ini.' });
    const result = db.prepare(`INSERT INTO vehicle_appointments
      (listing_id, seller_id, customer_id, vehicle, purpose, scheduled_at, note, contact_name, contact_phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(input.listingId, listing.owner_id, account.id, listing.brand + ' ' + listing.model, input.purpose, time, note, ...contact);
    return json(res, 201, { id: result.lastInsertRowid });
  }
  if (req.method === 'PATCH' && id !== null && account.role === 'seller') {
    const input = await readJson(req);
    if (!['accepted', 'declined'].includes(input?.status)) return json(res, 400, { error: 'Status janji temu tidak valid.' });
    const result = db.prepare("UPDATE vehicle_appointments SET status = ? WHERE id = ? AND seller_id = ? AND status = 'pending'")
      .run(input.status, id, account.id);
    return result.changes ? json(res, 200, {}) : json(res, 404, { error: 'Janji temu sudah diproses atau tidak ditemukan.' });
  }
  return json(res, 403, { error: 'Akun ini tidak bisa melakukan tindakan tersebut.' });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    const logo = /^\/brand-logos\/([a-z0-9]+)\.(png|jpg|svg)$/.exec(path);
    if (logo && req.method === 'GET') {
      const types = { png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml' };
      let file;
      try {
        file = readFileSync(new URL('.' + path, import.meta.url));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return json(res, 404, { error: 'Logo tidak ditemukan.' });
      }
      res.writeHead(200, {
        'Content-Type': types[logo[2]],
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      });
      return res.end(file);
    }
    const asset = assets.get(path);
    if (asset && req.method === 'GET') {
      const [file, type] = asset;
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      return res.end(readFileSync(new URL(file, import.meta.url)));
    }

    const authMatch = /^\/api\/auth\/(session|register|login|logout)$/.exec(path);
    if (authMatch) return await auth(req, res, authMatch[1]);
    const account = currentAccount(req);
    const purchaseMatch = /^\/api\/(purchases|appointments)(?:\/(\d+))?$/.exec(path);
    if (purchaseMatch) {
      const purchaseId = purchaseMatch[2] ? Number(purchaseMatch[2]) : null;
      if (purchaseId !== null && !Number.isSafeInteger(purchaseId)) return json(res, 404, { error: 'Pengajuan tidak ditemukan.' });
      const handle = purchaseMatch[1] === 'purchases' ? purchases : appointments;
      return await handle(req, res, account, purchaseId);
    }
    const photoMatch = /^\/api\/listings\/(\d+)\/photo(?:\/([1-5]))?$/.exec(path);
    if (photoMatch && req.method === 'GET') {
      if (!account) return json(res, 401, { error: 'Masuk untuk melihat foto kendaraan.' });
      if (account.role === 'seller' && !db.prepare('SELECT 1 FROM listings WHERE id = ? AND owner_id = ?').get(Number(photoMatch[1]), account.id)) {
        return json(res, 404, { error: 'Foto tidak ditemukan.' });
      }
      const slot = photoMatch[2] ? Number(photoMatch[2]) : null;
      const row = db.prepare('SELECT photo, photo_type FROM listing_photos WHERE listing_id = ? AND (? IS NULL OR slot = ?) ORDER BY slot LIMIT 1')
        .get(Number(photoMatch[1]), slot, slot);
      if (!row?.photo) return json(res, 404, { error: 'Foto tidak ditemukan.' });
      res.writeHead(200, { 'Content-Type': row.photo_type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
      return res.end(row.photo);
    }

    const match = /^\/api\/listings(?:\/(\d+))?$/.exec(path);
    if (!match) return json(res, 404, { error: 'Halaman tidak ditemukan.' });
    const id = match[1] === undefined ? null : Number(match[1]);
    if (id !== null && !Number.isSafeInteger(id)) return json(res, 404, { error: 'Iklan tidak ditemukan.' });

    if (req.method === 'GET') {
      if (!account) return json(res, 401, { error: 'Masuk untuk melihat iklan kendaraan.' });
      if (id === null && url.searchParams.get('mine') === '1') {
        if (account.role !== 'seller') return json(res, 403, { error: 'Khusus akun penjual.' });
        return json(res, 200, db.prepare(`SELECT ${publicColumns} FROM listings WHERE owner_id = ? ORDER BY id DESC`).all(account.id));
      }
      if (account.role !== 'customer') return json(res, 403, { error: 'Katalog khusus akun customer.' });
      if (id === null) return json(res, 200, db.prepare(`SELECT ${publicColumns} FROM listings ORDER BY id DESC`).all());
      const listing = db.prepare(`SELECT ${publicColumns} FROM listings WHERE id = ?`).get(id);
      return listing ? json(res, 200, listing) : json(res, 404, { error: 'Iklan tidak ditemukan.' });
    }

    if (!account) return json(res, 401, { error: 'Masuk sebagai penjual terlebih dahulu.' });
    if (account.role !== 'seller') return json(res, 403, { error: 'Khusus akun penjual.' });
    const seller = account;
    if (req.method === 'PATCH' && id !== null) {
      const input = await readJson(req);
      if (typeof input?.sold !== 'boolean') return json(res, 400, { error: 'Status kendaraan tidak valid.' });
      const result = db.prepare('UPDATE listings SET sold = ? WHERE id = ? AND owner_id = ?').run(Number(input.sold), id, seller.id);
      return result.changes ? json(res, 200, { id, sold: input.sold }) : json(res, 404, { error: 'Iklan tidak ditemukan.' });
    }
    if (req.method === 'DELETE' && id !== null) {
      const result = db.prepare('DELETE FROM listings WHERE id = ? AND owner_id = ?').run(id, seller.id);
      return result.changes ? json(res, 200, { id }) : json(res, 404, { error: 'Iklan tidak ditemukan.' });
    }

    if ((req.method === 'POST' && id === null) || (req.method === 'PUT' && id !== null)) {
      const input = await readJson(req, maxPhotos * Math.ceil(photoLimit / 3) * 4 + 16384);
      const existing = id === null ? null : db.prepare('SELECT year, payment FROM listings WHERE id = ? AND owner_id = ?').get(id, seller.id);
      if (id !== null && !existing) return json(res, 404, { error: 'Iklan tidak ditemukan.' });
      const fields = listingFields(input, existing);
      if (!fields) return json(res, 400, { error: 'Periksa isian iklan.' });
      const uploads = uploadedPhotos(input);
      if (!uploads) return json(res, 400, { error: 'Pilih maksimal 5 foto JPG, PNG, atau WebP, masing-masing maksimal 3 MB.' });
      const slots = new Set(id === null ? [] :
        db.prepare('SELECT slot FROM listing_photos WHERE listing_id = ?').all(id).map(row => row.slot));
      for (const [slot] of uploads) slots.add(slot);
      if (slots.size < minPhotos) return json(res, 400, { error: 'Iklan harus memiliki minimal 3 foto.' });

      db.exec('BEGIN IMMEDIATE');
      let listingId = id;
      try {
        if (id === null) {
          const result = db.prepare('INSERT INTO listings (category, condition, brand, model, price, city, description, year, payment, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...fields, seller.id);
          listingId = result.lastInsertRowid;
        } else {
          db.prepare('UPDATE listings SET category = ?, condition = ?, brand = ?, model = ?, price = ?, city = ?, description = ?, year = ?, payment = ? WHERE id = ? AND owner_id = ?').run(...fields, id, seller.id);
        }
        const store = db.prepare('INSERT OR REPLACE INTO listing_photos (listing_id, slot, photo, photo_type) VALUES (?, ?, ?, ?)');
        for (const upload of uploads) store.run(listingId, ...upload);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return json(res, id === null ? 201 : 200, { id: listingId });
    }

    return json(res, 405, { error: 'Metode tidak didukung.' });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) json(res, 500, { error: 'Permintaan gagal. Coba lagi.' });
    else res.end();
  }
});

server.listen(Number(process.env.VEHICLE_PORT ?? 8000), '127.0.0.1', () => {
  console.log('Katalog tersedia di http://127.0.0.1:' + server.address().port);
});
