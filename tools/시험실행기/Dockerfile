# 자동 시험(.github/workflows)을 일꾼 서버에서 돌리는 상자. GitHub의 ubuntu-24.04 실행기에 맞춘다.
# 상자 안에서만 돌므로 서버의 다른 작업과 로그인 자리는 보이지 않는다. 세우는 법은 docs/_ops/자체러너_세우기.md.
FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8 LC_ALL=C.UTF-8 TZ=UTC
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl gnupg software-properties-common \
 && add-apt-repository -y ppa:git-core/ppa \
 && curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/google-chrome.gpg \
 && echo 'deb [arch=amd64 signed-by=/usr/share/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main' > /etc/apt/sources.list.d/google-chrome.list \
 && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /usr/share/keyrings/githubcli.gpg \
 && echo 'deb [arch=amd64 signed-by=/usr/share/keyrings/githubcli.gpg] https://cli.github.com/packages stable main' > /etc/apt/sources.list.d/github-cli.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends \
      sudo git git-lfs gh openssh-client lsb-release jq zip unzip zstd xz-utils bzip2 rsync file acl attr procps psmisc lsof iproute2 netcat-openbsd bc time tzdata gettext \
      build-essential pkg-config cmake libssl-dev perl openssl sqlite3 python3 python3-dev python3-pip python3-venv \
      xvfb xauth x11-utils ffmpeg fonts-liberation fonts-noto-color-emoji google-chrome-stable \
 && rm -rf /var/lib/apt/lists/*
# 호스팅 실행기와 같은 사용자 번호다. 시험이 sudo apt-get을 부른다(tools/ci-install-ffmpeg.sh).
RUN useradd -m -u 1001 -s /bin/bash runner \
 && echo 'runner ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/runner && chmod 440 /etc/sudoers.d/runner \
 && install -d -o runner -g runner /opt/hostedtoolcache /home/runner/work /home/runner/actions-runner
ARG RUNNER_VERSION=2.339.1
ARG RUNNER_SHA256=54f810059f43463d2caf9d57fec2fc04fab8f57fd207c6d77be57ff7f07ba11f
RUN curl -fsSL -o /tmp/runner.tgz "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-x64-${RUNNER_VERSION}.tar.gz" \
 && echo "${RUNNER_SHA256}  /tmp/runner.tgz" | sha256sum -c - \
 && tar xzf /tmp/runner.tgz -C /home/runner/actions-runner && rm /tmp/runner.tgz \
 && chown -R runner:runner /home/runner/actions-runner \
 && apt-get update && /home/runner/actions-runner/bin/installdependencies.sh && rm -rf /var/lib/apt/lists/*
COPY start.sh clean.sh /opt/synk-ci/
RUN chmod 755 /opt/synk-ci/*.sh
USER runner
WORKDIR /home/runner
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal -c clippy,rustfmt
ENV PATH=/home/runner/.cargo/bin:/home/runner/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    ImageOS=ubuntu24 RUNNER_TOOL_CACHE=/opt/hostedtoolcache AGENT_TOOLSDIRECTORY=/opt/hostedtoolcache \
    ACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/synk-ci/clean.sh ACTIONS_RUNNER_HOOK_JOB_COMPLETED=/opt/synk-ci/clean.sh
ENTRYPOINT ["/opt/synk-ci/start.sh"]
