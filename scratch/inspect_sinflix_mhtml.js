const fs = require('fs');
const content = fs.readFileSync('Get your k-fix @ SinFlix!.mhtml', 'utf8');

// Find headings or links
const lines = content.split('\n');
const headings = [];
for (const line of lines) {
    if (line.includes('<h2') || line.includes('<h3') || line.includes('<h4') || line.includes('sfx-drama')) {
        headings.push(line.trim().slice(0, 120));
    }
}
console.log('Sample lines from SinFlix mhtml:', headings.slice(0, 30));

