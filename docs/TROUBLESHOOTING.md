# Solución de problemas (Troubleshooting)

Guía rápida con los problemas reales más comunes al instalar, desarrollar o ejecutar **ClipBridge** en **Windows 11** y **macOS Apple Silicon (M1+)**.

---

## 1. `Error: Electron failed to install correctly` en Node.js 24.16+ / 26+

### Síntoma
Al ejecutar `npm run dev` o `npm start` aparece:

```text
Error: Electron failed to install correctly, please delete node_modules/electron and try installing again
    at getElectronPath (.../node_modules/electron/index.js:17:11)
```

Incluso después de correr `npm install`, `npm rebuild electron` o `node node_modules/electron/install.js`, el comando termina en silencio sin error, pero faltan `node_modules/electron/path.txt` y el binario (`electron.exe` / `Electron.app`).

### Causa raíz
Es un problema conocido de Electron en **Node.js 24.16.0+ y Node.js 26.1.0+** ([electron/electron#51619](https://github.com/electron/electron/issues/51619)):
- `electron` usa `extract-zip@2.0.1` → `yauzl@2.x` durante su script `postinstall`.
- En esas versiones de Node.js, `yauzl@2.x` sufre una condición de carrera en streams que impide que la promesa de extracción termine, provocando que el proceso salga con código `0` sin extraer el binario ni crear `path.txt`.

### Cómo está prevenido en este repositorio
`package.json` ya fuerza `yauzl` a `^3.3.1` mediante `overrides` y autoriza los scripts de instalación necesarios en `npm 12+`:

```json
"overrides": {
  "yauzl": "^3.3.1"
},
"allowScripts": {
  "electron@35.7.5": true,
  "esbuild@0.25.12": true
}
```

### Cómo solucionarlo si ya tenías una instalación previa rota

#### En Windows (CMD)
```cmd
git pull origin main
rmdir /s /q node_modules\electron
npm install
npm run dev
```

#### En Windows (PowerShell)
```powershell
git pull origin main
Remove-Item -Recurse -Force node_modules\electron
npm install
npm run dev
```

#### En macOS / Linux
```bash
git pull origin main
rm -rf node_modules/electron
npm install
npm run dev
```

> [!TIP]
> Si ya habías modificado `package.json` localmente (por ejemplo con `npm install-scripts approve`), ejecuta `git checkout -- package.json` antes de `git pull origin main`.

---

## 2. Scripts `postinstall` bloqueados en npm 12+ (`allowScripts` / `ignore-scripts`)

### Síntoma
Al ejecutar `npm install` ves un aviso como:

```text
npm warn install-scripts 2 packages have install scripts not yet covered by allowScripts:
  electron@35.7.5 (postinstall: node install.js)
  esbuild@0.25.12 (postinstall: node install.js)
```

O `npm rebuild electron` termina al instante sin descargar el binario.

### Solución
1. Verifica que no tengas `ignore-scripts` activado globalmente en npm:
   ```bash
   npm config get ignore-scripts
   ```
   Si devuelve `true`, desactívalo con:
   ```bash
   npm config set ignore-scripts false
   ```
2. Verifica que no tengas la variable de entorno `ELECTRON_SKIP_BINARY_DOWNLOAD` definida en tu sistema.
3. Si actualizaste `electron` o `esbuild` a una versión nueva en npm 12+, aprueba y reconstruye:
   ```bash
   npm install-scripts approve electron esbuild
   npm rebuild electron esbuild
   ```

---

## 3. Avisos `npm warn deprecated` y vulnerabilidades en `npm audit`

### Síntoma
Al ejecutar `npm install` aparecen advertencias de paquetes antiguos (`inflight`, `glob`, `tar`, `rimraf`, `npmlog`) y un reporte de vulnerabilidades en `npm audit`.

### ¿Es normal?
**Sí.** Esos avisos provienen de subdependencias internas de `electron-builder` (dependencia de desarrollo usada únicamente para empaquetar `.exe` y `.dmg`). **No forman parte del código que se ejecuta en la app final.**

- **No ejecutes `npm audit fix --force`**, ya que suele degradar o romper la configuración de `electron-builder`.

---

## 4. Aviso de "desarrollador no verificado" en macOS

Al instalar desde el `.dmg` / `.zip` de GitHub Releases (sin certificado de pago de Apple Developer), macOS puede bloquear el primer arranque mediante Gatekeeper.

### Solución
- **Opción A (UI):** Ve a *Configuración del Sistema → Privacidad y Seguridad* y haz clic en **Abrir de todos modos**.
- **Opción B (Terminal):**
  ```bash
  xattr -cr /Applications/ClipBridge.app
  ```

---

## 5. Windows 11 y Mac M1 no se detectan automáticamente

Si ambos equipos están en el mismo Wi-Fi pero el estado queda en *"Esperando equipo en red local..."*:

1. Confirma que ambos tengan exactamente el **mismo PIN** en **Ajustes** y que hayas pulsado **Guardar nombre y PIN**.
2. En **Windows 11**, verifica en *Firewall de Windows Defender* que ClipBridge / Node tenga permiso en **Redes privadas** (y que tu Wi-Fi no esté marcado como *Red pública*).
3. Si tu router aísla clientes o bloquea mDNS/Bonjour (o si usas **Tailscale** entre redes distintas), copia la dirección `IP:puerto` que aparece en **Ajustes** (por ejemplo `192.168.1.24:45821`) y agrégala en **Conexión manual por IP** en el otro equipo.
