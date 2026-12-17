module.exports = {
    apps: [
      {
        name: 'visaflow-next-app',
        script: 'node_modules/.bin/next',
        args: 'start -p 4008',
        cwd: './',
        instances: 1,
        exec_mode: 'cluster',
        env: {
          NODE_ENV: 'production',
        },
      },
    ],
};