#!/usr/bin/env bash
# Sets up a self-hosted GitHub Actions runner for Tech-Sangi/Hisaab in Ubuntu 24.04 (WSL or a Linux box), so CI keeps
# running when the organization's free Actions minutes are used up. Jobs move to it only while the repository
# variable CI_RUNNER is "self-hosted"; delete that variable to go back to GitHub's runners.
#
# Run inside Ubuntu as your normal user (it asks for your sudo password once):
#   RUNNER_TOKEN=<registration token> bash scripts/self_hosted_runner.sh
# A registration token comes from Settings > Actions > Runners > New self-hosted runner, or
#   gh api -X POST repos/Tech-Sangi/Hisaab/actions/runners/registration-token -q .token
# It expires after an hour and is only used to register; don't commit or share it.
set -euo pipefail
: "${RUNNER_TOKEN:?set RUNNER_TOKEN to a registration token}"
REPO_URL=https://github.com/Tech-Sangi/Hisaab
DIR="$HOME/actions-runner"

# Docker (for the Postgres service container), the AWS CLI (staging deploy) and build basics.
sudo apt-get update -qq
sudo apt-get install -y -qq ca-certificates curl unzip git jq build-essential docker.io
sudo usermod -aG docker "$USER"
sudo systemctl enable --now docker
if ! command -v aws >/dev/null; then
  curl -fsSL https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip -o /tmp/awscli.zip
  unzip -q -o /tmp/awscli.zip -d /tmp && sudo /tmp/aws/install && rm -rf /tmp/aws /tmp/awscli.zip
fi

# Jobs install system packages (Playwright's browser libraries, the Postgres client for backups) with sudo, so let
# the runner run apt without a password, and nothing else.
echo "$USER ALL=(root) NOPASSWD: /usr/bin/apt-get, /usr/bin/apt, /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh" \
  | sudo tee /etc/sudoers.d/actions-runner >/dev/null
sudo chmod 440 /etc/sudoers.d/actions-runner

# The runner itself, latest release, registered to this repository and started as a service.
mkdir -p "$DIR" && cd "$DIR"
if [ ! -f config.sh ]; then
  version=$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r .tag_name | sed 's/^v//')
  curl -fsSL "https://github.com/actions/runner/releases/download/v${version}/actions-runner-linux-x64-${version}.tar.gz" | tar xz
fi
./config.sh --unattended --replace --url "$REPO_URL" --token "$RUNNER_TOKEN" \
  --name "$(hostname)-hisaab" --labels self-hosted,linux,x64
sudo ./svc.sh install "$USER"
sudo ./svc.sh start
echo "Runner installed and started. Check it under Settings > Actions > Runners."

# CI skips Playwright's --with-deps on self-hosted runners (it needs unrestricted sudo), so install Chromium's system
# libraries here once. Rerun this line after a Playwright upgrade if browser tests fail to launch.
sudo apt-get install -y -qq libnss3 libnspr4 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libxkbcommon0 \
  libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libpango-1.0-0 libcairo2 libasound2t64 fonts-liberation \
  fonts-noto-color-emoji fonts-freefont-ttf > /dev/null
