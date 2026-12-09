// An activity's length and dilemmas: how many each phase draws, the hours between them, how long the whole
// activity takes, and the dilemma pool (events with trigger="activity" and the activity's category), where new
// dilemmas are made.
import { S, h, escapeHtml as esc, plain, lookup, activeSource, targetFile, freshId, markDirty, buildIndex, toast, idLink } from './core.js';
import { parseXml } from './xml.js';

// LOA's limits (ActivityDefinitions): dilemmas per phase, hours between dilemmas, and the Mod Options
// "Activity dilemmas" setting, which adds dilemmas to stretch phases until the activity has at least that many.
export const PHASE_MAX = 8;
export const HOURS_MAX = 48;
export const SETTING_MIN = 5;
export const SETTING_MAX = 8;
const DEFAULT_MIN_HOURS = 2;
const DEFAULT_MAX_HOURS = 4;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const int = (v, fallback) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : fallback);

/** The activity's phases, in order. */
export function phasesOf(el) {
  return [...el.querySelectorAll(':scope > Phase')].map((p) => ({
    el: p,
    id: p.getAttribute('id') || '',
    name: plain(p.getAttribute('name')) || p.getAttribute('id') || '',
    dilemmas: clamp(int(p.getAttribute('dilemmas'), 1), 1, PHASE_MAX),
    stretch: p.getAttribute('stretch') === 'true',
  }));
}

/** Hours between dilemmas, as LOA reads them. */
export function hoursOf(el) {
  const min = clamp(int(el.getAttribute('minHours'), DEFAULT_MIN_HOURS), 1, HOURS_MAX);
  const max = Math.max(min, clamp(int(el.getAttribute('maxHours'), DEFAULT_MAX_HOURS), 1, HOURS_MAX));
  return { min, max };
}

/** How many dilemmas each phase draws when Mod Options asks for `wanted` in all (ActivityTemplate.DilemmaCounts). */
export function drawCounts(phases, wanted) {
  const counts = phases.map((p) => p.dilemmas);
  let extra = wanted - counts.reduce((a, b) => a + b, 0);
  const stretch = phases.map((p, i) => (p.stretch ? i : -1)).filter((i) => i >= 0);
  for (let n = 0; extra > 0 && stretch.length; n++, extra--) counts[stretch[n % stretch.length]]++;
  return counts;
}

/**
 * How long the dilemmas take, in days, for a number of dilemmas: a gap before each one and one more before the
 * ending, each gap a whole number of hours from minHours to maxHours.
 */
export function lengthDays(el, dilemmas) {
  const { min, max } = hoursOf(el);
  const gaps = dilemmas + 1;
  return { low: (gaps * min) / 24, mid: (gaps * (min + max)) / 2 / 24, high: (gaps * max) / 24 };
}

const days = (d) => {
  const r = Math.round(d * 10) / 10;
  return `${r} day${r === 1 ? '' : 's'}`;
};

/** "About 5 days (4–6 days)", or with the range alone when it is tight. */
export function lengthText(el, dilemmas) {
  const l = lengthDays(el, dilemmas);
  return Math.abs(l.high - l.low) < 0.05 ? `about ${days(l.mid)}` : `about ${days(l.mid)} (${days(l.low)} to ${days(l.high)})`;
}

/** The fewest and most dilemmas a run can have, whatever Mod Options is set to. */
export function dilemmaRange(el) {
  const phases = phasesOf(el);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  return { fewest: sum(drawCounts(phases, SETTING_MIN)), most: sum(drawCounts(phases, SETTING_MAX)), written: sum(phases.map((p) => p.dilemmas)) };
}

/** The phases an event is limited to by activity_phase_is, or [] for every phase. */
export function eventPhases(ev) {
  return [...ev.querySelectorAll(':scope > ShowIf Condition[type="activity_phase_is"]')]
    .flatMap((c) => (c.getAttribute('value') || '').split(/\s+/)).filter(Boolean);
}

