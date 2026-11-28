/**
 * ELDO Local HTTPS / Self-Signed TLS Certificate Generator
 * Zero external npm dependencies · Node.js 20+
 *
 * Generates and caches a local X.509 certificate with Subject Alternative Names (SAN)
 * covering localhost, 127.0.0.1, and all detected LAN IPv4 addresses so smartphones on
 * Wi-Fi can open `https://<LAN-IP>:8765` with full `getUserMedia` (mic) & PWA support.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { ensureAssistantWorkspace } from "./eldo-assistant.mjs";

function findOpenSsl() {
  const candidates = [
    process.env.ELDO_OPENSSL_BIN,
    "openssl",
    "C:\\Program Files\\Git\\usr\\bin\\openssl.exe",
    "C:\\Program Files (x86)\\Git\\usr\\bin\\openssl.exe",
  ].filter(Boolean);
  for (const bin of candidates) {
    if (bin.includes("\\") && !existsSync(bin)) continue;
    const res = spawnSync(bin, ["version"], { encoding: "utf8", timeout: 4000, windowsHide: true });
    if (res.status === 0) return bin;
  }
  return null;
}

function findPython() {
  for (const bin of [process.env.ELDO_PYTHON, "python", "python3", "py"].filter(Boolean)) {
    const res = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 4000, windowsHide: true });
    if (res.status === 0) return bin;
  }
  return null;
}

function generateWithOpenSsl(opensslBin, keyPath, certPath, lanIps) {
  const sanEntries = ["DNS:localhost", "IP:127.0.0.1", ...lanIps.map((ip) => `IP:${ip}`)];
  const uniqueSan = [...new Set(sanEntries)].join(",");
  const res = spawnSync(
    opensslBin,
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-sha256",
      "-days",
      "365",
      "-nodes",
      "-keyout",
      keyPath,
      "-out",
      certPath,
      "-subj",
      "/CN=ELDO Local Mobile PWA",
      "-addext",
      `subjectAltName=${uniqueSan}`,
    ],
    { encoding: "utf8", timeout: 15000, windowsHide: true },
  );
  if (res.status !== 0) {
    throw new Error(res.stderr || res.stdout || "openssl failed");
  }
  return "openssl";
}

function generateWithPythonCryptography(pythonBin, keyPath, certPath, lanIps) {
  const pyCode = `
import datetime, ipaddress, json, sys
from cryptography import x509
from cryptography.x509.oid import NameOID
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa

key_path, cert_path, ips_json = sys.argv[1], sys.argv[2], sys.argv[3]
ips = json.loads(ips_json)

key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
subject = issuer = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "ELDO Local Mobile PWA")])
sans = [x509.DNSName("localhost"), x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]
seen = {"127.0.0.1"}
for ip in ips:
    if ip not in seen:
        try:
            sans.append(x509.IPAddress(ipaddress.ip_address(ip)))
            seen.add(ip)
        except Exception:
            pass

now = datetime.datetime.now(datetime.timezone.utc)
cert = (
    x509.CertificateBuilder()
    .subject_name(subject)
    .issuer_name(issuer)
    .public_key(key.public_key())
    .serial_number(x509.random_serial_number())
    .not_valid_before(now - datetime.timedelta(minutes=5))
    .not_valid_after(now + datetime.timedelta(days=365))
    .add_extension(x509.SubjectAlternativeName(sans), critical=False)
    .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
    .sign(key, hashes.SHA256())
)

with open(key_path, "wb") as f:
    f.write(key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.TraditionalOpenSSL,
        encryption_algorithm=serialization.NoEncryption(),
    ))
with open(cert_path, "wb") as f:
    f.write(cert.public_bytes(serialization.Encoding.PEM))
print("OK")
`;
  const res = spawnSync(pythonBin, ["-c", pyCode, keyPath, certPath, JSON.stringify(lanIps)], {
    encoding: "utf8",
    timeout: 20000,
    windowsHide: true,
  });
  if (res.status !== 0) {
    throw new Error(res.stderr || res.stdout || "python cryptography failed");
  }
  return "python-cryptography";
}

/**
 * Ensure a local TLS key/cert pair exists for HTTPS Mobile PWA serving.
 * If custom `certPath` and `keyPath` are provided and exist, loads them directly.
 */
export function ensureLocalTlsCert({
  certDir,
  certPath: customCert = null,
  keyPath: customKey = null,
  lanIps = [],
  force = false,
  assistantHome,
  connectAiHome,
} = {}) {
  if (customCert && customKey && existsSync(customCert) && existsSync(customKey)) {
    return {
      ok: true,
      reused: true,
      generator: "custom",
      certPath: customCert,
      keyPath: customKey,
      cert: readFileSync(customCert, "utf8"),
      key: readFileSync(customKey, "utf8"),
    };
  }

  const ws = ensureAssistantWorkspace({ assistantHome, connectAiHome });
  const dir = certDir || join(ws.dir, "tls");
  mkdirSync(dir, { recursive: true });
  const keyPath = join(dir, "eldo-local.key");
  const certPath = join(dir, "eldo-local.crt");
  const metaPath = join(dir, "eldo-local.json");
  const normalizedIps = [...new Set((lanIps || []).map((x) => (typeof x === "string" ? x : x?.address)).filter(Boolean))].sort();

  if (!force && existsSync(keyPath) && existsSync(certPath) && existsSync(metaPath)) {
    try {
      const meta = JSON.parse(readFileSync(metaPath, "utf8"));
      const sameIps = JSON.stringify(meta.lanIps || []) === JSON.stringify(normalizedIps);
      const ageDays = (Date.now() - Date.parse(meta.createdAt || 0)) / 86400000;
      if (sameIps && ageDays < 300) {
        return {
          ok: true,
          reused: true,
          generator: meta.generator || "cached",
          certPath,
          keyPath,
          lanIps: normalizedIps,
          cert: readFileSync(certPath, "utf8"),
          key: readFileSync(keyPath, "utf8"),
        };
      }
    } catch {}
  }

  const errors = [];
  let generator = null;

  const opensslBin = findOpenSsl();
  if (opensslBin) {
    try {
      generator = generateWithOpenSsl(opensslBin, keyPath, certPath, normalizedIps);
    } catch (err) {
      errors.push(`openssl: ${err.message}`);
    }
  }

  if (!generator) {
    const pyBin = findPython();
    if (pyBin) {
      try {
        generator = generateWithPythonCryptography(pyBin, keyPath, certPath, normalizedIps);
      } catch (err) {
        errors.push(`python-cryptography: ${err.message}`);
      }
    }
  }

  if (!generator) {
    throw new Error(
      `Could not generate local HTTPS certificate (${errors.join("; ") || "neither openssl nor python cryptography found"}). ` +
        `Provide --tls-cert and --tls-key or install openssl / python cryptography.`,
    );
  }

  try {
    chmodSync(keyPath, 0o600);
  } catch {}
  writeFileSync(
    metaPath,
    JSON.stringify({ generator, lanIps: normalizedIps, createdAt: new Date().toISOString() }, null, 2) + "\n",
    "utf8",
  );

  return {
    ok: true,
    reused: false,
    generator,
    certPath,
    keyPath,
    lanIps: normalizedIps,
    cert: readFileSync(certPath, "utf8"),
    key: readFileSync(keyPath, "utf8"),
  };
}
