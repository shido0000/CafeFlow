# CafeFlow — POS Gastronómico SaaS Multi-Tenant

Sistema completo de punto de venta (POS) para cafeterías, restaurantes pequeños, bares y food courts con **arquitectura PWA instalable en Android**, **offline-first (Dexie.js + cola idempotente)**, **realtime (Socket.io por sucursal)**, **menú QR para clientes**, **cocina en vivo**, **caja y arqueo**, **impresión térmica (ESC/POS preview)** y **gestión de suscripciones multi-moneda (manual + PayPal Orders API + facturas PDF secuenciales `YYYY-NNNN`)**.

## Credenciales demo precargadas

| Rol | Correo | Contraseña | URL |
| --- | --- | --- | --- |
| Super Admin Plataforma | `super@cafeflow.com` | `SuperAdmin123!` | `/admin-plataforma/login` |
| Admin Cafetería Demo | `demo@cafetería.com` (o `demo@cafeteria.com`) | `Demo123!` | `/login` |
| Cajero | `cajero@cafeteria.com` | `Demo123!` | `/login` |
| Mesero | `mesero@cafeteria.com` | `Demo123!` | `/login` |
| Cocina | `cocina@cafeteria.com` | `Demo123!` | `/login` |
| Cliente QR (Mesa 2) | Sin login | — | `/m/demo-mesa-2` |

## Arranque local

```bash
npm install
npm run dev
```

El servidor Express + Socket.io + Vite corre en `http://localhost:3000`. Los datos iniciales (planes en USD/EUR/MXN/CUP, negocio demo, mesas, productos, turno abierto y facturas) se crean automáticamente y se persisten en `.data/cafeflow-db.json`.

## Despliegue con Docker Compose & Prisma

Se incluyen `docker-compose.yml` (PostgreSQL 16, Redis 7, API y Web), `Dockerfile`, `.env.example`, `prisma/schema.prisma` y `prisma/seed.ts`.

```bash
cp .env.example .env
docker compose up -d
npx prisma migrate deploy
npx prisma db seed
```

## Flujos clave incluidos

- **Cliente QR (`/m/:qrToken`)**: Menú por categorías, búsqueda, modificadores obligatorios/opcionales, carrito y seguimiento en tiempo real. Siempre crea una orden nueva con origen `qr_cliente`.
- **Mesero (`/mesero`)**: Mapa visual de mesas (`libre` / `ocupada` / `por_cobrar`), múltiples órdenes por mesa, envío a cocina/barra y vista previa térmica de comanda.
- **Cajero (`/cajero`)**: Cobro en efectivo (con cálculo de cambio), tarjeta, transferencia o mixto, propina editable, división por ítems o partes iguales, anulación auditada (solo `admin`/`gerente`) con devolución de stock, y apertura/arqueo/cierre de caja.
- **Cocina (`/cocina`)**: Cola de comandas en tiempo real con avance por ítem (`enviado → preparando → listo`).
- **Admin Negocio (`/admin`)**: Resumen con Recharts, catálogo, mesas y descarga PNG de QR, inventario con alertas bajo stock, usuarios, sucursales, impresoras y configuración de acento de marca.
- **Suscripciones (`/suscripcion`)**: Planes Básico, Profesional, Premium y Lifetime en USD, EUR, MXN y CUP; pago manual o PayPal Orders API (con modo sandbox simulado si faltan credenciales); facturas PDF numeradas con `pdfkit`.
- **Super Admin (`/admin-plataforma`)**: Dashboard MRR con Recharts, alta de negocios con activación directa, impersonación auditada por 30 minutos y aprobación/rechazo de pagos manuales.
