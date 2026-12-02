pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        skipDefaultCheckout(true)
        timeout(time: 30, unit: 'MINUTES')
    }

    environment {
        SOURCE_REPO = '/var/jenkins_home/local-repos/linkforge-ci.bundle'
    }

    stages {

        stage('Checkout Source Code') {
            steps {
                deleteDir()

                sh '''
                    git clone --branch main "$SOURCE_REPO" .
                    git log -1 --oneline
                '''
            }
        }

        stage('Backend Tests') {
            steps {
                sh '''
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
                            python -m pytest -v --tb=short
                        '
                '''
            }
        }

        stage('Backend Security Audit') {
            steps {
                sh '''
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
    }
     

    post {
        success {
            echo 'LinkForge CI pipeline completed successfully!'
        }

        failure {
            echo 'LinkForge CI pipeline failed. Check console output.'
        }

        always {
            echo 'Pipeline execution completed.'
        }
    }
}