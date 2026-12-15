// Writes CHANGELOG.md from src/data/changelog.js (the single source for release notes).
import {writeFileSync} from 'node:fs';
import {changelogMarkdown,LATEST} from '../src/data/changelog.js';
writeFileSync(new URL('../CHANGELOG.md',import.meta.url),changelogMarkdown());
console.log(`CHANGELOG.md written (latest ${LATEST.version}: ${LATEST.title})`);
