FROM jenkins/jenkins:lts

USER root

# Install Docker CLI
COPY --from=docker:cli /usr/local/bin/docker /usr/local/bin/docker

# Install Docker Compose plugin
COPY --from=docker:cli /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose

# Install Docker Buildx plugin
COPY --from=docker:cli /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx

# Switch back to non-root Jenkins user
USER jenkins