require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const multer = require('multer');
const xlsx = require('xlsx');
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const db = require('./db');

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({ dest: 'uploads/' });

const JWT_SECRET = process.env.JWT_SECRET || 'cambia_esto';
const PORT = process.env.PORT || 3000;

// helper: auth middleware
function authenticateToken(req, res, next) {
  const auth = req.headers['authorization'];
  const token = auth && auth.split(' ')[1];
  if (!token) return res.sendStatus(401);
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.sendStatus(403);
    req.user = user;
    next();
  });
}

// --------- Auth routes ---------
app.post('/api/auth/register', async (req, res) => {
  const { email, password, name } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email y password requeridos' });
  const hashed = await bcrypt.hash(password, 10);
  db.run('INSERT INTO users (email,password,name) VALUES (?,?,?)', [email, hashed, name || null], function(err) {
    if (err) return res.status(400).json({ error: 'email posiblemente ya registrado' });
    res.json({ id: this.lastID });
  });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  db.get('SELECT * FROM users WHERE email = ?', [email], async (err, row) => {
    if (err) return res.status(500).json({ error: 'db error' });
    if (!row) return res.status(400).json({ error: 'usuario no encontrado' });
    const ok = await bcrypt.compare(password, row.password);
    if (!ok) return res.status(400).json({ error: 'credenciales invalidas' });
    const token = jwt.sign({ id: row.id, email: row.email, name: row.name }, JWT_SECRET, { expiresIn: '8h' });
    res.json({ token, user: { id: row.id, email: row.email, name: row.name } });
  });
});

// --------- Inventario: crear metadatos y cargar Excel teorico ---------
app.post('/api/inventories', authenticateToken, (req, res) => {
  const { date, store, responsible, observations } = req.body;
  db.run('INSERT INTO inventories (date,store,responsible,observations) VALUES (?,?,?,?)', [date, store, responsible, observations || ''], function(err) {
    if (err) return res.status(500).json({ error: 'db error' });
    res.json({ inventory_id: this.lastID });
  });
});

app.post('/api/inventories/:id/upload-theoretical', authenticateToken, upload.single('file'), (req, res) => {
  const file = req.file;
  const inventoryId = req.params.id;
  if (!file) return res.status(400).json({ error: 'archivo requerido' });
  try {
    const workbook = xlsx.readFile(file.path);
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const json = xlsx.utils.sheet_to_json(sheet, { defval: '' });
    const stmt = db.prepare('INSERT INTO theoretical_items (inventory_id, sku, description, quantity) VALUES (?,?,?,?)');
    json.forEach(row => {
      const sku = String(row.SKU || row.sku || row.Codigo || row.codigo || row.Barcode || row.barcode || '').trim();
      const description = String(row.Description || row.descripcion || row.Descripcion || row.name || '').trim();
      const quantity = parseInt(row.Quantity || row.cantidad || row.CANT || 0) || 0;
      if (sku) stmt.run(inventoryId, sku, description, quantity);
    });
    stmt.finalize();
    fs.unlinkSync(file.path);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'error al procesar excel' });
  }
});

// --------- Scaneo: agregar, listar, editar, eliminar ---------
app.post('/api/inventories/:id/scan', authenticateToken, (req, res) => {
  const inventoryId = req.params.id;
  const { sku, note } = req.body;
  if (!sku) return res.status(400).json({ error: 'sku requerido' });
  db.run('INSERT INTO scanned_items (inventory_id, sku, user, note) VALUES (?,?,?,?)', [inventoryId, sku, req.user.email, note || ''], function(err) {
    if (err) return res.status(500).json({ error: 'db error' });
    res.json({ id: this.lastID, sku });
  });
});

app.get('/api/inventories/:id/scanned', authenticateToken, (req, res) => {
  const inventoryId = req.params.id;
  const limit = Math.min(parseInt(req.query.limit) || 1000, 1000); // max 1000
  db.all('SELECT * FROM scanned_items WHERE inventory_id = ? ORDER BY timestamp DESC LIMIT ?', [inventoryId, limit], (err, rows) => {
    if (err) return res.status(500).json({ error: 'db error' });
    res.json(rows);
  });
});

app.put('/api/scanned/:id', authenticateToken, (req, res) => {
  const id = req.params.id;
  const { sku, note } = req.body;
  db.run('UPDATE scanned_items SET sku = ?, note = ? WHERE id = ?', [sku, note || '', id], function(err) {
    if (err) return res.status(500).json({ error: 'db error' });
    res.json({ changed: this.changes });
  });
});

app.delete('/api/scanned/:id', authenticateToken, (req, res) => {
  const id = req.params.id;
  db.run('DELETE FROM scanned_items WHERE id = ?', [id], function(err) {
    if (err) return res.status(500).json({ error: 'db error' });
    res.json({ deleted: this.changes });
  });
});

