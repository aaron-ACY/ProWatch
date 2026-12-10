#!/usr/bin/env python3
"""
run_training_service.py - Bộ điều phối tác vụ huấn luyện cục bộ siêu nhẹ (Lightweight Task Runner).
Sử dụng 100% thư viện chuẩn (Standard Library) của Python, KHÔNG cần cài đặt thêm FastAPI hay Uvicorn.
Phục vụ kết nối trực tiếp với n8n chạy trên Docker Desktop qua host.docker.internal:5005.
Hỗ trợ chiến lược dữ liệu HYBRID (Baseline 32k + Supabase Cloud).
"""

import http.server
import subprocess
import json
import sys
import os
import shutil
import tempfile
import urllib.request
import urllib.error
from datetime import datetime
from pathlib import Path

# Cấu hình UTF-8 an toàn cho Windows console
if sys.stdout.encoding != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except Exception:
        pass

PORT = 5005
BASE_DIR = Path(__file__).resolve().parent

# Ưu tiên sử dụng python.exe trong môi trường ảo (.venv)
venv_python = BASE_DIR / ".venv" / "Scripts" / "python.exe"
PYTHON_EXE = str(venv_python) if venv_python.exists() else sys.executable

TRAIN_SCRIPT = BASE_DIR / "train_model.py"
METRICS_PATH = BASE_DIR / "artifacts" / "training_metrics.json"
TELEGRAM_CONFIG_PATH = BASE_DIR / "telegram_config.json"


def _load_telegram_config():
    token = os.environ.get("TELEGRAM_BOT_TOKEN") or os.environ.get("BOT_TOKEN") or ""
    chat_id = os.environ.get("TELEGRAM_CHAT_ID") or os.environ.get("CHAT_ID") or ""
    if (not token or not chat_id) and TELEGRAM_CONFIG_PATH.exists():
        try:
            with open(TELEGRAM_CONFIG_PATH, "r", encoding="utf-8") as f:
                cfg = json.load(f)
            if not token:
                token = str(cfg.get("bot_token", "")).strip()
            if not chat_id:
                chat_id = str(cfg.get("chat_id", "")).strip()
        except Exception:
            pass
    if not token or "YOUR_BOT_TOKEN" in token or not chat_id:
        return None, None
    return token, chat_id


def _send_telegram_notification(
    success: bool,
    metrics_data: dict,
    data_mode: str,
    demo_only: bool,
    error_details: str = "",
):
    token, chat_id = _load_telegram_config()
    if not token or not chat_id:
        return False

    now_str = datetime.now().strftime("%H:%M:%S %d/%m/%Y")
    mode_tag = " (Demo Run — Giữ nguyên Model chính)" if demo_only else ""

    if success:
        cfg = metrics_data.get("training_config") or {}
        acc = float(metrics_data.get("test_accuracy") or 0.0)
        acc_pct = f"{acc * 100:.2f}%" if acc <= 1.0 else f"{acc:.2f}%"
        loss = metrics_data.get("test_loss", 0.0)
        macro_f1 = metrics_data.get("macro_f1", 0.0)
        epochs = cfg.get("epochs_trained", 15)
        total_samples = (
            metrics_data.get("total_samples")
            or cfg.get("total_samples")
            or ((cfg.get("train_samples") or 0) + (cfg.get("test_samples") or 0))
            or 32401
        )
        model_id = metrics_data.get("model_id", "HEALTH-RISK-MLP-v1.0")
        text = "\n".join([
            f"🚀 *[PROWATCH MLOPS] HUẤN LUYỆN MÔ HÌNH THÀNH CÔNG!*{mode_tag}",
            "━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
            f"🏷️ *Model ID:* `{model_id}`",
            f"🎯 *Test Accuracy:* *{acc_pct}* (Quality Gate >= 90%)",
            f"📉 *Test Loss:* `{float(loss):.5f}` | *Macro F1:* `{float(macro_f1):.4f}`",
            f"⏱️ *Epochs:* {epochs} | *Samples:* {total_samples:,}",
            f"🧬 *Chiến lược Data:* `{data_mode.upper()}`",
            "📦 *Firmware Target:* Seeed XIAO ESP32-S3 (INT8 TinyML)",
            f"🕒 *Thời gian:* {now_str}",
        ])
    else:
        short_err = (error_details or "Unknown error").strip().splitlines()[-1][:200]
        text = "\n".join([
            f"🚨 *[PROWATCH MLOPS] HUẤN LUYỆN THẤT BẠI!*{mode_tag}",
            "━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
            f"⚠️ *Chi tiết:* `{short_err}`",
            "🛑 *Hành động:* Đã bảo toàn mô hình & firmware hiện tại.",
            f"🕒 *Thời gian:* {now_str}",
        ])

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    req_body = json.dumps({
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "Markdown",
    }).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=req_body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            if 200 <= resp.getcode() < 300:
                print("  -> [Telegram] Đã gửi thông báo kết quả huấn luyện về Telegram!")
                return True
    except Exception as e:
        print(f"  -> [Telegram] Không gửi được thông báo: {e}")
    return False

