module.exports = {
  apps: [
    {
      name: "dashboard-hospital-backend",
      script: "dist/main.js",
      cwd: "C:/Users/IT03/Downloads/kk/dashboard-hospital/backend",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};