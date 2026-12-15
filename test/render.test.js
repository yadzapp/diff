// Guards the invariant that makes dist/ small: a page's bytes must depend only
// on its content, never on which build produced it. If that breaks, archived
// builds stop sharing bodies with the latest copy and dist/ grows with no error.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layout, SITE_TITLE } from '../src/generate/html.js';
import { buildSiteModel } from '../src/generate/model.js';
import { renderClass, renderEnum, renderCompare, renderReleaseNotes, renderDeprecated, renderFields, renderHierarchy, renderHome } from '../src/generate/render.js';
import { collectCredits } from '../src/generate/render/credits.js';
import { classDeps } from '../src/generate/memo.js';
import { SITE_URL } from '../src/generate/content.js';

const BUILD_A = { version: '1.29', build: '1.29.163709', rev: 125372, date: '2026-08-12', sha: 'aaa' };
const BUILD_B = { version: '1.19', build: '1.19.155390', rev: 73573, date: '2022-11-15', sha: 'bbb' };

/** A minimal parsed model with one class and one enum, identical in both builds. */
function model(meta) {
  return {
    ...meta,
    stats: {},
    files: [
      {
        path: 'scripts/3_game/foo.c',
        classes: [
          {
            name: 'Foo', base: 'Bar', line: 10, mods: [], attrs: [], members: [],
            methods: [{ name: 'Do', ret: 'void', params: [{ type: 'int', name: 'n' }], line: 12, mods: [] }],
          },
        ],
        enums: [{ name: 'EFoo', line: 40, values: [{ name: 'A', value: '0' }] }],
        typedefs: [], globals: [], functions: [], groups: [],
      },
    ],
  };
}

const site = (meta) => {
  const m = model(meta);
  const s = buildSiteModel(m);
  s.rawFiles = m.files;
  return s;
};

// A page nested two levels deep sits at the same depth relative to its version
// root whether it is served from / or from /v/<build>/, so base matches too.
// xref matches what the latest build passes: caller lists are only shown there,
// and that is the case worth testing.
const ctx = (s) => ({ site: s, versions: [], base: '../../', root: '../../', versionPath: 'classes/Foo/', xref: true });

test('layout carries no build identity', () => {
  const opts = { title: 'Foo', base: '../../', versionPath: 'classes/Foo/', content: '<p>x</p>' };
  assert.equal(layout(opts), layout(opts));

  const html = layout(opts);
  for (const needle of ['1.29', '1.19', '163709', '155390', '2026-08-12']) {
    assert.ok(!html.includes(needle), `layout leaked ${needle}`);
  }
});

test('layout links assets absolutely so a page works at any depth', () => {
  const html = layout({ title: 'Foo', base: '../../', versionPath: 'classes/Foo/', content: '' });
  assert.ok(html.includes('href="/assets/styles.css"'));
  // A module, because /assets/app.js imports the features in site/app/ by
  // relative path; the generator has to copy that directory across too.
  assert.ok(html.includes('<script type="module" src="/assets/app.js"></script>'));
  assert.ok(html.includes('href="/assets/favicon.svg"'));
  assert.ok(!html.includes('../../assets/'), 'assets must not be relative');
});

test('the rail names the DayZ-facing sections and their kinds, and marks the page once', () => {
  const html = layout({ title: 'x', base: '', active: 'globals/typedefs/', versionPath: '', content: '' });
  for (const l of ['Community', 'About']) {
    assert.ok(html.includes(`>${l}</a>`), `nav is missing ${l}`);
  }
  // The two places off this site are named on /about/ and nowhere else, so the
  // rail is not the second page-side answer to where they are.
  for (const l of ['GitHub', 'Discord']) {
    assert.ok(!html.includes(`aria-label="${l}"`), `the rail still carries ${l}`);
  }
  // A section with kinds under it opens rather than going anywhere.
  for (const l of ['Classes', 'Files', 'Globals', 'Topics', 'Changelog']) {
    assert.ok(html.includes(`>${l}</summary>`), `${l} is not a section`);
  }
  assert.ok(html.includes('href="topics/"'), 'Topics is /topics/');
  assert.ok(!html.includes('href="guides/"'), 'Guides is hidden in production');
  assert.ok(!html.includes('href="styleguide/"'), 'Styleguide is hidden in production');
  const devRail = layout({ title: 'x', base: '', active: 'styleguide/', versionPath: '', development: true, content: '' });
  assert.ok(devRail.includes('href="styleguide/"') && devRail.includes('>Styleguide</a></nav>'), 'Styleguide is last in the dev rail');
  assert.ok(devRail.includes('href="guides/"'), 'Guides is shown in development');
  assert.ok(html.includes('<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2.5" href="classes/">All</a>'), 'Classes opens on all of them');
  assert.ok(html.includes('<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2.5" href="files/">All</a>'), 'Files opens on all of them');
  assert.ok(!html.includes('href="classes/hierarchy/"'), 'Hierarchy is Classes itself, not a branch');
  assert.ok(html.includes('href="classes/members/"'), 'Members is a branch of Classes');
  assert.ok(html.includes('href="files/4_World/"'), 'the script layers are branches of Files');
  assert.ok(html.includes('href="globals/macros/"'), 'Macros is a branch of Globals');
  assert.ok(html.includes('href="release-notes/"'), 'Release notes is a branch of Changelog');
  assert.ok(html.includes('href="deprecated/"'), 'Deprecated is a branch of Changelog');
  assert.ok(html.includes('href="mod-check/"'), 'Mod check is a branch of Changelog');
  assert.ok(html.includes('<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2.5" href="credits/">Credits</a>'), 'Credits is a branch of Changelog');
  assert.ok(!html.includes('data-sec="credits/"'), 'Credits is not a top-level rail entry');
  assert.ok(!html.includes('href="files/#4_World"'), 'file layers are the page, not the rail');
  assert.ok(!html.includes('href="classes/index/"'), 'Class Index is not a nav entry');
  assert.ok(!html.includes('>All topics</a>'), 'Topics is a link, not a menu of every topic');
  assert.ok(!html.includes('>Modules</a>'));
  assert.ok(!html.includes('>Data Structures</a>'));
  assert.ok(!html.includes('>Data Structure Index</a>'));
  assert.ok(!html.includes('>Class Hierarchy</a>'));
  assert.ok(!html.includes('>Data Fields</a>'));
  assert.ok(html.includes('href="changelog/"'), 'Changelog is /changelog/');
  assert.ok(!html.includes('href="annotated/"'));
  assert.ok(!html.includes('href="changes/"'));
  assert.ok(!html.includes('>File List</a>'), 'Files is the script tree, not Doxygen File List');
  let last = -1;
  const order = ['>Classes<', '>Files<', '>Globals<', '>Topics<', '>Changelog<', '>Credits<', '>Community<', '>About<'];
  for (const entry of order) {
    const at = html.indexOf(entry);
    assert.ok(at > last, `${entry} is out of order`);
    last = at;
  }
  assert.equal(html.match(/aria-current="page"/g).length, 1, 'exactly one entry is the current page');
  assert.ok(html.includes('<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2.5 active" href="globals/typedefs/"'), 'Typedefs is the current page');
  assert.ok(html.includes('<summary class="nav-item flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2 here">Globals</summary>'), 'Globals names the branch it sits in');
});

