#!/usr/bin/env node
// resume-builder: turn a tagged Markdown master profile into a resume for one role.
// Usage: node build-resume.js <profile.md> <role> [--out <folder>] [--refs]
// Output: <name>_<role>_<date>.md and .html (open the .html in a browser and Print > Save as PDF).

const fs = require('fs');
const path = require('path');

const SKIP_SECTIONS = ['How to use this file', 'Fixes found in the old PDFs'];

function parseArgs(argv) {
  const args = { refs: false, out: 'output' };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--refs') args.refs = true;
    else if (argv[i] === '--out') args.out = argv[++i];
    else rest.push(argv[i]);
  }
  [args.profile, args.role] = rest;
  return args;
}

// "[qa, web] text" -> { tags: ['qa','web'], text: 'text' }
function splitTags(line) {
  const m = line.match(/^\[([^\]]+)\]\s*(.*)$/);
  if (!m) return { tags: [], text: line };
  return { tags: m[1].split(',').map(t => t.trim().toLowerCase()), text: m[2] };
}

const isTodo = text => /\bTODO\b/.test(text);
const matches = (tags, role) => tags.includes(role) || tags.includes('all');

function parseProfile(md) {
  const profile = { meta: {}, sections: [] };
  let body = md.replace(/\r\n/g, '\n');

  // Front matter: simple "key: value" lines between --- markers.
  const fm = body.match(/^---\n([\s\S]*?)\n---\n/);
  if (fm) {
    for (const line of fm[1].split('\n')) {
      const m = line.match(/^([a-z_]+):\s*(.+)$/i);
      if (m && !line.trim().startsWith('#')) profile.meta[m[1]] = m[2].replace(/^"|"$/g, '');
    }
    body = body.slice(fm[0].length);
  }

  let section = null;
  let entry = null;
  for (const raw of body.split('\n')) {
    const line = raw.trimEnd();
    if (line.startsWith('## ')) {
      section = { title: line.slice(3).trim(), items: [], entries: [], fields: {} };
      profile.sections.push(section);
      entry = null;
    } else if (line.startsWith('### ') && section) {
      entry = { title: line.slice(4).trim(), fields: {}, bullets: [] };
      section.entries.push(entry);
    } else if (line.startsWith('- ') && section) {
      const content = line.slice(2).trim();
      const field = content.match(/^([a-z_]+):\s*(.*)$/);
      const target = entry || section;
      if (field && !content.startsWith('[')) {
        if (entry) entry.fields[field[1]] = field[2];
        else section.fields[field[1]] = field[2];
      } else if (entry) {
        entry.bullets.push(splitTags(content));
      } else {
        section.items.push(splitTags(content));
      }
    }
  }
  return profile;
}

