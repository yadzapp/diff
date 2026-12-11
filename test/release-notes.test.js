import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReleaseNotes } from '../src/sync-release-notes.js';

test('wiki parser keeps only PC Stable notes as plain text', () => {
  const html = `
    <article id="PC-0">
      <details>
        <summary>Stable 1.30 Update 4 - Version 1.30.164393 (30 November 2026)<sup><a href="#cite_note-2">[2]</a></sup></summary>
        <b>GENERAL GAME</b>
        <p><b>FIXED</b></p>
        <ul><li>A <a href="/wiki/Server">server</a> crash</li><li>Broken tents</li></ul>
      </details>
      <details>
        <summary>Stable 1.30 Update 2 - Version 1.30.164200 (21 October 2026)<sup><a href="#cite_note-7">[7]</a></sup></summary>
        <b>FIXED</b><ul><li>Forum-only cite stays without an official URL</li></ul>
      </details>
      <details><summary>Experimental - Version 1.30.164014</summary><b>FIXED</b><ul><li>Ignored</li></ul></details>
    </article>
    <article id="Xbox-0"><details><summary>Stable - Version 1.30.999999</summary></details></article>
    <ol>
      <li id="cite_note-2"><a href="https://dayz.com/article/game-update/dayz-badlands-out-now/dayz-steam-patch-notes">Steam notes</a></li>
      <li id="cite_note-7"><a href="https://forums.dayz.com/topic/1/#comment-2">Dead forum</a></li>
      <li id="cite_note-11"><a href="https://dayz.com/article/game-update/dayz-badlands-out-now/dayz-xbox-patch-notes">Xbox</a></li>
    </ol>`;

  assert.deepEqual(parseReleaseNotes(html, '1.30', 123), {
    '1.30.164393': {
      title: 'Stable 1.30 Update 4 - Version 1.30.164393 (30 November 2026)',
      date: '2026-11-30',
      officialUrl: 'https://dayz.com/article/game-update/dayz-badlands-out-now/dayz-steam-patch-notes',
      wikiUrl: 'https://dayz.wiki.gg/wiki/Update_1.30',
      wikiRevision: 123,
      sections: [
        { heading: 'GENERAL GAME', items: [] },
        { heading: 'FIXED', items: ['A server crash', 'Broken tents'] },
      ],
    },
    '1.30.164200': {
      title: 'Stable 1.30 Update 2 - Version 1.30.164200 (21 October 2026)',
      date: '2026-10-21',
      wikiUrl: 'https://dayz.wiki.gg/wiki/Update_1.30',
      wikiRevision: 123,
      sections: [
        { heading: 'FIXED', items: ['Forum-only cite stays without an official URL'] },
      ],
    },
  });
});

test('wiki parser prefers Steam patch notes, rewrites PC to Steam, and skips console cites', () => {
  const html = `
    <article id="PC-0">
      <details>
        <summary>Stable 1.30 Update 3 - Version 1.30.164289 (3 November 2026)<sup><a href="#cite_note-5">[5]</a></sup></summary>
        <b>FIXED</b><ul><li>One fix</li></ul>
      </details>
    </article>
    <ol>
      <li id="cite_note-5">
        <a href="https://dayz.com/article/game-update/dayz-badlands-out-now/dayz-pc-patch-notes">PC</a>
        <a href="https://dayz.com/article/game-update/dayz-badlands-out-now/dayz-xbox-patch-notes">Xbox</a>
      </li>
    </ol>`;

  assert.equal(
    parseReleaseNotes(html, '1.30', 1)['1.30.164289'].officialUrl,
    'https://dayz.com/article/game-update/dayz-badlands-out-now/dayz-steam-patch-notes',
  );
});
