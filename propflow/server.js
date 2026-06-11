const path = require('path');
const express = require('express');
require('./src/db');
const { seedIfEmpty } = require('./src/seed');
const routes = require('./src/routes');
const { startScheduler } = require('./src/scheduler');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', routes);

// SPA fallback
app.use((req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// Central error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

seedIfEmpty();
startScheduler();

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`PropFlow running at http://localhost:${PORT}`);
  console.log('Demo login: demo@propflow.io / demo1234');
});
