FROM jenkins/jenkins:lts

USER root

# Install Docker CLI and Docker Compose plugin
COPY --from=docker:cli /usr/local/bin/docker /usr/local/bin/docker

COPY --from=docker:cli /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose

# Switch back to non-root Jenkins user
USER jenkins