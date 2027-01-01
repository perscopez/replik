/* Replik: Keşfet — directory of German channels, audio, and reading sources. */
(function (Z) {
  'use strict';

  /* [name, url, difficulty ('kolay' | 'orta' | 'zor'), note] — first entry in each group is featured. */
  Z.PLACES = {
    watch: [
      ['Easy German', 'https://www.youtube.com/@EasyGerman/videos', 'kolay', 'Sokak röportajları ve günlük konuşmalar; Almanca ve İngilizce altyazılı.'],
      ['Deutsch lernen mit der DW', 'https://www.youtube.com/@DWLearnGerman/videos', 'kolay', 'Nicos Weg dizisi ve seviyeye göre hazırlanmış ders videoları.'],
      ['CHECKER WELT', 'https://www.youtube.com/@Checkerwelt/videos', 'orta', 'Çocuklar için yapılmış kısa keşif bölümleri; açık ve anlaşılır dil.'],
      ['Dinge Erklärt – Kurzgesagt', 'https://www.youtube.com/@KurzgesagtDE/videos', 'orta', 'Bilim ve teknoloji üzerine animasyon videoları; net ve düzenli anlatım.'],
      ['SWR Handwerkskunst', 'https://www.youtube.com/@Handwerkskunst/videos', 'orta', 'Ustaların işini anlatan sakin zanaat belgeselleri; günlük somut kelimeler.'],
      ['MrWissen2go', 'https://www.youtube.com/@MrWissen2go/videos', 'orta', 'Tarih, siyaset ve güncel olayları özetleyen kısa bilgilendirme videoları.'],
      ['Terra X History', 'https://www.youtube.com/@terraxhistory/videos', 'orta', 'ZDF’nin tarih belgeselleri; kısa bölümler ve tam uzunlukta yapımlar.'],
      ['Quarks', 'https://www.youtube.com/@Quarks/videos', 'orta', 'WDR’nin bilim ve sağlık kanalı; gündelik soruları deneylerle açıklar.'],
      ['NDR Doku', 'https://www.youtube.com/@NDRDoku/videos', 'orta', 'Kuzey Almanya’dan günlük yaşam ve meslek belgeselleri; doğal konuşma dili.'],
      ['ARTEde', 'https://www.youtube.com/@artede/videos', 'zor', 'Avrupa kültürü, toplum ve tarih üzerine uzun belgeseller.']
    ],
    listen: [
      ['DW Langsam gesprochene Nachrichten', 'https://learngerman.dw.com/de/langsam-gesprochene-nachrichten/s-60040332', 'orta', 'Yavaş okunan günlük haberler ve birebir metni.'],
      ['Deutsch mit Rieke', 'https://www.youtube.com/@DeutschmitRieke/videos', 'kolay', 'Yavaş tempolu, günlük ifadeler ve telaffuz üzerine sohbet videoları.'],
      ['Deutschlandfunk Nova', 'https://www.deutschlandfunknova.de/', 'orta', 'Kültür, bilim ve gündem üzerine genç yetişkinlere yönelik radyo yayınları.'],
      ['tagesschau', 'https://www.youtube.com/@tagesschau/videos', 'zor', 'ARD’nin günlük ana haber bültenleri; standart haber Almancası.']
    ],
    read: [
      ['nachrichtenleicht', 'https://www.nachrichtenleicht.de/', 'kolay', 'Haftalık haberler, kısa cümleler ve sesli okuma seçeneğiyle.'],
      ['tagesschau in Einfacher Sprache', 'https://www.tagesschau.de/tagesschau_in_einfacher_sprache', 'kolay', 'Günün haberlerinin sadeleştirilmiş ve kısa metinleri.'],
      ['Klexikon', 'https://klexikon.zum.de/wiki/Klexikon:Willkommen_im_Klexikon', 'kolay', 'Çocuklar ve öğrenciler için sade dille yazılmış çevrim içi ansiklopedi.'],
      ['DW Top-Thema', 'https://learngerman.dw.com/de/top-thema/s-55861562', 'orta', 'Güncel bir konu üzerine orta düzey metin, ses kaydı ve kelime listesi.'],
      ['logo!', 'https://www.logo.de/', 'orta', 'ZDF’nin genç okurlar için hazırladığı sade haber sitesi.'],
      ['Wikipedia (DE)', 'https://de.wikipedia.org/wiki/Wikipedia:Hauptseite', 'orta', 'Herhangi bir konuda serbest uzun okuma için Almanca Vikipedi.'],
      ['ZEIT ONLINE', 'https://www.zeit.de/index', 'zor', 'Haftalık gazetenin uzun makaleleri, kültür ve siyaset yazıları.'],
      ['DER SPIEGEL', 'https://www.spiegel.de/', 'zor', 'Güncel haberler, röportajlar ve uzun dosya yazıları.']
    ]
  };

  const GROUPS = [
    ['watch', 'İzle', 'YouTube kanalları ve belgeseller'],
    ['listen', 'Dinle', 'Yavaş haberler, radyo ve bültenler'],
    ['read', 'Oku', 'Basit haberler ve Almanca basın']
  ];

  Z.filterPlaces = function (list, level) {
    const arr = Array.isArray(list) ? list : [];
    if (!level || level === 'all') return arr.slice();
    return arr.filter(x => x && x[2] === level);
  };

  Z.viewPlaces = async function () {
    const h = Z.h;
    if (navigator.onLine === false) {
      return {
        nodes: [
          Z.part.head({ title: 'Keşfet' }),
          Z.part.empty({
            icon: 'compass',
            title: 'Keşfet için internet gerekir',
            text: 'Çevrimdışıyken kitaplıktaki metinlerin ve kendi filmlerin açılır.',
            act: [
              h('a.act.main', { href: '#kitaplik' }, 'Kitaplığa git'),
              h('a.act', { href: 'kino.html' }, 'Kendi filmini aç')
            ]
          })
        ]
      };
    }

    let level = 'all';
    const body = h('div.k-groups');

    const tabs = Z.part.tabs({
      items: [['all', 'Hepsi'], ['kolay', 'Kolay'], ['orta', 'Orta'], ['zor', 'Zor']],
      value: level,
      label: 'Zorluğa göre süz',
      on: v => { level = v; draw(); }
    });

    const entryRow = ([name, url, diff, note], featured) => h('a.' + (featured ? 'k-feat' : 'k-row'), {
      href: url,
      target: '_blank',
      rel: 'noopener noreferrer'
    },
    h('div.k-top', null,
      h('span.k-name', { lang: 'de' }, name),
      h('span.k-end', null,
        h('span.k-diff', null, diff),
        Z.icon('external', 14))),
    h('p.k-note', null, note));

    const readGuide = Z.device === 'PC'
      ? 'Almanca bir sayfada Alt+Shift+Z tuşlarına bas ya da Replik düğmesinden “Sayfayı oku”yu seç.'
      : Z.device === 'Mac'
      ? 'Herhangi bir Almanca sayfa açıkken ⌥⇧Z tuşlarına bas ya da araç çubuğundaki Replik düğmesinden “Sayfayı oku”yu seç.'
      : 'Herhangi bir Almanca sayfa açıkken adres çubuğundaki sayfa menüsünden Replik’i açıp “Sayfayı oku”ya dokun.';

    function draw() {
      const sections = [];
      for (const [key, title, lead] of GROUPS) {
        const items = Z.filterPlaces(Z.PLACES[key], level);
        if (!items.length) continue;
        const [first, ...rest] = items;
        const sheet = h('div.k-sheet', null,
          entryRow(first, true),
          rest.length ? h('div.k-rows', null, rest.map(x => entryRow(x, false))) : null);
        sections.push(h('section.k-group', null,
          h('div.k-head', null,
            h('h2', null, title),
            h('p', null, lead)),
          sheet,
          key === 'read' ? Z.part.note({ kind: 'info', text: readGuide }) : null));
      }
      body.replaceChildren(...(sections.length ? sections : [
        Z.part.empty({
          icon: 'compass',
          title: 'Bu seçimde kaynak yok',
          text: 'Tüm kaynakları görmek için süzgeci temizle.',
          act: [h('button.act', { type: 'button', on: { click: () => { level = 'all'; tabs.set('all'); draw(); } } }, 'Hepsini göster')]
        })
      ]));
    }
    draw();

    return {
      nodes: [
        Z.part.head({
          title: 'Keşfet',
          lead: 'Bir video ya da sayfa açtığında Replik kelimelerin ne kadarının tanıdık olduğunu hemen hesaplar.'
        }),
        h('div.k-bar', null, tabs),
        body
      ]
    };
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
