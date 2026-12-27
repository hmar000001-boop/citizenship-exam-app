#!/usr/bin/env node
// Builds compact, offline content bundles from the raw exports in data/source/.
// Without raw files it writes a tiny SAMPLE bundle so typecheck/tests/CI still work.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'data', 'source');
const OUT = path.join(ROOT, 'src', 'content', 'generated');
const EXAM_MINUTES = Number(process.env.EXAM_MINUTES ?? 45);
fs.mkdirSync(OUT, { recursive: true });

const CH = [['Applying for citizenship','La demande de citoyenneté'],['Rights and responsibilities','Droits et responsabilités'],['Who we are','Qui nous sommes'],['Canada’s history','L’histoire du Canada'],['Modern Canada','Le Canada moderne'],['Government','Le gouvernement'],['Elections','Les élections'],['Justice','La justice'],['Canadian symbols','Les symboles canadiens'],['Economy','L’économie'],['Canada’s regions','Les régions du Canada']];
const QUOTA = { 2: 2, 3: 2, 4: 4, 5: 2, 6: 2, 7: 2, 8: 1, 9: 2, 10: 1, 11: 2 };
const DOUBT = {
  en: [/\bwhich (statement|description|of the following (statements|descriptions))\b/i, /\b(caption|captioned|photograph|photo|sidebar|printed (beside|next)|on page \d+|image row)\b/i],
  fr: [/(quel énoncé|quelle description|quelle affirmation|lequel des énoncés)/i, /(légende|photograph|\bphoto\b|encadré latéral|à la page \d+|rangée d.images)/i],
};
const PREFIX = { en: /^(true or false, )?according to the (2021 )?(study )?guide, /i, fr: /^(vrai ou faux, )?(selon|d.après) le guide( d.étude)?( de 2021)?, /i };
const SUFFIX = { en: /,? according to the (2021 )?(study )?guide(?=\s*[?.]$)/i, fr: /,? (selon|d.après) le guide( d.étude)?( de 2021)?(?=\s*[?.]$)/i };
const RULES = {
  en: [[/^true or false[:,]? */i, ''], [/(^|[.!?] )(?:according to|in) the (?:2021 )?(?:study )?guide ?[,:] */gi, '$1'], [/,? (?:according to|as (?:described|presented) (?:in|by)|in) the (?:2021 )?(?:study )?guide(?=[?.,])/gi, ''],
    [/(^|[.!?] )the (?:2021 )?(?:study )?guide (?:says|states|reports|indicates|notes|explains)(?: that)? /gi, '$1'], [/^the (?:sidebar )?caption (?:says|states)(?: that)? /i, ''], [/^what does the (?:2021 )?guide say about /i, 'What is true about '],
    [/^how does the (?:2021 )?guide (?:describe|characterize|present) (.+)\?$/i, 'How would you best describe $1?'], [/^how does the (?:2021 )?guide define (.+)\?$/i, 'How would you define $1?'],
    [/^which (.+?) does the (?:2021 )?guide (?:describe|identify|present|name) as (.+)\?$/i, 'Which $1 is $2?'], [/^how many (.+?) does the (?:2021 )?guide say (.+?) has\?$/i, 'How many $1 does $2 have?'],
    [/^the (?:2021 )?guide (?:identifies|describes|presents) (.+?) as ((?:a|an|the|one) .+)$/i, (m, a, b) => `${a} ${/ and |s$/.test(a) ? 'are' : 'is'} ${b}`],
    [/^which (.+?) does the (?:2021 )?guide (identify|describe|name|present|list)\b ?(.*)\?$/i, (m, n, v, rest) => `Which ${n} ${/s$/.test(n.split(' of ')[0]) ? 'are' : 'is'} ${{ identify: 'identified', describe: 'described', name: 'named', present: 'presented', list: 'listed' }[v.toLowerCase()]} ${rest}`.trim() + '?'],
    [/^what does the (?:2021 )?guide say (.+?) ([a-z]+)s\?$/i, 'What does $1 $2?']],
  fr: [[/^vrai ou faux\s*\??[\s:,]*/i, ''], [/(^|[.!?] )(?:selon|d[’']après|dans) le guide(?: d[’']étude)?(?: de 2021)?\s*[,:]\s*/gi, '$1'], [/,? (?:selon|d[’']après|dans) le guide(?: d[’']étude)?(?: de 2021)?(?=\s*[?.,])/gi, ''],
    [/(^|[.!?] )le guide(?: de 2021)? (?:indique|affirme|dit|rapporte|précise|mentionne|explique) (?:que |qu[’'])/gi, '$1'], [/^la légende(?: latérale)? indique (?:que |qu[’'])/i, ''],
    [/le guide(?: d[’']étude)?(?: de 2021)? ([a-zé]+(?:-t)?)-il/gi, '$1-on'], [/(^|[.!?] )le guide(?: d[’']étude)?(?: de 2021)? (?=[a-zé])/gi, '$1On ']],
};
const tidy = (l, s) => { const t = RULES[l].reduce((x, [r, v]) => x.replace(r, v), s).trim(); return t ? t[0].toUpperCase() + t.slice(1) : s; };
// Source explanations open with audit notes (some in English inside French files).
const META = /^(?:(?:this statement is (?:true|false)|the statement (?:is false|matches[^.:]*)|l[’']énoncé (?:est (?:vrai|faux)|correspond[^.:]*))\s*[.:]\s*)?(?:(?:the source states the corrected element\s*|the source says|the (?:2021 study )?guide states|la source indique|on indique|on d[’']étude de 2021 indique|le guide d[’']étude de 2021 indique)\s*:\s*)?/i;
const STALE = [[/\b308\b/, ['Today there are 343 federal electoral districts.', 'Aujourd’hui, il y a 343 circonscriptions fédérales.']], [/(?<![-–])\b53\b/, ['Today the Commonwealth has 56 members.', 'Aujourd’hui, le Commonwealth compte 56 membres.']], [/God Save the Queen|Dieu protège la Reine/i, ['Since 2022 the Royal Anthem is “God Save the King”.', 'Depuis 2022, l’hymne royal est « Dieu protège le Roi ».']]];
const staleNote = (l, s) => STALE.filter(([r]) => r.test(s)).map(([, n]) => n[l === 'fr' ? 1 : 0]).join(' ');
const DOC = { en: /\b(heading|printed|on page \d+|directs? readers|photograph)\b/i, fr: /(titre figure|imprimée?|renvoie-t-il|à la page \d+|intertitre|photograph)/i };
const SUBJECT = { en: [/which (?:statement|description) about (.+?) (?:matches|is supported|is accurate).*$/i, 'Which of these statements is about $1?'], fr: [/quel(?:le)? (?:énoncé|description|affirmation) (?:concernant|sur|à propos de) (.+?) (?:correspond|est appuyée?|est exacte?).*$/i, 'Lequel de ces énoncés porte sur $1 ?'] };
const group = (q) => { const c = Number(q.chapter_id.slice(3)); return c >= 3 && c <= 5 ? 0 : [2, 6, 7, 8].includes(c) ? 1 : 2; };
// "Which statement" items: distractors now come from unrelated chapters, so only one option fits.
function repair(l, family) {
  const right = family.map((q) => ({ g: group(q), t: q.key.correct_answer }));
  return family.map((q, i) => {
    const others = right.filter((r) => r.g !== group(q) && r.t !== q.key.correct_answer);
    const pick = [0, 1, 2].map((k) => others[(i * 7 + (k * others.length) / 3 | 0) % others.length].t);
    const m = SUBJECT[l][0].exec(q.question_stem);
    return { ...q, recovered: true, question_stem: m ? SUBJECT[l][1].replace('$1', m[1]) : q.question_stem, key: { ...q.key, correct_option: 'A' }, options: [q.key.correct_answer, ...pick].map((text, k) => ({ label: 'ABCD'[k], text })) };
  });
}
// All source content lives in one committed file, so it cannot be half uploaded or git-ignored.
const PACK_FILE = path.join(process.cwd(), 'content-pack', 'content.json');
const PACK = fs.existsSync(PACK_FILE) ? JSON.parse(fs.readFileSync(PACK_FILE, 'utf8')) : null;
const read = (name) => PACK?.[name];
const num = (id) => Number(id.split(/[-Q]+/).pop());
const jsonl = (f) => read(`questions/${f}`).trim().split('\n').map((l) => JSON.parse(l));
const clean = (l, s) => { const t = s.replace(PREFIX[l], '').replace(SUFFIX[l], ''); return t[0].toUpperCase() + t.slice(1); };

function load(l) {
  const keys = new Map(jsonl(`answer_keys_${l}.jsonl`).map((k) => [k.question_id, k]));
  const all = jsonl(`learner_questions_${l}.jsonl`).map((q) => ({ ...q, key: keys.get(q.question_id) }));
  const [fam, cap] = DOUBT[l];
  const isFam = (q) => q.question_type === 'MCQ' && fam.test(q.question_stem);
  const isDoc = (q) => !isFam(q) && (cap.test(`${q.question_stem} ${q.key.correct_answer}`) || DOC[l].test(q.question_stem));
  return { keep: [...all.filter((q) => !isFam(q) && !isDoc(q)), ...repair(l, all.filter(isFam))], dropped: all.filter(isDoc) };
}

const HAND = Object.fromEntries(['en', 'fr'].map((l) => [l, new Map((read(`rewrites_${l}.txt`) ?? '').trim().split('\n').filter(Boolean).map((x) => { const [i, ...r] = x.split('|'); return [Number(i), r]; }))]));

function toQuestion(l, q, id) {
  const tf = q.question_type === 'TRUE_FALSE';
  const right = tf ? (q.key.correct_answer === 'TRUE' ? 'A' : 'B') : q.key.correct_option;
  const opts = tf ? (l === 'fr' ? ['Vrai', 'Faux'] : ['True', 'False']).map((text, i) => ({ label: 'AB'[i], text })) : q.options;
  const first = opts.find((o) => o.label === right);
  if (!first) throw new Error(`No correct option for ${q.question_id}`);
  const chapterId = 900 + num(q.chapter_id), lessonId = 5000 + num(q.lesson_id);
  const note = staleNote(l, `${q.question_stem} ${first.text}`);
  const fix = (s) => (note ? s : tidy(l, s));
  const [stem, answer, why, wrong] = HAND[l].get(id) ?? [];
  return { hand: HAND[l].has(id), recovered: q.recovered, stale: Boolean(note), id, conceptId: `r3-${id}`, type: tf ? 'tf' : 'mc', text: stem || fix(q.question_stem), options: wrong ? [answer || fix(first.text), ...wrong.split('~')] : [first, ...opts.filter((o) => o !== first)].map((o) => (tf ? (answer && answer !== first.text ? (o === first ? answer : first.text) : o.text) : o === first && answer ? answer : fix(o.text))), correctIndex: 0, explanation: [why || (tidy(l, q.key.explanation.replace(META, '').replace(/^the source (?:states|says|names|dates|places|gives|identifies|reports) (?:that )?/i, (m) => (/that $/i.test(m) ? '' : 'The guide ' + m.slice(11)))) || (l === 'fr' ? 'C’est exact.' : 'This is correct.')), note].filter(Boolean).join(' '), origin: 'lesson', lessonId, chapterId, inferred: false };
}

function oath(l, old) {
  const xml = old.data.content.find((x) => x.id === 18).data.replace(/<[^>]+>/g, '');
  const m = (l === 'en' ? /I swear[\s\S]*?(Canadian citizen\.)/ : /Je jure[\s\S]*?(citoyen canadien\.)/i).exec(xml);
  if (!m) throw new Error(`Oath text not found (${l})`);
  return [{ k: 'h', t: l === 'en' ? 'The Oath of Citizenship' : 'Le serment de citoyenneté' }, ...m[0].split(/\n+/).map((t) => ({ k: 'p', t: t.trim() })).filter((b) => b.t)];
}

function lessonsFor(l, old, questions) {
  return Array.from({ length: 72 }, (_, i) => {
    const n = i + 1;
    const md = read(`summaries/${l}/LU-${String(n).padStart(3, '0')}.md`);
    const blocks = md.slice(md.indexOf('\n## ')).split('\n').map((s) => s.trim()).filter((s) => s && !/^## (Summary|Résumé)$/.test(s))
      .map((s) => s.startsWith('## ') ? { k: 'h', t: s.slice(3) } : s.startsWith('- ') ? { k: 'li', t: s.slice(2) } : { k: 'p', t: s });
    if (n === 4) blocks.push(...oath(l, old));
    if (n === 50) blocks.push({ k: 'p', t: l === 'en' ? 'Since 2022, **King Charles III** has been Canada’s Sovereign and Head of State.' : 'Depuis 2022, le **roi Charles III** est le souverain et le chef d’État du Canada.' });
    const note = staleNote(l, blocks.map((b) => b.t).join(' ').match(/[^.]*(circonscriptions|districts|nations)[^.]*/gi)?.join(' ') ?? '');
    if (note && !blocks.some((b) => /343|56 (members|membres)/.test(b.t))) blocks.push({ k: 'p', t: note });
    return { id: 5000 + n, chapterId: 900 + Number(/CH-(\d+)/.exec(md)[1]), order: n, title: md.split('\n')[0].split('—')[1].trim(), blocks, hasAudio: false, questionIds: questions.filter((q) => q.lessonId === 5000 + n).map((q) => q.id) };
  });
}

// Audit words or an obviously longer right answer make a question a poor exam item.
const weak = (q) => !q.hand && (/guide|caption|photograph|diagram|légende|diagramme|2021/i.test([q.text, ...q.options].join(' ')) || (q.type === 'mc' && q.options[0].length > 1.8 * Math.max(...q.options.slice(1).map((o) => o.length))));
const EXAM_COUNT = 40;
// Each chapter is a queue: a question comes back only after the rest of its chapter has been used.
function examsFor(l, questions) {
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647);
  const shuffle = (a) => a.map((x) => [rnd(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const slots = Object.entries({ 2: 2, 3: 1, 4: 5, 5: 2, 6: 2, 7: 2, 8: 1, 9: 2, 10: 1, 11: 2 }).map(([c, n]) => ({ n, pool: questions.filter((q) => q.chapterId === 900 + Number(c) && !q.recovered && !q.stale && !weak(q)).map((q) => q.id), queue: [] }));
  return Array.from({ length: EXAM_COUNT }, (_, i) => {
    const ids = [];
    for (const s of slots) {
      for (let k = 0; k < s.n; ) {
        if (!s.queue.length) s.queue = shuffle(s.pool);
        const id = s.queue.shift();
        if (ids.includes(id)) continue;
        ids.push(id);
        k++;
      }
    }
    return { id: i + 1, order: i + 1, title: `${l === 'fr' ? 'Examen blanc' : 'Mock Test'} ${i + 1}`, kind: 'mock', durationMin: EXAM_MINUTES, questionIds: ids };
  });
}

function sampleBundle(lang) {
  const fr = lang === 'fr';
  const mk = (id, lessonId, chapterId, text, opts, expl, type = 'mc') => ({
    id, conceptId: 'c' + id, type, text, options: opts, correctIndex: 0, explanation: expl,
    origin: 'lesson', lessonId, chapterId, inferred: false,
  });
  const qs = [
    mk(1, 11, 1, fr ? 'Quelle est la capitale du Canada ?' : 'What is the capital of Canada?', fr ? ['Ottawa', 'Toronto', 'Montréal', 'Québec'] : ['Ottawa', 'Toronto', 'Montreal', 'Quebec City'], fr ? 'Ottawa est la capitale nationale.' : 'Ottawa is the national capital.'),
    mk(2, 11, 1, fr ? 'Le Canada est une monarchie constitutionnelle.' : 'Canada is a constitutional monarchy.', fr ? ['Vrai', 'Faux'] : ['True', 'False'], fr ? 'Le Canada a un monarque et une constitution.' : 'Canada has a monarch and a constitution.', 'tf'),
    mk(3, 11, 1, fr ? 'Combien de provinces compte le Canada ?' : 'How many provinces does Canada have?', ['10', '8', '12', '13'], fr ? 'Le Canada compte 10 provinces et 3 territoires.' : 'Canada has 10 provinces and 3 territories.'),
    mk(4, 12, 2, fr ? 'Qui est le chef d’État du Canada ?' : 'Who is Canada’s head of state?', fr ? ['Le monarque', 'Le premier ministre', 'Le juge en chef', 'Le président'] : ['The monarch', 'The prime minister', 'The chief justice', 'The president'], ''),
    mk(5, 12, 2, fr ? 'Le vote se fait par scrutin secret.' : 'Voting is done by secret ballot.', fr ? ['Vrai', 'Faux'] : ['True', 'False'], '', 'tf'),
    mk(6, 12, 2, fr ? 'Quel âge faut-il avoir pour voter ?' : 'How old must you be to vote?', fr ? ['18 ans', '16 ans', '21 ans', '25 ans'] : ['18', '16', '21', '25'], ''),
  ];
  const questions = Object.fromEntries(qs.map((q) => [q.id, q]));
  return {
    lang, sample: true, passMark: 15, examSize: 20, examMinutes: EXAM_MINUTES,
    chapters: [
      { id: 1, order: 1, title: fr ? 'Exemple : Qui nous sommes' : 'Sample: Who We Are', lessonIds: [11] },
      { id: 2, order: 2, title: fr ? 'Exemple : Élections' : 'Sample: Elections', lessonIds: [12] },
    ],
    lessons: [
      { id: 11, chapterId: 1, order: 1, title: fr ? 'Leçon exemple 1' : 'Sample lesson 1', blocks: [{ k: 'h', t: fr ? 'Contenu fictif' : 'Placeholder content' }, { k: 'p', t: fr ? 'Ceci est un **exemple**. Ajoutez vos fichiers dans data/source.' : 'This is a **sample**. Add your files in data/source.' }], hasAudio: false, questionIds: [1, 2, 3] },
      { id: 12, chapterId: 2, order: 2, title: fr ? 'Leçon exemple 2' : 'Sample lesson 2', blocks: [{ k: 'p', t: fr ? 'Deuxième leçon exemple.' : 'Second sample lesson.' }], hasAudio: false, questionIds: [4, 5, 6] },
    ],
    questions,
    exams: [{ id: 100, order: 1, title: 'Mock Test A', kind: 'mock', durationMin: EXAM_MINUTES, questionIds: [1, 2, 3, 4, 5, 6] }],
    glossary: [{ id: 1, term: fr ? 'Monarchie' : 'Monarchy', definition: fr ? 'Régime dirigé par un roi ou une reine.' : 'A system headed by a king or queen.' }],
  };
}

function main() {
  const has = Boolean(PACK);
  let bundles = { en: sampleBundle('en'), fr: sampleBundle('fr') };
  if (has) {
    const data = { en: load('en'), fr: load('fr') };
    const enById = new Map(data.en.keep.map((q) => [q.bilingual_alignment_id, q]));
    const id = (l, q) => {
      const e = l === 'fr' && q.bilingual_alignment_status === 'EQUIVALENT' ? enById.get(q.bilingual_alignment_id) : null;
      const same = e && e.question_type === q.question_type && (q.question_type === 'MCQ' || e.key.correct_answer === q.key.correct_answer);
      return same ? 100000 + num(e.question_id) : (l === 'en' ? 100000 : 200000) + num(q.question_id);
    };
    for (const l of ['en', 'fr']) {
      const old = JSON.parse(read(`content_${l}.txt`));
      const list = data[l].keep.map((q) => toQuestion(l, q, id(l, q)));
      const lessons = lessonsFor(l, old, list);
      bundles[l] = {
        lang: l, sample: false, passMark: 15, examSize: 20, examMinutes: EXAM_MINUTES, lessons,
        chapters: CH.map((t, i) => ({ id: 901 + i, order: i + 1, title: t[l === 'fr' ? 1 : 0], lessonIds: lessons.filter((x) => x.chapterId === 901 + i).map((x) => x.id) })),
        questions: Object.fromEntries(list.map((q) => [q.id, q])), exams: examsFor(l, list),
        glossary: old.data.glossary.map((g) => ({ id: g.id, term: g.word, definition: g.definition })),
      };
    }
  } else console.warn('[build-content] content-pack/content.json missing -> writing SAMPLE bundles');
  for (const [l, b] of Object.entries(bundles)) {
    fs.writeFileSync(path.join(OUT, `content.${l}.json`), JSON.stringify(b));
    console.log(`[build-content] ${l}: lessons=${b.lessons.length} questions=${Object.keys(b.questions).length} exams=${b.exams.map((e) => e.questionIds.length)} sample=${b.sample}`);
  }
}
main();
