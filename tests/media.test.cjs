'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path');
const Z = require(path.join(__dirname, '..', 'extension', 'lib', 'media.js'));

test('meter placement climbs past rows, but keeps a body sibling for a flex or grid page', t => {
  const original = globalThis.getComputedStyle;
  globalThis.getComputedStyle = el => ({ display: el.display, flexDirection: 'row', gridTemplateColumns: '400px 80px' });
  t.after(() => { if (original) globalThis.getComputedStyle = original; else delete globalThis.getComputedStyle; });
  const body = { display: 'flex' }, doc = { body }, meter = { style: {} };
  const el = (parentElement, display) => ({ parentElement, ownerDocument: doc, display, after(host) {
    assert.equal(host, meter); this.nextElementSibling = host; host.parentNode = this.parentElement;
  } });
  const row = el(body, 'flex'), box = el(row, 'block');
  Z.placeUnder(meter, Z.under(box));
  assert.equal(row.nextElementSibling, meter);
  assert.equal(meter.parentNode, body);
  assert.equal(meter.style.gridColumn, '');
  body.display = 'grid';
  Z.placeUnder(meter, Z.under(box));
  assert.equal(meter.style.gridColumn, '1 / -1');
  const column = el(body, 'block'); row.parentElement = column;
  Z.placeUnder(meter, Z.under(box));
  assert.equal(meter.parentNode, column);
  assert.equal(meter.style.gridColumn, '');
});

test('parseMedia reads a series URL, TMDB id, season/episode and episode title', () => {
  const m = Z.parseMedia({
    url: 'https://www.example.com/watch/serie/game-of-thrones/1399',
    title: 'Game of Thrones | Example',
    playerTitle: 'Staffel 1 · Der Winter naht',
    origTitle: 'Game of Thrones',
    dateText: 'Erstausstrahlung 17. April 2011',
    activeSeason: 1,
    activeEpisode: 1
  });
  assert.equal(m.tmdb, '1399');
  assert.equal(m.type, 'series');
  assert.equal(m.title, 'Game of Thrones');
  assert.equal(m.season, 1);
  assert.equal(m.episode, 1);
  assert.equal(m.epTitle, 'Der Winter naht');
  assert.equal(m.year, 2011);
  assert.equal(m.key, 'tmdb:series:1399:s1e1');
});

test('parseMedia tracks episode changes via query parameters', () => {
  const m = Z.parseMedia({
    url: 'https://www.example.com/watch/serie/game-of-thrones/1399?season=2&episode=5',
    title: 'Game of Thrones | Example',
    playerTitle: 'Staffel 2 · Der Geist von Harrenhal'
  });
  assert.equal(m.tmdb, '1399');
  assert.equal(m.type, 'series');
  assert.equal(m.season, 2);
  assert.equal(m.episode, 5);
  assert.equal(m.epTitle, 'Der Geist von Harrenhal');
  assert.equal(m.key, 'tmdb:series:1399:s2e5');
});

test('parseMedia handles movies and German streaming site titles across many sites', () => {
  const movie = Z.parseMedia({
    url: 'https://www.example.com/watch/film/inception/27205',
    title: 'Inception | Example',
    dateText: '2010'
  });
  assert.equal(movie.type, 'movie');
  assert.equal(movie.tmdb, '27205');
  assert.equal(movie.title, 'Inception');
  assert.equal(movie.year, 2010);

  const episode = Z.parseMedia({
    url: 'https://example.org/serie/dark/staffel-2/episode-4',
    title: 'Dark Staffel 2 Episode 4 Stream Deutsch - Example'
  });
  assert.equal(episode.type, 'series');
  assert.equal(episode.title, 'Dark');
  assert.equal(episode.season, 2);
  assert.equal(episode.episode, 4);

  const film = Z.parseMedia({
    url: 'https://example.com/films/1234-der-untergang.html',
    title: 'Der Untergang (2004) Ganzer Film Deutsch HD Stream - Example'
  });
  assert.equal(film.title, 'Der Untergang');
  assert.equal(film.year, 2004);
});

test('parseMedia extracts IMDb id and season/episode from JSON-LD', () => {
  const m = Z.parseMedia({
    url: 'https://example.org/watch/something',
    title: 'Breaking Bad',
    jsonLd: {
      '@type': 'TVEpisode',
      sameAs: 'https://www.imdb.com/title/tt0903747/',
      partOfSeries: { name: 'Breaking Bad' },
      seasonNumber: 3,
      episodeNumber: 7
    }
  });
  assert.equal(m.imdb, 'tt0903747');
  assert.equal(m.type, 'series');
  assert.equal(m.season, 3);
  assert.equal(m.episode, 7);
  assert.equal(m.key, 'imdb:tt0903747:s3e7');
});