test('only the section holding the page arrives open', () => {
  const html = layout({ title: 'x', base: '', active: 'globals/typedefs/', versionPath: '', content: '' });
  assert.ok(html.includes('<details class="nav-sec" data-sec="globals/" open>'), 'Globals opens on its own page');
  assert.ok(html.includes('<details class="nav-sec" data-sec="classes/">'), 'Classes stays shut');
  assert.equal(html.match(/<details class="nav-sec"[^>]* open>/g).length, 1, 'only the holding branch arrives open');
  // The key site/app/nav.js remembers a reader's own choice against.
  for (const sec of ['classes/', 'globals/', 'changelog/']) {
    assert.ok(html.includes(`data-sec="${sec}"`), `${sec} is not named for storage`);
  }
});

test('a rail the reader shut is back before the page paints', () => {
  const html = layout({ title: 'x', base: '', active: '', versionPath: '', content: '' });
  // In <head> and inline, both on purpose: this has to have run before the
  // first paint, or every page would open the rail and then fold it away in
  // front of the reader who shut it. Same script as the theme, for the same
  // reason and at the same cost — one <script> rather than two.
  const [, boot] = /<head>([\s\S]*?)<\/head>/.exec(html);
  assert.match(boot, /localStorage\.getItem\('side-off'\)/, 'whether it is shut is read back');
  assert.match(boot, /classList\.add\('side-off'\)/);
  assert.match(boot, /getItem\('theme'\)/, 'and the theme still rides along');
  // Nothing about the rail is written into the markup: the state is one
  // reader's, and these pages are shared by content hash.
  assert.ok(!html.includes('side-off"'), 'the state is never baked into a page');
});

test('the deepest entry holding the page is the one marked', () => {
  // A class page is under Classes without being any one cut of it, so it lands
  // on the All that the section opens with.
  const section = layout({ title: 'x', base: '', active: 'classes/', versionPath: '', content: '' });
  assert.ok(section.includes('<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2.5 active" href="classes/"'), 'a class page is on All');
  assert.ok(section.includes('<summary class="nav-item flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2 here">Classes</summary>'));

  // Deprecated sits under Changelog in the rail, at its own top-level URL.
  const dep = layout({ title: 'x', base: '', active: 'deprecated/', versionPath: '', content: '' });
  assert.ok(dep.includes('<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2.5 active" href="deprecated/"'));
  assert.ok(dep.includes('<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2.5" href="changelog/">Changes</a>'), 'not Changes above it');
  assert.ok(dep.includes('<summary class="nav-item flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2 here">Changelog</summary>'), 'Deprecated still belongs to Changelog');
  assert.equal(dep.match(/aria-current="page"/g).length, 1, 'never two current pages');

  const guide = layout({ title: 'x', base: '', active: 'guides/script-layers/', versionPath: '', development: true, content: '' });
  assert.ok(guide.includes('<a class="nav-item flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2 active" href="guides/"'), 'guide pages count as Guides');

  const cmp = layout({ title: 'x', base: '', active: 'mod-check/', versionPath: '', content: '' });
  assert.ok(cmp.includes('<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2.5 active" href="mod-check/"'));
  assert.ok(cmp.includes('<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2.5" href="changelog/">Changes</a>'), 'not Changes above it');

  const credits = layout({ title: 'x', base: '', active: 'credits/', versionPath: '', content: '' });
  assert.ok(credits.includes('<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2.5 active" href="credits/"'));
  assert.ok(credits.includes('<summary class="nav-item flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2 here">Changelog</summary>'), 'Credits still belongs to Changelog');
  assert.ok(cmp.includes('<summary class="nav-item flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2 here">Changelog</summary>'), 'Mod check still belongs to Changelog');
  assert.ok(cmp.includes('<details class="nav-sec" data-sec="changelog/" open>'), 'Changelog opens on Mod check');
});

