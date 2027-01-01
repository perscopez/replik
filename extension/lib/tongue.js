/* Replik: is this text German? Counts small everyday words, no dictionary needed. Used for web pages and for videos that do not say which language is spoken. */
(function (Z) {
  'use strict';

  const set = s => new Set(s.split(' '));
  const DE = set('der die das und ist nicht ein eine einen einem einer eines zu mit auf für von im dem den des sich auch es ich wir ihr sie er war waren sind wird werden hat haben hatte nach bei aus wie oder aber wenn dass über um noch nur kann als am zum zur durch was mehr wurde wurden bis vor unter gegen seit sein seine ihre ihren du dich mich mir uns man kein keine sehr schon hier so da doch');
  const OTHERS = [
    'the and of to is in that it for was with as his on be at by this had not are but from or have an they which you were her all she there would their we him been has when who will more no if out so what up its about into than them can only other some could these then do any my now our over also your how',
    've bir bu da de için ile çok daha ne gibi ama kadar sonra olan olarak var yok mı mi mu ki en o her değil ben sen biz siz onlar şey olduğu ise ya hem nasıl neden',
    'le la les de des et un une du en que qui dans est pour pas sur au par plus ce il elle avec sont ne se vous nous mais ou où cette son ses leur aux je tu être été fait comme',
    'el la los las de que y en un una por con para es se no su al lo como más pero sus le ya o este sí porque esta entre cuando muy sin sobre también me hasta hay donde',
    'il lo la i gli le di a da in con su per tra fra e è un una che non sono si ma come più anche questo della dei delle nel alla del al ho ha',
    'de het een van en in is dat op te zijn met voor niet die aan er om ook als dan maar bij nog uit wordt door naar heeft hebben was werd ik je hij ze wij deze dit',
    'og at er en et den til på de med det som af for ikke der var han har jeg men om vi kan sig fra være hun och att är av inte jag på med ett'
  ].map(set);

  /** 1: German for sure · -1: another language · 0: too little to tell (headings, captions) */
  Z.tongue = function (text) {
    const words = text.toLowerCase().match(/\p{L}+/gu) || []; let de = 0;
    const n = OTHERS.map(() => 0);
    for (const w of words) { if (DE.has(w)) de++; OTHERS.forEach((o, i) => { if (o.has(w)) n[i]++; }); }
    const other = Math.max(...n);
    if (de >= 2 && de / words.length >= .16 && de > 1.5 * other) return 1;
    return other >= 2 && other / words.length >= .16 && other > 1.5 * de ? -1 : 0;
  };

  if (typeof module !== 'undefined') module.exports = Z;
})(globalThis.Zeile ||= {});