function buildMarkdown(profile, role, withRefs) {
  const m = profile.meta;
  const out = [];
  const find = t => profile.sections.find(s => s.title === t);
  const pickOne = (title) => {
    const s = find(title);
    if (!s) return null;
    const exact = s.items.find(i => i.tags.includes(role) && i.text.replace(/\s*TODO:.*$/, '').trim());
    return exact ? exact.text : null;
  };

  out.push(`# ${m.name || 'Your Name'}`);
  const headline = pickOne('Headlines');
  if (headline) out.push(`**${headline}**`, '');
  const contact = [m.location, m.phone, m.email].filter(Boolean).join(' | ');
  const links = [m.linkedin, m.github, m.portfolio].filter(Boolean).join(' | ');
  out.push(contact + '  ', links, '');

  const summary = pickOne('Summaries');
  if (summary) out.push('## Summary', summary.replace(/\s*TODO:.*$/, ''), '');

  for (const s of profile.sections) {
    if (['Headlines', 'Summaries', ...SKIP_SECTIONS].includes(s.title)) continue;
    if (s.title === 'References' && !withRefs) continue;
    const lines = [];

    if (s.entries.length) {
      for (const e of s.entries) {
        const entryTags = (e.fields.tags || '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
        const bullets = e.bullets.filter(b => matches(b.tags, role) && !isTodo(b.text));
        if (!bullets.length) continue;
        if (entryTags.length && !matches(entryTags, role)) continue;
        const sub = [e.fields.dates, e.fields.type].filter(Boolean).join(' · ');
        lines.push(`### ${e.title}`);
        if (sub) lines.push(`*${sub}*`);
        if (e.fields.stack) lines.push(`*Stack: ${e.fields.stack}*`);
        lines.push(...bullets.map(b => `- ${b.text}`));
        if (e.fields.link && !isTodo(e.fields.link)) lines.push(`- Link: ${e.fields.link}`);
        lines.push('');
      }
    } else {
      // Skills lines look like "**Group** [tags]: list"
      const items = [];
      for (const i of s.items) {
        const skill = i.text.match(/^\*\*(.+?)\*\*\s*\[([^\]]+)\]:\s*(.*)$/);
        if (skill) {
          const tags = skill[2].split(',').map(t => t.trim().toLowerCase());
          const list = skill[3].replace(/\.?\s*TODO:.*$/, '').trim();
          if (matches(tags, role) && list) items.push(`- **${skill[1]}:** ${list}`);
        } else if (matches(i.tags, role) && !isTodo(i.text)) {
          items.push(`- ${i.text}`);
        }
      }
      if (!items.length) continue;
      const f = s.fields;
      if (f.school || f.dates) lines.push(`*${[f.school, f.dates].filter(Boolean).join(' · ')}*`);
      lines.push(...items, '');
    }

    if (lines.length) out.push(`## ${s.title}`, ...lines);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

// Small Markdown-to-HTML converter for the subset this tool writes.
function toHtml(md, title) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = s => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/(https?:\/\/[^\s|<]+)/g, '<a href="$1">$1</a>');
  const html = [];
  let inList = false;
  for (const line of md.split('\n')) {
    const isItem = line.startsWith('- ');
    if (inList && !isItem) { html.push('</ul>'); inList = false; }
    if (line.startsWith('### ')) html.push(`<h3>${inline(line.slice(4))}</h3>`);
    else if (line.startsWith('## ')) html.push(`<h2>${inline(line.slice(3))}</h2>`);
    else if (line.startsWith('# ')) html.push(`<h1>${inline(line.slice(2))}</h1>`);
    else if (isItem) { if (!inList) { html.push('<ul>'); inList = true; } html.push(`<li>${inline(line.slice(2))}</li>`); }
    else if (line.trim()) html.push(`<p>${inline(line.replace(/\s+$/, ''))}</p>`);
  }
  if (inList) html.push('</ul>');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: Calibri, Arial, sans-serif; font-size: 10.5pt; line-height: 1.35; color: #111; max-width: 780px; margin: 24px auto; }
  h1 { font-size: 20pt; margin: 0; text-align: center; }
  h1 + p, h1 + p + p, h1 + p + p + p { text-align: center; margin: 2px 0; }
  h2 { font-size: 11.5pt; text-transform: uppercase; border-bottom: 1px solid #444; margin: 14px 0 6px; padding-bottom: 2px; }
  h3 { font-size: 10.5pt; margin: 8px 0 2px; }
  p { margin: 2px 0; } ul { margin: 2px 0 6px; padding-left: 18px; } li { margin: 1px 0; }
  a { color: #111; text-decoration: none; }
</style></head><body>
${html.join('\n')}
</body></html>
`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.profile || !args.role) {
    console.log('Usage: node build-resume.js <profile.md> <role> [--out <folder>] [--refs]');
    console.log('Example: node build-resume.js sample-profile.md qa --out output');
    process.exit(1);
  }
  const role = args.role.toLowerCase();
  const profile = parseProfile(fs.readFileSync(args.profile, 'utf8'));
  const md = buildMarkdown(profile, role, args.refs);

  const date = new Date().toISOString().slice(0, 10);
  const who = (profile.meta.name || 'resume').replace(/[^A-Za-z]+/g, '_').replace(/^_|_$/g, '');
  const base = `${who}_${role}_${date}`;
  fs.mkdirSync(args.out, { recursive: true });
  fs.writeFileSync(path.join(args.out, `${base}.md`), md);
  fs.writeFileSync(path.join(args.out, `${base}.html`), toHtml(md, `${profile.meta.name} - ${role}`));
  console.log(`Wrote ${path.join(args.out, base)}.md and .html`);
  console.log('Open the .html in a browser, then Print > Save as PDF.');
}

if (require.main === module) main();
module.exports = { parseProfile, buildMarkdown, toHtml };