// --------- Historial: ultimos 5 inventarios con resumen ---------
app.get('/api/inventories/history', authenticateToken, (req, res) => {
  db.all('SELECT i.*, (SELECT COUNT(*) FROM scanned_items s WHERE s.inventory_id = i.id) as scanned_count FROM inventories i ORDER BY i.created_at DESC LIMIT 5', [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'db error' });
    res.json(rows);
  });
});

app.get('/api/inventories/:id/theoretical', authenticateToken, (req, res) => {
  const id = req.params.id;
  db.all('SELECT * FROM theoretical_items WHERE inventory_id = ?', [id], (err, rows) => {
    if (err) return res.status(500).json({ error: 'db error' });
    res.json(rows);
  });
});

// --------- Generar informe PDF con incidencias resaltadas ---------
app.get('/api/inventories/:id/report', authenticateToken, async (req, res) => {
  const id = req.params.id;
  db.get('SELECT * FROM inventories WHERE id = ?', [id], (err, inv) => {
    if (err || !inv) return res.status(404).json({ error: 'inventario no encontrado' });
    db.all('SELECT * FROM theoretical_items WHERE inventory_id = ?', [id], (err, theoretical) => {
      if (err) return res.status(500).json({ error: 'db error' });
      db.all('SELECT * FROM scanned_items WHERE inventory_id = ?', [id], (err, scanned) => {
        if (err) return res.status(500).json({ error: 'db error' });

        const doc = new PDFDocument({ size: 'A4', margin: 40 });
        const filename = `report_inventory_${id}_${Date.now()}.pdf`;
        const filepath = path.join(__dirname, 'reports', filename);
        const stream = fs.createWriteStream(filepath);
        doc.pipe(stream);

        // header con logo
        const logoPathLocal = path.join(__dirname, 'public','logo.png');
        try {
          if (fs.existsSync(logoPathLocal)) {
            doc.image(logoPathLocal, { fit: [120, 80] });
          } else {
            // try remote (pdfkit supports buffers/paths; remote not guaranteed)
            // skip if not available
          }
        } catch(e) {}

        doc.fontSize(18).text('Informe de Inventario', 150, 30);
        doc.moveDown();
        doc.fontSize(10).text(`Inventario ID: ${inv.id}`);
        doc.text(`Fecha: ${inv.date}`);
        doc.text(`Tienda: ${inv.store}`);
        doc.text(`Responsable: ${inv.responsible}`);
        doc.moveDown();
        doc.text(`Observaciones: ${inv.observations || '-'} `);
        doc.moveDown();

        const mapTheo = {};
        theoretical.forEach(t => {
          mapTheo[t.sku] = { description: t.description, theoreticalQty: t.quantity };
        });

        const scannedCountBySku = {};
        scanned.forEach(s => {
          scannedCountBySku[s.sku] = (scannedCountBySku[s.sku] || 0) + 1;
        });

        doc.fontSize(12).text('Listado completo de items escaneados', { underline: true });
        doc.moveDown(0.5);
        doc.fontSize(10);
        const tableTop = doc.y;
        doc.text('SKU', 40, tableTop);
        doc.text('Teórico', 180, tableTop);
        doc.text('Escaneado', 260, tableTop);
        doc.text('Descripción', 340, tableTop);
        doc.moveDown(0.5);

        const allSkus = new Set([...Object.keys(mapTheo), ...Object.keys(scannedCountBySku)]);
        let y = doc.y;
        allSkus.forEach(sku => {
          const theo = mapTheo[sku] ? mapTheo[sku].theoreticalQty : 0;
          const desc = mapTheo[sku] ? mapTheo[sku].description : '';
          const sc = scannedCountBySku[sku] || 0;

          let incidence = null;
          if (sc < theo) incidence = 'less';
          else if (sc > theo) incidence = 'more';

          if (incidence === 'less') {
            doc.fillColor('red');
          } else if (incidence === 'more') {
            doc.fillColor('orange');
          } else {
            doc.fillColor('black');
          }

          doc.text(sku, 40, y);
          doc.text(String(theo), 180, y);
          doc.text(String(sc), 260, y);
          doc.text(desc, 340, y, { width: 200 });
          y = doc.y + 6;

          if (y > 720) {
            doc.addPage();
            y = 40;
            doc.y = y;
          }
        });

        doc.end();

        stream.on('finish', () => {
          res.download(filepath, filename, (err) => { });
        });

      });
    });
  });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

if (!fs.existsSync('./reports')) fs.mkdirSync('./reports');
if (!fs.existsSync('./uploads')) fs.mkdirSync('./uploads');

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
