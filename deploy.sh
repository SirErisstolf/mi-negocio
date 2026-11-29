#!/bin/bash
# Deploys mi-negocio to cPanel over FTP (same approach as cad-pelequen).
# IMPORTANT: the server's data/ folder (all businesses' CSV files) is NEVER uploaded,
# deleted or overwritten by this script. Back it up from cPanel before risky changes.
set -e

if [ ! -f .ftpconfig ]; then
  echo "Error: .ftpconfig not found. Copy .ftpconfig.example to .ftpconfig and fill it in."
  exit 1
fi
source .ftpconfig

echo "Running tests before deploying..."
npm test >/dev/null || { echo "❌ Tests failed. Not deploying."; exit 1; }

echo "🚀 Deploying mi-negocio to $FTP_HOST$FTP_REMOTE_PATH ..."
SCRIPT=$(mktemp)
RESTART=$(mktemp)
date > "$RESTART"   # fresh timestamp so Passenger/LiteSpeed notices the restart
cat > "$SCRIPT" << LFTP
set ftp:ssl-allow yes
set ssl:verify-certificate no
set net:timeout 15
set net:max-retries 2
open -u "$FTP_USER","$FTP_PASS" "$FTP_HOST"
cd "$FTP_REMOTE_PATH" || exit 1
mirror --reverse --delete --verbose --exclude-glob .DS_Store ./server ./server
mirror --reverse --delete --verbose --exclude-glob .DS_Store ./public ./public
mirror --reverse --verbose ./scripts ./scripts
put app.js
put package.json
put package-lock.json
mkdir -p -f tmp
put "$RESTART" -o tmp/restart.txt
bye
LFTP

lftp -f "$SCRIPT"; STATUS=$?
rm -f "$SCRIPT" "$RESTART"
if [ $STATUS -eq 0 ]; then
  echo "✅ Uploaded. If dependencies changed, run 'npm install' from cPanel's Node.js app page, then restart the app."
  echo "   Check: curl -s \$BASE_URL/api/health   → {\"status\":\"ok\",\"db\":\"ok\"}"
else
  echo "❌ Deploy failed"; exit 1
fi