/** The activity's dilemma pool: events with trigger="activity" and its category, one per id (a pack's override wins). */
export function poolOf(el) {
  const cat = el.getAttribute('category') || '';
  if (!cat) return [];
  const ids = new Set(S.entries.filter((e) => e.list === 'Events/Event' && e.el.getAttribute('trigger') === 'activity' && e.el.getAttribute('category') === cat).map((e) => e.id));
  return [...ids].map((id) => lookup(id)).filter((e) => e && e.el.getAttribute('trigger') === 'activity' && e.el.getAttribute('category') === cat);
}

/** The pool by phase: each phase's dilemmas (those limited to it, and those for every phase). */
export function poolByPhase(el) {
  const pool = poolOf(el);
  const phases = phasesOf(el);
  const known = new Set(phases.map((p) => p.id));
  const rows = phases.map((p) => ({ phase: p, own: pool.filter((e) => eventPhases(e.el).includes(p.id)) }));
  const everyPhase = pool.filter((e) => !eventPhases(e.el).length);
  const stray = pool.filter((e) => eventPhases(e.el).length && !eventPhases(e.el).some((id) => known.has(id)));
  return { pool, rows, everyPhase, stray };
}

/**
 * Warnings about the pool: a phase LOA skips because no dilemma fits it, or one with fewer dilemmas than it may draw
 * (LOA never draws the same dilemma twice in a run, so the phase ends early).
 */
export function poolProblems(el) {
  const out = [];
  if (!el.getAttribute('category')) return ['No category: the activity has no dilemmas until it names an event category.'];
  const { rows, everyPhase, stray } = poolByPhase(el);
  const most = drawCounts(phasesOf(el), SETTING_MAX);
  rows.forEach((r, i) => {
    const fits = r.own.length + everyPhase.length;
    if (!fits) out.push(`${r.phase.name}: no dilemma fits it, so LOA skips the phase.`);
    else if (fits < most[i]) out.push(`${r.phase.name} draws up to ${most[i]} dilemma${most[i] === 1 ? '' : 's'} but only ${fits} fit${fits === 1 ? 's' : ''} it, so LOA may move on to the next phase early.`);
  });
  for (const e of stray) out.push(`${e.label} is limited to ${eventPhases(e.el).join(', ')}, which this activity has no phase called.`);
  return out;
}

// ---------- making dilemmas ----------

const DILEMMA_XML = `<Event id="{ID}" trigger="activity" category="{CAT}" weight="10" figures="player" title="{NAME}" text="">{SHOWIF}<Option id="bold" text="" resultText="" failText=""><Check skill="Charm" difficulty="50" /><Effects><Effect type="add_activity_progress" value="10" /></Effects><OnFailure><Effect type="add_activity_progress" value="-3" /></OnFailure></Option><Option id="steady" text="" resultText=""><Effects><Effect type="add_activity_progress" value="4" /></Effects></Option><Option id="leave" text="" /></Event>`;

/** Makes a new dilemma for the activity in the active pack, limited to a phase (or for every phase when phaseId is empty). */
export function newDilemma(activity, phaseId, name) {
  const src = activeSource();
  if (!src) throw new Error('Make a content pack first: new dilemmas go into a pack.');
  const cat = activity.el.getAttribute('category');
  if (!cat) throw new Error('Give the activity a category first: its dilemmas are the events in that category.');
  // next to the pack's other dilemmas for this activity, if it has any
  const sibling = poolOf(activity.el).find((e) => e.source === src);
  const f = targetFile(src, 'Events', sibling?.file.path);
  const id = freshId(src.packId, name || `${(activity.id.split(':')[1] || 'activity')} dilemma`);
  const showIf = phaseId ? `<ShowIf><Condition type="activity_phase_is" value="${esc(phaseId)}" /></ShowIf>` : '';
  const xml = DILEMMA_XML.replace('{ID}', id).replace('{CAT}', esc(cat)).replace('{NAME}', esc(name || 'New dilemma')).replace('{SHOWIF}', showIf);
  const el = f.doc.importNode(parseXml(xml).documentElement, true);
  f.doc.documentElement.appendChild(el);
  markDirty(f);
  buildIndex();
  return el;
}

