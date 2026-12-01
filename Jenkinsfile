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
                    docker run --rm \
                        --volumes-from jenkins \
                        -w "$WORKSPACE" \
                        -e DATABASE_URL=sqlite+aiosqlite:///:memory: \
                        -e REDIS_URL=redis://127.0.0.1:16379/0 \
                        -e ENVIRONMENT=testing \
                        -e SECRET_KEY=ci-testing-only-not-for-production \
                        -e DEBUG=false \
                        python:3.12-slim \
                        sh -c "
                            pip install -r requirements-dev.txt &&
                            python -m pytest -v --tb=short
                        "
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