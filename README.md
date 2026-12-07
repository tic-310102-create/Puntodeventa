# Kobra POS — Sistema POS, Inventario y Gestión Comercial (Arquitectura Tipo SICAR)

Sistema integral de **Punto de Venta, Control de Inventario con Kardex Auditable, Compras, Corte de Caja y Gestión Comercial** orientado a comercios minoristas y mayoristas en México, diseñado con arquitectura modular preparada para **Multi-Sucursal y SaaS**.

## Estado Inicial del Sistema
La instalación inicia **limpia y lista para configurar tu propio comercio**:
- Sin productos, categorías, proveedores, ventas ni cortes de demostración.
- Incluye únicamente la estructura esencial: unidades de medida estándar (`PZA`, `KG`, `LT`, `MT`, `PAQ`, `CAJA`), `Caja 1 - Principal`, registro `Público en General` (`XAXX010101000`) y los 3 roles base (`Administrador`, `Cajero`, `Almacén`).
- Puedes personalizar el nombre de tu negocio, RFC, dirección y leyendas del ticket térmico desde **Datos del Negocio (`/configuracion`)**.

## Comandos para Levantar el Proyecto en Laragon

### 1. Base de Datos y Backend API (`http://127.0.0.1:8000`)
```powershell
cd "c:\laragon\www\Punto de venta\backend"
php artisan migrate:fresh --seed
php artisan serve --host=127.0.0.1 --port=8000
```

### 2. Frontend React + Vite (`http://localhost:5173`)
```powershell
cd "c:\laragon\www\Punto de venta\frontend"
npm run dev
```

### 3. Pruebas Automatizadas ACID
```powershell
cd "c:\laragon\www\Punto de venta\backend"
php artisan test
```
