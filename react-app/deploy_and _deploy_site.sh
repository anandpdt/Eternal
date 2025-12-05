#!/usr/bin/env bash
set -euo pipefail

# ---------------------------
# Configuration (change if needed)
# ---------------------------
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVER_DIR="$PROJECT_DIR/server"
REACT_DIR="$PROJECT_DIR/react-app"
QR_DIR="$PROJECT_DIR/qr_data"
NODE_SETUP_URL="https://deb.nodesource.com/setup_lts.x"

# default env (can override by exporting before running)
: "${PORT:=5000}"
: "${DATA_FOLDER:=$QR_DIR}"
: "${SERVICE_NAME:=inventory-server}"

echo
echo "PROJECT_DIR: $PROJECT_DIR"
echo "SERVER_DIR:  $SERVER_DIR"
echo "REACT_DIR:   $REACT_DIR"
echo "DATA_FOLDER: $DATA_FOLDER"
echo "PORT:        $PORT"
echo

# Must be run with sudo because we will install packages, write /etc/systemd, and copy to /var/www/html
if [ "$EUID" -ne 0 ]; then
  echo "This script needs to run with sudo. Re-running with sudo..."
  exec sudo bash "$0" "$@"
fi

# ---------------------------
# 1) Update apt and install prerequisites
# ---------------------------
echo "==> Updating apt and installing prerequisites..."
apt-get update -y
apt-get install -y curl ca-certificates gnupg lsb-release build-essential

# ---------------------------
# 2) Install Node (LTS) if missing
# ---------------------------
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "==> Node.js not found. Installing Node LTS..."
  curl -fsSL $NODE_SETUP_URL | bash -
  apt-get install -y nodejs
else
  echo "==> Node is already installed: $(node -v)"
fi

# ---------------------------
# 3) Install nginx if missing
# ---------------------------
if ! command -v nginx >/dev/null 2>&1; then
  echo "==> Installing nginx..."
  apt-get install -y nginx
else
  echo "==> nginx already installed: $(nginx -v 2>&1)"
fi

# ---------------------------
# 4) Build React app (production)
#    - Install deps
#    - Ensure tailwind output exists (safety)
#    - Build CRA production bundle
# ---------------------------
echo "==> Building React app (production)..."
if [ ! -d "$REACT_DIR" ]; then
  echo "ERROR: react-app folder not found at $REACT_DIR"
  exit 1
fi

cd "$REACT_DIR"

# install deps
echo "--> Installing react-app dependencies (may take a few minutes)..."
npm ci --no-audit --no-fund

# Build Tailwind one-shot so we are safe (if your project uses the generated tailwind.output.css)
if [ -f "src/index.css" ]; then
  echo "--> Building Tailwind output (safety step)..."
  npx tailwindcss -i ./src/index.css -o ./src/tailwind.output.css --minify || true
fi

# Production build
echo "--> Running npm run build..."
npm run build

# ---------------------------
# 5) Deploy build to /var/www/html
# ---------------------------
echo "==> Deploying build to /var/www/html (nginx default)"
BUILD_DIR="$REACT_DIR/build"
if [ ! -d "$BUILD_DIR" ]; then
  echo "ERROR: React build not found at $BUILD_DIR"
  exit 1
fi

# backup existing web root if any
if [ -d /var/www/html ]; then
  BACKUP_DIR="/var/www/html_backup_$(date +%s)"
  echo "--> Backing up existing /var/www/html to $BACKUP_DIR"
  mv /var/www/html "$BACKUP_DIR" || true
fi

mkdir -p /var/www/html
cp -r "$BUILD_DIR"/* /var/www/html/
chown -R www-data:www-data /var/www/html
chmod -R 755 /var/www/html

# reload nginx to pick up new files
systemctl restart nginx || true

# ---------------------------
# 6) Install & start SSE server as systemd service
# ---------------------------
echo "==> Installing SSE server as a systemd service ($SERVICE_NAME.service)"

if [ ! -d "$SERVER_DIR" ]; then
  echo "ERROR: server folder not found at $SERVER_DIR"
  exit 1
fi

cd "$SERVER_DIR"
echo "--> Installing server dependencies..."
npm ci --no-audit --no-fund

# create systemd service file
SERVICE_PATH="/etc/systemd/system/${SERVICE_NAME}.service"
cat > "$SERVICE_PATH" <<EOF
[Unit]
Description=Inventory SSE Server
After=network.target

[Service]
Type=simple
WorkingDirectory=$SERVER_DIR
Environment=DATA_FOLDER=$DATA_FOLDER
Environment=PORT=$PORT
ExecStart=/usr/bin/node $SERVER_DIR/server-sse.js
Restart=on-failure
RestartSec=5
User=www-data
Group=www-data

[Install]
WantedBy=multi-user.target
EOF

# create DATA_FOLDER if missing and ensure ownership
mkdir -p "$DATA_FOLDER"
chown -R www-data:www-data "$DATA_FOLDER"

# reload systemd, enable and start service
systemctl daemon-reload
systemctl enable --now "${SERVICE_NAME}.service"

sleep 1
echo "--> Service status:"
systemctl status --no-pager "${SERVICE_NAME}.service" || true

# ---------------------------
# 7) Firewall (optional) — open port 80 & 5000 with ufw if available
# ---------------------------
if command -v ufw >/dev/null 2>&1; then
  echo "==> Configuring ufw (if installed) to allow HTTP and PORT=$PORT"
  ufw allow 80/tcp || true
  ufw allow "$PORT"/tcp || true
fi

# ---------------------------
# 8) Done
# ---------------------------
echo
echo "======================================"
echo "DEPLOY COMPLETE"
echo "React site: http://$(hostname -I | awk '{print $1}')/"
echo "SSE API:    http://$(hostname -I | awk '{print $1}'):$PORT"
echo "systemd service: ${SERVICE_NAME}.service"
echo "Data folder: $DATA_FOLDER"
echo "======================================"
echo