test('parseQuery handles manual user subtitle search inputs', () => {
  const a = Z.parseQuery('Game of Thrones S1E3');
  assert.equal(a.title, 'Game of Thrones');
  assert.equal(a.type, 'series');
  assert.equal(a.season, 1);
  assert.equal(a.episode, 3);

  const b = Z.parseQuery('Dark Staffel 2 Folge 4');
  assert.equal(b.title, 'Dark');
  assert.equal(b.season, 2);
  assert.equal(b.episode, 4);

  const c = Z.parseQuery('Der Untergang 2004');
  assert.equal(c.title, 'Der Untergang');
  assert.equal(c.year, 2004);
  assert.equal(c.season, 0);

  const d = Z.parseQuery('tt0944947 1 2');
  assert.equal(d.imdb, 'tt0944947');
  assert.equal(d.season, 1);
  assert.equal(d.episode, 2);
});

test('rankSubs normalizes languages, ranks 23.976 WEB/BluRay above PAL DVD and demotes forced subs', () => {
  const ranked = Z.rankSubs([
    { id: '1', lang: 'deu', url: 'https://subs.example.org/f/1', movieReleaseName: 'Game.of.Thrones.S01E01.German.FORCED.srt', fpsMilli: 23976 },
    { id: '2', lang: 'deu', url: 'https://subs.example.org/f/2', movieReleaseName: 'Game.of.Thrones.S01E01.German.DVDRip.Retail', releaseFormat: 'DVD', releaseOther: 'Retail', fpsMilli: 25000 },
    { id: '3', lang: 'deu', url: 'https://subs.example.org/f/3', movieReleaseName: 'Game.of.Thrones.S01E01.1080p.WEB-DL.German', fpsMilli: 23976 },
    { id: '4', lang: 'deu', url: 'https://subs.example.org/f/4', movieReleaseName: 'Game.of.Thrones.S01E01.720p.BluRay.x264.DEUTSCH', releaseFormat: 'BluRay', fpsMilli: 23976 },
    { id: '7', lang: 'deu', url: 'https://subs.example.org/f/7', subtitleFileName: 'Dark.S01E01.pt-BR.srt', movieReleaseName: 'Dark.S01E01', releaseFormat: 'BluRay', fpsMilli: 24000 },
    { id: '5', lang: 'tur', url: 'https://subs.example.org/f/5', movieReleaseName: 'Game.of.Thrones.S01E01.BluRay.TR', fpsMilli: 23976 },
    { id: '6', lang: 'eng', url: 'https://subs.example.org/f/6', movieReleaseName: 'Game.of.Thrones.S01E01.WEB-DL.EN', fpsMilli: 23976 }
  ]);
  const de = ranked.filter(t => t.lang === 'de');
  assert.equal(de.length, 5);
  assert.equal(de[0].id, 'ext:3'); // WEB-DL 23.976 first
  assert.equal(de[1].id, 'ext:4'); // BluRay 23.976 second
  assert.equal(de[4].id, 'ext:7'); // Mislabeled pt-BR demoted below forced
  assert.ok(ranked.some(t => t.lang === 'tr' && t.id === 'ext:5'));
  assert.ok(ranked.some(t => t.lang === 'en' && t.id === 'ext:6'));
  assert.equal(Z.normLang('Deutsch'), 'de');
  assert.equal(Z.normLang('Türkçe'), 'tr');
});

test('parseMedia ignores generic site H1/og:title slogans and uses embedded player metadata', () => {
  const embedded = Z.parseMedia({
    url: 'https://example.com/watch/feature',
    embedUrl: 'https://player.example.org/embed/movie/493922?subtitles=auto',
    title: 'Hereditary - Example',
    ogTitle: 'Example - Watch Free Movies & Shows'
  });
  assert.equal(embedded.title, 'Hereditary');
  assert.equal(embedded.tmdb, '493922');
  assert.equal(embedded.type, 'movie');
  assert.equal(embedded.key, 'tmdb:movie:493922');

  const dated = Z.parseMedia({
    url: 'https://example.org/movie/493922',
    title: 'Hereditary (2018) - Watch Free | Example',
    h1: 'Example - Watch Movies and TV Shows Online',
    ogTitle: 'Example - Free Movies & TV, No Login'
  });
  assert.equal(dated.title, 'Hereditary');
  assert.equal(dated.tmdb, '493922');
  assert.equal(dated.year, 2018);

  const branded = Z.parseMedia({
    url: 'https://example.com/movie/493922',
    title: 'Hereditary (2018) | Example',
    ogTitle: 'Example - Watch Free Movies & TV Shows Online'
  });
  assert.equal(branded.title, 'Hereditary');
  assert.equal(branded.tmdb, '493922');

  const heading = Z.parseMedia({
    url: 'https://www.example.org/watch/movie/493922',
    embedUrl: 'https://player.example.com/embed/movie/493922',
    title: 'Example Player',
    h1: 'Hereditary'
  });
  assert.equal(heading.title, 'Hereditary');
  assert.equal(heading.tmdb, '493922');
  assert.equal(heading.type, 'movie');
});