test('community videos ship only in development', async () => {
  const { renderCommunity } = await import('../src/generate/render/community.js');
  // Real pages always get a buildSiteModel site (with stats); a label-only stub
  // is not a contract layout() supports for nav tallies.
  const ctx = { site: site(BUILD_A), base: '', versionPath: '', versions: [], root: true };
  assert.ok(!renderCommunity(ctx).includes('id="videos"'), 'videos hidden in production');
  const html = renderCommunity({ ...ctx, development: true });
  assert.ok(html.includes('id="videos"'), 'videos shown in development');
  assert.ok(html.includes('youtube-nocookie.com/embed/Da_IVQ7KMws'), 'scripting theory is embedded');
  assert.ok(html.indexOf('id="maps"') < html.indexOf('id="videos"'), 'videos sit after maps');
  assert.ok(html.includes('id="learn"'), 'Learn section is present');
  assert.ok(html.includes('stardz-team.github.io/DayZ-Modding-Wiki'), 'StarDZ published wiki is linked');
});

test('guides index lists inheritance and an outside path', async () => {
  const { renderGuidesIndex, renderInheritanceGuide } = await import('../src/generate/render/guides.js');
  const ctx = { site: site(BUILD_A), base: '', versionPath: '', versions: [], root: true, development: true };
  const index = renderGuidesIndex(ctx);
  assert.ok(index.includes('guides/inheritance/'), 'inheritance guide is listed');
  assert.ok(index.includes('id="path"'), 'outside DIFF path is present');
  assert.ok(index.includes('Modding Basics'), 'official walkthrough is linked');
  assert.ok(index.includes('community/#learn'), 'Learn section is cross-linked');
  const guide = renderInheritanceGuide(ctx);
  assert.ok(guide.includes('PlayerBase'), 'player entry point is named');
  assert.ok(guide.includes('DayZPlayerImplement'), 'player stack is mapped');
  assert.ok(guide.includes('id="further-reading"'), 'further reading is present');
});

// The module topics differ from build to build, so they are fetched from
// nav.json rather than written into the page. Were they inlined, no page would
// be reusable across a build that added a topic, and every page reused across
// one would show the sidebar of whichever build first rendered it.
test('pages do not change when the module tree around them does', () => {
  const withTopic = (meta, topic) => {
    const m = model(meta);
    m.files[0].groups = [{ name: topic, title: `${topic} constants`, define: true }];
    const s = buildSiteModel(m);
    s.rawFiles = m.files;
    return s;
  };
  const a = withTopic(BUILD_A, 'Physics');
  const b = withTopic(BUILD_B, 'Rendering');
  assert.notDeepEqual(a.moduleRoots, b.moduleRoots, 'the builds really do differ');
  assert.equal(renderClass(ctx(a), a.classes.get('Foo')), renderClass(ctx(b), b.classes.get('Foo')));
});

test('class page is byte-identical across builds when its content is unchanged', () => {
  const a = renderClass(ctx(site(BUILD_A)), site(BUILD_A).classes.get('Foo'));
  const b = renderClass(ctx(site(BUILD_B)), site(BUILD_B).classes.get('Foo'));
  assert.equal(a, b);
});

test('class pages show the complete descendant tree', () => {
  const makeSite = (withGreatGrandchild) => {
    const m = model(BUILD_A);
    const cls = (name, base) => ({
      name, base, line: 1, mods: [], attrs: [], members: [], methods: [],
    });
    m.files[0].classes = [
      cls('Root'),
      cls('Child', 'Root'),
      cls('Grandchild', 'Child'),
      cls('Sibling', 'Root'),
      ...(withGreatGrandchild ? [cls('GreatGrandchild', 'Grandchild')] : []),
    ];
    return buildSiteModel(m);
  };
  const before = makeSite(false);
  const after = makeSite(true);
  const html = renderClass(ctx(after), after.classes.get('Root'));
  assert.match(html, /<a class="chip desc-btn" href="#hierarchy" aria-expanded="false">Full hierarchy 4<\/a>/);
  assert.match(
    html,
    /<li class="desc-current"><strong>Root<\/strong><ul><li><a[^>]*>Child<\/a><details class="desc-branch"><summary>2<\/summary><ul><li><a[^>]*>Grandchild<\/a><details class="desc-branch"><summary>1<\/summary><ul><li><a[^>]*>GreatGrandchild<\/a>/,
  );
  assert.match(html, /<li><a[^>]*>Sibling<\/a><\/li>/);
  assert.doesNotMatch(html, /class="chain"/, 'a root has no parent cue');
  assert.notEqual(
    classDeps(before, before.classes.get('Root')),
    classDeps(after, after.classes.get('Root')),
    'a descendant added below a child must invalidate the root page',
  );
});

test('class hierarchy page lists grandchildren by name', () => {
  const m = model(BUILD_A);
  const cls = (name, base) => ({
    name, base, line: 1, mods: [], attrs: [], members: [], methods: [],
  });
  m.files[0].classes = [
    cls('Root'),
    cls('Child', 'Root'),
    cls('Grandchild', 'Child'),
  ];
  const s = buildSiteModel(m);
  const html = renderHierarchy({ site: s, base: '', versions: [], versionPath: 'classes/' });
  assert.match(html, /href="classes\/Root\/">Root<\/a>/);
  assert.match(html, /href="classes\/Child\/">Child<\/a>/);
  assert.match(html, /href="classes\/Grandchild\/">Grandchild<\/a>/, 'Cmd+F must reach deep names');
  assert.match(html, /data-vpath="classes\/"/, 'tree lives at /classes/');
});

