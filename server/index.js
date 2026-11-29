const config = require('./config');
const { createApp } = require('./app');

const app = createApp(config);

app.listen(config.port, () => {
  console.log(`mi-negocio listening on port ${config.port} (${config.baseUrl})`);
});