test('mergeMeta combines top page, intermediate embed iframe and player frame cleanly', () => {
  const top = Z.parseMedia({ url: 'https://example.com/watch/feature', title: 'Hereditary - Example', ogTitle: 'Example - Watch Free Movies & Shows' });
  const mid = Z.parseMedia({ url: 'https://player.example.org/embed/movie/493922', title: 'Hereditary 2018' });
  const merged = Z.mergeMeta(top, mid);
  assert.equal(merged.title, 'Hereditary');
  assert.equal(merged.tmdb, '493922');
  assert.equal(merged.type, 'movie');
  assert.equal(merged.year, 2018);
  assert.equal(merged.key, 'tmdb:movie:493922');

  const multiLevel = Z.mergeMeta(
    Z.parseMedia({ url: 'https://example.com/watch/random-id', title: 'Game of Thrones - Stream Online' }),
    Z.parseMedia({ url: 'https://embed.example.org/tv/1399/2/5' }),
    Z.parseMedia({ url: 'https://player.example.org/e/abc123', title: 'Player' })
  );
  assert.equal(multiLevel.title, 'Game of Thrones');
  assert.equal(multiLevel.tmdb, '1399');
  assert.equal(multiLevel.type, 'series');
  assert.equal(multiLevel.season, 2);
  assert.equal(multiLevel.episode, 5);
  assert.equal(multiLevel.key, 'tmdb:series:1399:s2e5');

  // Episode metadata in the player overrides the top page's movie category.
  const series = Z.mergeMeta(
    Z.parseMedia({ url: 'https://example.com/movie/only-murders-in-the-building', title: 'Only Murders in the Building Stream Deutsch | Example' }),
    Z.parseMedia({ url: 'https://player.example.org/embed/abc123', title: 'Only Murders in the Building · S1 · E1' })
  );
  assert.equal(series.type, 'series');
  assert.equal(series.season, 1);
  assert.equal(series.episode, 1);
});

/** a page with these JSON-LD blocks and nothing else */
const pageWith = blocks => ({ title: '', querySelector: () => null, querySelectorAll: s => /ld\+json/.test(s) ? blocks.map(textContent => ({ textContent })) : [] });
test('collectMeta reads episode identifiers from a generic iframe, not an arbitrary watch ID', () => {
  const href = 'https://example.com/watch/493922';
  assert.equal(Z.parseMedia({ url: href }).tmdb, '');
  const doc = pageWith([]);
  const frame = { getAttribute: name => name === 'src' ? 'https://player.example.org/embed/tv/1399/2/5' : null };
  doc.querySelectorAll = selector => selector === 'iframe[src]' ? [frame] : [];
  assert.equal(Z.collectMeta(doc, { location: { href } }).key, 'tmdb:series:1399:s2e5');
});

test('a broken JSON-LD block does not hide the next one, and an old-style address does not end the search', () => {
  const m = Z.collectMeta(pageWith(['{"@type": "Movie", oops', '{"@type":"Movie","name":"Das Boot","datePublished":"1981-09-17"}']), { location: { href: 'https://example.com/film' } });
  assert.equal(m.title, 'Das Boot'); assert.equal(m.year, 1981);
  assert.equal(Z.parseMedia({ url: 'https://example.com/watch/film/F%FCr-immer/27205' }).tmdb, '27205');
});

test('season-only metadata never invents an episode, and subtitle releases tagged with a wrong episode stay out', () => {
  const m = Z.parseMedia({ title: 'Beispiel', playerTitle: 'Staffel 1 · Anfang', typeHint: 'series', activeSeason: 1 });
  assert.deepEqual([m.type, m.season, m.episode], ['series', 1, 0]);
  const item = (id, release) => ({ id, lang: 'deu', url: 'https://subs.example.org/' + id, movieReleaseName: release });
  const files = Z.rankSubs([item('wrong', 'Beispiel.S03E06'), item('right', 'Beispiel.S03E07'), item('unknown', 'Beispiel.German')], { season: 3, episode: 7 });
  assert.deepEqual(files.map(t => t.id), ['ext:right', 'ext:unknown']);
});
