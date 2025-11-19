// app.js - frontend lógico (vanilla JS)
let token = null;
let currentInventoryId = null;

const api = (path, opts = {}) => {
  const headers = opts.headers || {};
  if (token) headers['Authorization'] = 'Bearer ' + token;
  return fetch('/api' + path, { headers, ...opts });
}

// UI elements
const authSection = document.getElementById('auth-section');
const createSection = document.getElementById('create-section');
const uploadSection = document.getElementById('upload-section');
const scanSection = document.getElementById('scan-section');
const actionsSection = document.getElementById('actions-section');
const historySection = document.getElementById('history-section');
const userInfo = document.getElementById('user-info');

// login
document.getElementById('loginBtn').addEventListener('click', async () => {
  const email = document.getElementById('email').value;
  const password = document.getElementById('password').value;
  const res = await fetch('/api/auth/login', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ email, password }) });
  const data = await res.json();
  if (res.ok) { token = data.token; userInfo.innerText = data.user.email; showMain(); } else { alert(data.error || 'error'); }
});

// register (simple)
document.getElementById('registerBtn').addEventListener('click', async () => {
  const email = prompt('Email:');
  const pass = prompt('Contraseña:');
  const name = prompt('Nombre (opcional):');
  if (!email || !pass) return alert('email y contraseña requeridos');
  const res = await fetch('/api/auth/register', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email, password: pass, name }) });
  const data = await res.json();
  if (res.ok) alert('Usuario creado'); else alert(data.error || 'error');
});

function showMain(){
  authSection.style.display = 'none';
  createSection.style.display = 'block';
  uploadSection.style.display = 'none';
  scanSection.style.display = 'none';
  actionsSection.style.display = 'none';
}

// crear inventario
document.getElementById('createInvBtn').addEventListener('click', async () => {
  const date = document.getElementById('inv-date').value;
  const store = document.getElementById('inv-store').value;
  const responsible = document.getElementById('inv-resp').value;
  const observations = document.getElementById('inv-obs').value;
  const res = await api('/inventories', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ date, store, responsible, observations }) });
  const data = await res.json();
  if (res.ok) {
    currentInventoryId = data.inventory_id;
    alert('Inventario creado: ' + currentInventoryId);
    uploadSection.style.display = 'block';
    scanSection.style.display = 'block';
    actionsSection.style.display = 'block';
  } else alert(data.error || 'error');
});

// upload excel
document.getElementById('uploadBtn').addEventListener('click', async () => {
  const file = document.getElementById('fileInput').files[0];
  if (!file) return alert('Selecciona un archivo');
  const fd = new FormData(); fd.append('file', file);
  const res = await fetch('/api/inventories/' + currentInventoryId + '/upload-theoretical', { method: 'POST', headers: { 'Authorization': 'Bearer ' + token }, body: fd });
  const data = await res.json();
  if (res.ok) alert('Cargado OK'); else alert(data.error || 'error');
});

// scanning: support keyboard scanner (emulates input) + camera
const scanInput = document.getElementById('scanInput');
const scannedList = document.getElementById('scanned-list');

document.getElementById('scanAddBtn').addEventListener('click', async () => {
  const sku = scanInput.value.trim();
  if (!sku) return;
  const res = await api('/inventories/' + currentInventoryId + '/scan', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ sku }) });
  const data = await res.json();
  if (res.ok) { scanInput.value = ''; loadScanned(); } else alert(data.error || 'error');
});

scanInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    document.getElementById('scanAddBtn').click();
  }
});

async function loadScanned(){
  if (!currentInventoryId) return;
  const res = await api('/inventories/' + currentInventoryId + '/scanned?limit=1000');
  const rows = await res.json();
  let html = '<table><thead><tr><th>SKU</th><th>Usuario</th><th>Fecha</th><th>Nota</th><th>Acciones</th></tr></thead><tbody>';
  rows.forEach(r => {
    html += `<tr data-id="${r.id}"><td>${r.sku}</td><td>${r.user}</td><td>${r.timestamp}</td><td>${r.note||''}</td><td><button class="editBtn">Editar</button> <button class="delBtn">Eliminar</button></td></tr>`;
  });
  html += '</tbody></table>';
  scannedList.innerHTML = html;

  document.querySelectorAll('.delBtn').forEach(b => b.addEventListener('click', async (ev) => {
    const id = ev.target.closest('tr').dataset.id;
    if (!confirm('Eliminar este item?')) return;
    const res = await api('/scanned/' + id, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) loadScanned(); else alert(data.error || 'error');
  }));

  document.querySelectorAll('.editBtn').forEach(b => b.addEventListener('click', async (ev) => {
    const tr = ev.target.closest('tr');
    const id = tr.dataset.id;
    const oldSku = tr.children[0].innerText;
    const newSku = prompt('Nuevo SKU:', oldSku);
    if (newSku === null) return;
    const note = prompt('Nota (opcional):', tr.children[3].innerText || '');
    const res = await api('/scanned/' + id, { method: 'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ sku: newSku, note }) });
    const data = await res.json();
    if (res.ok) loadScanned(); else alert(data.error || 'error');
  }));
}

// report
document.getElementById('downloadReportBtn').addEventListener('click', async () => {
  if (!currentInventoryId) return alert('Crea o selecciona un inventario');
  const a = document.createElement('a');
  a.href = '/api/inventories/' + currentInventoryId + '/report';
  a.target = '_blank';
  a.click();
});

// history
document.getElementById('historyBtn').addEventListener('click', async () => {
  const res = await api('/inventories/history');
  const rows = await res.json();
  let html = '<ul>';
  rows.forEach(r => {
    html += `<li>ID:${r.id} Fecha:${r.date} Tienda:${r.store} Responsable:${r.responsible} - Escaneados:${r.scanned_count} <button data-id="${r.id}" class="openInv">Abrir</button></li>`;
  });
  html += '</ul>';
  document.getElementById('history-list').innerHTML = html;
  historySection.style.display = 'block';
  document.querySelectorAll('.openInv').forEach(b => b.addEventListener('click', async (ev) => {
    currentInventoryId = ev.target.dataset.id;
    alert('Inventario cargado: ' + currentInventoryId);
    uploadSection.style.display = 'none';
    scanSection.style.display = 'block';
    actionsSection.style.display = 'block';
    await loadScanned();
  }));
});

// camera scanning via Quagga
let scanning = false;
document.getElementById('startCamBtn').addEventListener('click', () => {
  if (scanning) return;
  Quagga.init({
    inputStream: { type: 'LiveStream', constraints: { facingMode: 'environment' }, target: document.querySelector('#scanner-preview') },
    decoder: { readers: ['code_128_reader','ean_reader','upc_reader','ean_8_reader'] }
  }, (err) => {
    if (err) { console.error(err); alert('Error iniciando cámara'); return; }
    Quagga.start();
    scanning = true;
    document.getElementById('startCamBtn').style.display = 'none';
    document.getElementById('stopCamBtn').style.display = 'inline-block';
  });

  Quagga.onDetected(async (data) => {
    const code = data.codeResult.code;
    if (code) {
      await api('/inventories/' + currentInventoryId + '/scan', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ sku: code }) });
      await loadScanned();
    }
  });
});

document.getElementById('stopCamBtn').addEventListener('click', () => {
  if (!scanning) return;
  Quagga.stop();
  scanning = false;
  document.getElementById('startCamBtn').style.display = 'inline-block';
  document.getElementById('stopCamBtn').style.display = 'none';
});

setInterval(() => { if (currentInventoryId) loadScanned(); }, 5000);
