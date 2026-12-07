# ClipBridge

Aplicación de escritorio multiplataforma (**Windows 11** y **macOS Apple Silicon M1**) para compartir el portapapeles (**texto e imágenes**) en red local con cifrado **AES-256-GCM** e **historial persistente de los últimos 10 elementos**.

---

## ¿Por qué nace ClipBridge?

Cuando desarrollas en un entorno mixto —por ejemplo, programando en una **Mac M1** mientras ejecutas contenedores de **Docker** o comandos pesados en **Windows 11** (o viceversa)— necesitas pasar constantemente comandos, trazas de error, fragmentos de código y capturas de pantalla entre ambos equipos.

Además, es muy fácil copiar una línea y olvidar que la necesitabas en el otro equipo antes de volver a copiar otra cosa. **ClipBridge** resuelve esto de forma privada en tu red local:
- Guarda automáticamente en disco los **últimos 10 elementos copiados** (texto e imágenes) para que nunca pierdas un comando o captura, incluso de un día para otro.
- Te permite enviar el portapapeles actual con un **atajo rápido** o enviar **cualquier elemento anterior del historial** con un solo clic.
- Todo viaja **cifrado extremo a extremo en tu LAN** (sin servidores externos ni nube).

---

## Capturas de pantalla

> _Próximamente: aquí agregaremos las capturas reales corriendo en **macOS M1** y **Windows 11**._
>
> Guarda tus capturas en `docs/screenshots/` (por ejemplo `macos-m1.png` y `windows-11.png`) y descomenta las líneas siguientes en este `README.md`:

<!--
| macOS Apple Silicon (M1) | Windows 11 |
| :---: | :---: |
| ![ClipBridge en macOS M1](docs/screenshots/macos-m1.png) | ![ClipBridge en Windows 11](docs/screenshots/windows-11.png) |
-->

---

## Características principales

- **Texto e imágenes (capturas de pantalla):** Compatible con comandos, logs, código y capturas (`Win+Shift+S` / `Cmd+Ctrl+Shift+4`). Las capturas pesadas (> 2 MB) se comprimen automáticamente para viajar rápido en Wi-Fi (límite configurable, 10 MB por defecto).
- **Historial persistente (10 elementos por defecto):** Conserva tus últimos copiados entre reinicios, muestra de qué equipo vino cada ítem (`Mac` / `Win`), permite fijar ítems (**Pin**), filtrar por texto/imágenes, ampliar capturas y enviar cualquier elemento anterior al otro equipo con un clic.
- **Modo manual por atajo (predeterminado):** Todo lo que copias se registra localmente en tu historial, pero solo se envía al otro equipo cuando presionas el atajo o el botón **Enviar** (ideal para evitar compartir contraseñas por accidente). Si lo prefieres, puedes cambiar a **Modo Automático** o pausar en Ajustes.
- **Red local segura (sin nube):** Descubrimiento automático por **mDNS/Bonjour** + respaldo por **IP manual** (LAN o Tailscale), con cifrado autenticado **AES-256-GCM** derivado de un PIN compartido.
- **Bandeja del sistema / Menu Bar:** Cerrar la ventana minimiza la app en segundo plano para mantener activos los atajos y la recepción en tiempo real con notificaciones nativas.

---

## Cómo se diseñó y construyó

Puedes leer el documento técnico completo de diseño, viabilidad y decisiones en [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md).

### Stack tecnológico
- **Electron 35 + TypeScript:** Permite acceso nativo idéntico al portapapeles de **texto e imágenes** (`clipboard.readImage` / `writeImage`), bandeja del sistema, atajos globales y cifrado `node:crypto` en Windows 11 y macOS M1 sin compilar librerías nativas de C++ o Rust.
- **React 19 + Vite:** Interfaz ligera, rápida y amigable para explorar el historial, ver miniaturas y configurar el emparejamiento.
- **WebSockets (`ws`) + mDNS (`bonjour-service`):** Comunicación peer-to-peer directa en LAN con reconexión automática, heartbeat y prevención de bucles infinitos mediante hash `SHA-256`.
- **Vitest + esbuild:** Pruebas automatizadas del núcleo y compilación rápida de los procesos `main` y `preload`.

### Arquitectura

```mermaid
flowchart LR
    subgraph WIN["Windows 11 (Peer A)"]
        W_UI["UI React (Historial 10 items + Config)"]
        W_CLIP["Clipboard Watcher (Texto + Imagen)"]
        W_STORE["HistoryStore (10 items + Disco)"]
        W_CRYPTO["AES-256-GCM + Anti-Bucle SHA-256"]
        W_NET["SyncEngine (WebSocket + mDNS)"]
        W_CLIP --> W_CRYPTO
        W_CRYPTO --> W_STORE
        W_STORE --> W_UI
        W_CRYPTO <--> W_NET
    end

    subgraph MAC["macOS M1 (Peer B)"]
        M_NET["SyncEngine (WebSocket + mDNS)"]
        M_CRYPTO["AES-256-GCM + Anti-Bucle SHA-256"]
        M_STORE["HistoryStore (10 items + Disco)"]
        M_CLIP["Clipboard Watcher (Texto + Imagen)"]
        M_UI["UI React (Historial 10 items + Config)"]
        M_NET <--> M_CRYPTO
        M_CRYPTO --> M_STORE
        M_STORE --> M_UI
        M_CRYPTO --> M_CLIP
    end

    W_NET <-->|"LAN Wi-Fi / WebSocket cifrado"| M_NET
```

