// db.js - inicializa SQLite y tablas necesarias
const sqlite3 = require('sqlite3').verbose();
const dbFile = process.env.DATABASE_FILE || './inventory.db';
const db = new sqlite3.Database(dbFile);

db.serialize(() => {
  // usuarios
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE,
      password TEXT,
      name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // inventarios (metadatos)
  db.run(`
    CREATE TABLE IF NOT EXISTS inventories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT,
      store TEXT,
      responsible TEXT,
      observations TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // teorico items cargados desde excel
  db.run(`
    CREATE TABLE IF NOT EXISTS theoretical_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inventory_id INTEGER,
      sku TEXT,
      description TEXT,
      quantity INTEGER,
      FOREIGN KEY(inventory_id) REFERENCES inventories(id)
    )
  `);

  // escaneos fisicos
  db.run(`
    CREATE TABLE IF NOT EXISTS scanned_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inventory_id INTEGER,
      sku TEXT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      user TEXT,
      note TEXT,
      FOREIGN KEY(inventory_id) REFERENCES inventories(id)
    )
  `);

});
module.exports = db;