test('a deep hierarchy shows the full base chain and puts descendants in the panel', () => {
  const m = model(BUILD_A);
  const cls = (name, base) => ({
    name, base, line: 1, mods: [], attrs: [], members: [], methods: [],
  });
  m.files[0].classes = [
    cls('Managed'),
    cls('ItemBase', 'Managed'),
    cls('Clothing', 'ItemBase'),
    cls('BeanieHat_ColorBase', 'Clothing'),
    cls('BeanieHat_Black', 'BeanieHat_ColorBase'),
    cls('BeanieHat_Blue', 'BeanieHat_ColorBase'),
  ];
  const s = buildSiteModel(m);
  const html = renderClass(ctx(s), s.classes.get('BeanieHat_ColorBase'));
  assert.match(
    html,
    /<p class="chain[^"]*"><strong>BeanieHat_ColorBase<\/strong>.*Clothing.*ItemBase.*Managed<\/a><\/p>/,
  );
  assert.match(
    html,
    /<a class="chip desc-btn" href="#hierarchy" aria-expanded="false">Full hierarchy 2<\/a>/,
  );
  assert.match(
    html,
    /<li class="desc-current"><strong>BeanieHat_ColorBase<\/strong><ul><li><a[^>]*>BeanieHat_Black<\/a><\/li><li><a[^>]*>BeanieHat_Blue<\/a><\/li>/,
  );
});

test('a linear descendant hierarchy opens from the panel, not the page chain', () => {
  const m = model(BUILD_A);
  const cls = (name, base) => ({
    name, base, line: 1, mods: [], attrs: [], members: [], methods: [],
  });
  m.files[0].classes = [
    cls('AbstractAITargetCallbacks'),
    cls('AITargetCallbacks', 'AbstractAITargetCallbacks'),
    cls('AITargetCallbacksPlayer', 'AITargetCallbacks'),
  ];
  const s = buildSiteModel(m);
  const html = renderClass(ctx(s), s.classes.get('AbstractAITargetCallbacks'));
  assert.doesNotMatch(html, /class="chain"/);
  assert.match(html, /<a class="chip desc-btn" href="#hierarchy" aria-expanded="false">Full hierarchy 2<\/a>/);
  assert.match(
    html,
    /<li class="desc-current"><strong>AbstractAITargetCallbacks<\/strong><ul><li><a[^>]*>AITargetCallbacks<\/a><details class="desc-branch"><summary>1<\/summary><ul><li><a[^>]*>AITargetCallbacksPlayer<\/a>/,
  );
});

test('a wide hierarchy keeps every subclass behind expand controls', () => {
  const m = model(BUILD_A);
  const cls = (name, base) => ({
    name, base, line: 1, mods: [], attrs: [], members: [], methods: [],
  });
  m.files[0].classes = [
    cls('Root'),
    ...Array.from({ length: 45 }, (_, i) => cls(`Kid${i}`, 'Root')),
    cls('Grand0', 'Kid0'),
  ];
  const s = buildSiteModel(m);
  const html = renderClass(ctx(s), s.classes.get('Root'));
  assert.match(html, /Full hierarchy 46/);
  assert.match(html, /Kid0<\/a><details class="desc-branch"><summary>1<\/summary>/);
  assert.match(html, /Kid44<\/a><\/li>/);
  assert.doesNotMatch(html, /Full class hierarchy/);
});

test('enum page is byte-identical across builds when its content is unchanged', () => {
  const a = renderEnum(ctx(site(BUILD_A)), site(BUILD_A).enums.get('EFoo'));
  const b = renderEnum(ctx(site(BUILD_B)), site(BUILD_B).enums.get('EFoo'));
  assert.equal(a, b);
});

// The compare page is the one page whose whole subject is which builds exist,
// so it is the most tempting place to write *this* build into the HTML. The
// pickers stay empty, filled from /assets/versions.json, which is what keeps
// one copy of these bytes serving all 49 builds — even when `root` differs.
test('the compare page is the same in every build', () => {
  const versions = [BUILD_A, BUILD_B];
  const cmp = (s, root) => renderCompare({ site: s, versions, base: '../', root, versionPath: 'changelog/' });
  assert.equal(cmp(site(BUILD_A), '../'), cmp(site(BUILD_B), '../../../'));
  const html = cmp(site(BUILD_A), '../');
  assert.match(html, /id="compare"/, 'the container compare.js fills must be there');
  assert.match(html, /<select id="cmpFrom"[^>]*><\/select>/, 'the From picker is empty');
  assert.match(html, /href="\.\.\/deprecated\/">Deprecated<\/a>/, 'the deprecation index is beside changes');
  assert.doesNotMatch(html, /class="releases"/, 'the build list is a page of its own now');
});

