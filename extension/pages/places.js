/* Replik: Keşfet — curated programme booklet grouped by what you want to do (izle, dinle, oku). */
(function (Z) {
  'use strict';

  /* [name, url, difficulty ('kolay' | 'orta' | 'zor'), note] — first entry in each group is featured. */
  Z.PLACES = {
    watch: [
      ['Easy German', 'https://www.youtube.com/@EasyGerman/videos', 'kolay', 'Sokakta gerçek insanlarla doğal konuşmalar; ilk haftadan kulağını canlı Almancaya alıştırmak isteyenler için.'],
      ['Deutsch lernen mit der DW', 'https://www.youtube.com/@DWLearnGerman/videos', 'kolay', 'Nicos Weg gibi hikâye odaklı dizilerle adım adım ilerlemek isteyenler için.'],
      ['CHECKER WELT', 'https://www.youtube.com/@Checkerwelt/videos', 'orta', 'Açık, akıcı anlatımla kısa keşif bölümleri izlemek isteyenler için.'],
      ['Dinge Erklärt – Kurzgesagt', 'https://www.youtube.com/@KurzgesagtDE/videos', 'orta', 'Görsel bilim anlatılarıyla zengin kelime dağarcığı edinmek isteyenler için.'],
      ['SWR Handwerkskunst', 'https://www.youtube.com/@Handwerkskunst/videos', 'orta', 'Sakin tempoda zanaat belgeselleri; somut ve berrak anlatım arayanlar için.'],
      ['MrWissen2go', 'https://www.youtube.com/@MrWissen2go/videos', 'orta', 'Güncel olaylar, siyaset ve tarihi derli toplu dinlemek isteyenler için.'],
      ['Terra X History', 'https://www.youtube.com/@terraxhistory/videos', 'orta', 'Sinematik anlatımlı kısa ve uzun tarih belgeselleri izlemek isteyenler için.'],
      ['Quarks', 'https://www.youtube.com/@Quarks/videos', 'orta', 'Günlük yaşam bilimini anlaşılır örnekler ve araştırmalarla izlemek isteyenler için.'],
      ['NDR Doku', 'https://www.youtube.com/@NDRDoku/videos', 'orta', 'Kuzey Almanya’dan gerçek insan portreleri ve doğal diyaloglar arayanlar için.'],
      ['ARTEde', 'https://www.youtube.com/@artede/videos', 'zor', 'Avrupa kültürü, toplum ve sinema üzerine derinlikli belgeseller izlemek isteyenler için.']
    ],
    listen: [
      ['DW Langsam gesprochene Nachrichten', 'https://learngerman.dw.com/de/langsam-gesprochene-nachrichten/s-60040332', 'orta', 'Yavaş ve tane tane okunan haberleri tam metniyle takip ederek kulağını açmak isteyenler için.'],
      ['Deutsch mit Rieke', 'https://www.youtube.com/@DeutschmitRieke/videos', 'kolay', 'Sakin, temiz telaffuz ve doğal gündelik ifadeleri acele etmeden dinlemek isteyenler için.'],
      ['Deutschlandfunk Nova', 'https://www.deutschlandfunknova.de/', 'orta', 'Modern kültür, psikoloji ve bilim üzerine akıcı radyo yayınları dinlemek isteyenler için.'],
      ['tagesschau', 'https://www.youtube.com/@tagesschau/videos', 'zor', 'Günün haber bültenleriyle ölçünlü Almanca temposuna alışmak isteyenler için.']
    ],
    read: [
      ['nachrichtenleicht', 'https://www.nachrichtenleicht.de/', 'kolay', 'Haftanın haberlerini sade ve kısa cümlelerle okuyarak alışkanlık edinmek isteyenler için.'],
      ['tagesschau in Einfacher Sprache', 'https://www.tagesschau.de/tagesschau_in_einfacher_sprache', 'kolay', 'Günün gelişmelerini yalın ve berrak bir Almancayla okumak isteyenler için.'],
      ['Klexikon', 'https://klexikon.zum.de/wiki/Klexikon:Willkommen_im_Klexikon', 'kolay', 'Yalın dille yazılmış ansiklopedi maddelerini merakla okumak isteyenler için.'],
      ['DW Top-Thema', 'https://learngerman.dw.com/de/top-thema/s-55861562', 'orta', 'Güncel konular üzerine orta düzeyde kısa ve odaklı metinler arayanlar için.'],
      ['logo!', 'https://www.logo.de/', 'orta', 'Güncel haberleri ağır olmayan, açık bir basın diliyle okumak isteyenler için.'],
      ['Wikipedia (DE)', 'https://de.wikipedia.org/wiki/Wikipedia:Hauptseite', 'orta', 'Merak ettiğin herhangi bir konuda uzun ve serbest okuma yapmak isteyenler için.'],
      ['ZEIT ONLINE', 'https://www.zeit.de/index', 'zor', 'Nitelikli makale, kültür ve gündem analizleriyle derin okuma arayanlar için.'],
      ['DER SPIEGEL', 'https://www.spiegel.de/', 'zor', 'Derinlemesine haber, röportaj ve çözümlemelerle üst düzey basın okumak isteyenler için.']
    ]
  };

  const GROUPS = [
    ['watch', 'İzle', 'Kanallar ve belgeseller'],
    ['listen', 'Dinle', 'Berrak konuşma, radyo ve haber bültenleri'],
    ['read', 'Oku', 'Sade haberlerden nitelikli basına']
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

    const readGuide = Z.device === 'Mac'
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
