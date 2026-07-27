# Codex Usage Monitor

Dashboard lokal dan read-only untuk memonitor penggunaan Codex CLI tanpa proxy, tanpa mengganti provider/model, dan tanpa API key.

> [!IMPORTANT]
> Ini proyek komunitas independen, bukan produk resmi dan tidak berafiliasi dengan OpenAI.

## Fitur

- Input, cached input, output, dan reasoning token
- Pengelompokan berdasarkan model dan sesi
- Rentang Today, 24h, 7d, 30d, dan All
- Event limit Codex terbaru yang tersedia di metadata sesi
- Estimasi biaya setara API
- Recent request tanpa isi prompt atau jawaban

## Privasi

Server hanya bind ke `127.0.0.1` secara default dan tidak mengirim telemetry.

Data dibaca dari:

- `${CODEX_HOME:-~/.codex}/sessions/**/*.jsonl`
- `${CODEX_HOME:-~/.codex}/archived_sessions/**/*.jsonl`

Parser hanya mengambil metadata sesi dan event penghitung token. Jangan upload file sesi Codex asli ke issue publik karena file tersebut dapat berisi percakapan.

## Menjalankan dari source

Butuh Node.js 20 atau lebih baru.

```bash
npm test
npm start
```

Buka <http://127.0.0.1:4319>.

## Instalasi desktop Linux

```bash
./scripts/install-linux.sh
```

Installer menambahkan menu aplikasi dan autostart saat login. Browser tidak dibuka otomatis saat login.

Untuk menghapus:

```bash
./scripts/uninstall-linux.sh
```

## Tentang biaya

Angka biaya adalah estimasi setara API, bukan tagihan ChatGPT Plus/Pro. Estimasi belum memasukkan cache-write, biaya tool, Priority processing, diskon Batch, pajak, kredit, atau harga kontrak khusus.

## Pengembangan

```bash
npm test
npm run check
```

Lihat [CONTRIBUTING.md](CONTRIBUTING.md) dan [SECURITY.md](SECURITY.md).

Lisensi: MIT.
