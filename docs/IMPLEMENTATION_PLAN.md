# Plan de Implementación y Arquitectura — ClipBridge

Este documento conserva la concepción original, las decisiones técnicas y el diseño arquitectónico con el que se construyó **ClipBridge** para sincronizar el portapapeles entre **macOS Apple Silicon (M1)** y **Windows 11**.

---

## 1. Problema y Motivación

En flujos de desarrollo mixtos entre dos equipos (por ejemplo, programar en una **Mac M1** mientras se ejecutan contenedores de **Docker**, compilaciones o comandos pesados en **Windows 11** por espacio o recursos, y viceversa) surge constantemente la necesidad de pasar comandos, trazas de error, código y capturas de pantalla de una máquina a otra.

Además, es común copiar una línea o resultado y olvidarse de pasarlo de inmediato, perdiéndolo tras los siguientes copiados. **ClipBridge** resuelve ambos problemas con:
- Sincronización cifrada en red local (sin servidores externos ni nube).
- Historial persistente de los **últimos 10 elementos copiados** (texto e imágenes) con botón directo para enviar cualquier elemento anterior al otro equipo.

---

## 2. Decisiones de Diseño (v1)

| Decisión | Elección final | Motivo |
| :--- | :--- | :--- |
| **Stack** | **Electron + React + TypeScript + Vite** | API nativa multiplataforma para texto e imágenes (`clipboard.readImage` / `writeImage`), bandeja/Menu Bar, atajos globales y `node:crypto` sin requerir compilación nativa en C++ o Rust en ninguno de los dos equipos. |
| **Modo de sincronización** | **Manual por atajo (predeterminado)** + opción Automática | Evita enviar accidentalmente contraseñas o contenido sensible; todo lo copiado se guarda en el historial local de 10 ítems y se envía al otro equipo bajo demanda (`Ctrl+Alt+C` / `Cmd+Option+C` o botón **Enviar**). |
| **Persistencia del historial** | **Persistente en disco (activado por defecto)** | Permite retomar comandos, logs o capturas de un día para otro. Las imágenes se almacenan como archivos independientes en `clipbridge-data/images/` y se limpian automáticamente al rotar. |
| **Transporte y descubrimiento** | **WebSockets (`ws`) + mDNS (`bonjour-service`) + IP manual** | Descubrimiento automático en Wi-Fi/LAN con respaldo por IP manual para routers que filtran multicast o conexiones vía Tailscale. |
| **Seguridad** | **AES-256-GCM + PIN compartido (`scrypt`)** | Todo mensaje en la red local viaja cifrado y autenticado con IV aleatorio de 12 bytes por paquete; rechaza automáticamente equipos con PIN distinto o paquetes alterados. |
| **Anti-bucle** | **Hash SHA-256 suprimido** | Al aplicar contenido recibido al portapapeles local, se registra su hash para que el monitor no lo duplique ni lo rebote al equipo origen. |
| **Imágenes pesadas (Retina)** | **Compresión automática > 2 MB y límite 10 MB** | Las capturas PNG mayores a 2 MB se evalúan en JPEG (calidad 85) para reducir latencia en Wi-Fi sin perder legibilidad en código o interfaces. |

---

## 3. Alcance: Qué incluye v1 y qué queda para v2

### Incluido en v1
- Sincronización bidireccional de **texto plano/código/logs** e **imágenes/capturas de pantalla**.
- Historial circular persistente de **10 elementos** (configurable de 5 a 50) con soporte de **Pin (Fijar)**, filtros por tipo y vista ampliada de imágenes.
- Identificación visual de origen (`Mac` / `Windows`), marca de tiempo relativa y estado de conexión en tiempo real.
- Operación en segundo plano desde la **System Tray** (Windows 11) y **Menu Bar** (macOS M1) con notificaciones nativas cuando la ventana está oculta.
- Pruebas automatizadas unitarias y de integración con **Vitest**.