// Its own page under Changelog, and the same reasoning as the compare page:
// no group is opened for *this* build and the docs links are rooted at `/`,
// so `root` cannot get into the bytes.
test('the release notes page is the same in every build', () => {
  // Official Script Diff builds count as stable even before notes arrive.
  const pendingNotes = { version: '1.30', build: '1.30.164200', rev: 127662, date: '2026-10-21', sha: 'ccc' };
  // The Experimental channel (separate repo) is filtered by channel.
  const channelExp = {
    version: '1.30',
    build: '1.30.164014',
    rev: 126965,
    date: '2026-09-16',
    sha: 'ddd',
    channel: 'experimental',
  };
  const versions = [channelExp, pendingNotes, BUILD_A, BUILD_B];
  const rel = 'release-notes/';
  const notes = (s, root) => renderReleaseNotes({ site: s, versions, base: '../', root, versionPath: rel });
  assert.equal(notes(site(BUILD_A), '../'), notes(site(BUILD_B), '../../../'));
  const html = notes(site(BUILD_A), '../../');
  assert.match(html, /<details class="[^"]*" open>\s*<summary class="[^"]*">DayZ 1\.30/, 'the newest release group starts open');
  assert.match(html, /href="https:\/\/dayz\.com\/article\/game-update\/dayz-badlands-out-now\/dayz-steam-patch-notes"[^>]*>Official release notes<\/a>/, 'dayz.com notes are linked');
  assert.doesNotMatch(html, /forums\.dayz\.com/, 'closed forum links are not shown');
  assert.doesNotMatch(html, /release-attribution/, 'source attribution stays out of the page intro');
  assert.match(html, /href="https:\/\/feedback\.bistudio\.com\/T199911"[^>]*>T199911<\/a>/, 'feedback tickets remain links');
  assert.match(html, /<details class="release-note [^"]*" open>/, 'the newest release notes lead the page');
  assert.match(html, />1\.29 Road to Badlands Update 2<\/span>/, 'releases carry Bohemia\'s own name');
  assert.doesNotMatch(html, /Road to Badlands Update 2 \(Update/, 'no chronological count next to the official number');
  assert.match(html, />1\.30 Update 2<\/span>/, 'official-repo builds get Update N before notes arrive');
  assert.match(html, />1\.30 Update 1<\/span>/, 'named Update 1 stays beside the newer script build');
  assert.match(html, /1\.30\.164200/, 'newest stables are listed');
  assert.doesNotMatch(html, /1\.30\.164014/, 'experimental channel builds are not listed');
  assert.match(html, /Build 1\.29\.163709 · Scripts Rev\. 125372/, 'script revisions remain secondary metadata');
  assert.match(html, />1\.30 Update 5<\/span>/, 'dayz.com-only hotfixes still appear by Bohemia\'s Update number');
  assert.match(
    html,
    /Build 1\.30\.164446 · No GitHub code for this release/,
    'note-only builds mark the missing Script Diff push',
  );
  assert.doesNotMatch(html, /Scripts Rev\.[^<]*No GitHub code/, 'script builds do not claim missing code');
  assert.ok(!html.includes(`<strong title="${BUILD_A.build}">`), 'the current build is not marked');
  assert.match(html, /<summary class="nav-item flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2 here">Changelog<\/summary>/, 'it hangs off Changelog');
});

test('experimental home page names the channel without shifting release notes', () => {
  const exp = {
    version: '1.30',
    build: '1.30.164014',
    rev: 126965,
    date: '2026-09-16',
    sha: 'eee',
    channel: 'experimental',
  };
  const html = renderHome({ site: site(exp), versions: [BUILD_A], base: '../../', root: '../../', versionPath: '' });
  assert.match(html, /note-tag-exp">Experimental</, 'home marks the experimental channel');
  assert.match(html, /Build · Experimental/, 'stats line says Experimental');
  assert.match(html, /Experimental since/, 'date label is Experimental since');
});

test('deprecated page aggregates attributes and doc tags with guidance', () => {
  const m = model(BUILD_A);
  const foo = m.files[0].classes[0];
  foo.attrs = ['[Obsolete("replaced by the NewFoo")]'];
  foo.methods[0].doc = "@deprecated Handled by 'Foo.Run' now";
  foo.methods.push({ name: 'Run', ret: 'void', params: [], line: 14, mods: [] });
  foo.methods.push({ name: 'Old', ret: 'void', params: [], line: 15, mods: [], attrs: ['[Obsolete("1.30: No replacement")]'] });
  foo.members.push({ name: 'OldField', type: 'int', line: 13, mods: [], attrs: ['[Obsolete]'] });
  const s = buildSiteModel(m);
  const html = renderDeprecated({
    site: s, versions: [], base: '../', root: '../', versionPath: 'deprecated/', xref: true,
  });

  assert.match(html, /Deprecated <span class="count text-sm font-normal text-fg2">4<\/span>/);
  assert.match(html, /href="\.\.\/classes\/Foo\/"><code>Foo<\/code><\/a>/);
  assert.match(html, /Use NewFoo instead/);
  assert.match(html, /Use <a href="\.\.\/classes\/Foo\/#Run"><code>Foo\.Run<\/code><\/a> instead/);
  assert.doesNotMatch(html, /No replacement|Not specified/i);
  // The way back to the changes this is a footnote to. It was a tab beside
  // "Deprecated"; it is the branch of the rail the page hangs off now.
  assert.match(html, /<summary class="nav-item flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2 here">Changelog<\/summary>/);
  assert.match(html, /<a class="nav-sub flex items-center shrink-0 rounded-xl text-fg2 text-sm transition-colors duration-150 h-8 px-2\.5" href="\.\.\/changelog\/">Changes<\/a>/);
});

// A class page lists where each of its methods is called from, so an edit to
// some unrelated file can change it while the class itself is untouched. That
// makes it the one page whose memo key is not derivable from its own subject,
// and if classDeps ever stops covering it the reused page keeps the callers of
// whichever build rendered it first.
test('a class page depends on callers declared outside it', () => {
  const withCaller = (meta, callerName) => {
    const m = model(meta);
    m.files[0].classes.push({
      name: 'Caller', line: 60, mods: [], attrs: [], members: [],
      methods: [{ name: callerName, ret: 'void', params: [], line: 62, mods: [], calls: ['Do'] }],
    });
    const s = buildSiteModel(m);
    s.rawFiles = m.files;
    return s;
  };
  const a = withCaller(BUILD_A, 'Early');
  const b = withCaller(BUILD_A, 'Late');

  const foo = a.classes.get('Foo');
  assert.match(renderClass(ctx(a), foo), /Early/, 'the caller reaches the page');
  assert.notEqual(
    renderClass(ctx(a), foo),
    renderClass(ctx(b), b.classes.get('Foo')),
    'the page really does differ between the two'
  );
  assert.notEqual(
    classDeps(a, foo),
    classDeps(b, b.classes.get('Foo')),
    'so its memo key must differ too'
  );
});

test('class fields link to source and show both reference directions', () => {
  const m = model(BUILD_A);
  const foo = m.files[0].classes[0];
  foo.members.push({ name: 'm_Value', type: 'int', line: 11, mods: ['private'] });
  foo.methods[0].params = [{ type: 'Foo', name: 'rec' }];
  foo.methods[0].refs = [{ name: 'm_Value', receiver: 'rec' }];
  const s = buildSiteModel(m);
  const html = renderClass(ctx(s), s.classes.get('Foo'));

  assert.match(html, /id="m_Value" data-src="\.\.\/\.\.\/files\/3_Game\/Foo\.c\/#L11"/);
  assert.match(html, /References<\/span> <a href="\.\.\/\.\.\/classes\/Foo\/#m_Value">m_Value<\/a>/);
  assert.match(html, /Referenced by<\/span> <a href="\.\.\/\.\.\/classes\/Foo\/#Do">Do\(\)<\/a>/);
});

test('long outbound reference lists collapse after three items', () => {
  const m = model(BUILD_A);
  m.files[0].classes[0].methods[0].calls = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'];
  const s = buildSiteModel(m);
  const html = renderClass(ctx(s), s.classes.get('Foo'));
  assert.match(html, /<summary>Show 2 more<\/summary>/);
  assert.match(html, /<button class="xref-less" type="button">Show less<\/button>/);
});

test('class constructors appear before data members', () => {
  const m = model(BUILD_A);
  m.files[0].classes[0].methods.unshift({
    name: 'Foo', ret: 'void', params: [], line: 11, mods: [], kind: 'ctor',
  });
  m.files[0].classes[0].members.push({ name: 'm_Value', type: 'int', line: 13, mods: [] });
  const s = buildSiteModel(m);
  const html = renderClass(ctx(s), s.classes.get('Foo'));
  assert.ok(html.indexOf('id="constructors"') < html.indexOf('id="members"'));
  assert.match(html, /<details class="member-sec mt-10" open>/);
  assert.match(html, /<summary><h2 id="constructors"/);
});

// The other direction of the same graph. A name a method calls is printed as a
// link only while one class in the build declares it, so a second class picking
// up that name turns the link to plain text on every page that calls it —
// again without the calling class changing at all.
test('a class page depends on whether the names it calls are still unambiguous', () => {
  const withRival = (rivals) => {
    const m = model(BUILD_A);
    m.files[0].classes[0].methods[0].calls = ['Helper'];
    m.files[0].classes.push({
      name: 'Tools', line: 60, mods: [], attrs: [], members: [],
      methods: [{ name: 'Helper', ret: 'void', params: [], line: 62, mods: [] }],
    });
    for (const r of rivals) {
      m.files[0].classes.push({
        name: r, line: 80, mods: [], attrs: [], members: [],
        methods: [{ name: 'Helper', ret: 'void', params: [], line: 82, mods: [] }],
      });
    }
    const s = buildSiteModel(m);
    s.rawFiles = m.files;
    return s;
  };
  const alone = withRival([]);
  const shared = withRival(['Other']);

  const foo = alone.classes.get('Foo');
  assert.match(renderClass(ctx(alone), foo), /classes\/Tools\/#Helper/, 'a lone declaration is linked');
  assert.doesNotMatch(
    renderClass(ctx(shared), shared.classes.get('Foo')),
    /classes\/Tools\/#Helper/,
    'a name two classes declare is not'
  );
  assert.notEqual(
    classDeps(alone, foo),
    classDeps(shared, shared.classes.get('Foo')),
    'so its memo key must differ too'
  );
});

test('calls resolve by receiver type and lexical scope before unique-name fallback', () => {
  const m = model(BUILD_A);
  const foo = m.files[0].classes[0];
  foo.base = 'Base';
  foo.members.push({ name: 'm_Service', type: 'ref Service', line: 13, mods: [] });
  foo.methods.push({
    name: 'Call',
    ret: 'void',
    params: [
      { type: 'Service', name: 'service' },
      { type: 'ServiceContext', name: 'ctx' },
      { type: 'ActionData', name: 'action' },
    ],
    line: 14,
    mods: [],
    calls: [
      { name: 'Run', receiver: 'service' },
      { name: 'Run', receiver: 'm_Service' },
      { name: 'Ping' },
      { name: 'Run', receiver: 'ctx' },
      { name: 'Run', receiver: 'g_Service' },
      { name: 'Run', receiver: 'action.m_Service' },
      { name: 'Cast', receiver: 'Service' },
      { name: 'Shared' },
      { name: 'Run', receiver: 'unknown' },
      { name: 'Missing' },
      { name: 'Run', receiver: 'local' },
      { name: 'Run', receiver: 'Fetch()' },
      { name: 'Run', receiver: 'action.GetService()' },
      { name: 'Service', ctor: true },
      { name: 'Ghost', ctor: true },
    ],
    locals: { local: 'Service' },
  });
  foo.methods.push({ name: 'Fetch', ret: 'Service', params: [], line: 15, mods: [] });
  m.files[0].typedefs.push({ name: 'ServiceContext', type: 'Service', line: 45 });
  m.files[0].globals.push({ name: 'g_Service', type: 'Service', line: 46 });
  m.files[0].functions.push({ name: 'Shared', ret: 'void', params: [], line: 47 });
  m.files[0].classes.push(
    {
      name: 'Base', line: 50, mods: [], attrs: [], members: [],
      methods: [{ name: 'Ping', ret: 'void', params: [], line: 51, mods: [] }],
    },
    {
      name: 'Service', line: 60, mods: [], attrs: [], members: [],
      methods: [{ name: 'Run', ret: 'void', params: [], line: 61, mods: [] }],
    },
    {
      name: 'Rival', line: 70, mods: [], attrs: [], members: [],
      methods: [
        { name: 'Run', ret: 'void', params: [], line: 71, mods: [] },
        { name: 'Shared', ret: 'void', params: [], line: 72, mods: [] },
      ],
    },
    {
      name: 'ActionData', line: 75, mods: [], attrs: [],
      members: [{ name: 'm_Service', type: 'Service', line: 76, mods: [] }],
      methods: [{ name: 'GetService', ret: 'Service', params: [], line: 77, mods: [] }],
    },
    {
      name: 'Class', line: 80, mods: [], attrs: [], members: [],
      methods: [{ name: 'Cast', ret: 'Class', params: [], line: 81, mods: ['static'] }],
    }
  );
  const s = buildSiteModel(m);
  const call = s.classes.get('Foo').methods.find((method) => method.name === 'Call');
  const resolutions = s.callResolutions.get(call);

  assert.deepEqual(
    resolutions.map((r) => [r.receiver, r.name, r.target?.owner, r.confidence]),
    [
      ['service', 'Run', 'Service', 'typed'],
      ['m_Service', 'Run', 'Service', 'typed'],
      [undefined, 'Ping', 'Base', 'scope'],
      ['ctx', 'Run', 'Service', 'typed'],
      ['g_Service', 'Run', 'Service', 'typed'],
      ['action.m_Service', 'Run', 'Service', 'typed'],
      ['Service', 'Cast', 'Class', 'typed'],
      [undefined, 'Shared', undefined, 'scope'],
      ['unknown', 'Run', undefined, 'ambiguous'],
      [undefined, 'Missing', undefined, 'unresolved'],
      ['local', 'Run', 'Service', 'typed'],
      ['Fetch()', 'Run', 'Service', 'typed'],
      ['action.GetService()', 'Run', 'Service', 'typed'],
      [undefined, 'Service', 'Service', 'typed'],
      [undefined, 'Ghost', undefined, 'unresolved'],
    ]
  );
  assert.deepEqual(s.xrefReport.summary, {
    total: 15, typed: 10, scope: 2, unique: 0, ambiguous: 1, unresolved: 2,
  });
  assert.deepEqual(s.callers.get('Service.Run'), [{ owner: 'Foo', name: 'Call' }]);
  assert.equal(s.callers.has('Rival.Run'), false);
  assert.deepEqual(
    s.xrefReport.issues.map((issue) => [issue.expression, issue.confidence, issue.candidates]),
    [
      ['Missing', 'unresolved', []],
      ['new Ghost', 'unresolved', []],
      ['unknown.Run', 'ambiguous', ['Rival.Run', 'Service.Run']],
    ]
  );

  // A resolved constructor renders as a link to the class; an unresolved one
  // stays plain text.
  const html = renderClass(ctx(s), s.classes.get('Foo'));
  assert.ok(html.includes(`<a href="../../classes/Service/">new Service()</a>`));
  assert.ok(html.includes('new Ghost()'));
  assert.ok(!html.includes(`>new Ghost()</a>`));
});

test('array elements and alternate global types resolve without guessing', () => {
  const m = model(BUILD_A);
  const foo = m.files[0].classes[0];
  foo.methods.push({
    name: 'Call',
    ret: 'void',
    params: [{ type: 'ItemBase', name: 'ingredients', array: '' }],
    line: 14,
    mods: [],
    calls: [
      { name: 'IsEmpty', receiver: 'ingredients[]' },
      { name: 'GetInputManager', receiver: 'g_Game' },
      { name: 'MissingOnBoth', receiver: 'g_Game' },
    ],
  });
  m.files[0].globals.push(
    { name: 'g_Game', type: 'Game', line: 2, cond: ['GAME_TEMPLATE'] },
    { name: 'g_Game', type: 'DayZGame', line: 3 },
  );
  m.files[0].classes.push(
    {
      name: 'ItemBase', line: 50, mods: [], attrs: [], members: [],
      methods: [],
      base: 'EntityAI',
    },
    {
      name: 'EntityAI', line: 55, mods: [], attrs: [], members: [],
      methods: [{ name: 'IsEmpty', ret: 'bool', params: [], line: 56, mods: [] }],
    },
    {
      name: 'array', line: 58, mods: [], attrs: [], members: [],
      methods: [{ name: 'Count', ret: 'int', params: [], line: 59, mods: [] }],
    },
    {
      name: 'Game', line: 60, mods: [], attrs: [], members: [],
      methods: [{ name: 'GetInputManager', ret: 'void', params: [], line: 61, mods: [] }],
    },
    {
      name: 'DayZGame', line: 70, mods: [], attrs: [], members: [],
      methods: [],
      base: 'CGame',
    },
    {
      name: 'CGame', line: 80, mods: [], attrs: [], members: [],
      methods: [],
    },
    {
      name: 'Class', line: 90, mods: [], attrs: [], members: [],
      methods: [{ name: 'Cast', ret: 'Class', params: [], line: 91, mods: ['static'] }],
    },
    {
      name: 'Holder', line: 100, mods: [], attrs: [],
      members: [
        { name: 'm_Items', type: 'ref array<EntityAI>', line: 101, mods: [] },
        { name: 'm_ByKind', type: 'ref map<int, ref array<EntityAI>>', line: 102, mods: [] },
      ],
      methods: [
        {
          name: 'Check',
          ret: 'void',
          params: [],
          line: 103,
          mods: [],
          calls: [
            { name: 'IsEmpty', receiver: 'm_Items[]' },
            { name: 'Count', receiver: 'm_ByKind[]' },
          ],
        },
      ],
    },
  );
  const s = buildSiteModel(m);
  const call = s.classes.get('Foo').methods.find((method) => method.name === 'Call');
  assert.deepEqual(
    s.callResolutions.get(call).map((r) => [r.name, r.target?.owner, r.confidence]),
    [
      ['IsEmpty', 'EntityAI', 'typed'],
      ['GetInputManager', 'Game', 'typed'],
      ['MissingOnBoth', undefined, 'unresolved'],
    ]
  );
  const check = s.classes.get('Holder').methods.find((method) => method.name === 'Check');
  assert.deepEqual(
    s.callResolutions.get(check).map((r) => [r.receiver, r.name, r.target?.owner, r.confidence]),
    [
      ['m_Items[]', 'IsEmpty', 'EntityAI', 'typed'],
      ['m_ByKind[]', 'Count', 'array', 'typed'],
    ]
  );
});

// The canonical URL is the one absolute URL a page carries, so it is also the
// one place a build number could leak back into the bytes. It names the page
// at the site root instead, which is both the right answer for a crawler
// looking at an archived build and the only one that keeps a page reusable.
test('canonical and og:url name the page, never the build that rendered it', () => {
  const html = layout({ title: 'Foo', base: '../../', versionPath: 'classes/Foo/', content: '' });
  const canon = html.match(/<link rel="canonical" href="([^"]*)">/)[1];
  assert.equal(canon, `${SITE_URL}/classes/Foo/`);
  assert.ok(!canon.includes('/v/'), 'canonical must not name a build');
  assert.ok(html.includes(`<meta property="og:url" content="${canon}">`), 'og:url must agree with it');
  assert.equal(html.match(/<meta property="og:title" content="([^"]*)">/)[1], `Foo Class Reference · ${SITE_TITLE}`);
});

test('fields letter pages are a shell, not an inlined member list', () => {
  const s = site(BUILD_A);
  const letters = [...s.fields.keys()].sort();
  const html = renderFields(
    { site: s, versions: [], base: '../../../', root: '../../../', versionPath: 'classes/members/d/', xref: true },
    'd',
    letters,
    'all'
  );
  assert.match(html, /id="fieldsList"/);
  assert.doesNotMatch(html, /<dd>/);
  assert.match(html, /data-letter="d"/);
});

test('the 404 page asks not to be indexed and claims no canonical', () => {
  const html = layout({ title: 'Not found', base: '/', versionPath: '', noindex: true, content: '' });
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.ok(!html.includes('rel="canonical"'), '404 must not claim to be a page');
});

test('credits keep the current roll and move departed names to memoir', () => {
  const now = {
    Departments: [
      { DepartmentName: '', Sections: [{ SectionName: '#scripters', SectionLines: ['Ada', 'Bea'] }] },
      { DepartmentName: '#legal_notices', Sections: [{ SectionName: 'OpenSSL', SectionLines: ['Copyright (c) 1998'] }] },
    ],
  };
  const then = {
    Departments: [
      { DepartmentName: '', Sections: [{ SectionName: '#scripters', SectionLines: ['Ada', 'Cyd'] }] },
    ],
  };
  const { departments, memoir } = collectCredits([now, then]);
  assert.deepEqual(
    departments[0].Sections[0].SectionLines,
    ['Ada', 'Bea'],
    'the current roll is the latest file'
  );
  assert.deepEqual(memoir, [{ name: 'Cyd', role: 'Scripters' }]);
});

test('a class page without docs does not fall back to a versioned description', () => {
  const html = renderClass(ctx(site(BUILD_A)), site(BUILD_A).classes.get('Foo'));
  const desc = html.match(/<meta name="description" content="([^"]*)">/)[1];
  assert.ok(desc.length > 0);
  assert.ok(!/\d+\.\d+/.test(desc), `description leaked a version: ${desc}`);
});
