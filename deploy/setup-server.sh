#!/usr/bin/env bash
# Run once on a new Ubuntu server, as the normal user:  bash setup-server.sh
set -euo pipefail
sudo apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
# A little extra memory on disk, for busy moments.
if [ ! -f /swapfile ]; then
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
sudo mkdir -p /opt/apepola
sudo chown "$USER" /opt/apepola
[ -f /opt/apepola/.env ] || install -m 600 /dev/null /opt/apepola/.env
echo "Ready. Log out and in again, then fill in /opt/apepola/.env"