/** Turns an existing event into one of the activity's dilemmas, limited to a phase or for every phase. */
export function adoptDilemma(activity, entry, phaseId) {
  const ev = entry.el;
  ev.setAttribute('trigger', 'activity');
  ev.setAttribute('category', activity.el.getAttribute('category'));
  if (!ev.getAttribute('weight')) ev.setAttribute('weight', '10');
  const doc = ev.ownerDocument;
  let showIf = ev.querySelector(':scope > ShowIf');
  for (const c of showIf ? [...showIf.querySelectorAll(':scope > Condition[type="activity_phase_is"]')] : []) showIf.removeChild(c);
  if (phaseId) {
    if (!showIf) {
      showIf = doc.createElement('ShowIf');
      // ShowIf comes first among an event's children
      ev.insertBefore(showIf, ev.firstElementChild);
    }
    const c = doc.createElement('Condition');
    c.setAttribute('type', 'activity_phase_is');
    c.setAttribute('value', phaseId);
    showIf.insertBefore(c, showIf.firstElementChild);
  } else if (showIf && !showIf.children.length) ev.removeChild(showIf);
  markDirty(entry.file);
  buildIndex();
}

// ---------- the panel ----------

/**
 * The Edit tab's panel for an activity. opts: { readonly, onChange() after a change to the activity, gotoEl(el, tab) }.
 */
