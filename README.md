# Inventory Audit Web

Aplicación web completa para auditores de inventario.

## Contenido
- Backend: Node.js + Express + SQLite
- Frontend: Vanilla JS (single page)
- Autenticación: JWT + bcrypt
- Subida de Excel para inventario teórico
- Escaneo con scanner tipo teclado y cámara (QuaggaJS)
- Edición/Eliminación de escaneos
- Generación de informe PDF con incidencias (resaltado)
- Historial de los últimos 5 inventarios

## Ejecutar localmente
1. Copiar `.env.example` a `.env` y ajustar.
2. `npm install`
3. `npm run dev` (requiere nodemon) o `npm start`

## Notas
- Reemplaza el logo en `public/logo.png` si quieres usar local.
- En producción, asegúrate de configurar HTTPS, CORS y backups de la DB.
