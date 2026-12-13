const path = require('path');
const { execSync } = require('child_process');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const args = process.argv.slice(2).join(' ');
execSync(`npx prisma ${args}`, { stdio: 'inherit' });