export function activityPanel(entry, opts) {
  const el = entry.el;
  const box = h('<div class="activity-panel"></div>');
  const ro = opts.readonly;
  const draw = () => {
    const phases = phasesOf(el);
    const { min, max } = hoursOf(el);
    const range = dilemmaRange(el);
    const fewest = drawCounts(phases, SETTING_MIN);
    const most = drawCounts(phases, SETTING_MAX);
    const midDays = Math.round(lengthDays(el, range.fewest).mid * 10) / 10;
    const { rows, everyPhase, stray } = poolByPhase(el);
    const problems = poolProblems(el);
    const src = activeSource();
    const canMake = !!src && !!el.getAttribute('category');
    const adoptable = src ? S.entries.filter((e) => e.source === src && e.list === 'Events/Event' && !(e.el.getAttribute('trigger') === 'activity' && e.el.getAttribute('category') === el.getAttribute('category'))) : [];
    const phaseOpts = `<option value="">every phase</option>${phases.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}`;
    const dilemmaLi = (e) => `<li>${idLink(e.id)}${e.source.isLoa ? '' : ` <span class="muted small">(${esc(e.source.label)})</span>`} <span class="muted small">weight ${esc(e.el.getAttribute('weight') || '10')}</span></li>`;
    box.innerHTML = `
      <div class="gsec-h">Length and dilemmas</div>
      ${ro ? '<p class="muted small">Copy the activity to your pack to change these. You can still add dilemmas to it from your pack.</p>' : ''}
      <table class="act-phases">
        <thead><tr><th>Phase</th><th title="How many dilemmas the phase puts up, 1 to ${PHASE_MAX}">Dilemmas</th><th title="Mod Options' Activity dilemmas setting can add dilemmas to this phase">Can stretch</th><th>Draws</th></tr></thead>
        <tbody>${phases.map((p, i) => `<tr data-i="${i}">
          <td><b>${esc(p.name)}</b> <span class="muted small">${esc(p.id)}</span></td>
          <td><input type="number" class="num ph-n" min="1" max="${PHASE_MAX}" value="${p.dilemmas}" ${ro ? 'disabled' : ''}></td>
          <td><input type="checkbox" class="ph-s" ${p.stretch ? 'checked' : ''} ${ro ? 'disabled' : ''}></td>
          <td class="muted small">${fewest[i] === most[i] ? fewest[i] : `${fewest[i]} to ${most[i]}`}</td>
        </tr>`).join('') || '<tr><td colspan="4" class="muted">No phases yet: add one below.</td></tr>'}</tbody>
        <tfoot><tr><td>In all</td><td><b>${range.written}</b></td><td></td><td class="muted small">${range.fewest === range.most ? range.fewest : `${range.fewest} to ${range.most}`}</td></tr></tfoot>
      </table>
      <p class="muted small">"Draws" is what a run puts up. Mod Options' <i>Activity dilemmas</i> setting (${SETTING_MIN} to ${SETTING_MAX}, ${SETTING_MIN} by default) adds dilemmas to the phases that can stretch until the activity has at least that many.${phases.some((p) => p.stretch) ? '' : ' No phase can stretch, so the setting changes nothing here.'}</p>
      <div class="act-time">
        <label>Hours between dilemmas <input type="number" class="num h-min" min="1" max="${HOURS_MAX}" value="${min}" ${ro ? 'disabled' : ''}> to <input type="number" class="num h-max" min="1" max="${HOURS_MAX}" value="${max}" ${ro ? 'disabled' : ''}></label>
        <label>Length <input type="number" class="num len" min="0.1" step="0.5" value="${midDays}" ${ro ? 'disabled' : ''}> days</label>
      </div>
      <p class="small">With ${range.fewest} dilemmas it takes <b>${esc(lengthText(el, range.fewest))}</b> of game time${range.most > range.fewest ? `; with ${range.most}, ${esc(lengthText(el, range.most))}` : ''}. There is a wait before each dilemma and one more before the ending. Setting the length picks the hours between dilemmas for ${range.fewest} dilemmas.</p>

      <div class="gsec-h">Dilemmas <span class="muted">${el.getAttribute('category') ? `· events with trigger "activity" in ${idLink(el.getAttribute('category'))}` : ''}</span></div>
      ${problems.length ? `<ul class="act-problems">${problems.map((p) => `<li>⚠️ ${esc(p)}</li>`).join('')}</ul>` : ''}
      <div class="act-pool">
        ${rows.map((r) => `<div class="act-phase"><div><b>${esc(r.phase.name)}</b> <span class="muted small">${r.own.length} of its own${everyPhase.length ? `, plus ${everyPhase.length} for every phase` : ''}</span></div>
          <ul class="script">${r.own.map(dilemmaLi).join('') || '<li class="muted">None of its own.</li>'}</ul>
          ${canMake ? `<button class="mini new-d" data-phase="${esc(r.phase.id)}">+ New dilemma for ${esc(r.phase.name)}</button>` : ''}</div>`).join('')}
        <div class="act-phase"><div><b>Every phase</b> <span class="muted small">no activity_phase_is condition</span></div>
          <ul class="script">${everyPhase.map(dilemmaLi).join('') || '<li class="muted">None.</li>'}</ul>
          ${canMake ? '<button class="mini new-d" data-phase="">+ New dilemma for every phase</button>' : ''}</div>
        ${stray.length ? `<div class="act-phase"><div><b>For phases this activity lacks</b></div><ul class="script">${stray.map(dilemmaLi).join('')}</ul></div>` : ''}
      </div>
      ${!src ? '<p class="muted small">Make a content pack to add dilemmas.</p>' : !el.getAttribute('category') ? '<p class="muted small">Set the activity\'s category to add dilemmas.</p>' : `
      <p class="muted small">New dilemmas go into ${esc(src.label)}. LOA draws them by weight and never twice in one run. Each option's add_activity_progress moves the ${el.getAttribute('result') === 'meter' ? 'meter' : 'chance'}.</p>
      ${adoptable.length ? `<div class="act-adopt"><span class="small">Or make one of your events a dilemma:</span>
        <select class="ad-ev"><option value="">pick an event…</option>${adoptable.map((e) => `<option value="${esc(e.id)}">${esc(e.label)} (${esc(e.el.getAttribute('trigger') || 'daily')})</option>`).join('')}</select>
        <span class="small">for</span> <select class="ad-ph">${phaseOpts}</select> <button class="mini ad-go">Add</button></div>` : ''}`}`;
    wire();
  };

  const changed = () => { markDirty(entry.file); opts.onChange?.(); draw(); };

  const wire = () => {
    box.querySelectorAll('tr[data-i]').forEach((tr) => {
      const p = phasesOf(el)[Number(tr.dataset.i)];
      tr.querySelector('.ph-n').onchange = (ev) => { p.el.setAttribute('dilemmas', String(clamp(int(ev.target.value, 1), 1, PHASE_MAX))); changed(); };
      tr.querySelector('.ph-s').onchange = (ev) => { if (ev.target.checked) p.el.setAttribute('stretch', 'true'); else p.el.removeAttribute('stretch'); changed(); };
    });
    const hMin = box.querySelector('.h-min');
    const hMax = box.querySelector('.h-max');
    if (hMin) hMin.onchange = () => setHours(int(hMin.value, DEFAULT_MIN_HOURS), Math.max(int(hMin.value, 1), int(hMax.value, DEFAULT_MAX_HOURS)));
    if (hMax) hMax.onchange = () => setHours(Math.min(int(hMin.value, 1), int(hMax.value, DEFAULT_MAX_HOURS)), int(hMax.value, DEFAULT_MAX_HOURS));
    const len = box.querySelector('.len');
    if (len) len.onchange = () => setLength(parseFloat(len.value));
    box.querySelectorAll('.new-d').forEach((b) => {
      b.onclick = () => {
        const phase = phasesOf(el).find((p) => p.id === b.dataset.phase);
        const name = prompt(`Name the new dilemma${phase ? ` for ${phase.name}` : ''}:`, '');
        if (name === null) return;
        try {
          const ev = newDilemma(entry, b.dataset.phase, name.trim());
          toast(`Made ${ev.getAttribute('id')}. Write its text and options, and set each option's progress.`, 'ok');
          opts.gotoEl(ev, 'edit');
        } catch (e) { toast(e.message, 'error'); }
      };
    });
    const go = box.querySelector('.ad-go');
    if (go) go.onclick = () => {
      const id = box.querySelector('.ad-ev').value;
      const e = id && S.entries.find((x) => x.id === id && x.source === activeSource() && x.list === 'Events/Event');
      if (!e) { toast('Pick an event first.', 'error'); return; }
      const was = e.el.getAttribute('trigger') || 'daily';
      if (was !== 'activity' && !confirm(`${e.label} has trigger "${was}". Making it a dilemma changes its trigger to "activity", so it only shows during this activity. Go on?`)) return;
      adoptDilemma(entry, e, box.querySelector('.ad-ph').value);
      toast(`${e.label} is now one of the activity's dilemmas.`, 'ok');
      opts.onChange?.();
      draw();
    };
  };

  const setHours = (lo, hi) => {
    lo = clamp(lo, 1, HOURS_MAX);
    hi = clamp(Math.max(lo, hi), 1, HOURS_MAX);
    el.setAttribute('minHours', String(lo));
    el.setAttribute('maxHours', String(hi));
    changed();
  };

  const setLength = (d) => {
    if (!(d > 0)) { draw(); return; }
    const gaps = dilemmaRange(el).fewest + 1;
    const avg = (d * 24) / gaps;
    if (avg > HOURS_MAX) toast(`That is more than ${HOURS_MAX} hours between dilemmas, LOA's most. Add dilemmas to make it longer.`, 'error');
    if (avg < 1) toast('That is less than an hour between dilemmas, LOA\'s least. Use fewer dilemmas to make it shorter.', 'error');
    // a spread of a quarter either side of the average, in whole hours
    const lo = clamp(Math.round(avg * 0.75), 1, HOURS_MAX);
    const hi = clamp(Math.max(lo, Math.round(avg * 1.25)), 1, HOURS_MAX);
    setHours(lo, hi);
  };

  draw();
  box.redraw = draw;
  return box;
}
