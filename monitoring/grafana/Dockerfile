FROM grafana/grafana:13.4.0-ubuntu@sha256:65d9af843625316b85b9cb89aad4c70f12db7238630a1cc7e66a20fc94205855

LABEL org.opencontainers.image.title="LinkForge Hardened Grafana" \
      org.opencontainers.image.description="Security-hardened Grafana for LinkForge monitoring" \
      org.opencontainers.image.version="13.4.0-hardened.1"

USER root

# Apply available Ubuntu security and package updates.
RUN set -eux; \
    apt-get update; \
    apt-cache policy libc6 libc-bin; \
    DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --no-install-recommends; \
    dpkg-query -W libc6 libc-bin; \
    apt-get clean; \
    rm -rf /var/lib/apt/lists/*

# Remove the unused bundled Tempo datasource.
# Preserve the Prometheus datasource.
RUN set -eux; \
    test -d /usr/share/grafana/data/plugins-bundled/tempo; \
    rm -rf /usr/share/grafana/data/plugins-bundled/tempo; \
    test ! -e /usr/share/grafana/data/plugins-bundled/tempo; \
    test -f /usr/share/grafana/data/plugins-bundled/prometheus/plugin.json; \
    test -x /run.sh

# Disable automatic plugin preinstallation and update checks.
ENV GF_PLUGINS_PREINSTALL_DISABLED=true \
    GF_ANALYTICS_REPORTING_ENABLED=false \
    GF_ANALYTICS_CHECK_FOR_UPDATES=false \
    GF_ANALYTICS_CHECK_FOR_PLUGIN_UPDATES=false

# Restore the original non-root Grafana user.
USER 472

WORKDIR /usr/share/grafana

EXPOSE 3000

ENTRYPOINT ["/run.sh"]
