# ClipBridge

Aplicación de escritorio multiplataforma (**Windows 11** y **macOS Apple Silicon M1**) para compartir el portapapeles (**texto e imágenes**) en red local con cifrado **AES-256-GCM** e **historial persistente de los últimos 10 elementos**.

## Características principales

- **Texto e imágenes (capturas de pantalla):** Compatible con comandos, logs, código y capturas (`Win+Shift+S` / `Cmd+Ctrl+Shift+4`). Las capturas pesadas (> 2 MB) se comprimen automáticamente para viajar rápido en Wi-Fi.
- **Historial persistente (10 elementos por defecto):** Conserva tus últimos copiados entre reinicios, indica si vinieron de Windows o Mac, permite fijar ítems (**Pin**) y enviar cualquier elemento anterior al otro equipo con un clic.
- **Modo manual por atajo (predeterminado):** Todo lo que copias se guarda en tu historial local, y se envía al otro equipo solo cuando presionas el atajo o el botón **Enviar** (también puedes activar modo automático en Ajustes).
- **Red local segura (sin nube):** Descubrimiento automático por mDNS + respaldo por IP manual (LAN o Tailscale), con cifrado autenticado AES-256-GCM mediante PIN compartido.
- **Bandeja del sistema / Menu Bar:** Cerrar la ventana la minimiza en segundo plano para mantener los atajos activos.

## Atajos predeterminados

| Acción | Windows 11 | macOS (M1) |
| :--- | :--- | :--- |
| Enviar portapapeles actual al otro equipo | `Ctrl + Alt + C` | `Cmd + Option + C` |
| Abrir / ocultar ventana de ClipBridge | `Ctrl + Alt + V` | `Cmd + Option + V` |

## Cómo ejecutar en desarrollo (Windows 11 y macOS M1)

Requisitos: **Node.js 20+** (`npm install` no requiere compilar C++ ni Rust).

```bash
npm install
npm run dev
```

O compilar y ejecutar en modo producción:

```bash
npm start
```

## Cómo empaquetar instaladores

- **En Windows 11** (genera `.exe` instalador y versión portable en `release/`):
  ```bash
  npm run dist:win
  ```
- **En macOS Apple Silicon (M1)** (genera `.dmg` y `.zip` arm64 en `release/`):
  ```bash
  npm run dist:mac
  ```

## Cómo emparejar Windows 11 y Mac M1

1. Abre **ClipBridge** en ambos equipos conectados a la misma red Wi-Fi / LAN.
2. Haz clic en el ícono de **Ajustes** (engranaje) y escribe el **mismo PIN** en ambos equipos, luego pulsa **Guardar nombre y PIN**.
3. En Windows 11, si aparece el aviso de *Windows Defender Firewall*, permite el acceso en **Redes privadas**.
4. Si tu router bloquea mDNS, copia la IP que aparece en Ajustes (ej. `192.168.1.24:45821`) y agrégala en **Conexión manual por IP** en el otro equipo.

## Pruebas automatizadas

```bash
npm test
npm run typecheck
npm run build
```
