# RemotePPT

A light-green web application for presenting `.pptx`, `.pdf`, and `.docs` / `.docx` / `.doc` files on a **Host** screen and controlling them in real time from a **Controller** device over the same Wi-Fi network or an offline mobile hotspot (zero internet required).

---

## Features

- **Light-Green Botanical UI** designed for desktop presentation screens (Host) and mobile remotes (Controller).
- **Multi-Format Document & Slide Viewer:**
  - **`.pptx`**: Renders slides, shapes, backgrounds, gradients, images, tables, multi-level bullets, and speaker notes natively in the browser.
  - **`.pdf`**: Renders crisp high-DPI pages locally using bundled `pdfjs-dist` (works 100% offline).
  - **`.docs` / `.docx` / `.doc`**: Converts Word documents with `mammoth` and supports both **Paginated** (Next/Previous page flipping) and **Scroll** modes.
- **Laser Pointer & Edit Touchpad:**
  - **Point**: Live red laser dot on the Host presentation screen.
  - **Highlight**: Draw translucent yellow highlights from the Controller touchpad onto the Host screen (saved per slide/page).
  - **Erase & Clear**: Drag over highlights to erase specific areas or tap **Clear** to remove all highlights on the current slide/page.

---

## Two Modes of Operation

### 1. Host Mode (`/host`)
Run on the laptop or computer connected to the projector/display:
- Drag and drop or browse to open `.pptx`, `.pdf`, `.docx`, `.doc`, or `.docs` files.
- Displays a unique **6-character Room Code**, **QR Code**, **Network/Hotspot Adapter Switcher**, and short Controller URL.
- Shows slide/page thumbnails, speaker notes, zoom controls, blackout screen (`B`), and fullscreen toggle (`F`).

### 2. Controller Mode (`/controller` or `/c`)
Run on a phone, tablet, or secondary laptop on the same network:
- Auto-connects when one Host session is active (via `/c`), or joins via QR scan / Room Code.
- Provides large **Previous** / **Next** buttons, **First / Last**, **Jump #** slide/page grid, **Zoom +/-**, **Blackout**, **Fullscreen**, **Doc Mode** toggle, live **Speaker Notes**, and the **Laser Pointer & Edit Touchpad** (**Point**, **Highlight**, **Erase**, **Clear**).

---

## Two Ways to Connect Host and Controller

RemotePPT serves all scripts, styles, PDF.js assets, QR codes, and WebSockets directly from the Host machine — **no external internet connection is required**.

### Connection Mode A: Same Wi-Fi Router / Local Network
1. Connect both your Host laptop and your Controller phone/tablet to the same Wi-Fi network.
2. Start the server on the Host laptop:
   ```powershell
   npm.cmd install
   npm.cmd start
   ```
3. Open `http://localhost:3000/host` on the laptop and load your file.
4. Scan the QR code on `/host` or open `http://<LAN-IP>:3000/c` in your phone's browser.

### Connection Mode B: No-Internet Mobile Hotspot (Offline Presentation)
When there is no Wi-Fi router or internet connection available:

1. **Phone:** Turn on **Mobile Hotspot** (Mobile Data can remain **OFF**).
2. **Laptop:** Connect your laptop's Wi-Fi to the phone's hotspot *(Windows may show "No internet, secured" — this is normal)*.
3. **One-time Windows Firewall Setup (Included `.bat` Script):**
   Windows treats a no-internet hotspot as a **Public** network and blocks incoming connections on port `3000` by default. Run [`allow-hotspot-firewall.bat`](allow-hotspot-firewall.bat) once (accepting the Administrator prompt) to allow TCP port `3000` on all network profiles:
   ```bat
   @echo off
   echo Adding Windows Firewall inbound rule for RemotePPT (TCP Port 3000 on Private and Public networks)...
   net session >nul 2>&1
   if %errorlevel% neq 0 (
       echo Requesting Administrator permission...
       powershell -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
       exit /b
   )
   netsh advfirewall firewall delete rule name="RemotePPT Port 3000" >nul 2>&1
   netsh advfirewall firewall add rule name="RemotePPT Port 3000" dir=in action=allow protocol=TCP localport=3000 profile=any
   ```
4. **Laptop:** Start the server (`npm.cmd start`) and open `http://localhost:3000/host`. Click **Refresh** in the Host sidebar if needed so the dropdown selects your **Wi-Fi / Phone Hotspot** IP (instead of virtual or idle adapters).
5. **Phone Browser (Chrome/Safari):** Type the exact `http://<Wi-Fi-IP>:3000/c` URL shown in the Host panel (**always include `http://`** so the phone opens it locally instead of trying to search online). It will auto-connect to your Host session.
   > **USB Fallback:** If your phone carrier blocks hotspot client routing, connect the phone via USB cable, enable **USB Tethering** (with Mobile Data OFF), click **Refresh** in `/host`, and open the `Phone Hotspot / USB Tether` `http://.../c` URL on your phone.

---

## Quick Start & Tests

```powershell
# Install dependencies
npm.cmd install

# Start the server (Host at /host, Controller at /controller or /c)
npm.cmd start

# Run automated parser, hotspot, and WebSocket sync tests
npm.cmd test
```

Ready-to-test sample files are included in `samples/` (`demo-presentation.pptx`, `demo-document.pdf`, `demo-notes.docx`, and `demo-notes.docs`).