class TrainingTaskHandler(http.server.BaseHTTPRequestHandler):
    def _send_json_response(self, status_code: int, data: dict):
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8"))

    def do_OPTIONS(self):
        self._send_json_response(200, {"status": "OK"})

    def do_GET(self):
        if self.path in ["/", "/health"]:
            self._send_json_response(200, {
                "status": "ONLINE",
                "service": "ProWatch Local Training Runner",
                "engine": "Python Standard Library http.server (No FastAPI required)",
                "python_executable": PYTHON_EXE,
                "endpoints": {
                    "health": "GET /health",
                    "train": "POST /train"
                }
            })
        else:
            self._send_json_response(404, {"error": "Endpoint not found"})

    def do_POST(self):
        if self.path == "/train":
            content_length = int(self.headers.get("Content-Length", 0))
            body_bytes = self.rfile.read(content_length) if content_length > 0 else b"{}"
            try:
                payload = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
            except Exception:
                payload = {}

            epochs = str(payload.get("epochs", 15))
            batch_size = str(payload.get("batch_size", 32))
            # Mặc định demo_only=True để bảo vệ thư mục artifacts/ gốc khi demo qua n8n/Web/Telegram
            # (chỉ ghi đè artifacts/ khi gửi tường minh "demo_only": false)
            demo_only = bool(payload.get("demo_only", True))
            
            # Mặc định sử dụng chiến lược HYBRID kết hợp Supabase + Dataset
            data_mode = str(payload.get("data_mode", "hybrid"))
            if payload.get("use_supabase") is True and "data_mode" not in payload:
                data_mode = "hybrid"

            print(f"\n[n8n Trigger] Nhận yêu cầu huấn luyện từ n8n:")
            print(f"  -> Chiến lược dữ liệu: {data_mode.upper()} | Epochs: {epochs} | Batch Size: {batch_size} | Demo Only: {demo_only}")
            print(f"  -> Đang thực thi: {TRAIN_SCRIPT.name}...")

            artifacts_dir = BASE_DIR / "artifacts"
            backup_root = None
            backup_artifacts = None
            try:
                if demo_only and artifacts_dir.exists():
                    backup_root = Path(tempfile.mkdtemp(prefix="prowatch_artifacts_bak_"))
                    backup_artifacts = backup_root / "artifacts"
                    shutil.copytree(artifacts_dir, backup_artifacts)

                # Thực thi script huấn luyện Python độc lập
                cmd = [
                    PYTHON_EXE,
                    str(TRAIN_SCRIPT),
                    "--epochs", epochs,
                    "--batch-size", batch_size,
                    "--data-mode", data_mode
                ]
                proc = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    cwd=str(BASE_DIR),
                    encoding="utf-8"
                )

                if proc.returncode == 0 and METRICS_PATH.exists():
                    with open(METRICS_PATH, "r", encoding="utf-8") as f:
                        metrics_data = json.load(f)
                    
                    response_data = {
                        "status": "SUCCESS",
                        "message": f"Quá trình huấn luyện mô hình ({data_mode.upper()}) hoàn thành thành công!",
                        "returncode": proc.returncode,
                        "data_mode": data_mode,
                        "demo_only": demo_only,
                        "metrics": metrics_data
                    }
                    print("  -> Huấn luyện THÀNH CÔNG! Đã phản hồi JSON về cho n8n.")
                    if payload.get("triggered_by") != "telegram_bot" and not payload.get("skip_telegram"):
                        _send_telegram_notification(True, metrics_data, data_mode, demo_only)
                    self._send_json_response(200, response_data)
                else:
                    err_msg = proc.stderr or proc.stdout
                    response_data = {
                        "status": "FAILED",
                        "message": "Huấn luyện gặp lỗi trong quá trình thực thi.",
                        "returncode": proc.returncode,
                        "error_details": err_msg[-1000:] if err_msg else "Unknown execution error"
                    }
                    print("  -> Huấn luyện THẤT BẠI!")
                    if payload.get("triggered_by") != "telegram_bot" and not payload.get("skip_telegram"):
                        _send_telegram_notification(False, {}, data_mode, demo_only, err_msg or "")
                    self._send_json_response(500, response_data)

            except Exception as e:
                self._send_json_response(500, {
                    "status": "ERROR",
                    "message": f"Ngoại lệ hệ thống: {str(e)}"
                })
            finally:
                if demo_only and backup_artifacts and backup_artifacts.exists():
                    try:
                        shutil.copytree(backup_artifacts, artifacts_dir, dirs_exist_ok=True)
                        print("  -> [Demo Only] Đã khôi phục nguyên trạng thư mục artifacts gốc (không ghi đè model chính).")
                    except Exception as restore_err:
                        print(f"  -> [Demo Only] Cảnh báo không thể khôi phục artifacts: {restore_err}")
                if backup_root and backup_root.exists():
                    shutil.rmtree(backup_root, ignore_errors=True)
        else:
            self._send_json_response(404, {"error": "Endpoint not found"})

def run():
    server_address = ("0.0.0.0", PORT)
    httpd = http.server.HTTPServer(server_address, TrainingTaskHandler)
    print("=" * 70)
    print("  PROWATCH LOCAL TRAINING TASK RUNNER (KHÔNG CẦN FASTAPI)")
    print("=" * 70)
    print(f"  Lắng nghe trên: http://0.0.0.0:{PORT}")
    print(f"  Python executable: {PYTHON_EXE}")
    print(f"  n8n kết nối từ Docker qua: http://host.docker.internal:{PORT}/train")
    print("  Sẵn sàng nhận lệnh kích hoạt huấn luyện từ n8n...")
    print("=" * 70)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nĐã dừng task runner.")
        httpd.server_close()

if __name__ == "__main__":
    run()