### Estructura del proyecto

```text
ClipBridge/
├── src/
│   ├── shared/types.ts              # Contratos de datos e IPC
│   ├── core/
│   │   ├── crypto.ts                # Cifrado AES-256-GCM, scrypt y SHA-256
│   │   ├── historyStore.ts          # Historial persistente de 10 ítems + limpieza de imágenes
│   │   ├── settingsStore.ts         # Configuración persistente por equipo
│   │   └── syncEngine.ts            # Motor WebSocket LAN + descubrimiento mDNS + IP manual
│   ├── main/
│   │   ├── index.ts                 # Ventana Electron, System Tray/Menu Bar, atajos e IPC
│   │   ├── clipboardWatcher.ts      # Monitor de texto/imágenes, compresión y anti-bucle
│   │   └── trayIcon.ts              # Ícono dinámico según estado de conexión
│   ├── preload/index.ts             # Puente seguro contextBridge
│   └── renderer/                    # Interfaz React (App.tsx, styles.css)
├── tests/                           # Pruebas unitarias e integración (Vitest)
├── scripts/build-electron.mjs       # Build de Electron con esbuild
└── docs/
    ├── IMPLEMENTATION_PLAN.md       # Plan de implementación y alcance detallado
    └── screenshots/                 # Capturas de pantalla
```

### Alcance actual (v1) y posibles mejoras (v2)
- **Incluido en v1:** Texto plano/código, imágenes y capturas hasta 10 MB, historial persistente de 10 ítems con Pin, modo manual/automático, cifrado LAN AES-256-GCM, mDNS + IP manual.
- **Ideas para v2:** Zona para arrastrar y enviar archivos pesados, búsqueda en el historial y builds automatizados en GitHub Releases (`windows-latest` + `macos-14` arm64).

---

## Atajos predeterminados

| Acción | Windows 11 | macOS (M1) |
| :--- | :--- | :--- |
| Enviar portapapeles actual al otro equipo | `Ctrl + Alt + C` | `Cmd + Option + C` |
| Abrir / ocultar ventana de ClipBridge | `Ctrl + Alt + V` | `Cmd + Option + V` |

_(Ambos atajos pueden personalizarse desde la pestaña de Ajustes.)_

---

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

---

## Cómo emparejar Windows 11 y Mac M1

1. Abre **ClipBridge** en ambos equipos conectados a la misma red Wi-Fi / LAN.
2. Haz clic en el ícono de **Ajustes** (engranaje), escribe el **mismo PIN** en ambos equipos y pulsa **Guardar nombre y PIN**.
3. En Windows 11, si aparece el aviso de *Windows Defender Firewall*, permite el acceso en **Redes privadas**.
4. Si tu router bloquea mDNS (o si usas Tailscale entre redes distintas), copia la IP que aparece en Ajustes (ej. `192.168.1.24:45821`) y agrégala en **Conexión manual por IP** en el otro equipo.

---

## Empaquetado y Releases

### Release automático en GitHub (Windows 11 + macOS M1)

El repositorio incluye el workflow [`.github/workflows/release.yml`](.github/workflows/release.yml) que compila automáticamente los instaladores de **Windows 11 (x64)** y **macOS Apple Silicon (M1/arm64)** y los publica en **GitHub Releases** cada vez que subes un tag de versión:

```bash
git tag v1.0.0
git push origin v1.0.0
```

También puedes disparar compilaciones de prueba desde la pestaña **Actions → Build & Release ClipBridge → Run workflow**.

### Compilación local

- **En Windows 11** (genera instalador `ClipBridge-*-win-setup.exe` y portable `ClipBridge-*-win-portable.exe` en `release/`):
  ```bash
  npm run dist:win
  ```
- **En macOS Apple Silicon (M1)** (genera `ClipBridge-*-mac-arm64.dmg` y `.zip` en `release/`):
  ```bash
  npm run dist:mac
  ```

> **Nota en macOS (app sin firma de pago de Apple Developer):** Si al abrir el `.dmg`/`.app` por primera vez macOS muestra aviso de desarrollador no verificado, autorízala en *Configuración del Sistema → Privacidad y Seguridad → Abrir de todos modos* (o ejecuta `xattr -cr /Applications/ClipBridge.app`).

---

## Pruebas automatizadas

```bash
npm test
npm run typecheck
npm run build
```
