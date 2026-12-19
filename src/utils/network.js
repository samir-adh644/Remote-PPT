const os = require('os');
const crypto = require('crypto');

/**
 * Classify a network adapter so Wi-Fi (including laptop connected to a phone hotspot),
 * USB Tethering, Windows Mobile Hotspot, Ethernet, and Virtual adapters are labeled accurately.
 */
function classifyInterface(name, address) {
  const lower = name.toLowerCase();

  if (
    lower.includes('vethernet') ||
    lower.includes('wsl') ||
    lower.includes('hyper-v') ||
    lower.includes('virtual') ||
    lower.includes('vmware') ||
    lower.includes('vbox') ||
    lower.includes('docker') ||
    lower.includes('tailscale') ||
    lower.includes('zerotier') ||
    lower.includes('cato') ||
    address.startsWith('192.168.56.') // VirtualBox Host-Only default subnet
  ) {
    return { kind: 'virtual', label: 'Virtual / VPN', isHotspot: false };
  }

  // Windows Mobile Hotspot (Microsoft Wi-Fi Direct Virtual Adapter) creates 192.168.137.1
  if (address.startsWith('192.168.137.') || lower.includes('local area connection*')) {
    return { kind: 'windows-hotspot', label: 'Windows Mobile Hotspot', isHotspot: true };
  }

  // Common Android (192.168.43.x / 192.168.42.x) and iPhone (172.20.10.x) hotspot subnets
  if (
    address.startsWith('192.168.43.') ||
    address.startsWith('192.168.42.') ||
    address.startsWith('172.20.10.')
  ) {
    return { kind: 'mobile-hotspot', label: 'Phone Hotspot / USB Tether', isHotspot: true };
  }

  if (lower.includes('bluetooth')) {
    return { kind: 'bluetooth', label: 'Bluetooth PAN', isHotspot: false };
  }

  if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan')) {
    return { kind: 'wifi', label: 'Wi-Fi / Phone Hotspot', isHotspot: false };
  }

  if (lower.includes('ethernet') || lower.includes('eth') || lower.includes('en0')) {
    return { kind: 'ethernet', label: 'Ethernet / USB', isHotspot: false };
  }

  return { kind: 'lan', label: 'Local Network', isHotspot: false };
}

/**
 * Score a network interface so an active Wi-Fi / Phone Hotspot connection on the laptop
 * always takes priority over an idle Windows Mobile Hotspot (192.168.137.1) or virtual adapters.
 */
function scoreInterface(name, address) {
  const info = classifyInterface(name, address);
  let score = 0;

  if (info.kind === 'mobile-hotspot') score += 75;
  else if (info.kind === 'wifi') score += 65;
  else if (info.kind === 'ethernet') score += 45;
  else if (info.kind === 'windows-hotspot') score += 25;
  else if (info.kind === 'bluetooth') score += 10;
  else if (info.kind === 'virtual') score -= 100;

  // Standard RFC1918 private LAN ranges
  if (address.startsWith('192.168.')) score += 30;
  else if (address.startsWith('10.')) score += 20;
  else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(address)) score += 10;

  // Link-local 169.254.x.x is unusable for LAN sharing
  if (address.startsWith('169.254.')) score -= 200;

  return score;
}

/**
 * Returns sorted candidate LAN IPv4 addresses available on this machine.
 */
function getLanAddresses(interfacesMap = null) {
  const interfaces = interfacesMap || os.networkInterfaces();
  const candidates = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      const family = typeof entry.family === 'string' ? entry.family : String(entry.family);
      if ((family === 'IPv4' || family === '4') && !entry.internal) {
        const meta = classifyInterface(name, entry.address);
        candidates.push({
          interface: name,
          address: entry.address,
          kind: meta.kind,
          label: meta.label,
          isHotspot: meta.isHotspot,
          usable: !entry.address.startsWith('169.254.') && meta.kind !== 'virtual',
          score: scoreInterface(name, entry.address),
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

/**
 * Returns the primary usable LAN/Hotspot IPv4 address or 'localhost' if offline.
 */
function getPrimaryLanIp(interfacesMap = null) {
  const addresses = getLanAddresses(interfacesMap);
  const usable = addresses.find((item) => item.usable);
  return usable ? usable.address : 'localhost';
}

/**
 * Summarizes detected Wi-Fi and hotspot interfaces for UI status badges.
 */
function getHotspotSummary(interfacesMap = null) {
  const addresses = getLanAddresses(interfacesMap).filter((a) => a.usable);
  const windowsHotspot = addresses.find((a) => a.kind === 'windows-hotspot') || null;
  const mobileHotspot = addresses.find((a) => a.kind === 'mobile-hotspot') || null;
  const wifi = addresses.find((a) => a.kind === 'wifi') || null;
  const activeHotspot = mobileHotspot || wifi || windowsHotspot || null;

  return {
    hasWindowsHotspot: Boolean(windowsHotspot),
    hasMobileHotspot: Boolean(mobileHotspot),
    windowsHotspotIp: windowsHotspot ? windowsHotspot.address : null,
    mobileHotspotIp: mobileHotspot ? mobileHotspot.address : null,
    wifiIp: wifi ? wifi.address : null,
    activeHotspotIp: activeHotspot ? activeHotspot.address : null,
    activeHotspotKind: activeHotspot ? activeHotspot.kind : null,
  };
}

/**
 * Generates an easy-to-type 6-character uppercase room code (excluding ambiguous I/O/0/1).
 */
function generateRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

module.exports = {
  classifyInterface,
  getLanAddresses,
  getPrimaryLanIp,
  getHotspotSummary,
  generateRoomCode,
};