### Limitaciones conocidas y roadmap sugerido (v2)
- **Detección por polling ligero (~450 ms):** macOS no expone eventos push nativos de cambio de portapapeles; el polling consume < 0.5% de CPU.
- **Archivos de Finder / Explorador (`Cmd+C` sobre `.zip`, `.mp4`, etc.):** Fuera de v1 para evitar saturar memoria/red; candidato para una zona de *arrastrar y enviar archivo* en v2.
- **Texto enriquecido complejo (RTF/Word):** Se normaliza a texto plano para preservar compatibilidad con terminales y editores de código.
- **Redes distintas (fuera del mismo Wi-Fi):** Sin cambios de código puede usarse sobre **Tailscale** agregando la IP privada en *Conexión manual*.
- **Releases automatizados:** Se pueden compilar localmente (`dist:win` en Windows 11, `dist:mac` en Mac M1) o automatizar con **GitHub Actions** en runners `windows-latest` y `macos-14` (Apple Silicon).

---

## 4. Arquitectura del Sistema

```mermaid
flowchart LR
    subgraph WIN["Windows 11 (Peer A)"]
        W_UI["UI React (Historial 10 items + Config)"]
        W_CLIP["Clipboard Watcher (Texto + Imagen)"]
        W_STORE["HistoryStore (Ring Buffer 10 + Disco)"]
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
        M_STORE["HistoryStore (Ring Buffer 10 + Disco)"]
        M_CLIP["Clipboard Watcher (Texto + Imagen)"]
        M_UI["UI React (Historial 10 items + Config)"]
        M_NET <--> M_CRYPTO
        M_CRYPTO --> M_STORE
        M_STORE --> M_UI
        M_CRYPTO --> M_CLIP
    end

    W_NET <-->|"LAN Wi-Fi / WebSocket cifrado"| M_NET
```

---

## 5. Estructura de Módulos

```text
ClipBridge/
├── src/
│   ├── shared/
│   │   └── types.ts              # Tipos compartidos (ClipboardItem, AppSettings, IPC API)
│   ├── core/
│   │   ├── crypto.ts             # Derivación scrypt, AES-256-GCM, SHA-256 y generación de PIN
│   │   ├── historyStore.ts       # Historial persistente de 10 ítems + gestión de archivos de imagen
│   │   ├── settingsStore.ts      # Carga/guardado atómico de settings.json
│   │   └── syncEngine.ts         # Servidor/cliente WebSocket, mDNS, heartbeat y reconexión
│   ├── main/
│   │   ├── index.ts              # Arranque Electron, ventana, bandeja, atajos globales e IPC
│   │   ├── clipboardWatcher.ts   # Lectura/escritura nativa de texto e imágenes + anti-bucle
│   │   └── trayIcon.ts           # Generación programática de íconos BGRA según estado
│   ├── preload/
│   │   └── index.ts              # Puente seguro contextBridge (window.clipBridge)
│   └── renderer/
│       ├── App.tsx               # Interfaz React (Historial, Lightbox y Ajustes)
│       ├── styles.css            # Estilos oscuros modernos
│       ├── main.tsx              # Punto de entrada React
│       └── index.html            # Plantilla Vite
├── tests/
│   ├── crypto.test.ts            # Cifrado, PIN incorrecto, payloads manipulados y hashes
│   ├── historyStore.test.ts      # Límite de 10, deduplicación, Pin y limpieza de imágenes en disco
│   └── syncEngine.test.ts        # Handshake real en localhost, texto/imagen, PIN inválido y pausa
├── scripts/
│   └── build-electron.mjs        # Empaquetado rápido con esbuild para main y preload
└── docs/
    ├── IMPLEMENTATION_PLAN.md    # Este documento
    └── screenshots/              # Capturas de pantalla para el README
```

---

## 6. Estrategia de Verificación

1. **Verificación de tipos:** `npm run typecheck` (`tsc --noEmit`).
2. **Pruebas automatizadas:** `npm test` (11 pruebas en Vitest cubriendo criptografía, persistencia/rotación del historial e intercambio WebSocket real entre dos peers).
3. **Compilación de producción:** `npm run build` (`esbuild` para Electron + `vite build` para el renderer).
4. **Prueba cruzada manual:** Windows 11 ↔ macOS M1 en la misma red Wi-Fi validando envío de comandos/texto y capturas de pantalla en ambas direcciones.
