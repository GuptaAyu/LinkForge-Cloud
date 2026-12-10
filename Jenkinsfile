pipeline {
    agent { label 'built-in' }

    options {
        timestamps()
        disableConcurrentBuilds()
        skipDefaultCheckout(true)
        timeout(time: 30, unit: 'MINUTES')
        copyArtifactPermission('LinkForge-CD')
    }

    environment {
        SOURCE_REPO = '/var/jenkins_home/local-repos/linkforge-ci.bundle'
        SOURCE_BRANCH = 'feature/reliable-analytics'
        DOCKER_BUILDKIT = '1'
        TRIVY_IMAGE = 'aquasec/trivy:0.77.0'
    }

    stages {

        stage('Checkout Source Code') {
            steps {
                deleteDir()

                sh '''
                    set -e

                    echo "Checking out branch: $SOURCE_BRANCH"

                    git clone --branch "$SOURCE_BRANCH" "$SOURCE_REPO" .

                    git log -1 --oneline
                '''
            }
        }

        stage('Backend Tests') {
            steps {
                sh '''
                    set -e

                    git archive HEAD | docker run --rm -i \
                        -w /app \
                        -e DATABASE_URL=sqlite+aiosqlite:///:memory: \
                        -e REDIS_URL=redis://127.0.0.1:16379/0 \
                        -e ENVIRONMENT=testing \
                        -e SECRET_KEY=ci-testing-only-not-for-production \
                        -e DEBUG=false \
                        python:3.12-slim \
                        sh -c '
                            set -e

                            tar -xf -

                            pip install -r requirements-dev.txt

                            python -m compileall -q app tests integration_tests

                            python -m pytest -v --tb=short
                        '
                '''
            }
        }

        stage('Backend Security Audit') {
            steps {
                sh '''
                    set -e

                    git archive HEAD | docker run --rm -i \
                        -w /app \
                        python:3.12-slim \
                        sh -c '
                            set -e

                            tar -xf -

                            pip install pip-audit

                            pip-audit -r requirements.txt

                            pip-audit -r requirements-dev.txt
                        '
                '''
            }
        }

        stage('Frontend Security Audit') {
            steps {
                sh '''
                    set -e

                    git archive HEAD frontend | docker run --rm -i \
                        -w /app \
                        node:22-alpine \
                        sh -c '
                            set -e

                            tar -xf -

                            cd frontend

                            npm ci

                            npm audit --audit-level=low
                        '
                '''
            }
        }

        stage('Frontend Production Build') {
            steps {
                sh '''
                    set -e

                    git archive HEAD frontend | docker run --rm -i \
                        -w /app \
                        -e VITE_API_BASE_URL=/api-proxy \
                        node:22-alpine \
                        sh -c '
                            set -e

                            tar -xf -

                            cd frontend

                            npm ci

                            npm run build

                            test -f dist/index.html
                        '
                '''
            }
        }

        stage('Build Backend Docker Image') {
            steps {
                sh '''
                    set -e

                    COMMIT_ID=$(git rev-parse --short=12 HEAD)-b${BUILD_NUMBER}

                    echo "Building backend image: $COMMIT_ID"

                    docker build --pull --no-cache \
                        -t linkforge-api:$COMMIT_ID \
                        .

                    echo "Backend image will also be used by analytics workers."
                '''
            }
        }

        stage('Build Frontend Docker Image') {
            steps {
                sh '''
                    set -e

                    COMMIT_ID=$(git rev-parse --short=12 HEAD)-b${BUILD_NUMBER}

                    echo "Building frontend image: $COMMIT_ID"

                    docker build --pull --no-cache \
                        --build-arg VITE_API_BASE_URL=/api-proxy \
                        -t linkforge-frontend:$COMMIT_ID \
                        ./frontend
                '''
            }
        }

        stage('Trivy Image Security Scan') {
            steps {
                sh '''
                    set -e

                    COMMIT_ID=$(git rev-parse --short=12 HEAD)-b${BUILD_NUMBER}

                    docker volume create trivy_cache

                    scan_image() {
                        docker run --rm \
                            -v /var/run/docker.sock:/var/run/docker.sock \
                            -v trivy_cache:/root/.cache/trivy \
                            "$TRIVY_IMAGE" image \
                            --image-src docker \
                            --scanners vuln \
                            --no-progress \
                            --timeout 10m \
                            "$@"
                    }

                    FAILED=0

                    for IMAGE in \
                        "linkforge-api:$COMMIT_ID" \
                        "linkforge-frontend:$COMMIT_ID"
                    do
                        echo "========================================"
                        echo "Scanning image: $IMAGE"
                        echo "========================================"

                        echo "Generating vulnerability report..."

                        scan_image \
                            --severity HIGH,CRITICAL \
                            --exit-code 0 \
                            "$IMAGE"

                        echo "Checking for critical vulnerabilities..."

                        if ! scan_image \
                            --severity CRITICAL \
                            --exit-code 1 \
                            "$IMAGE"
                        then
                            echo "Critical security gate failed."
                            FAILED=1
                        fi

                        echo "Checking for fixable vulnerabilities..."

                        if ! scan_image \
                            --severity HIGH,CRITICAL \
                            --ignore-unfixed \
                            --exit-code 1 \
                            "$IMAGE"
                        then
                            echo "Fixable vulnerability gate failed."
                            FAILED=1
                        fi
                    done

                    if [ "$FAILED" -ne 0 ]; then
                        echo "Docker image security checks failed."
                        exit 1
                    fi

                    echo "Both Docker images passed the security gates."
                '''
            }
        }

        stage('Container Integration Tests') {
            steps {
                sh '''
                    set -e

                    IMAGE_TAG=$(git rev-parse --short=12 HEAD)-b${BUILD_NUMBER}
                    export IMAGE_TAG

                    CI_PROJECT="linkforge-ci-${BUILD_NUMBER}"

                    compose_ci() {
                        docker compose \
                            -f docker-compose.ci.yml \
                            -p "$CI_PROJECT" "$@"
                    }

                    cleanup() {
                        RESULT=$?
                        trap - EXIT

                        if [ "$RESULT" -ne 0 ]; then

                            echo "Integration tests failed. Collecting logs..."

                            compose_ci ps -a || true

                            compose_ci logs --no-color || true

                        fi

                        echo "Cleaning up CI environment..."

                        if ! compose_ci down -v --remove-orphans; then

                            if [ "$RESULT" -eq 0 ]; then
                                RESULT=1
                            fi

                        fi

                        exit "$RESULT"
                    }

                    trap cleanup EXIT

                    echo "Validating CI configuration..."

                    compose_ci config --quiet

                    echo "Starting isolated CI environment..."

                    compose_ci up -d \
                        --scale analytics-worker=2 \
                        --wait \
                        --wait-timeout 120

                    echo "Checking container status..."

                    compose_ci ps -a

                    echo "Verifying analytics worker replicas..."

                    WORKER_COUNT=$(compose_ci ps \
                        --status running \
                        -q analytics-worker | wc -l)

                    if [ "$WORKER_COUNT" -ne 2 ]; then

                        echo "Expected 2 running analytics workers."
                        echo "Actual worker count: $WORKER_COUNT"

                        exit 1

                    fi

                    echo "Both analytics worker containers are running."

                    echo "========================================"
                    echo "Running application smoke tests..."
                    echo "========================================"

                    compose_ci exec -T api python - \
                        < integration_tests/smoke_test.py

                    echo "========================================"
                    echo "Running analytics integration tests..."
                    echo "========================================"

                    compose_ci exec -T api python - \
                        < integration_tests/analytics_test.py

                    echo "========================================"
                    echo "Running monitoring integration tests..."
                    echo "========================================"

                    compose_ci exec -T api python - \
                        < integration_tests/metrics_test.py

                    echo "Monitoring integration tests passed."

                    echo "========================================"
                    echo "Verifying Redis Streams state..."
                    echo "========================================"

                    STREAM_LENGTH=$(compose_ci exec -T redis \
                        redis-cli --raw XLEN analytics:stream)

                    PENDING_COUNT=$(compose_ci exec -T redis \
                        redis-cli --raw XPENDING \
                        analytics:stream analytics-workers | head -n 1)

                    echo "Remaining stream entries: $STREAM_LENGTH"
                    echo "Pending analytics events: $PENDING_COUNT"

                    if [ "$STREAM_LENGTH" != "0" ]; then
                        echo "Analytics stream has unprocessed entries."
                        exit 1
                    fi

                    if [ "$PENDING_COUNT" != "0" ]; then
                        echo "Analytics consumer group has pending events."
                        exit 1
                    fi

                    echo "Redis Streams verification passed."

                    echo "========================================"
                    echo "Analytics worker logs..."
                    echo "========================================"

                    compose_ci logs \
                        --no-color \
                        --tail=50 \
                        analytics-worker

                    echo "All integration tests completed successfully!"
                '''
            }
        }

        stage('Verify and Promote Docker Images') {
            steps {
                sh '''
                    set -e

                    COMMIT_ID=$(git rev-parse --short=12 HEAD)-b${BUILD_NUMBER}

                    echo "Verifying backend Docker image..."

                    docker image inspect linkforge-api:$COMMIT_ID \
                        --format='Backend Image ID: {{.Id}}'

                    echo "Verifying frontend Docker image..."

                    docker image inspect linkforge-frontend:$COMMIT_ID \
                        --format='Frontend Image ID: {{.Id}}'

                    echo "Promoting successfully tested Docker images..."

                    docker tag \
                        linkforge-api:$COMMIT_ID \
                        linkforge-api:ci-latest

                    docker tag \
                        linkforge-frontend:$COMMIT_ID \
                        linkforge-frontend:ci-latest

                    echo "Backend Docker images:"

                    docker images linkforge-api

                    echo "Frontend Docker images:"

                    docker images linkforge-frontend

                    echo "Publishing CI release metadata..."

                    FULL_COMMIT=$(git rev-parse HEAD)

                    API_ID=$(docker image inspect \
                        linkforge-api:$COMMIT_ID \
                        --format='{{.Id}}')

                    FRONTEND_ID=$(docker image inspect \
                        linkforge-frontend:$COMMIT_ID \
                        --format='{{.Id}}')

                    cat > release-metadata.json <<EOF
{
    "schema_version": 1,
    "release_tag": "$COMMIT_ID",
    "git_commit": "$FULL_COMMIT",
    "ci_build_number": "$BUILD_NUMBER",
    "ci_job": "$JOB_NAME",
    "api_image_id": "$API_ID",
    "frontend_image_id": "$FRONTEND_ID"
}
EOF

                    cat release-metadata.json

                    echo "Docker images promoted successfully!"
                '''
            }
        }
    }

    post {
        success {
            archiveArtifacts(
                artifacts: 'release-metadata.json,scripts/cd/*.ps1',
                fingerprint: true,
                onlyIfSuccessful: true
            )
            echo 'LinkForge CI pipeline completed successfully!'
            echo 'Backend, frontend, analytics and monitoring integration checks passed.'
            echo 'Verified Docker images promoted to ci-latest.'

            echo 'Triggering LinkForge-CD for successful CI release'

            build job: 'LinkForge-CD',
                wait: false,
                parameters: [
                    string(
                        name: 'CI_BUILD_NUMBER',
                        value: env.BUILD_NUMBER
                    ),
                    booleanParam(
                        name: 'FORCE_SMOKE_FAILURE',
                        value: false
                    )
                ]

            echo "CD trigger submitted for CI build #${env.BUILD_NUMBER}"
        }

        failure {
            echo 'LinkForge CI pipeline failed. Check console output.'
        }

        always {
            echo 'Pipeline execution completed.'
        }
    }
}