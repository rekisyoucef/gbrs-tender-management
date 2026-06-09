require('dotenv').config();
const path = require('path');

module.exports = {
  // Sécurisation du chemin pour cibler toujours le fichier dans c:\gbrs-app\backend
  DB_PATH: process.env.GBRS_DB_PATH || path.resolve(__dirname, 'gbrs_tenders.db'),
  PORT: process.env.PORT || 3000,
  JWT_SECRET: process.env.JWT_SECRET || 'gbrs-secret-2026',
  JWT_EXPIRES: '8h'
};